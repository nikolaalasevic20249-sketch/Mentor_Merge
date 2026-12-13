const { useState, useEffect } = React;

function HomeApp() {
  const [user, setUser] = useState(undefined); // undefined = učitava, null = gost
  const [imaObavestenja, setImaObavestenja] = useState(false);
  // Predmeti iz tabele "korisnik": student -> zanimaju ga, mentor -> predaje
  const [predmeti, setPredmeti] = useState([]);
  const [aktivniSlot, setAktivniSlot] = useState(null);
  const [unosLekcije, setUnosLekcije] = useState("");
  const [cuvaSe, setCuvaSe] = useState(false);

  const [timModalOtvoren, setTimModalOtvoren] = useState(false);
  const [tim, setTim] = useState(null); // { naziv, kod_tima, vidljivost, predmet, ceka }
  const [timIme, setTimIme] = useState("");
  const [timPredmet, setTimPredmet] = useState("");
  const [timVis, setTimVis] = useState("public");

  async function ucitajTim(userId) {
    const { data: clanstvo } = await db
      .from("tim_clan")
      .select("tim_id, status")
      .eq("korisnik_id", userId)
      .limit(1)
      .maybeSingle();
    if (!clanstvo) return setTim(null);
    const { data: t } = await db
      .from("tim")
      .select("naziv, kod_tima, vidljivost, predmet")
      .eq("tim_id", clanstvo.tim_id)
      .maybeSingle();
    setTim(t ? { ...t, ceka: clanstvo.status === "ceka" } : null);
  }

  useEffect(() => {
    (async () => {
      const u = await trenutniKorisnik();
      setUser(u);
      if (u) {
        const [{ count }, { data: k }] = await Promise.all([
          db.from("obavestenje")
            .select("*", { count: "exact", head: true })
            .eq("korisnik_id", u.id)
            .eq("procitano", false),
          db.from("korisnik").select("predmeti").eq("korisnik_id", u.id).maybeSingle()
        ]);
        setImaObavestenja((count || 0) > 0);
        setPredmeti(Array.isArray(k?.predmeti) ? k.predmeti : []);
        await ucitajTim(u.id);
      }
    })();
  }, []);

  if (user === undefined) return null;

  if (!user) {
    return (
      <section className="guest-welcome bubble-card">
        <div className="bubble-badge">Dobrodošli</div>
        <h1>Pronađi mentora ili sklopi svoj tim</h1>
        <p className="subtitle">Poveži se sa mentorima i studentima na nekoliko klikova.</p>
        <div className="welcome-actions">
          <a className="btn" href="signup.html">Napravi nalog</a>
          <a className="btn btn-bubble-soft" href="login.html">Uloguj se</a>
        </div>
      </section>
    );
  }

  const m = user.user_metadata || {};
  const ime = m.ime || user.email.split("@")[0];
  const jeMentor = (m.uloga || "").toLowerCase() === "mentor";

  // Student bira do MAX_PREDMETA_STUDENT predmeta, mentor koliko god predaje
  const maxPredmeta = jeMentor ? SVI_PREDMETI.length : MAX_PREDMETA_STUDENT;
  const brojSlotova = jeMentor ? Math.min(predmeti.length + 1, maxPredmeta) : maxPredmeta;
  const slotovi = Array.from({ length: brojSlotova }, (_, i) => predmeti[i] || null);

  function otvoriSlot(idx) {
    setAktivniSlot(idx);
    setUnosLekcije(predmeti[idx] || "");
  }

  // Čuva predmete u tabelu "korisnik" (ostaju posle osvežavanja i vide se u pretrazi)
  async function sacuvajLekciju(naziv) {
    const kopija = [...predmeti];
    if (naziv) kopija[aktivniSlot] = naziv;
    else kopija.splice(aktivniSlot, 1);
    const novi = [...new Set(kopija.filter(Boolean))];

    setCuvaSe(true);
    const { error } = await db.from("korisnik").update({ predmeti: novi }).eq("korisnik_id", user.id);
    setCuvaSe(false);
    if (error) return alert("Greška pri čuvanju predmeta: " + error.message);
    setPredmeti(novi);
    setAktivniSlot(null);
  }

  async function kreirajTim() {
    if (!timIme.trim()) return;
    const { error } = await db.rpc("napravi_tim", {
      p_naziv: timIme.trim(),
      p_predmet: timPredmet || null,
      p_opis: null,
      p_privatan: timVis === "private"
    });
    if (error) return alert(error.message);
    await ucitajTim(user.id);
    setTimModalOtvoren(false);
    setTimIme("");
    setTimPredmet("");
  }

  const timOpis = tim
    ? tim.ceka
      ? "Čekaš da te admin primi u tim."
      : `${tim.vidljivost === "Private" ? "Private" : "Public"} tim • Kod: ${tim.kod_tima} • ${tim.predmet || "Predmet nije izabran"}`
    : null;
  // Izbor u prozoru: predmeti koji još nisu izabrani (plus onaj koji se menja)
  const ponudjeniPredmeti = SVI_PREDMETI.filter((p) => p === unosLekcije || !predmeti.includes(p));

  return (
    <section className="user-home">
      <header className="home-header">
        <div>
          <span className="greeting-pill">{jeMentor ? "Mentor" : "Student"}</span>
          <h1>Zdravo, {ime.split(" ")[0]}!</h1>
        </div>
        <a href="inbox.html" className="notif-bubble" aria-label="Obaveštenja">
          <svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          {imaObavestenja && <span className="notif-dot"></span>}
        </a>
      </header>

      <div className="bento-grid">
        {/* 1. Lekcije */}
        <article className="bubble-card lessons-bubble">
          <div className="bubble-card-header">
            <h2>{jeMentor ? "Predmeti koje predajem" : "Željene lekcije"}</h2>
            <span className="mini-hint">{jeMentor ? predmeti.length : `${predmeti.length} / ${maxPredmeta}`}</span>
          </div>
          <div className="lessons-circles">
            {slotovi.map((naziv, idx) => (
              <button
                key={idx}
                type="button"
                className={`lesson-circle ${naziv ? "filled" : "empty"}`}
                onClick={() => otvoriSlot(idx)}
              >
                {naziv ? (
                  <>
                    <span className="lesson-icon">
                      <svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h14"/></svg>
                    </span>
                    <span className="lesson-name">{naziv}</span>
                  </>
                ) : (
                  <span className="plus-sign">+</span>
                )}
              </button>
            ))}
          </div>
        </article>

        {/* 2. Desni stack */}
        <div className="right-split-stack">
          <a href="account.html#profil" className="bubble-card mini-split-card">
            <div className="split-avatar">
              <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>
            </div>
            <div className="split-info">
              <strong>{ime}</strong>
              <p>{jeMentor ? "Mentorski profil, opis i predavanja." : "Pregledaj i uredi svoj lični nalog."}</p>
            </div>
            <span className="mini-chevron">›</span>
          </a>

          {!jeMentor && (
            <a href="account.html#tim" className="bubble-card mini-split-card">
              <div className="split-avatar">
                <svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="2.5"/><circle cx="7.5" cy="14" r="2"/><circle cx="16.5" cy="14" r="2"/></svg>
              </div>
              <div className="split-info">
                <strong>{tim ? tim.naziv : "Moj tim"}</strong>
                <p>{tim ? timOpis : "Nisi još u timu — napravi tim ili uđi kodom u Nalogu."}</p>
              </div>
              <span className="mini-chevron">›</span>
            </a>
          )}
        </div>

        {/* 3. Donja kartica */}
        <button
          type="button"
          className="bubble-card team-bubble"
          onClick={() =>
            jeMentor ? (location.href = "search.html")
              : tim ? (location.href = "account.html#tim")
              : setTimModalOtvoren(true)}
        >
          <div className="team-emblem">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="8.5" r="2"/><circle cx="8.5" cy="14" r="2"/><circle cx="15.5" cy="14" r="2"/></svg>
          </div>
          <div className="team-text">
            <h2>{jeMentor ? "Pronađi studente i timove" : (tim ? tim.naziv : "Napravi svoj tim")}</h2>
            <p>{jeMentor ? "Pretraži studente kojima treba pomoć iz tvojih predmeta." : (tim ? timOpis : "Okupi ekipu studenata, izaberi 1 lekciju i pronađite mentora zajedno.")}</p>
          </div>
          <span className="bubble-arrow">›</span>
        </button>
      </div>

      {/* Modal za lekciju */}
      {aktivniSlot !== null && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setAktivniSlot(null)}>
          <div className="bubble-card modal-bubble">
            <h3>{jeMentor ? "Predmet koji predaješ" : "Predmet koji te zanima"}</h3>
            <p className="subtitle">
              {jeMentor
                ? "Studenti će te pronalaziti po predmetima koje ovde postaviš."
                : "Mentori će te pronalaziti po predmetima koje ovde postaviš."}
            </p>
            <select
              className="bubble-input"
              value={unosLekcije}
              onChange={(e) => setUnosLekcije(e.target.value)}
            >
              <option value="" disabled>Izaberi predmet</option>
              {ponudjeniPredmeti.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <div className="modal-buttons">
              {predmeti[aktivniSlot] && (
                <button type="button" className="btn btn-bubble-soft" disabled={cuvaSe} onClick={() => sacuvajLekciju(null)}>Ukloni</button>
              )}
              <button type="button" className="btn" disabled={cuvaSe || !unosLekcije} onClick={() => sacuvajLekciju(unosLekcije)}>
                {cuvaSe ? "Čuvanje..." : "Sačuvaj"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal za tim */}
      {timModalOtvoren && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setTimModalOtvoren(false)}>
          <div className="bubble-card modal-bubble">
            <h3>Napravi svoj tim</h3>
            <p className="subtitle">Postaješ admin tima i biraš 1 privremeni predmet koji tim traži.</p>
            <input type="text" className="bubble-input" value={timIme} onChange={(e) => setTimIme(e.target.value)} placeholder="Ime tima" />
            <select className="bubble-input" value={timPredmet} onChange={(e) => setTimPredmet(e.target.value)}>
              <option value="">Predmet koji tim traži (1 max)</option>
              {SVI_PREDMETI.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <div className="visibility-toggle">
              {["public", "private"].map((v) => (
                <label key={v} className="vis-option">
                  <input type="radio" checked={timVis === v} onChange={() => setTimVis(v)} />
                  <span>{v === "public" ? "Public tim" : "Private (samo kodom)"}</span>
                </label>
              ))}
            </div>
            <p className="subtitle">Tim dobija kod od 5 znakova. Sa njim drugi studenti traže ulazak u tim.</p>
            <div className="modal-buttons">
              <button type="button" className="btn btn-bubble-soft" onClick={() => setTimModalOtvoren(false)}>Otkaži</button>
              <button type="button" className="btn" onClick={kreirajTim}>Kreiraj tim</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<HomeApp />);