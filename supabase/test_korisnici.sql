-- =====================================================================
--  TEST PODACI: 50 nasumičnih korisnika (18 mentora + 32 studenta) i 8 timova
-- =====================================================================
--  * Svi test nalozi imaju e-mail @mentormatch.test i lozinku:  Test1234!
--    (npr. prijava kao bilo koji od njih da se proba match iz druge perspektive)
--  * Pokreni POSLE svih ostalih SQL fajlova (vidi README.md), u SQL Editoru, ceo fajl odjednom.
--  * Može da se pokrene više puta: nalozi koji već postoje se preskaču.
-- =====================================================================

do $$
declare
  muska     text[] := array['Marko','Nikola','Stefan','Luka','Milan','Aleksa','Nemanja','Filip','Vuk','Lazar',
                            'Uroš','Dušan','Ognjen','Petar','Bogdan','Andrija','Mihajlo','Vladimir','Đorđe','Jovan'];
  zenska    text[] := array['Ana','Milica','Jelena','Sara','Teodora','Katarina','Jovana','Marija','Ivana','Nevena',
                            'Tamara','Anđela','Dunja','Mina','Sofija','Tijana','Kristina','Lena','Maša','Isidora'];
  prezimena text[] := array['Petrović','Jovanović','Nikolić','Marković','Đorđević','Stojanović','Ilić','Stanković',
                            'Pavlović','Milošević','Kovačević','Todorović','Popović','Lazić','Radović','Simić',
                            'Kostić','Živković','Mitrović','Savić','Lukić','Obradović','Vasić','Babić'];
  predmeti  text[] := array['Matematika 1','Programiranje 1','Baze podataka','React & Web',
                            'Fizika','Engleski B2','Analiza','Algoritmi'];
  skole     text[] := array['ETF Beograd','FON Beograd','PMF Beograd','RAF Beograd','Matematička gimnazija',
                            'FTN Novi Sad','Elektronski fakultet Niš','Prva beogradska gimnazija'];
  cene      int[]  := array[1000,1200,1500,1800,2000,2500];

  opis_mentor text[] := array[
    'Predajem već %s godina i volim kad gradivo konačno „klikne“. Radim kroz konkretne zadatke i stare rokove.',
    'Radim kao softverski inženjer, a mentorstvom se bavim %s godina. Fokus mi je na razumevanju, ne na bubanju.',
    'Asistent sam na fakultetu (%s god. iskustva). Pomažem oko kolokvijuma, ispita i projekata.',
    'Spremam studente za ispite %s godina. Časovi su opušteni, ali sa jasnim planom za svaku nedelju.'];
  opis_student text[] := array[
    'Student sam %s. godine i tražim mentora koji može da mi pomogne pred ispitni rok.',
    'Trenutno sam na %s. godini. Volim timski rad i tražim ekipu za projekat ovog semestra.',
    'Učim sam već neko vreme (%s. godina), ali mi treba neko da mi pokaže gde grešim.',
    'Na %s. godini sam i želim da popravim prosek. Najviše mi znače praktični primeri.'];

  nazivi_timova text[] := array['CodeBubbles','Algoritmi Ekipa','Null Pointeri','Baza Bandits','React Rangers',
                                'Integral Squad','Fizika Bez Muke','English Club B2'];

  studenti   uuid[] := '{}';
  uid        uuid;
  jeMentor   boolean;
  zena       boolean;
  v_ime      text;
  v_email    text;
  v_skola    text;
  v_predmeti text[];
  v_cena     int;
  v_opis     text;
  tid        uuid;
  velicina   int;
  poz        int := 1;
