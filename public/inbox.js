// ===== INBOX =====
// Koristi "db" iz auth.js (auth.js se učitava pre ovog fajla).
// Potrebna je baza iz inbox_setup.sql i inbox_obavestenja.sql.

const OBAVESTENJA = "obavestenja"; // posebna vrednost za aktivniId
const OPSTI = "opsti";             // posebna vrednost za aktivniId: opšti razgovor (opsti_razgovor.sql)
const OPSTI_LIMIT = 200;           // koliko poslednjih poruka opšteg razgovora učitavamo

let ja = null;          // { id, ime, uloga }
let razgovori = [];     // svi moji razgovori
let obavestenja = [];   // moja obaveštenja (najnovija prva)
let aktivniId = null;   // šta je otvoreno desno: id razgovora, OBAVESTENJA ili OPSTI
let opstaPoslednja = null;  // poslednja poruka u opštem razgovoru (za pregled u listi)
const imena = new Map();    // id korisnika -> { ime, uloga } (autori u opštem razgovoru)
const naCekanjuUTimu = new Set(); // "timId:studentId" za zahteve za ulazak u tim koji čekaju odgovor (matchovanje.sql)

const $ = id => document.getElementById(id);

// ---------- Pomoćne funkcije ----------
function napravi(tag, klasa, tekst) {
  const el = document.createElement(tag);
  if (klasa) el.className = klasa;
  if (tekst !== undefined) el.textContent = tekst;
  return el;
}

function inicijali(ime) {
  const delovi = (ime || "?").trim().split(/\s+/);
  return ((delovi[0]?.[0] || "?") + (delovi[1]?.[0] || "")).toUpperCase();
}

function vreme(d) {
  if (!d) return "";
  const datum = new Date(d);
  const danas = new Date();
  if (datum.toDateString() === danas.toDateString()) {
    return datum.toLocaleTimeString("sr-RS", { hour: "2-digit", minute: "2-digit" });
  }
  return datum.toLocaleDateString("sr-RS", { day: "numeric", month: "numeric" });
}

function ikonaZvona() {
  const el = napravi("div", "avatar obav-ikona");
  el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
  return el;
}

// ---------- Ime razgovora zavisi od toga ko gleda ----------
// Student vidi ime mentora.
// Mentor vidi ime studenta (1 na 1) ili naziv grupe.
function naslov(r) {
  if (ja.uloga === "mentor") {
    if (r.tip === "grupa") return r.naziv || "Grupa";
    const drugi = r.clanovi.find(c => c.id !== ja.id);
    return drugi?.ime || "Student";
  }
  return r.mentor?.ime || "Mentor";
}

function podnaslov(r) {
  if (r.tip === "grupa") {
    const broj = r.clanovi.length;
    return ja.uloga === "mentor" ? `Grupa · ${broj} članova` : `Grupa „${r.naziv || ""}“ · ${broj} članova`;
  }
  return ja.uloga === "mentor" ? "Student" : "Mentor";
}

function avatar(r) {
  const el = napravi("div", "avatar", inicijali(naslov(r)));
  if (r.tip === "grupa" && ja.uloga === "mentor") el.classList.add("grupa");
  return el;
}

// ---------- Učitavanje ----------
async function init() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return; // auth.js prikazuje poruku za goste

  const { data: profil } = await db
    .from("profil")
    .select("id, ime, uloga")
    .eq("id", session.user.id)
    .maybeSingle();

  ja = profil || {
    id: session.user.id,
    ime: session.user.user_metadata?.ime || "",
    uloga: session.user.user_metadata?.uloga
  };

  // Studenti ne biraju sami s kim pričaju – razgovor počinje iz match-a
  $("novi-chat-btn").hidden = ja.uloga !== "mentor";

  imena.set(ja.id, { ime: ja.ime, uloga: ja.uloga });
  await Promise.all([ucitajRazgovore(), ucitajObavestenja(), ucitajOpstuPoslednju()]);
  pretplatiSe();
  await otvoriIzLinka();
}

