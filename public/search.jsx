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

// SVI_PREDMETI, SVE_SKOLE i PREDLOZENE_CENE dolaze iz opcije.js

const DEMO_STAVKE = [
  {
    id: "demo-m1",
    tip: "mentor",
    ime: "Dr Ana Kovačević",
    avatar_url: "",
    predmeti: ["Matematika 1", "Analiza"],
    naplata: 1800,
    skola: "PMF Beograd",
    detalji: "6 god. iskustva • Priprema kolokvijuma i ispita",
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
    detalji: "Full-Stack Dev • Praktični zadaci i projekti",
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
    detalji: "2 / 4 člana",
    slobodan: true
  },
  {
    id: "demo-t2",
    tip: "tim",
    ime: "Algoritmi Ekipa",
    predmeti: ["Algoritmi", "Programiranje 1"],
    vidljivost: "Private",
    kod: "#TIM-84",
    skola: "RAF Beograd",
    detalji: "3 / 4 člana",
    slobodan: true
  }
];

async function ucitajMatchStanje(ja) {
  const jaSamMentor = (ja.user_metadata?.uloga || "").toLowerCase() === "mentor";
  const [zahtevi, parovi, clanstva, timovi] = await Promise.all([
    db.from("match_zahtev").select("mentor_id, student_id, tim_id, poslao_id, status"),
    db.from("match_par").select("student_id, mentor_id"),
    db.from("tim_clan").select("tim_id, status").eq("korisnik_id", ja.id),
    jaSamMentor
      ? Promise.resolve({ data: [] })
      : db.from("tim").select("tim_id, naziv").eq("admin_id", ja.id).is("mentor_id", null)
  ]);

  const stanje = {};
  (parovi.data || []).forEach((p) => {
    if ((jaSamMentor ? p.mentor_id : p.student_id) !== ja.id) return;
    stanje[jaSamMentor ? p.student_id : `${p.mentor_id}|ja`] = { status: "prihvacen", jaPoslao: false };
  });
  (zahtevi.data || []).forEach((z) => {
    if (jaSamMentor ? z.mentor_id !== ja.id : !z.tim_id && z.student_id !== ja.id) return;
    const kljuc = jaSamMentor ? z.student_id || z.tim_id : `${z.mentor_id}|${z.tim_id || "ja"}`;
    if (stanje[kljuc]?.status === "prihvacen") return;
    stanje[kljuc] = { status: z.status, jaPoslao: z.poslao_id === ja.id };
  });

  return {
    stanje,
    clanstva: Object.fromEntries((clanstva.data || []).map((c) => [c.tim_id, c.status])),
    adminTimovi: timovi.data || []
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
  const [viewMode, setViewMode] = useState("list");
  const [pretraga, setPretraga] = useState("");
  const [privatniKod, setPrivatniKod] = useState("");

  const [draftFilteri, setDraftFilteri] = useState(POCETNI_FILTERI);
  const [aktivniFilteri, setAktivniFilteri] = useState(POCETNI_FILTERI);

  const [skolaDropdownOtvoren, setSkolaDropdownOtvoren] = useState(false);
  const [skolaUpit, setSkolaUpit] = useState("");
  const skolaWrapRef = useRef(null);

  const [cenaDropdownOtvoren, setCenaDropdownOtvoren] = useState(false);
  const cenaWrapRef = useRef(null);

  const [sviFilteriModalOtvoren, setSviFilteriModalOtvoren] = useState(false);
  const [odbijeniModalOtvoren, setOdbijeniModalOtvoren] = useState(false);

  const [sortPolje, setSortPolje] = useState("ime");
  const [sortSmer, setSortSmer] = useState("asc");

  const [stavke, setStavke] = useState(DEMO_STAVKE);
  const [ucitavaSe, setUcitavaSe] = useState(false);
  const [odbijeniIds, setOdbijeniIds] = useState([]);
  const [prihvaceniIds, setPrihvaceniIds] = useState({});

  const [matchStanje, setMatchStanje] = useState({});
  const [mojaClanstva, setMojaClanstva] = useState({});
  const [adminTimovi, setAdminTimovi] = useState([]);
  const [kaoTim, setKaoTim] = useState("");
  const [radiNa, setRadiNa] = useState(null);

  // Swipe state (bez vraćanja prethodnog)
  const [swipedIds, setSwipedIds] = useState([]);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [flyDirection, setFlyDirection] = useState(null); // "left" | "right" | null
  const dragStartRef = useRef(null);

  useEffect(() => {
    function zatvoriNaKlikVan(e) {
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

  function primeniMatchStanje({ stanje, clanstva, adminTimovi: mojiTimovi }) {
    setMatchStanje(stanje);
    setMojaClanstva(clanstva);
    setAdminTimovi(mojiTimovi);
    setKaoTim((prev) => (mojiTimovi.some((t) => t.tim_id === prev) ? prev : ""));
  }

  // Posle lajka ili ulaska u tim osvežava se samo stanje dugmadi (4 mala upita),
  // a ne cela lista profila i timova
  async function osveziStanje() {
    if (!user) return;
    try {
      primeniMatchStanje(await ucitajMatchStanje(user));
    } catch (err) {
      console.error("Greška pri osvežavanju stanja:", err);
    }
  }

  const osveziListu = useCallback(async () => {
    setUcitavaSe(true);
    try {
      const ja = typeof trenutniKorisnik === "function" ? await trenutniKorisnik() : null;
      setUser(ja);

      if (!ja) {
        setUcitavaSe(false);
        return;
      }

      // Svi upiti idu ODJEDNOM (jedno čekanje umesto četiri zaredom),
      // i traže samo kolone koje se prikazuju
      const [skrivenoOdg, matchPodaci, profiliOdg, timoviOdg] = await Promise.all([
        db.from("skrivena_stavka").select("stavka_id"), // uklonjeni (✕ / swipe levo), supabase/skriveni.sql
        ucitajMatchStanje(ja),
        db.from("profil")
          .select("id, ime, uloga, opis, avatar_url, predmeti, cena_po_satu, skola, slobodan_odmah")
          .neq("id", ja.id)
          .limit(300),
        db.from("tim")
          .select("tim_id, naziv, predmet, vidljivost, kod_tima, mentor_id, razgovor_id, skola, tim_clan(status)")
          .limit(100)
      ]);

      if (!skrivenoOdg.error) setOdbijeniIds((skrivenoOdg.data || []).map((s) => s.stavka_id));
      primeniMatchStanje(matchPodaci);
      const profiliData = profiliOdg.data;
      const timoviData = timoviOdg.data;

      // Sakrij nepopunjene accountove koji nemaju ni predmete ni školu (nema crtica "—")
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
          imaMentora: !!t.mentor_id,
          razgovorId: t.razgovor_id || null,
          skola: (t.skola || "").trim(),
          detalji: `${(t.tim_clan || []).filter((c) => c.status === "clan").length} / ${t.max_clanova || 4} člana`,
          slobodan: true
        }));

      setStavke([...praviKorisnici, ...praviTimovi, ...DEMO_STAVKE]);
    } catch (err) {
      console.error("Greška pri osvežavanju pretrage:", err);
      setStavke(DEMO_STAVKE);
    } finally {
      setTimeout(() => setUcitavaSe(false), 250);
    }
  }, []);

  useEffect(() => {
    osveziListu();
  }, [osveziListu]);

  function promeniSort(polje) {
    if (sortPolje === polje) {
      setSortSmer(sortSmer === "asc" ? "desc" : "asc");
    } else {
      setSortPolje(polje);
      setSortSmer("asc");
    }
  }

  function primeniFiltere() {
    setAktivniFilteri({ ...draftFilteri });
    if (draftFilteri.ciljanaCena !== "" && !isNaN(Number(draftFilteri.ciljanaCena))) {
      setSortPolje("najbliza_cena");
      setSortSmer("asc");
    } else if (sortPolje === "najbliza_cena") {
      setSortPolje("ime");
      setSortSmer("asc");
    }
    setSviFilteriModalOtvoren(false);
    setSkolaDropdownOtvoren(false);
    setCenaDropdownOtvoren(false);
  }

  function resetujFiltere() {
    setDraftFilteri(POCETNI_FILTERI);
    setAktivniFilteri(POCETNI_FILTERI);
    setSkolaUpit("");
    setPretraga("");
    if (sortPolje === "najbliza_cena") {
      setSortPolje("ime");
      setSortSmer("asc");
    }
    setSviFilteriModalOtvoren(false);
    setSkolaDropdownOtvoren(false);
    setCenaDropdownOtvoren(false);
  }

  const predlozeneSkole = useMemo(() => {
    const q = normalizujTekst(skolaUpit.trim());
    if (!q) return SVE_SKOLE;
    return SVE_SKOLE.filter((s) => normalizujTekst(s).includes(q));
  }, [skolaUpit]);

  const odbijeneStavke = useMemo(() => {
    return stavke.filter((s) => odbijeniIds.includes(s.id));
  }, [stavke, odbijeniIds]);

  const filtrirano = useMemo(() => {
    const q = normalizujTekst(pretraga.trim());
    const fSkola = normalizujTekst(aktivniFilteri.skola.trim());
    const imaCiljanuCenu =
      aktivniFilteri.ciljanaCena !== "" && !isNaN(Number(aktivniFilteri.ciljanaCena));
    const targetCena = imaCiljanuCenu ? Number(aktivniFilteri.ciljanaCena) : null;

    return stavke
      .filter((item) => {
        if (odbijeniIds.includes(item.id)) return false;

        if (aktivniFilteri.kategorija !== "sve" && item.tip !== aktivniFilteri.kategorija) {
          return false;
        }

        if (aktivniFilteri.predmet) {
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
  }, [stavke, odbijeniIds, aktivniFilteri, pretraga, sortPolje, sortSmer]);

  const jaSamMentor = (user?.user_metadata?.uloga || "").toLowerCase() === "mentor";

  // Link ka stranici celog profila (novi page koji će se raditi)
  function profilUrl(item) {
    if (item.tip === "tim") {
      return `profile.html?tim=${encodeURIComponent(item.id)}`;
    }
    return `profile.html?id=${encodeURIComponent(item.id)}`;
  }

  function razgovorLink(item, razgovorId) {
    if (razgovorId) return `inbox.html?razgovor=${encodeURIComponent(razgovorId)}`;
    if (item.praviTim || (!jaSamMentor && kaoTim)) return "inbox.html";
    return `inbox.html?sa=${encodeURIComponent(item.id)}`;
  }

  // Vraćeno originalno "Poveži se" / "Pridruži se" (bez srca i bez reči "Match")
  function stanjeZa(item) {
    if (!item.praviKorisnik && !item.praviTim) {
      return prihvaceniIds[item.id]
        ? { vrsta: "oznaka", tekst: item.tip === "tim" ? "✓ Član tima" : "✓ Zahtev poslat u Inbox" }
        : {
            vrsta: "dugme",
            tekst: item.tip === "tim" ? "✓ Pridruži se" : "✓ Poveži se",
            naslov: "Demo stavka (ne čuva se u bazi)"
          };
    }

    if (item.praviTim && !jaSamMentor) {
      const clanstvo = mojaClanstva[item.id];
      if (clanstvo === "clan") {
        return item.razgovorId
          ? { vrsta: "link", tekst: "✓ Član tima • Razgovor", href: razgovorLink(item, item.razgovorId) }
          : { vrsta: "oznaka", tekst: "✓ Član tima" };
      }
      if (clanstvo === "ceka") return { vrsta: "oznaka", tekst: "⏳ Čeka odobrenje admina" };
      if (item.vidljivost === "Private") return { vrsta: "oznaka", tekst: "🔒 Ulaz samo kodom", klasa: "muted" };
      return { vrsta: "dugme", tekst: "✓ Pridruži se", naslov: "Pošalji zahtev adminu tima" };
    }

    if ((item.tip === "mentor") === jaSamMentor) return null;

    const s = matchStanje[jaSamMentor ? item.id : `${item.id}|${kaoTim || "ja"}`];
    if (s?.status === "prihvacen") {
      return { vrsta: "link", tekst: "✓ Povezani • Razgovor", href: razgovorLink(item, item.razgovorId) };
    }
    if (s?.status === "odbijen") return { vrsta: "oznaka", tekst: "Zahtev odbijen", klasa: "muted" };
    if (s?.status === "ceka" && s.jaPoslao) return { vrsta: "oznaka", tekst: "⏳ Zahtev poslat • čeka odgovor" };
    if (s?.status === "ceka") {
      return { vrsta: "dugme", tekst: "✓ Prihvati zahtev", naslov: "Već ti je poslao/la zahtev — prihvati i otvori razgovor" };
    }
    if (item.praviTim && item.imaMentora) return { vrsta: "oznaka", tekst: "Tim već ima mentora", klasa: "muted" };
    return {
      vrsta: "dugme",
      tekst: "✓ Poveži se",
      naslov: "Pošalji zahtev za saradnju — dobiće obaveštenje u Inboxu"
    };
  }

  async function prihvatiOsobu(item) {
    if (!item.praviKorisnik && !item.praviTim) {
      setPrihvaceniIds((prev) => ({ ...prev, [item.id]: true }));
      return;
    }
    if (!user || radiNa) return;

    setRadiNa(item.id);
    try {
      if (item.praviTim && !jaSamMentor) {
        const { error } = await db.rpc("zatrazi_ulazak_u_tim", { p_tim: item.id });
        if (error) return alert(error.message);
        alert(`Zahtev za ulazak u tim "${item.ime}" je poslat. Admin tima treba da ga odobri.`);
        return;
      }

      const parametri = item.praviTim
        ? { p_tim: item.id }
        : jaSamMentor
        ? { p_osoba: item.id }
        : { p_osoba: item.id, p_tim: kaoTim || null };
      const { data, error } = await db.rpc("posalji_match", parametri);
      if (error) return alert(error.message);

      if (data?.status === "prihvacen") {
        if (confirm(`Povezivanje sa "${item.ime}" je prihvaćeno i razgovor je otvoren. Otvoriti Razgovore?`)) {
          location.href = razgovorLink(item, data.razgovor_id);
        }
      } else {
        alert(`Zahtev je poslat: ${item.ime} dobija obaveštenje u Inboxu i može da ga prihvati ili odbije.`);
      }
    } finally {
      setRadiNa(null);
      osveziStanje(); // samo stanje dugmadi, ne cela lista
    }
  }

  // Uklonjeni se pamte u bazi, pa ostaju skriveni i posle osvežavanja
  function odbijOsobu(id) {
    setOdbijeniIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    if (!user) return;
    db.from("skrivena_stavka")
      .upsert({ korisnik_id: user.id, stavka_id: String(id) }, { onConflict: "korisnik_id,stavka_id", ignoreDuplicates: true })
      .then(({ error }) => error && console.error("Uklonjeni nisu sačuvani:", error.message));
  }

  function vratiPojedinacnog(id) {
    setOdbijeniIds((prev) => {
      const sledeci = prev.filter((x) => x !== id);
      if (sledeci.length === 0) setOdbijeniModalOtvoren(false);
      return sledeci;
    });
    if (user) db.from("skrivena_stavka").delete().eq("korisnik_id", user.id).eq("stavka_id", String(id)).then(() => {});
  }

  function vratiSveOdbijene() {
    setOdbijeniIds([]);
    setOdbijeniModalOtvoren(false);
    if (user) db.from("skrivena_stavka").delete().eq("korisnik_id", user.id).then(() => {});
  }

  async function pridruziSeKodom(e) {
    e.preventDefault();
    const kod = privatniKod.trim().toUpperCase();
    if (!kod) return;
    const { error } = await db.rpc("zatrazi_ulazak_u_tim", { p_kod: kod });
    if (error) return alert(error.message);
    alert(`Zahtev za ulazak u tim sa kodom ${kod} je poslat. Admin tima treba da ga odobri.`);
    setPrivatniKod("");
    osveziStanje();
  }

  // ===== SWIPE KARTICE LOGIKA (bez vraćanja prethodnog) =====
  // Kartice idu nasumičnim redom: svaka stavka dobija slučajan broj pri prvom prikazu
  // (novi redosled pri svakom otvaranju stranice, a stabilan dok se swipe-uje)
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

      setFlyDirection(smer);
      setTimeout(async () => {
        setFlyDirection(null);
        setDragOffset({ x: 0, y: 0 });
        setSwipedIds((prev) => [...prev, item.id]);

        if (smer === "left") {
          odbijOsobu(item.id);
        } else if (smer === "right" && st?.vrsta === "dugme") {
          await prihvatiOsobu(item);
        }
      }, 210);
    },
    [trenutnaKartica, flyDirection, matchStanje, mojaClanstva, prihvaceniIds, kaoTim, jaSamMentor, user]
  );

  // Tastatura: Leva strelica = Preskoči, Desna strelica = Poveži se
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

  function onPointerDownCard(e) {
    if (e.target.closest("button, a")) return;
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

    if (dragOffset.x > 110) {
      pokreniSwipe("right");
    } else if (dragOffset.x < -110) {
      pokreniSwipe("left");
    } else {
      setDragOffset({ x: 0, y: 0 });
    }
  }

  const brojAktivnihFiltera = [
    aktivniFilteri.kategorija !== "sve",
    Boolean(aktivniFilteri.predmet),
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
    flyDirection === "right" ? 1 : Math.min(1, Math.max(0, (dragOffset.x - 30) / 85));
  const skipStampOpacity =
    flyDirection === "left" ? 1 : Math.min(1, Math.max(0, (-dragOffset.x - 30) / 85));

  return (
    <div>
      {/* HEADER: Naslov "Pretraga" + Prekidač List / Slide */}
      <div className="search-header-row">
        <h1>Pretraga</h1>

        {user && (
          <div className="view-mode-switch" role="group" aria-label="Način prikaza pretrage">
            <button
              type="button"
              className={`view-switch-btn ${viewMode === "list" ? "active" : ""}`}
              onClick={() => setViewMode("list")}
              title="Lista (Details prikaz)"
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
              onClick={() => setViewMode("slide")}
              title="Kartice (Swipe prikaz)"
              aria-label="Swipe prikaz"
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

      {/* GOST PRIKAZ */}
      {!user && (
        <div className="bubble-card" style={{ textAlign: "center", padding: "36px 20px" }}>
          <p className="subtitle">Prijavi se da bi pretraživao mentore, studente i timove.</p>
          <a className="btn" href="login.html">Prijava</a>
        </div>
      )}

      {/* PRETRAGA & FILTER BAR (u Swipe režimu prilagođen širini kartice) */}
      {user && (
        <>
          <div className={`bubble-card search-controls-card ${viewMode === "slide" ? "swipe-adapted" : ""}`}>
            <div className="search-bar-row">
              <input
                type="search"
                className="search-input"
                value={pretraga}
                onChange={(e) => setPretraga(e.target.value)}
                placeholder="Pretraži po imenu, predmetu ili školi (latinica ili ћирилица)..."
                autoComplete="off"
              />

              {draftFilteri.kategorija === "tim" && (
                <form onSubmit={pridruziSeKodom} style={{ display: "flex", gap: "8px" }}>
                  <input
                    type="text"
                    className="search-input code-join-input"
                    value={privatniKod}
                    onChange={(e) => setPrivatniKod(e.target.value)}
                    placeholder="Kod tima (5 znakova)"
                    maxLength={6}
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
                  <option value="mentor">Mentori</option>
                  <option value="student">Studenti</option>
                  <option value="tim">Timovi</option>
                </select>

                <select
                  className={`filter-select ${draftFilteri.predmet ? "has-value" : ""}`}
                  value={draftFilteri.predmet}
                  onChange={(e) => setDraftFilteri({ ...draftFilteri, predmet: e.target.value })}
                  aria-label="Predmet ili lekcija"
                >
                  <option value="">Predmet: Svi</option>
                  {SVI_PREDMETI.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>

                {/* Škola / Fakultet */}
                <div className="school-dropdown-wrap" ref={skolaWrapRef}>
                  <button
                    type="button"
                    className={`school-trigger-btn ${draftFilteri.skola ? "has-value" : ""}`}
                    onClick={() => {
                      setSkolaDropdownOtvoren((prev) => !prev);
                      setCenaDropdownOtvoren(false);
                    }}
                  >
                    <span>{draftFilteri.skola ? `Škola: ${draftFilteri.skola}` : "Škola: Sve"}</span>
                    <span>▾</span>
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
                        placeholder="Upiši školu (FON, ЕТФ...)"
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
                <div className="school-dropdown-wrap" ref={cenaWrapRef}>
                  <button
                    type="button"
                    className={`school-trigger-btn ${draftFilteri.ciljanaCena !== "" ? "has-value" : ""}`}
                    onClick={() => {
                      setCenaDropdownOtvoren((prev) => !prev);
                      setSkolaDropdownOtvoren(false);
                    }}
                  >
                    <span>
                      {draftFilteri.ciljanaCena !== ""
                        ? `Cena: ~${draftFilteri.ciljanaCena}`
                        : "Cena: Sve"}
                    </span>
                    <span>▾</span>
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
                        placeholder="Ukucaj cenu (npr. 1450)..."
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
                        {PREDLOZENE_CENE.map((c) => (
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

                {/* Tri tačke (•••) */}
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

          {/* Status traka + Refresh + Uklonjeni */}
          <div className={`explorer-meta-bar ${viewMode === "slide" ? "swipe-adapted" : ""}`}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                className={`refresh-list-btn ${ucitavaSe ? "spinning" : ""}`}
                onClick={osveziListu}
                disabled={ucitavaSe}
                title="Osveži podatke"
              >
                <svg viewBox="0 0 24 24">
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <polyline points="21 3 21 9 15 9" />
                </svg>
                <span>{ucitavaSe ? "Osvežavanje..." : "Osveži"}</span>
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
                  Uklonjeni ({odbijeniIds.length}) • Vrati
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
                  <option value="ime-asc">Ime (A → Š)</option>
                  <option value="ime-desc">Ime (Š → A)</option>
                  <option value="naplata-asc">Cena (Najniža prvo)</option>
                  <option value="naplata-desc">Cena (Najviša prvo)</option>
                  <option value="skola-asc">Škola / Fakultet (A → Š)</option>
                  <option value="predmet-asc">Predmet (A → Š)</option>
                </select>
              </div>
            )}
          </div>
        </>
      )}

      {/* REŽIM 1: LIST (bez srca i bez praznih naloga sa crticama) */}
      {user && viewMode === "list" && (
        <div className="explorer-wrapper">
          <table className="explorer-table">
            <thead>
              <tr>
                <th className={sortPolje === "ime" ? "sorted-col" : ""} onClick={() => promeniSort("ime")}>
                  Ime / Naziv {sortPolje === "ime" ? (sortSmer === "asc" ? "▲" : "▼") : ""}
                </th>
                <th className={sortPolje === "predmet" ? "sorted-col" : ""} onClick={() => promeniSort("predmet")}>
                  Predmeti / Lekcije {sortPolje === "predmet" ? (sortSmer === "asc" ? "▲" : "▼") : ""}
                </th>
                <th
                  className={sortPolje === "naplata" || sortPolje === "najbliza_cena" ? "sorted-col" : ""}
                  onClick={() => promeniSort("naplata")}
                >
                  Prosečna naplata / Status{" "}
                  {sortPolje === "najbliza_cena"
                    ? "★ Najbliže"
                    : sortPolje === "naplata"
                    ? sortSmer === "asc" ? "▲" : "▼"
                    : ""}
                </th>
                <th className={sortPolje === "skola" ? "sorted-col" : ""} onClick={() => promeniSort("skola")}>
                  Škola / Fakultet {sortPolje === "skola" ? (sortSmer === "asc" ? "▲" : "▼") : ""}
                </th>
                <th>Povezivanje</th>
              </tr>
            </thead>
            <tbody>
              {!ucitavaSe && filtrirano.length === 0 && (
                <tr>
                  <td colSpan="5" className="empty-explorer-msg">
                    Nema rezultata za izabrane filtere. Klikni "Resetuj" da prikažeš sve.
                  </td>
                </tr>
              )}

              {filtrirano.map((item) => {
                const st = stanjeZa(item);
                const mozeDaSkloni = !st || st.vrsta === "dugme" || st.klasa === "muted";
                const razlikaCene =
                  item.tip === "mentor" && aktivnaCiljanaCena !== null && typeof item.naplata === "number"
                    ? Math.abs(item.naplata - aktivnaCiljanaCena)
                    : null;

                return (
                  <tr key={item.id}>
                    <td>
                      <div className="explorer-person-cell">
                        <a href={profilUrl(item)} className="profile-link-inline" title="Otvori ceo profil">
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
                              {!item.slobodan ? " • Zauzet" : ""}
                            </span>
                          </div>
                        </a>
                      </div>
                    </td>

                    <td>
                      <div className="subject-tags-wrap">
                        {(item.predmeti || []).map((p, idx) => (
                          <span key={idx} className="subject-mini-tag">
                            {p}
                          </span>
                        ))}
                      </div>
                    </td>

                    <td>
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

                    <td>
                      <div className="explorer-name-stack">
                        {item.skola && <span>{item.skola}</span>}
                        <span className="muted-cell" style={{ fontSize: "12px" }}>{item.detalji}</span>
                      </div>
                    </td>

                    <td>
                      <div className="decision-actions">
                        {st?.vrsta === "oznaka" && (
                          <span className={`pending-request-badge ${st.klasa === "muted" ? "badge-muted" : ""}`}>
                            {st.tekst}
                          </span>
                        )}

                        {st?.vrsta === "link" && (
                          <a className="pending-request-badge badge-link" href={st.href} title="Otvori razgovor u Inboxu">
                            {st.tekst} →
                          </a>
                        )}

                        {st?.vrsta === "dugme" && (
                          <button
                            type="button"
                            className="btn-accept-match"
                            onClick={() => prihvatiOsobu(item)}
                            disabled={radiNa === item.id}
                            title={st.naslov}
                          >
                            {radiNa === item.id ? "Šaljem..." : st.tekst}
                          </button>
                        )}

                        {mozeDaSkloni && (
                          <button
                            type="button"
                            className="btn-reject-match"
                            onClick={() => odbijOsobu(item.id)}
                            title="Skloni iz liste (ne šalje ništa)"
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

      {/* REŽIM 2: CLEAN SWIPE KARTICA (60% EKRANA, BEZ SRCA, BEZ REWIND-A, KLIK NA PROFIL) */}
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
                <button type="button" className="btn-filter-reset" onClick={resetujFiltere}>
                  Resetuj sve filtere
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="swipe-deck-stage">
                {sledecaKartica && <div className="swipe-card-underlay" />}

                {(() => {
                  const st = stanjeZa(trenutnaKartica);
                  const mozeDesno = st?.vrsta === "dugme";
                  const razlikaCene =
                    trenutnaKartica.tip === "mentor" &&
                    aktivnaCiljanaCena !== null &&
                    typeof trenutnaKartica.naplata === "number"
                      ? Math.abs(trenutnaKartica.naplata - aktivnaCiljanaCena)
                      : null;

                  return (
                    <div
                      key={trenutnaKartica.id}
                      className="bubble-card swipe-card-active"
                      style={activeSwipeStyle}
                      onPointerDown={onPointerDownCard}
                      onPointerMove={onPointerMoveCard}
                      onPointerUp={onPointerUpCard}
                      onPointerCancel={onPointerUpCard}
                    >
                      {connectStampOpacity > 0.05 && (
                        <div className="swipe-stamp connect" style={{ opacity: connectStampOpacity }}>
                          {trenutnaKartica.tip === "tim" ? "PRIDRUŽI SE" : "POVEŽI SE"}
                        </div>
                      )}
                      {skipStampOpacity > 0.05 && (
                        <div className="swipe-stamp skip" style={{ opacity: skipStampOpacity }}>
                          PRESKOČI
                        </div>
                      )}

                      {/* Gornji red: Uloga + Cena/Vidljivost */}
                      <div className="swipe-card-top">
                        <span className={`swipe-role-badge ${trenutnaKartica.tip}`}>
                          {trenutnaKartica.tip === "mentor"
                            ? "Mentor"
                            : trenutnaKartica.tip === "student"
                            ? "Student"
                            : "Tim"}
                          {!trenutnaKartica.slobodan ? " • Zauzet" : ""}
                        </span>

                        {trenutnaKartica.tip === "mentor" ? (
                          <span className="swipe-price-pill">
                            {typeof trenutnaKartica.naplata === "number"
                              ? `${trenutnaKartica.naplata} RSD / h`
                              : "Po dogovoru"}
                            {razlikaCene !== null ? ` (±${razlikaCene})` : ""}
                          </span>
                        ) : trenutnaKartica.tip === "tim" ? (
                          <span className="swipe-price-pill">{trenutnaKartica.vidljivost}</span>
                        ) : (
                          <span className="swipe-price-pill">Traži mentora</span>
                        )}
                      </div>

                      {/* Sredina: Klik na profilnu ili ime otvara ceo profil (profile.html) */}
                      <div className="swipe-hero-center">
                        <a
                          href={profilUrl(trenutnaKartica)}
                          className="swipe-profile-link"
                          title="Otvori ceo profil"
                        >
                          <div className={`swipe-big-avatar ${trenutnaKartica.tip}`}>
                            {trenutnaKartica.avatar_url ? (
                              <img src={trenutnaKartica.avatar_url} alt="" />
                            ) : trenutnaKartica.tip === "tim" ? (
                              <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <circle cx="12" cy="8.5" r="2.5" />
                                <circle cx="7.5" cy="14" r="2" />
                                <circle cx="16.5" cy="14" r="2" />
                              </svg>
                            ) : (
                              inicijali(trenutnaKartica.ime)
                            )}
                          </div>
                          <h2>{trenutnaKartica.ime}</h2>
                          <span className="swipe-open-profile-hint">Otvori ceo profil →</span>
                        </a>
                        {trenutnaKartica.skola && (
                          <span className="swipe-school-line">{trenutnaKartica.skola}</span>
                        )}
                      </div>

                      {/* Opis i predmeti */}
                      <div>
                        <div className="swipe-bio-box">{trenutnaKartica.detalji}</div>

                        {(trenutnaKartica.predmeti || []).length > 0 && (
                          <div className="swipe-subjects-center">
                            {trenutnaKartica.predmeti.map((p, idx) => (
                              <span key={idx} className="subject-mini-tag">
                                {p}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="swipe-status-footer">
                          {!st && (
                            <span className="muted-cell" style={{ fontSize: "12.5px" }}>
                              Ista uloga — prevuci levo da preskočiš
                            </span>
                          )}
                          {st?.vrsta === "oznaka" && (
                            <span className={`pending-request-badge ${st.klasa === "muted" ? "badge-muted" : ""}`}>
                              {st.tekst}
                            </span>
                          )}
                          {st?.vrsta === "link" && (
                            <a className="pending-request-badge badge-link" href={st.href}>
                              {st.tekst} →
                            </a>
                          )}
                          {mozeDesno && (
                            <span style={{ fontSize: "12.5px", color: "#CBD5E1", fontWeight: 700 }}>
                              Prevuci desno za slanje zahteva
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Clean dugmad ispod kartice (samo Preskoči i Poveži se, bez srca i bez vraćanja) */}
              {(() => {
                const st = stanjeZa(trenutnaKartica);
                const mozeDesno = st?.vrsta === "dugme";
                return (
                  <>
                    <div className="swipe-controls-bar">
                      <button
                        type="button"
                        className="swipe-action-pill skip"
                        onClick={() => pokreniSwipe("left")}
                        title="Preskoči (←)"
                      >
                        ✕ Preskoči
                      </button>

                      <button
                        type="button"
                        className="swipe-action-pill connect"
                        onClick={() => pokreniSwipe("right")}
                        disabled={!mozeDesno || radiNa === trenutnaKartica.id}
                        title={mozeDesno ? `${st.tekst} (→)` : "Akcija nije dostupna"}
                      >
                        {trenutnaKartica.tip === "tim" ? "✓ Pridruži se" : "✓ Poveži se"}
                      </button>
                    </div>
                    <span className="swipe-kbd-hint">Prečice: ← Preskoči • → Poveži se</span>
                  </>
                );
              })()}
            </>
          )}
        </div>
      )}

      {/* 1. UREĐENI MINI PROZOR SA SVIM FILTERIMA (TRI TAČKE •••) */}
      {sviFilteriModalOtvoren && (
        <div
          className="modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && setSviFilteriModalOtvoren(false)}
        >
          <div className="bubble-card all-filters-modal">
            <div className="modal-header-clean">
              <div>
                <h2>Detaljni filteri pretrage</h2>
                <p className="modal-desc-clear">
                  Izaberi tačne uslove za mentore, studente i timove na jednom mestu.
                </p>
              </div>
              <button
                type="button"
                className="modal-close-icon"
                onClick={() => setSviFilteriModalOtvoren(false)}
                aria-label="Zatvori"
              >
                ✕
              </button>
            </div>

            <div className="filters-modal-grid">
              <div className="filter-field-box">
                <label>Kategorija profila</label>
                <select
                  className="filter-select"
                  value={draftFilteri.kategorija}
                  onChange={(e) => setDraftFilteri({ ...draftFilteri, kategorija: e.target.value })}
                >
                  <option value="sve">Svi (Mentori, Studenti, Timovi)</option>
                  <option value="mentor">Samo Mentori</option>
                  <option value="student">Samo Studenti</option>
                  <option value="tim">Samo Timovi</option>
                </select>
                <span className="field-hint-clear">Određuje ko se prikazuje u pretrazi.</span>
              </div>

              <div className="filter-field-box">
                <label>Predmet ili lekcija</label>
                <select
                  className="filter-select"
                  value={draftFilteri.predmet}
                  onChange={(e) => setDraftFilteri({ ...draftFilteri, predmet: e.target.value })}
                >
                  <option value="">Svi predmeti i lekcije</option>
                  {SVI_PREDMETI.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <span className="field-hint-clear">Lekcije koje studenti traže ili mentori drže.</span>
              </div>

              <div className="filter-field-box full-span">
                <label>Škola ili fakultet</label>
                <input
                  type="text"
                  className="bubble-input"
                  value={draftFilteri.skola}
                  onChange={(e) => setDraftFilteri({ ...draftFilteri, skola: e.target.value })}
                  placeholder="Upiši naziv škole (npr. FON, ЕТФ, Matematička gimnazija)..."
                />
                <span className="field-hint-clear">Prepoznaje slično napisane nazive na latinici i ćirilici.</span>
              </div>

              <div className="filter-field-box">
                <label>Ciljana cena (RSD / h)</label>
                <input
                  type="number"
                  min="0"
                  step="50"
                  className="bubble-input"
                  value={draftFilteri.ciljanaCena}
                  onChange={(e) => setDraftFilteri({ ...draftFilteri, ciljanaCena: e.target.value })}
                  placeholder="npr. 1500"
                />
                <span className="field-hint-clear">Prikazuje prvo mentore najbliže ovoj ceni.</span>
              </div>

              <div className="filter-field-box">
                <label>Status dostupnosti</label>
                <label className="checkbox-filter-row">
                  <input
                    type="checkbox"
                    checked={draftFilteri.samoSlobodni}
                    onChange={(e) => setDraftFilteri({ ...draftFilteri, samoSlobodni: e.target.checked })}
                  />
                  <span>Samo slobodni odmah</span>
                </label>
                <span className="field-hint-clear">Sakriva trenutno zauzete mentore.</span>
              </div>
            </div>

            <div className="modal-footer-bar">
              <button type="button" className="btn-filter-reset" onClick={resetujFiltere}>
                Resetuj filtere
              </button>
              <button type="button" className="btn-filter-apply" onClick={primeniFiltere}>
                Primeni filtere
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. MINI PROZOR ZA SELEKTIVNO VRAĆANJE UKLONJENIH NALOGA */}
      {odbijeniModalOtvoren && (
        <div
          className="modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && setOdbijeniModalOtvoren(false)}
        >
          <div className="bubble-card all-filters-modal">
            <div className="modal-header-clean">
              <div>
                <h2>Uklonjeni nalozi ({odbijeneStavke.length})</h2>
                <p className="modal-desc-clear">
                  Izaberi pojedinačno koga želiš da vratiš nazad u pretragu.
                </p>
              </div>
              <button
                type="button"
                className="modal-close-icon"
                onClick={() => setOdbijeniModalOtvoren(false)}
                aria-label="Zatvori"
              >
                ✕
              </button>
            </div>

            <div className="dismissed-modal-list">
              {odbijeneStavke.map((item) => (
                <div key={item.id} className="dismissed-person-row">
                  <div className="dismissed-person-info">
                    <div className={`explorer-avatar ${item.tip === "tim" ? "team-icon" : ""}`}>
                      {item.avatar_url ? <img src={item.avatar_url} alt="" /> : inicijali(item.ime)}
                    </div>
                    <div className="dismissed-person-meta">
                      <strong>{item.ime}</strong>
                      <span>
                        {item.tip === "mentor" ? "Mentor" : item.tip === "student" ? "Student" : "Tim"}
                        {item.skola ? ` • ${item.skola}` : ""}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-restore-one"
                    onClick={() => vratiPojedinacnog(item.id)}
                  >
                    + Vrati u listu
                  </button>
                </div>
              ))}
            </div>

            <div className="modal-footer-bar">
              <button
                type="button"
                className="btn-filter-reset"
                onClick={() => setOdbijeniModalOtvoren(false)}
              >
                Zatvori
              </button>
              <button type="button" className="btn-filter-apply" onClick={vratiSveOdbijene}>
                Vrati sve ({odbijeneStavke.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<SearchApp />);