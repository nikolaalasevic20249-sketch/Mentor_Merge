-- ===== OPŠTI RAZGOVOR =====
-- Jedan zajednički razgovor u kom mogu da pišu svi prijavljeni studenti i mentori.
-- Pokreni ceo fajl jednom u Supabase -> SQL Editor. Može se pokrenuti više puta.

create table if not exists public.opsta_poruka (
  poruka_id       bigint generated always as identity primary key,
  korisnik_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sadrzaj         text not null check (char_length(btrim(sadrzaj)) between 1 and 2000),
  datum_kreiranja timestamptz not null default now()
);

create index if not exists opsta_poruka_datum_idx
  on public.opsta_poruka (datum_kreiranja desc);

-- ---------- Bezbednost (RLS) ----------
alter table public.opsta_poruka enable row level security;

drop policy if exists "opsta_poruka_citanje" on public.opsta_poruka;
create policy "opsta_poruka_citanje" on public.opsta_poruka
  for select to authenticated
  using (true);

drop policy if exists "opsta_poruka_slanje" on public.opsta_poruka;
create policy "opsta_poruka_slanje" on public.opsta_poruka
  for insert to authenticated
  with check (korisnik_id = auth.uid());

drop policy if exists "opsta_poruka_brisanje" on public.opsta_poruka;
create policy "opsta_poruka_brisanje" on public.opsta_poruka
  for delete to authenticated
  using (korisnik_id = auth.uid());

-- ---------- Realtime ----------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'opsta_poruka'
  ) then
    alter publication supabase_realtime add table public.opsta_poruka;
  end if;
end $$;
