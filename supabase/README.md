# SQL za Supabase

Ovi fajlovi opisuju bazu na kojoj sajt radi. **Ne brišite ih**: bez njih se baza ne može ponovo napraviti.
Svaki fajl se pokreće u Supabase → SQL Editor (ceo fajl odjednom).

| Redosled | Fajl | Šta radi |
|---|---|---|
| 1 | `korisnik_trigger.sql` | Upis u tabelu `korisnik` pri registraciji |
| 2 | `storage_profili.sql` | Bucket `profili` za slike profila i tima |
| 3 | `opsti_razgovor.sql` | Opšti razgovor za sve korisnike |
| 4 | `matchovanje.sql` | Timovi, članovi, match zahtevi, obaveštenja |
| 5 | `predmeti_i_timovi.sql` | Škola / predmeti / cena na profilu, kod tima od 5 znakova |
| 6 | `match_obostrano.sql` | Lajk u oba smera (student ↔ mentor, tim ↔ mentor) |
| 7 | `skriveni.sql` | Uklonjeni korisnici i timovi u pretrazi ostaju skriveni (čuva se u bazi) |
| 8 | `javni_timovi.sql` | U javni tim se ulazi odmah, u privatni i dalje preko zahteva |
| 9 (opciono) | `test_korisnici.sql` | 50 test korisnika (lozinka `Test1234!`) i 8 timova |

Ako se neki raniji fajl pokrene ponovo, posle njega ponovo pokrenite i sve fajlove koji dolaze iza njega.

## Povezane aplikacije (Nalog → Povezane aplikacije)

Povezivanje Google, Microsoft (Teams) i GitHub naloga ne traži SQL, ali traži podešavanje u Supabase-u:

1. **Authentication → Sign In / Providers**: uključite „Allow manual linking“.
2. Na istoj stranici uključite svaki provajder koji želite (Google, Azure = Microsoft, GitHub)
   i upišite Client ID i Client Secret iz te aplikacije.
   Kao „Callback URL“ u Google/GitHub/... aplikaciji upišite: `https://sefpldmmbqgmeaovahfn.supabase.co/auth/v1/callback`
3. **Authentication → URL Configuration → Redirect URLs**: dodajte adresu sajta, npr. `http://localhost:3000/**`
   (i pravu adresu sajta kad bude objavljen).

Provajder koji nije uključen samo prikaže poruku kad se klikne „Poveži“; ostatak sajta radi normalno.
Linkovi za video pozive (Meet, Teams, Zoom) ne traže nikakvo podešavanje: čuvaju se u nalogu korisnika.
