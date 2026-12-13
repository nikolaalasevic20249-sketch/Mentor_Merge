// ===== INBOX (MentoMerge) =====
const OBAVESTENJA = "obavestenja";

let ja = null;              // { id, ime, uloga }
let razgovori = [];         // svi moji razgovori
let obavestenja = [];       // moja obaveštenja
let aktivniId = null;       // id razgovora ili OBAVESTENJA
let mojiTimovi = [];        // timovi u kojima sam (za proveru admina grupe)
let sviMatchovani = [];     // svi korisnici sa kojima imam match (mentori i studenti)
let aktivniReqId = null;    // poruka_id za koji se trenutno bira fajl
let reqRezim = "svako";     // "svako" | "jedan"
const naCekanjuUTimu = new Set();

const $ = id => document.getElementById(id);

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

function formatVelicina(b) {
  if (!b) return "";
  if (b < 1024) return b + " B";
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + " KB";
  return (b / (1024 * 1024)).toFixed(1) + " MB";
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

// ---------- Mute i pročitane poruke (localStorage po korisniku) ----------
function getMutirani() {
  try { return JSON.parse(localStorage.getItem(`mm_muted_${ja.id}`) || "[]"); } catch { return []; }
}
function jeMutiran(rid) {
  return getMutirani().includes(rid);
}
function toggleMute(rid) {
  const lista = getMutirani();
  const novi = lista.includes(rid) ? lista.filter(x => x !== rid) : [...lista, rid];
  localStorage.setItem(`mm_muted_${ja.id}`, JSON.stringify(novi));
  if (typeof window.osveziInboxBadge === "function") window.osveziInboxBadge();
  return novi.includes(rid);
}
function oznaciRazgovorProcitanim(rid) {
  if (typeof rid !== "number") return;
  try {
    const mapa = JSON.parse(localStorage.getItem(`mm_read_${ja.id}`) || "{}");
    mapa[rid] = Date.now();
    localStorage.setItem(`mm_read_${ja.id}`, JSON.stringify(mapa));
  } catch {}
  if (typeof window.osveziInboxBadge === "function") window.osveziInboxBadge();
}
function imaNeprocitanoURazgovoru(r) {
  if (!r.poslednja || r.poslednja.korisnik_id === ja.id || jeMutiran(r.id)) return false;
  try {
    const mapa = JSON.parse(localStorage.getItem(`mm_read_${ja.id}`) || "{}");
    return new Date(r.poslednja.datum_kreiranja).getTime() > (mapa[r.id] || 0);
  } catch { return false; }
}

// ---------- Naziv i avatar razgovora ----------
function naslov(r) {
  if (r.tip === "grupa") return r.naziv || "Grupni razgovor";
  const drugi = r.clanovi.find(c => c.id !== ja.id);
  return drugi?.ime || r.mentor?.ime || "Razgovor";
}

function podnaslov(r) {
  if (r.tip === "grupa") {
    const muteTxt = jeMutiran(r.id) ? " · 🔇 Mutirano" : "";
    return `Grupa · ${r.clanovi.length} članova${muteTxt}`;
  }
  return String(ja.uloga).toLowerCase() === "mentor" ? "Student" : "Mentor";
}

function avatar(r) {
  const el = napravi("div", "avatar", inicijali(naslov(r)));
  if (r.tip === "grupa") el.classList.add("grupa");
  return el;
}

// ---------- Da li sam mentor ili admin ove grupe ----------
function mozeFajlove(r) {
  if (!r) return false;
  if (String(ja.uloga).toLowerCase() === "mentor") return true;
  if (r.mentor?.id === ja.id) return true;
  return mojiTimovi.some(t => t.razgovor_id === r.id && t.admin_id === ja.id);
}

// ---------- Sinhronizacija timova u automatske grupne razgovore ----------
async function sinhronizujMojeTimove() {
  const [{ data: clanstva }, { data: mentorTimovi }] = await Promise.all([
    db.from("tim_clan").select("tim_id, status").eq("korisnik_id", ja.id),
    db.from("tim").select("tim_id, naziv, admin_id, mentor_id, razgovor_id").eq("mentor_id", ja.id)
  ]);

  const odobreniIds = (clanstva || []).filter(c => c.status !== "ceka").map(c => c.tim_id);
  const { data: studTimovi } = odobreniIds.length
    ? await db.from("tim").select("tim_id, naziv, admin_id, mentor_id, razgovor_id").in("tim_id", odobreniIds)
    : { data: [] };

  const mapa = new Map();
  [...(mentorTimovi || []), ...(studTimovi || [])].forEach(t => mapa.set(t.tim_id, t));
  mojiTimovi = [...mapa.values()];

  for (const t of mojiTimovi) {
    const { data: rid } = await db.rpc("sinhronizuj_tim_grupu", { p_tim: t.tim_id });
    if (rid) t.razgovor_id = Number(rid);
  }
}

async function ucitajMatchovane() {
  const { data } = await db
    .from("match_par")
    .select(`
      student:profil!match_par_student_fk ( id, ime, uloga ),
      mentor:profil!match_par_mentor_fk ( id, ime, uloga )
    `);

  const mapa = new Map();
  (data || []).forEach(p => {
    if (p.student?.id === ja.id && p.mentor) mapa.set(p.mentor.id, p.mentor);
    if (p.mentor?.id === ja.id && p.student) mapa.set(p.student.id, p.student);
  });
  sviMatchovani = [...mapa.values()].sort((a, b) => (a.ime || "").localeCompare(b.ime || "", "sr"));
}

// ---------- INIT ----------
async function init() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return;

  const { data: profil } = await db
    .from("profil")
    .select("id, ime, uloga")
    .eq("id", session.user.id)
    .maybeSingle();

  ja = profil || {
    id: session.user.id,
    ime: session.user.user_metadata?.ime || "",
    uloga: session.user.user_metadata?.uloga || "student"
  };

  $("novi-chat-btn").hidden = String(ja.uloga).toLowerCase() !== "mentor";

  await sinhronizujMojeTimove();
  await Promise.all([ucitajRazgovore(), ucitajObavestenja(), ucitajMatchovane()]);
  pretplatiSe();
  await otvoriIzLinka();
}

