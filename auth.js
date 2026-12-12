// ===== SUPABASE konekcija =====
const SUPABASE_URL = "https://sefpldmmbqgmeaovahfn.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_1otsX05OMomWvhtSp8vjIw_-dOHDoDP";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const ULOGE = { student: "Student", mentor: "Mentor" };
const PAUZA_ZA_NOVI_KOD = 60; // sekundi (Supabase dozvoljava novi kod na ~60 s)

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

// Pamti email dok korisnik ne unese kod sa maila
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
  // Šalje jednokratni 6-cifreni kod (šablon "Magic Link" mora da sadrži {{ .Token }})
  return db.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
}

// ---------- LOGIN: samo email + lozinka ----------
async function login(form) {
  const email = form.email.value.trim();
  const password = form.password.value;

  const { error } = await db.auth.signInWithPassword({ email, password });

  if (error) {
    // Registracija je započeta, ali kod sa maila nikad nije unet -> završi sign up
    if (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message)) {
      await db.auth.resend({ type: "signup", email });
      return idiNaPotvrdu(email, "signup");
    }
    if (error.code === "invalid_credentials") {
      return prikaziPoruku(form, "Pogrešan email ili lozinka.");
    }
    return prikaziPoruku(form, "Greška: " + error.message);
  }

  location.href = "account.html";
}

// ---------- Provera da li email može da postoji ----------
// 1) format adrese, 2) da li domen (npr. gmail.com) stvarno prima poštu (MX zapis u DNS-u)
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

async function domenPrimaPostu(email) {
  const domen = email.split("@")[1].toLowerCase();
  try {
    const odg = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(domen)}&type=MX`);
    const dns = await odg.json();
    if (dns.Status !== 0) return false;                       // domen ne postoji
    return (dns.Answer || []).some(r => r.type === 15);       // ima MX zapis
  } catch {
    return true; // ako DNS provera ne uspe (nema mreže i sl.), ne blokiramo korisnika
  }
}

// ---------- SIGN UP: nalog + uloga -> kod na mail ----------
async function signUp(form) {
  const ime = form.ime.value.trim();
  const email = form.email.value.trim();
  const password = form.password.value;
  const uloga = form.uloga.value;

  if (!EMAIL_REGEX.test(email)) {
    return prikaziPoruku(form, "Email adresa nije ispravnog oblika.");
  }
  if (!(await domenPrimaPostu(email))) {
    return prikaziPoruku(form, `Domen "${email.split("@")[1]}" ne postoji ili ne prima poštu.`);
  }

  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: { data: { ime, uloga } } // čuva se u user_metadata
  });

  if (error) return prikaziPoruku(form, "Greška: " + error.message);

  // Supabase za već postojeći email vraća korisnika bez "identities"
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return prikaziPoruku(form, "Nalog sa ovim emailom već postoji. Uloguj se.");
  }

  // Ako je u Supabase-u isključen "Confirm email", sesija stiže odmah –
  // tada je gasimo i ipak šaljemo kod, da bi potvrda uvek postojala.
  if (data.session) {
    await db.auth.signOut();
    const { error: otpGreska } = await posaljiKodNaMail(email);
    if (otpGreska) return prikaziPoruku(form, "Slanje koda nije uspelo: " + otpGreska.message);
    return idiNaPotvrdu(email, "email");
  }

  idiNaPotvrdu(email, "signup");
}

// ---------- POTVRDA KODA ----------
async function potvrdiKod(form) {
  const p = citajPotvrdu();
  if (!p) return (location.href = "login.html");

  const token = form.kod.value.trim();
  const { error } = await db.auth.verifyOtp({ email: p.email, token, type: p.tip });

  if (error) return prikaziPoruku(form, "Kod nije ispravan ili je istekao.");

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

  // Dozvoli samo cifre u polju za kod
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

  const { data: { user } } = await db.auth.getUser(); // sveži podaci sa servera
  if (!user) return;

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
