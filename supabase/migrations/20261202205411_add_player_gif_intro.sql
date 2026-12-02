alter table quiz_images.player_images drop constraint player_images_jpeg_check;
alter table quiz_images.player_images rename column jpeg to image_bytes;
alter table quiz_images.player_images
  add column media_type text not null default 'image/jpeg',
  add column character_name text check (char_length(character_name) <= 80),
  add constraint player_images_media_check check (
    (media_type = 'image/jpeg' and octet_length(image_bytes) between 4 and 1048576
      and substring(image_bytes from 1 for 3) = decode('ffd8ff', 'hex')
      and substring(image_bytes from octet_length(image_bytes) - 1) = decode('ffd9', 'hex'))
    or (media_type = 'image/gif' and octet_length(image_bytes) between 14 and 4194304
      and substring(image_bytes from 1 for 6) in (convert_to('GIF87a', 'UTF8'), convert_to('GIF89a', 'UTF8')))
  );

create function quiz_images.admin_list_intros()
returns table (participant_id uuid, character_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or lower(coalesce(auth.jwt()->>'email', '')) <> 'bara.sevcikova@gmail.com' then
    raise exception 'Přístup je povolen jen správci kvízu';
  end if;
  return query select image.participant_id, image.character_name from quiz_images.player_images image;
end;
$$;

create function quiz_images.admin_save_intro(
  p_participant_id uuid, p_image_base64 text, p_media_type text, p_character_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_character_name text := nullif(btrim(p_character_name), '');
begin
  if auth.uid() is null or lower(coalesce(auth.jwt()->>'email', '')) <> 'bara.sevcikova@gmail.com' then
    raise exception 'Přístup je povolen jen správci kvízu';
  end if;
  if p_image_base64 is null then
    update quiz_images.player_images set character_name = v_character_name
    where participant_id = p_participant_id;
    if not found then
      raise exception 'Nejdřív vyberte obrázek nebo GIF.';
    end if;
    return;
  end if;
  if p_media_type is null or p_media_type not in ('image/jpeg', 'image/gif') then
    raise exception 'Tento formát obrázku není podporovaný.';
  end if;
  if length(p_image_base64) > (case p_media_type when 'image/gif' then 5592408 else 1398104 end) then
    raise exception 'Výsledný obrázek je příliš velký.';
  end if;
  insert into quiz_images.player_images as current_image (participant_id, image_bytes, media_type, character_name)
  values (p_participant_id, decode(p_image_base64, 'base64'), p_media_type, v_character_name)
  on conflict (participant_id) do update set
    image_bytes = excluded.image_bytes,
    media_type = excluded.media_type,
    character_name = case when p_character_name is null then current_image.character_name else excluded.character_name end;
end;
$$;

create function quiz_images.player_intro(p_qr_token uuid, p_device_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'image', replace(encode(image.image_bytes, 'base64'), chr(10), ''),
    'media_type', image.media_type,
    'character_name', image.character_name
  )
  from quiz_images.player_images image
  join public.participants player on player.id = image.participant_id
  where player.qr_token = p_qr_token
    and player.device_id = p_device_id
    and player.status = 'in_progress';
$$;

create or replace function quiz_images.admin_set_image(p_participant_id uuid, p_image_base64 text)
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
  else
    perform quiz_images.admin_save_intro(p_participant_id, p_image_base64, 'image/jpeg', null);
  end if;
end;
$$;

create or replace function quiz_images.player_image(p_qr_token uuid, p_device_id uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select intro->>'image'
  from quiz_images.player_intro(p_qr_token, p_device_id) as intro
  where intro->>'media_type' = 'image/jpeg';
$$;

create function public.admin_list_player_intros()
returns table (participant_id uuid, character_name text)
language sql
stable
set search_path = ''
as $$
  select participant_id, character_name from quiz_images.admin_list_intros();
$$;

create function public.admin_save_player_intro(
  p_participant_id uuid, p_image_base64 text, p_media_type text, p_character_name text
)
returns void
language sql
set search_path = ''
as $$
  select quiz_images.admin_save_intro(p_participant_id, p_image_base64, p_media_type, p_character_name);
$$;

create function public.get_player_welcome_intro(p_qr_token uuid, p_device_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select quiz_images.player_intro(p_qr_token, p_device_id);
$$;

revoke execute on function quiz_images.admin_list_intros(), quiz_images.admin_save_intro(uuid, text, text, text),
  quiz_images.player_intro(uuid, uuid), public.admin_list_player_intros(),
  public.admin_save_player_intro(uuid, text, text, text), public.get_player_welcome_intro(uuid, uuid)
  from public, anon, authenticated;
grant execute on function quiz_images.admin_list_intros(), quiz_images.admin_save_intro(uuid, text, text, text),
  public.admin_list_player_intros(), public.admin_save_player_intro(uuid, text, text, text) to authenticated;
grant execute on function quiz_images.player_intro(uuid, uuid), public.get_player_welcome_intro(uuid, uuid)
  to anon, authenticated;
