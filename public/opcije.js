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

// ===== POVEZANE APLIKACIJE (Nalog -> "Povezane aplikacije") =====
// Spoljni nalozi koji se povezuju sa MentorMatch nalogom preko Supabase Auth (linkIdentity).
// Svaki provajder mora biti uključen u Supabase: Authentication -> Sign In / Providers.
// "provider" je naziv provajdera u Supabase-u (Microsoft se tamo zove "azure").
const SPOLJNI_NALOZI = [
  { provider: "google", naziv: "Google", opis: "Gmail, Google Meet i Kalendar", boja: "#4285F4" },
  { provider: "azure", naziv: "Microsoft", opis: "Teams i Outlook", boja: "#2F7CD3", scopes: "email" },
  { provider: "github", naziv: "GitHub", opis: "Projekti i kod", boja: "#24292F" },
  { provider: "discord", naziv: "Discord", opis: "Zajednice i glasovni kanali", boja: "#5865F2" },
  { provider: "linkedin_oidc", naziv: "LinkedIn", opis: "Profesionalni profil", boja: "#0A66C2" }
];

// Aplikacije za video pozive: korisnik u Nalogu sačuva svoj link za sastanak,
// a u inboxu ga dugmetom 📹 šalje u razgovor.
const APLIKACIJE_ZA_POZIV = [
  {
    id: "meet",
    naziv: "Google Meet",
    primer: "https://meet.google.com/abc-defg-hij",
    obrazac: /^https:\/\/meet\.google\.com\/[a-z0-9-]+\/?$/i,
    novi: "https://meet.google.com/new"
  },
  {
    id: "teams",
    naziv: "Microsoft Teams",
    primer: "https://teams.microsoft.com/l/meetup-join/...",
    obrazac: /^https:\/\/teams\.(microsoft|live)\.com\/\S+$/i,
    novi: "https://teams.microsoft.com/"
  },
  {
    id: "zoom",
    naziv: "Zoom",
    primer: "https://us05web.zoom.us/j/1234567890",
    obrazac: /^https:\/\/([a-z0-9-]+\.)?zoom\.us\/\S+$/i,
    novi: "https://zoom.us/start/videomeeting"
  }
];

// Sačuvani linkovi za pozive iz Auth metapodataka (vidi ih samo vlasnik naloga)
function ispravniLinkoviZaPoziv(user) {
  const sacuvano = (user && user.user_metadata && user.user_metadata.pozivi) || {};
  const rezultat = {};
  APLIKACIJE_ZA_POZIV.forEach((a) => {
    const link = typeof sacuvano[a.id] === "string" ? sacuvano[a.id].trim() : "";
    if (link && a.obrazac.test(link)) rezultat[a.id] = link;
  });
  return rezultat;
}
