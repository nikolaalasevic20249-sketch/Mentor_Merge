-- =====================================================================
--  OBOSTRANI MATCH: student <-> mentor (i tim <-> mentor)
-- =====================================================================
--  * Student lajkuje mentora  -> mentoru stiže obaveštenje sa Prihvati / Odbij
--  * Mentor lajkuje studenta  -> studentu stiže obaveštenje sa Prihvati / Odbij
--  * Admin tima lajkuje mentora (u ime tima) -> mentoru stiže obaveštenje
--  * Mentor lajkuje javni tim -> adminu tima stiže obaveštenje
--    (privatni tim ne vidi niko spolja, ali on sam može da pozove mentora)
--  * Ako je druga strana već lajkovala tebe, tvoj lajk odmah znači prihvaćen match.
--  * Kad primalac prihvati: nastaje match i otvara se razgovor
--    (1 na 1 za studenta, grupni za tim), a pošiljalac dobija obaveštenje.
--  * Isti par može da se matchuje samo jednom (odbijen match se ne ponavlja).
--
--  Funkcije za frontend (db.rpc):
--    posalji_match(p_osoba, p_tim)            -> { zahtev_id, status, razgovor_id }
--        student:     p_osoba = mentor              (lično)
--        admin tima:  p_osoba = mentor, p_tim = tim (u ime tima)
--        mentor:      p_osoba = student  ili  p_tim = tim
--    odgovori_na_match(p_zahtev, p_prihvati)  -> id razgovora (null ako je odbijeno)
--
--  Redosled: matchovanje.sql -> predmeti_i_timovi.sql -> ovaj fajl.
--  Ovaj fajl se može pokrenuti više puta.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Triger na match_par samo proverava uloge.
--    Obaveštenja sada šalje odgovori_na_match, i to onome ko je lajkovao.
-- ---------------------------------------------------------------------
create or replace function public.na_novi_match()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profil where id = new.student_id and uloga = 'student') then
    raise exception 'student_id mora biti korisnik sa ulogom student.';
  end if;
  if not exists (select 1 from profil where id = new.mentor_id and uloga = 'mentor') then
    raise exception 'mentor_id mora biti korisnik sa ulogom mentor.';
  end if;
  return new;
end $$;


-- ---------------------------------------------------------------------
-- 2. ODGOVOR NA MATCH: odgovara PRIMALAC zahteva
--    (mentor ako je lajkovao student/tim; student ili admin tima ako je lajkovao mentor)
-- ---------------------------------------------------------------------
create or replace function public.odgovori_na_match(p_zahtev bigint, p_prihvati boolean)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  ja             uuid := auth.uid();
  z              match_zahtev%rowtype;
  t              tim%rowtype;
  mentor_poslao  boolean;
  v_primalac     uuid;
  ko             text;     -- kako se primalac predstavlja pošiljaocu
  rid            bigint;
begin
  select * into z from match_zahtev where zahtev_id = p_zahtev for update;
  if not found then raise exception 'Zahtev ne postoji.'; end if;

  if z.tim_id is not null then
    select * into t from tim where tim_id = z.tim_id for update;
  end if;

  mentor_poslao := z.poslao_id = z.mentor_id;
  v_primalac := case
    when not mentor_poslao then z.mentor_id
    when z.student_id is not null then z.student_id
    else t.admin_id
  end;
  if v_primalac is distinct from ja then raise exception 'Zahtev ne postoji.'; end if;
  if z.status <> 'ceka' then raise exception 'Na ovaj zahtev je već odgovoreno.'; end if;

  ko := case
    when not mentor_poslao then format('Mentor %s', ime_ili(z.mentor_id))
    when z.student_id is not null then format('Student %s', ime_ili(z.student_id))
    else format('Tim „%s“', t.naziv)
  end;

  -- ODBIJANJE
  if not p_prihvati then
    update match_zahtev set status = 'odbijen', datum_odgovora = now() where zahtev_id = z.zahtev_id;
    insert into obavestenje (korisnik_id, tip, tekst, osoba_id, tim_id)
    values (z.poslao_id, 'sistem',
            case when z.tim_id is not null and not mentor_poslao
                 then format('%s je odbio match tima „%s“.', ko, t.naziv)
                 else format('%s je odbio tvoj match.', ko) end,
            ja, z.tim_id);
    return null;
  end if;

  -- PRIHVATANJE: student <-> mentor -> match + razgovor 1 na 1
  if z.student_id is not null then
    insert into match_par (student_id, mentor_id) values (z.student_id, z.mentor_id)
    on conflict (student_id, mentor_id) do nothing;

    rid := napravi_razgovor('1na1', null,
             array[case when ja = z.mentor_id then z.student_id else z.mentor_id end]);

    insert into obavestenje (korisnik_id, tip, tekst, osoba_id, razgovor_id)
    values (z.poslao_id, 'match',
            format('%s je prihvatio tvoj match! Možete da započnete razgovor.', ko),
            ja, rid);

  -- PRIHVATANJE: tim <-> mentor -> mentor tima + grupni razgovor
  else
    if t.mentor_id is not null then raise exception 'Tim već ima mentora.'; end if;

    insert into razgovor (status_razgovora, tip, naziv, mentor_id)
    values ('OTVOREN', 'grupa', t.naziv, z.mentor_id)
    returning razgovor_id into rid;

    insert into razgovor_clan (razgovor_id, korisnik_id)
    select rid, korisnik_id from tim_clan
    where tim_id = t.tim_id and status = 'clan' and korisnik_id is not null
    union
    select rid, z.mentor_id
    on conflict do nothing;

    update tim set mentor_id = z.mentor_id, razgovor_id = rid where tim_id = t.tim_id;

    -- Svi članovi tima i mentor (osim onoga ko je upravo prihvatio) dobijaju "Otvori grupu"
    insert into obavestenje (korisnik_id, tip, tekst, osoba_id, razgovor_id, tim_id)
    select x.korisnik_id, 'grupa',
           format('Mentor %s i tim „%s“ su se povezali. Otvoren je grupni razgovor.',
                  ime_ili(z.mentor_id), t.naziv),
           ja, rid, t.tim_id
    from (
      select korisnik_id from tim_clan
      where tim_id = t.tim_id and status = 'clan' and korisnik_id is not null
      union
      select z.mentor_id
    ) x
    where x.korisnik_id <> ja;

    -- Tim ima samo jednog mentora: ostali zahtevi tog tima (u oba smera) otpadaju
    update match_zahtev set status = 'odbijen', datum_odgovora = now()
    where tim_id = t.tim_id and status = 'ceka' and zahtev_id <> z.zahtev_id;
  end if;

  update match_zahtev set status = 'prihvacen', datum_odgovora = now(), razgovor_id = rid
  where zahtev_id = z.zahtev_id;
  return rid;
