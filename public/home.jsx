const { useState, useEffect } = React;

function HomeApp() {
  const [user, setUser] = useState(undefined); // undefined = učitava, null = gost
  const [imaObavestenja, setImaObavestenja] = useState(false);
  const [lekcije, setLekcije] = useState([null, null, null]);
  const [aktivniSlot, setAktivniSlot] = useState(null);
  const [unosLekcije, setUnosLekcije] = useState("");

  const [timModalOtvoren, setTimModalOtvoren] = useState(false);
  const [tim, setTim] = useState(null);
  const [timIme, setTimIme] = useState("");
  const [timPredmet, setTimPredmet] = useState("");
  const [timVis, setTimVis] = useState("public");

  useEffect(() => {
    (async () => {
      const u = await trenutniKorisnik();
      setUser(u);
      if (u) {
        const { count } = await db
          .from("obavestenje")
          .select("*", { count: "exact", head: true })
          .eq("korisnik_id", u.id)
          .eq("procitano", false);
        setImaObavestenja((count || 0) > 0);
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
  const popunjeno = lekcije.filter(Boolean).length;

  function otvoriSlot(idx) {
    setAktivniSlot(idx);
    setUnosLekcije(lekcije[idx] || "");
  }

  function sacuvajLekciju() {
    const kopija = [...lekcije];
    kopija[aktivniSlot] = unosLekcije.trim() || null;
    setLekcije(kopija);
    setAktivniSlot(null);
  }

  function kreirajTim() {
    if (!timIme.trim()) return;
    setTim({
      naziv: timIme.trim(),
      opis: `${timVis === "private" ? "Private tim (#BBL-42)" : "Public tim"} • Traži: ${timPredmet.trim() || "Nije izabrano"}`
    });
    setTimModalOtvoren(false);
  }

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
            <span className="mini-hint">{popunjeno} / 3</span>
          </div>
          <div className="lessons-circles">
            {lekcije.map((naziv, idx) => (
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
                <p>{tim ? tim.opis : "Nisi još u timu — podesi timski profil."}</p>
              </div>
              <span className="mini-chevron">›</span>
            </a>
          )}
        </div>

        {/* 3. Donja kartica */}
        <button
          type="button"
          className="bubble-card team-bubble"
          onClick={() => (jeMentor ? (location.href = "search.html") : setTimModalOtvoren(true))}
        >
          <div className="team-emblem">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="8.5" r="2"/><circle cx="8.5" cy="14" r="2"/><circle cx="15.5" cy="14" r="2"/></svg>
          </div>
          <div className="team-text">
            <h2>{jeMentor ? "Pronađi studente i timove" : (tim ? tim.naziv : "Napravi svoj tim")}</h2>
            <p>{jeMentor ? "Pretraži studente kojima treba pomoć iz tvojih predmeta." : (tim ? tim.opis : "Okupi ekipu studenata, izaberi 1 lekciju i pronađite mentora zajedno.")}</p>
          </div>
          <span className="bubble-arrow">›</span>
        </button>
      </div>

      {/* Modal za lekciju */}
      {aktivniSlot !== null && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setAktivniSlot(null)}>
          <div className="bubble-card modal-bubble">
            <h3>Izaberi privremenu lekciju</h3>
            <p className="subtitle">Mentori će te pronalaziti po lekcijama koje ovde postaviš.</p>
            <input
              type="text"
              className="bubble-input"
              value={unosLekcije}
              onChange={(e) => setUnosLekcije(e.target.value)}
              placeholder="npr. Baze podataka, Engleski B2..."
            />
            <div className="quick-tags">
              {["Matematika 1", "Programiranje", "Fizika", "Dizajn"].map((tag) => (
                <button key={tag} type="button" className="tag-pill" onClick={() => setUnosLekcije(tag)}>
                  {tag}
                </button>
              ))}
            </div>
            <div className="modal-buttons">
              <button type="button" className="btn btn-bubble-soft" onClick={() => { setUnosLekcije(""); sacuvajLekciju(); }}>Ukloni</button>
              <button type="button" className="btn" onClick={sacuvajLekciju}>Sačuvaj</button>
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
            <input type="text" className="bubble-input" value={timPredmet} onChange={(e) => setTimPredmet(e.target.value)} placeholder="Predmet koji tim traži (1 max)" />
            <div className="visibility-toggle">
              {["public", "private"].map((v) => (
                <label key={v} className="vis-option">
                  <input type="radio" checked={timVis === v} onChange={() => setTimVis(v)} />
                  <span>{v === "public" ? "Public tim" : "Private (kod)"}</span>
                </label>
              ))}
            </div>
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