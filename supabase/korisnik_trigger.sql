-- ===== AUTOMATSKI UPIS U TABELU "korisnik" =====
-- Čim se neko registruje ili promeni ime/ulogu u Auth podacima,
-- red u "korisnik" se napravi ili ažurira.
-- NAPOMENA: triger za tabelu "profil" (novi_profil) je u matchovanje.sql.
-- Pokreni ceo fajl jednom u Supabase -> SQL Editor. Može se pokrenuti više puta.

create or replace function public.sinhronizuj_korisnika()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.korisnik (korisnik_id, email, ime_i_prezime, uloga)
  values (
    new.id,
    new.email,
    coalesce(nullif(btrim(m ->> 'ime'), ''), split_part(new.email, '@', 1)),
    upper(coalesce(nullif(m ->> 'uloga', ''), 'student'))
  )
  on conflict (korisnik_id) do update set
    email         = excluded.email,
    ime_i_prezime = excluded.ime_i_prezime,
    uloga         = excluded.uloga;
  return new;
exception when others then
  -- Greška ovde nikad ne sme da obori registraciju ili prijavu
  raise warning 'sinhronizuj_korisnika: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists na_novog_korisnika on auth.users;
create trigger na_novog_korisnika
  after insert on auth.users
  for each row execute function public.sinhronizuj_korisnika();

drop trigger if exists na_izmenu_korisnika on auth.users;
create trigger na_izmenu_korisnika
  after update of email, raw_user_meta_data on auth.users
  for each row
  when (old.email is distinct from new.email
        or old.raw_user_meta_data is distinct from new.raw_user_meta_data)
  execute function public.sinhronizuj_korisnika();

insert into public.korisnik (korisnik_id, email, ime_i_prezime, uloga)
select
  u.id,
  u.email,
  coalesce(nullif(btrim(u.raw_user_meta_data ->> 'ime'), ''), split_part(u.email, '@', 1)),
  upper(coalesce(nullif(u.raw_user_meta_data ->> 'uloga', ''), 'student'))
from auth.users u
on conflict (korisnik_id) do nothing;
