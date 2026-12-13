const { useState, useEffect, useMemo, useRef, useCallback } = React;

function inicijali(ime) {
  return (ime || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((d) => d[0].toUpperCase())
    .join("") || "?";
}

const CIRILICA_U_LATINICU = {
  а: "a", б: "b", в: "v", г: "g", д: "d", ђ: "dj", е: "e", ж: "z",
  з: "z", и: "i", ј: "j", к: "k", л: "l", љ: "lj", м: "m", н: "n",
  њ: "nj", о: "o", п: "p", р: "r", с: "s", т: "t", ћ: "c", у: "u",
  ф: "f", х: "h", ц: "c", ч: "c", џ: "dz", ш: "s"
};

function normalizujTekst(str) {
  return (str || "")
    .toLowerCase()
    .split("")
    .map((ch) => CIRILICA_U_LATINICU[ch] || ch)
    .join("")
    .replace(/č|ć/g, "c")
    .replace(/š/g, "s")
    .replace(/ž/g, "z")
    .replace(/đ/g, "dj");
}

function jeMobilniEkran() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches;
}

const DEMO_STAVKE = [
  {
    id: "demo-m1",
    tip: "mentor",
    ime: "Dr Ana Kovačević",
    avatar_url: "",
    predmeti: ["Matematika 1", "Analiza"],
    naplata: 1800,
    skola: "PMF Beograd",
    detalji: "6 god. iskustva, priprema kolokvijuma i ispita",
    slobodan: true
  },
  {
    id: "demo-m2",
    tip: "mentor",
    ime: "Stefan Petrović",
    avatar_url: "",
    predmeti: ["Programiranje 1", "React & Web", "Baze podataka"],
    naplata: 1500,
    skola: "ETF Beograd",
    detalji: "Full-Stack Dev, praktični zadaci i projekti",
    slobodan: true
  },
  {
    id: "demo-s1",
    tip: "student",
    ime: "Milica Jovanović",
    avatar_url: "",
    predmeti: ["Baze podataka"],
    skola: "FON Beograd",
    detalji: "Informacioni sistemi (2. god)",
    slobodan: true
  },
  {
    id: "demo-t1",
    tip: "tim",
    ime: "CodeBubbles",
    predmeti: ["Baze podataka"],
    vidljivost: "Public",
    skola: "FON Beograd",
    detalji: "2 člana",
    slobodan: true
  },
  {
    id: "demo-t2",
    tip: "tim",
    ime: "Algoritmi Ekipa",
    predmeti: ["Algoritmi", "Programiranje 1"],
    vidljivost: "Private",
    kod: "TIM84",
    skola: "RAF Beograd",
    detalji: "3 člana",
    slobodan: true
  }
];

// "1 član", "3 člana", "5 članova" (tim nema ograničenje broja članova)
function brojClanova(n) {
  return `${n} ${n % 10 === 1 && n % 100 !== 11 ? "član" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "člana" : "članova"}`;
}

async function ucitajMatchStanje(ja) {
  const jaSamMentor = (ja.user_metadata?.uloga || "").toLowerCase() === "mentor";
  const [zahtevi, parovi, clanstva, mojiAdminTimovi, mojiMentorTimovi] = await Promise.all([
    db.from("match_zahtev").select("zahtev_id, mentor_id, student_id, tim_id, poslao_id, status"),
    db.from("match_par").select("student_id, mentor_id"),
    db.from("tim_clan").select("tim_id, status").eq("korisnik_id", ja.id),
    jaSamMentor
      ? Promise.resolve({ data: [] })
      : db.from("tim").select("tim_id, naziv, mentor_id").eq("admin_id", ja.id),
    jaSamMentor
      ? db.from("tim").select("tim_id").eq("mentor_id", ja.id)
      : Promise.resolve({ data: [] })
  ]);

  const stanje = {};
  const mojiZahteviLista = [];

  (parovi.data || []).forEach((p) => {
    if ((jaSamMentor ? p.mentor_id : p.student_id) !== ja.id) return;
    const targetId = jaSamMentor ? p.student_id : p.mentor_id;
    const kljuc = jaSamMentor ? String(p.student_id) : `${p.mentor_id}|ja`;
    stanje[kljuc] = { status: "prihvacen", jaPoslao: false };
    mojiZahteviLista.push({
      kljuc: `par_${targetId}`,
      targetId,
      tip: jaSamMentor ? "student" : "mentor",
      status: "prihvacen"
    });
  });

  (mojiMentorTimovi.data || []).forEach((t) => {
    const kljuc = String(t.tim_id);
    stanje[kljuc] = { status: "prihvacen", jaPoslao: false };
    mojiZahteviLista.push({
      kljuc: `tim_par_${t.tim_id}`,
      targetId: t.tim_id,
      tip: "tim",
      status: "prihvacen"
    });
  });

  (zahtevi.data || []).forEach((z) => {
    if (jaSamMentor ? z.mentor_id !== ja.id : !z.tim_id && z.student_id !== ja.id) return;
    const kljuc = jaSamMentor ? String(z.student_id || z.tim_id) : `${z.mentor_id}|${z.tim_id || "ja"}`;
    const targetId = jaSamMentor ? (z.student_id || z.tim_id) : z.mentor_id;
    const targetTip = jaSamMentor ? (z.tim_id ? "tim" : "student") : "mentor";

    if (stanje[kljuc]?.status !== "prihvacen") {
      stanje[kljuc] = { status: z.status, jaPoslao: z.poslao_id === ja.id };
    }

    if (z.poslao_id === ja.id || z.status === "prihvacen" || z.status === "odbijen") {
      const vecPostoji = mojiZahteviLista.some(
        (x) => String(x.targetId) === String(targetId) && x.status === "prihvacen"
      );
      if (!vecPostoji) {
        mojiZahteviLista.push({
          kljuc: `zah_${z.zahtev_id || `${targetId}_${z.status}`}`,
          targetId,
          tip: targetTip,
          status: z.status
        });
      }
    }
  });

  const sviAdminTimovi = mojiAdminTimovi.data || [];
  return {
    stanje,
    mojiZahteviLista,
    clanstva: Object.fromEntries((clanstva.data || []).map((c) => [c.tim_id, c.status])),
    adminTimovi: sviAdminTimovi.filter((t) => !t.mentor_id),
    jeAdminNekiTim: sviAdminTimovi.length > 0
  };
}

const POCETNI_FILTERI = {
  kategorija: "sve",
  predmet: "",
  skola: "",
  ciljanaCena: "",
  samoSlobodni: false
};