// inbox.html?sa=<id korisnika> (npr. iz pretrage): otvori ili započni razgovor sa tom osobom
// inbox.html?razgovor=<id razgovora>: otvori postojeći razgovor (npr. grupni razgovor tima)
async function otvoriIzLinka() {
  const params = new URLSearchParams(location.search);
  const osobaId = params.get("sa");
  const razgovorId = Number(params.get("razgovor"));
  if (!osobaId && !razgovorId) return;

  // Ukloni parametre da se razgovor ne pravi ponovo pri osvežavanju stranice
  params.delete("sa");
  params.delete("razgovor");
  const ostatak = params.toString();
  history.replaceState(null, "", location.pathname + (ostatak ? "?" + ostatak : ""));

  if (razgovorId) {
    if (razgovori.some(r => r.id === razgovorId)) return otvoriRazgovor(razgovorId);
    if (!osobaId) return; // nisam član tog razgovora
  }
  if (osobaId === ja.id) return;

  const postojeci = postojeciRazgovorSa(osobaId);
  if (postojeci) return otvoriRazgovor(postojeci.id);

  const greska = await napraviRazgovor("1na1", null, [osobaId]);
  if (greska) alert("Razgovor nije moguće započeti: " + greska);
}

async function ucitajRazgovore() {
  const { data, error } = await db
    .from("razgovor")
    .select(`
      razgovor_id, tip, naziv, datum_kreiranja,
      mentor:profil!razgovor_mentor_fk ( id, ime ),
      clanovi:razgovor_clan ( profil ( id, ime, uloga ) )
    `)
    .order("datum_kreiranja", { ascending: false });

  if (error) {
    $("razgovori-lista").replaceChildren(napravi("div", "lista-poruka", "Greška: " + error.message));
    return;
  }

  razgovori = (data || [])
    .map(r => ({
      id: r.razgovor_id,
      tip: r.tip,
      naziv: r.naziv,
      kreiran: r.datum_kreiranja,
      mentor: r.mentor,
      clanovi: (r.clanovi || []).map(c => c.profil).filter(Boolean),
      poslednja: null
    }))
    .filter(r => r.clanovi.some(c => c.id === ja.id)); // samo razgovori u kojima sam

  // Poslednja poruka za svaki razgovor (pregled u listi)
  const ids = razgovori.map(r => r.id);
  if (ids.length) {
    const { data: poruke } = await db
      .from("poruka")
      .select("razgovor_id, sadrzaj, korisnik_id, datum_kreiranja")
      .in("razgovor_id", ids)
      .order("datum_kreiranja", { ascending: false })
      .limit(500);
    (poruke || []).forEach(p => {
      const r = razgovori.find(x => x.id === p.razgovor_id);
      if (r && !r.poslednja) r.poslednja = p;
    });
  }

  prikaziListu();
  if (aktivniId === OBAVESTENJA) prikaziObavestenja(); // dugmad "Otvori/Započni" zavise od razgovora
}

async function ucitajObavestenja() {
  const { data, error } = await db
    .from("obavestenje")
    .select(`
      obavestenje_id, tip, tekst, procitano, datum_kreiranja, razgovor_id, zahtev_id, tim_id,
      osoba:profil!obavestenje_osoba_fk ( id, ime, uloga ),
      zahtev:match_zahtev!obavestenje_zahtev_fk ( zahtev_id, status, razgovor_id )
    `)
    .eq("korisnik_id", ja.id)
    .order("datum_kreiranja", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Obaveštenja:", error.message);
    obavestenja = [];
  } else {
    obavestenja = data || [];
  }

  // Koji zahtevi za ulazak u moje timove još čekaju (za dugmad Odobri/Odbij)
  naCekanjuUTimu.clear();
  const timIds = [...new Set(obavestenja.filter(o => o.tip === "tim" && o.tim_id).map(o => o.tim_id))];
  if (timIds.length) {
    const { data: cekaju } = await db
      .from("tim_clan")
      .select("tim_id, korisnik_id")
      .eq("status", "ceka")
      .in("tim_id", timIds);
    (cekaju || []).forEach(c => naCekanjuUTimu.add(c.tim_id + ":" + c.korisnik_id));
  }

  prikaziListu();
  if (aktivniId === OBAVESTENJA) prikaziObavestenja();
}

// ---------- Opšti razgovor: podaci ----------
// Učitava imena autora koja još nemamo
async function ucitajImena(ids) {
  const nova = [...new Set(ids)].filter(id => id && !imena.has(id));
  if (!nova.length) return;
  const { data } = await db.from("profil").select("id, ime, uloga").in("id", nova);
  (data || []).forEach(p => imena.set(p.id, { ime: p.ime, uloga: p.uloga }));
  nova.forEach(id => { if (!imena.has(id)) imena.set(id, { ime: null, uloga: null }); });
}

function imeAutora(id) {
  return imena.get(id)?.ime || "Nepoznat";
}

async function ucitajOpstuPoslednju() {
  const { data, error } = await db
    .from("opsta_poruka")
    .select("*")
    .order("datum_kreiranja", { ascending: false })
    .limit(1);
  if (error) return console.error("Opšti razgovor:", error.message);
  opstaPoslednja = data[0] || null;
  if (opstaPoslednja) await ucitajImena([opstaPoslednja.korisnik_id]);
  prikaziListu();
}