async function otvoriIzLinka() {
  const params = new URLSearchParams(location.search);
  const osobaId = params.get("sa");
  const razgovorId = Number(params.get("razgovor"));
  if (!osobaId && !razgovorId) return;

  params.delete("sa");
  params.delete("razgovor");
  const ostatak = params.toString();
  history.replaceState(null, "", location.pathname + (ostatak ? "?" + ostatak : ""));

  if (razgovorId && razgovori.some(r => r.id === razgovorId)) return otvoriRazgovor(razgovorId);
  if (!osobaId || osobaId === ja.id) return;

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
    .filter(r => r.clanovi.some(c => c.id === ja.id));

  const ids = razgovori.map(r => r.id);
  if (ids.length) {
    const { data: poruke } = await db
      .from("poruka")
      .select("razgovor_id, tip, sadrzaj, korisnik_id, datum_kreiranja")
      .in("razgovor_id", ids)
      .order("datum_kreiranja", { ascending: false })
      .limit(500);
    (poruke || []).forEach(p => {
      const r = razgovori.find(x => x.id === p.razgovor_id);
      if (r && !r.poslednja) r.poslednja = p;
    });
  }

  prikaziListu();
  if (aktivniId === OBAVESTENJA) prikaziObavestenja();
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

  obavestenja = error ? [] : (data || []);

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
  if (typeof window.osveziInboxBadge === "function") window.osveziInboxBadge();
}

