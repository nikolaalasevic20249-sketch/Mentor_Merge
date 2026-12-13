-- =====================================================================
--  MATCHOVANJE: studenti, timovi i mentori
-- =====================================================================
--  Pravila (sva se proveravaju u bazi, frontend samo poziva funkcije):
--   * Student šalje match mentoru. Mentor ga prihvata ili odbija.
--   * Tim (nekoliko studenata + najviše jedan mentor) šalje match mentoru;
--     to sme samo admin tima. Kad mentor prihvati, postaje mentor tima.
--   * Admin tima odobrava ulazak novih studenata i može da ih izbaci.
--   * Isti mentor i isti student (ili tim) mogu da se matchuju samo jednom.
--   * Kad stigne match, mentor dobija obaveštenje u inboxu. Kad prihvati,
--     automatski se otvara razgovor (1 na 1, ili grupni za tim).
--
--  Funkcije koje frontend poziva (db.rpc):
--    posalji_match(p_mentor, p_tim)          student / admin tima
--    odgovori_na_match(p_zahtev, p_prihvati) mentor -> vraća id razgovora
--    napravi_tim(p_naziv, p_predmet, p_opis, p_privatan)
--    zatrazi_ulazak_u_tim(p_tim, p_kod)      student
--    odobri_clana(p_tim, p_student)          admin tima
--    ukloni_clana(p_tim, p_student)          admin tima (izbaci / odbij zahtev)
--    napusti_tim(p_tim)                      član tima
--
--  Pokreni ceo fajl jednom u Supabase -> SQL Editor. Može se pokrenuti više puta.
--
--  NAPOMENA: neke funkcije odavde su kasnije zamenjene novijim verzijama:
--    napravi_tim, zatrazi_ulazak_u_tim               -> predmeti_i_timovi.sql
--    posalji_match, odgovori_na_match, na_novi_match -> match_obostrano.sql
--  Ako ponovo pokreneš ovaj fajl, posle njega pokreni i ta dva fajla (tim redom).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. ISPRAVKA: novi korisnici moraju dobiti red u "profil"
--    (triger koji je pozivao novi_profil() je nestao; vraćamo ga pod
--    posebnim imenom i dopisujemo profile koji fale)
-- ---------------------------------------------------------------------
drop trigger if exists na_novog_profila on auth.users;
create trigger na_novog_profila
  after insert on auth.users
  for each row execute function public.novi_profil();

insert into public.profil (id, ime, uloga)
select
  u.id,
  coalesce(u.raw_user_meta_data ->> 'ime', ''),
  case when u.raw_user_meta_data ->> 'uloga' in ('student', 'mentor')
       then u.raw_user_meta_data ->> 'uloga' end
from auth.users u
on conflict (id) do nothing;


-- ---------------------------------------------------------------------
-- 1. TIM: mentor tima i grupni razgovor tima
-- ---------------------------------------------------------------------
alter table public.tim add column if not exists mentor_id uuid
  references public.profil (id) on delete set null;
alter table public.tim add column if not exists razgovor_id bigint
  references public.razgovor (razgovor_id) on delete set null;


-- ---------------------------------------------------------------------
-- 2. TIM_CLAN: status člana ('ceka' = traži ulazak, 'clan' = primljen)
-- ---------------------------------------------------------------------
alter table public.tim_clan add column if not exists status text not null default 'clan';
alter table public.tim_clan drop constraint if exists tim_clan_status_check;
alter table public.tim_clan add constraint tim_clan_status_check
  check (status in ('ceka', 'clan'));

-- Admin je uvek i član svog tima
insert into public.tim_clan (tim_id, korisnik_id, status)
select tim_id, admin_id, 'clan' from public.tim
on conflict (tim_id, korisnik_id) do update set status = 'clan';