function ikonaOpsti() {
  const el = napravi("div", "avatar obav-ikona");
  el.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18"/></svg>';
  return el;
}

// ---------- LEVO: lista ----------
function opstaStavka() {
  const item = napravi("button", "razgovor-item zakacen");
  item.type = "button";
  if (aktivniId === OPSTI) item.classList.add("aktivan");

  const tekst = napravi("div", "razgovor-tekst");
  const red = napravi("div", "razgovor-red");
  red.append(
    napravi("div", "razgovor-ime", "Opšti razgovor"),
    napravi("span", "razgovor-vreme", vreme(opstaPoslednja?.datum_kreiranja))
  );

  let pregled = "Razgovor za sve studente i mentore";
  if (opstaPoslednja) {
    const autor = opstaPoslednja.korisnik_id === ja.id
      ? "Ti"
      : (imeAutora(opstaPoslednja.korisnik_id).split(" ")[0]);
    pregled = `${autor}: ${opstaPoslednja.sadrzaj}`;
  }
  tekst.append(red, napravi("div", "razgovor-pregled", pregled));

  item.append(ikonaOpsti(), tekst);
  item.onclick = otvoriOpsti;
  return item;
}

function zakacenaStavka() {
  const neprocitano = obavestenja.filter(o => !o.procitano).length;
  const poslednje = obavestenja[0];

  const item = napravi("button", "razgovor-item zakacen");
  item.type = "button";
  if (aktivniId === OBAVESTENJA) item.classList.add("aktivan");

  const tekst = napravi("div", "razgovor-tekst");
  const red = napravi("div", "razgovor-red");
  red.append(
    napravi("div", "razgovor-ime", "Obaveštenja"),
    napravi("span", "razgovor-vreme", vreme(poslednje?.datum_kreiranja))
  );

  const red2 = napravi("div", "razgovor-red");
  const pregled = napravi("div", "razgovor-pregled", poslednje ? poslednje.tekst : "Ovde stižu tvoji match-evi");
  if (neprocitano) pregled.classList.add("novo");
  red2.append(pregled);
  if (neprocitano) red2.append(napravi("span", "badge", neprocitano > 99 ? "99+" : String(neprocitano)));

  tekst.append(red, red2);
  item.append(ikonaZvona(), tekst);
  item.onclick = otvoriObavestenja;
  return item;
}

function prikaziListu() {
  if (!ja) return;
  const kontejner = $("razgovori-lista");
  const filter = $("pretraga").value.trim().toLowerCase();

  // Najnovija aktivnost ide gore
  const sortirani = [...razgovori].sort((a, b) =>
    new Date(b.poslednja?.datum_kreiranja || b.kreiran) - new Date(a.poslednja?.datum_kreiranja || a.kreiran)
  );
  const vidljivi = sortirani.filter(r =>
    (naslov(r) + " " + (r.naziv || "")).toLowerCase().includes(filter)
  );

  const stavke = [zakacenaStavka(), opstaStavka()]; // Obaveštenja i opšti razgovor su uvek na vrhu

  if (!razgovori.length) {
    stavke.push(napravi("div", "lista-poruka",
      ja.uloga === "mentor"
        ? "Još nemaš razgovore. Kad dobiješ match, klikni \"+ Novi\" ili otvori Obaveštenja."
        : "Još nemaš razgovore. Kad dobiješ match sa mentorom, razgovor započinješ iz Obaveštenja."));
  } else if (!vidljivi.length) {
    stavke.push(napravi("div", "lista-poruka", "Nema rezultata."));
  }

  vidljivi.forEach(r => {
    const item = napravi("button", "razgovor-item");
    item.type = "button";
    if (r.id === aktivniId) item.classList.add("aktivan");

    const tekst = napravi("div", "razgovor-tekst");
    const red = napravi("div", "razgovor-red");
    const ime = napravi("div", "razgovor-ime", naslov(r));
    if (r.tip === "grupa" && ja.uloga !== "mentor") {
      ime.append(" ", napravi("small", "", `· ${r.naziv || "Grupa"}`));
    }
    red.append(ime, napravi("span", "razgovor-vreme", vreme(r.poslednja?.datum_kreiranja)));

    let pregled = "Nema poruka";
    if (r.poslednja) {
      const autor = r.poslednja.korisnik_id === ja.id
        ? "Ti: "
        : r.tip === "grupa"
          ? (r.clanovi.find(c => c.id === r.poslednja.korisnik_id)?.ime?.split(" ")[0] || "") + ": "
          : "";
      pregled = autor + r.poslednja.sadrzaj;
    }
    tekst.append(red, napravi("div", "razgovor-pregled", pregled));

    item.append(avatar(r), tekst);
    item.onclick = () => otvoriRazgovor(r.id);
    stavke.push(item);
  });

  kontejner.replaceChildren(...stavke);
}