// ---------- LEVO: lista (Obaveštenja istaknuta + Timske i 1-na-1 grupe) ----------
function zakacenaStavka() {
  const neprocitano = obavestenja.filter(o => !o.procitano).length;
  const poslednje = obavestenja[0];

  const item = napravi("button", "razgovor-item zakacen");
  item.type = "button";
  if (aktivniId === OBAVESTENJA) item.classList.add("aktivan");

  const tekst = napravi("div", "razgovor-tekst");
  const red = napravi("div", "razgovor-red");
  const naslovEl = napravi("div", "razgovor-ime", "Obaveštenja");
  naslovEl.append(napravi("span", "obav-tag", "Bitno"));
  red.append(naslovEl, napravi("span", "razgovor-vreme", vreme(poslednje?.datum_kreiranja)));

  const red2 = napravi("div", "razgovor-red");
  const pregled = napravi("div", "razgovor-pregled", poslednje ? poslednje.tekst : "Match zahtevi i odobrenja timova");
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

  const sortirani = [...razgovori].sort((a, b) =>
    new Date(b.poslednja?.datum_kreiranja || b.kreiran) - new Date(a.poslednja?.datum_kreiranja || a.kreiran)
  );
  const vidljivi = sortirani.filter(r =>
    (naslov(r) + " " + (r.naziv || "")).toLowerCase().includes(filter)
  );

  const stavke = [zakacenaStavka()];

  if (!razgovori.length) {
    stavke.push(napravi("div", "lista-poruka",
      "Još nemaš razgovore. Kad dobiješ match ili uđeš u tim, grupa se pojavljuje ovde."));
  } else if (!vidljivi.length) {
    stavke.push(napravi("div", "lista-poruka", "Nema rezultata."));
  }

  vidljivi.forEach(r => {
    const item = napravi("button", "razgovor-item");
    item.type = "button";
    if (r.id === aktivniId) item.classList.add("aktivan");

    const neproc = imaNeprocitanoURazgovoru(r);
    const tekst = napravi("div", "razgovor-tekst");
    const red = napravi("div", "razgovor-red");
    const ime = napravi("div", "razgovor-ime", naslov(r) + (jeMutiran(r.id) ? " 🔇" : ""));
    red.append(ime, napravi("span", "razgovor-vreme", vreme(r.poslednja?.datum_kreiranja)));

    let pregledTxt = r.tip === "grupa" ? `Timska grupa · ${r.clanovi.length} članova` : "Nema poruka";
    if (r.poslednja) {
      const autor = r.poslednja.korisnik_id === ja.id
        ? "Ti: "
        : r.tip === "grupa"
          ? (r.clanovi.find(c => c.id === r.poslednja.korisnik_id)?.ime?.split(" ")[0] || "") + ": "
          : "";
      const telo = r.poslednja.tip === "fajl"
        ? `📎 ${r.poslednja.sadrzaj}`
        : r.poslednja.tip === "file_request"
          ? `📥 Zahtev za fajl: ${r.poslednja.sadrzaj}`
          : r.poslednja.sadrzaj;
      pregledTxt = autor + telo;
    }

    const red2 = napravi("div", "razgovor-red");
    const pregled = napravi("div", "razgovor-pregled" + (neproc ? " novo" : ""), pregledTxt);
    red2.append(pregled);
    if (neproc) red2.append(napravi("span", "neprocitano-tacka"));

    tekst.append(red, red2);
    item.append(avatar(r), tekst);
    item.onclick = () => otvoriRazgovor(r.id);
    stavke.push(item);
  });

  kontejner.replaceChildren(...stavke);
}

$("pretraga").addEventListener("input", prikaziListu);

// ---------- DESNO: paneli ----------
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
    if (typeof window.osveziInboxBadge === "function") window.osveziInboxBadge();
  }
}

function postojeciRazgovorSa(osobaId) {
  return razgovori.find(r => r.tip === "1na1" && r.clanovi.some(c => c.id === osobaId));
}

