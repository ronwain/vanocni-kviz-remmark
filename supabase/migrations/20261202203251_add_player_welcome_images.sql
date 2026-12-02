create schema quiz_images;
revoke all on schema quiz_images from public, anon, authenticated;
grant usage on schema quiz_images to anon, authenticated;

create table quiz_images.player_images (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  jpeg bytea not null check (
    octet_length(jpeg) between 4 and 1048576
    and substring(jpeg from 1 for 3) = decode('ffd8ff', 'hex')
    and substring(jpeg from octet_length(jpeg) - 1) = decode('ffd9', 'hex')
  )
);
alter table quiz_images.player_images enable row level security;
revoke all on table quiz_images.player_images from public, anon, authenticated;

create function quiz_images.admin_list_images()
returns table (participant_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or lower(coalesce(auth.jwt()->>'email', '')) <> 'bara.sevcikova@gmail.com' then
    raise exception 'Přístup je povolen jen správci kvízu';
  end if;
  return query select image.participant_id from quiz_images.player_images image;
end;
$$;

create function quiz_images.admin_set_image(p_participant_id uuid, p_image_base64 text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or lower(coalesce(auth.jwt()->>'email', '')) <> 'bara.sevcikova@gmail.com' then
    raise exception 'Přístup je povolen jen správci kvízu';
  end if;
  if p_image_base64 is null then
    delete from quiz_images.player_images where participant_id = p_participant_id;
    return;
  end if;
  if length(p_image_base64) > 1398104 then
    raise exception 'Výsledný obrázek je příliš velký.';
  end if;
  insert into quiz_images.player_images (participant_id, jpeg)
  values (p_participant_id, decode(p_image_base64, 'base64'))
  on conflict (participant_id) do update set jpeg = excluded.jpeg;
end;
$$;

create function quiz_images.player_image(p_qr_token uuid, p_device_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select replace(encode(image.jpeg, 'base64'), chr(10), '')
  from quiz_images.player_images image
  join public.participants player on player.id = image.participant_id
  where player.qr_token = p_qr_token
    and player.device_id = p_device_id
    and player.status = 'in_progress';
$$;

create function public.admin_list_player_images()
returns table (participant_id uuid)
language sql
stable
set search_path = ''
as $$
  select participant_id from quiz_images.admin_list_images();
$$;

create function public.admin_set_player_image(p_participant_id uuid, p_image_base64 text)
returns void
language sql
set search_path = ''
as $$
  select quiz_images.admin_set_image(p_participant_id, p_image_base64);
$$;

create function public.get_player_welcome_image(p_qr_token uuid, p_device_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select quiz_images.player_image(p_qr_token, p_device_id);
$$;

revoke execute on function quiz_images.admin_list_images(), quiz_images.admin_set_image(uuid, text),
  quiz_images.player_image(uuid, uuid), public.admin_list_player_images(), public.admin_set_player_image(uuid, text),
  public.get_player_welcome_image(uuid, uuid) from public, anon, authenticated;
grant execute on function quiz_images.admin_list_images(), quiz_images.admin_set_image(uuid, text),
  public.admin_list_player_images(), public.admin_set_player_image(uuid, text) to authenticated;
grant execute on function quiz_images.player_image(uuid, uuid), public.get_player_welcome_image(uuid, uuid)
  to anon, authenticated;
