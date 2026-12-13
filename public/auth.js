// ===== SUPABASE konekcija =====
const SUPABASE_URL = "https://sefpldmmbqgmeaovahfn.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_1otsX05OMomWvhtSp8vjIw_-dOHDoDP";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const ULOGE = { student: "Student", mentor: "Mentor" };
const PAUZA_ZA_NOVI_KOD = 60;

// ---------- Pomoćne funkcije ----------
function prikaziPoruku(form, tekst, ok = false) {
  const el = form.querySelector(".form-msg");
  if (!el) { if (tekst) alert(tekst); return; }
  el.textContent = tekst;
  el.classList.toggle("ok", ok);
}

function zakljucaj(form, da) {
  const b = form.querySelector("button[type=submit]");
  if (b) b.disabled = da;
}

// Upisuje ili ažurira korisnika u javnoj tabeli "korisnik"
async function sacuvajKorisnikaUBazi(user, fallbackIme = null, fallbackUloga = null) {
  if (!user) return;
  const m = user.user_metadata || {};
  const ulogaFormatirana = (fallbackUloga || m.uloga || "student").toUpperCase();

  const { error } = await db.from("korisnik").upsert([{
    korisnik_id: user.id,
    email: user.email,
    ime_i_prezime: fallbackIme || m.ime || user.email.split("@")[0],
    uloga: ulogaFormatirana
  }], { onConflict: "korisnik_id" });

  if (error) console.error("Greška pri upisu u tabelu korisnik:", error.message);
}

function idiNaPotvrdu(email, tip) {
  sessionStorage.setItem("potvrda", JSON.stringify({ email, tip }));
  location.href = "verify.html";
}

function citajPotvrdu() {
  try { return JSON.parse(sessionStorage.getItem("potvrda")); } catch { return null; }
}

async function trenutniKorisnik() {
  const { data: { session } } = await db.auth.getSession();
  return session ? session.user : null;
}

async function posaljiKodNaMail(email) {
  return db.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
}

// ---------- LOGIN ----------
async function login(form) {
  const email = form.email.value.trim();
  const password = form.password.value;

  const { data, error } = await db.auth.signInWithPassword({ email, password });

  if (error) {
    if (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message)) {
      await db.auth.resend({ type: "signup", email });
      return idiNaPotvrdu(email, "signup");
    }
    if (error.code === "invalid_credentials") {
      return prikaziPoruku(form, "Pogrešan email ili lozinka.");
    }
    return prikaziPoruku(form, "Greška: " + error.message);
  }

  if (data.user) {
    await sacuvajKorisnikaUBazi(data.user);
  }

  location.href = "account.html";
}

// ---------- Provera domena ----------
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