function prikaziObavestenja() {
  const lista = $("obavestenja-lista");
  if (!obavestenja.length) {
    lista.replaceChildren(napravi("div", "lista-poruka", "Još nema obaveštenja."));
    return;
  }

  lista.replaceChildren(...obavestenja.map(o => {
    const kartica = napravi("div", "obav-kartica");
    if (!o.procitano || o.netomProcitano) kartica.classList.add("novo");

    const ikona = o.osoba ? napravi("div", "avatar", inicijali(o.osoba.ime)) : ikonaZvona();
    const tekst = napravi("div", "obav-tekst");
    tekst.append(napravi("div", "", o.tekst), napravi("div", "obav-vreme", vreme(o.datum_kreiranja)));
    kartica.append(ikona, tekst);

    if (o.tip === "match_zahtev" && o.zahtev) {
      kartica.append(dugmadZaMatch(o));
    } else if (o.tip === "tim" && o.osoba && naCekanjuUTimu.has(o.tim_id + ":" + o.osoba.id)) {
      kartica.append(dugmadZaTim(o));
    } else if (o.tip === "match" && o.osoba) {
      const postojeci = postojeciRazgovorSa(o.osoba.id);
      const dugmeEl = napravi("button", "obav-btn", postojeci ? "Otvori razgovor" : "Započni razgovor");
      dugmeEl.type = "button";
      dugmeEl.onclick = async () => {
        if (postojeci) return otvoriRazgovor(postojeci.id);
        dugmeEl.disabled = true;
        const greska = await napraviRazgovor("1na1", null, [o.osoba.id]);
        if (greska) { alert(greska); dugmeEl.disabled = false; }
      };
      kartica.append(dugmeEl);
    } else if ((o.tip === "grupa" || o.tip === "tim") && o.razgovor_id && razgovori.some(r => r.id === o.razgovor_id)) {
      const dugmeEl = napravi("button", "obav-btn", "Otvori grupu");
      dugmeEl.type = "button";
      dugmeEl.onclick = () => otvoriRazgovor(o.razgovor_id);
      kartica.append(dugmeEl);
    }
    return kartica;
  }));
}

function dugme(tekst, sekundarno = false) {
  const b = napravi("button", "obav-btn" + (sekundarno ? " sekundarno" : ""), tekst);
  b.type = "button";
  return b;
}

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
      await sinhronizujMojeTimove();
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

