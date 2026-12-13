-- =====================================================================
--  ŠKOLA / PREDMETI / CENA / DOSTUPNOST na profilu + KOD TIMA
-- =====================================================================
--  Sve je u tabeli "profil" (nju koriste Home, Nalog, pretraga i inbox):
--  * profil.skola          : škola/fakultet (mentor može više, odvojeno zarezom)
--  * profil.predmeti       : mentor -> predmeti koje predaje, student -> predmeti koji ga zanimaju
--  * profil.cena_po_satu   : cena časa za mentore (RSD / h)
--  * profil.slobodan_odmah : da li je slobodan za nove časove / saradnju
--    Škola, predmeti i cena se popunjavaju iz signup forme (Auth metapodaci ->
--    triger novi_profil), a kasnije se menjaju u Nalogu.
--  * tim.skola             : škola/fakultet tima
--  * Svaki tim pri pravljenju dobija nasumičan kod od 5 znakova (A-Z, 0-9).
--    Kodom se traži ulazak u bilo koji tim; u privatni tim samo kodom.
--    Mentori ne ulaze kodom, oni u tim dolaze preko match-a.
--  * Student može biti u najviše jednom timu (kao član ili dok čeka odobrenje).
--
--  Funkcije za frontend (db.rpc), pored onih iz matchovanje.sql:
--    napravi_tim(p_naziv, p_predmet, p_opis, p_privatan, p_skola)                     student
--    sacuvaj_tim(p_tim, p_naziv, p_predmet, p_vidljivost, p_opis, p_slike, p_skola)   admin
--    obrisi_tim(p_tim)                                                                admin
--
--  POTREBNO: prvo pokrenuti matchovanje.sql. Ovaj fajl se može pokrenuti više puta.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. PROFIL: škola, predmeti, cena, dostupnost
-- ---------------------------------------------------------------------
alter table public.profil add column if not exists skola          text;
alter table public.profil add column if not exists predmeti       text[] not null default '{}';
alter table public.profil add column if not exists cena_po_satu   integer;
alter table public.profil add column if not exists slobodan_odmah boolean not null default true;

alter table public.profil drop constraint if exists profil_cena_check;
alter table public.profil add constraint profil_cena_check
  check (cena_po_satu is null or cena_po_satu between 0 and 100000);

alter table public.tim add column if not exists skola text;

-- Ako je ranija verzija ovog fajla stavila podatke u tabelu "korisnik", prebaci ih u "profil"
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'korisnik' and column_name = 'skole') then
    execute $q$
      update public.profil p set
        predmeti     = case when p.predmeti = '{}' then coalesce(k.predmeti, '{}') else p.predmeti end,
        skola        = coalesce(p.skola, nullif(array_to_string(k.skole, ', '), '')),
        cena_po_satu = coalesce(p.cena_po_satu, k.cena_po_satu)
      from public.korisnik k
      where k.korisnik_id = p.id
    $q$;
  end if;
end $$;

-- Novi profil pri registraciji: ime, uloga + škola/predmeti/cena iz signup forme
create or replace function public.novi_profil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m          jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_predmeti text[] := '{}';
  v_skola    text;
  v_cena     integer;
