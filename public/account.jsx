const { useState, useEffect, useRef } = React;

// SVI_PREDMETI i SVE_SKOLE dolaze iz opcije.js (iste liste kao u signup formi i pretrazi)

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

// ===== POVEZANE APLIKACIJE =====
// Spoljni nalozi (Google, Microsoft/Teams, GitHub...) se povezuju preko Supabase Auth (linkIdentity),
// a linkovi za video pozive (Meet, Teams, Zoom) se čuvaju u user_metadata.pozivi.
// Liste SPOLJNI_NALOZI i APLIKACIJE_ZA_POZIV su u opcije.js.
const KLJUC_POVEZIVANJA = "mm_povezivanje"; // koji provajder se povezuje (preživi odlazak na Google, GitHub...)

function porukaGreskePovezivanja(greska, naziv) {
  const tekst = `${greska?.code || ""} ${greska?.message || ""}`;
  if (/manual.?linking/i.test(tekst)) {
    return "Povezivanje naloga nije uključeno u Supabase-u: Authentication → Sign In / Providers → „Allow manual linking“.";
  }
  if (/provider is not enabled|unsupported provider/i.test(tekst)) {
    return `${naziv} još nije podešen u Supabase-u (Authentication → Sign In / Providers → ${naziv}).`;
  }
  if (/identity_already_exists|already linked/i.test(tekst)) {
    return `Ovaj ${naziv} nalog je već povezan sa drugim MentorMatch nalogom.`;
  }
  if (/single_identity|at least 1 identity/i.test(tekst)) {
    return "To je jedini način prijave na tvoj nalog, pa ta veza ne može da se prekine.";
  }
  if (/access_denied/i.test(tekst)) return `Povezivanje sa ${naziv} je otkazano.`;
  return `${naziv}: ${greska?.message || "nepoznata greška"}`;
}

function opisIdentiteta(identitet) {
  const d = identitet.identity_data || {};
  return d.email || d.user_name || d.preferred_username || d.full_name || d.name || "";
}

