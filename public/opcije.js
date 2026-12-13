// ===== ZAJEDNIČKE LISTE =====
// Isti predmeti, škole i cene se koriste u signup formi, filterima pretrage i na Home stranici.
// Učitaj ovaj fajl PRE auth.js i stranica koje ga koriste.

const SVI_PREDMETI = [
  "Matematika 1",
  "Programiranje 1",
  "Baze podataka",
  "React & Web",
  "Fizika",
  "Engleski B2",
  "Analiza",
  "Algoritmi"
];

const SVE_SKOLE = [
  "ETF Beograd",
  "FON Beograd",
  "PMF Beograd",
  "RAF Beograd",
  "Matematička gimnazija",
  "FTN Novi Sad",
  "Elektronski fakultet Niš",
  "Prva beogradska gimnazija"
];

// Cena časa u RSD po satu
const PREDLOZENE_CENE = [1000, 1200, 1500, 1800, 2000];

// Koliko predmeta student može da izabere na Home stranici
const MAX_PREDMETA_STUDENT = 3;