begin
  if jsonb_typeof(m -> 'predmeti') = 'array' then
    v_predmeti := array(select jsonb_array_elements_text(m -> 'predmeti'));
  end if;
  if jsonb_typeof(m -> 'skole') = 'array' then
    v_skola := nullif(array_to_string(array(select jsonb_array_elements_text(m -> 'skole')), ', '), '');
  end if;
  if (m ->> 'cena_po_satu') ~ '^\d{1,6}$' then
    v_cena := (m ->> 'cena_po_satu')::integer;
  end if;

  insert into public.profil (id, ime, uloga, skola, predmeti, cena_po_satu)
  values (
    new.id,
    coalesce(m ->> 'ime', ''),
    case when m ->> 'uloga' in ('student', 'mentor') then m ->> 'uloga' end,
    v_skola,
    v_predmeti,
    v_cena
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- "korisnik" ostaje samo za ime, email i ulogu (vraća prvobitnu verziju trigera)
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

-- ---------------------------------------------------------------------
-- 2. KOD TIMA: 5 nasumičnih znakova, jedinstven, ne menja se
-- ---------------------------------------------------------------------
create or replace function public.novi_kod_tima()
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  znaci constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  kod text;
begin
  loop
    select string_agg(substr(znaci, 1 + floor(random() * 36)::int, 1), '')
    into kod
    from generate_series(1, 5);
    exit when not exists (select 1 from tim where kod_tima = kod);
  end loop;
  return kod;
end $$;

-- Postojeći timovi bez koda (ili sa starim kodom druge dužine) dobijaju nov kod.
-- Triger se pravi tek posle ovoga, jer on zaključava kod.
drop trigger if exists tim_kod on public.tim;
do $$
declare
  r record;
begin
  for r in select tim_id from public.tim where kod_tima is null or kod_tima !~ '^[A-Z0-9]{5}$' loop
    update public.tim set kod_tima = public.novi_kod_tima() where tim_id = r.tim_id;
  end loop;
end $$;

create unique index if not exists tim_kod_tima_key on public.tim (kod_tima);

create or replace function public.tim_dodeli_kod()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.kod_tima := novi_kod_tima();
  else
    new.kod_tima := old.kod_tima;   -- kod se nikad ne menja
  end if;
  return new;
end $$;

create trigger tim_kod
  before insert or update on public.tim
  for each row execute function public.tim_dodeli_kod();


-- ---------------------------------------------------------------------
-- 3. TIMOVI: pravljenje, ulazak kodom, čuvanje, brisanje
-- ---------------------------------------------------------------------
-- Stare verzije bez p_skola (da ne postoje dve funkcije istog imena)
drop function if exists public.napravi_tim(text, text, text, boolean);
drop function if exists public.sacuvaj_tim(uuid, text, text, text, text, jsonb);

create or replace function public.napravi_tim(
  p_naziv text, p_predmet text default null, p_opis text default null, p_privatan boolean default false,
  p_skola text default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  ja  uuid := auth.uid();
  tid uuid;
begin
  if ja is null then raise exception 'Nisi ulogovan.'; end if;
  if not exists (select 1 from profil where id = ja and uloga = 'student') then
    raise exception 'Samo student može da napravi tim.';
  end if;
  if exists (select 1 from tim_clan where korisnik_id = ja) then
    raise exception 'Već si u timu (ili čekaš odobrenje). Napusti ga pre pravljenja novog.';
  end if;
  if coalesce(btrim(p_naziv), '') = '' then raise exception 'Tim mora imati naziv.'; end if;

  insert into tim (admin_id, naziv, predmet, opis, vidljivost, skola)
  values (ja, btrim(p_naziv), nullif(btrim(p_predmet), ''), nullif(btrim(p_opis), ''),
          case when p_privatan then 'Private' else 'Public' end, nullif(btrim(p_skola), ''))
  returning tim_id into tid;           -- kod dodeljuje triger tim_kod

  insert into tim_clan (tim_id, korisnik_id, status) values (tid, ja, 'clan');
  return tid;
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

create or replace function public.sacuvaj_tim(
  p_tim uuid, p_naziv text, p_predmet text, p_vidljivost text, p_opis text, p_slike jsonb default '[]',
  p_skola text default null
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from tim where tim_id = p_tim and admin_id = auth.uid()) then
    raise exception 'Samo admin tima može da menja tim.';
  end if;
  if coalesce(btrim(p_naziv), '') = '' then raise exception 'Tim mora imati naziv.'; end if;
  if p_vidljivost not in ('Public', 'Private') then raise exception 'Vidljivost mora biti Public ili Private.'; end if;

  update tim set
    naziv      = btrim(p_naziv),
    predmet    = nullif(btrim(p_predmet), ''),
    vidljivost = p_vidljivost,
    opis       = p_opis,
    slike      = coalesce(p_slike, '[]'::jsonb),
    skola      = nullif(btrim(p_skola), '')
  where tim_id = p_tim;

  -- Grupni razgovor tima prati naziv tima
  update razgovor set naziv = btrim(p_naziv)
  where razgovor_id = (select razgovor_id from tim where tim_id = p_tim);
end $$;

create or replace function public.obrisi_tim(p_tim uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t tim%rowtype;
begin
  select * into t from tim where tim_id = p_tim;
  if not found or t.admin_id is distinct from auth.uid() then
    raise exception 'Samo admin tima može da obriše tim.';
  end if;

  insert into obavestenje (korisnik_id, tip, tekst, osoba_id)
  select korisnik_id, 'sistem', format('Tim „%s“ je obrisan.', t.naziv), t.admin_id
  from tim_clan
  where tim_id = p_tim and korisnik_id is distinct from t.admin_id and korisnik_id is not null;

  delete from tim where tim_id = p_tim;   -- članstva i zahtevi se brišu kaskadno
end $$;