function PovezaneAplikacije({ user }) {
  const [identiteti, setIdentiteti] = useState(null); // null = učitava se
  const [radi, setRadi] = useState("");               // provajder koji se upravo povezuje ili odvezuje
  const [poruka, setPoruka] = useState(null);         // { tekst, greska }
  const [pozivi, setPozivi] = useState(() => {
    const sacuvano = user.user_metadata?.pozivi || {};
    return Object.fromEntries(
      APLIKACIJE_ZA_POZIV.map((a) => [a.id, typeof sacuvano[a.id] === "string" ? sacuvano[a.id] : ""])
    );
  });
  const [cuvaPozive, setCuvaPozive] = useState(false);
  const sekcijaRef = useRef(null);

  async function ucitajIdentitete() {
    const { data, error } = await db.auth.getUserIdentities();
    if (error) {
      setIdentiteti([]);
      setPoruka({ tekst: "Povezani nalozi nisu učitani: " + error.message, greska: true });
      return [];
    }
    const lista = data?.identities || [];
    setIdentiteti(lista);
    return lista;
  }

  useEffect(() => {
    (async () => {
      const lista = await ucitajIdentitete();

      // Povratak sa stranice provajdera posle povezivanja
      const provider = sessionStorage.getItem(KLJUC_POVEZIVANJA);
      sessionStorage.removeItem(KLJUC_POVEZIVANJA);
      const naziv = SPOLJNI_NALOZI.find((n) => n.provider === provider)?.naziv || "Spoljni nalog";
      const greska = window.GRESKA_POVEZIVANJA; // account.html je skloni iz adrese pre nego što je Supabase vidi
      if (greska) {
        setPoruka({ tekst: porukaGreskePovezivanja({ code: greska.kod, message: greska.opis }, naziv), greska: true });
      } else if (provider && lista.some((i) => i.provider === provider)) {
        setPoruka({ tekst: `✓ ${naziv} je povezan sa tvojim nalogom.`, greska: false });
      }

      if (provider || greska || location.hash === "#aplikacije") {
        setTimeout(() => sekcijaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
      }
    })();
  }, []);

  async function povezi(n) {
    setPoruka(null);
    setRadi(n.provider);
    sessionStorage.setItem(KLJUC_POVEZIVANJA, n.provider);
    const { error } = await db.auth.linkIdentity({
      provider: n.provider,
      // Bez # u adresi: Supabase dodaje svoje podatke posle #
      options: { redirectTo: location.origin + location.pathname, ...(n.scopes ? { scopes: n.scopes } : {}) }
    });
    // Ako je uspelo, pregledač već prelazi na stranicu provajdera
    if (error) {
      sessionStorage.removeItem(KLJUC_POVEZIVANJA);
      setRadi("");
      setPoruka({ tekst: porukaGreskePovezivanja(error, n.naziv), greska: true });
    }
  }

  async function odvezi(identitet, n) {
    if (!confirm(`Prekinuti vezu sa nalogom ${n.naziv}?`)) return;
    setPoruka(null);
    setRadi(n.provider);
    const { error } = await db.auth.unlinkIdentity(identitet);
    setRadi("");
    if (error) return setPoruka({ tekst: porukaGreskePovezivanja(error, n.naziv), greska: true });
    await ucitajIdentitete();
    setPoruka({ tekst: `Veza sa nalogom ${n.naziv} je prekinuta.`, greska: false });
  }

  async function sacuvajPozive(e) {
    e.preventDefault();
    const cisti = {};
    for (const a of APLIKACIJE_ZA_POZIV) {
      const link = (pozivi[a.id] || "").trim();
      if (!link) continue;
      if (!a.obrazac.test(link)) {
        return setPoruka({ tekst: `Link za ${a.naziv} nije ispravan. Primer: ${a.primer}`, greska: true });
      }
      cisti[a.id] = link;
    }

    setCuvaPozive(true);
    const { error } = await db.auth.updateUser({ data: { pozivi: cisti } });
    setCuvaPozive(false);
    if (error) return setPoruka({ tekst: "Linkovi nisu sačuvani: " + error.message, greska: true });

    setPozivi(Object.fromEntries(APLIKACIJE_ZA_POZIV.map((a) => [a.id, cisti[a.id] || ""])));
    setPoruka({ tekst: "✓ Linkovi za pozive su sačuvani. U Inboxu ih šalješ dugmetom 📹.", greska: false });
  }

  return (
    <section className="bubble-card" id="aplikacije" ref={sekcijaRef}>
      <div className="bubble-card-header">
        <h2>Povezane aplikacije</h2>
      </div>
      <p className="subtitle">
        Poveži spoljne naloge sa svojim MentorMatch nalogom. Posle toga možeš da se prijaviš i preko njih.
      </p>

      {poruka && (
        <p className={`app-poruka ${poruka.greska ? "greska" : ""}`} role="status">{poruka.tekst}</p>
      )}

      <div className="app-lista">
        {SPOLJNI_NALOZI.map((n) => {
          const identitet = (identiteti || []).find((i) => i.provider === n.provider);
          const opis = identitet ? opisIdentiteta(identitet) : "";
          return (
            <div className="app-row" key={n.provider}>
              <div className="app-logo" style={{ background: n.boja }} aria-hidden="true">{n.naziv[0]}</div>
              <div className="app-info">
                <strong>{n.naziv}</strong>
                <span>{identitet ? `✓ Povezano${opis ? ` • ${opis}` : ""}` : n.opis}</span>
              </div>
              {identiteti === null ? (
                <span className="app-status">…</span>
              ) : identitet ? (
                <button type="button" className="remove-item-btn" disabled={!!radi} onClick={() => odvezi(identitet, n)}>
                  {radi === n.provider ? "…" : "Prekini vezu"}
                </button>
              ) : (
                <button type="button" className="btn app-btn" disabled={!!radi} onClick={() => povezi(n)}>
                  {radi === n.provider ? "Otvaram…" : "Poveži"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <h3 className="app-podnaslov">Linkovi za video pozive</h3>
      <p className="subtitle">
        Sačuvaj svoj stalni link za sastanak. U Inboxu ga dugmetom 📹 šalješ u razgovor sa mentorom, studentom ili timom.
      </p>
      <form onSubmit={sacuvajPozive}>
        {APLIKACIJE_ZA_POZIV.map((a) => (
          <div key={a.id} className="poziv-polje">
            <label className="field-label" htmlFor={`poziv-${a.id}`}>{a.naziv}</label>
            <div className="poziv-unos">
              <input
                id={`poziv-${a.id}`}
                type="url"
                className="bubble-input"
                placeholder={a.primer}
                value={pozivi[a.id] || ""}
                onChange={(e) => setPozivi({ ...pozivi, [a.id]: e.target.value })}
              />
              <a className="tag-pill" href={a.novi} target="_blank" rel="noopener noreferrer" title={`Napravi novi ${a.naziv} sastanak`}>
                Napravi ↗
              </a>
            </div>
          </div>
        ))}
        <button type="submit" className="btn" disabled={cuvaPozive}>
          {cuvaPozive ? "Čuvanje…" : "Sačuvaj linkove"}
        </button>
      </form>
    </section>
  );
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
  const [kodTima, setKodTima] = useState("");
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

  // Učitaj tim korisnika: "admin" | "clan" | "ceka" (traži ulazak) | "nema"
  // Student je u najviše jednom timu (supabase/predmeti_i_timovi.sql)
  async function ucitajStatusTima(userId) {
    const { data: clanstvo } = await db
      .from("tim_clan")
      .select("tim_id, status")
      .eq("korisnik_id", userId)
      .limit(1)
      .maybeSingle();

    const { data: timPodaci } = clanstvo
      ? await db.from("tim").select("*").eq("tim_id", clanstvo.tim_id).maybeSingle()
      : { data: null };

    if (!timPodaci) {
      setStatusTima("nema");
      setMojTim(null);
      setTimParagrafi([]);
      setTimSlike([]);
      setClanoviTima([]);
      return;
    }

    setStatusTima(timPodaci.admin_id === userId ? "admin" : clanstvo.status === "ceka" ? "ceka" : "clan");
    postaviPodatkeTima(timPodaci);
    if (clanstvo.status === "clan") await ucitajClanove(timPodaci.tim_id);
    else setClanoviTima([]);
  }

  // Članovi i zahtevi za ulazak, sa imenima iz tabele "profil"
  async function ucitajClanove(timId) {
    const { data } = await db.from("tim_clan").select("korisnik_id, status").eq("tim_id", timId);
    const clanovi = data || [];
    const ids = clanovi.map((c) => c.korisnik_id).filter(Boolean);
    const { data: profili } = ids.length
      ? await db.from("profil").select("id, ime").in("id", ids)
      : { data: [] };
    const imena = new Map((profili || []).map((p) => [p.id, p.ime]));
    setClanoviTima(clanovi.map((c) => ({ ...c, ime: imena.get(c.korisnik_id) || "Bez imena" })));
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

    // Baza pravi tim, upisuje admina kao člana i dodeljuje kod od 5 znakova
    const { error } = await db.rpc("napravi_tim", {
      p_naziv: noviTimForm.naziv.trim(),
      p_predmet: noviTimForm.predmet.trim() || null,
      p_opis: JSON.stringify(pocetniParagrafi),
      p_privatan: noviTimForm.vidljivost === "Private",
      p_skola: noviTimForm.skola.trim() || skola.trim() || null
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

    const { error } = await db.rpc("sacuvaj_tim", {
      p_tim: mojTim.tim_id,
      p_naziv: mojTim.naziv || "",
      p_predmet: mojTim.predmet || null,
      p_vidljivost: mojTim.vidljivost || "Public",
      p_opis: JSON.stringify(cistiTimParagrafi),
      p_slike: timSlike,
      p_skola: mojTim.skola || null
    });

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
    const { error } = await db.rpc("obrisi_tim", { p_tim: mojTim.tim_id });
    if (error) return alert(error.message);
    await ucitajStatusTima(user.id);
  }

  // Član napušta tim (ili student povlači zahtev za ulazak)
  async function napustiTim() {
    const pitanje = statusTima === "ceka" ? "Da li želiš da povučeš zahtev za ulazak?" : "Da li želiš da napustiš tim?";
    if (!mojTim || !confirm(pitanje)) return;
    const { error } = await db.rpc("napusti_tim", { p_tim: mojTim.tim_id });
    if (error) return alert(error.message);
    await ucitajStatusTima(user.id);
  }

  // Ulazak u tim kodom (javni ili privatni); admin tima zatim odobrava
  async function udjiKodom(e) {
    e.preventDefault();
    const kod = kodTima.trim().toUpperCase();
    if (!kod) return;
    setCuvanjeUToku(true);
    const { error } = await db.rpc("zatrazi_ulazak_u_tim", { p_kod: kod });
    setCuvanjeUToku(false);
    if (error) return alert(error.message);
    setKodTima("");
    await ucitajStatusTima(user.id);
  }

  // Admin: odobri / odbij zahtev ili izbaci člana
  async function upravljajClanom(fn, studentId) {
    if (fn === "ukloni_clana" && !confirm("Da li sigurno?")) return;
    const { error } = await db.rpc(fn, { p_tim: mojTim.tim_id, p_student: studentId });
    if (error) return alert(error.message);
    await ucitajClanove(mojTim.tim_id);
  }

  const primljeniClanovi = clanoviTima.filter((c) => c.status === "clan");
  const zahteviZaUlazak = clanoviTima.filter((c) => c.status === "ceka");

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

                {statusTima === "ceka" && mojTim && (
                  <button type="button" className="tag-pill" onClick={skrolujDoTima} style={{ cursor: "pointer" }}>
                    ⏳ Čeka odobrenje: {mojTim.naziv}
                  </button>
                )}

                {statusTima === "nema" && !jeMentor && (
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
                {SVI_PREDMETI.map((p) => {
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
                <span className="greeting-pill">Admin • Kod: {mojTim.kod_tima || "—"}</span>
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
                value={mojTim.predmet || ""}
                onChange={(e) => setMojTim({ ...mojTim, predmet: e.target.value })}
              >
                <option value="">Izaberi predmet</option>
                {/* stari tim može imati predmet koji nije na listi */}
                {[...new Set([...(mojTim.predmet ? [mojTim.predmet] : []), ...SVI_PREDMETI])].map((p) => (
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
                <option value="Private">Private (ulazak samo sa kodom {mojTim.kod_tima})</option>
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
                <span className="info-label">Kod tima</span>
                <span className="info-value"><strong>{mojTim.kod_tima || "—"}</strong></span>
              </div>
              <p className="subtitle">
                Pošalji kod studentima koje želiš u timu.
                {mojTim.vidljivost === "Private" ? " Privatnom timu se pristupa samo kodom." : ""}
              </p>

              <h3 style={{ marginTop: "14px" }}>Članovi tima ({primljeniClanovi.length})</h3>
              {primljeniClanovi.map((c) => (
                <div key={c.korisnik_id} className="info-row">
                  <span className="info-label">{c.ime}{c.korisnik_id === user.id ? " (Admin)" : ""}</span>
                  {c.korisnik_id !== user.id && (
                    <button type="button" className="remove-item-btn" onClick={() => upravljajClanom("ukloni_clana", c.korisnik_id)}>
                      Izbaci
                    </button>
                  )}
                </div>
              ))}

              {zahteviZaUlazak.length > 0 && (
                <>
                  <h3 style={{ marginTop: "14px" }}>Zahtevi za ulazak ({zahteviZaUlazak.length})</h3>
                  {zahteviZaUlazak.map((c) => (
                    <div key={c.korisnik_id} className="info-row">
                      <span className="info-label">{c.ime}</span>
                      <span style={{ display: "flex", gap: "8px" }}>
                        <button type="button" className="tag-pill" onClick={() => upravljajClanom("odobri_clana", c.korisnik_id)}>
                          Odobri
                        </button>
                        <button type="button" className="remove-item-btn" onClick={() => upravljajClanom("ukloni_clana", c.korisnik_id)}>
                          Odbij
                        </button>
                      </span>
                    </div>
                  ))}
                </>
              )}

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
              <div className="info-row"><span className="info-label">Kod tima</span><span className="info-value"><strong>{mojTim.kod_tima || "—"}</strong></span></div>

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
                <span className="info-label">Članovi ({primljeniClanovi.length})</span>
                <span className="info-value">
                  {primljeniClanovi
                    .map((c) => c.ime + (c.korisnik_id === mojTim.admin_id ? " (Admin)" : ""))
                    .join(", ")}
                </span>
              </div>
              <div style={{ marginTop: "14px" }}>
                <button type="button" className="remove-item-btn" onClick={napustiTim}>
                  Napusti tim
                </button>
              </div>
            </div>
          )}

          {/* OPCIJA D: ČEKA ODOBRENJE ZA ULAZAK */}
          {statusTima === "ceka" && mojTim && (
            <div>
              <div className="bubble-card-header">
                <h2>Tim: {mojTim.naziv}</h2>
                <span className="mini-hint">Čeka odobrenje</span>
              </div>
              <p className="subtitle" style={{ marginBottom: "14px" }}>
                Poslao si zahtev za ulazak. Kad te admin primi, ovde ćeš videti ceo tim.
              </p>
              <button type="button" className="remove-item-btn" onClick={napustiTim}>
                Povuci zahtev
              </button>
            </div>
          )}

          {/* OPCIJA C: NEMA TIM (ulazak kodom, pretraga ili kreiranje novog tima) */}
          {statusTima === "nema" && jeMentor && (
            <div>
              <div className="bubble-card-header">
                <h2>Timovi</h2>
              </div>
              <p className="subtitle">
                Mentori ne ulaze u tim kodom. Tim ti šalje match, a kad ga prihvatiš u inboxu, postaješ mentor tima.
              </p>
            </div>
          )}

          {statusTima === "nema" && !jeMentor && (
            <div>
              <div className="bubble-card-header">
                <h2>Tim</h2>
                <span className="mini-hint">Nisi član nijednog tima</span>
              </div>

              {!prikaziKreiranjeTima ? (
                <div>
                  <p className="subtitle" style={{ marginBottom: "14px" }}>
                    Uđi u tim pomoću koda, pronađi javni tim na pretrazi ili napravi svoj tim i postani admin.
                  </p>

                  <form onSubmit={udjiKodom} style={{ display: "flex", gap: "10px", marginBottom: "14px" }}>
                    <input
                      type="text"
                      className="bubble-input"
                      style={{ marginBottom: 0, textTransform: "uppercase", letterSpacing: "3px" }}
                      placeholder="Kod tima (5 znakova)"
                      maxLength={6}
                      value={kodTima}
                      onChange={(e) => setKodTima(e.target.value)}
                    />
                    <button type="submit" className="btn" disabled={cuvanjeUToku || !kodTima.trim()}>
                      Uđi kodom
                    </button>
                  </form>

                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    <a href="search.html" className="btn btn-bubble-soft">Nađi tim na Search-u</a>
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
                    <option value="">Izaberi predmet</option>
                    {SVI_PREDMETI.map((p) => (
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
                    <option value="Public">Public (vidljiv u pretrazi, ulazi se i kodom)</option>
                    <option value="Private">Private (ulazi se samo kodom)</option>
                  </select>
                  <p className="subtitle">Tim automatski dobija kod od 5 znakova koji deliš sa članovima.</p>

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

        {/* 4. Povezane aplikacije (Google, Microsoft/Teams, GitHub...) i linkovi za video pozive */}
        <PovezaneAplikacije user={user} />

        {/* 5. Sačuvaj & Logout */}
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