end $$;


-- ---------------------------------------------------------------------
-- 3. LAJK (slanje match-a) u oba smera
-- ---------------------------------------------------------------------
-- Stara verzija je imala parametar p_mentor i vraćala bigint
drop function if exists public.posalji_match(uuid, uuid);

create or replace function public.posalji_match(p_osoba uuid default null, p_tim uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ja          uuid := auth.uid();
  moja_uloga  text;
  t           tim%rowtype;
  v_mentor    uuid;
  v_student   uuid;
  z           match_zahtev%rowtype;
  zid         bigint;
  rid         bigint;
  v_primalac  uuid;
  tekst       text;
begin
  if ja is null then raise exception 'Nisi ulogovan.'; end if;
  select uloga into moja_uloga from profil where id = ja;

  if p_tim is not null then
    select * into t from tim where tim_id = p_tim;
    if not found then raise exception 'Tim nije pronađen.'; end if;
    if t.mentor_id is not null then raise exception 'Tim već ima mentora.'; end if;
  end if;

  -- Ko je u ovom paru mentor, a ko student (ili tim)?
  if moja_uloga = 'student' then
    if not exists (select 1 from profil where id = p_osoba and uloga = 'mentor') then
      raise exception 'Student može da pošalje match samo mentoru.';
    end if;
    v_mentor := p_osoba;
    if p_tim is null then
      v_student := ja;
    elsif t.admin_id is distinct from ja then
      raise exception 'Samo admin tima može da pošalje match u ime tima.';
    end if;

  elsif moja_uloga = 'mentor' then
    v_mentor := ja;
    if p_tim is not null then
      if t.vidljivost = 'Private' then
        raise exception 'Privatni tim ne prima match spolja. Tim može sam da te pozove.';
      end if;
    elsif exists (select 1 from profil where id = p_osoba and uloga = 'student') then
      v_student := p_osoba;
    else
      raise exception 'Mentor može da pošalje match studentu ili timu.';
    end if;

  else
    raise exception 'Tvoj profil nema ulogu (student ili mentor).';
  end if;

  if v_student is not null and je_matchovan(v_student, v_mentor) then
    raise exception 'Već imate match.';
  end if;

  -- Postoji li već zahtev za ovaj par (u bilo kom smeru)?
  if p_tim is null then
    select * into z from match_zahtev where mentor_id = v_mentor and student_id = v_student for update;
  else
    select * into z from match_zahtev where mentor_id = v_mentor and tim_id = p_tim for update;
  end if;

  if found then
    if z.status = 'prihvacen' then raise exception 'Već imate match.'; end if;
    if z.status = 'odbijen' then
      raise exception 'Ovaj match je već odbijen. Isti par može da se matchuje samo jednom.';
    end if;
    -- Zahtev čeka. Ako sam ga ja (moja strana) poslao -> čeka se odgovor.
    if (z.poslao_id = z.mentor_id) = (moja_uloga = 'mentor') then
      raise exception 'Već si poslao match. Čeka se odgovor.';
    end if;
    -- Druga strana je već lajkovala mene -> moj lajk je prihvatanje
    rid := odgovori_na_match(z.zahtev_id, true);
    return jsonb_build_object('zahtev_id', z.zahtev_id, 'status', 'prihvacen', 'razgovor_id', rid);
  end if;

  begin
    insert into match_zahtev (mentor_id, student_id, tim_id, poslao_id)
    values (v_mentor, v_student, p_tim, ja)
    returning zahtev_id into zid;
  exception when unique_violation then
    raise exception 'Match za ovaj par već postoji.';
  end;

  -- Obaveštenje primaocu (u inboxu ima Prihvati / Odbij)
  if moja_uloga = 'student' then
    v_primalac := v_mentor;
    tekst := case when p_tim is null
      then format('Student %s želi match sa tobom.', ime_ili(ja))
      else format('Tim „%s“ (admin: %s) želi da budeš mentor tima.', t.naziv, ime_ili(ja)) end;
  else
    v_primalac := coalesce(v_student, t.admin_id);
    tekst := case when p_tim is null
      then format('Mentor %s želi match sa tobom.', ime_ili(ja))
      else format('Mentor %s želi da bude mentor tvog tima „%s“.', ime_ili(ja), t.naziv) end;
  end if;

  insert into obavestenje (korisnik_id, tip, tekst, osoba_id, zahtev_id, tim_id)
  values (v_primalac, 'match_zahtev', tekst, ja, zid, p_tim);

  return jsonb_build_object('zahtev_id', zid, 'status', 'ceka', 'razgovor_id', null);
end $$;
