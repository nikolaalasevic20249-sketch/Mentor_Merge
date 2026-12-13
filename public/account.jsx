const { useState, useEffect, useRef } = React;

const DOSTUPNI_PREDMETI = [
  "Matematika 1",
  "Programiranje 1",
  "Baze podataka",
  "React & Web",
  "Fizika",
  "Engleski B2",
  "Analiza",
  "Algoritmi"
];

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

async function uploadSliku(file, userId, folder) {
  const ekstenzija = (file.name.split(".").pop() || "jpg").toLowerCase();
  const putanja = `${userId}/${folder}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ekstenzija}`;

  const { error } = await db.storage.from("profili").upload(putanja, file, {
    cacheControl: "3600",
    contentType: file.type || undefined
  });
  if (error) throw error;

  return db.storage.from("profili").getPublicUrl(putanja).data.publicUrl;
}

function parsirajParagrafe(vrednost, podrazumevano = []) {
  if (!vrednost) return podrazumevano;
  try {
    const p = JSON.parse(vrednost);
    return Array.isArray(p) ? p : [vrednost];
  } catch {
    return [vrednost];
  }
}

function AccountApp() {
  const [user, setUser] = useState(undefined);
  const [editMode, setEditMode] = useState(false);
  const [cuvanjeUToku, setCuvanjeUToku] = useState(false);

  // Podaci profila (uključujući polja za pretragu/filtere)
  const [ime, setIme] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [skola, setSkola] = useState("");
  const [predmeti, setPredmeti] = useState([]);
  const [cenaPoSatu, setCenaPoSatu] = useState("");
  const [slobodanOdmah, setSlobodanOdmah] = useState(true);
  const [paragrafi, setParagrafi] = useState([
    "Zdravo! Ovde možeš da napišeš ukratko čime se baviš, koje projekte voliš i kakvu saradnju tražiš."
  ]);
  const [slike, setSlike] = useState([]);

  // Stanja za tim: "nema" | "admin" | "clan"
  const [statusTima, setStatusTima] = useState("nema");
  const [mojTim, setMojTim] = useState(null);
  const [timParagrafi, setTimParagrafi] = useState([]);
  const [timSlike, setTimSlike] = useState([]);
  const [clanoviTima, setClanoviTima] = useState([]);

  const [prikaziKreiranjeTima, setPrikaziKreiranjeTima] = useState(false);
  const [noviTimForm, setNoviTimForm] = useState({
    naziv: "",
    predmet: "Programiranje 1",
    skola: "",
    vidljivost: "Public",
    opis: ""
  });

  const timSekcijaRef = useRef(null);

  function postaviPodatkeTima(timObj) {
    setMojTim(timObj);
    setTimParagrafi(parsirajParagrafe(timObj.opis, []));
    setTimSlike(Array.isArray(timObj.slike) ? timObj.slike : []);
  }

  async function ucitajStatusTima(userId) {
    const { data: adminTimovi } = await db
      .from("tim")
      .select("*")
      .eq("admin_id", userId)
      .limit(1);

    if (adminTimovi && adminTimovi.length > 0) {
      setStatusTima("admin");
      postaviPodatkeTima(adminTimovi[0]);
      await ucitajClanove(adminTimovi[0].tim_id);
      return;
    }

    const { data: clanstvo } = await db
      .from("tim_clan")
      .select("tim_id")
      .eq("korisnik_id", userId)
      .limit(1);

    if (clanstvo && clanstvo.length > 0) {
      const { data: timPodaci } = await db
        .from("tim")
        .select("*")
        .eq("tim_id", clanstvo[0].tim_id)
        .single();

      if (timPodaci) {
        setStatusTima("clan");
        postaviPodatkeTima(timPodaci);
        await ucitajClanove(timPodaci.tim_id);
        return;
      }
    }

    setStatusTima("nema");
    setMojTim(null);
    setTimParagrafi([]);
    setTimSlike([]);
    setClanoviTima([]);
  }

  async function ucitajClanove(timId) {
    const { data } = await db
      .from("tim_clan")
      .select("korisnik_id, profil(ime, uloga)")
      .eq("tim_id", timId);
    if (data) setClanoviTima(data);
  }

  useEffect(() => {
    (async () => {
      const { data: { user: u } } = await db.auth.getUser();
      setUser(u || null);
      if (!u) return;

      if (typeof sacuvajKorisnikaUBazi === "function") {
        await sacuvajKorisnikaUBazi(u);
      }

      const { data: profilPodaci } = await db
        .from("profil")
        .select("*")
        .eq("id", u.id)
        .single();

      if (profilPodaci) {
        setIme(profilPodaci.ime || u.user_metadata?.ime || u.email.split("@")[0]);
        if (profilPodaci.avatar_url) setAvatarUrl(profilPodaci.avatar_url);
        setSkola(profilPodaci.skola || "");
        setPredmeti(Array.isArray(profilPodaci.predmeti) ? profilPodaci.predmeti : []);
        setCenaPoSatu(profilPodaci.cena_po_satu !== null && profilPodaci.cena_po_satu !== undefined ? String(profilPodaci.cena_po_satu) : "");
        setSlobodanOdmah(profilPodaci.slobodan_odmah !== false);

        if (profilPodaci.opis) {
          setParagrafi(parsirajParagrafe(profilPodaci.opis, paragrafi));
        }
        if (Array.isArray(profilPodaci.slike)) {
          setSlike(profilPodaci.slike);
        }
      } else {
        setIme(u.user_metadata?.ime || u.email.split("@")[0]);
      }

      await ucitajStatusTima(u.id);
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

  function togglePredmet(predmet) {
    setPredmeti((prev) =>
      prev.includes(predmet) ? prev.filter((p) => p !== predmet) : [...prev, predmet]
    );
  }

  async function promeniAvatar(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      setAvatarUrl(await uploadSliku(file, user.id, "avatar"));
    } catch (err) {
      alert("Greška pri slanju slike: " + err.message);
    }
  }

  async function dodajSlike(e) {
    const fajlovi = Array.from(e.target.files);
    e.target.value = "";
    if (!fajlovi.length) return;
    try {
      const noveSlike = await Promise.all(fajlovi.map((f) => uploadSliku(f, user.id, "galerija")));
      setSlike((stare) => [...stare, ...noveSlike]);
    } catch (err) {
      alert("Greška pri slanju slika: " + err.message);
    }
  }

  async function dodajTimSlike(e) {
    const fajlovi = Array.from(e.target.files);
    e.target.value = "";
    if (!fajlovi.length) return;
    try {
      const noveSlike = await Promise.all(fajlovi.map((f) => uploadSliku(f, user.id, "tim_galerija")));
      setTimSlike((stare) => [...stare, ...noveSlike]);
    } catch (err) {
      alert("Greška pri slanju slika tima: " + err.message);
    }
  }

  async function sacuvajSve() {
    setCuvanjeUToku(true);
    const cistoIme = ime.trim() || user.email.split("@")[0];
    const cistiParagrafi = paragrafi.map((p) => p.trim()).filter(Boolean);
    const parsedCena = cenaPoSatu.trim() !== "" && !isNaN(Number(cenaPoSatu)) ? Number(cenaPoSatu) : null;

    const { data: { user: azuriran } } = await db.auth.updateUser({
      data: { ime: cistoIme }
    });
    if (azuriran && typeof sacuvajKorisnikaUBazi === "function") {
      await sacuvajKorisnikaUBazi(azuriran, cistoIme);
    }

    const { error } = await db
      .from("profil")
      .update({
        ime: cistoIme,
        opis: JSON.stringify(cistiParagrafi),
        avatar_url: avatarUrl || null,
        slike: slike,
        skola: skola.trim(),
        predmeti: predmeti,
        cena_po_satu: jeMentor ? parsedCena : null,
        slobodan_odmah: slobodanOdmah
      })
      .eq("id", user.id);

    setCuvanjeUToku(false);
    if (error) {
      alert("Greška pri čuvanju: " + error.message);
      return;
    }

    setIme(cistoIme);
    setParagrafi(cistiParagrafi);
    setEditMode(false);
  }

  async function kreirajNoviTim(e) {
    e.preventDefault();
    if (!noviTimForm.naziv.trim()) return alert("Unesi naziv tima!");

    setCuvanjeUToku(true);
    const pocetniParagrafi = noviTimForm.opis.trim() ? [noviTimForm.opis.trim()] : [];
    const generisaniKod = "#TIM-" + Math.floor(10 + Math.random() * 89);

    const { error } = await db
      .from("tim")
      .insert({
        admin_id: user.id,
        naziv: noviTimForm.naziv.trim(),
        predmet: noviTimForm.predmet.trim() || "Programiranje 1",
        skola: noviTimForm.skola.trim() || skola.trim(),
        vidljivost: noviTimForm.vidljivost,
        opis: JSON.stringify(pocetniParagrafi),
        slike: [],
        kod: generisaniKod
      });

    setCuvanjeUToku(false);
    if (error) {
      alert("Greška pri kreiranju tima: " + error.message);
      return;
    }

    setPrikaziKreiranjeTima(false);
    setNoviTimForm({ naziv: "", predmet: "Programiranje 1", skola: "", vidljivost: "Public", opis: "" });
    await ucitajStatusTima(user.id);
  }

  async function sacuvajPostavkeTima() {
    if (!mojTim) return;
    setCuvanjeUToku(true);
    const cistiTimParagrafi = timParagrafi.map((p) => p.trim()).filter(Boolean);

    const { error } = await db
      .from("tim")
      .update({
        naziv: mojTim.naziv,
        predmet: mojTim.predmet,
        skola: mojTim.skola || "",
        vidljivost: mojTim.vidljivost,
        opis: JSON.stringify(cistiTimParagrafi),
        slike: timSlike
      })
      .eq("tim_id", mojTim.tim_id);

    setCuvanjeUToku(false);
    if (error) {
      alert("Greška pri čuvanju postavki tima: " + error.message);
    } else {
      setTimParagrafi(cistiTimParagrafi);
      alert("Postavke tima su sačuvane!");
    }
  }

  async function obrisiTim() {
    if (!mojTim || !confirm("Da li sigurno želiš da obrišeš ovaj tim?")) return;
    const { error } = await db.from("tim").delete().eq("tim_id", mojTim.tim_id);
    if (!error) await ucitajStatusTima(user.id);
  }

  async function napustiTim() {
    if (!mojTim || !confirm("Da li želiš da napustiš tim?")) return;
    const { error } = await db
      .from("tim_clan")
      .delete()
      .eq("tim_id", mojTim.tim_id)
      .eq("korisnik_id", user.id);
    if (!error) await ucitajStatusTima(user.id);
  }

  function skrolujDoTima() {
    timSekcijaRef.current?.scrollIntoView({ behavior: "smooth" });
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
                  <input type="file" accept="image/*" hidden onChange={promeniAvatar} />
                  <span>+ Slika</span>
                </label>
              )}
            </div>

            <div className="account-identity">
              <div className="identity-badges" style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                <span className="greeting-pill">{jeMentor ? "Mentor" : "Student"}</span>
                <span className="status-pill">
                  <span className="status-dot" style={{ background: slobodanOdmah ? "#10b981" : "#f59e0b" }}></span>
                  {slobodanOdmah ? "Slobodan odmah" : "Trenutno zauzet"}
                </span>

                {/* STATUS TIMA PORED STATUSA AKTIVNOSTI */}
                {statusTima === "admin" && mojTim && (
                  <button
                    type="button"
                    className="tag-pill"
                    onClick={skrolujDoTima}
                    style={{ cursor: "pointer", background: "rgba(99, 102, 241, 0.25)", border: "1px solid #818cf8" }}
                  >
                    👑 Admin tima: {mojTim.naziv}
                  </button>
                )}

                {statusTima === "clan" && mojTim && (
                  <button
                    type="button"
                    className="tag-pill"
                    onClick={skrolujDoTima}
                    style={{ cursor: "pointer", background: "rgba(16, 185, 129, 0.2)", border: "1px solid #34d399" }}
                  >
                    👥 U timu: {mojTim.naziv}
                  </button>
                )}

                {statusTima === "nema" && (
                  <>
                    <a
                      href="search.html"
                      className="tag-pill"
                      style={{ textDecoration: "none", background: "rgba(244, 63, 94, 0.2)", border: "1px solid #fb7185" }}
                    >
                      🔍 Nema tim • Nađi tim
                    </a>
                    <button
                      type="button"
                      className="tag-pill"
                      onClick={() => {
                        setPrikaziKreiranjeTima(true);
                        setTimeout(skrolujDoTima, 100);
                      }}
                      style={{ cursor: "pointer" }}
                    >
                      + Napravi tim
                    </button>
                  </>
                )}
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

          {/* DETALJI ZA PRETRAGU I FILTERE (Škola, Predmeti, Cena, Dostupnost) */}
          {editMode ? (
            <div style={{ marginTop: "14px", borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: "14px" }}>
              <label className="field-label">Škola ili fakultet</label>
              <input
                type="text"
                className="bubble-input"
                placeholder="npr. FON Beograd, ETF Beograd, Matematička gimnazija..."
                value={skola}
                onChange={(e) => setSkola(e.target.value)}
              />

              <label className="field-label">Predmeti / Lekcije (klikni za izbor)</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
                {DOSTUPNI_PREDMETI.map((p) => {
                  const aktivan = predmeti.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      className="tag-pill"
                      onClick={() => togglePredmet(p)}
                      style={{
                        cursor: "pointer",
                        background: aktivan ? "rgba(16, 185, 129, 0.3)" : undefined,
                        border: aktivan ? "1px solid #34d399" : undefined
                      }}
                    >
                      {aktivan ? `✓ ${p}` : `+ ${p}`}
                    </button>
                  );
                })}
              </div>

              {jeMentor && (
                <>
                  <label className="field-label">Prosečna cena časa (RSD / h)</label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    className="bubble-input"
                    placeholder="npr. 1500"
                    value={cenaPoSatu}
                    onChange={(e) => setCenaPoSatu(e.target.value)}
                  />
                </>
              )}

              <label style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "8px", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={slobodanOdmah}
                  onChange={(e) => setSlobodanOdmah(e.target.checked)}
                />
                <span>Slobodan odmah za nove časove / saradnju</span>
              </label>
            </div>
          ) : (
            <div>
              <div className="info-row">
                <span className="info-label">Škola / Fakultet</span>
                <span className="info-value">{skola || "Nije uneto"}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Predmeti</span>
                <span className="info-value">{predmeti.length > 0 ? predmeti.join(", ") : "Nije izabrano"}</span>
              </div>
              {jeMentor && (
                <div className="info-row">
                  <span className="info-label">Cena po satu</span>
                  <span className="info-value">{cenaPoSatu ? `${cenaPoSatu} RSD / h` : "Po dogovoru"}</span>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 2. Paragrafi i slike PROFILA */}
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
                <input type="file" accept="image/*" multiple hidden onChange={dodajSlike} />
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

        {/* 3. DASHBOARD / PREGLED TIMA */}
        <section className="bubble-card" id="tim" ref={timSekcijaRef}>
          {statusTima === "admin" && mojTim && (
            <div>
              <div className="bubble-card-header">
                <h2>Dashboard tima: {mojTim.naziv}</h2>
                <span className="greeting-pill">Admin • Kod: {mojTim.kod || "#TIM"}</span>
              </div>

              <label className="field-label">Naziv tima</label>
              <input
                type="text"
                className="bubble-input"
                value={mojTim.naziv || ""}
                onChange={(e) => setMojTim({ ...mojTim, naziv: e.target.value })}
              />

              <label className="field-label">Glavni predmet tima</label>
              <select
                className="bubble-input"
                value={mojTim.predmet || "Programiranje 1"}
                onChange={(e) => setMojTim({ ...mojTim, predmet: e.target.value })}
              >
                {DOSTUPNI_PREDMETI.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>

              <label className="field-label">Škola / Fakultet tima</label>
              <input
                type="text"
                className="bubble-input"
                placeholder="npr. FON Beograd"
                value={mojTim.skola || ""}
                onChange={(e) => setMojTim({ ...mojTim, skola: e.target.value })}
              />

              <label className="field-label">Vidljivost</label>
              <select
                className="bubble-input"
                value={mojTim.vidljivost || "Public"}
                onChange={(e) => setMojTim({ ...mojTim, vidljivost: e.target.value })}
              >
                <option value="Public">Public (vidljivo svima u pretrazi)</option>
                <option value="Private">Private (ulazak samo sa kodom {mojTim.kod})</option>
              </select>

              <div className="bubble-card-header" style={{ marginTop: "16px" }}>
                <h3>Opis i projekti tima (paragrafe)</h3>
                <button type="button" className="tag-pill" onClick={() => setTimParagrafi([...timParagrafi, ""])}>
                  + Dodaj paragraf
                </button>
              </div>

              <div className="paragraphs-list">
                {timParagrafi.length === 0 && <p className="subtitle">Nema dodatih paragrafa za tim.</p>}
                {timParagrafi.map((tekst, idx) => (
                  <div key={idx} className="edit-paragraph-row">
                    <textarea
                      className="bubble-input bubble-textarea"
                      value={tekst}
                      onChange={(e) => {
                        const kopija = [...timParagrafi];
                        kopija[idx] = e.target.value;
                        setTimParagrafi(kopija);
                      }}
                    />
                    <button
                      type="button"
                      className="remove-item-btn"
                      onClick={() => setTimParagrafi(timParagrafi.filter((_, i) => i !== idx))}
                    >
                      Obriši
                    </button>
                  </div>
                ))}
              </div>

              <div className="gallery-header">
                <h3>Slike i radovi tima</h3>
                <label className="tag-pill">
                  <input type="file" accept="image/*" multiple hidden onChange={dodajTimSlike} />
                  <span>+ Dodaj slike</span>
                </label>
              </div>

              <div className="account-gallery">
                {timSlike.length === 0 && <p className="subtitle">Nema postavljenih slika tima.</p>}
                {timSlike.map((src, idx) => (
                  <div key={idx} className="gallery-item">
                    <img src={src} alt="" />
                    <button
                      type="button"
                      className="gallery-del-btn"
                      onClick={() => setTimSlike(timSlike.filter((_, i) => i !== idx))}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <div className="info-row" style={{ marginTop: "14px" }}>
                <span className="info-label">Članovi tima ({clanoviTima.length + 1})</span>
                <span className="info-value">
                  {ime} (Admin){clanoviTima.map((c) => `, ${c.profil?.ime || "Član"}`).join("")}
                </span>
              </div>

              <div className="account-actions-row" style={{ marginTop: "14px", display: "flex", gap: "10px" }}>
                <button type="button" className="btn" onClick={sacuvajPostavkeTima} disabled={cuvanjeUToku}>
                  {cuvanjeUToku ? "Čuvanje..." : "Sačuvaj postavke tima"}
                </button>
                <button type="button" className="remove-item-btn" onClick={obrisiTim}>
                  Obriši tim
                </button>
              </div>
            </div>
          )}

          {statusTima === "clan" && mojTim && (
            <div>
              <div className="bubble-card-header">
                <h2>Moj tim: {mojTim.naziv}</h2>
                <span className="mini-hint">Član (samo pregled)</span>
              </div>
              <div className="info-row"><span className="info-label">Naziv tima</span><span className="info-value">{mojTim.naziv}</span></div>
              <div className="info-row"><span className="info-label">Predmet</span><span className="info-value">{mojTim.predmet}</span></div>
              <div className="info-row"><span className="info-label">Škola / Fakultet</span><span className="info-value">{mojTim.skola || "—"}</span></div>
              <div className="info-row"><span className="info-label">Vidljivost</span><span className="info-value">{mojTim.vidljivost}</span></div>

              <div className="bubble-card-header" style={{ marginTop: "16px" }}>
                <h3>Opis i projekti tima</h3>
              </div>
              <div className="paragraphs-list">
                {timParagrafi.length === 0 ? (
                  <p className="subtitle">Nema dodatog opisa tima.</p>
                ) : (
                  timParagrafi.map((tekst, idx) => (
                    <p key={idx} className="profile-paragraph">{tekst}</p>
                  ))
                )}
              </div>

              <div className="gallery-header">
                <h3>Slike i radovi tima</h3>
              </div>
              <div className="account-gallery">
                {timSlike.length === 0 && <p className="subtitle">Nema postavljenih slika tima.</p>}
                {timSlike.map((src, idx) => (
                  <div key={idx} className="gallery-item">
                    <img src={src} alt="" />
                  </div>
                ))}
              </div>

              <div className="info-row" style={{ marginTop: "14px" }}>
                <span className="info-label">Članovi ({clanoviTima.length + 1})</span>
                <span className="info-value">
                  Admin + {clanoviTima.map((c) => c.profil?.ime || "Član").join(", ")}
                </span>
              </div>
              <div style={{ marginTop: "14px" }}>
                <button type="button" className="remove-item-btn" onClick={napustiTim}>
                  Napusti tim
                </button>
              </div>
            </div>
          )}

          {statusTima === "nema" && (
            <div>
              <div className="bubble-card-header">
                <h2>Tim</h2>
                <span className="mini-hint">Nisi član nijednog tima</span>
              </div>

              {!prikaziKreiranjeTima ? (
                <div>
                  <p className="subtitle" style={{ marginBottom: "14px" }}>
                    Trenutno nisi u timu. Pronađi postojeći tim na pretrazi ili napravi svoj tim i postani admin.
                  </p>
                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    <a href="search.html" className="btn">Nađi tim na Search-u</a>
                    <button type="button" className="btn btn-bubble-soft" onClick={() => setPrikaziKreiranjeTima(true)}>
                      + Napravi novi tim
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={kreirajNoviTim}>
                  <label className="field-label">Naziv novog tima *</label>
                  <input
                    type="text"
                    className="bubble-input"
                    required
                    placeholder="npr. Hakaton Senores"
                    value={noviTimForm.naziv}
                    onChange={(e) => setNoviTimForm({ ...noviTimForm, naziv: e.target.value })}
                  />

                  <label className="field-label">Predmet / Oblast</label>
                  <select
                    className="bubble-input"
                    value={noviTimForm.predmet}
                    onChange={(e) => setNoviTimForm({ ...noviTimForm, predmet: e.target.value })}
                  >
                    {DOSTUPNI_PREDMETI.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>

                  <label className="field-label">Škola / Fakultet tima</label>
                  <input
                    type="text"
                    className="bubble-input"
                    placeholder="npr. FON Beograd"
                    value={noviTimForm.skola}
                    onChange={(e) => setNoviTimForm({ ...noviTimForm, skola: e.target.value })}
                  />

                  <label className="field-label">Vidljivost</label>
                  <select
                    className="bubble-input"
                    value={noviTimForm.vidljivost}
                    onChange={(e) => setNoviTimForm({ ...noviTimForm, vidljivost: e.target.value })}
                  >
                    <option value="Public">Public</option>
                    <option value="Private">Private</option>
                  </select>

                  <label className="field-label">Početni opis tima</label>
                  <textarea
                    className="bubble-input bubble-textarea"
                    placeholder="Opiši ukratko cilj vašeg tima..."
                    value={noviTimForm.opis}
                    onChange={(e) => setNoviTimForm({ ...noviTimForm, opis: e.target.value })}
                  />

                  <div style={{ display: "flex", gap: "10px", marginTop: "12px" }}>
                    <button type="submit" className="btn" disabled={cuvanjeUToku}>
                      {cuvanjeUToku ? "Kreiranje..." : "Kreiraj tim"}
                    </button>
                    <button type="button" className="btn btn-bubble-soft" onClick={() => setPrikaziKreiranjeTima(false)}>
                      Otkaži
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </section>

        {/* 4. Sačuvaj & Logout */}
        <section className="bubble-card">
          <div className="account-actions-row">
            {editMode && (
              <button type="button" className="btn" onClick={sacuvajSve} disabled={cuvanjeUToku}>
                {cuvanjeUToku ? "Čuvanje..." : "Sačuvaj izmene"}
              </button>
            )}
            <button type="button" className="btn btn-bubble-soft" onClick={() => logout()}>Logout</button>
          </div>
        </section>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<AccountApp />);