-- ---------------------------------------------------------------------
-- 3. MATCH_ZAHTEV: svaki match koji je poslat mentoru
--    (prihvaćeni match student-mentor se i dalje upisuje i u match_par)
-- ---------------------------------------------------------------------
create table if not exists public.match_zahtev (
  zahtev_id       bigint generated always as identity primary key,
  mentor_id       uuid not null references public.profil (id) on delete cascade,
  student_id      uuid references public.profil (id) on delete cascade,   -- match studenta
  tim_id          uuid references public.tim (tim_id) on delete cascade,  -- ili match tima
  poslao_id       uuid not null references public.profil (id) on delete cascade,
  status          text not null default 'ceka'
                  check (status in ('ceka', 'prihvacen', 'odbijen')),
  razgovor_id     bigint references public.razgovor (razgovor_id) on delete set null,
  datum_kreiranja timestamptz not null default now(),
  datum_odgovora  timestamptz,
  constraint match_zahtev_student_ili_tim check (num_nonnulls(student_id, tim_id) = 1),
  -- isti par samo jednom
  constraint match_zahtev_jednom_student unique (mentor_id, student_id),
  constraint match_zahtev_jednom_tim     unique (mentor_id, tim_id)
);

create index if not exists match_zahtev_mentor_idx on public.match_zahtev (mentor_id, status);


-- ---------------------------------------------------------------------
-- 4. OBAVESTENJE: veza ka zahtevu i timu, novi tipovi
--    'match_zahtev' = mentoru je stigao match (dugmad Prihvati/Odbij)
--    'tim'          = vesti o timu (zahtev za ulazak, primljen, izbačen)
-- ---------------------------------------------------------------------
alter table public.obavestenje add column if not exists zahtev_id bigint;
alter table public.obavestenje add column if not exists tim_id uuid;

alter table public.obavestenje drop constraint if exists obavestenje_zahtev_fk;
alter table public.obavestenje add constraint obavestenje_zahtev_fk
  foreign key (zahtev_id) references public.match_zahtev (zahtev_id) on delete cascade;

alter table public.obavestenje drop constraint if exists obavestenje_tim_fk;
alter table public.obavestenje add constraint obavestenje_tim_fk
  foreign key (tim_id) references public.tim (tim_id) on delete cascade;

alter table public.obavestenje drop constraint if exists obavestenje_tip_check;
alter table public.obavestenje add constraint obavestenje_tip_check
  check (tip in ('match', 'grupa', 'sistem', 'match_zahtev', 'tim'));


-- ---------------------------------------------------------------------
-- 5. POMOĆNE FUNKCIJE
-- ---------------------------------------------------------------------
create or replace function public.je_clan_tima(p_tim uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from tim_clan
    where tim_id = p_tim and korisnik_id = auth.uid() and status = 'clan'
  );
$$;

create or replace function public.ime_ili(p_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif((select ime from profil where id = p_id), ''), 'bez imena');
$$;

-- Prihvaćen match: studentu stiže obaveštenje (mentor je već video zahtev,
-- pa njemu ne šaljemo duplo obaveštenje)
create or replace function public.na_novi_match()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profil where id = new.student_id and uloga = 'student') then
    raise exception 'student_id mora biti korisnik sa ulogom student.';
  end if;
  if not exists (select 1 from profil where id = new.mentor_id and uloga = 'mentor') then
    raise exception 'mentor_id mora biti korisnik sa ulogom mentor.';
  end if;

  insert into obavestenje (korisnik_id, tip, tekst, osoba_id)
  values (new.student_id, 'match',
          format('Mentor %s je prihvatio tvoj match!', ime_ili(new.mentor_id)),
          new.mentor_id);
  return new;
end $$;


