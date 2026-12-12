const { useState, useEffect } = React;

function vremeOdSada(isoDatum) {
  if (!isoDatum) return "upravo sada";
  const sek = Math.max(0, Math.floor((Date.now() - new Date(isoDatum).getTime()) / 1000));
  if (sek < 60) return "upravo sada";
  const min = Math.floor(sek / 60);
  if (min < 60) return `pre ${min} min`;
  const sati = Math.floor(min / 60);
  if (sati < 24) return `pre ${sati} h`;
  return `pre ${Math.floor(sati / 24)} dana`;
}

function AccountApp() {
  const [user, setUser] = useState(undefined);
  const [editMode, setEditMode] = useState(false);
  const [ime, setIme] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [paragrafi, setParagrafi] = useState([
    "Zdravo! Ovde možeš da napišeš ukratko čime se baviš, koje projekte voliš i kakvu saradnju tražiš."
  ]);
  const [slike, setSlike] = useState([]);
  const [tim, setTim] = useState({
    naziv: "Nema aktivnog tima",
    predmet: "—",
    vidljivost: "Public",
    opis: "Napravi tim na Home stranici ili podesi detalje u Edit modu."
  });

  useEffect(() => {
    (async () => {
      const { data: { user: u } } = await db.auth.getUser();
      setUser(u || null);
      if (u) {
        if (typeof sacuvajKorisnikaUBazi === "function") await sacuvajKorisnikaUBazi(u);
        setIme(u.user_metadata?.ime || u.email.split("@")[0]);
      }
    })();
  }, []);

  if (user === undefined) return null;

  if (!user) {
    return (
      <div>
        <h1>Moj nalog</h1>
        <div className="card">Nisi ulogovan.</div>
        <a className="btn" href="login.html">Login</a>{" "}
        <a className="btn btn-bubble-soft" href="signup.html">Sign up</a>
      </div>
    );
  }

  const jeMentor = (user.user_metadata?.uloga || "").toLowerCase() === "mentor";

  async function sacuvajSve() {
    if (ime.trim()) {
      const { data: { user: azuriran } } = await db.auth.updateUser({ data: { ime: ime.trim() } });
      if (azuriran && typeof sacuvajKorisnikaUBazi === "function") {
        await sacuvajKorisnikaUBazi(azuriran, ime.trim());
      }
    }
    setParagrafi(paragrafi.map((p) => p.trim()).filter(Boolean));
    setEditMode(false);
  }

  return (
    <div>
      <div className="home-header">
        <h1>Moj nalog</h1>
        <button type="button" className="btn btn-bubble-soft" onClick={() => setEditMode(!editMode)}>
          {editMode ? "Otkaži" : "Uredi profil"}
        </button>
      </div>

      <div className="account-scroll-stack">
        {/* 1. Profilna kartica */}
        <section className="bubble-card" id="profil">
          <div className="account-hero-top">
            <div className="account-avatar-wrap">
              {avatarUrl ? (
                <img className="acc-avatar-img" src={avatarUrl} alt="Avatar" />
              ) : (
                <div className="avatar-circle large">
                  <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>
                </div>
              )}
              {editMode && (
                <label className="avatar-upload-badge">
                  <input type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && setAvatarUrl(URL.createObjectURL(e.target.files[0]))} />
                  <span>+ Slika</span>
                </label>
              )}
            </div>

            <div className="account-identity">
              <div className="identity-badges">
                <span className="greeting-pill">{jeMentor ? "Mentor" : "Student"}</span>
                <span className="status-pill"><span className="status-dot"></span>Trenutno aktivan</span>
              </div>
              {editMode ? (
                <input type="text" className="bubble-input" value={ime} onChange={(e) => setIme(e.target.value)} />
              ) : (
                <h2>{ime}</h2>
              )}
              <p className="last-seen-text">Poslednja prijava: {vremeOdSada(user.last_sign_in_at)}</p>
            </div>
          </div>

          <div className="info-row"><span className="info-label">Email</span><span className="info-value">{user.email}</span></div>
          <div className="info-row"><span className="info-label">ID korisnika</span><span className="info-value">{user.id}</span></div>
        </section>

        {/* 2. Paragrafi i slike */}
        <section className="bubble-card">
          <div className="bubble-card-header">
            <h2>{jeMentor ? "Predmeti i mentorsko iskustvo" : "O meni i iskustvo"}</h2>
            {editMode && (
              <button type="button" className="tag-pill" onClick={() => setParagrafi([...paragrafi, ""])}>
                + Dodaj paragraf
              </button>
            )}
          </div>

          <div className="paragraphs-list">
            {paragrafi.length === 0 && !editMode && <p className="subtitle">Nema dodatih paragrafa.</p>}
            {paragrafi.map((tekst, idx) =>
              editMode ? (
                <div key={idx} className="edit-paragraph-row">
                  <textarea
                    className="bubble-input bubble-textarea"
                    value={tekst}
                    onChange={(e) => {
                      const kopija = [...paragrafi];
                      kopija[idx] = e.target.value;
                      setParagrafi(kopija);
                    }}
                  />
                  <button type="button" className="remove-item-btn" onClick={() => setParagrafi(paragrafi.filter((_, i) => i !== idx))}>
                    Obriši
                  </button>
                </div>
              ) : (
                <p key={idx} className="profile-paragraph">{tekst}</p>
              )
            )}
          </div>

          <div className="gallery-header">
            <h3>Slike i radovi</h3>
            {editMode && (
              <label className="tag-pill">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => setSlike([...slike, ...Array.from(e.target.files).map((f) => URL.createObjectURL(f))])}
                />
                <span>+ Dodaj slike</span>
              </label>
            )}
          </div>

          <div className="account-gallery">
            {slike.length === 0 && <p className="subtitle">Nema postavljenih slika.</p>}
            {slike.map((src, idx) => (
              <div key={idx} className="gallery-item">
                <img src={src} alt="" />
                {editMode && (
                  <button type="button" className="gallery-del-btn" onClick={() => setSlike(slike.filter((_, i) => i !== idx))}>
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* 3. Tim (samo studenti) */}
        {!jeMentor && (
          <section className="bubble-card" id="tim">
            <div className="bubble-card-header">
              <h2>Moj tim</h2>
              <span className="mini-hint">Admin tima</span>
            </div>
            {editMode ? (
              <div>
                <label className="field-label">Naziv tima</label>
                <input type="text" className="bubble-input" value={tim.naziv} onChange={(e) => setTim({ ...tim, naziv: e.target.value })} />
                <label className="field-label">Predmet (1 max)</label>
                <input type="text" className="bubble-input" value={tim.predmet} onChange={(e) => setTim({ ...tim, predmet: e.target.value })} />
                <label className="field-label">Opis tima</label>
                <textarea className="bubble-input bubble-textarea" value={tim.opis} onChange={(e) => setTim({ ...tim, opis: e.target.value })} />
              </div>
            ) : (
              <div>
                <div className="info-row"><span className="info-label">Naziv tima</span><span className="info-value">{tim.naziv}</span></div>
                <div className="info-row"><span className="info-label">Traženi predmet</span><span className="info-value">{tim.predmet}</span></div>
                <div className="info-row"><span className="info-label">Vidljivost</span><span className="info-value">{tim.vidljivost}</span></div>
                <div className="info-row"><span className="info-label">Opis tima</span><span className="info-value">{tim.opis}</span></div>
              </div>
            )}
          </section>
        )}

        {/* 4. Sačuvaj & Logout */}
        <section className="bubble-card">
          <div className="account-actions-row">
            {editMode && <button type="button" className="btn" onClick={sacuvajSve}>Sačuvaj izmene</button>}
            <button type="button" className="btn btn-bubble-soft" onClick={() => logout()}>Logout</button>
          </div>
        </section>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<AccountApp />);