$("pretraga").addEventListener("input", prikaziListu);

// ---------- DESNO: prikaz panela ----------
function prikaziPanel(koji) {
  $("prazan-chat").hidden = koji !== "prazno";
  $("aktivni-chat").hidden = koji !== "chat";
  $("obavestenja-view").hidden = koji !== "obavestenja";
  $("inbox").classList.toggle("chat-otvoren", koji !== "prazno");
}

// ---------- DESNO: obaveštenja ----------
async function otvoriObavestenja() {
  aktivniId = OBAVESTENJA;
  prikaziPanel("obavestenja");
  prikaziObavestenja();
  prikaziListu();

  // Označi sve kao pročitano (kartice ostaju istaknute dok se ne zatvore)
  const neprocitana = obavestenja.filter(o => !o.procitano);
  if (!neprocitana.length) return;
  const { error } = await db
    .from("obavestenje")
    .update({ procitano: true })
    .eq("korisnik_id", ja.id)
    .eq("procitano", false);
  if (!error) {
    neprocitana.forEach(o => { o.procitano = true; o.netomProcitano = true; });
    prikaziListu();
  }
}

function postojeciRazgovorSa(osobaId) {
  return razgovori.find(r => r.tip === "1na1" && r.clanovi.some(c => c.id === osobaId));
}

function prikaziObavestenja() {
  const lista = $("obavestenja-lista");

  if (!obavestenja.length) {
    lista.replaceChildren(napravi("div", "lista-poruka",
      "Još nema obaveštenja. Ovde ćeš videti nove match-eve i druge novosti."));
    return;
  }

  lista.replaceChildren(...obavestenja.map(o => {
    const kartica = napravi("div", "obav-kartica");
    if (!o.procitano || o.netomProcitano) kartica.classList.add("novo");

    const ikona = o.osoba
      ? napravi("div", "avatar", inicijali(o.osoba.ime))
      : ikonaZvona();

    const tekst = napravi("div", "obav-tekst");
    tekst.append(napravi("div", "", o.tekst), napravi("div", "obav-vreme", vreme(o.datum_kreiranja)));
    kartica.append(ikona, tekst);

    // Dugmad: match zahtev -> Prihvati/Odbij, ulazak u tim -> Odobri/Odbij,
    // match -> razgovor sa tom osobom, grupa -> otvori grupu
    if (o.tip === "match_zahtev" && o.zahtev) {
      kartica.append(dugmadZaMatch(o));
    } else if (o.tip === "tim" && o.osoba && naCekanjuUTimu.has(o.tim_id + ":" + o.osoba.id)) {
      kartica.append(dugmadZaTim(o));
    } else if (o.tip === "match" && o.osoba) {
      const postojeci = postojeciRazgovorSa(o.osoba.id);
      const dugme = napravi("button", "obav-btn", postojeci ? "Otvori razgovor" : "Započni razgovor");
      dugme.type = "button";
      dugme.onclick = async () => {
        if (postojeci) return otvoriRazgovor(postojeci.id);
        dugme.disabled = true;
        const greska = await napraviRazgovor("1na1", null, [o.osoba.id]);
        if (greska) { alert(greska); dugme.disabled = false; }
      };
      kartica.append(dugme);
    } else if ((o.tip === "grupa" || o.tip === "tim") && o.razgovor_id && razgovori.some(r => r.id === o.razgovor_id)) {
      const dugme = napravi("button", "obav-btn", "Otvori grupu");
      dugme.type = "button";
      dugme.onclick = () => otvoriRazgovor(o.razgovor_id);
      kartica.append(dugme);
    }

    return kartica;
  }));
}

function dugme(tekst, sekundarno = false) {
  const b = napravi("button", "obav-btn" + (sekundarno ? " sekundarno" : ""), tekst);
  b.type = "button";
  return b;
}

