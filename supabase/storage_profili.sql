-- ===== STORAGE ZA PROFILNE SLIKE =====
-- Bucket "profili": avatar i galerija sa stranice naloga (account.jsx).
-- Svaki korisnik upisuje samo u svoj folder: profili/<id korisnika>/...
-- Pokreni ceo fajl jednom u Supabase -> SQL Editor. Može se pokrenuti više puta.

insert into storage.buckets (id, name, public)
values ('profili', 'profili', true)
on conflict (id) do update set public = true;

drop policy if exists "profili_citanje" on storage.objects;
create policy "profili_citanje" on storage.objects
  for select
  using (bucket_id = 'profili');

drop policy if exists "profili_upload" on storage.objects;
create policy "profili_upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'profili' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "profili_izmena" on storage.objects;
create policy "profili_izmena" on storage.objects
  for update to authenticated
  using (bucket_id = 'profili' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "profili_brisanje" on storage.objects;
create policy "profili_brisanje" on storage.objects
  for delete to authenticated
  using (bucket_id = 'profili' and (storage.foldername(name))[1] = auth.uid()::text);
