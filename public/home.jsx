const { useState, useEffect } = React;

// Naslov obaveštenja po tipu (tabela "obavestenje" nema kolonu za naslov)
const NASLOV_OBAVESTENJA = {
  match_zahtev: "Novi match",
  match: "Match prihvaćen",
  grupa: "Tim i mentor",
  tim: "Tim",
  sistem: "Obaveštenje"
};

function inicijali(ime) {
  return (ime || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((d) => d[0].toUpperCase())
    .join("") || "?";
}

const PREDLOZENE_LEKCIJE = [
  "Matematika 1 — Integrali",
  "Programiranje 1 — Nizovi i matrice",
  "Baze podataka — SQL upiti",
  "React & Web — State i Hooks",
  "Fizika — Elektromagnetizam",
  "Engleski B2 — Konverzacija"
];

function HomeApp() {
  const [user, setUser] = useState(null);
  const [profil, setProfil] = useState(null);
  const [obavestenja, setObavestenja] = useState([]);
  const [brojTimova, setBrojTimova] = useState(0);
  const [ucitavaSe, setUcitavaSe] = useState(true);
  const [menjaStatus, setMenjaStatus] = useState(false);

  // Samo za UČENIKE: max 3 privremene lekcije
  const [privremeneLekcije, setPrivremeneLekcije] = useState([]);
  const [modalLekcijaOtvoren, setModalLekcijaOtvoren] = useState(false);
  const [novaLekcijaInput, setNovaLekcijaInput] = useState("");

  useEffect(() => {
    async function ucitajDashboard() {
      try {
        const ja = typeof trenutniKorisnik === "function" ? await trenutniKorisnik() : null;
        setUser(ja);

        if (!ja) {
          setUcitavaSe(false);
          return;
        }

        // Učitaj sačuvane privremene lekcije učenika iz localStorage
        const sacuvane = localStorage.getItem(`mm_temp_lessons_${ja.id}`);
        if (sacuvane) {
          try {
            setPrivremeneLekcije(JSON.parse(sacuvane));
          } catch {}
        }

        // 1. Profil iz baze ("profil")
        const { data: profData } = await db
          .from("profil")
          .select("*")
          .eq("id", ja.id)
          .maybeSingle();

        setProfil(
          profData || {
            id: ja.id,
            ime: ja.user_metadata?.ime || ja.email.split("@")[0],
            uloga: ja.user_metadata?.uloga || "Student",
            predmeti: [],
            cena_po_satu: null,
            skola: "",
            slobodan_odmah: true
          }
        );

        // 2. Obaveštenja / zahtevi iz baze ("obavestenje")
        const { data: notifData } = await db
          .from("obavestenje")
          .select("*")
          .eq("korisnik_id", ja.id)
          .order("datum_kreiranja", { ascending: false })
          .limit(4);

        setObavestenja(notifData || []);

        // 3. Timovi u kojima je korisnik ("tim_clan")
        const { data: timData } = await db
          .from("tim_clan")
          .select("id")
          .eq("korisnik_id", ja.id);

        setBrojTimova((timData || []).length);
      } catch (err) {
        console.error("Greška pri učitavanju Home dashboard-a:", err);
      } finally {
        setUcitavaSe(false);
      }
    }

    ucitajDashboard();
  }, []);

  if (ucitavaSe) {
    return (
      <div className="bubble-card" style={{ textAlign: "center", padding: "40px 20px" }}>
        <p className="subtitle">Učitavanje kontrolne table...</p>
      </div>
    );
  }

  // GOST PRIKAZ
  if (!user) {
    return (
      <div className="bubble-card" style={{ textAlign: "center", padding: "44px 24px" }}>
        <span className="role-pill-badge">MentorMatch</span>
        <h1 style={{ marginTop: "8px" }}>Dobrodošao u MentorMatch</h1>
        <p className="subtitle" style={{ maxWidth: "460px", margin: "10px auto 22px" }}>
          Poveži se sa mentorima, pronađi kolege za učenje ili napravi svoj studijski tim.
        </p>
        <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
          <a className="btn" href="login.html">Prijavi se</a>
          <a className="btn" style={{ background: "rgba(243,244,246,0.12)", color: "#fff" }} href="register.html">
            Registracija
          </a>
        </div>
      </div>
    );
  }

  const punoIme = profil?.ime || user.user_metadata?.ime || user.email.split("@")[0];
  const prvoIme = punoIme.split(" ")[0];
  const ulogaRaw = (profil?.uloga || user.user_metadata?.uloga || "Student").toLowerCase();
  const jeMentor = ulogaRaw === "mentor";
  const predmeti = Array.isArray(profil?.predmeti) ? profil.predmeti : [];
  const slobodanOdmah = profil?.slobodan_odmah !== false;
  const neprocitana = obavestenja.filter((o) => !o.procitano).length;

  // Mentor menja status dostupnosti jednim klikom
  async function promeniDostupnost() {
    if (!user || menjaStatus) return;
    setMenjaStatus(true);
    const noviStatus = !slobodanOdmah;
    setProfil((prev) => ({ ...prev, slobodan_odmah: noviStatus }));
    try {
      await db.from("profil").update({ slobodan_odmah: noviStatus }).eq("id", user.id);
    } catch (err) {
      console.warn("Greška pri promeni statusa:", err);
    } finally {
      setMenjaStatus(false);
    }
  }

  // Student dodaje / briše privremenu lekciju (max 3)
  function sacuvajPrivremeneLekcije(lista) {
    setPrivremeneLekcije(lista);
    if (user) {
      localStorage.setItem(`mm_temp_lessons_${user.id}`, JSON.stringify(lista));
    }
  }

  function dodajPrivremenuLekciju(naziv) {
    const cist = (naziv || "").trim();
    if (!cist || privremeneLekcije.length >= 3) return;
    if (privremeneLekcije.includes(cist)) return;
    sacuvajPrivremeneLekcije([...privremeneLekcije, cist]);
    setNovaLekcijaInput("");
    setModalLekcijaOtvoren(false);
  }

  function obrisiPrivremenuLekciju(idx, e) {
    e.stopPropagation();
    const nova = privremeneLekcije.filter((_, i) => i !== idx);
    sacuvajPrivremeneLekcije(nova);
  }

  return (
    <div>
      {/* GORNJI HEADER */}
      <div className="home-top-bar">
        <div>
          <span className={`role-pill-badge ${jeMentor ? "" : "student"}`}>
            {jeMentor ? "Mentor" : "Student"}
          </span>
          <h1>Zdravo, {prvoIme}!</h1>
          <p className="home-top-sub">
            {jeMentor
              ? "Tvoj mentorski dashboard — sve opcije su na jedan klik."
              : "Tvoj studentski dashboard — pronađi mentora, tim ili postavi lekciju."}
          </p>
        </div>

        <a href="inbox.html" className="bell-icon-btn" title="Obaveštenja i zahtevi" aria-label="Inbox">
          <svg viewBox="0 0 24 24">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          {neprocitana > 0 && <span className="bell-unread-dot">{neprocitana}</span>}
        </a>
      </div>

      {/* 1-KLIK DASHBOARD PREČICE ZA CEO SAJT */}
      <div className="quick-nav-strip">
        <a href="search.html" className="quick-tile-link">
          <div className="quick-tile-icon">
            <svg viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-4-4" />
            </svg>
          </div>
          <div className="quick-tile-text">
            <strong>{jeMentor ? "Nađi studente" : "Nađi mentora"}</strong>
            <span>Pretraga i filteri</span>
          </div>
        </a>

        <a href="inbox.html" className="quick-tile-link">
          <div className="quick-tile-icon blue">
            <svg viewBox="0 0 24 24">
              <path d="M21 3L3 10l7 4 4 7z" />
              <path d="M10 14l11-11" />
            </svg>
          </div>
          <div className="quick-tile-text">
            <strong>Inbox & Poruke</strong>
            <span>{neprocitana > 0 ? `${neprocitana} nova zahteva` : "Svi razgovori"}</span>
          </div>
        </a>

        <a href="account.html" className="quick-tile-link">
          <div className="quick-tile-icon orange">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="8.5" r="2.5" />
              <circle cx="7.5" cy="14" r="2" />
              <circle cx="16.5" cy="14" r="2" />
            </svg>
          </div>
          <div className="quick-tile-text">
            <strong>Moji timovi</strong>
            <span>{brojTimova > 0 ? `${brojTimova} aktivna tima` : "Kreiraj ili uđi"}</span>
          </div>
        </a>

        <a href="account.html" className="quick-tile-link">
          <div className="quick-tile-icon">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
            </svg>
          </div>
          <div className="quick-tile-text">
            <strong>Moj nalog</strong>
            <span>{jeMentor ? "Predmeti i satnica" : "Profil i škola"}</span>
          </div>
        </a>
      </div>

      {/* GLAVNI BENTO RED (LEVO + DESNO) */}
      <div className="dashboard-bento-grid">
        {/* LEVA KARTICA: RAZLIČITA ZA MENTORA I STUDENTA */}
        {jeMentor ? (
          <div className="bubble-card dash-panel">
            <div>
              <div className="dash-panel-head">
                <h2>Predmeti koje predajem</h2>
                <a href="account.html" className="inline-link-accent">
                  Izmeni predmete →
                </a>
              </div>

              {predmeti.length > 0 ? (
                <div className="mentor-subjects-grid">
                  {predmeti.map((pred, idx) => (
                    <span key={idx} className="mentor-subject-pill">
                      {pred}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="mentor-empty-subjects">
                  Još nisi dodao predmete na svom profilu.{" "}
                  <a href="account.html" className="inline-link-accent">
                    Dodaj ih jednim klikom na Nalogu →
                  </a>
                </div>
              )}
            </div>

            <div className="mentor-metrics-bar">
              <div className="mentor-rate-box">
                <span>Prosečna satnica</span>
                <strong>
                  {profil?.cena_po_satu ? `${profil.cena_po_satu} RSD / h` : "Nije postavljena"}
                </strong>
              </div>

              <button
                type="button"
                className={`availability-toggle-btn ${slobodanOdmah ? "" : "busy"}`}
                onClick={promeniDostupnost}
                disabled={menjaStatus}
                title="Klikni da promeniš status vidljivosti u pretrazi"
              >
                <span>{slobodanOdmah ? "● Slobodan odmah" : "● Trenutno zauzet"}</span>
              </button>
            </div>
          </div>
        ) : (
          /* STUDENT ZADRŽAVA 3 PRIVREMENE LEKCIJE */
          <div className="bubble-card dash-panel">
            <div className="dash-panel-head">
              <h2>Privremene lekcije</h2>
              <span className="counter-chip">{privremeneLekcije.length} / 3</span>
            </div>

            <div className="temp-lessons-circles">
              {[0, 1, 2].map((slotIdx) => {
                const lekcija = privremeneLekcije[slotIdx];
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    className={`lesson-bubble-slot ${lekcija ? "filled" : ""}`}
                    onClick={() => !lekcija && setModalLekcijaOtvoren(true)}
                    title={lekcija ? lekcija : "Dodaj privremenu lekciju"}
                  >
                    {lekcija ? (
                      <>
                        <span className="lesson-bubble-title">{lekcija}</span>
                        <span
                          className="lesson-bubble-remove"
                          onClick={(e) => obrisiPrivremenuLekciju(slotIdx, e)}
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

            <p style={{ margin: 0, fontSize: "12.5px", color: "#CBD5E1", textAlign: "center" }}>
              Dodaj do 3 oblasti iz kojih ti trenutno treba pomoć da bi te mentori lakše našli.
            </p>
          </div>
        )}

        {/* DESNA KARTICA: PROFIL + POSLEDNJA OBAVEŠTENJA */}
        <div className="bubble-card dash-panel">
          <div>
            <a href="account.html" className="profile-shortcut-row">
              <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                <div className="profile-avatar-ring">
                  {profil?.avatar_url ? (
                    <img src={profil.avatar_url} alt="" />
                  ) : (
                    inicijali(punoIme)
                  )}
                </div>
                <div style={{ minWidth: 0 }}>
                  <strong style={{ display: "block", fontSize: "15.5px", color: "#F9FAFB" }}>
                    {punoIme}
                  </strong>
                  <span style={{ fontSize: "12.5px", color: "#CBD5E1" }}>
                    {jeMentor
                      ? `Mentorski profil${profil?.skola ? ` • ${profil.skola}` : ""}`
                      : `Studentski profil${profil?.skola ? ` • ${profil.skola}` : ""}`}
                  </span>
                </div>
              </div>
              <span style={{ color: "var(--accent)", fontWeight: 800 }}>›</span>
            </a>

            <div className="mini-inbox-preview">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "12px", fontWeight: 800, color: "#CBD5E1", textTransform: "uppercase" }}>
                  Poslednje aktivnosti
                </span>
                <a href="inbox.html" className="inline-link-accent">Otvori Inbox →</a>
              </div>

              {obavestenja.length === 0 ? (
                <div className="mini-notif-item">
                  <span>Nema novih zahteva u Inbox-u.</span>
                </div>
              ) : (
                obavestenja.slice(0, 2).map((n) => (
                  <div key={n.obavestenje_id} className="mini-notif-item">
                    <div>
                      <strong>{NASLOV_OBAVESTENJA[n.tip] || "Obaveštenje"}</strong>
                      <span>{n.tekst}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* DONJA 1-KLIK KARTICA KA PRETRAZI */}
      <a href="search.html" className="bubble-card bottom-cta-banner">
        <div className="cta-banner-left">
          <div className="cta-circle-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="8.5" r="2.5" />
              <circle cx="7.5" cy="14" r="2" />
              <circle cx="16.5" cy="14" r="2" />
            </svg>
          </div>
          <div>
            <h3>{jeMentor ? "Pronađi studente i timove" : "Pronađi mentore i timove"}</h3>
            <p>
              {jeMentor
                ? "Pretraži studente kojima treba pomoć iz tvojih predmeta."
                : "Pretraži mentore po predmetu, školi i ceni ili uđi u studijski tim."}
            </p>
          </div>
        </div>
        <div className="cta-arrow-pill">›</div>
      </a>

      {/* MODAL ZA DODAVANJE PRIVREMENE LEKCIJE (SAMO STUDENT) */}
      {!jeMentor && modalLekcijaOtvoren && (
        <div
          className="modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && setModalLekcijaOtvoren(false)}
        >
          <div className="bubble-card" style={{ maxWidth: "460px", width: "100%", marginBottom: 0 }}>
            <div className="bubble-card-header">
              <h2>Dodaj privremenu lekciju</h2>
              <button
                type="button"
                className="tag-pill"
                onClick={() => setModalLekcijaOtvoren(false)}
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                dodajPrivremenuLekciju(novaLekcijaInput);
              }}
            >
              <input
                type="text"
                className="bubble-input"
                placeholder="Npr. Matematika 1 — Integrali..."
                value={novaLekcijaInput}
                onChange={(e) => setNovaLekcijaInput(e.target.value)}
                autoFocus
              />
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "16px" }}>
                {PREDLOZENE_LEKCIJE.map((pred) => (
                  <button
                    key={pred}
                    type="button"
                    className="tag-pill"
                    onClick={() => dodajPrivremenuLekciju(pred)}
                  >
                    + {pred}
                  </button>
                ))}
              </div>
              <button type="submit" className="btn" style={{ width: "100%" }}>
                Sačuvaj lekciju
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<HomeApp />);