// Primaocu je stigao match (mentoru od studenta/tima, ili studentu/adminu tima od mentora):
// Prihvati otvara razgovor, Odbij ga odbija (supabase/match_obostrano.sql)
function dugmadZaMatch(o) {
  const z = o.zahtev;
  const kutija = napravi("div", "obav-dugmad");

  if (z.status === "prihvacen") {
    if (z.razgovor_id && razgovori.some(r => r.id === z.razgovor_id)) {
      const otvori = dugme("Otvori razgovor");
      otvori.onclick = () => otvoriRazgovor(z.razgovor_id);
      kutija.append(otvori);
    } else {
      kutija.append(napravi("span", "obav-status", "Prihvaćeno"));
    }
    return kutija;
  }
  if (z.status === "odbijen") {
    kutija.append(napravi("span", "obav-status", "Odbijeno"));
    return kutija;
  }

  const prihvati = dugme("Prihvati");
  const odbij = dugme("Odbij", true);
  const odgovori = async da => {
    prihvati.disabled = odbij.disabled = true;
    const { data: rid, error } = await db.rpc("odgovori_na_match", { p_zahtev: z.zahtev_id, p_prihvati: da });
    if (error) {
      alert(error.message);
      prihvati.disabled = odbij.disabled = false;
      return ucitajObavestenja();
    }
    z.status = da ? "prihvacen" : "odbijen";
    z.razgovor_id = rid ?? null;
    if (da && rid) {
      await ucitajRazgovore();
      return otvoriRazgovor(Number(rid));
    }
    prikaziObavestenja();
  };
  prihvati.onclick = () => odgovori(true);
  odbij.onclick = () => odgovori(false);
  kutija.append(prihvati, odbij);
  return kutija;
}

// Adminu tima je stigao zahtev za ulazak: Odobri / Odbij
function dugmadZaTim(o) {
  const kutija = napravi("div", "obav-dugmad");
  const odobri = dugme("Odobri");
  const odbij = dugme("Odbij", true);
  const odgovori = async fn => {
    odobri.disabled = odbij.disabled = true;
    const { error } = await db.rpc(fn, { p_tim: o.tim_id, p_student: o.osoba.id });
    if (error) alert(error.message);
    await ucitajObavestenja();
  };
  odobri.onclick = () => odgovori("odobri_clana");
  odbij.onclick = () => odgovori("ukloni_clana");
  kutija.append(odobri, odbij);
  return kutija;
}

// ---------- DESNO: otvoren razgovor ----------
async function otvoriRazgovor(id) {
  const r = razgovori.find(x => x.id === id);
  if (!r) return;
  zaboraviNetomProcitana();
  aktivniId = id;
  prikaziPanel("chat");
  zatvoriMeniZaPoziv();
  $("poziv-wrap").hidden = false;

  $("chat-naslov").textContent = naslov(r);
  $("chat-podnaslov").textContent = podnaslov(r);
  $("chat-avatar").replaceWith(Object.assign(avatar(r), { id: "chat-avatar" }));
  prikaziListu();

  const box = $("poruke-lista");
  box.replaceChildren(napravi("div", "lista-poruka", "Učitavanje..."));

  const { data, error } = await db
    .from("poruka")
    .select("*")
    .eq("razgovor_id", id)
    .order("datum_kreiranja", { ascending: true });

  if (aktivniId !== id) return; // u međuvremenu otvoreno nešto drugo
  box.replaceChildren();
  if (error) {
    box.append(napravi("div", "lista-poruka", "Greška: " + error.message));
    return;
  }
  if (!data.length) box.append(napravi("div", "lista-poruka", "Pošalji prvu poruku 👋"));
  data.forEach(prikaziPoruku);
  $("poruka-input").focus();
}

// ---------- DESNO: opšti razgovor ----------
async function otvoriOpsti() {
  zaboraviNetomProcitana();
  aktivniId = OPSTI;
  prikaziPanel("chat");
  zatvoriMeniZaPoziv();
  $("poziv-wrap").hidden = true; // link za poziv se ne šalje svima

  $("chat-naslov").textContent = "Opšti razgovor";
  $("chat-podnaslov").textContent = "Svi studenti i mentori";
  $("chat-avatar").replaceWith(Object.assign(ikonaOpsti(), { id: "chat-avatar" }));
  prikaziListu();

  const box = $("poruke-lista");
  box.replaceChildren(napravi("div", "lista-poruka", "Učitavanje..."));

  const { data, error } = await db
    .from("opsta_poruka")
    .select("*")
    .order("datum_kreiranja", { ascending: false })
    .limit(OPSTI_LIMIT);

  if (aktivniId !== OPSTI) return;
  box.replaceChildren();
  if (error) {
    box.append(napravi("div", "lista-poruka", "Greška: " + error.message));
    return;
  }
  const poruke = data.reverse(); // najstarije gore
  await ucitajImena(poruke.map(p => p.korisnik_id));
  if (aktivniId !== OPSTI) return;

  if (!poruke.length) box.append(napravi("div", "lista-poruka", "Pošalji prvu poruku svima 👋"));
  poruke.forEach(p => prikaziPoruku(p, imeSaUlogom(p.korisnik_id)));
  $("poruka-input").focus();
}

