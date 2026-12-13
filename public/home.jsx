const { useState, useEffect, useCallback } = React;

// Naslov obaveštenja po tipu (tabela "obavestenje" nema kolonu za naslov)
const NASLOV_OBAVESTENJA = {
  match_zahtev: "Novi match",
  match: "Match prihvaćen",
  grupa: "Tim i mentor",
  tim: "Tim",
  sistem: "Obaveštenje"
};

const PREDLOZENE_LEKCIJE = [
  "Matematika 1 — Integrali",
  "Programiranje 1 — Nizovi i matrice",
  "Baze podataka — SQL upiti",
  "React & Web — State i Hooks",
  "Fizika — Elektromagnetizam",
  "Engleski B2 — Konverzacija"
];

function inicijali(ime) {
  return (ime || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((d) => d[0].toUpperCase())
    .join("") || "?";
}

// "1 član", "3 člana", "5 članova"
function brojClanova(n) {
  return `${n} ${n % 10 === 1 && n % 100 !== 11 ? "član" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "člana" : "članova"}`;
}

function preKoliko(datum) {
  if (!datum) return "";
  const s = Math.max(0, (Date.now() - new Date(datum).getTime()) / 1000);
  if (s < 60) return "upravo";
  if (s < 3600) return `pre ${Math.floor(s / 60)} min`;
  if (s < 86400) return `pre ${Math.floor(s / 3600)} h`;
  if (s < 86400 * 7) return `pre ${Math.floor(s / 86400)} d`;
  return new Date(datum).toLocaleDateString("sr-RS", { day: "numeric", month: "short" });
}


// Sve što Home prikazuje, učitano u tri talasa paralelnih upita
async function ucitajSve(ja, jeMentor) {
  const [profOdg, obavOdg, clanstvaOdg, mentorTimoviOdg, paroviOdg, mojiRazgOdg] = await Promise.all([
    db.from("profil")
      .select("id, ime, uloga, skola, predmeti, cena_po_satu, slobodan_odmah, avatar_url")
      .eq("id", ja.id)
      .maybeSingle(),
    db.from("obavestenje")
      .select(`
        obavestenje_id, tip, tekst, procitano, datum_kreiranja, razgovor_id, zahtev_id, tim_id,
        osoba:profil!obavestenje_osoba_fk ( id, ime, uloga ),
        zahtev:match_zahtev!obavestenje_zahtev_fk ( zahtev_id, status, razgovor_id )
      `)
      .eq("korisnik_id", ja.id)
      .order("datum_kreiranja", { ascending: false })
      .limit(30),
    db.from("tim_clan").select("tim_id, status").eq("korisnik_id", ja.id),
    jeMentor
      ? db.from("tim").select("tim_id, naziv, predmet, razgovor_id, mentor_id, admin_id").eq("mentor_id", ja.id)
      : Promise.resolve({ data: [] }),
    db.from("match_par").select("student_id, mentor_id"),
    db.from("razgovor_clan").select("razgovor_id").eq("korisnik_id", ja.id)
  ]);

  const clanstva = clanstvaOdg.data || [];
  const statusUTimu = Object.fromEntries(clanstva.map((c) => [c.tim_id, c.status]));
  const timIdsStudent = clanstva.map((c) => c.tim_id);
  const razgIds = (mojiRazgOdg.data || []).map((r) => r.razgovor_id);

  const [timoviStudOdg, razgOdg, razgClanOdg, porukeOdg] = await Promise.all([
    timIdsStudent.length
      ? db.from("tim").select("tim_id, naziv, predmet, razgovor_id, mentor_id, admin_id").in("tim_id", timIdsStudent)
      : Promise.resolve({ data: [] }),
    razgIds.length
      ? db.from("razgovor").select("razgovor_id, tip, naziv, datum_kreiranja").in("razgovor_id", razgIds)
      : Promise.resolve({ data: [] }),
    razgIds.length
      ? db.from("razgovor_clan").select("razgovor_id, korisnik_id").in("razgovor_id", razgIds)
      : Promise.resolve({ data: [] }),
    razgIds.length
      ? db.from("poruka")
          .select("razgovor_id, sadrzaj, korisnik_id, datum_kreiranja")
          .in("razgovor_id", razgIds)
          .order("datum_kreiranja", { ascending: false })
          .limit(150)
      : Promise.resolve({ data: [] })
  ]);

  const timoviSirovi = [...(mentorTimoviOdg.data || []), ...(timoviStudOdg.data || [])];
  const timIds = timoviSirovi.map((t) => t.tim_id);
  const { data: clanoviTimova } = timIds.length
    ? await db.from("tim_clan").select("tim_id, korisnik_id, status").in("tim_id", timIds)
    : { data: [] };

  const parovi = (paroviOdg.data || []).filter((p) => (jeMentor ? p.mentor_id : p.student_id) === ja.id);

  // Imena svih ljudi koji se pojavljuju na stranici, jednim upitom
  const idsOsoba = new Set();
  (clanoviTimova || []).forEach((c) => idsOsoba.add(c.korisnik_id));
  timoviSirovi.forEach((t) => t.mentor_id && idsOsoba.add(t.mentor_id));
  (razgClanOdg.data || []).forEach((c) => idsOsoba.add(c.korisnik_id));
  parovi.forEach((p) => idsOsoba.add(jeMentor ? p.student_id : p.mentor_id));
  idsOsoba.delete(ja.id);
  const { data: osobe } = idsOsoba.size
    ? await db.from("profil").select("id, ime, uloga, avatar_url, skola").in("id", [...idsOsoba])
    : { data: [] };
  const osoba = new Map((osobe || []).map((o) => [o.id, o]));
  const imeOd = (id) => (id === ja.id ? "Ti" : osoba.get(id)?.ime || "Korisnik");

  // Razgovori sa poslednjom porukom, najsvežiji prvi
  const poslednja = {};
  (porukeOdg.data || []).forEach((p) => { if (!poslednja[p.razgovor_id]) poslednja[p.razgovor_id] = p; });
  const clanoviRazg = {};
  (razgClanOdg.data || []).forEach((c) => {
    (clanoviRazg[c.razgovor_id] = clanoviRazg[c.razgovor_id] || []).push(c.korisnik_id);
  });
  const razgovori = (razgOdg.data || [])
    .map((r) => {
      const drugi = (clanoviRazg[r.razgovor_id] || []).filter((id) => id !== ja.id);
      const p = poslednja[r.razgovor_id];
      return {
        id: r.razgovor_id,
        naziv: r.tip === "1na1" || !r.naziv ? drugi.map(imeOd).join(", ") || "Razgovor" : r.naziv,
        grupni: r.tip !== "1na1",
        drugi,
        avatar: r.tip === "1na1" ? osoba.get(drugi[0])?.avatar_url : null,
        poslednja: p ? `${p.korisnik_id === ja.id ? "Ti: " : ""}${p.sadrzaj}` : "Još nema poruka",
        vreme: p?.datum_kreiranja || r.datum_kreiranja
      };
    })
    .sort((a, b) => new Date(b.vreme) - new Date(a.vreme));

  const timovi = timoviSirovi.map((t) => ({
    ...t,
    mojStatus: jeMentor ? "mentor" : statusUTimu[t.tim_id],
    jaSamAdmin: t.admin_id === ja.id,
    mentorIme: t.mentor_id ? imeOd(t.mentor_id) : null,
    clanovi: (clanoviTimova || [])
      .filter((c) => c.tim_id === t.tim_id)
      .map((c) => ({ id: c.korisnik_id, ime: imeOd(c.korisnik_id), status: c.status, avatar: osoba.get(c.korisnik_id)?.avatar_url }))
  }));

  const matchevi = parovi.map((p) => {
    const id = jeMentor ? p.student_id : p.mentor_id;
    const o = osoba.get(id) || {};
    const razg = razgovori.find((r) => !r.grupni && r.drugi.length === 1 && r.drugi[0] === id);
    return { id, ime: o.ime || "Korisnik", skola: o.skola, avatar: o.avatar_url, razgovorId: razg?.id };
  });

  return {
    profil: profOdg.data,
    obavestenja: obavOdg.data || [],
    timovi,
    razgovori,
    matchevi
  };
}

function HomeApp() {
  const [user, setUser] = useState(null);
  const [podaci, setPodaci] = useState(null);
  const [ucitavaSe, setUcitavaSe] = useState(true);
  const [radiNa, setRadiNa] = useState(null);
  const [menjaStatus, setMenjaStatus] = useState(false);
  const [privremeneLekcije, setPrivremeneLekcije] = useState([]);
  const [novaLekcija, setNovaLekcija] = useState("");
  const [modalLekcija, setModalLekcija] = useState(false);

  const jeMentor = ((podaci?.profil?.uloga || user?.user_metadata?.uloga || "student").toLowerCase() === "mentor");

  const ucitaj = useCallback(async () => {
    try {
      const ja = typeof trenutniKorisnik === "function" ? await trenutniKorisnik() : null;
      setUser(ja);
      if (!ja) return;
      const sacuvane = localStorage.getItem(`mm_temp_lessons_${ja.id}`);
      if (sacuvane) { try { setPrivremeneLekcije(JSON.parse(sacuvane)); } catch {} }
      const mentor = (ja.user_metadata?.uloga || "").toLowerCase() === "mentor";
      setPodaci(await ucitajSve(ja, mentor));
    } catch (err) {
      console.error("Greška pri učitavanju početne:", err);
    } finally {
      setUcitavaSe(false);
    }
  }, []);

  useEffect(() => { ucitaj(); }, [ucitaj]);

  if (ucitavaSe) {
    return (
      <div className="bubble-card" style={{ textAlign: "center", padding: "40px 20px" }}>
        <p className="subtitle">Učitavanje...</p>
      </div>
    );
  }

  // GOST
  // GOST
  if (!user) {
    return (
      <div className="bubble-card" style={{ textAlign: "center", padding: "44px 24px" }}>
        <span className="role-pill-badge">MentoMerge</span>
        <h1 style={{ marginTop: "8px" }}>Dobrodošao u MentoMerge</h1>
        <p className="subtitle" style={{ maxWidth: "460px", margin: "10px auto 22px" }}>
          Poveži se sa mentorima, pronađi kolege za učenje ili napravi svoj studijski tim.
        </p>
        <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
          <a className="btn" href="login.html">Prijavi se</a>
          <a className="btn btn-bubble-soft" href="signup.html">Registracija</a>
        </div>
      </div>
    );
  }

  const profil = podaci?.profil || {};
  const obavestenja = podaci?.obavestenja || [];
  const timovi = podaci?.timovi || [];
  const razgovori = podaci?.razgovori || [];
  const matchevi = podaci?.matchevi || [];

  const punoIme = profil.ime || user.user_metadata?.ime || user.email.split("@")[0];
  const predmeti = Array.isArray(profil.predmeti) ? profil.predmeti : [];
  const slobodanOdmah = profil.slobodan_odmah !== false;

  // Na šta korisnik treba da odgovori (dugmad su ovde, ne mora u Inbox)
  function cekaMatch(o) {
    return o.tip === "match_zahtev" && o.zahtev?.status === "ceka";
  }
  function cekaUlazakUTim(o) {
    if (o.tip !== "tim" || !o.tim_id || !o.osoba) return false;
    const t = timovi.find((x) => x.tim_id === o.tim_id && x.jaSamAdmin);
    return !!t && t.clanovi.some((c) => c.id === o.osoba.id && c.status === "ceka");
  }
  const zaOdgovor = obavestenja.filter((o) => cekaMatch(o) || cekaUlazakUTim(o));
  const ostala = obavestenja.filter((o) => !zaOdgovor.includes(o)).slice(0, 6);
  const neprocitana = obavestenja.filter((o) => !o.procitano).length;

  async function odgovoriNaMatch(o, da) {
    setRadiNa(o.obavestenje_id);
    const { data: rid, error } = await db.rpc("odgovori_na_match", { p_zahtev: o.zahtev.zahtev_id, p_prihvati: da });
    if (error) alert(error.message);
    else if (da && rid) return (location.href = `inbox.html?razgovor=${rid}`);
    await ucitaj();
    setRadiNa(null);
  }

  async function odgovoriNaTim(o, da) {
    setRadiNa(o.obavestenje_id);
    const { error } = await db.rpc(da ? "odobri_clana" : "ukloni_clana", { p_tim: o.tim_id, p_student: o.osoba.id });
    if (error) alert(error.message);
    await ucitaj();
    setRadiNa(null);
  }

  async function promeniDostupnost() {
    if (menjaStatus) return;
    setMenjaStatus(true);
    const novi = !slobodanOdmah;
    setPodaci((p) => ({ ...p, profil: { ...p.profil, slobodan_odmah: novi } }));
    const { error } = await db.from("profil").update({ slobodan_odmah: novi }).eq("id", user.id);
    if (error) setPodaci((p) => ({ ...p, profil: { ...p.profil, slobodan_odmah: !novi } }));
    setMenjaStatus(false);
  }

  function sacuvajLekcije(lista) {
    setPrivremeneLekcije(lista);
    localStorage.setItem(`mm_temp_lessons_${user.id}`, JSON.stringify(lista));
  }
  function dodajLekciju(naziv) {
    const cist = (naziv || "").trim();
    if (!cist || privremeneLekcije.length >= 3 || privremeneLekcije.includes(cist)) return;
    sacuvajLekcije([...privremeneLekcije, cist]);
    setNovaLekcija("");
    setModalLekcija(false);
  }

  // Ikonice za widgete (isti stil kao ranije pločice)
  const IKONE = {
    zvono: <svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>,
    poruka: <svg viewBox="0 0 24 24"><path d="M21 3L3 10l7 4 4 7z" /><path d="M10 14l11-11" /></svg>,
    tim: <svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="2.5" /><circle cx="7.5" cy="14" r="2" /><circle cx="16.5" cy="14" r="2" /></svg>,
    match: <svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>,
    sat: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
  };

  const statistika = [
    { ikona: "sat", boja: "", broj: zaOdgovor.length, naslov: "Čeka odgovor", opis: zaOdgovor.length ? "Odgovori ispod" : "Sve rešeno" },
    { ikona: "zvono", boja: "blue", broj: neprocitana, naslov: "Obaveštenja", opis: neprocitana ? "nepročitano" : "sve pročitano" },
    { ikona: "match", boja: "", broj: matchevi.length, naslov: jeMentor ? "Studenti" : "Mentori", opis: "prihvaćeni matchevi" },
    { ikona: "poruka", boja: "blue", broj: razgovori.length, naslov: "Razgovori", opis: razgovori[0] ? `poslednji ${preKoliko(razgovori[0].vreme)}` : "još nema" },
    { ikona: "tim", boja: "orange", broj: timovi.length, naslov: jeMentor ? "Timovi" : "Tim", opis: jeMentor ? "koje vodiš" : timovi[0]?.naziv || "nisi u timu" }
  ];

  return (
    <div>
      {/* GORNJI HEADER: brend + uloga, pozdrav i profil */}
      <div className="home-top-bar">
        <div>
          <div className="brand-role-row">
            <span className="brand-wordmark">MentoMerge</span>
            <span className={`role-pill-badge ${jeMentor ? "" : "student"}`}>{jeMentor ? "Mentor" : "Student"}</span>
          </div>
          <h1>Zdravo, {punoIme.split(" ")[0]}!</h1>
          <p className="home-top-sub">
            {zaOdgovor.length
              ? `Imaš ${zaOdgovor.length} ${zaOdgovor.length === 1 ? "zahtev koji čeka" : "zahteva koji čekaju"} odgovor.`
              : jeMentor ? "Tvoj mentorski dashboard." : "Tvoj studentski dashboard."}
          </p>
        </div>
        <a href="account.html" className="profile-shortcut-row" title="Uredi profil">
          <div className="profile-avatar-ring">
            {profil.avatar_url ? <img src={profil.avatar_url} alt="" /> : inicijali(punoIme)}
          </div>
          <div style={{ minWidth: 0 }}>
            <strong>{punoIme}</strong>
            <span>{profil.skola || "Škola nije upisana"}</span>
          </div>
          <span className="red-strelica">›</span>
        </a>
      </div>

      {/* MALI WIDGETI SA BROJKAMA */}
      <div className="quick-nav-strip">
        {statistika.map((s) => (
          <div key={s.naslov} className={`quick-tile-link ${s.ikona === "sat" && s.broj ? "istaknut" : ""}`}>
            <div className={`quick-tile-icon ${s.boja}`}>{IKONE[s.ikona]}</div>
            <div className="quick-tile-text">
              <strong><b className="tile-broj">{s.broj}</b> {s.naslov}</strong>
              <span>{s.opis}</span>
            </div>
          </div>
        ))}
      </div>

      {/* VELIKI WIDGETI */}
      <div className="dashboard-bento-grid">
        {/* OBAVEŠTENJA (veliki widget) */}
        <div className="bubble-card dash-panel w-siroki w-visoki">
          <div className="dash-panel-head">
            <h2>Obaveštenja</h2>
            {neprocitana > 0 && <span className="counter-chip">{neprocitana} novo</span>}
          </div>
          <div className="mini-inbox-preview">
            {zaOdgovor.map((o) => (
              <div key={o.obavestenje_id} className="mini-notif-item ceka">
                <div className="mini-notif-telo">
                  <strong>{NASLOV_OBAVESTENJA[o.tip] || "Obaveštenje"}</strong>
                  <span>{o.tekst}</span>
                </div>
                <div className="mini-dugmad">
                  <button
                    type="button"
                    className="availability-toggle-btn"
                    disabled={radiNa === o.obavestenje_id}
                    onClick={() => (cekaMatch(o) ? odgovoriNaMatch(o, true) : odgovoriNaTim(o, true))}
                  >
                    {cekaMatch(o) ? "Prihvati" : "Odobri"}
                  </button>
                  <button
                    type="button"
                    className="availability-toggle-btn busy"
                    disabled={radiNa === o.obavestenje_id}
                    onClick={() => (cekaMatch(o) ? odgovoriNaMatch(o, false) : odgovoriNaTim(o, false))}
                  >
                    Odbij
                  </button>
                </div>
              </div>
            ))}
            {ostala.map((o) => (
              <div key={o.obavestenje_id} className={`mini-notif-item ${o.procitano ? "" : "novo"}`}>
                <div className="mini-notif-telo">
                  <strong>{NASLOV_OBAVESTENJA[o.tip] || "Obaveštenje"}</strong>
                  <span>{o.tekst}</span>
                </div>
                <time>{preKoliko(o.datum_kreiranja)}</time>
              </div>
            ))}
            {obavestenja.length === 0 && (
              <div className="mini-notif-item"><span>Nema obaveštenja.</span></div>
            )}
          </div>
          {obavestenja.length > zaOdgovor.length + ostala.length && (
            <a href="inbox.html" className="inline-link-accent widget-dno">Sva obaveštenja →</a>
          )}
        </div>

        {/* PREDMETI (mentor) ili PRIVREMENE LEKCIJE (student) */}
        {jeMentor ? (
          <div className="bubble-card dash-panel w-siroki">
            <div className="dash-panel-head">
              <h2>Predmeti koje predajem</h2>
              <span className="counter-chip">{predmeti.length}</span>
            </div>
            {predmeti.length > 0 ? (
              <div className="mentor-subjects-grid">
                {predmeti.map((p) => <span key={p} className="mentor-subject-pill">{p}</span>)}
              </div>
            ) : (
              <div className="mentor-empty-subjects">Još nisi dodao predmete. Dodaješ ih preko profila gore desno.</div>
            )}
            <div className="mentor-metrics-bar">
              <div className="mentor-rate-box">
                <span>Satnica</span>
                <strong>{profil.cena_po_satu ? `${profil.cena_po_satu} RSD / h` : "Nije postavljena"}</strong>
              </div>
              <button
                type="button"
                className={`availability-toggle-btn ${slobodanOdmah ? "" : "busy"}`}
                onClick={promeniDostupnost}
                disabled={menjaStatus}
                title="Klikni da promeniš status u pretrazi"
              >
                ● {slobodanOdmah ? "Slobodan odmah" : "Trenutno zauzet"}
              </button>
            </div>
          </div>
        ) : (
          <div className="bubble-card dash-panel w-siroki">
            <div className="dash-panel-head">
              <h2>Privremene lekcije</h2>
              <span className="counter-chip">{privremeneLekcije.length} / 3</span>
            </div>
            <div className="temp-lessons-circles">
              {[0, 1, 2].map((i) => {
                const l = privremeneLekcije[i];
                return (
                  <button
                    key={i}
                    type="button"
                    className={`lesson-bubble-slot ${l ? "filled" : ""}`}
                    onClick={() => !l && setModalLekcija(true)}
                    title={l || "Dodaj privremenu lekciju"}
                  >
                    {l ? (
                      <>
                        <span className="lesson-bubble-title">{l}</span>
                        <span
                          className="lesson-bubble-remove"
                          onClick={(e) => { e.stopPropagation(); sacuvajLekcije(privremeneLekcije.filter((_, j) => j !== i)); }}
                          title="Ukloni lekciju"
                        >
                          ✕
                        </span>
                      </>
                    ) : (
                      <span className="lesson-bubble-plus">+</span>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="widget-napomena">
              {predmeti.length ? `Moji predmeti: ${predmeti.join(", ")}` : "Dodaj do 3 oblasti iz kojih ti treba pomoć da bi te mentori lakše našli."}
            </p>
          </div>
        )}

        {/* RAZGOVORI */}
        <div className="bubble-card dash-panel w-pun">
          <div className="dash-panel-head">
            <h2>Razgovori</h2>
            <span className="counter-chip">{razgovori.length}</span>
          </div>
          <div className="mini-inbox-preview">
            {razgovori.length === 0 && (
              <div className="mini-notif-item"><span>Razgovor se otvara kad se match prihvati.</span></div>
            )}
            {razgovori.slice(0, 5).map((r) => {
              let neproc = false;
              try {
                const mapa = JSON.parse(localStorage.getItem(`mm_read_${user.id}`) || "{}");
                const mutirani = JSON.parse(localStorage.getItem(`mm_muted_${user.id}`) || "[]");
                neproc = !mutirani.includes(r.id) && new Date(r.vreme).getTime() > (mapa[r.id] || 0);
              } catch {}
              return (
                <a key={r.id} href={`inbox.html?razgovor=${r.id}`} className={`mini-notif-item klik ${neproc ? "novo" : ""}`}>
                  <div className="profile-avatar-ring mali">
                    {r.avatar ? <img src={r.avatar} alt="" /> : inicijali(r.naziv)}
                  </div>
                  <div className="mini-notif-telo">
                    <strong>{r.naziv}{r.grupni && <em> · grupa</em>}</strong>
                    <span style={neproc ? { color: "#FFFFFF", fontWeight: 800 } : undefined}>{r.poslednja}</span>
                  </div>
                  {neproc && <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#00E599", flexShrink: 0 }} />}
                  <time>{preKoliko(r.vreme)}</time>
                </a>
              );
            })}
          </div>
        </div>

        {/* TIM */}
        <div className="bubble-card dash-panel">
          <div className="dash-panel-head">
            <h2>{jeMentor ? "Timovi" : "Moj tim"}</h2>
            {timovi[0]?.mojStatus === "ceka" && <span className="counter-chip zuto">čeka</span>}
            {timovi[0]?.jaSamAdmin && <span className="counter-chip">admin</span>}
          </div>
          {timovi.length === 0 && (
            <div className="mentor-empty-subjects">
              {jeMentor ? "Još ne vodiš nijedan tim." : "Nisi u timu. Napravi ga ili uđi kodom preko profila."}
            </div>
          )}
          {timovi.map((t) => {
            // Slike samo za prave članove; oni koji čekaju odobrenje su samo broj (vidi ih admin)
            const clanovi = t.clanovi.filter((c) => c.status === "clan");
            const cekaju = t.clanovi.length - clanovi.length;
            return (
            <div key={t.tim_id} className="tim-widget">
              <strong>{t.naziv}</strong>
              <span className="tim-opis">
                {[t.predmet, !jeMentor && t.mentorIme ? `mentor ${t.mentorIme}` : null, !t.mentor_id ? "bez mentora" : null]
                  .filter(Boolean).join(" • ")}
              </span>
              <div className="tim-clanovi">
                {clanovi.map((c) => (
                  <div key={c.id} className="profile-avatar-ring mali" title={c.ime}>
                    {c.avatar ? <img src={c.avatar} alt="" /> : inicijali(c.ime)}
                  </div>
                ))}
                <span className="tim-opis">
                  {brojClanova(clanovi.length)}
                  {t.jaSamAdmin && cekaju > 0 && ` • ${cekaju} čeka odobrenje`}
                </span>
              </div>
              {t.razgovor_id && t.mojStatus !== "ceka" && (
                <a href={`inbox.html?razgovor=${t.razgovor_id}`} className="inline-link-accent">Grupni razgovor →</a>
              )}
            </div>
            );
          })}
        </div>

        {/* MATCHEVI */}
        <div className="bubble-card dash-panel">
          <div className="dash-panel-head">
            <h2>{jeMentor ? "Moji studenti" : "Moji mentori"}</h2>
            <span className="counter-chip">{matchevi.length}</span>
          </div>
          {matchevi.length === 0 ? (
            <div className="mentor-empty-subjects">Još nema matcheva. Pronađi ih u Pretrazi.</div>
          ) : (
            <div className="match-mreza">
              {matchevi.slice(0, 8).map((m) => {
                const Sadrzaj = (
                  <>
                    <div className="profile-avatar-ring">{m.avatar ? <img src={m.avatar} alt="" /> : inicijali(m.ime)}</div>
                    <span>{m.ime.split(" ")[0]}</span>
                  </>
                );
                return m.razgovorId ? (
                  <a key={m.id} href={`inbox.html?razgovor=${m.razgovorId}`} className="match-ikonica" title={m.ime}>{Sadrzaj}</a>
                ) : (
                  <div key={m.id} className="match-ikonica" title={m.ime}>{Sadrzaj}</div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* MODAL ZA PRIVREMENU LEKCIJU (samo student) */}
      {!jeMentor && modalLekcija && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setModalLekcija(false)}>
          <div className="bubble-card" style={{ maxWidth: "460px", width: "100%", marginBottom: 0 }}>
            <div className="bubble-card-header">
              <h2>Dodaj privremenu lekciju</h2>
              <button type="button" className="tag-pill" onClick={() => setModalLekcija(false)}>✕</button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); dodajLekciju(novaLekcija); }}>
              <input
                type="text"
                className="bubble-input"
                placeholder="Npr. Matematika 1 — Integrali..."
                value={novaLekcija}
                onChange={(e) => setNovaLekcija(e.target.value)}
                autoFocus
              />
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "16px" }}>
                {PREDLOZENE_LEKCIJE.filter((p) => !privremeneLekcije.includes(p)).map((p) => (
                  <button key={p} type="button" className="tag-pill" onClick={() => dodajLekciju(p)}>+ {p}</button>
                ))}
              </div>
              <button type="submit" className="btn" style={{ width: "100%" }}>Sačuvaj lekciju</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<HomeApp />);