function SearchApp() {
  const [user, setUser] = useState(null);
  const [mojiPredmeti, setMojiPredmeti] = useState([]);
  const [viewMode, setViewMode] = useState(() => (jeMobilniEkran() ? "slide" : "list"));
  const korisnikMenjaoViewRef = useRef(false);
  const [pretraga, setPretraga] = useState("");
  const [privatniKod, setPrivatniKod] = useState("");
  const [aktivniKodTimId, setAktivniKodTimId] = useState(null);
  const [karticaKodUnos, setKarticaKodUnos] = useState("");

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    function naPromenuEkrana(e) {
      if (!korisnikMenjaoViewRef.current) {
        setViewMode(e.matches ? "slide" : "list");
      }
    }
    mq.addEventListener?.("change", naPromenuEkrana);
    return () => mq.removeEventListener?.("change", naPromenuEkrana);
  }, []);

  function izaberiViewMode(noviMode) {
    korisnikMenjaoViewRef.current = true;
    setViewMode(noviMode);
  }

  const [draftFilteri, setDraftFilteri] = useState(POCETNI_FILTERI);
  const [aktivniFilteri, setAktivniFilteri] = useState(POCETNI_FILTERI);

  const [predmetDropdownOtvoren, setPredmetDropdownOtvoren] = useState(false);
  const predmetWrapRef = useRef(null);

  const [skolaDropdownOtvoren, setSkolaDropdownOtvoren] = useState(false);
  const [skolaUpit, setSkolaUpit] = useState("");
  const skolaWrapRef = useRef(null);

  const [cenaDropdownOtvoren, setCenaDropdownOtvoren] = useState(false);
  const cenaWrapRef = useRef(null);

  const [sviFilteriModalOtvoren, setSviFilteriModalOtvoren] = useState(false);
  const [odbijeniModalOtvoren, setOdbijeniModalOtvoren] = useState(false);
  const [zahteviModalOtvoren, setZahteviModalOtvoren] = useState(false);

  const [sortPolje, setSortPolje] = useState("ime");
  const [sortSmer, setSortSmer] = useState("asc");

  const [stavke, setStavke] = useState(DEMO_STAVKE);
  const [ucitavaSe, setUcitavaSe] = useState(false);
  const [odbijeniIds, setOdbijeniIds] = useState([]);
  const [prihvaceniIds, setPrihvaceniIds] = useState({});

  const [matchStanje, setMatchStanje] = useState({});
  const [mojiZahtevi, setMojiZahtevi] = useState([]);
  const [vidjeniOdbijeni, setVidjeniOdbijeni] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("sb_seen_rejected_reqs") || "[]");
    } catch {
      return [];
    }
  });

  const [mojaClanstva, setMojaClanstva] = useState({});
  const [adminTimovi, setAdminTimovi] = useState([]);
  const [jeAdminTima, setJeAdminTima] = useState(false);
  const [kaoTim, setKaoTim] = useState("");
  const [radiNa, setRadiNa] = useState(null);

  const [greenFlashId, setGreenFlashId] = useState(null);

  const [swipedIds, setSwipedIds] = useState([]);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [flyDirection, setFlyDirection] = useState(null);
  const dragStartRef = useRef(null);
  const edgeClickStartRef = useRef(null);

  const listaSkola = typeof SVE_SKOLE !== "undefined" ? SVE_SKOLE : [];
  const listaCena = typeof PREDLOZENE_CENE !== "undefined" ? PREDLOZENE_CENE : [1000, 1500, 2000, 2500];

  useEffect(() => {
    function zatvoriNaKlikVan(e) {
      if (predmetWrapRef.current && !predmetWrapRef.current.contains(e.target)) {
        setPredmetDropdownOtvoren(false);
      }
      if (skolaWrapRef.current && !skolaWrapRef.current.contains(e.target)) {
        setSkolaDropdownOtvoren(false);
      }
      if (cenaWrapRef.current && !cenaWrapRef.current.contains(e.target)) {
        setCenaDropdownOtvoren(false);
      }
    }
    document.addEventListener("mousedown", zatvoriNaKlikVan);
    return () => document.removeEventListener("mousedown", zatvoriNaKlikVan);
  }, []);

  function primeniMatchStanje({ stanje, mojiZahteviLista, clanstva, adminTimovi: mojiTimovi, jeAdminNekiTim }) {
    setMatchStanje(stanje);
    setMojiZahtevi(mojiZahteviLista);
    setMojaClanstva(clanstva);
    setAdminTimovi(mojiTimovi);
    setJeAdminTima(jeAdminNekiTim);
    setKaoTim((prev) => (mojiTimovi.some((t) => String(t.tim_id) === String(prev)) ? prev : ""));
  }

  const osveziStanje = useCallback(async () => {
    if (!user) return;
    try {
      primeniMatchStanje(await ucitajMatchStanje(user));
    } catch (err) {
      console.error("Greška pri osvežavanju stanja:", err);
    }
  }, [user]);

  const osveziListu = useCallback(async (tiho = false) => {
    if (!tiho) setUcitavaSe(true);
    try {
      const ja = typeof trenutniKorisnik === "function" ? await trenutniKorisnik() : null;
      setUser(ja);

      if (!ja) {
        setMojiPredmeti([]);
        if (!tiho) setUcitavaSe(false);
        return;
      }

      const jaSamM = (ja.user_metadata?.uloga || "").toLowerCase() === "mentor";

      const [skrivenoOdg, matchPodaci, mojProfilOdg, mojeClanstvoOdg, profiliOdg, timoviOdg] = await Promise.all([
        db.from("skrivena_stavka").select("stavka_id").eq("korisnik_id", ja.id),
        ucitajMatchStanje(ja),
        db.from("profil").select("predmeti").eq("id", ja.id).maybeSingle(),
        jaSamM
          ? Promise.resolve({ data: null })
          : db.from("tim_clan").select("tim_id").eq("korisnik_id", ja.id).eq("status", "clan").limit(1).maybeSingle(),
        db.from("profil")
          .select("id, ime, uloga, opis, avatar_url, predmeti, cena_po_satu, skola, slobodan_odmah")
          .neq("id", ja.id)
          .limit(300),
        db.from("tim")
          .select("tim_id, naziv, predmet, vidljivost, kod_tima, mentor_id, razgovor_id, skola, tim_clan(status)")
          .limit(100)
      ]);

      let ucitaniMojiPredmeti = Array.isArray(mojProfilOdg?.data?.predmeti)
        ? [...mojProfilOdg.data.predmeti]
        : [];

      if (!jaSamM && mojeClanstvoOdg?.data?.tim_id) {
        const mojTimPodaci = (timoviOdg.data || []).find((t) => t.tim_id === mojeClanstvoOdg.data.tim_id);
        if (mojTimPodaci?.predmet && !ucitaniMojiPredmeti.includes(mojTimPodaci.predmet)) {
          ucitaniMojiPredmeti.push(mojTimPodaci.predmet);
        }
      }

      setMojiPredmeti(ucitaniMojiPredmeti.filter(Boolean));

      if (!skrivenoOdg.error) {
        setOdbijeniIds((skrivenoOdg.data || []).map((s) => String(s.stavka_id)));
      }
      primeniMatchStanje(matchPodaci);
      const profiliData = profiliOdg.data;
      const timoviData = timoviOdg.data;

      const praviKorisnici = (profiliData || [])
        .filter((p) => {
          const imaPredmete = Array.isArray(p.predmeti) && p.predmeti.length > 0;
          const imaSkolu = Boolean((p.skola || "").trim()) && (p.skola || "").trim() !== "—";
          return imaPredmete || imaSkolu;
        })
        .map((p) => {
          const jeM = (p.uloga || "").toLowerCase() === "mentor";
          let kratakOpis = jeM ? "Mentor" : "Student";
          if (p.opis) {
            try {
              const arr = JSON.parse(p.opis);
              if (Array.isArray(arr) && arr[0]) {
                kratakOpis = arr[0].slice(0, 80) + (arr[0].length > 80 ? "..." : "");
              }
            } catch {
              kratakOpis = p.opis.slice(0, 80);
            }
          }

          return {
            id: p.id,
            praviKorisnik: true,
            tip: jeM ? "mentor" : "student",
            ime: p.ime || "Korisnik",
            avatar_url: p.avatar_url || "",
            predmeti: Array.isArray(p.predmeti) ? p.predmeti : [],
            naplata: jeM && typeof p.cena_po_satu === "number" ? p.cena_po_satu : null,
            skola: (p.skola || "").trim(),
            detalji: kratakOpis,
            slobodan: p.slobodan_odmah !== false
          };
        });

      const praviTimovi = (timoviData || [])
        .filter((t) => Boolean((t.predmet || "").trim()) || Boolean((t.skola || "").trim()))
        .map((t) => ({
          id: t.tim_id,
          praviTim: true,
          tip: "tim",
          ime: t.naziv,
          avatar_url: "",
          predmeti: t.predmet ? [t.predmet] : [],
          vidljivost: t.vidljivost || "Public",
          kod: t.kod_tima || "",
          mentorId: t.mentor_id || null,
          imaMentora: !!t.mentor_id,
          razgovorId: t.razgovor_id || null,
          skola: (t.skola || "").trim(),
          detalji: brojClanova((t.tim_clan || []).filter((c) => c.status === "clan").length),
          slobodan: true
        }));

      setStavke([...praviKorisnici, ...praviTimovi, ...DEMO_STAVKE]);
    } catch (err) {
      console.error("Greška pri osvežavanju pretrage:", err);
      setStavke(DEMO_STAVKE);
    } finally {
      if (!tiho) setTimeout(() => setUcitavaSe(false), 200);
    }
  }, []);

  useEffect(() => {
    osveziListu();
  }, [osveziListu]);

  const jaSamMentor = (user?.user_metadata?.uloga || "").toLowerCase() === "mentor";
  const smeDaVidiStudente = jaSamMentor || jeAdminTima;
  const imaSvojePredmete = mojiPredmeti.length > 0;
  const putanjaZaPredmete = jaSamMentor ? "account.html" : "index.html";

  function promeniSort(polje) {
    if (sortPolje === polje) {
      setSortSmer(sortSmer === "asc" ? "desc" : "asc");
    } else {
      setSortPolje(polje);
      setSortSmer("asc");
    }
  }

  function primeniFiltere() {
    const ociscenDraft = {
      ...draftFilteri,
      predmet: imaSvojePredmete ? draftFilteri.predmet : ""
    };
    setAktivniFilteri(ociscenDraft);
    if (ociscenDraft.ciljanaCena !== "" && !isNaN(Number(ociscenDraft.ciljanaCena))) {
      setSortPolje("najbliza_cena");
      setSortSmer("asc");
    } else if (sortPolje === "najbliza_cena") {
      setSortPolje("ime");
      setSortSmer("asc");
    }
    setSviFilteriModalOtvoren(false);
    setPredmetDropdownOtvoren(false);
    setSkolaDropdownOtvoren(false);
    setCenaDropdownOtvoren(false);
  }

  function resetujFiltere() {
    setDraftFilteri(POCETNI_FILTERI);
    setAktivniFilteri(POCETNI_FILTERI);
    setSkolaUpit("");
    setPretraga("");
    setPrivatniKod("");
    setAktivniKodTimId(null);
    setKarticaKodUnos("");
    if (sortPolje === "najbliza_cena") {
      setSortPolje("ime");
      setSortSmer("asc");
    }
    setSviFilteriModalOtvoren(false);
    setPredmetDropdownOtvoren(false);
    setSkolaDropdownOtvoren(false);
    setCenaDropdownOtvoren(false);
  }

  const predlozeneSkole = useMemo(() => {
    const q = normalizujTekst(skolaUpit.trim());
    if (!q) return listaSkola;
    return listaSkola.filter((s) => normalizujTekst(s).includes(q));
  }, [skolaUpit, listaSkola]);

  const odbijeneStavke = useMemo(() => {
    return stavke.filter((s) => odbijeniIds.includes(String(s.id)));
  }, [stavke, odbijeniIds]);

  const filtrirano = useMemo(() => {
    const q = normalizujTekst(pretraga.trim());
    const fSkola = normalizujTekst(aktivniFilteri.skola.trim());
    const imaCiljanuCenu =
      aktivniFilteri.ciljanaCena !== "" && !isNaN(Number(aktivniFilteri.ciljanaCena));
    const targetCena = imaCiljanuCenu ? Number(aktivniFilteri.ciljanaCena) : null;

    return stavke
      .filter((item) => {
        if (jaSamMentor && item.tip === "mentor") return false;
        if (!smeDaVidiStudente && item.tip === "student") return false;
        if (odbijeniIds.includes(String(item.id))) return false;

        if (aktivniFilteri.kategorija !== "sve" && item.tip !== aktivniFilteri.kategorija) {
          return false;
        }

        if (imaSvojePredmete && aktivniFilteri.predmet) {
          const imaPredmet = (item.predmeti || []).some(
            (p) => normalizujTekst(p) === normalizujTekst(aktivniFilteri.predmet)
          );
          if (!imaPredmet) return false;
        }

        if (fSkola && !normalizujTekst(item.skola).includes(fSkola)) {
          return false;
        }

        if (aktivniFilteri.samoSlobodni && !item.slobodan) {
          return false;
        }

        if (!q) return true;
        const uImenu = normalizujTekst(item.ime).includes(q);
        const uPredmetima = (item.predmeti || []).some((p) => normalizujTekst(p).includes(q));
        const uSkoli = normalizujTekst(item.skola).includes(q);
        const uDetaljima = normalizujTekst(item.detalji).includes(q);
        return uImenu || uPredmetima || uSkoli || uDetaljima;
      })
      .sort((a, b) => {
        if (sortPolje === "najbliza_cena" && targetCena !== null) {
          const aJeMentor = a.tip === "mentor" && typeof a.naplata === "number";
          const bJeMentor = b.tip === "mentor" && typeof b.naplata === "number";
          if (aJeMentor && !bJeMentor) return -1;
          if (!aJeMentor && bJeMentor) return 1;
          if (aJeMentor && bJeMentor) {
            const diffA = Math.abs(a.naplata - targetCena);
            const diffB = Math.abs(b.naplata - targetCena);
            if (diffA !== diffB) return diffA - diffB;
          }
          return a.ime.localeCompare(b.ime, "sr");
        }

        let rez = 0;
        if (sortPolje === "naplata") {
          rez = (a.naplata || 0) - (b.naplata || 0);
        } else if (sortPolje === "predmet") {
          rez = (a.predmeti[0] || "").localeCompare(b.predmeti[0] || "", "sr");
        } else if (sortPolje === "skola") {
          rez = (a.skola || "").localeCompare(b.skola || "", "sr");
        } else {
          rez = a.ime.localeCompare(b.ime, "sr");
        }
        return sortSmer === "asc" ? rez : -rez;
      });
  }, [
    stavke,
    odbijeniIds,
    aktivniFilteri,
    pretraga,
    sortPolje,
    sortSmer,
    jaSamMentor,
    smeDaVidiStudente,
    imaSvojePredmete
  ]);

  function profilUrl(item) {
    if (item.tip === "tim") {
      return `profile.html?tim=${encodeURIComponent(item.id)}`;
    }
    return `profile.html?id=${encodeURIComponent(item.id)}`;
  }

  const razgovorLink = useCallback(
    (item, razgovorId) => {
      if (razgovorId) return `inbox.html?razgovor=${encodeURIComponent(razgovorId)}`;
      if (item.praviTim || (!jaSamMentor && kaoTim)) return "inbox.html";
      return `inbox.html?sa=${encodeURIComponent(item.id)}`;
    },
    [jaSamMentor, kaoTim]
  );

  const stanjeZa = useCallback(
    (item) => {
      // 1. Demo stavke
      if (!item.praviKorisnik && !item.praviTim) {
        if (item.tip === "tim" && !jaSamMentor && item.vidljivost === "Private") {
          return prihvaceniIds[item.id]
            ? { vrsta: "oznaka", tekst: "Član tima" }
            : { vrsta: "kod_tim", tekst: "Unesi 5-cifreni kod" };
        }
        return prihvaceniIds[item.id]
          ? { vrsta: "oznaka", tekst: "Zahtev poslat" }
          : {
              vrsta: "dugme",
              tekst: item.tip === "tim" && !jaSamMentor ? "Zatraži ulaz" : "Poveži se",
              naslov: "Pošalji zahtev"
            };
      }

      // 2. STUDENT gleda TIM:
      // - Public: šalje zahtev adminu tima ("Zatraži ulaz")
      // - Private: ulazi isključivo putem 5-cifrenog koda
      if (item.praviTim && !jaSamMentor) {
        const clanstvo = mojaClanstva[item.id];
        if (clanstvo === "clan") {
          return item.razgovorId
            ? { vrsta: "link", tekst: "Otvori razgovor", href: razgovorLink(item, item.razgovorId) }
            : { vrsta: "oznaka", tekst: "Član tima" };
        }
        if (clanstvo === "ceka") {
          return { vrsta: "oznaka", tekst: "Zahtev poslat" };
        }
        if (clanstvo === "odbijen") {
          return { vrsta: "oznaka", tekst: "Zahtev odbijen", klasa: "muted" };
        }
        if (item.vidljivost === "Private") {
          return {
            vrsta: "kod_tim",
            tekst: "Unesi 5-cifreni kod",
            naslov: "Privatni tim: potreban je 5-cifreni kod"
          };
        }
        return {
          vrsta: "dugme",
          tekst: "Zatraži ulaz",
          naslov: "Javni tim: pošalji zahtev adminu tima"
        };
      }

      // Isti tip uloge (mentor-mentor ili student-student)
      if ((item.tip === "mentor") === jaSamMentor) return null;

      // 3. MENTOR je već prihvaćen od strane ovog TIMA
      if (jaSamMentor && item.praviTim && item.mentorId === user?.id) {
        return { vrsta: "link", tekst: "Otvori razgovor", href: razgovorLink(item, item.razgovorId) };
      }

      // 4. MENTOR <-> STUDENT ili MENTOR <-> TIM
      const kljuc = jaSamMentor ? String(item.id) : `${item.id}|${kaoTim || "ja"}`;
      const s = matchStanje[kljuc];

      if (s?.status === "prihvacen") {
        return { vrsta: "link", tekst: "Otvori razgovor", href: razgovorLink(item, item.razgovorId) };
      }
      if (s?.status === "odbijen") return { vrsta: "oznaka", tekst: "Zahtev odbijen", klasa: "muted" };
      if (s?.status === "ceka" && s.jaPoslao) return { vrsta: "oznaka", tekst: "Zahtev poslat" };
      if (s?.status === "ceka") {
        return { vrsta: "dugme", tekst: "Prihvati zahtev", naslov: "Prihvati zahtev i otvori razgovor" };
      }
      if (item.praviTim && item.imaMentora) {
        return { vrsta: "oznaka", tekst: "Tim već ima mentora", klasa: "muted" };
      }

      return {
        vrsta: "dugme",
        tekst: "Poveži se",
        naslov: "Pošalji zahtev za saradnju"
      };
    },
    [jaSamMentor, prihvaceniIds, mojaClanstva, razgovorLink, user, kaoTim, matchStanje]
  );

  const prihvatiOsobu = useCallback(
    async (item, izSwipa = false) => {
      setGreenFlashId(item.id);
      setTimeout(() => setGreenFlashId((prev) => (prev === item.id ? null : prev)), 500);

      if (!item.praviKorisnik && !item.praviTim) {
        setPrihvaceniIds((prev) => ({ ...prev, [item.id]: true }));
        return;
      }
      if (!user || radiNa) return;

      setRadiNa(item.id);
      try {
        // Student šalje zahtev adminu za javni tim
        if (item.praviTim && !jaSamMentor) {
          if (item.vidljivost === "Private") {
            setAktivniKodTimId(item.id);
            return;
          }
          const { error } = await db.rpc("zatrazi_ulazak_u_tim", { p_tim: String(item.id) });
          if (error) {
            alert(error.message);
            return;
          }
          return;
        }

        // Mentor šalje zahtev timu ili studentu / Student šalje zahtev mentoru
        const parametri = item.praviTim
          ? { p_tim: String(item.id) }
          : jaSamMentor
          ? { p_osoba: item.id }
          : { p_osoba: item.id, p_tim: kaoTim ? String(kaoTim) : null };

        const { data, error } = await db.rpc("posalji_match", parametri);
        if (error) {
          alert(error.message);
          return;
        }

        if (data?.status === "prihvacen" && !izSwipa) {
          location.href = razgovorLink(item, data.razgovor_id);
          return;
        }
      } finally {
        setRadiNa(null);
        osveziStanje();
      }
    },
    [user, radiNa, jaSamMentor, kaoTim, razgovorLink, osveziStanje]
  );

  const odbijOsobu = useCallback(
    (id) => {
      const strId = String(id);
      setOdbijeniIds((prev) => (prev.includes(strId) ? prev : [...prev, strId]));
      if (!user) return;
      db.from("skrivena_stavka")
        .upsert({ korisnik_id: user.id, stavka_id: strId }, { onConflict: "korisnik_id,stavka_id", ignoreDuplicates: true })
        .then(({ error }) => error && console.error("Uklonjeni nisu sačuvani:", error.message));
    },
    [user]
  );

  function vratiPojedinacnog(id) {
    const strId = String(id);
    setOdbijeniIds((prev) => {
      const sledeci = prev.filter((x) => x !== strId);
      if (sledeci.length === 0) setOdbijeniModalOtvoren(false);
      return sledeci;
    });
    if (user) db.from("skrivena_stavka").delete().eq("korisnik_id", user.id).eq("stavka_id", strId).then(() => {});
  }

  function vratiSveOdbijene() {
    setOdbijeniIds([]);
    setOdbijeniModalOtvoren(false);
    if (user) db.from("skrivena_stavka").delete().eq("korisnik_id", user.id).then(() => {});
  }

  async function pridruziSeKodom(e, ciljniTim = null, rucniKod = null) {
    if (e) e.preventDefault();
    if (jaSamMentor) return;

    const siroviKod = (rucniKod !== null ? rucniKod : privatniKod).trim().toUpperCase().replace(/^#/, "");
    if (siroviKod.length !== 5) {
      alert("Kod privatnog tima mora imati tačno 5 znakova.");
      return;
    }

    if (ciljniTim && !ciljniTim.praviTim) {
      if ((ciljniTim.kod || "").toUpperCase() === siroviKod) {
        setPrihvaceniIds((prev) => ({ ...prev, [ciljniTim.id]: true }));
        setAktivniKodTimId(null);
        setKarticaKodUnos("");
      } else {
        alert("Pogrešan 5-cifreni kod za ovaj tim.");
      }
      return;
    }

    const parametri = ciljniTim?.praviTim
      ? { p_tim: String(ciljniTim.id), p_kod: siroviKod }
      : { p_kod: siroviKod };

    const { error } = await db.rpc("zatrazi_ulazak_u_tim", parametri);
    if (error) {
      alert(error.message);
      return;
    }
    setPrivatniKod("");
    setKarticaKodUnos("");
    setAktivniKodTimId(null);
    osveziStanje();
  }

  // ===== SWIPE KARTICE LOGIKA =====
  const nasumicniRedosled = useRef(new Map());
  const swipeDeck = useMemo(() => {
    const red = nasumicniRedosled.current;
    return filtrirano
      .filter((item) => !swipedIds.includes(item.id))
      .map((item) => {
        if (!red.has(item.id)) red.set(item.id, Math.random());
        return item;
      })
      .sort((a, b) => red.get(a.id) - red.get(b.id));
  }, [filtrirano, swipedIds]);

  const trenutnaKartica = swipeDeck[0] || null;
  const sledecaKartica = swipeDeck[1] || null;

  const pokreniSwipe = useCallback(
    async (smer) => {
      if (!trenutnaKartica || flyDirection) return;
      const item = trenutnaKartica;
      const st = stanjeZa(item);

      if (smer === "right") {
        if (st?.vrsta === "kod_tim") {
          setAktivniKodTimId(item.id);
          setDragOffset({ x: 0, y: 0 });
          return;
        }
        setGreenFlashId(item.id);
        if (st?.vrsta === "dugme") {
          prihvatiOsobu(item, true);
        }
        setTimeout(() => {
          setFlyDirection("right");
          setTimeout(() => {
            setFlyDirection(null);
            setGreenFlashId(null);
            setDragOffset({ x: 0, y: 0 });
            setAktivniKodTimId(null);
            setKarticaKodUnos("");
            setSwipedIds((prev) => [...prev, item.id]);
          }, 210);
        }, 240);
      } else {
        setFlyDirection("left");
        setTimeout(() => {
          setFlyDirection(null);
          setDragOffset({ x: 0, y: 0 });
          setAktivniKodTimId(null);
          setKarticaKodUnos("");
          setSwipedIds((prev) => [...prev, item.id]);
          odbijOsobu(item.id);
        }, 210);
      }
    },
    [trenutnaKartica, flyDirection, stanjeZa, prihvatiOsobu, odbijOsobu]
  );

  useEffect(() => {
    if (viewMode !== "slide" || !user) return;
    function naTaster(e) {
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        pokreniSwipe("left");
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        pokreniSwipe("right");
      }
    }
    window.addEventListener("keydown", naTaster);
    return () => window.removeEventListener("keydown", naTaster);
  }, [viewMode, user, pokreniSwipe]);

  function onEdgePointerDown(e, smer) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    edgeClickStartRef.current = { x: e.clientX, y: e.clientY, smer };
  }

  function onEdgePointerUp(e, smer, dozvoljeno) {
    const start = edgeClickStartRef.current;
    edgeClickStartRef.current = null;
    if (!start || start.smer !== smer || !dozvoljeno) return;

    const pomeraj = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (pomeraj < 10) {
      e.stopPropagation();
      pokreniSwipe(smer);
    }
  }

  function onPointerDownCard(e) {
    if (e.target.closest("button, a, input, form, .card-edge-zone")) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function onPointerMoveCard(e) {
    if (!isDragging || !dragStartRef.current) return;
    setDragOffset({
      x: e.clientX - dragStartRef.current.x,
      y: (e.clientY - dragStartRef.current.y) * 0.25
    });
  }

  function onPointerUpCard() {
    if (!isDragging) return;
    setIsDragging(false);
    dragStartRef.current = null;

    const prag = jeMobilniEkran() ? 75 : 110;
    if (dragOffset.x > prag) {
      pokreniSwipe("right");
    } else if (dragOffset.x < -prag) {
      pokreniSwipe("left");
    } else {
      setDragOffset({ x: 0, y: 0 });
    }
  }

  const obogaceniZahtevi = useMemo(() => {
    const izBaze = mojiZahtevi
      .filter((z) => !(z.status === "odbijen" && vidjeniOdbijeni.includes(z.kljuc)))
      .map((z) => {
        const found = stavke.find((s) => String(s.id) === String(z.targetId));
        return {
          ...z,
          ime: found?.ime || "Korisnik",
          avatar_url: found?.avatar_url || "",
          skola: found?.skola || "",
          razgovorId: found?.razgovorId || null
        };
      });

    const demoPoslati = Object.keys(prihvaceniIds)
      .filter((id) => prihvaceniIds[id])
      .map((id) => {
        const found = stavke.find((s) => String(s.id) === String(id));
        return {
          kljuc: `demo_${id}`,
          targetId: id,
          tip: found?.tip || "mentor",
          status: "ceka",
          ime: found?.ime || "Korisnik",
          avatar_url: found?.avatar_url || "",
          skola: found?.skola || ""
        };
      });

    return [...izBaze, ...demoPoslati];
  }, [mojiZahtevi, vidjeniOdbijeni, stavke, prihvaceniIds]);

  const nevidjeniOdbijeni = useMemo(() => {
    return obogaceniZahtevi.filter((z) => z.status === "odbijen");
  }, [obogaceniZahtevi]);

  function zatvoriZahteveModal() {
    if (nevidjeniOdbijeni.length > 0) {
      const noviVidjeni = Array.from(
        new Set([...vidjeniOdbijeni, ...nevidjeniOdbijeni.map((z) => z.kljuc)])
      );
      setVidjeniOdbijeni(noviVidjeni);
      try {
        localStorage.setItem("sb_seen_rejected_reqs", JSON.stringify(noviVidjeni));
      } catch {}
    }
    setZahteviModalOtvoren(false);
  }

  const brojAktivnihFiltera = [
    aktivniFilteri.kategorija !== "sve",
    imaSvojePredmete && Boolean(aktivniFilteri.predmet),
    Boolean(aktivniFilteri.skola),
    aktivniFilteri.ciljanaCena !== "",
    aktivniFilteri.samoSlobodni
  ].filter(Boolean).length;

  const aktivnaCiljanaCena =
    aktivniFilteri.ciljanaCena !== "" && !isNaN(Number(aktivniFilteri.ciljanaCena))
      ? Number(aktivniFilteri.ciljanaCena)
      : null;

  const activeSwipeStyle = useMemo(() => {
    if (flyDirection === "right") {
      return {
        transform: "translateX(130%) rotate(15deg)",
        opacity: 0,
        transition: "transform 0.22s ease-out, opacity 0.22s ease-out"
      };
    }
    if (flyDirection === "left") {
      return {
        transform: "translateX(-130%) rotate(-15deg)",
        opacity: 0,
        transition: "transform 0.22s ease-out, opacity 0.22s ease-out"
      };
    }
    const rot = dragOffset.x * 0.035;
    return {
      transform: `translate(${dragOffset.x}px, ${dragOffset.y}px) rotate(${rot}deg)`,
      transition: isDragging ? "none" : "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)"
    };
  }, [flyDirection, dragOffset, isDragging]);

  const connectStampOpacity =
    flyDirection === "right" ? 1 : Math.min(1, Math.max(0, (dragOffset.x - 25) / 70));
  const skipStampOpacity =
    flyDirection === "left" ? 1 : Math.min(1, Math.max(0, (-dragOffset.x - 25) / 70));

  const trenutnaStanje = trenutnaKartica ? stanjeZa(trenutnaKartica) : null;
  const dozvoljenDesniSwipe =
    !trenutnaStanje || trenutnaStanje.vrsta === "dugme" || trenutnaStanje.vrsta === "kod_tim";

  return (
    <div>
      {/* HEADER */}
      <div className="search-header-row">
        <h1>Pretraga</h1>

        {user && (
          <div className="view-mode-switch" role="group" aria-label="Način prikaza pretrage">
            <div className={`view-switch-glider ${viewMode}`} />

            <button
              type="button"
              className={`view-switch-btn ${viewMode === "list" ? "active" : ""}`}
              onClick={() => izaberiViewMode("list")}
              title="Lista prikaz"
              aria-label="Lista prikaz"
            >
              <svg viewBox="0 0 24 24" fill="none">
                <circle cx="5" cy="7" r="1.6" fill="currentColor" />
                <line x1="9.5" y1="7" x2="19.5" y2="7" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
                <circle cx="5" cy="12" r="1.6" fill="currentColor" />
                <line x1="9.5" y1="12" x2="19.5" y2="12" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
                <circle cx="5" cy="17" r="1.6" fill="currentColor" />
                <line x1="9.5" y1="17" x2="19.5" y2="17" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
              </svg>
            </button>

            <button
              type="button"
              className={`view-switch-btn ${viewMode === "slide" ? "active" : ""}`}
              onClick={() => izaberiViewMode("slide")}
              title="Kartice prikaz"
              aria-label="Kartice prikaz"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9.5 3.5L12 6l2.5-2.5" />
                <rect x="4.5" y="9" width="6" height="11" rx="2" />
                <rect x="13.5" y="9" width="6" height="11" rx="2" />
              </svg>
            </button>
          </div>
        )}
      </div>

      {!user && (
        <div className="bubble-card" style={{ textAlign: "center", padding: "36px 20px" }}>
          <p className="subtitle">Prijavi se da bi pretraživao mentore, studente i timove.</p>
          <a className="btn" href="login.html">Prijava</a>
        </div>
      )}

      {user && (
        <>
          <div className={`bubble-card search-controls-card ${viewMode === "slide" ? "swipe-adapted" : ""}`}>
            <div className="search-bar-row">
              <input
                type="search"
                className="search-input"
                value={pretraga}
                onChange={(e) => setPretraga(e.target.value)}
                placeholder="Pretraži po imenu, predmetu ili školi"
                autoComplete="off"
              />

              {!jaSamMentor && draftFilteri.kategorija === "tim" && (
                <form onSubmit={(e) => pridruziSeKodom(e)} className="code-join-form">
                  <input
                    type="text"
                    className="search-input code-join-input"
                    value={privatniKod}
                    onChange={(e) => setPrivatniKod(e.target.value.toUpperCase())}
                    placeholder="Kod tima (5 znakova)"
                    maxLength={5}
                  />
                  <button type="submit" className="btn-filter-apply">
                    Uđi kodom
                  </button>
                </form>
              )}
            </div>

            <div className="filter-toolbar">
              <div className="filter-dropdowns-group">
                <select
                  className={`filter-select ${draftFilteri.kategorija !== "sve" ? "has-value" : ""}`}
                  value={draftFilteri.kategorija}
                  onChange={(e) => setDraftFilteri({ ...draftFilteri, kategorija: e.target.value })}
                  aria-label="Kategorija"
                >
                  <option value="sve">Kategorija: Svi</option>
                  {!jaSamMentor && <option value="mentor">Mentori</option>}
                  {smeDaVidiStudente && <option value="student">Studenti</option>}
                  <option value="tim">Timovi</option>
                </select>

                {/* Predmeti */}
                <div className="school-dropdown-wrap" ref={predmetWrapRef}>
                  <button
                    type="button"
                    className={`school-trigger-btn ${draftFilteri.predmet ? "has-value" : ""}`}
                    onClick={() => {
                      setPredmetDropdownOtvoren((prev) => !prev);
                      setSkolaDropdownOtvoren(false);
                      setCenaDropdownOtvoren(false);
                    }}
                  >
                    <span>
                      {draftFilteri.predmet
                        ? `Predmet: ${draftFilteri.predmet}`
                        : "Predmeti"}
                    </span>
                  </button>

                  {predmetDropdownOtvoren && (
                    <div className="school-popover">
                      {!imaSvojePredmete ? (
                        <div style={{ padding: "4px 2px" }}>
                          <p className="popover-helper-note" style={{ marginBottom: "10px" }}>
                            {jaSamMentor
                              ? "Dodaj predmete na svom nalogu da bi mogao filtrirati"
                              : "Dodaj privremene predmete na početnoj stranici da bi mogao filtrirati"}
                          </p>
                          <a
                            href={putanjaZaPredmete}
                            className="btn-filter-apply"
                            style={{
                              display: "block",
                              textAlign: "center",
                              textDecoration: "none",
                              width: "100%"
                            }}
                          >
                            Dodaj predmete
                          </a>
                        </div>
                      ) : (
                        <div className="school-options-list">
                          <button
                            type="button"
                            className={`school-option-item ${!draftFilteri.predmet ? "selected" : ""}`}
                            onClick={() => {
                              setDraftFilteri({ ...draftFilteri, predmet: "" });
                              setPredmetDropdownOtvoren(false);
                            }}
                          >
                            Svi moji predmeti
                          </button>
                          {mojiPredmeti.map((p) => (
                            <button
                              key={p}
                              type="button"
                              className={`school-option-item ${draftFilteri.predmet === p ? "selected" : ""}`}
                              onClick={() => {
                                setDraftFilteri({ ...draftFilteri, predmet: p });
                                setPredmetDropdownOtvoren(false);
                              }}
                            >
                              {p}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Škola / Fakultet */}
                <div className="school-dropdown-wrap" ref={skolaWrapRef}>
                  <button
                    type="button"
                    className={`school-trigger-btn ${draftFilteri.skola ? "has-value" : ""}`}
                    onClick={() => {
                      setSkolaDropdownOtvoren((prev) => !prev);
                      setPredmetDropdownOtvoren(false);
                      setCenaDropdownOtvoren(false);
                    }}
                  >
                    <span>{draftFilteri.skola ? `Škola: ${draftFilteri.skola}` : "Škola: Sve"}</span>
                  </button>

                  {skolaDropdownOtvoren && (
                    <div className="school-popover">
                      <input
                        type="text"
                        className="school-mini-search"
                        value={skolaUpit}
                        onChange={(e) => {
                          setSkolaUpit(e.target.value);
                          setDraftFilteri({ ...draftFilteri, skola: e.target.value });
                        }}
                        placeholder="Upiši školu"
                        autoFocus
                      />
                      <div className="school-options-list">
                        <button
                          type="button"
                          className={`school-option-item ${!draftFilteri.skola ? "selected" : ""}`}
                          onClick={() => {
                            setDraftFilteri({ ...draftFilteri, skola: "" });
                            setSkolaUpit("");
                            setSkolaDropdownOtvoren(false);
                          }}
                        >
                          Sve škole i fakulteti
                        </button>
                        {predlozeneSkole.map((s) => (
                          <button
                            key={s}
                            type="button"
                            className={`school-option-item ${draftFilteri.skola === s ? "selected" : ""}`}
                            onClick={() => {
                              setDraftFilteri({ ...draftFilteri, skola: s });
                              setSkolaUpit(s);
                              setSkolaDropdownOtvoren(false);
                            }}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Ciljana cena */}
                {!jaSamMentor && (
                  <div className="school-dropdown-wrap" ref={cenaWrapRef}>
                    <button
                      type="button"
                      className={`school-trigger-btn ${draftFilteri.ciljanaCena !== "" ? "has-value" : ""}`}
                      onClick={() => {
                        setCenaDropdownOtvoren((prev) => !prev);
                        setPredmetDropdownOtvoren(false);
                        setSkolaDropdownOtvoren(false);
                      }}
                    >
                      <span>
                        {draftFilteri.ciljanaCena !== ""
                          ? `Cena: ~${draftFilteri.ciljanaCena}`
                          : "Cena: Sve"}
                      </span>
                    </button>

                    {cenaDropdownOtvoren && (
                      <div className="school-popover">
                        <input
                          type="number"
                          min="0"
                          step="50"
                          className="school-mini-search"
                          value={draftFilteri.ciljanaCena}
                          onChange={(e) =>
                            setDraftFilteri({ ...draftFilteri, ciljanaCena: e.target.value })
                          }
                          placeholder="Ukucaj cenu (npr. 1450)"
                          autoFocus
                        />
                        <p className="popover-helper-note">
                          Sortira prvo mentore čija je cena najbliža ukucanoj.
                        </p>
                        <div className="school-options-list">
                          <button
                            type="button"
                            className={`school-option-item ${draftFilteri.ciljanaCena === "" ? "selected" : ""}`}
                            onClick={() => {
                              setDraftFilteri({ ...draftFilteri, ciljanaCena: "" });
                              setCenaDropdownOtvoren(false);
                            }}
                          >
                            Bez ciljane cene (Sve)
                          </button>
                          {listaCena.map((c) => (
                            <button
                              key={c}
                              type="button"
                              className={`school-option-item ${
                                String(draftFilteri.ciljanaCena) === String(c) ? "selected" : ""
                              }`}
                              onClick={() => {
                                setDraftFilteri({ ...draftFilteri, ciljanaCena: String(c) });
                                setCenaDropdownOtvoren(false);
                              }}
                            >
                              Oko {c.toLocaleString("sr-RS")} RSD / h
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Tri tačke (•••) za sve filtere */}
                <button
                  type="button"
                  className={`more-dots-btn ${sviFilteriModalOtvoren || brojAktivnihFiltera > 0 ? "active" : ""}`}
                  onClick={() => setSviFilteriModalOtvoren(true)}
                  title="Svi filteri na jednom mestu"
                  aria-label="Svi filteri"
                >
                  •••
                </button>
              </div>

              <div className="filter-actions-group">
                <button type="button" className="btn-filter-apply" onClick={primeniFiltere}>
                  Primeni
                </button>
                <button type="button" className="btn-filter-reset" onClick={resetujFiltere}>
                  Resetuj
                </button>
              </div>
            </div>
          </div>

          {/* Status traka */}
          <div className={`explorer-meta-bar ${viewMode === "slide" ? "swipe-adapted" : ""}`}>
            <div className="meta-bar-left">
              <button
                type="button"
                className={`refresh-list-btn ${ucitavaSe ? "spinning" : ""}`}
                onClick={() => osveziListu(false)}
                disabled={ucitavaSe}
              >
                <svg viewBox="0 0 24 24">
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <polyline points="21 3 21 9 15 9" />
                </svg>
                <span>{ucitavaSe ? "Osvežavanje" : "Osveži"}</span>
              </button>

              <button
                type="button"
                className="requests-mini-btn"
                onClick={() => setZahteviModalOtvoren(true)}
              >
                <span>Zahtevi</span>
                {obogaceniZahtevi.length > 0 && (
                  <span className={`req-count-pill ${nevidjeniOdbijeni.length > 0 ? "alert" : ""}`}>
                    {obogaceniZahtevi.length}
                  </span>
                )}
              </button>

              <span className="results-count-label">
                {viewMode === "list"
                  ? `Prikazano: ${filtrirano.length} rezultata`
                  : `Preostalo: ${swipeDeck.length} kartica`}
                {brojAktivnihFiltera > 0 ? ` (${brojAktivnihFiltera} filtera)` : ""}
              </span>

              {odbijeniIds.length > 0 && (
                <button
                  type="button"
                  className="undo-dismiss-btn"
                  onClick={() => setOdbijeniModalOtvoren(true)}
                >
                  Uklonjeni ({odbijeniIds.length})
                </button>
              )}

              {!jaSamMentor && adminTimovi.length > 0 && (
                <label className="match-kao-wrap">
                  <span>Šaljem kao:</span>
                  <select
                    className={`filter-select ${kaoTim ? "has-value" : ""}`}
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
            </div>

            {viewMode === "list" && (
              <div className="sort-inline-wrap">
                <span>Sortiraj:</span>
                <select
                  className="filter-select"
                  value={`${sortPolje}-${sortSmer}`}
                  onChange={(e) => {
                    const [p, s] = e.target.value.split("-");
                    setSortPolje(p);
                    setSortSmer(s);
                  }}
                >
                  {aktivnaCiljanaCena !== null && (
                    <option value="najbliza_cena-asc">
                      Najbliže ceni ({aktivnaCiljanaCena} RSD/h)
                    </option>
                  )}
                  <option value="ime-asc">Ime (A - Š)</option>
                  <option value="ime-desc">Ime (Š - A)</option>
                  {!jaSamMentor && <option value="naplata-asc">Cena (Najniža prvo)</option>}
                  {!jaSamMentor && <option value="naplata-desc">Cena (Najviša prvo)</option>}
                  <option value="skola-asc">Škola / Fakultet (A - Š)</option>
                  <option value="predmet-asc">Predmet (A - Š)</option>
                </select>
              </div>
            )}
          </div>
        </>
      )}

      {/* REŽIM 1: LIST */}
      {user && viewMode === "list" && (
        <div className="explorer-wrapper">
          <table className="explorer-table">
            <thead>
              <tr>
                <th className={sortPolje === "ime" ? "sorted-col" : ""} onClick={() => promeniSort("ime")}>
                  Ime / Naziv {sortPolje === "ime" ? (sortSmer === "asc" ? "(A-Š)" : "(Š-A)") : ""}
                </th>
                <th className={sortPolje === "predmet" ? "sorted-col" : ""} onClick={() => promeniSort("predmet")}>
                  Predmeti / Lekcije
                </th>
                <th
                  className={sortPolje === "naplata" || sortPolje === "najbliza_cena" ? "sorted-col" : ""}
                  onClick={() => promeniSort("naplata")}
                >
                  Prosečna naplata / Status
                </th>
                <th className={sortPolje === "skola" ? "sorted-col" : ""} onClick={() => promeniSort("skola")}>
                  Škola / Fakultet
                </th>
                <th>Povezivanje</th>
              </tr>
            </thead>
            <tbody>
              {!ucitavaSe && filtrirano.length === 0 && (
                <tr>
                  <td colSpan="5" className="empty-explorer-msg">
                    Nema rezultata za izabrane filtere. Klikni Resetuj da prikažeš sve.
                  </td>
                </tr>
              )}

              {filtrirano.map((item) => {
                const st = stanjeZa(item);
                const mozeDaSkloni =
                  !st || st.vrsta === "dugme" || st.vrsta === "kod_tim" || st.klasa === "muted";
                const razlikaCene =
                  item.tip === "mentor" && aktivnaCiljanaCena !== null && typeof item.naplata === "number"
                    ? Math.abs(item.naplata - aktivnaCiljanaCena)
                    : null;

                return (
                  <tr key={item.id} className={greenFlashId === item.id ? "row-green-flash" : ""}>
                    <td className="col-person">
                      <div className="explorer-person-cell">
                        <a href={profilUrl(item)} className="profile-link-inline">
                          <div className={`explorer-avatar ${item.tip === "tim" ? "team-icon" : ""}`}>
                            {item.avatar_url ? (
                              <img src={item.avatar_url} alt="" />
                            ) : item.tip === "tim" ? (
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <circle cx="12" cy="8.5" r="2.5" />
                                <circle cx="7.5" cy="14" r="2" />
                                <circle cx="16.5" cy="14" r="2" />
                              </svg>
                            ) : (
                              inicijali(item.ime)
                            )}
                          </div>
                          <div className="explorer-name-stack">
                            <strong>{item.ime}</strong>
                            <span className={`explorer-role-sub ${item.tip}`}>
                              {item.tip === "mentor" ? "Mentor" : item.tip === "student" ? "Student" : "Tim"}
                              {!item.slobodan ? " (Zauzet)" : ""}
                            </span>
                          </div>
                        </a>
                      </div>
                    </td>

                    <td className="col-subjects">
                      <div className="subject-tags-wrap">
                        {(item.predmeti || []).map((p, idx) => (
                          <span key={idx} className="subject-mini-tag">
                            {p}
                          </span>
                        ))}
                      </div>
                    </td>

                    <td className="col-price">
                      {item.tip === "mentor" ? (
                        <div>
                          <span className="price-cell">
                            {typeof item.naplata === "number" ? `${item.naplata} RSD / h` : "Po dogovoru"}
                          </span>
                          {razlikaCene !== null && (
                            <span className="price-diff-hint">
                              {razlikaCene === 0
                                ? "Tačno poklapanje"
                                : `±${razlikaCene} RSD od tražene`}
                            </span>
                          )}
                        </div>
                      ) : item.tip === "tim" ? (
                        <span className="subject-mini-tag">{item.vidljivost}</span>
                      ) : (
                        <span className="muted-cell">Traži mentora</span>
                      )}
                    </td>

                    <td className="col-school">
                      <div className="explorer-name-stack">
                        {item.skola && <span>{item.skola}</span>}
                        <span className="muted-cell" style={{ fontSize: "12px" }}>{item.detalji}</span>
                      </div>
                    </td>

                    <td className="col-actions">
                      <div className="decision-actions">
                        {st?.vrsta === "oznaka" && (
                          <span className={`pending-request-badge ${st.klasa === "muted" ? "badge-muted" : ""}`}>
                            {st.tekst}
                          </span>
                        )}

                        {st?.vrsta === "link" && (
                          <a className="pending-request-badge badge-link" href={st.href}>
                            {st.tekst}
                          </a>
                        )}

                        {st?.vrsta === "kod_tim" && (
                          aktivniKodTimId === item.id ? (
                            <form
                              className="inline-team-code-form"
                              onSubmit={(e) => pridruziSeKodom(e, item, karticaKodUnos)}
                            >
                              <input
                                type="text"
                                className="inline-team-code-input"
                                value={karticaKodUnos}
                                onChange={(e) => setKarticaKodUnos(e.target.value.toUpperCase())}
                                placeholder="5-cif. kod"
                                maxLength={5}
                                autoFocus
                              />
                              <button type="submit" className="btn-accept-match">
                                Uđi
                              </button>
                            </form>
                          ) : (
                            <button
                              type="button"
                              className="btn-accept-match"
                              onClick={() => {
                                setAktivniKodTimId(item.id);
                                setKarticaKodUnos("");
                              }}
                            >
                              Unesi 5-cif. kod
                            </button>
                          )
                        )}

                        {st?.vrsta === "dugme" && (
                          <button
                            type="button"
                            className="btn-accept-match"
                            onClick={() => prihvatiOsobu(item, false)}
                            disabled={radiNa === item.id}
                          >
                            {radiNa === item.id ? "Šaljem" : st.tekst}
                          </button>
                        )}

                        {mozeDaSkloni && (
                          <button
                            type="button"
                            className="btn-reject-match"
                            onClick={() => odbijOsobu(item.id)}
                            title="Skloni iz liste"
                            aria-label="Skloni iz liste"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* REŽIM 2: SWIPE KARTICA */}
      {user && viewMode === "slide" && (
        <div className="swipe-arena">
          {!trenutnaKartica ? (
            <div className="bubble-card swipe-empty-card">
              <h2>Pregledao si sve kartice</h2>
              <p className="subtitle" style={{ maxWidth: "380px", margin: "8px auto 18px" }}>
                Nema više profila za izabrane filtere. Resetuj filtere ili osveži listu za novi pregled.
              </p>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "center" }}>
                {swipedIds.length > 0 && (
                  <button
                    type="button"
                    className="btn-filter-apply"
                    onClick={() => setSwipedIds([])}
                  >
                    Prikaži kartice ponovo
                  </button>
                )}
                {brojAktivnihFiltera > 0 && (
                  <button type="button" className="btn-filter-reset" onClick={resetujFiltere}>
                    Resetuj filtere
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="swipe-deck-stage">
                {sledecaKartica && <div className="swipe-card-underlay" aria-hidden="true" />}

                <div
                  className={`swipe-card-active ${
                    greenFlashId === trenutnaKartica.id ? "green-success-glow" : ""
                  }`}
                  style={activeSwipeStyle}
                  onPointerDown={onPointerDownCard}
                  onPointerMove={onPointerMoveCard}
                  onPointerUp={onPointerUpCard}
                  onPointerCancel={onPointerUpCard}
                >
                  <div
                    className="card-edge-zone left"
                    onPointerDown={(e) => onEdgePointerDown(e, "left")}
                    onPointerUp={(e) => onEdgePointerUp(e, "left", true)}
                  >
                    <span className="edge-arrow-indicator">‹</span>
                  </div>
                  <div
                    className={`card-edge-zone right ${!dozvoljenDesniSwipe ? "disabled" : ""}`}
                    onPointerDown={(e) => onEdgePointerDown(e, "right")}
                    onPointerUp={(e) => onEdgePointerUp(e, "right", dozvoljenDesniSwipe)}
                  >
                    <span className="edge-arrow-indicator">›</span>
                  </div>

                  <div className="swipe-stamp connect" style={{ opacity: connectStampOpacity }}>
                    {trenutnaStanje?.tekst || "POVEŽI SE"}
                  </div>
                  <div className="swipe-stamp skip" style={{ opacity: skipStampOpacity }}>
                    PRESKOČI
                  </div>

                  <div className="swipe-card-top">
                    <span className={`swipe-role-badge ${trenutnaKartica.tip}`}>
                      {trenutnaKartica.tip === "mentor"
                        ? "Mentor"
                        : trenutnaKartica.tip === "student"
                        ? "Student"
                        : `Tim (${trenutnaKartica.vidljivost})`}
                      {!trenutnaKartica.slobodan ? " · Zauzet" : ""}
                    </span>

                    {trenutnaKartica.tip === "mentor" && (
                      <span className="swipe-price-pill">
                        {typeof trenutnaKartica.naplata === "number"
                          ? `${trenutnaKartica.naplata} RSD / h`
                          : "Po dogovoru"}
                      </span>
                    )}
                  </div>

                  <div className="swipe-hero-center">
                    <a href={profilUrl(trenutnaKartica)} className="swipe-profile-link">
                      <div className={`swipe-big-avatar ${trenutnaKartica.tip}`}>
                        {trenutnaKartica.avatar_url ? (
                          <img src={trenutnaKartica.avatar_url} alt="" />
                        ) : (
                          inicijali(trenutnaKartica.ime)
                        )}
                      </div>
                      <h2>{trenutnaKartica.ime}</h2>
                      <span className="swipe-open-profile-hint">Otvori pun profil →</span>
                    </a>
                    {trenutnaKartica.skola && (
                      <div className="swipe-school-line">{trenutnaKartica.skola}</div>
                    )}
                  </div>

                  <div className="swipe-bio-box">{trenutnaKartica.detalji}</div>

                  <div className="swipe-subjects-center">
                    {(trenutnaKartica.predmeti || []).map((p, idx) => (
                      <span key={idx} className="subject-mini-tag">
                        {p}
                      </span>
                    ))}
                  </div>

                  {trenutnaStanje?.vrsta === "kod_tim" && (
                    <div className="swipe-status-footer">
                      <form
                        className="swipe-code-form"
                        onSubmit={(e) => pridruziSeKodom(e, trenutnaKartica, karticaKodUnos)}
                      >
                        <input
                          type="text"
                          className="inline-team-code-input"
                          value={karticaKodUnos}
                          onChange={(e) => setKarticaKodUnos(e.target.value.toUpperCase())}
                          placeholder="5-cifreni kod"
                          maxLength={5}
                        />
                        <button type="submit" className="btn-accept-match">
                          Uđi kodom
                        </button>
                      </form>
                    </div>
                  )}

                  {trenutnaStanje &&
                    trenutnaStanje.vrsta !== "dugme" &&
                    trenutnaStanje.vrsta !== "kod_tim" && (
                      <div className="swipe-status-footer">
                        {trenutnaStanje.vrsta === "link" ? (
                          <a className="pending-request-badge badge-link" href={trenutnaStanje.href}>
                            {trenutnaStanje.tekst}
                          </a>
                        ) : (
                          <span
                            className={`pending-request-badge ${
                              trenutnaStanje.klasa === "muted" ? "badge-muted" : ""
                            }`}
                          >
                            {trenutnaStanje.tekst}
                          </span>
                        )}
                      </div>
                    )}
                </div>
              </div>

              <div className="swipe-controls-bar">
                <button
                  type="button"
                  className="swipe-action-pill skip"
                  onClick={() => pokreniSwipe("left")}
                >
                  ✕ Preskoči
                </button>

                {trenutnaStanje?.vrsta === "link" ? (
                  <a
                    className="swipe-action-pill connect"
                    style={{ textDecoration: "none" }}
                    href={trenutnaStanje.href}
                  >
                    {trenutnaStanje.tekst}
                  </a>
                ) : trenutnaStanje?.vrsta === "kod_tim" ? (
                  <button
                    type="button"
                    className="swipe-action-pill connect"
                    onClick={(e) => pridruziSeKodom(e, trenutnaKartica, karticaKodUnos)}
                  >
                    Uđi 5-cif. kodom
                  </button>
                ) : (
                  <button
                    type="button"
                    className="swipe-action-pill connect"
                    onClick={() => pokreniSwipe("right")}
                    disabled={!dozvoljenDesniSwipe || radiNa === trenutnaKartica.id}
                  >
                    {trenutnaStanje?.tekst || "Poveži se"}
                  </button>
                )}
              </div>

              <div className="swipe-kbd-hint">
                Savet: koristi strelice ← i → na tastaturi ili prevuci karticu
              </div>
            </>
          )}
        </div>
      )}

      {/* MODAL: SVI FILTERI (•••) */}
      {user && sviFilteriModalOtvoren && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setSviFilteriModalOtvoren(false)}>
          <div className="bubble-card all-filters-modal">
            <div className="modal-header-clean">
              <div>
                <h2>Svi filteri</h2>
                <p className="modal-desc-clear">Prilagodi pretragu po ulozi, predmetu, školi i dostupnosti.</p>
              </div>
              <button type="button" className="modal-close-icon" onClick={() => setSviFilteriModalOtvoren(false)}>
                ✕
              </button>
            </div>

            <div className="filters-modal-grid">
              <div className="filter-field-box">
                <label>Kategorija</label>
                <select
                  className="filter-select"
                  value={draftFilteri.kategorija}
                  onChange={(e) => setDraftFilteri({ ...draftFilteri, kategorija: e.target.value })}
                >
                  <option value="sve">Svi</option>
                  {!jaSamMentor && <option value="mentor">Mentori</option>}
                  {smeDaVidiStudente && <option value="student">Studenti</option>}
                  <option value="tim">Timovi</option>
                </select>
              </div>

              {imaSvojePredmete && (
                <div className="filter-field-box">
                  <label>Predmet</label>
                  <select
                    className="filter-select"
                    value={draftFilteri.predmet}
                    onChange={(e) => setDraftFilteri({ ...draftFilteri, predmet: e.target.value })}
                  >
                    <option value="">Svi moji predmeti</option>
                    {mojiPredmeti.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="filter-field-box">
                <label>Škola / Fakultet</label>
                <input
                  type="text"
                  className="bubble-input"
                  value={draftFilteri.skola}
                  onChange={(e) => setDraftFilteri({ ...draftFilteri, skola: e.target.value })}
                  placeholder="Npr. ETF, FON, PMF..."
                />
              </div>

              {!jaSamMentor && (
                <div className="filter-field-box">
                  <label>Ciljana cena (RSD/h)</label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    className="bubble-input"
                    value={draftFilteri.ciljanaCena}
                    onChange={(e) => setDraftFilteri({ ...draftFilteri, ciljanaCena: e.target.value })}
                    placeholder="Npr. 1500"
                  />
                </div>
              )}

              <div className="filter-field-box full-span">
                <label className="checkbox-filter-row">
                  <input
                    type="checkbox"
                    checked={draftFilteri.samoSlobodni}
                    onChange={(e) => setDraftFilteri({ ...draftFilteri, samoSlobodni: e.target.checked })}
                  />
                  <span>Samo dostupni odmah</span>
                </label>
              </div>
            </div>

            <div className="modal-footer-bar">
              <button type="button" className="btn-filter-reset" onClick={resetujFiltere}>
                Resetuj
              </button>
              <button type="button" className="btn-filter-apply" onClick={primeniFiltere}>
                Primeni filtere
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: UKLONJENI IZ LISTE */}
      {user && odbijeniModalOtvoren && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setOdbijeniModalOtvoren(false)}>
          <div className="bubble-card all-filters-modal">
            <div className="modal-header-clean">
              <div>
                <h2>Uklonjeni rezultati ({odbijeneStavke.length})</h2>
                <p className="modal-desc-clear">Vrati pojedinačne profile ili ceo spisak nazad u pretragu.</p>
              </div>
              <button type="button" className="modal-close-icon" onClick={() => setOdbijeniModalOtvoren(false)}>
                ✕
              </button>
            </div>

            <div className="dismissed-modal-list">
              {odbijeneStavke.map((s) => (
                <div key={s.id} className="dismissed-person-row">
                  <div className="dismissed-person-info">
                    <div className={`explorer-avatar ${s.tip === "tim" ? "team-icon" : ""}`}>
                      {s.avatar_url ? <img src={s.avatar_url} alt="" /> : inicijali(s.ime)}
                    </div>
                    <div className="dismissed-person-meta">
                      <strong>{s.ime}</strong>
                      <span>{s.skola || s.tip}</span>
                    </div>
                  </div>
                  <button type="button" className="btn-restore-one" onClick={() => vratiPojedinacnog(s.id)}>
                    Vrati
                  </button>
                </div>
              ))}
            </div>

            {odbijeneStavke.length > 0 && (
              <div className="modal-footer-bar">
                <button type="button" className="btn-filter-reset" onClick={vratiSveOdbijene}>
                  Vrati sve u pretragu
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: MOJI ZAHTEVI */}
      {user && zahteviModalOtvoren && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && zatvoriZahteveModal()}>
          <div className="bubble-card all-filters-modal">
            <div className="modal-header-clean">
              <div>
                <h2>Moji zahtevi ({obogaceniZahtevi.length})</h2>
                <p className="modal-desc-clear">Pregled svih poslatih i primljenih zahteva za povezivanje.</p>
              </div>
              <button type="button" className="modal-close-icon" onClick={zatvoriZahteveModal}>
                ✕
              </button>
            </div>

            {obogaceniZahtevi.length === 0 ? (
              <p className="subtitle" style={{ margin: "18px 0" }}>Još nema poslatih ili primljenih zahteva.</p>
            ) : (
              <div className="dismissed-modal-list">
                {obogaceniZahtevi.map((z) => (
                  <div
                    key={z.kljuc}
                    className={`dismissed-person-row ${
                      z.status === "prihvacen"
                        ? "status-accepted"
                        : z.status === "odbijen"
                        ? "status-rejected"
                        : ""
                    }`}
                  >
                    <div className="dismissed-person-info">
                      <div className={`explorer-avatar ${z.tip === "tim" ? "team-icon" : ""}`}>
                        {z.avatar_url ? <img src={z.avatar_url} alt="" /> : inicijali(z.ime)}
                      </div>
                      <div className="dismissed-person-meta">
                        <strong>{z.ime}</strong>
                        <span>{z.skola || z.tip}</span>
                      </div>
                    </div>
                    <span className={`pending-request-badge ${z.status === "odbijen" ? "badge-muted" : ""}`}>
                      {z.status === "prihvacen"
                        ? "Prihvaćen"
                        : z.status === "odbijen"
                        ? "Odbijen"
                        : "Na čekanju"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<SearchApp />);