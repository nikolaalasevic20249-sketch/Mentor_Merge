-- =====================================================================
--  SKRIVENI U PRETRAZI: korisnici i timovi koje je neko uklonio (✕ ili swipe levo)
-- =====================================================================
--  Svako vidi i menja samo svoju listu. stavka_id je id profila ili tima
--  (tekst, da bi i demo stavke mogle da se sakriju).
--  Može da se pokrene više puta.
-- =====================================================================

create table if not exists public.skrivena_stavka (
  korisnik_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  stavka_id   text not null,
  datum       timestamptz not null default now(),
  primary key (korisnik_id, stavka_id)
);

alter table public.skrivena_stavka enable row level security;

drop policy if exists "skrivena_citanje" on public.skrivena_stavka;
create policy "skrivena_citanje" on public.skrivena_stavka
  for select to authenticated using (korisnik_id = auth.uid());

drop policy if exists "skrivena_dodavanje" on public.skrivena_stavka;
create policy "skrivena_dodavanje" on public.skrivena_stavka
  for insert to authenticated with check (korisnik_id = auth.uid());

drop policy if exists "skrivena_brisanje" on public.skrivena_stavka;
create policy "skrivena_brisanje" on public.skrivena_stavka
  for delete to authenticated using (korisnik_id = auth.uid());