function imeSaUlogom(id) {
  const u = imena.get(id)?.uloga;
  const uloga = u ? ULOGE[String(u).toLowerCase()] : null;
  return imeAutora(id) + (uloga ? ` · ${uloga}` : "");
}

// autorIme: ako je zadato, prikazuje se iznad tuđe poruke (opšti razgovor)
function prikaziPoruku(p, autorIme) {
  const box = $("poruke-lista");
  box.querySelector(".lista-poruka")?.remove();

  const r = p.razgovor_id ? razgovori.find(x => x.id === p.razgovor_id) : null;
  const moja = p.korisnik_id === ja.id;
  const div = napravi("div", `msg ${moja ? "mine" : "other"}`);

  // U grupi i opštem razgovoru se iznad tuđe poruke vidi ko je piše
  if (!moja && autorIme) {
    div.append(napravi("div", "msg-autor", autorIme));
  } else if (!moja && r?.tip === "grupa") {
    const autor = r.clanovi.find(c => c.id === p.korisnik_id)?.ime || "Nepoznat";
    div.append(napravi("div", "msg-autor", autor));
  }
  div.append(tekstSaLinkovima(p.sadrzaj), napravi("div", "msg-vreme", vreme(p.datum_kreiranja)));

  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

// Tekst poruke u kome se na http(s) linkove može kliknuti (npr. link za Meet ili Teams).
// Gradi se preko DOM-a, bez innerHTML, pa tekst poruke ne može da ubaci HTML.
function tekstSaLinkovima(tekst) {
  const div = napravi("div", "");
  String(tekst ?? "").split(/(https?:\/\/[^\s<>"]+)/g).forEach((deo, i) => {
    if (i % 2 === 0) {
      if (deo) div.append(deo);
      return;
    }
    // Interpunkcija na kraju rečenice nije deo linka
    const [, url, kraj] = deo.match(/^(.*?)([.,!?;:)\]]*)$/);
    const a = napravi("a", "", url);
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    div.append(a);
    if (kraj) div.append(kraj);
  });
  return div;
}

function zaboraviNetomProcitana() {
  obavestenja.forEach(o => delete o.netomProcitano);
}

// Strelica "nazad" (vidi se samo na telefonu)
document.querySelectorAll(".inbox-chat .back-btn").forEach(b => {
  b.onclick = () => {
    zaboraviNetomProcitana();
    aktivniId = null;
    prikaziPanel("prazno");
    prikaziListu();
  };
});

// ---------- Slanje poruke ----------
// Šalje tekst u otvoren razgovor (ili opšti razgovor). Vraća true ako je poslato.
async function posaljiTekst(tekst) {
  if (aktivniId !== OPSTI && typeof aktivniId !== "number") return false;

  const { error } = aktivniId === OPSTI
    ? await db.from("opsta_poruka").insert([{ korisnik_id: ja.id, sadrzaj: tekst }])
    : await db.from("poruka").insert([{
        razgovor_id: aktivniId,
        korisnik_id: ja.id,
        sadrzaj: tekst
      }]);
  if (error) {
    alert("Greška pri slanju: " + error.message);
    return false;
  }
  return true;
}

$("poruka-forma").onsubmit = async e => {
  e.preventDefault();
  const input = $("poruka-input");
  const tekst = input.value.trim();
  if (!tekst) return;

  // Nalepljen samo link za poziv (u privatnom ili grupnom razgovoru) -> poruka o pozivu
  const a = aktivniId !== OPSTI ? aplikacijaZaLink(tekst) : null;
  input.value = "";
  if (!(await posaljiTekst(a ? porukaZaPoziv(a, tekst) : tekst))) input.value = tekst;
};

// ---------- Video poziv: Meet / Teams / Zoom ----------
// Linkovi za sastanke se čuvaju u Nalogu -> Povezane aplikacije (user_metadata.pozivi, vidi opcije.js).
function zatvoriMeniZaPoziv() {
  $("poziv-meni").hidden = true;
  $("poziv-btn").setAttribute("aria-expanded", "false");
}