function dugmadZaTim(o) {
  const kutija = napravi("div", "obav-dugmad");
  const odobri = dugme("Odobri");
  const odbij = dugme("Odbij", true);
  const odgovori = async fn => {
    odobri.disabled = odbij.disabled = true;
    const { error } = await db.rpc(fn, { p_tim: o.tim_id, p_student: o.osoba.id });
    if (error) alert(error.message);
    if (fn === "odobri_clana") await db.rpc("sinhronizuj_tim_grupu", { p_tim: o.tim_id });
    await Promise.all([ucitajObavestenja(), ucitajRazgovore()]);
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
  zatvoriFajlPopover();
  aktivniId = id;
  oznaciRazgovorProcitanim(id);

  prikaziPanel("chat");
  zatvoriMeniZaPoziv();
  $("poziv-wrap").hidden = false;
  $("grupa-info-btn").hidden = r.tip !== "grupa";
  $("plus-fajl-btn").hidden = !mozeFajlove(r);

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

  if (aktivniId !== id) return;
  box.replaceChildren();
  if (error) {
    box.append(napravi("div", "lista-poruka", "Greška: " + error.message));
    return;
  }
  if (!data.length) box.append(napravi("div", "lista-poruka", "Pošalji prvu poruku 👋"));
  data.forEach(prikaziPoruku);
  $("poruka-input").focus();
}

function prikaziPoruku(p) {
  const box = $("poruke-lista");
  box.querySelector(".lista-poruka")?.remove();

  // Ako već postoji poruka (npr. update na file_request), zameni je na mestu
  const postojeca = p.poruka_id ? box.querySelector(`[data-msg-id="${p.poruka_id}"]`) : null;

  const r = p.razgovor_id ? razgovori.find(x => x.id === p.razgovor_id) : null;
  const moja = p.korisnik_id === ja.id;
  const tip = p.tip || "tekst";

  const div = napravi("div", `msg ${moja ? "mine" : "other"}${tip === "file_request" ? " req-kartica" : ""}`);
  if (p.poruka_id) div.dataset.msgId = p.poruka_id;

  if (!moja && r?.tip === "grupa") {
    const autor = r.clanovi.find(c => c.id === p.korisnik_id)?.ime || "Član";
    div.append(napravi("div", "msg-autor", autor));
  }

  if (tip === "fajl") {
    const m = p.meta || {};
    const kartica = napravi("a", "fajl-kartica");
    kartica.href = m.url || "#";
    kartica.target = "_blank";
    kartica.rel = "noopener noreferrer";
    const info = napravi("div", "fajl-info");
    info.append(
      napravi("strong", "", p.sadrzaj || m.naziv || "Fajl"),
      napravi("span", "", `${formatVelicina(m.velicina)} · Otvori / Preuzmi ↗`)
    );
    kartica.append(napravi("div", "fajl-ikona", "📄"), info);
    div.append(kartica);
  } else if (tip === "file_request") {
    const m = p.meta || {};
    const predaje = Array.isArray(m.predaje) ? m.predaje : [];
    const rezim = m.rezim || "svako";
    const zatvoreno = Boolean(m.zatvoreno) || (rezim === "jedan" && predaje.length >= 1);
    const jaVecPredao = predaje.some(x => x.korisnik_id === ja.id);

    const zag = napravi("div", "req-zaglavlje");
    zag.append(
      napravi("span", "req-bedz" + (zatvoreno ? " zatvoren" : ""), zatvoreno ? "Zatvoreno" : "📥 File Request"),
      napravi("span", "razgovor-vreme", rezim === "jedan" ? "Samo 1 osoba" : "Svako po 1 fajl")
    );
    div.append(zag, napravi("div", "req-naslov", p.sadrzaj));
    div.append(napravi("div", "req-opis",
      rezim === "jedan"
        ? "Prva osoba koja prikači fajl zatvara ovaj zahtev."
        : `Predato fajlova: ${predaje.length}`
    ));

    if (predaje.length) {
      const listaPredaja = napravi("div", "req-predaje");
      predaje.forEach(pr => {
        const red = napravi("div", "req-predaja-red");
        const levo = napravi("div", "");
        levo.style.minWidth = "0";
        levo.append(napravi("strong", "", pr.ime + ": "), napravi("span", "", pr.naziv_fajla));
        const link = napravi("a", "", "Otvori ↗");
        link.href = pr.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        red.append(levo, link);
        listaPredaja.append(red);
      });
      div.append(listaPredaja);
    }

    if (!zatvoreno && !jaVecPredao) {
      const btn = napravi("button", "req-akcija-btn", "+ Prikači svoj fajl");
      btn.type = "button";
      btn.onclick = () => {
        aktivniReqId = p.poruka_id;
        $("skriveni-req-fajl-input").value = "";
        $("skriveni-req-fajl-input").click();
      };
      div.append(btn);
    }
  } else {
    div.append(tekstSaLinkovima(p.sadrzaj));
  }

  div.append(napravi("div", "msg-vreme", vreme(p.datum_kreiranja)));

  if (postojeca) {
    postojeca.replaceWith(div);
  } else {
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }
}

function tekstSaLinkovima(tekst) {
  const div = napravi("div", "");
  String(tekst ?? "").split(/(https?:\/\/[^\s<>"]+)/g).forEach((deo, i) => {
    if (i % 2 === 0) { if (deo) div.append(deo); return; }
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

document.querySelectorAll(".inbox-chat .back-btn").forEach(b => {
  b.onclick = () => {
    zaboraviNetomProcitana();
    zatvoriFajlPopover();
    aktivniId = null;
    prikaziPanel("prazno");
    prikaziListu();
  };
});

// ---------- Slanje poruke, fajlova i File Requesta ----------
async function posaljiTekst(tekst, tip = "tekst", meta = {}) {
  if (typeof aktivniId !== "number") return false;
  const { error } = await db.from("poruka").insert([{
    razgovor_id: aktivniId,
    korisnik_id: ja.id,
    tip,
    sadrzaj: tekst,
    meta
  }]);
  if (error) {
    alert("Greška pri slanju: " + error.message);
    return false;
  }
  oznaciRazgovorProcitanim(aktivniId);
  return true;
}

$("poruka-forma").onsubmit = async e => {
  e.preventDefault();
  const input = $("poruka-input");
  const tekst = input.value.trim();
  if (!tekst) return;

  const a = aplikacijaZaLink(tekst);
  input.value = "";
  if (!(await posaljiTekst(a ? porukaZaPoziv(a, tekst) : tekst))) input.value = tekst;
};

// Popover za fajlove (+)
function zatvoriFajlPopover() {
  $("fajl-popover").classList.remove("vidljiv");
  $("plus-fajl-btn").classList.remove("otvoren");
  $("req-forma").hidden = true;
}

$("plus-fajl-btn").onclick = e => {
  e.stopPropagation();
  const otvoren = $("fajl-popover").classList.toggle("vidljiv");
  $("plus-fajl-btn").classList.toggle("otvoren", otvoren);
  if (!otvoren) $("req-forma").hidden = true;
};

$("opt-posalji-fajl").onclick = () => {
  zatvoriFajlPopover();
  $("skriveni-fajl-input").value = "";
  $("skriveni-fajl-input").click();
};

$("opt-otvori-req").onclick = () => {
  $("req-forma").hidden = !$("req-forma").hidden;
  if (!$("req-forma").hidden) $("req-naslov").focus();
};

$("req-rezim-izbor").querySelectorAll("button").forEach(btn => {
  btn.onclick = () => {
    reqRezim = btn.dataset.rezim;
    $("req-rezim-izbor").querySelectorAll("button").forEach(b => b.classList.toggle("aktivan", b === btn));
  };
});

$("req-forma").onsubmit = async e => {
  e.preventDefault();
  const naslovReq = $("req-naslov").value.trim();
  if (!naslovReq) return;
  $("req-naslov").value = "";
  zatvoriFajlPopover();
  await posaljiTekst(naslovReq, "file_request", {
    rezim: reqRezim,
    zatvoreno: false,
    predaje: []
  });
};

async function otpremiFajlUStorage(file) {
  const bezbednoIme = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const putanja = `${aktivniId}/${Date.now()}_${ja.id}_${bezbednoIme}`;
  const { error } = await db.storage.from("chat-fajlovi").upload(putanja, file, { upsert: false });
  if (error) throw error;
  const { data } = db.storage.from("chat-fajlovi").getPublicUrl(putanja);
  return data.publicUrl;
}

$("skriveni-fajl-input").onchange = async e => {
  const file = e.target.files?.[0];
  if (!file || typeof aktivniId !== "number") return;
  try {
    const url = await otpremiFajlUStorage(file);
    await posaljiTekst(file.name, "fajl", { url, naziv: file.name, velicina: file.size });
  } catch (err) {
    alert("Greška pri slanju fajla: " + err.message);
  }
};

$("skriveni-req-fajl-input").onchange = async e => {
  const file = e.target.files?.[0];
  if (!file || !aktivniReqId) return;
  try {
    const url = await otpremiFajlUStorage(file);
    const { data: noviMeta, error } = await db.rpc("predaj_fajl_na_zahtev", {
      p_poruka_id: aktivniReqId,
      p_ime_fajla: file.name,
      p_url: url,
      p_velicina: file.size
    });
    if (error) return alert(error.message);
    // Odmah osveži karticu na ekranu
    const r = razgovori.find(x => x.id === aktivniId);
    prikaziPoruku({
      poruka_id: aktivniReqId,
      razgovor_id: aktivniId,
      korisnik_id: r?.mentor?.id || ja.id,
      tip: "file_request",
      sadrzaj: $("poruke-lista").querySelector(`[data-msg-id="${aktivniReqId}"] .req-naslov`)?.textContent || "Zahtev za fajl",
      meta: noviMeta,
      datum_kreiranja: new Date().toISOString()
    });
  } catch (err) {
    alert("Greška pri predaji fajla: " + err.message);
  } finally {
    aktivniReqId = null;
  }
};

// ---------- Upravljanje grupom (članovi, dodavanje matchovanih, mute, izlazak) ----------
$("grupa-info-btn").onclick = () => {
  const r = razgovori.find(x => x.id === aktivniId);
  if (!r || r.tip !== "grupa") return;
  $("grupa-modal-naslov").textContent = naslov(r);
  osveziGrupaModal(r);
  $("grupa-modal").hidden = false;
};

function osveziGrupaModal(r) {
  const mutiran = jeMutiran(r.id);
  $("grupa-mute-btn").textContent = mutiran ? "🔇 Mutirano (uključi)" : "🔔 Obaveštenja uključena";
  $("grupa-mute-btn").onclick = () => {
    toggleMute(r.id);
    $("chat-podnaslov").textContent = podnaslov(r);
    prikaziListu();
    osveziGrupaModal(r);
  };

  $("grupa-napusti-btn").onclick = async () => {
    if (!confirm(`Napustiti grupu „${naslov(r)}“?`)) return;
    const { error } = await db.rpc("napusti_grupu", { p_razgovor: r.id });
    if (error) return alert(error.message);
    $("grupa-modal").hidden = true;
    aktivniId = null;
    prikaziPanel("prazno");
    await ucitajRazgovore();
  };

  // Trenutni članovi
  $("grupa-clanovi-lista").replaceChildren(...r.clanovi.map(c => {
    const red = napravi("div", "osoba");
    red.style.cursor = "default";
    const uloga = String(c.uloga || "").toLowerCase() === "mentor" ? "Mentor" : "Student";
    red.append(
      napravi("div", "avatar", inicijali(c.ime)),
      napravi("span", "", `${c.ime || "Korisnik"} · ${uloga}${c.id === ja.id ? " (Ti)" : ""}`)
    );
    return red;
  }));

  prikaziKandidateZaGrupu(r);
}

function prikaziKandidateZaGrupu(r) {
  const filter = $("grupa-dodaj-pretraga").value.trim().toLowerCase();
  const uGrupi = new Set(r.clanovi.map(c => c.id));
  const slobodni = sviMatchovani.filter(o => !uGrupi.has(o.id) && (o.ime || "").toLowerCase().includes(filter));

  if (!slobodni.length) {
    $("grupa-dodaj-lista").replaceChildren(
      napravi("div", "lista-poruka", "Svi tvoji matchovani kontakti su već u grupi ili nema rezultata.")
    );
    return;
  }

  $("grupa-dodaj-lista").replaceChildren(...slobodni.map(o => {
    const red = napravi("button", "osoba");
    red.type = "button";
    const uloga = String(o.uloga || "").toLowerCase() === "mentor" ? "Mentor" : "Student";
    red.append(
      napravi("div", "avatar", inicijali(o.ime)),
      napravi("span", "", `+ Dodaj ${o.ime} (${uloga})`)
    );
    red.onclick = async () => {
      red.disabled = true;
      const { error } = await db.rpc("dodaj_u_grupu", { p_razgovor: r.id, p_korisnik: o.id });
      if (error) { alert(error.message); red.disabled = false; return; }
      await ucitajRazgovore();
      const osvezen = razgovori.find(x => x.id === r.id);
      if (osvezen) {
        $("chat-podnaslov").textContent = podnaslov(osvezen);
        osveziGrupaModal(osvezen);
      }
    };
    return red;
  }));
}

$("grupa-dodaj-pretraga").oninput = () => {
  const r = razgovori.find(x => x.id === aktivniId);
  if (r) prikaziKandidateZaGrupu(r);
};
$("grupa-modal-zatvori").onclick = () => ($("grupa-modal").hidden = true);
$("grupa-modal").addEventListener("click", e => { if (e.target.id === "grupa-modal") $("grupa-modal").hidden = true; });

// ---------- Video poziv ----------
function zatvoriMeniZaPoziv() {
  $("poziv-meni").hidden = true;
  $("poziv-btn").setAttribute("aria-expanded", "false");
}

$("poziv-btn").onclick = async () => {
  const meni = $("poziv-meni");
  if (!meni.hidden) return zatvoriMeniZaPoziv();

  const zaRazgovor = aktivniId;
  const { data: { user } } = await db.auth.getUser();
  if (aktivniId !== zaRazgovor) return;
  const linkovi = ispravniLinkoviZaPoziv(user);

  const stavke = [napravi("div", "poziv-naslov", "Pošalji link za video poziv")];
  APLIKACIJE_ZA_POZIV.forEach(a => {
    if (linkovi[a.id]) {
      const b = napravi("button", "poziv-stavka", `📹 ${a.naziv}`);
      b.type = "button";
      b.onclick = async () => {
        zatvoriMeniZaPoziv();
        await posaljiTekst(porukaZaPoziv(a, linkovi[a.id]));
      };
      stavke.push(b);
    }
    const l = napravi("a", "poziv-stavka sporedno", `Napravi novi ${a.naziv} sastanak ↗`);
    l.href = a.novi;
    l.target = "_blank";
    l.rel = "noopener noreferrer";
    l.onclick = () => prikaziUnosLinka(a);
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

function porukaZaPoziv(a, link) {
  return `📹 ${ja.ime || "Korisnik"} je napravio/la ${a.naziv} poziv. Pridruži se: ${link}`;
}
function aplikacijaZaLink(tekst) {
  return APLIKACIJE_ZA_POZIV.find(a => a.obrazac.test(tekst)) || null;
}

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

  meni.replaceChildren(napravi("div", "poziv-naslov", `Nalepi link za ${a.naziv}:`), forma);
  meni.hidden = false;
  setTimeout(() => input.focus(), 0);
}

document.addEventListener("click", e => {
  if (!e.target.isConnected) return;
  if (!$("poziv-wrap").contains(e.target)) zatvoriMeniZaPoziv();
  if (!$("fajl-popover").contains(e.target) && e.target.id !== "plus-fajl-btn") zatvoriFajlPopover();
});

// ---------- Realtime ----------
function pretplatiSe() {
  db.channel("inbox-" + ja.id)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "poruka" }, ({ new: p }) => {
      const r = razgovori.find(x => x.id === p.razgovor_id);
      if (!r) return ucitajRazgovore();
      r.poslednja = p;
      if (p.razgovor_id === aktivniId) {
        prikaziPoruku(p);
        oznaciRazgovorProcitanim(p.razgovor_id);
      }
      prikaziListu();
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "poruka" }, ({ new: p }) => {
      if (p.razgovor_id === aktivniId) prikaziPoruku(p);
    })
    .on("postgres_changes",
      { event: "*", schema: "public", table: "razgovor_clan", filter: `korisnik_id=eq.${ja.id}` },
      () => ucitajRazgovore()
    )
    .on("postgres_changes",
      { event: "INSERT", schema: "public", table: "obavestenje", filter: `korisnik_id=eq.${ja.id}` },
      () => ucitajObavestenja()
    )
    .subscribe();
}

// ---------- Novi razgovor (mentor) ----------
let modalTip = "1na1";
let ljudi = [];
const izabrani = new Set();

function modalPoruka(tekst) {
  $("novi-modal").querySelector(".form-msg").textContent = tekst;
}

$("novi-chat-btn").onclick = async () => {
  if (String(ja.uloga).toLowerCase() !== "mentor") return;
  izabrani.clear();
  $("ljudi-pretraga").value = "";
  $("grupa-naziv").value = "";
  modalPoruka("");
  $("modal-tabovi").hidden = false;
  postaviTip("1na1");
  $("novi-modal").hidden = false;
  ljudi = sviMatchovani;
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

$("modal-tabovi").querySelectorAll("button").forEach(b => { b.onclick = () => postaviTip(b.dataset.tip); });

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
$("novi-modal").addEventListener("click", e => { if (e.target.id === "novi-modal") $("novi-modal").hidden = true; });

init();