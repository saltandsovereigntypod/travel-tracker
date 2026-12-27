-- One-sheets: a public, read-only page for a single list item (a guest's one-sheet,
-- an episode's press page, a sponsor's recap). Off by default. Whoever turns it on picks
-- exactly which fields show; nothing else about the item or its space is exposed.

alter table public.list_items
  add column if not exists share_token text unique,
  add column if not exists share_fields text[] not null default '{}';

create or replace function public.set_item_share(p_item uuid, p_enabled boolean, p_fields text[] default '{}')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  t uuid;
  tok text;
begin
  select trip_id, share_token into t, tok from public.list_items where id = p_item;
  if t is null or not public.can_edit_trip(t) then
    raise exception 'Only people who can edit this space can share it';
  end if;
  if not p_enabled then
    update public.list_items set share_token = null, share_fields = '{}' where id = p_item;
    return null;
  end if;
  if coalesce(array_length(p_fields, 1), 0) > 60 then
    raise exception 'Too many fields';
  end if;
  tok := coalesce(tok, encode(extensions.gen_random_bytes(18), 'hex'));
  update public.list_items set share_token = tok, share_fields = coalesce(p_fields, '{}') where id = p_item;
  return tok;
end;
$$;

-- The item, its list's chosen fields and values, and titles of linked items for relation fields.
create or replace function public.get_shared_item(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'space', jsonb_build_object('name', t.name, 'cover_image', t.cover_image),
    'list', jsonb_build_object('name', l.name, 'icon', l.icon,
      'titleLabel', l.settings->'titleLabel'),
    'title', i.title,
    'fields', coalesce((
      select jsonb_agg(f order by ord)
      from jsonb_array_elements(l.fields) with ordinality as x(f, ord)
      where f->>'id' = any (i.share_fields)
        and f->>'type' not in ('rollup', 'page', 'checklist', 'repeat')
    ), '[]'::jsonb),
    'values', coalesce((
      select jsonb_object_agg(k, v) from jsonb_each(i.values) as e(k, v) where k = any (i.share_fields)
    ), '{}'::jsonb),
    'linked', coalesce((
      select jsonb_object_agg(f->>'id', (
        select coalesce(jsonb_agg(jsonb_build_object('title', o.title, 'list', ol.name, 'icon', ol.icon) order by o.sort_order), '[]'::jsonb)
        from public.list_items o join public.lists ol on ol.id = o.list_id
        where o.trip_id = i.trip_id
          and jsonb_typeof(i.values->(f->>'id')) = 'array'
          and (i.values->(f->>'id')) ? o.id::text
      ))
      from jsonb_array_elements(l.fields) f
      where f->>'type' = 'relation' and f->>'id' = any (i.share_fields)
    ), '{}'::jsonb),
    -- "back:<list>:<field>": items in another list that link to this one (a guest's episodes).
    'backlinks', coalesce((
      select jsonb_agg(jsonb_build_object('key', s, 'name', bl.name, 'icon', bl.icon, 'items', (
        select coalesce(jsonb_agg(jsonb_build_object('title', o.title) order by o.sort_order), '[]'::jsonb)
        from public.list_items o
        where o.list_id = bl.id
          and jsonb_typeof(o.values->split_part(s, ':', 3)) = 'array'
          and (o.values->split_part(s, ':', 3)) ? i.id::text
      )))
      from unnest(i.share_fields) as s
      join public.lists bl on bl.trip_id = i.trip_id and s like 'back:%' and bl.id::text = split_part(s, ':', 2)
    ), '[]'::jsonb)
  )
  from public.list_items i
  join public.lists l on l.id = i.list_id
  join public.trips t on t.id = i.trip_id
  where i.share_token = p_token and p_token is not null and length(p_token) >= 20;
$$;

-- Files on a shared item (in a shared field) can be opened by anyone with the link,
-- which is what lets the one-sheet show the guest's photo or a press kit PDF.
create or replace function public.is_shared_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.list_items i, unnest(i.share_fields) as f(id)
    where i.share_token is not null
      and i.trip_id = public.path_uuid(p_name)
      and jsonb_typeof(i.values->f.id) = 'array'
      and (i.values->f.id) @> jsonb_build_array(jsonb_build_object('path', p_name))
  );
$$;

create policy "trip-files: files on shared one-sheets" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'trip-files' and public.is_shared_file(name));

revoke execute on function public.set_item_share(uuid, boolean, text[]) from public, anon;
grant execute on function public.set_item_share(uuid, boolean, text[]) to authenticated;
grant execute on function public.get_shared_item(text) to anon, authenticated;
grant execute on function public.is_shared_file(text) to anon, authenticated;