$("poziv-btn").onclick = async () => {
  const meni = $("poziv-meni");
  if (!meni.hidden) return zatvoriMeniZaPoziv();

  const zaRazgovor = aktivniId; // meni važi za razgovor koji je bio otvoren kad je kliknuto
  const { data: { user } } = await db.auth.getUser();
  if (aktivniId !== zaRazgovor) return;
  const linkovi = ispravniLinkoviZaPoziv(user);

  const stavke = [napravi("div", "poziv-naslov", "Pošalji link za video poziv")];
  APLIKACIJE_ZA_POZIV.forEach(a => {
    if (linkovi[a.id]) {
      const b = napravi("button", "poziv-stavka", `📹 ${a.naziv}`);
      b.type = "button";
      b.title = linkovi[a.id];
      b.onclick = async () => {
        zatvoriMeniZaPoziv();
        await posaljiTekst(porukaZaPoziv(a, linkovi[a.id]));
      };
      stavke.push(b);
    }
    // Novi sastanak: aplikacija se otvara u novom tabu, a ovde se nalepi njen link
    const l = napravi("a", "poziv-stavka sporedno", `Napravi novi ${a.naziv} sastanak ↗`);
    l.href = a.novi;
    l.target = "_blank";
    l.rel = "noopener noreferrer";
    l.onclick = () => prikaziUnosLinka(a); // pregledač i dalje otvara link u novom tabu
    stavke.push(l);
  });

  const podesi = napravi("a", "poziv-podesi",
    Object.keys(linkovi).length ? "Izmeni svoje linkove u Nalogu →" : "Sačuvaj svoje linkove u Nalogu →");
  podesi.href = "account.html#aplikacije";
  stavke.push(podesi);

  meni.replaceChildren(...stavke);
  meni.hidden = false;
  $("poziv-btn").setAttribute("aria-expanded", "true");
};

// Poruka koja drugoj strani javlja da je napravljen poziv, sa linkom
function porukaZaPoziv(a, link) {
  return `📹 ${ja.ime || "Korisnik"} je napravio/la ${a.naziv} poziv. Pridruži se: ${link}`;
}

// Ako je cela poruka samo link za Meet / Teams / Zoom, šalje se kao obaveštenje o pozivu
function aplikacijaZaLink(tekst) {
  return APLIKACIJE_ZA_POZIV.find(a => a.obrazac.test(tekst)) || null;
}

// Posle "Napravi novi sastanak": u meniju se nalepi link iz aplikacije i pošalje u razgovor
function prikaziUnosLinka(a) {
  const meni = $("poziv-meni");
  const forma = napravi("form", "poziv-unos-forma");
  const input = document.createElement("input");
  input.type = "url";
  input.required = true;
  input.placeholder = a.primer;
  const greska = napravi("div", "poziv-greska");
  const posalji = napravi("button", "obav-btn", "Pošalji poziv");
  posalji.type = "submit";
  forma.append(input, greska, posalji);

  forma.onsubmit = async e => {
    e.preventDefault();
    const link = input.value.trim();
    if (!a.obrazac.test(link)) {
      greska.textContent = `To nije ${a.naziv} link. Primer: ${a.primer}`;
      return;
    }
    posalji.disabled = true;
    if (await posaljiTekst(porukaZaPoziv(a, link))) zatvoriMeniZaPoziv();
    else posalji.disabled = false;
  };

  meni.replaceChildren(
    napravi("div", "poziv-naslov", `Napravi sastanak u ${a.naziv}, kopiraj link i nalepi ga ovde:`),
    forma
  );
  meni.hidden = false;
  setTimeout(() => input.focus(), 0);
}

// Klik van menija ga zatvara
document.addEventListener("click", e => {
  if (!e.target.isConnected) return; // kliknuta stavka je upravo zamenjena novim sadržajem menija
  if (!$("poziv-wrap").contains(e.target)) zatvoriMeniZaPoziv();
});

// ---------- Realtime: poruke, razgovori, obaveštenja ----------
function pretplatiSe() {
  db.channel("inbox-" + ja.id)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "poruka" }, ({ new: p }) => {
      const r = razgovori.find(x => x.id === p.razgovor_id);
      if (!r) return ucitajRazgovore(); // poruka iz razgovora koji još nemamo u listi
      r.poslednja = p;
      if (p.razgovor_id === aktivniId) prikaziPoruku(p);
      prikaziListu();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "opsta_poruka" }, async ({ new: p }) => {
      await ucitajImena([p.korisnik_id]);
      opstaPoslednja = p;
      if (aktivniId === OPSTI) prikaziPoruku(p, imeSaUlogom(p.korisnik_id));
      prikaziListu();
    })
    .on("postgres_changes",
      { event: "INSERT", schema: "public", table: "razgovor_clan", filter: `korisnik_id=eq.${ja.id}` },
      () => ucitajRazgovore() // neko je započeo razgovor sa mnom ili me dodao u grupu
    )
    .on("postgres_changes",
      { event: "INSERT", schema: "public", table: "obavestenje", filter: `korisnik_id=eq.${ja.id}` },
      () => ucitajObavestenja() // novi match ili drugo obaveštenje
    )
    .subscribe();
}

