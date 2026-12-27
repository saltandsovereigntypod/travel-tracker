-- Files and shared boards.
--
-- trip-files/<trip_id>/<file> : documents, logos, scripts, audio and short videos
-- attached to list items (a "Files & media" field). Members read, editors write.
--
-- boards: shared visual canvases. One per list item and kind (an episode's moodboard,
-- its cue cards), or one per space and kind with no item (the research wall).
-- Cards are a jsonb array, lines (arrows between cards) another.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'trip-files', 'trip-files', false, 52428800,
  array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic', 'image/avif', 'image/svg+xml',
    'application/pdf', 'text/plain', 'text/markdown', 'text/csv', 'application/rtf',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text', 'application/zip',
    'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/flac',
    'video/mp4', 'video/quicktime', 'video/webm',
    'font/ttf', 'font/otf', 'font/woff', 'font/woff2'
  ]
)
on conflict (id) do nothing;

create policy "trip-files: members read" on storage.objects
  for select to authenticated
  using (bucket_id = 'trip-files' and public.is_trip_member(public.path_uuid(name)));
create policy "trip-files: editors upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'trip-files' and public.can_edit_trip(public.path_uuid(name)));
create policy "trip-files: editors delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'trip-files' and public.can_edit_trip(public.path_uuid(name)));

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  item_id uuid references public.list_items (id) on delete cascade,
  kind text not null check (kind in ('mood', 'cues', 'research')),
  blocks jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array' and pg_column_size(blocks) <= 524288),
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) <= 500),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index boards_item_kind on public.boards (item_id, kind) where item_id is not null;
create unique index boards_space_kind on public.boards (trip_id, kind) where item_id is null;
create index boards_trip_idx on public.boards (trip_id);

-- An item's board lives in the item's space.
create or replace function public.guard_board_space()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.item_id is not null and not exists (
    select 1 from public.list_items i where i.id = new.item_id and i.trip_id = new.trip_id
  ) then
    raise exception 'Item does not belong to this space';
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;
create trigger boards_guard_space before insert or update on public.boards
  for each row execute function public.guard_board_space();
create trigger boards_touch before update on public.boards for each row execute function public.touch_updated_at();

alter table public.boards enable row level security;
grant select, insert, update, delete on public.boards to authenticated;
create policy "boards: members read" on public.boards for select to authenticated using (public.is_trip_member(trip_id));
create policy "boards: editors insert" on public.boards for insert to authenticated with check (public.can_edit_trip(trip_id));
create policy "boards: editors update" on public.boards for update to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
create policy "boards: editors delete" on public.boards for delete to authenticated using (public.can_edit_trip(trip_id));

alter publication supabase_realtime add table public.boards;