async function domenPrimaPostu(email) {
  const domen = email.split("@")[1].toLowerCase();
  try {
    const odg = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(domen)}&type=MX`);
    const dns = await odg.json();
    if (dns.Status !== 0) return false;
    return (dns.Answer || []).some(r => r.type === 15);
  } catch {
    return true;
  }
}

// ---------- SIGN UP: dodatna polja za mentora / studenta ----------
// Liste dolaze iz opcije.js (iste kao filteri u pretrazi)
function napraviCipove(kontejner, ime, vrednosti) {
  kontejner.replaceChildren(...vrednosti.map(v => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = ime;
    input.value = v;
    const span = document.createElement("span");
    span.textContent = v;
    label.append(input, span);
    return label;
  }));
}

function napraviOpcije(select, prazno, vrednosti, natpis = v => v) {
  const prva = new Option(prazno, "");
  prva.disabled = true;
  prva.selected = true;
  select.replaceChildren(prva, ...vrednosti.map(v => new Option(natpis(v), String(v))));
}

function pripremiSignupFormu() {
  const form = document.getElementById("signup-form");
  if (!form || typeof SVI_PREDMETI === "undefined") return;

  napraviCipove(document.getElementById("mentor-predmeti"), "predmeti", SVI_PREDMETI);
  napraviCipove(document.getElementById("mentor-skole"), "skole", SVE_SKOLE);
  napraviOpcije(document.getElementById("mentor-cena"), "Izaberi cenu po satu", PREDLOZENE_CENE,
    c => `${c.toLocaleString("sr-RS")} RSD / h`);
  napraviOpcije(document.getElementById("student-skola"), "Izaberi školu ili fakultet", SVE_SKOLE);

  const prikaziPolja = () => {
    const uloga = form.querySelector("input[name=uloga]:checked")?.value;
    [["mentor-polja", "mentor"], ["student-polja", "student"]].forEach(([id, za]) => {
      const blok = document.getElementById(id);
      blok.hidden = uloga !== za;
      // Sakrivena polja ne smeju da blokiraju slanje forme
      blok.querySelectorAll("input, select").forEach(el => (el.disabled = blok.hidden));
    });
  };
  form.querySelectorAll("input[name=uloga]").forEach(r => r.addEventListener("change", prikaziPolja));
  prikaziPolja();
}
pripremiSignupFormu();

function izabrano(form, ime) {
  return [...form.querySelectorAll(`input[name=${ime}]:checked`)].map(i => i.value);
}

// ---------- SIGN UP ----------
async function signUp(form) {
  const ime = form.ime.value.trim();
  const email = form.email.value.trim();
  const password = form.password.value;
  const uloga = form.uloga.value;

  // Predmeti, škole i cena idu u Auth metapodatke; triger ih upisuje u tabelu "korisnik"
  const dodatno = {};
  if (uloga === "mentor") {
    dodatno.predmeti = izabrano(form, "predmeti");
    dodatno.skole = izabrano(form, "skole");
    dodatno.cena_po_satu = Number(form.cena.value);
    if (!dodatno.predmeti.length) return prikaziPoruku(form, "Izaberi bar jedan predmet koji predaješ.");
    if (!dodatno.cena_po_satu) return prikaziPoruku(form, "Izaberi cenu časa.");
    if (!dodatno.skole.length) return prikaziPoruku(form, "Izaberi bar jednu školu ili fakultet.");
  } else if (uloga === "student") {
    if (!form.skola.value) return prikaziPoruku(form, "Izaberi školu ili fakultet.");
    dodatno.skole = [form.skola.value];
  }

  if (!EMAIL_REGEX.test(email)) {
    return prikaziPoruku(form, "Email adresa nije ispravnog oblika.");
  }
  if (!(await domenPrimaPostu(email))) {
    return prikaziPoruku(form, `Domen "${email.split("@")[1]}" ne postoji ili ne prima poštu.`);
  }

  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: { data: { ime, uloga, ...dodatno } }
  });

  if (error) return prikaziPoruku(form, "Greška: " + error.message);

  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return prikaziPoruku(form, "Nalog sa ovim emailom već postoji. Uloguj se.");
  }

  // Odmah upisujemo u tabelu "korisnik" čim nalog nastane
  if (data.user) {
    await sacuvajKorisnikaUBazi(data.user, ime, uloga);
  }

  // Ako je u Supabase-u isključen "Confirm email", sesija je odmah aktivna -> idi direktno na profil
  if (data.session) {
    location.href = "account.html";
    return;
  }

  // Ako je uključen "Confirm email" -> idi na unos koda
  idiNaPotvrdu(email, "signup");
}

// ---------- POTVRDA KODA ----------
async function potvrdiKod(form) {
  const p = citajPotvrdu();
  if (!p) return (location.href = "login.html");

  const token = form.kod.value.trim();
  const { data, error } = await db.auth.verifyOtp({ email: p.email, token, type: p.tip });

  if (error) return prikaziPoruku(form, "Kod nije ispravan ili je istekao.");

  if (data && data.user) {
    await sacuvajKorisnikaUBazi(data.user);
  }

  sessionStorage.removeItem("potvrda");
  location.href = "account.html";
}

function posaljiPonovo(p) {
  if (p.tip === "signup") return db.auth.resend({ type: "signup", email: p.email });
  return posaljiKodNaMail(p.email);
}

function pokreniStranicuPotvrde() {
  const form = document.getElementById("verify-form");
  if (!form) return;

  const p = citajPotvrdu();
  if (!p) { location.href = "login.html"; return; }

  document.getElementById("potvrda-email").textContent = p.email;

  form.kod.addEventListener("input", () => {
    form.kod.value = form.kod.value.replace(/\D/g, "").slice(0, 6);
  });

  const dugme = document.getElementById("posalji-ponovo");
  let tajmer;
  function odbrojavaj(s) {
    clearInterval(tajmer);
    dugme.disabled = true;
    dugme.textContent = `Pošalji kod ponovo (${s})`;
    tajmer = setInterval(() => {
      s--;
      if (s <= 0) {
        clearInterval(tajmer);
        dugme.disabled = false;
        dugme.textContent = "Pošalji kod ponovo";
      } else {
        dugme.textContent = `Pošalji kod ponovo (${s})`;
      }
    }, 1000);
  }
  odbrojavaj(PAUZA_ZA_NOVI_KOD);

  dugme.addEventListener("click", async () => {
    dugme.disabled = true;
    const { error } = await posaljiPonovo(p);
    if (error) {
      prikaziPoruku(form, "Greška: " + error.message);
      dugme.disabled = false;
    } else {
      prikaziPoruku(form, "Novi kod je poslat na mail.", true);
      odbrojavaj(PAUZA_ZA_NOVI_KOD);
    }
  });
}

// ---------- LOGOUT ----------
async function logout() {
  await db.auth.signOut();
  location.href = "index.html";
}

// ---------- STRANICA NALOGA ----------
async function prikaziNalog() {
  const el = document.getElementById("nalog-info");
  if (!el) return;

  const { data: { user } } = await db.auth.getUser();
  if (!user) return;

  // Osigurava upis u bazu i kad korisnik samo otvori account.html
  await sacuvajKorisnikaUBazi(user);

  const m = user.user_metadata || {};
  const datum = d => (d ? new Date(d).toLocaleString("sr-RS") : "—");

  const redovi = [
    ["Ime i prezime", m.ime || "—"],
    ["Email", user.email],
    ["Uloga", ULOGE[m.uloga] || "—"],
    ["Email potvrđen", datum(user.email_confirmed_at)],
    ["Nalog kreiran", datum(user.created_at)],
    ["Poslednja prijava", datum(user.last_sign_in_at)],
    ["ID korisnika", user.id]
  ];

  el.innerHTML = "";
  redovi.forEach(([naziv, vrednost]) => {
    const red = document.createElement("div");
    red.className = "info-row";
    const n = document.createElement("span");
    n.className = "info-label";
    n.textContent = naziv;
    const v = document.createElement("span");
    v.className = "info-value";
    v.textContent = vrednost;
    red.append(n, v);
    el.appendChild(red);
  });
}

// ---------- Forme ----------
function handleForm(id, action) {
  const form = document.getElementById(id);
  if (!form) return;
  form.addEventListener("submit", async e => {
    e.preventDefault();
    prikaziPoruku(form, "");
    zakljucaj(form, true);
    try {
      await action(form);
    } catch (err) {
      prikaziPoruku(form, "Greška: " + err.message);
    }
    zakljucaj(form, false);
  });
}
handleForm("login-form", login);
handleForm("signup-form", signUp);
handleForm("verify-form", potvrdiKod);
pokreniStranicuPotvrde();

// ---------- Prikazuje i sakriva delove stranice ----------
(async () => {
  const user = await trenutniKorisnik();
  document.querySelectorAll(".guest").forEach(el => (el.hidden = !!user));
  document.querySelectorAll(".user").forEach(el => (el.hidden = !user));
  if (user) prikaziNalog();
})();