begin
  perform setseed(0.2024);

  for i in 1..50 loop
    jeMentor := i <= 18;
    zena     := random() < 0.5;
    v_ime    := (case when zena then zenska[1 + floor(random() * array_length(zenska, 1))::int]
                      else muska[1 + floor(random() * array_length(muska, 1))::int] end)
                || ' ' || prezimena[1 + floor(random() * array_length(prezimena, 1))::int];
    if jeMentor and random() < 0.25 then v_ime := 'Dr ' || v_ime; end if;

    v_email := lower(translate(replace(replace(v_ime, 'Dr ', ''), ' ', '.'), 'ČĆŠŽĐčćšžđ', 'CCSZDccszd'))
               || i || '@mentormatch.test';
    continue when exists (select 1 from auth.users where email = v_email);

    uid      := gen_random_uuid();
    v_skola  := skole[1 + floor(random() * array_length(skole, 1))::int];
    select array_agg(p) into v_predmeti
    from (select p from unnest(predmeti) p order by random() limit 1 + floor(random() * 3)::int) s;
    v_cena   := case when jeMentor then cene[1 + floor(random() * array_length(cene, 1))::int] end;
    v_opis   := jsonb_build_array(format(
                  case when jeMentor then opis_mentor[1 + floor(random() * 4)::int]
                       else opis_student[1 + floor(random() * 4)::int] end,
                  case when jeMentor then 2 + floor(random() * 10)::int else 1 + floor(random() * 4)::int end
                ))::text;

    -- Nalog (Supabase Auth): potvrđen e-mail, lozinka Test1234!
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', v_email,
      extensions.crypt('Test1234!', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('ime', v_ime, 'uloga', case when jeMentor then 'mentor' else 'student' end,
                         'predmeti', to_jsonb(v_predmeti), 'skole', jsonb_build_array(v_skola),
                         'cena_po_satu', v_cena),
      now() - (random() * interval '90 days'), now(),
      '', '', '', ''
    );

    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', v_email, 'email_verified', true),
            'email', now(), now(), now());

    -- Profil (triger ga pravi iz metapodataka; ovde se dopunjuje opisom i dostupnošću; bez profilne slike)
    insert into public.profil (id, ime, uloga, opis, avatar_url, skola, predmeti, cena_po_satu, slobodan_odmah)
    values (uid, v_ime, case when jeMentor then 'mentor' else 'student' end, v_opis,
            null, v_skola, v_predmeti, v_cena, random() < 0.75)
    on conflict (id) do update set
      ime = excluded.ime, uloga = excluded.uloga, opis = excluded.opis, avatar_url = excluded.avatar_url,
      skola = excluded.skola, predmeti = excluded.predmeti, cena_po_satu = excluded.cena_po_satu,
      slobodan_odmah = excluded.slobodan_odmah;

    if not jeMentor then studenti := studenti || uid; end if;
  end loop;

  -- Timovi od novih studenata (student je u najviše jednom timu); kod tima pravi triger
  for t in 1..array_length(nazivi_timova, 1) loop
    exit when studenti is null or poz > coalesce(array_length(studenti, 1), 0);
    continue when exists (select 1 from public.tim where naziv = nazivi_timova[t]
                          and admin_id in (select id from auth.users where email like '%@mentormatch.test'));
    velicina := 2 + floor(random() * 3)::int; -- 2 do 4 člana

    insert into public.tim (admin_id, naziv, predmet, vidljivost, opis, skola)
    select studenti[poz], nazivi_timova[t], predmeti[1 + floor(random() * array_length(predmeti, 1))::int],
           case when random() < 0.75 then 'Public' else 'Private' end,
           jsonb_build_array('Tražimo mentora i još članova za zajednički projekat i spremanje ispita.')::text,
           p.skola
    from public.profil p where p.id = studenti[poz]
    returning tim_id into tid;

    insert into public.tim_clan (tim_id, korisnik_id, status)
    select tid, studenti[k], 'clan'
    from generate_series(poz, least(poz + velicina - 1, array_length(studenti, 1))) k;

    poz := poz + velicina;
  end loop;
end $$;

-- Provera
select uloga, count(*) from public.profil p
join auth.users u on u.id = p.id
where u.email like '%@mentormatch.test'
group by uloga;

-- Test nalozi su ranije imali nasumične profilne slike: ovo ih uklanja (i kod već ubačenih naloga)
update public.profil set avatar_url = null
where id in (select id from auth.users where email like '%@mentormatch.test')
  and avatar_url like 'https://i.pravatar.cc/%';
