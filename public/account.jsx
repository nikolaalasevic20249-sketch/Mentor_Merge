const { useState, useEffect, useRef } = React;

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

function inicijali(ime) {
  return (ime || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((d) => d[0].toUpperCase())
    .join("") || "?";
}

function generisi6DigitKod() {
  const karakteri = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let rez = "";
  for (let i = 0; i < 6; i++) {
    rez += karakteri[Math.floor(Math.random() * karakteri.length)];
  }
  return rez;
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
const KLJUC_POVEZIVANJA = "mm_povezivanje";

const IKONE_NALOGA = {
  google: (
    <svg viewBox="0 0 48 48">
      <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z" />
      <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z" />
      <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z" />
      <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z" />
    </svg>
  ),
  azure: (
    <svg viewBox="0 0 24 24">
      <rect x="1" y="1" width="10.5" height="10.5" fill="#F25022" />
      <rect x="12.5" y="1" width="10.5" height="10.5" fill="#7FBA00" />
      <rect x="1" y="12.5" width="10.5" height="10.5" fill="#00A4EF" />
      <rect x="12.5" y="12.5" width="10.5" height="10.5" fill="#FFB900" />
    </svg>
  ),
  github: (
    <svg viewBox="0 0 24 24">
      <path fill="#181717" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  ),
  discord: (
    <svg viewBox="0 0 24 24">
      <path fill="#5865F2" d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
    </svg>
  ),
  linkedin_oidc: (
    <svg viewBox="0 0 24 24">
      <path fill="#0A66C2" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  )
};

function porukaGreskePovezivanja(greska, naziv) {
  const tekst = `${greska?.code || ""} ${greska?.message || ""}`;
  if (/manual.?linking/i.test(tekst)) {
    return "Povezivanje naloga nije uključeno u Supabase-u: Authentication -> Sign In / Providers -> Allow manual linking.";
  }
  if (/provider is not enabled|unsupported provider/i.test(tekst)) {
    return `${naziv} još nije podešen u Supabase-u (Authentication -> Sign In / Providers -> ${naziv}).`;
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
  const [identiteti, setIdentiteti] = useState(null);
  const [radi, setRadi] = useState("");
  const [poruka, setPoruka] = useState(null);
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

      const provider = sessionStorage.getItem(KLJUC_POVEZIVANJA);
      sessionStorage.removeItem(KLJUC_POVEZIVANJA);
      const naziv = SPOLJNI_NALOZI.find((n) => n.provider === provider)?.naziv || "Spoljni nalog";
      const greska = window.GRESKA_POVEZIVANJA;
      if (greska) {
        setPoruka({ tekst: porukaGreskePovezivanja({ code: greska.kod, message: greska.opis }, naziv), greska: true });
      } else if (provider && lista.some((i) => i.provider === provider)) {
        setPoruka({ tekst: `${naziv} je povezan sa tvojim nalogom.`, greska: false });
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
      options: { redirectTo: location.origin + location.pathname, ...(n.scopes ? { scopes: n.scopes } : {}) }
    });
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
    setPoruka({ tekst: "Linkovi za pozive su sačuvani. U Inboxu ih šalješ dugmetom za poziv.", greska: false });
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
              <div className="app-logo" aria-hidden="true">{IKONE_NALOGA[n.provider] || n.naziv[0]}</div>
              <div className="app-info">
                <strong>{n.naziv}</strong>
                <span>{identitet ? `Povezano${opis ? ` - ${opis}` : ""}` : n.opis}</span>
              </div>
              {identiteti === null ? (
                <span className="app-status">...</span>
              ) : identitet ? (
                <button type="button" className="remove-item-btn" disabled={!!radi} onClick={() => odvezi(identitet, n)}>
                  {radi === n.provider ? "..." : "Prekini vezu"}
                </button>
              ) : (
                <button type="button" className="btn app-btn" disabled={!!radi} onClick={() => povezi(n)}>
                  {radi === n.provider ? "Otvaram..." : "Poveži"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <h3 className="app-podnaslov">Linkovi za video pozive</h3>
      <p className="subtitle">
        Sačuvaj svoj stalni link za sastanak. U Inboxu ga šalješ u razgovor sa mentorom, studentom ili timom.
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
                Napravi
              </a>
            </div>
          </div>
        ))}
        <button type="submit" className="btn" disabled={cuvaPozive}>
          {cuvaPozive ? "Čuvanje..." : "Sačuvaj linkove"}
        </button>
      </form>
    </section>
  );
}

// ===== ACCOUNT TIMA (Samo za učenike) =====
function AccountTima({
  user,
  skolaKorisnika,
  statusTima,
  mojTim,
  setMojTim,
  timParagrafi,
  setTimParagrafi,
  timSlike,
  setTimSlike,
  clanoviTima,
  cuvanjeUToku,
  onNazadNaLicni,
  onOsveziTim,
  onSacuvajPostavkeTima,
  onObrisiTim,
  onNapustiTim,
  onUpravljajClanom
}) {
  const [prikaziKreiranjeTima, setPrikaziKreiranjeTima] = useState(false);
  const [kodTima, setKodTima] = useState("");
  const [kopiranKod, setKopiranKod] = useState(false);
  const [noviTimAvatar, setNoviTimAvatar] = useState("");
  const [noviTimForm, setNoviTimForm] = useState({
    naziv: "",
    predmet: SVI_PREDMETI[0] || "Programiranje 1",
    skola: skolaKorisnika || "",
    vidljivost: "Public",
    opis: ""
  });
  const [kreiraSe, setKreiraSe] = useState(false);

  const primljeniClanovi = clanoviTima.filter((c) => c.status === "clan");
  const zahteviZaUlazak = clanoviTima.filter((c) => c.status === "ceka");
  const jeDeoTima = (statusTima === "admin" || statusTima === "clan") && Boolean(mojTim);

  function kopirajKod(kod) {
    if (!kod) return;
    navigator.clipboard?.writeText(kod);
    setKopiranKod(true);
    setTimeout(() => setKopiranKod(false), 1800);
  }

  async function promeniTimAvatar(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file || !mojTim) return;
    try {
      const url = await uploadSliku(file, user.id, "tim_avatar");
      setMojTim({ ...mojTim, avatar_url: url });
    } catch (err) {
      alert("Greška pri slanju profilne slike tima: " + err.message);
    }
  }

  async function promeniNoviTimAvatar(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const url = await uploadSliku(file, user.id, "tim_avatar");
      setNoviTimAvatar(url);
    } catch (err) {
      alert("Greška pri slanju profilne slike tima: " + err.message);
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

  async function kreirajNoviTim(e) {
    e.preventDefault();
    if (!noviTimForm.naziv.trim()) return alert("Unesi naziv tima.");
    if (!noviTimForm.predmet.trim()) return alert("Izaberi jedan privremeni predmet za tim.");

    setKreiraSe(true);
    const pocetniParagrafi = noviTimForm.opis.trim() ? [noviTimForm.opis.trim()] : [];
    const kod6 = generisi6DigitKod();
    const izabraniPredmet = noviTimForm.predmet.trim();

    const { error } = await db.rpc("napravi_tim", {
      p_naziv: noviTimForm.naziv.trim(),
      p_predmet: izabraniPredmet,
      p_opis: JSON.stringify(pocetniParagrafi),
      p_privatan: noviTimForm.vidljivost === "Private",
      p_skola: noviTimForm.skola.trim() || skolaKorisnika || null
    });

    if (error) {
      setKreiraSe(false);
      alert("Greška pri kreiranju tima: " + error.message);
      return;
    }

    const { data: kreirani } = await db
      .from("tim")
      .select("tim_id")
      .eq("admin_id", user.id)
      .order("tim_id", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (kreirani?.tim_id) {
      const dodatno = { kod_tima: kod6, predmet: izabraniPredmet };
      if (noviTimAvatar) dodatno.avatar_url = noviTimAvatar;
      await db.from("tim").update(dodatno).eq("tim_id", kreirani.tim_id);
    }

    // Sinhronizujemo privremeni predmet tima na profil člana radi search filtera
    await db.from("profil").update({ predmeti: [izabraniPredmet] }).eq("id", user.id);

    setKreiraSe(false);
    setPrikaziKreiranjeTima(false);
    setNoviTimAvatar("");
    setNoviTimForm({
      naziv: "",
      predmet: SVI_PREDMETI[0] || "Programiranje 1",
      skola: skolaKorisnika || "",
      vidljivost: "Public",
      opis: ""
    });
    await onOsveziTim();
  }

  async function udjiKodom(e) {
    e.preventDefault();
    const kod = kodTima.trim().toUpperCase();
    if (kod.length < 5) return alert("Unesi validan kod tima.");
    setKreiraSe(true);
    const { error } = await db.rpc("zatrazi_ulazak_u_tim", { p_kod: kod });
    setKreiraSe(false);
    if (error) return alert(error.message);
    setKodTima("");
    await onOsveziTim();
  }

  return (
    <div>
      <div className="home-header">
        <div>
          <h1>Account tima</h1>
          <p className="subtitle" style={{ margin: "4px 0 0" }}>
            {statusTima === "admin"
              ? "Upravljaš podešavanjima, privremenim predmetom, kodom i članovima svog tima."
              : statusTima === "clan"
              ? "Pregled informacija i članova tima."
              : "Pridruži se postojećem timu ili napravi svoj."}
          </p>
        </div>
        <button type="button" className="btn btn-bubble-soft" onClick={onNazadNaLicni}>
          Nazad na moj nalog
        </button>
      </div>

      <div className="account-scroll-stack">
        {/* SLUCAJ 1: ADMIN TIMA */}
        {statusTima === "admin" && mojTim && (
          <>
            <section className="bubble-card team-hero-card">
              <div className="account-hero-top">
                <div className="account-avatar-wrap">
                  {mojTim.avatar_url ? (
                    <img className="acc-avatar-img" src={mojTim.avatar_url} alt={mojTim.naziv} />
                  ) : (
                    <div className="avatar-circle large">
                      <span className="team-avatar-initials">{inicijali(mojTim.naziv)}</span>
                    </div>
                  )}
                  <label className="avatar-upload-badge">
                    <input type="file" accept="image/*" hidden onChange={promeniTimAvatar} />
                    <span>+ Slika</span>
                  </label>
                </div>

                <div className="account-identity">
                  <div className="identity-badges">
                    <span className="greeting-pill">Admin tima</span>
                    <span className="status-pill">
                      <span className="status-dot"></span>
                      {mojTim.vidljivost === "Private" ? "Private tim" : "Public tim"}
                    </span>
                    {mojTim.predmet && (
                      <span className="featured-subject-pill">Privremeni predmet: {mojTim.predmet}</span>
                    )}
                  </div>
                  <h2>{mojTim.naziv}</h2>
                  <p className="last-seen-text">
                    {primljeniClanovi.length} {primljeniClanovi.length === 1 ? "član" : "članova"}
                    {mojTim.skola ? ` - ${mojTim.skola}` : ""}
                  </p>
                </div>
              </div>

              <div className="team-code-banner">
                <div>
                  <span className="info-label" style={{ display: "block", marginBottom: "2px" }}>
                    Specifičan 6-cifreni kod tima
                  </span>
                  <span className="team-code-digits">{mojTim.kod_tima || "------"}</span>
                </div>
                <button
                  type="button"
                  className="tag-pill"
                  onClick={() => kopirajKod(mojTim.kod_tima)}
                >
                  {kopiranKod ? "Kod kopiran" : "Kopiraj kod"}
                </button>
              </div>

              <label className="field-label">Ime tima</label>
              <input
                type="text"
                className="bubble-input"
                value={mojTim.naziv || ""}
                onChange={(e) => setMojTim({ ...mojTim, naziv: e.target.value })}
              />

              <label className="field-label">Privremeni predmet tima (samo 1 predmet - povezan sa Search filterom)</label>
              <div className="subject-single-picker">
                {[...new Set([...(mojTim.predmet ? [mojTim.predmet] : []), ...SVI_PREDMETI])].map((p) => {
                  const aktivan = mojTim.predmet === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      className={`subject-chip-btn ${aktivan ? "selected" : ""}`}
                      onClick={() => setMojTim({ ...mojTim, predmet: p })}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>

              <label className="field-label">Škola / Fakultet tima</label>
              <input
                type="text"
                className="bubble-input"
                placeholder="npr. FON Beograd"
                value={mojTim.skola || ""}
                onChange={(e) => setMojTim({ ...mojTim, skola: e.target.value })}
              />

              <label className="field-label">Vidljivost tima</label>
              <div className="team-visibility-grid">
                <button
                  type="button"
                  className={`visibility-option-card ${(mojTim.vidljivost || "Public") === "Public" ? "active" : ""}`}
                  onClick={() => setMojTim({ ...mojTim, vidljivost: "Public" })}
                >
                  <strong>Public</strong>
                  <span>Vidljiv svima na pretrazi, studenti mogu poslati zahtev ili ući kodom.</span>
                </button>
                <button
                  type="button"
                  className={`visibility-option-card ${mojTim.vidljivost === "Private" ? "active" : ""}`}
                  onClick={() => setMojTim({ ...mojTim, vidljivost: "Private" })}
                >
                  <strong>Private</strong>
                  <span>Skriven od slobodnog ulaza, ulazi se isključivo sa 6-cifrenim kodom.</span>
                </button>
              </div>
            </section>

            <section className="bubble-card">
              <div className="bubble-card-header">
                <h2>Opis i ciljevi tima</h2>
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
                <h3>Slike i materijali tima</h3>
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
            </section>

            {jeDeoTima && (
              <section className="bubble-card">
                <div className="bubble-card-header">
                  <h2>Članovi tima ({primljeniClanovi.length})</h2>
                  <span className="mini-hint">Klikni na člana da otvoriš njegov profil</span>
                </div>

                <div className="team-members-grid">
                  {primljeniClanovi.map((c) => (
                    <div key={c.korisnik_id} className="team-member-card">
                      <a href={`profile.html?id=${encodeURIComponent(c.korisnik_id)}`} className="team-member-link">
                        <div className="team-member-avatar">
                          {c.avatar_url ? <img src={c.avatar_url} alt="" /> : inicijali(c.ime)}
                        </div>
                        <div className="team-member-meta">
                          <strong>{c.ime}</strong>
                          <span>{c.korisnik_id === mojTim.admin_id ? "Admin tima" : "Član tima"}</span>
                        </div>
                      </a>
                      {c.korisnik_id !== user.id && (
                        <button
                          type="button"
                          className="remove-item-btn"
                          onClick={() => onUpravljajClanom("ukloni_clana", c.korisnik_id)}
                        >
                          Izbaci
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {zahteviZaUlazak.length > 0 && (
                  <div style={{ marginTop: "20px" }}>
                    <h3>Zahtevi za ulazak ({zahteviZaUlazak.length})</h3>
                    <div className="team-members-grid">
                      {zahteviZaUlazak.map((c) => (
                        <div key={c.korisnik_id} className="team-member-card">
                          <a href={`profile.html?id=${encodeURIComponent(c.korisnik_id)}`} className="team-member-link">
                            <div className="team-member-avatar">
                              {c.avatar_url ? <img src={c.avatar_url} alt="" /> : inicijali(c.ime)}
                            </div>
                            <div className="team-member-meta">
                              <strong>{c.ime}</strong>
                              <span>Čeka odobrenje</span>
                            </div>
                          </a>
                          <div style={{ display: "flex", gap: "6px" }}>
                            <button
                              type="button"
                              className="tag-pill"
                              onClick={() => onUpravljajClanom("odobri_clana", c.korisnik_id)}
                            >
                              Odobri
                            </button>
                            <button
                              type="button"
                              className="remove-item-btn"
                              onClick={() => onUpravljajClanom("ukloni_clana", c.korisnik_id)}
                            >
                              Odbij
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            <section className="bubble-card">
              <div className="account-actions-row">
                <button type="button" className="remove-item-btn" onClick={onObrisiTim}>
                  Obriši tim
                </button>
                <button type="button" className="btn" onClick={onSacuvajPostavkeTima} disabled={cuvanjeUToku}>
                  {cuvanjeUToku ? "Čuvanje..." : "Sačuvaj postavke tima"}
                </button>
              </div>
            </section>
          </>
        )}

        {/* SLUCAJ 2: NORMALAN ČLAN TIMA */}
        {statusTima === "clan" && mojTim && (
          <>
            <section className="bubble-card team-hero-card">
              <div className="account-hero-top">
                <div className="account-avatar-wrap">
                  {mojTim.avatar_url ? (
                    <img className="acc-avatar-img" src={mojTim.avatar_url} alt={mojTim.naziv} />
                  ) : (
                    <div className="avatar-circle large">
                      <span className="team-avatar-initials">{inicijali(mojTim.naziv)}</span>
                    </div>
                  )}
                </div>

                <div className="account-identity">
                  <div className="identity-badges">
                    <span className="greeting-pill">Član tima (Samo pregled)</span>
                    <span className="status-pill">
                      <span className="status-dot"></span>
                      {mojTim.vidljivost === "Private" ? "Private tim" : "Public tim"}
                    </span>
                    {mojTim.predmet && (
                      <span className="featured-subject-pill">Privremeni predmet: {mojTim.predmet}</span>
                    )}
                  </div>
                  <h2>{mojTim.naziv}</h2>
                  <p className="last-seen-text">
                    {primljeniClanovi.length} {primljeniClanovi.length === 1 ? "član" : "članova"}
                    {mojTim.skola ? ` - ${mojTim.skola}` : ""}
                  </p>
                </div>
              </div>

              <div className="team-code-banner">
                <div>
                  <span className="info-label" style={{ display: "block", marginBottom: "2px" }}>
                    Kod tima
                  </span>
                  <span className="team-code-digits">{mojTim.kod_tima || "------"}</span>
                </div>
                <button
                  type="button"
                  className="tag-pill"
                  onClick={() => kopirajKod(mojTim.kod_tima)}
                >
                  {kopiranKod ? "Kod kopiran" : "Kopiraj kod"}
                </button>
              </div>

              <div className="info-row">
                <span className="info-label">Privremeni predmet</span>
                <span className="info-value">{mojTim.predmet || "Nije izabran"}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Škola / Fakultet</span>
                <span className="info-value">{mojTim.skola || "Nije uneto"}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Vidljivost</span>
                <span className="info-value">{mojTim.vidljivost || "Public"}</span>
              </div>
            </section>

            <section className="bubble-card">
              <div className="bubble-card-header">
                <h2>Opis i projekti tima</h2>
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
            </section>

            {jeDeoTima && (
              <section className="bubble-card">
                <div className="bubble-card-header">
                  <h2>Članovi tima ({primljeniClanovi.length})</h2>
                  <span className="mini-hint">Klikni na člana da pogledaš njegov nalog</span>
                </div>

                <div className="team-members-grid">
                  {primljeniClanovi.map((c) => (
                    <div key={c.korisnik_id} className="team-member-card">
                      <a href={`profile.html?id=${encodeURIComponent(c.korisnik_id)}`} className="team-member-link">
                        <div className="team-member-avatar">
                          {c.avatar_url ? <img src={c.avatar_url} alt="" /> : inicijali(c.ime)}
                        </div>
                        <div className="team-member-meta">
                          <strong>{c.ime}</strong>
                          <span>{c.korisnik_id === mojTim.admin_id ? "Admin tima" : "Član tima"}</span>
                        </div>
                      </a>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="bubble-card">
              <div className="account-actions-row">
                <button type="button" className="remove-item-btn" onClick={onNapustiTim}>
                  Napusti tim
                </button>
              </div>
            </section>
          </>
        )}

        {/* SLUCAJ 3: ČEKA ODOBRENJE ZA ULAZAK */}
        {statusTima === "ceka" && mojTim && (
          <section className="bubble-card team-hero-card">
            <div className="bubble-card-header">
              <h2>Tim: {mojTim.naziv}</h2>
              <span className="status-pill">Čeka odobrenje admina</span>
            </div>
            <p className="subtitle" style={{ marginBottom: "16px" }}>
              Poslao si zahtev za ulazak u tim. Čim te admin prihvati, otključaće ti se sve informacije i lista članova tima.
            </p>
            <button type="button" className="remove-item-btn" onClick={onNapustiTim}>
              Povuci zahtev
            </button>
          </section>
        )}

        {/* SLUCAJ 4: NIJE U TIMU */}
        {statusTima === "nema" && (
          <>
            {!prikaziKreiranjeTima ? (
              <section className="bubble-card team-hero-card">
                <div className="bubble-card-header">
                  <h2>Trenutno nisi u timu</h2>
                  <span className="mini-hint">Izaberi kako želiš da se povežeš</span>
                </div>

                <form onSubmit={udjiKodom} style={{ marginTop: "8px" }}>
                  <label className="field-label">Imaš 6-cifreni kod privatnog ili javnog tima?</label>
                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    <input
                      type="text"
                      className="bubble-input code-input-6digit"
                      style={{ flex: 1, minWidth: "180px" }}
                      placeholder="XXXXXX"
                      maxLength={6}
                      value={kodTima}
                      onChange={(e) => setKodTima(e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase())}
                    />
                    <button type="submit" className="btn" style={{ marginBottom: 0 }} disabled={kreiraSe || kodTima.trim().length < 5}>
                      {kreiraSe ? "Slanje..." : "Uđi sa kodom"}
                    </button>
                  </div>
                </form>

                <div className="team-empty-choice-grid">
                  <div className="team-choice-card">
                    <div>
                      <h3>Pronađi tim u pretrazi</h3>
                      <p>Pregledaj javne timove po predmetu i školi i pošalji zahtev za pridruživanje.</p>
                    </div>
                    <a href="search.html" className="btn btn-bubble-soft" style={{ marginBottom: 0, textAlign: "center" }}>
                      Otvori Search
                    </a>
                  </div>

                  <div className="team-choice-card">
                    <div>
                      <h3>Napravi svoj tim</h3>
                      <p>Postani admin, izaberi 1 privremeni predmet, postavi profilnu sliku i podeli 6-cifreni kod sa ekipom.</p>
                    </div>
                    <button
                      type="button"
                      className="btn"
                      style={{ marginBottom: 0 }}
                      onClick={() => setPrikaziKreiranjeTima(true)}
                    >
                      Napravi svoj tim
                    </button>
                  </div>
                </div>
              </section>
            ) : (
              <section className="bubble-card team-hero-card">
                <div className="bubble-card-header">
                  <h2>Kreiranje novog tima</h2>
                  <button
                    type="button"
                    className="tag-pill"
                    onClick={() => setPrikaziKreiranjeTima(false)}
                  >
                    Otkaži
                  </button>
                </div>

                <form onSubmit={kreirajNoviTim}>
                  <div className="account-hero-top">
                    <div className="account-avatar-wrap">
                      {noviTimAvatar ? (
                        <img className="acc-avatar-img" src={noviTimAvatar} alt="Profilna tima" />
                      ) : (
                        <div className="avatar-circle large">
                          <span className="team-avatar-initials">
                            {noviTimForm.naziv.trim() ? inicijali(noviTimForm.naziv) : "TIM"}
                          </span>
                        </div>
                      )}
                      <label className="avatar-upload-badge">
                        <input type="file" accept="image/*" hidden onChange={promeniNoviTimAvatar} />
                        <span>+ Profilna</span>
                      </label>
                    </div>

                    <div className="account-identity">
                      <span className="greeting-pill">Novi tim</span>
                      <p className="subtitle" style={{ margin: "8px 0 0" }}>
                        Tim dobija jedinstveni 6-cifreni kod odmah po kreiranju i vezuje se za jedan privremeni predmet.
                      </p>
                    </div>
                  </div>

                  <label className="field-label">Ime tima *</label>
                  <input
                    type="text"
                    className="bubble-input"
                    required
                    placeholder="npr. Algos Ekipa"
                    value={noviTimForm.naziv}
                    onChange={(e) => setNoviTimForm({ ...noviTimForm, naziv: e.target.value })}
                  />

                  <label className="field-label">Privremeni predmet (izaberi 1 predmet - povezan sa Search filterom) *</label>
                  <div className="subject-single-picker">
                    {SVI_PREDMETI.map((p) => {
                      const aktivan = noviTimForm.predmet === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          className={`subject-chip-btn ${aktivan ? "selected" : ""}`}
                          onClick={() => setNoviTimForm({ ...noviTimForm, predmet: p })}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>

                  <label className="field-label">Škola / Fakultet tima</label>
                  <input
                    type="text"
                    className="bubble-input"
                    placeholder="npr. FON Beograd"
                    value={noviTimForm.skola}
                    onChange={(e) => setNoviTimForm({ ...noviTimForm, skola: e.target.value })}
                  />

                  <label className="field-label">Privatnost tima</label>
                  <div className="team-visibility-grid">
                    <button
                      type="button"
                      className={`visibility-option-card ${noviTimForm.vidljivost === "Public" ? "active" : ""}`}
                      onClick={() => setNoviTimForm({ ...noviTimForm, vidljivost: "Public" })}
                    >
                      <strong>Public</strong>
                      <span>Vidljiv u pretrazi, svako može odmah da se pridruži.</span>
                    </button>
                    <button
                      type="button"
                      className={`visibility-option-card ${noviTimForm.vidljivost === "Private" ? "active" : ""}`}
                      onClick={() => setNoviTimForm({ ...noviTimForm, vidljivost: "Private" })}
                    >
                      <strong>Private</strong>
                      <span>Ulazak samo pomoću koda tima, uz tvoje odobrenje.</span>
                    </button>
                  </div>

                  <label className="field-label">Opis tima</label>
                  <textarea
                    className="bubble-input bubble-textarea"
                    placeholder="Napiši ukratko šta tim uči ili sprema..."
                    value={noviTimForm.opis}
                    onChange={(e) => setNoviTimForm({ ...noviTimForm, opis: e.target.value })}
                  />

                  <div className="account-actions-row" style={{ marginTop: "12px" }}>
                    <button type="button" className="btn btn-bubble-soft" onClick={() => setPrikaziKreiranjeTima(false)}>
                      Otkaži
                    </button>
                    <button type="submit" className="btn" disabled={kreiraSe}>
                      {kreiraSe ? "Kreiranje..." : "Kreiraj tim"}
                    </button>
                  </div>
                </form>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function AccountApp() {
  const [user, setUser] = useState(undefined);
  const [aktivniPrikaz, setAktivniPrikaz] = useState(() =>
    location.hash === "#tim" ? "tim" : "licni"
  );
  const [editMode, setEditMode] = useState(false);
  const [cuvanjeUToku, setCuvanjeUToku] = useState(false);

  // Podaci ličnog profila
  const [ime, setIme] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [skola, setSkola] = useState("");
  // Stalni predmeti (koriste se isključivo za mentore)
  const [predmeti, setPredmeti] = useState([]);
  const [cenaPoSatu, setCenaPoSatu] = useState("");
  const [slobodanOdmah, setSlobodanOdmah] = useState(true);
  const [paragrafi, setParagrafi] = useState([
    "Zdravo! Ovde možeš da napišeš ukratko čime se baviš, koje projekte voliš i kakvu saradnju tražiš."
  ]);
  const [slike, setSlike] = useState([]);

  // Stanja za tim (koriste se isključivo za učenike): "nema" | "admin" | "clan" | "ceka"
  const [statusTima, setStatusTima] = useState("nema");
  const [mojTim, setMojTim] = useState(null);
  const [timParagrafi, setTimParagrafi] = useState([]);
  const [timSlike, setTimSlike] = useState([]);
  const [clanoviTima, setClanoviTima] = useState([]);

  const jeMentor = Boolean(user && (user.user_metadata?.uloga || "").toLowerCase() === "mentor");

  useEffect(() => {
    function naHashPromenu() {
      if (location.hash === "#tim" && !jeMentor) {
        setAktivniPrikaz("tim");
      } else {
        setAktivniPrikaz("licni");
      }
    }
    window.addEventListener("hashchange", naHashPromenu);
    return () => window.removeEventListener("hashchange", naHashPromenu);
  }, [jeMentor]);

  function otvoriAccountTima() {
    if (jeMentor) return;
    setEditMode(false);
    setAktivniPrikaz("tim");
    history.replaceState(null, "", "#tim");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function otvoriLicniAccount() {
    setAktivniPrikaz("licni");
    history.replaceState(null, "", location.pathname);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function postaviPodatkeTima(timObj) {
    setMojTim(timObj);
    setTimParagrafi(parsirajParagrafe(timObj.opis, []));
    setTimSlike(Array.isArray(timObj.slike) ? timObj.slike : []);
  }

  async function ucitajClanove(timId) {
    const { data } = await db.from("tim_clan").select("korisnik_id, status").eq("tim_id", timId);
    const clanovi = data || [];
    const ids = clanovi.map((c) => c.korisnik_id).filter(Boolean);
    const { data: profili } = ids.length
      ? await db.from("profil").select("id, ime, avatar_url").in("id", ids)
      : { data: [] };
    const mapaProfila = new Map((profili || []).map((p) => [p.id, p]));
    setClanoviTima(
      clanovi.map((c) => ({
        ...c,
        ime: mapaProfila.get(c.korisnik_id)?.ime || "Bez imena",
        avatar_url: mapaProfila.get(c.korisnik_id)?.avatar_url || ""
      }))
    );
  }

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

    // Ako je učenik prihvaćeni član tima, održavamo sinhronizovan privremeni predmet tima u njegovom profilu radi pretrage
    if (clanstvo.status === "clan" && timPodaci.predmet) {
      await db.from("profil").update({ predmeti: [timPodaci.predmet] }).eq("id", userId);
    }

    if (clanstvo.status === "clan") {
      await ucitajClanove(timPodaci.tim_id);
    } else {
      setClanoviTima([]);
    }
  }

  useEffect(() => {
    (async () => {
      const { data: { user: u } } = await db.auth.getUser();
      setUser(u || null);
      if (!u) return;

      const korisnikJeMentor = (u.user_metadata?.uloga || "").toLowerCase() === "mentor";
      if (korisnikJeMentor && location.hash === "#tim") {
        setAktivniPrikaz("licni");
        history.replaceState(null, "", location.pathname);
      }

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
        setPredmeti(korisnikJeMentor && Array.isArray(profilPodaci.predmeti) ? profilPodaci.predmeti : []);
        setCenaPoSatu(
          profilPodaci.cena_po_satu !== null && profilPodaci.cena_po_satu !== undefined
            ? String(profilPodaci.cena_po_satu)
            : ""
        );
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

      // Timovi se učitavaju isključivo za učenike
      if (!korisnikJeMentor) {
        await ucitajStatusTima(u.id);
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

  function togglePredmet(predmet) {
    if (!jeMentor) return;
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

    const azuriranjeProfila = {
      ime: cistoIme,
      opis: JSON.stringify(cistiParagrafi),
      avatar_url: avatarUrl || null,
      slike: slike,
      skola: skola.trim(),
      cena_po_satu: jeMentor ? parsedCena : null,
      slobodan_odmah: slobodanOdmah
    };

    // Stalni predmeti se čuvaju isključivo mentoru (za search filter)
    if (jeMentor) {
      azuriranjeProfila.predmeti = predmeti;
    }

    const { error } = await db
      .from("profil")
      .update(azuriranjeProfila)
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

  async function sacuvajPostavkeTima() {
    if (!mojTim || jeMentor) return;
    setCuvanjeUToku(true);
    const cistiTimParagrafi = timParagrafi.map((p) => p.trim()).filter(Boolean);
    const privremeniPredmet = (mojTim.predmet || "").trim() || null;

    const { error } = await db.rpc("sacuvaj_tim", {
      p_tim: mojTim.tim_id,
      p_naziv: mojTim.naziv || "",
      p_predmet: privremeniPredmet,
      p_vidljivost: mojTim.vidljivost || "Public",
      p_opis: JSON.stringify(cistiTimParagrafi),
      p_slike: timSlike,
      p_skola: mojTim.skola || null
    });

    if (!error) {
      await db
        .from("tim")
        .update({
          avatar_url: mojTim.avatar_url || null,
          predmet: privremeniPredmet
        })
        .eq("tim_id", mojTim.tim_id);

      // Sinhronizujemo privremeni predmet na sve prihvaćene članove tima radi filtera u pretrazi
      const aktivniClanoviIds = clanoviTima
        .filter((c) => c.status === "clan")
        .map((c) => c.korisnik_id);
      if (aktivniClanoviIds.length > 0) {
        await db
          .from("profil")
          .update({ predmeti: privremeniPredmet ? [privremeniPredmet] : [] })
          .in("id", aktivniClanoviIds);
      }
    }

    setCuvanjeUToku(false);
    if (error) {
      alert("Greška pri čuvanju postavki tima: " + error.message);
    } else {
      setTimParagrafi(cistiTimParagrafi);
      alert("Postavke tima su sačuvane.");
    }
  }

  async function obrisiTim() {
    if (!mojTim || jeMentor || !confirm("Da li sigurno želiš da obrišeš ovaj tim?")) return;
    const clanoviIds = clanoviTima.map((c) => c.korisnik_id);
    const { error } = await db.rpc("obrisi_tim", { p_tim: mojTim.tim_id });
    if (error) return alert(error.message);

    // Brišemo privremeni predmet tima sa profila bivših članova
    if (clanoviIds.length > 0) {
      await db.from("profil").update({ predmeti: [] }).in("id", clanoviIds);
    }
    await ucitajStatusTima(user.id);
  }

  async function napustiTim() {
    if (!mojTim || jeMentor) return;
    const pitanje =
      statusTima === "ceka"
        ? "Da li želiš da povučeš zahtev za ulazak?"
        : "Da li želiš da napustiš tim?";
    if (!confirm(pitanje)) return;
    const { error } = await db.rpc("napusti_tim", { p_tim: mojTim.tim_id });
    if (error) return alert(error.message);

    await db.from("profil").update({ predmeti: [] }).eq("id", user.id);
    await ucitajStatusTima(user.id);
  }

  async function upravljajClanom(fn, studentId) {
    if (jeMentor) return;
    if (fn === "ukloni_clana" && !confirm("Da li sigurno želiš da ukloniš ovog člana?")) return;
    const { error } = await db.rpc(fn, { p_tim: mojTim.tim_id, p_student: studentId });
    if (error) return alert(error.message);

    if (fn === "odobri_clana" && mojTim?.predmet) {
      await db.from("profil").update({ predmeti: [mojTim.predmet] }).eq("id", studentId);
    } else if (fn === "ukloni_clana") {
      await db.from("profil").update({ predmeti: [] }).eq("id", studentId);
    }

    await ucitajClanove(mojTim.tim_id);
  }

  // PRIKAZ 2: ACCOUNT TIMA (Samo za učenike)
  if (aktivniPrikaz === "tim" && !jeMentor) {
    return (
      <AccountTima
        user={user}
        skolaKorisnika={skola}
        statusTima={statusTima}
        mojTim={mojTim}
        setMojTim={setMojTim}
        timParagrafi={timParagrafi}
        setTimParagrafi={setTimParagrafi}
        timSlike={timSlike}
        setTimSlike={setTimSlike}
        clanoviTima={clanoviTima}
        cuvanjeUToku={cuvanjeUToku}
        onNazadNaLicni={otvoriLicniAccount}
        onOsveziTim={() => ucitajStatusTima(user.id)}
        onSacuvajPostavkeTima={sacuvajPostavkeTima}
        onObrisiTim={obrisiTim}
        onNapustiTim={napustiTim}
        onUpravljajClanom={upravljajClanom}
      />
    );
  }

  // PRIKAZ 1: MOJ LIČNI NALOG
  return (
    <div>
      <div className="home-header">
        <h1>Moj nalog</h1>
        <div className="header-switch-actions">
          {/* Timovi su vidljivi isključivo učenicima, mentor ih uopšte ne vidi */}
          {!jeMentor && (
            <button type="button" className="team-switch-btn" onClick={otvoriAccountTima}>
              {mojTim ? `Account tima: ${mojTim.naziv}` : "Tim / Napravi tim"}
            </button>
          )}
          <button type="button" className="btn btn-bubble-soft" onClick={() => setEditMode(!editMode)}>
            {editMode ? "Otkaži" : "Uredi profil"}
          </button>
        </div>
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
              <div className="identity-badges">
                <span className="greeting-pill">{jeMentor ? "Mentor" : "Student"}</span>
                <span className="status-pill">
                  <span className="status-dot" style={{ background: slobodanOdmah ? "#10b981" : "#f59e0b" }}></span>
                  {slobodanOdmah ? "Slobodan odmah" : "Trenutno zauzet"}
                </span>

                {/* Timski bedževi postoje isključivo za učenike */}
                {!jeMentor && statusTima === "admin" && mojTim && (
                  <button
                    type="button"
                    className="tag-pill"
                    onClick={otvoriAccountTima}
                    style={{ cursor: "pointer", background: "rgba(99, 102, 241, 0.25)", border: "1px solid #818cf8" }}
                  >
                    Admin tima: {mojTim.naziv}
                  </button>
                )}

                {!jeMentor && statusTima === "clan" && mojTim && (
                  <button
                    type="button"
                    className="tag-pill"
                    onClick={otvoriAccountTima}
                    style={{ cursor: "pointer", background: "rgba(16, 185, 129, 0.2)", border: "1px solid #34d399" }}
                  >
                    U timu: {mojTim.naziv}
                  </button>
                )}

                {!jeMentor && statusTima === "ceka" && mojTim && (
                  <button type="button" className="tag-pill" onClick={otvoriAccountTima} style={{ cursor: "pointer" }}>
                    Čeka odobrenje: {mojTim.naziv}
                  </button>
                )}

                {!jeMentor && statusTima === "nema" && (
                  <button
                    type="button"
                    className="tag-pill"
                    onClick={otvoriAccountTima}
                    style={{ cursor: "pointer" }}
                  >
                    + Napravi ili nađi tim
                  </button>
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

              {/* Stalni predmeti se biraju isključivo u nalogu mentora */}
              {jeMentor && (
                <>
                  <label className="field-label">Stalni predmeti / Lekcije (povezano sa Search filterom)</label>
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
                          {aktivan ? `Izabrano: ${p}` : `+ ${p}`}
                        </button>
                      );
                    })}
                  </div>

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

              {/* Na ličnom profilu se prikazuju samo stalni predmeti mentora (učenik ima privremeni predmet u timu) */}
              {jeMentor && (
                <>
                  <div className="info-row">
                    <span className="info-label">Stalni predmeti</span>
                    <span className="info-value">{predmeti.length > 0 ? predmeti.join(", ") : "Nije izabrano"}</span>
                  </div>
                  <div className="info-row">
                    <span className="info-label">Cena po satu</span>
                    <span className="info-value">{cenaPoSatu ? `${cenaPoSatu} RSD / h` : "Po dogovoru"}</span>
                  </div>
                </>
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

        {/* 3. Povezane aplikacije */}
        <PovezaneAplikacije user={user} />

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