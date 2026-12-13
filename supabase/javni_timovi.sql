-- Javni timovi: ulazi se odmah. Privatni timovi: i dalje zahtev koji admin odobrava.
-- Pokreni jednom u Supabase SQL Editoru (ista funkcija je i u predmeti_i_timovi.sql).

-- U bazi je postojala i druga verzija ove funkcije (p_tim text) koja traži kolonu
-- tim.max_clanova, a ta kolona ne postoji ("record v_tim has no field max_clanova").
-- Briše se svaka verzija osim prave (p_tim uuid, p_kod text), da sajt uvek zove pravu.
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'zatrazi_ulazak_u_tim'
      and p.oid::regprocedure::text <> 'zatrazi_ulazak_u_tim(uuid,text)'
  loop
    execute 'drop function ' || f;
    raise notice 'Obrisana pogrešna verzija: %', f;
  end loop;
end $$;

-- Student ulazi u tim: kodom u bilo koji tim, bez koda samo u javni tim (po id-u).
-- Javni tim: odmah je član. Privatni tim: šalje zahtev, admin odobrava ili odbija (inbox ili Nalog).
create or replace function public.zatrazi_ulazak_u_tim(p_tim uuid default null, p_kod text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  ja  uuid := auth.uid();
  kod text := upper(regexp_replace(coalesce(p_kod, ''), '[^A-Za-z0-9]', '', 'g'));
  t   tim%rowtype;
begin
  if ja is null then raise exception 'Nisi ulogovan.'; end if;
  if not exists (select 1 from profil where id = ja and uloga = 'student') then
    raise exception 'Kodom u tim ulaze studenti. Mentori dolaze u tim preko match-a.';
  end if;

  if kod <> '' then
    select * into t from tim where kod_tima = kod;
    if not found then raise exception 'Ne postoji tim sa kodom %.', kod; end if;
  else
    select * into t from tim where tim_id = p_tim and vidljivost is distinct from 'Private';
    if not found then raise exception 'Tim nije pronađen. U privatni tim se ulazi samo kodom.'; end if;
  end if;

  if exists (select 1 from tim_clan where tim_id = t.tim_id and korisnik_id = ja) then
    raise exception 'Već si član ovog tima ili čekaš odobrenje.';
  end if;
  if exists (select 1 from tim_clan where korisnik_id = ja) then
    raise exception 'Već si u drugom timu (ili čekaš odobrenje). Napusti ga pre ulaska u novi.';
  end if;

  -- JAVNI tim: student odmah postaje član (bez odobrenja), admin dobija obaveštenje
  if t.vidljivost is distinct from 'Private' then
    insert into tim_clan (tim_id, korisnik_id, status, pridruzen_at) values (t.tim_id, ja, 'clan', now());
    if t.razgovor_id is not null then
      insert into razgovor_clan (razgovor_id, korisnik_id) values (t.razgovor_id, ja)
      on conflict do nothing;
    end if;
    insert into obavestenje (korisnik_id, tip, tekst, osoba_id, tim_id, razgovor_id)
    values (t.admin_id, 'tim',
            format('%s se pridružio timu „%s“.', ime_ili(ja), t.naziv),
            ja, t.tim_id, t.razgovor_id);
    return t.tim_id;
  end if;

  -- PRIVATNI tim: zahtev, admin odobrava ili odbija (inbox ili Nalog)
  insert into tim_clan (tim_id, korisnik_id, status) values (t.tim_id, ja, 'ceka');

  insert into obavestenje (korisnik_id, tip, tekst, osoba_id, tim_id)
  values (t.admin_id, 'tim',
          format('%s želi da se pridruži timu „%s“.', ime_ili(ja), t.naziv),
          ja, t.tim_id);
  return t.tim_id;
end $$;