-- ---------------------------------------------------------------------
-- 6. TIMOVI
-- ---------------------------------------------------------------------
create or replace function public.napravi_tim(
  p_naziv text, p_predmet text default null, p_opis text default null, p_privatan boolean default false
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  ja  uuid := auth.uid();
  kod text;
  tid uuid;
begin
  if ja is null then raise exception 'Nisi ulogovan.'; end if;
  if not exists (select 1 from profil where id = ja and uloga = 'student') then
    raise exception 'Samo student može da napravi tim.';
  end if;
  if coalesce(btrim(p_naziv), '') = '' then raise exception 'Tim mora imati naziv.'; end if;

  if p_privatan then
    loop
      kod := upper(substr(md5(gen_random_uuid()::text), 1, 6));
      exit when not exists (select 1 from tim where kod_tima = kod);
    end loop;
  end if;

  insert into tim (admin_id, naziv, predmet, opis, vidljivost, kod_tima)
  values (ja, btrim(p_naziv), nullif(btrim(p_predmet), ''), nullif(btrim(p_opis), ''),
          case when p_privatan then 'Private' else 'Public' end, kod)
  returning tim_id into tid;

  insert into tim_clan (tim_id, korisnik_id, status) values (tid, ja, 'clan');
  return tid;
end $$;

-- Student traži ulazak u tim. Javni tim: po id-u. Privatni tim: samo kodom.
create or replace function public.zatrazi_ulazak_u_tim(p_tim uuid default null, p_kod text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  ja uuid := auth.uid();
  t  tim%rowtype;
begin
  if ja is null then raise exception 'Nisi ulogovan.'; end if;
  if not exists (select 1 from profil where id = ja and uloga = 'student') then
    raise exception 'Samo student može da uđe u tim.';
  end if;

  if nullif(btrim(p_kod), '') is not null then
    select * into t from tim where kod_tima = upper(btrim(p_kod)) limit 1;
  else
    select * into t from tim where tim_id = p_tim and vidljivost is distinct from 'Private';
  end if;
  if not found then raise exception 'Tim nije pronađen.'; end if;

  if exists (select 1 from tim_clan where tim_id = t.tim_id and korisnik_id = ja) then
    raise exception 'Već si član ovog tima ili čekaš odobrenje.';
  end if;

  insert into tim_clan (tim_id, korisnik_id, status) values (t.tim_id, ja, 'ceka');

  insert into obavestenje (korisnik_id, tip, tekst, osoba_id, tim_id)
  values (t.admin_id, 'tim',
          format('%s želi da se pridruži timu „%s“.', ime_ili(ja), t.naziv),
          ja, t.tim_id);
  return t.tim_id;
end $$;

create or replace function public.odobri_clana(p_tim uuid, p_student uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t tim%rowtype;
begin
  select * into t from tim where tim_id = p_tim;
  if not found or t.admin_id is distinct from auth.uid() then
    raise exception 'Samo admin tima može da odobri ulazak.';
  end if;

  update tim_clan set status = 'clan', pridruzen_at = now()
  where tim_id = p_tim and korisnik_id = p_student and status = 'ceka';
  if not found then raise exception 'Ovaj zahtev više ne postoji.'; end if;

  -- Ako tim već ima mentora, novi član ulazi i u grupni razgovor
  if t.razgovor_id is not null then
    insert into razgovor_clan (razgovor_id, korisnik_id) values (t.razgovor_id, p_student)
    on conflict do nothing;
  end if;

  insert into obavestenje (korisnik_id, tip, tekst, osoba_id, tim_id, razgovor_id)
  values (p_student, 'tim', format('Primljen si u tim „%s“!', t.naziv),
          t.admin_id, p_tim, t.razgovor_id);
end $$;

-- Admin izbacuje člana ili odbija zahtev za ulazak
create or replace function public.ukloni_clana(p_tim uuid, p_student uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t          tim%rowtype;
  bio_status text;
begin
  select * into t from tim where tim_id = p_tim;
  if not found or t.admin_id is distinct from auth.uid() then
    raise exception 'Samo admin tima može da uklanja članove.';
  end if;
  if p_student = t.admin_id then raise exception 'Admin ne može da izbaci sebe.'; end if;

  delete from tim_clan where tim_id = p_tim and korisnik_id = p_student
  returning status into bio_status;
  if not found then raise exception 'Ovaj student nije u timu.'; end if;

  if t.razgovor_id is not null then
    delete from razgovor_clan where razgovor_id = t.razgovor_id and korisnik_id = p_student;
  end if;

  insert into obavestenje (korisnik_id, tip, tekst, osoba_id, tim_id)
  values (p_student, 'tim',
          case when bio_status = 'ceka'
               then format('Tvoj zahtev za tim „%s“ je odbijen.', t.naziv)
               else format('Uklonjen si iz tima „%s“.', t.naziv) end,
          t.admin_id, p_tim);
end $$;

create or replace function public.napusti_tim(p_tim uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  ja uuid := auth.uid();
  t  tim%rowtype;
begin
  select * into t from tim where tim_id = p_tim;
  if not found then raise exception 'Tim nije pronađen.'; end if;
  if t.admin_id = ja then raise exception 'Admin ne može da napusti tim.'; end if;

  delete from tim_clan where tim_id = p_tim and korisnik_id = ja;
  if not found then raise exception 'Nisi član ovog tima.'; end if;

  if t.razgovor_id is not null then
    delete from razgovor_clan where razgovor_id = t.razgovor_id and korisnik_id = ja;
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 7. MATCH
-- ---------------------------------------------------------------------
-- Student (p_tim = null) ili admin tima (p_tim = id tima) šalje match mentoru
-- (novija verzija u match_obostrano.sql ima drugačije parametre, pa je prvo brišemo)
drop function if exists public.posalji_match(uuid, uuid);
create or replace function public.posalji_match(p_mentor uuid, p_tim uuid default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  ja    uuid := auth.uid();
  t     tim%rowtype;
  zid   bigint;
  tekst text;
begin
  if ja is null then raise exception 'Nisi ulogovan.'; end if;
  if not exists (select 1 from profil where id = ja and uloga = 'student') then
    raise exception 'Match šalju studenti.';
  end if;
  if not exists (select 1 from profil where id = p_mentor and uloga = 'mentor') then
    raise exception 'Izabrani korisnik nije mentor.';
  end if;

  if p_tim is null then
    if je_matchovan(ja, p_mentor) then raise exception 'Već imaš match sa ovim mentorom.'; end if;
    begin
      insert into match_zahtev (mentor_id, student_id, poslao_id)
      values (p_mentor, ja, ja) returning zahtev_id into zid;
    exception when unique_violation then
      raise exception 'Već si poslao match ovom mentoru.';
    end;
    tekst := format('Student %s želi match sa tobom.', ime_ili(ja));
  else
    select * into t from tim where tim_id = p_tim;
    if not found then raise exception 'Tim nije pronađen.'; end if;
    if t.admin_id is distinct from ja then
      raise exception 'Samo admin tima može da pošalje match za tim.';
    end if;
    if t.mentor_id is not null then raise exception 'Tim već ima mentora.'; end if;
    begin
      insert into match_zahtev (mentor_id, tim_id, poslao_id)
      values (p_mentor, p_tim, ja) returning zahtev_id into zid;
    exception when unique_violation then
      raise exception 'Tim je već poslao match ovom mentoru.';
    end;
    tekst := format('Tim „%s“ (admin: %s) želi match sa tobom.', t.naziv, ime_ili(ja));
  end if;

  insert into obavestenje (korisnik_id, tip, tekst, osoba_id, zahtev_id, tim_id)
  values (p_mentor, 'match_zahtev', tekst, ja, zid, p_tim);
  return zid;
end $$;

-- Mentor prihvata ili odbija. Vraća id otvorenog razgovora (ili null ako je odbio).
create or replace function public.odgovori_na_match(p_zahtev bigint, p_prihvati boolean)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  ja  uuid := auth.uid();
  z   match_zahtev%rowtype;
  t   tim%rowtype;
  rid bigint;
begin
  select * into z from match_zahtev where zahtev_id = p_zahtev for update;
  if not found or z.mentor_id is distinct from ja then raise exception 'Zahtev ne postoji.'; end if;
  if z.status <> 'ceka' then raise exception 'Na ovaj zahtev je već odgovoreno.'; end if;

  if z.tim_id is not null then
    select * into t from tim where tim_id = z.tim_id for update;
  end if;

  -- ODBIJANJE
  if not p_prihvati then
    update match_zahtev set status = 'odbijen', datum_odgovora = now() where zahtev_id = z.zahtev_id;
    insert into obavestenje (korisnik_id, tip, tekst, osoba_id, tim_id)
    values (z.poslao_id, 'sistem',
            case when z.tim_id is null
                 then format('Mentor %s je odbio tvoj match.', ime_ili(ja))
                 else format('Mentor %s je odbio match tima „%s“.', ime_ili(ja), t.naziv) end,
            ja, z.tim_id);
    return null;
  end if;

  -- PRIHVATANJE: student
  if z.student_id is not null then
    insert into match_par (student_id, mentor_id) values (z.student_id, ja)
    on conflict (student_id, mentor_id) do nothing;      -- triger šalje obaveštenje studentu
    rid := napravi_razgovor('1na1', null, array[z.student_id]);

  -- PRIHVATANJE: tim
  else
    if t.mentor_id is not null then raise exception 'Tim je u međuvremenu dobio mentora.'; end if;

    insert into razgovor (status_razgovora, tip, naziv, mentor_id)
    values ('OTVOREN', 'grupa', t.naziv, ja)
    returning razgovor_id into rid;

    insert into razgovor_clan (razgovor_id, korisnik_id)
    select rid, korisnik_id from tim_clan
    where tim_id = t.tim_id and status = 'clan' and korisnik_id is not null
    union
    select rid, ja
    on conflict do nothing;

    update tim set mentor_id = ja, razgovor_id = rid where tim_id = t.tim_id;

    insert into obavestenje (korisnik_id, tip, tekst, osoba_id, razgovor_id, tim_id)
    select korisnik_id, 'grupa',
           format('Mentor %s je prihvatio tim „%s“. Otvoren je grupni razgovor.', ime_ili(ja), t.naziv),
           ja, rid, t.tim_id
    from tim_clan
    where tim_id = t.tim_id and status = 'clan' and korisnik_id is not null;

    -- Tim ima samo jednog mentora: ostali zahtevi tog tima otpadaju
    update match_zahtev set status = 'odbijen', datum_odgovora = now()
    where tim_id = t.tim_id and status = 'ceka' and zahtev_id <> z.zahtev_id;
  end if;

  update match_zahtev set status = 'prihvacen', datum_odgovora = now(), razgovor_id = rid
  where zahtev_id = z.zahtev_id;
  return rid;
end $$;


-- ---------------------------------------------------------------------
-- 8. BEZBEDNOST (RLS). Upis ide samo kroz funkcije iznad.
-- ---------------------------------------------------------------------
-- TIM: javne timove vide svi prijavljeni, privatne samo članovi i mentor tima
alter table public.tim enable row level security;
drop policy if exists "Dozvoli sve tim" on public.tim;
drop policy if exists "Svi mogu sve nad tim" on public.tim;
drop policy if exists "tim_citanje" on public.tim;
create policy "tim_citanje" on public.tim
  for select to authenticated
  using (vidljivost is distinct from 'Private' or je_clan_tima(tim_id) or mentor_id = auth.uid()
         or admin_id = auth.uid());

-- TIM_CLAN: članstvo vidi onaj ko vidi tim, i svako svoj red
alter table public.tim_clan enable row level security;
drop policy if exists "tim_clan_citanje" on public.tim_clan;
create policy "tim_clan_citanje" on public.tim_clan
  for select to authenticated
  using (korisnik_id = auth.uid() or exists (select 1 from tim t where t.tim_id = tim_clan.tim_id));

-- MATCH_ZAHTEV: vide ga mentor, pošiljalac, student i članovi tima
alter table public.match_zahtev enable row level security;
drop policy if exists "match_zahtev_citanje" on public.match_zahtev;
create policy "match_zahtev_citanje" on public.match_zahtev
  for select to authenticated
  using (mentor_id = auth.uid() or poslao_id = auth.uid() or student_id = auth.uid()
         or (tim_id is not null and je_clan_tima(tim_id)));
