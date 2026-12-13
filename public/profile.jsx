const { useState, useEffect, useCallback } = React;

function inicijali(ime) {
  return (ime || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((d) => d[0].toUpperCase())
    .join("") || "?";
}

function parsirajOpis(rawOpis) {
  if (!rawOpis) return [];
  try {
    const parsed = JSON.parse(rawOpis);
    if (Array.isArray(parsed)) {
      return parsed.map((x) => String(x).trim()).filter(Boolean);
    }
  } catch {}
  return [String(rawOpis).trim()].filter(Boolean);
}

const DEMO_PROFILI = {
  "demo-m1": {
    id: "demo-m1",
    tip: "mentor",
    ime: "Dr Ana Kovačević",
    avatar_url: "",
    predmeti: ["Matematika 1", "Analiza"],
    naplata: 1800,
    skola: "PMF Beograd",
    opisStavke: [
      "6 godina iskustva u radu sa studentima tehničkih i prirodno-matematičkih fakulteta.",
      "Fokus na razumevanju zadataka za kolokvijume, pismene i usmene ispite."
    ],
    slobodan: true
  },
  "demo-m2": {
    id: "demo-m2",
    tip: "mentor",
    ime: "Stefan Petrović",
    avatar_url: "",
    predmeti: ["Programiranje 1", "React & Web", "Baze podataka"],
    naplata: 1500,
    skola: "ETF Beograd",
    opisStavke: [
      "Full-Stack developer sa fokusom na praktične projekte, strukture podataka i SQL.",
      "Pomažem oko izrade predispitnih obaveza, projekata i pripreme za tehničke intervjue."
    ],
    slobodan: true
  },
  "demo-s1": {
    id: "demo-s1",
    tip: "student",
    ime: "Milica Jovanović",
    avatar_url: "",
    predmeti: ["Baze podataka"],
    skola: "FON Beograd",
    opisStavke: [
      "Studentkinja 2. godine Informacionih sistema i tehnologija.",
      "Tražim mentora ili kolege za zajedničko vežbanje SQL-a i projektovanje baza."
    ],
    slobodan: true
  },
  "demo-t1": {
    id: "demo-t1",
    tip: "tim",
    ime: "CodeBubbles",
    predmeti: ["Baze podataka"],
    vidljivost: "Public",
    skola: "FON Beograd",
    maxClanova: 4,
    opisStavke: ["Tim za zajedničku pripremu kolokvijuma i projekata iz Baza podataka."],
    clanovi: [],
    slobodan: true
  },
  "demo-t2": {
    id: "demo-t2",
    tip: "tim",
    ime: "Algoritmi Ekipa",
    predmeti: ["Algoritmi", "Programiranje 1"],
    vidljivost: "Private",
    skola: "RAF Beograd",
    maxClanova: 4,
    opisStavke: ["Privatni tim za vežbanje algoritama i struktura podataka."],
    clanovi: [],
    slobodan: true
  }
};

function PublicProfileApp() {
  const [user, setUser] = useState(null);
  const [profil, setProfil] = useState(null);
  const [ucitavaSe, setUcitavaSe] = useState(true);
  const [greska, setGreska] = useState("");

  const [vezaStanje, setVezaStanje] = useState(null);
  const [clanstvoStatus, setClanstvoStatus] = useState(null);
  const [adminTimovi, setAdminTimovi] = useState([]);
  const [kaoTim, setKaoTim] = useState("");
  const [radiNa, setRadiNa] = useState(false);
  const [uklonjen, setUklonjen] = useState(false);

  const params = new URLSearchParams(window.location.search);
  const targetUserId = params.get("id");
  const targetTimId = params.get("tim");

  const ucitajSve = useCallback(async () => {
    setUcitavaSe(true);
    setGreska("");
    try {
      const ja = typeof trenutniKorisnik === "function" ? await trenutniKorisnik() : null;
      setUser(ja);

      if (!targetUserId && !targetTimId) {
        setGreska("Nije prosleđen ID profila ili tima.");
        return;
      }

      const jaSamMentor = (ja?.user_metadata?.uloga || "").toLowerCase() === "mentor";
      let jeAdminNekiTim = false;

      if (ja && !jaSamMentor) {
        const { data: sviMojiTimovi } = await db
          .from("tim")
          .select("tim_id, naziv, mentor_id")
          .eq("admin_id", ja.id);
        const lista = sviMojiTimovi || [];
        jeAdminNekiTim = lista.length > 0;
        setAdminTimovi(lista.filter((t) => !t.mentor_id));
      }

      const demoId = targetUserId || targetTimId;
      if (DEMO_PROFILI[demoId]) {
        const dp = DEMO_PROFILI[demoId];
        if (ja && jaSamMentor && dp.tip === "mentor") {
          setGreska("Pristup profilu nije dostupan.");
          return;
        }
        if (ja && !jaSamMentor && !jeAdminNekiTim && dp.tip === "student") {
          setGreska("Pristup profilu nije dostupan.");
          return;
        }
        setProfil(dp);
        return;
      }

      if (targetUserId) {
        if (ja && targetUserId === ja.id) {
          window.location.href = "account.html";
          return;
        }

        const { data: p, error } = await db
          .from("profil")
          .select("*")
          .eq("id", targetUserId)
          .maybeSingle();

        if (error) {
          setGreska(`Greška baze: ${error.message}`);
          return;
        }

        if (!p) {
          setGreska("Profil nije pronađen ili više ne postoji.");
          return;
        }

        const jeM = (p.uloga || "").toLowerCase() === "mentor";

        if (ja && jaSamMentor && jeM) {
          setGreska("Pristup profilu nije dostupan.");
          return;
        }
        if (ja && !jaSamMentor && !jeAdminNekiTim && !jeM) {
          setGreska("Pristup profilu nije dostupan.");
          return;
        }

        setProfil({
          id: p.id,
          praviKorisnik: true,
          tip: jeM ? "mentor" : "student",
          ime: p.ime || "Korisnik",
          avatar_url: p.avatar_url || "",
          predmeti: Array.isArray(p.predmeti) ? p.predmeti : [],
          naplata: jeM && typeof p.cena_po_satu === "number" ? p.cena_po_satu : null,
          skola: (p.skola || "").trim(),
          opisStavke: parsirajOpis(p.opis),
          slobodan: p.slobodan_odmah !== false
        });

        if (ja && jeM !== jaSamMentor) {
          const mentorId = jeM ? targetUserId : ja.id;
          const studentId = jeM ? ja.id : targetUserId;

          const [parRes, zahRes] = await Promise.all([
            db
              .from("match_par")
              .select("student_id, mentor_id")
              .eq("mentor_id", mentorId)
              .eq("student_id", studentId),
            db
              .from("match_zahtev")
              .select("mentor_id, student_id, tim_id, poslao_id, status")
              .eq("mentor_id", mentorId)
              .eq("student_id", studentId)
          ]);

          if ((parRes.data || []).length > 0) {
            setVezaStanje({ status: "prihvacen", jaPoslao: false });
          } else if ((zahRes.data || []).length > 0) {
            const z = zahRes.data[0];
            setVezaStanje({ status: z.status, jaPoslao: z.poslao_id === ja.id });
          } else {
            setVezaStanje(null);
          }
        }
        return;
      }

      if (targetTimId) {
        const { data: t, error } = await db
          .from("tim")
          .select("*")
          .eq("tim_id", targetTimId)
          .maybeSingle();

        if (error) {
          setGreska(`Greška baze: ${error.message}`);
          return;
        }

        if (!t) {
          setGreska("Tim nije pronađen.");
          return;
        }

        const { data: clanoviRows } = await db
          .from("tim_clan")
          .select("korisnik_id, status")
          .eq("tim_id", targetTimId);

        const aktivniIds = (clanoviRows || [])
          .filter((c) => c.status === "clan")
          .map((c) => c.korisnik_id);

        let aktivniClanovi = [];
        if (aktivniIds.length > 0) {
          const { data: clanProfili } = await db
            .from("profil")
            .select("id, ime, avatar_url, skola")
            .in("id", aktivniIds);

          aktivniClanovi = (clanProfili || []).map((cp) => ({
            id: cp.id,
            ime: cp.ime || "Član tima",
            avatar_url: cp.avatar_url || "",
            skola: cp.skola || "",
            jeAdmin: cp.id === t.admin_id
          }));
        }

        setProfil({
          id: t.tim_id,
          praviTim: true,
          tip: "tim",
          ime: t.naziv,
          avatar_url: "",
          predmeti: t.predmet ? [t.predmet] : [],
          vidljivost: t.vidljivost || "Public",
          skola: (t.skola || "").trim(),
          maxClanova: t.max_clanova || 4,
          imaMentora: !!t.mentor_id,
          razgovorId: t.razgovor_id || null,
          opisStavke: parsirajOpis(t.opis),
          clanovi: aktivniClanovi,
          slobodan: true
        });

        if (ja) {
          const moje = (clanoviRows || []).find((c) => c.korisnik_id === ja.id);
          setClanstvoStatus(moje ? moje.status : null);

          if (jaSamMentor) {
            const { data: zah } = await db
              .from("match_zahtev")
              .select("status, poslao_id")
              .eq("tim_id", targetTimId)
              .eq("mentor_id", ja.id);
            if ((zah || []).length > 0) {
              setVezaStanje({ status: zah[0].status, jaPoslao: zah[0].poslao_id === ja.id });
            }
          }
        }
      }
    } catch (err) {
      setGreska(`Greška: ${err?.message || "Nepoznata greška pri učitavanju profila."}`);
    } finally {
      setUcitavaSe(false);
    }
  }, [targetUserId, targetTimId]);

  useEffect(() => {
    ucitajSve();
  }, [ucitajSve]);

  const jaSamMentor = (user?.user_metadata?.uloga || "").toLowerCase() === "mentor";

  function razgovorUrl(razgovorId) {
    if (razgovorId) return `inbox.html?razgovor=${encodeURIComponent(razgovorId)}`;
    if (profil?.praviTim || (!jaSamMentor && kaoTim)) return "inbox.html";
    return `inbox.html?sa=${encodeURIComponent(profil.id)}`;
  }

  async function poveziSe() {
    if (!profil) return;
    if (!profil.praviKorisnik && !profil.praviTim) {
      setVezaStanje({ status: "ceka", jaPoslao: true });
      return;
    }
    if (!user || radiNa) return;

    setRadiNa(true);
    try {
      if (profil.praviTim && !jaSamMentor) {
        const { error } = await db.rpc("zatrazi_ulazak_u_tim", { p_tim: profil.id });
        if (error) return;
        await ucitajSve();
        return;
      }

      const parametri = profil.praviTim
        ? { p_tim: profil.id }
        : jaSamMentor
        ? { p_osoba: profil.id }
        : { p_osoba: profil.id, p_tim: kaoTim || null };

      const { data, error } = await db.rpc("posalji_match", parametri);
      if (error) return;

      if (data?.status === "prihvacen") {
        window.location.href = razgovorUrl(data.razgovor_id);
        return;
      }
      await ucitajSve();
    } finally {
      setRadiNa(false);
    }
  }

  function ukloniIzPretrage() {
    setUklonjen(true);
  }

  function renderAkcije() {
    if (!user) {
      return (
        <a href="login.html" className="btn-profile-connect">
          Prijavi se za povezivanje
        </a>
      );
    }

    if (uklonjen) {
      return (
        <div className="profile-primary-buttons">
          <span className="profile-state-badge muted">Uklonjen iz tvog prikaza</span>
          <button
            type="button"
            className="back-to-search-btn"
            onClick={() => setUklonjen(false)}
          >
            Vrati prikaz
          </button>
        </div>
      );
    }

    if (profil.tip === "tim" && !jaSamMentor) {
      if (clanstvoStatus === "clan") {
        return (
          <div className="profile-primary-buttons">
            <a href={razgovorUrl(profil.razgovorId)} className="btn-profile-connect">
              Pošalji poruku timu
            </a>
          </div>
        );
      }
      if (clanstvoStatus === "ceka") {
        return <span className="profile-state-badge">Zahtev poslat</span>;
      }
      if (profil.vidljivost === "Private") {
        return <span className="profile-state-badge muted">Privatni tim (ulaz preko koda u pretrazi)</span>;
      }
      return (
        <div className="profile-primary-buttons">
          <button
            type="button"
            className="btn-profile-connect"
            onClick={poveziSe}
            disabled={radiNa}
          >
            {radiNa ? "Šaljem" : "Pridruži se timu"}
          </button>
          <button type="button" className="btn-profile-remove" onClick={ukloniIzPretrage}>
            Ukloni
          </button>
        </div>
      );
    }

    if (vezaStanje?.status === "prihvacen" || (profil.tip === "tim" && profil.imaMentora && clanstvoStatus === "clan")) {
      return (
        <div className="profile-primary-buttons">
          <a href={razgovorUrl(profil.razgovorId)} className="btn-profile-connect">
            Pošalji poruku
          </a>
        </div>
      );
    }

    if ((profil.tip === "mentor") === jaSamMentor) {
      return (
        <div className="profile-primary-buttons">
          <span className="profile-state-badge muted">
            {profil.tip === "mentor" ? "Mentor" : "Student"}
          </span>
          <button type="button" className="btn-profile-remove" onClick={ukloniIzPretrage}>
            Ukloni
          </button>
        </div>
      );
    }

    if (vezaStanje?.status === "ceka" && vezaStanje.jaPoslao) {
      return <span className="profile-state-badge">Zahtev poslat</span>;
    }

    if (vezaStanje?.status === "ceka" && !vezaStanje.jaPoslao) {
      return (
        <div className="profile-primary-buttons">
          <button
            type="button"
            className="btn-profile-connect"
            onClick={poveziSe}
            disabled={radiNa}
          >
            {radiNa ? "Prihvatam" : "Prihvati zahtev"}
          </button>
          <button type="button" className="btn-profile-remove" onClick={ukloniIzPretrage}>
            Ukloni
          </button>
        </div>
      );
    }

    if (vezaStanje?.status === "odbijen") {
      return <span className="profile-state-badge muted">Zahtev je ranije odbijen</span>;
    }

    if (profil.tip === "tim" && profil.imaMentora) {
      return <span className="profile-state-badge muted">Tim već ima mentora</span>;
    }

    return (
      <>
        {!jaSamMentor && profil.tip === "mentor" && adminTimovi.length > 0 && (
          <label className="profile-team-select-row">
            <span>Šaljem kao:</span>
            <select
              className="profile-team-select"
              value={kaoTim}
              onChange={(e) => setKaoTim(e.target.value)}
            >
              <option value="">Ja lično</option>
              {adminTimovi.map((t) => (
                <option key={t.tim_id} value={t.tim_id}>Tim „{t.naziv}“</option>
              ))}
            </select>
          </label>
        )}

        <div className="profile-primary-buttons">
          <button
            type="button"
            className="btn-profile-connect"
            onClick={poveziSe}
            disabled={radiNa}
          >
            {radiNa ? "Šaljem" : "Poveži se"}
          </button>
          <button type="button" className="btn-profile-remove" onClick={ukloniIzPretrage}>
            Ukloni
          </button>
        </div>
      </>
    );
  }

  return (
    <div>
      <div className="profile-top-bar">
        <a href="search.html" className="back-to-search-btn">
          Nazad na pretragu
        </a>
      </div>

      {ucitavaSe && (
        <div>
          <div className="bubble-card skeleton-box" style={{ height: "165px", marginBottom: "18px" }} />
          <div className="profile-stats-strip">
            <div className="bubble-card skeleton-box" style={{ height: "78px" }} />
            <div className="bubble-card skeleton-box" style={{ height: "78px" }} />
            <div className="bubble-card skeleton-box" style={{ height: "78px" }} />
          </div>
          <div className="profile-details-grid">
            <div className="bubble-card skeleton-box" style={{ height: "180px" }} />
            <div className="bubble-card skeleton-box" style={{ height: "180px" }} />
          </div>
        </div>
      )}

      {!ucitavaSe && greska && (
        <div className="bubble-card" style={{ textAlign: "center", padding: "40px 20px" }}>
          <h2>{greska}</h2>
          <a href="search.html" className="btn" style={{ marginTop: "12px" }}>
            Vrati se na pretragu
          </a>
        </div>
      )}

      {!ucitavaSe && !greska && profil && (
        <>
          <div className="bubble-card profile-hero-card">
            <div className="profile-hero-glow" />

            <div className="profile-hero-main">
              <div className="profile-identity">
                <div className={`profile-avatar-xl ${profil.tip}`}>
                  {profil.avatar_url ? (
                    <img src={profil.avatar_url} alt="" />
                  ) : profil.tip === "tim" ? (
                    <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="8.5" r="2.5" />
                      <circle cx="7.5" cy="14" r="2" />
                      <circle cx="16.5" cy="14" r="2" />
                    </svg>
                  ) : (
                    inicijali(profil.ime)
                  )}
                </div>

                <div className="profile-title-block">
                  <div className="profile-badges-row">
                    <span className={`role-pill ${profil.tip}`}>
                      {profil.tip === "mentor"
                        ? "Mentor"
                        : profil.tip === "student"
                        ? "Student"
                        : `Tim (${profil.vidljivost})`}
                    </span>

                    {profil.tip !== "tim" && (
                      <span className={`status-pill ${profil.slobodan ? "" : "busy"}`}>
                        <span className="status-dot" />
                        {profil.slobodan ? "Slobodan za saradnju" : "Trenutno zauzet"}
                      </span>
                    )}
                  </div>

                  <h1>{profil.ime}</h1>

                  {profil.skola && (
                    <p className="profile-school-sub">{profil.skola}</p>
                  )}
                </div>
              </div>

              <div className="profile-actions-panel">
                {renderAkcije()}
              </div>
            </div>
          </div>

          <div className="profile-stats-strip">
            {profil.tip === "mentor" && (
              <div className="bubble-card stat-mini-card">
                <span className="stat-mini-label">Prosečna cena časa</span>
                <span className="stat-mini-value accent">
                  {typeof profil.naplata === "number" ? `${profil.naplata} RSD / h` : "Po dogovoru"}
                </span>
              </div>
            )}

            {profil.tip === "tim" && (
              <div className="bubble-card stat-mini-card">
                <span className="stat-mini-label">Popunjenost tima</span>
                <span className="stat-mini-value accent">
                  {(profil.clanovi || []).length} / {profil.maxClanova || 4} člana
                </span>
              </div>
            )}

            {profil.skola && (
              <div className="bubble-card stat-mini-card">
                <span className="stat-mini-label">Škola / Fakultet</span>
                <span className="stat-mini-value">{profil.skola}</span>
              </div>
            )}

            <div className="bubble-card stat-mini-card">
              <span className="stat-mini-label">Broj predmeta</span>
              <span className="stat-mini-value">
                {(profil.predmeti || []).length > 0
                  ? `${profil.predmeti.length} ${profil.predmeti.length === 1 ? "predmet" : "predmeta"}`
                  : "Nije navedeno"}
              </span>
            </div>
          </div>

          <div className="profile-details-grid">
            <div className="bubble-card profile-section-card">
              <h2>
                {profil.tip === "mentor"
                  ? "Biografija i način rada"
                  : profil.tip === "tim"
                  ? "Opis i cilj tima"
                  : "O studentu i ciljevi učenja"}
              </h2>

              {profil.opisStavke.length > 0 ? (
                <div className="bio-paragraphs">
                  {profil.opisStavke.map((tekst, i) => (
                    <div key={i} className="bio-bubble-item">
                      {tekst}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="subtitle" style={{ margin: 0 }}>
                  Korisnik još uvek nije dodao detaljan opis.
                </p>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
              <div className="bubble-card profile-section-card">
                <h2>
                  {profil.tip === "mentor"
                    ? "Predmeti koje drži"
                    : profil.tip === "tim"
                    ? "Fokus predmeti tima"
                    : "Predmeti koje uči"}
                </h2>

                {(profil.predmeti || []).length > 0 ? (
                  <div className="subjects-cloud">
                    {profil.predmeti.map((p, idx) => (
                      <span key={idx} className="subject-chip-lg">
                        {p}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="subtitle" style={{ margin: 0 }}>Nema navedenih predmeta.</p>
                )}
              </div>

              {profil.tip === "tim" && (profil.clanovi || []).length > 0 && (
                <div className="bubble-card profile-section-card">
                  <h2>Članovi tima</h2>
                  <div className="team-members-list">
                    {profil.clanovi.map((c) => (
                      <a
                        key={c.id}
                        href={`profile.html?id=${encodeURIComponent(c.id)}`}
                        className="team-member-row"
                      >
                        <div className="team-member-left">
                          <div className="member-mini-avatar">
                            {c.avatar_url ? <img src={c.avatar_url} alt="" /> : inicijali(c.ime)}
                          </div>
                          <div>
                            <strong style={{ display: "block", fontSize: "14px" }}>{c.ime}</strong>
                            {c.skola && (
                              <span style={{ fontSize: "12px", color: "#CBD5E1" }}>{c.skola}</span>
                            )}
                          </div>
                        </div>
                        {c.jeAdmin && <span className="role-pill">Admin</span>}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<PublicProfileApp />);