// ---------- Novi razgovor (samo mentor, samo matchovani studenti) ----------
let modalTip = "1na1";
let ljudi = [];
const izabrani = new Set();

function modalPoruka(tekst) {
  $("novi-modal").querySelector(".form-msg").textContent = tekst;
}

$("novi-chat-btn").onclick = async () => {
  if (ja.uloga !== "mentor") return;
  izabrani.clear();
  $("ljudi-pretraga").value = "";
  $("grupa-naziv").value = "";
  modalPoruka("");
  $("modal-tabovi").hidden = false;
  postaviTip("1na1");
  $("novi-modal").hidden = false;

  $("ljudi-lista").replaceChildren(napravi("div", "lista-poruka", "Učitavanje..."));
  const { data, error } = await db
    .from("match_par")
    .select("student:profil!match_par_student_fk ( id, ime )")
    .eq("mentor_id", ja.id);
  if (error) return modalPoruka("Greška: " + error.message);

  ljudi = (data || [])
    .map(m => m.student)
    .filter(Boolean)
    .sort((a, b) => (a.ime || "").localeCompare(b.ime || "", "sr"));
  prikaziLjude();
};

function postaviTip(tip) {
  modalTip = tip;
  const grupa = tip === "grupa";
  $("modal-naslov").textContent = grupa ? "Nova grupa" : "Razgovor sa studentom";
  $("grupa-naziv").hidden = !grupa;
  $("napravi-grupu").hidden = !grupa;
  $("modal-tabovi").querySelectorAll("button").forEach(b =>
    b.classList.toggle("aktivan", b.dataset.tip === tip)
  );
  prikaziLjude();
}

$("modal-tabovi").querySelectorAll("button").forEach(b => {
  b.onclick = () => postaviTip(b.dataset.tip);
});

function prikaziLjude() {
  const lista = $("ljudi-lista");
  const filter = $("ljudi-pretraga").value.trim().toLowerCase();
  const vidljivi = ljudi.filter(o => (o.ime || "").toLowerCase().includes(filter));

  if (!vidljivi.length) {
    lista.replaceChildren(napravi("div", "lista-poruka",
      ljudi.length ? "Nema rezultata." : "Još nemaš match-eve sa studentima."));
    return;
  }

  lista.replaceChildren(...vidljivi.map(o => {
    const red = napravi(modalTip === "grupa" ? "label" : "button", "osoba");
    if (modalTip === "grupa") {
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = izabrani.has(o.id);
      cb.onchange = () => (cb.checked ? izabrani.add(o.id) : izabrani.delete(o.id));
      red.append(cb);
    } else {
      red.type = "button";
      red.onclick = async () => {
        const greska = await napraviRazgovor("1na1", null, [o.id]);
        if (greska) modalPoruka(greska);
      };
    }
    red.append(napravi("div", "avatar", inicijali(o.ime)), napravi("span", "", o.ime || "Bez imena"));
    return red;
  }));
}

$("ljudi-pretraga").addEventListener("input", prikaziLjude);

$("napravi-grupu").onclick = async () => {
  const naziv = $("grupa-naziv").value.trim();
  if (!naziv) return modalPoruka("Upiši naziv grupe.");
  if (!izabrani.size) return modalPoruka("Izaberi bar jednog studenta.");
  const greska = await napraviRazgovor("grupa", naziv, [...izabrani]);
  if (greska) modalPoruka(greska);
};

// Vraća tekst greške, ili null ako je uspelo
async function napraviRazgovor(tip, naziv, clanovi) {
  const { data: id, error } = await db.rpc("napravi_razgovor", {
    p_tip: tip,
    p_naziv: naziv,
    p_clanovi: clanovi
  });
  if (error) return error.message;

  $("novi-modal").hidden = true;
  await ucitajRazgovore();
  otvoriRazgovor(Number(id));
  return null;
}

$("modal-otkazi").onclick = () => ($("novi-modal").hidden = true);
$("novi-modal").addEventListener("click", e => {
  if (e.target.id === "novi-modal") $("novi-modal").hidden = true;
});

init();
