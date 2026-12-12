let editMode = false;
let trenutniUser = null;
let trenutniTimId = null;

const profilState = {
  ime: "",
  avatarUrl: "",
  paragrafi: [
    "Zdravo! Ovde možeš da napišeš ukratko čime se baviš, koje projekte voliš i kakvu saradnju tražiš."
  ],
  slike: [],
  tim: {
    naziv: "Nema aktivnog tima",
    predmet: "—",
    vidljivost: "Public",
    opis: "Napravi tim na Home stranici ili podesi detalje klikom na Uredi profil.",
    kod_tima: null
  }
};

function vremeOdSada(isoDatum) {
  if (!isoDatum) return "upravo sada";
  const razlikaSek = Math.max(0, Math.floor((Date.now() - new Date(isoDatum).getTime()) / 1000));

  if (razlikaSek < 60) return "upravo sada";
  const min = Math.floor(razlikaSek / 60);
  if (min < 60) return `pre ${min} min`;
  const sati = Math.floor(min / 60);
  if (sati < 24) return `pre ${sati} ${sati === 1 ? "sat" : sati < 5 ? "sata" : "sati"}`;
  const dani = Math.floor(sati / 24);
  return `pre ${dani} ${dani === 1 ? "dan" : "dana"}`;
}

// Šalje fajl u Supabase Storage bucket "profili" i vraća javni trajni URL
async function uploadSlikuUSupabase(file, folder) {
  const ekstenzija = file.name.split(".").pop();
  const putanja = `${trenutniUser.id}/${folder}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ekstenzija}`;

  const { error } = await db.storage.from("profili").upload(putanja, file, {
    cacheControl: "3600",
    upsert: true
  });

  if (error) throw error;

  const { data } = db.storage.from("profili").getPublicUrl(putanja);
  return data.publicUrl;
}

function renderParagrafi() {
  const kontejner = document.getElementById("paragraphs-container");
  kontejner.innerHTML = "";

  if (profilState.paragrafi.length === 0 && !editMode) {
    kontejner.innerHTML = `<p class="subtitle" style="margin-bottom:0;">Nema dodatih paragrafa.</p>`;
    return;
  }

  profilState.paragrafi.forEach((tekst, index) => {
    if (editMode) {
      const wrap = document.createElement("div");
      wrap.className = "edit-paragraph-row";

      const ta = document.createElement("textarea");
      ta.className = "bubble-input bubble-textarea";
      ta.rows = 3;
      ta.value = tekst;
      ta.placeholder = "Unesi tekst paragrafa...";
      ta.addEventListener("input", () => {
        profilState.paragrafi[index] = ta.value;
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "remove-item-btn";
      delBtn.textContent = "Obriši";
      delBtn.onclick = () => {
        profilState.paragrafi.splice(index, 1);
        renderParagrafi();
      };

      wrap.append(ta, delBtn);
      kontejner.appendChild(wrap);
    } else {
      const p = document.createElement("p");
      p.className = "profile-paragraph";
      p.textContent = tekst;
      kontejner.appendChild(p);
    }
  });
}

function renderGalerija() {
  const gal = document.getElementById("gallery-container");
  gal.innerHTML = "";

  if (profilState.slike.length === 0) {
    gal.innerHTML = `<p class="subtitle" style="margin-bottom:0; grid-column: 1 / -1;">Nema postavljenih slika.</p>`;
    return;
  }

  profilState.slike.forEach((src, index) => {
    const card = document.createElement("div");
    card.className = "gallery-item";

    const img = document.createElement("img");
    img.src = src;
    img.alt = `Slika ${index + 1}`;
    card.appendChild(img);

    if (editMode) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "gallery-del-btn";
      del.textContent = "×";
      del.title = "Ukloni sliku";
      del.onclick = () => {
        profilState.slike.splice(index, 1);
        renderGalerija();
      };
      card.appendChild(del);
    }

    gal.appendChild(card);
  });
}

function postaviEditMod(ukljuceno) {
  editMode = ukljuceno;
  const toggleBtn = document.getElementById("toggle-edit-btn");
  toggleBtn.textContent = editMode ? "Otkaži" : "Uredi profil";

  document.querySelectorAll(".edit-only").forEach(el => {
    el.hidden = !editMode;
  });

  document.getElementById("acc-name-display").hidden = editMode;
  document.getElementById("team-view-mode").hidden = editMode;

  if (editMode) {
    document.getElementById("acc-name-input").value = profilState.ime;
    document.getElementById("edit-team-name").value =
      profilState.tim.naziv === "Nema aktivnog tima" ? "" : profilState.tim.naziv;
    document.getElementById("edit-team-subject").value =
      profilState.tim.predmet === "—" ? "" : profilState.tim.predmet;
    document.getElementById("edit-team-desc").value =
      profilState.tim.opis.startsWith("Napravi tim na Home") ? "" : profilState.tim.opis;

    const radio = document.querySelector(`input[name="acc-team-vis"][value="${profilState.tim.vidljivost}"]`);
    if (radio) radio.checked = true;
  }

  renderParagrafi();
  renderGalerija();
}

document.getElementById("toggle-edit-btn").addEventListener("click", () => {
  postaviEditMod(!editMode);
});

document.getElementById("add-paragraph-btn").addEventListener("click", () => {
  profilState.paragrafi.push("");
  renderParagrafi();
});

// Upload profilne slike u Supabase Storage + čuvanje linka u tabeli "korisnik"
document.getElementById("avatar-file-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file || !trenutniUser) return;

  try {
    const publicUrl = await uploadSlikuUSupabase(file, "avatar");
    profilState.avatarUrl = publicUrl;

    const imgEl = document.getElementById("acc-avatar-img");
    imgEl.src = publicUrl;
    imgEl.hidden = false;
    document.getElementById("acc-avatar-placeholder").hidden = true;

    const { error } = await db
      .from("korisnik")
      .update({ avatar_url: publicUrl })
      .eq("korisnik_id", trenutniUser.id);
    if (error) throw error;
  } catch (err) {
    alert("Greška pri postavljanju profilne slike: " + err.message);
  }
});

// Upload slika za galeriju u Supabase Storage
document.getElementById("gallery-file-input").addEventListener("change", async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length || !trenutniUser) return;

  try {
    for (const file of files) {
      const publicUrl = await uploadSlikuUSupabase(file, "galerija");
      profilState.slike.push(publicUrl);
    }
    renderGalerija();
  } catch (err) {
    alert("Greška pri dodavanju slika u galeriju: " + err.message);
  }
});

// Čuvanje svih izmena u bazi
document.getElementById("save-profile-btn").addEventListener("click", async (e) => {
  if (!trenutniUser) return;
  const saveBtn = e.target;
  saveBtn.disabled = true;
  saveBtn.textContent = "Čuvanje...";

  try {
    const novoIme = document.getElementById("acc-name-input").value.trim();
    if (novoIme) {
      profilState.ime = novoIme;
      document.getElementById("acc-name-display").textContent = novoIme;

      const { data: { user } } = await db.auth.updateUser({ data: { ime: novoIme } });
      if (user && typeof sacuvajKorisnikaUBazi === "function") {
        await sacuvajKorisnikaUBazi(user, novoIme);
      }
    }

    profilState.paragrafi = profilState.paragrafi.map(t => t.trim()).filter(Boolean);

    // 1. Upis imena, avatara, paragrafa i galerije u tabelu "korisnik"
    const { error: kErr } = await db
      .from("korisnik")
      .update({
        ime_i_prezime: profilState.ime,
        avatar_url: profilState.avatarUrl || null,
        paragrafi: profilState.paragrafi,
        galerija: profilState.slike
      })
      .eq("korisnik_id", trenutniUser.id);

    if (kErr) throw kErr;

    // 2. Upis / ažuriranje tima u tabeli "tim"
    const timIme = document.getElementById("edit-team-name").value.trim();
    const timPredmet = document.getElementById("edit-team-subject").value.trim();
    const timOpis = document.getElementById("edit-team-desc").value.trim();
    const timVis = document.querySelector('input[name="acc-team-vis"]:checked').value;

    if (timIme) {
      const kodTima = timVis === "Private"
        ? (profilState.tim.kod_tima || Math.random().toString(36).substring(2, 8).toUpperCase())
        : null;

      const timPayload = {
        admin_id: trenutniUser.id,
        naziv: timIme,
        predmet: timPredmet || null,
        vidljivost: timVis,
        opis: timOpis || null,
        kod_tima: kodTima
      };

      if (trenutniTimId) {
        const { data: updTim, error: tErr } = await db
          .from("tim")
          .update(timPayload)
          .eq("tim_id", trenutniTimId)
          .select()
          .single();
        if (tErr) throw tErr;
        trenutniTimId = updTim.tim_id;
      } else {
        const { data: newTim, error: tErr } = await db
          .from("tim")
          .insert([timPayload])
          .select()
          .single();
        if (tErr) throw tErr;
        trenutniTimId = newTim.tim_id;
      }

      profilState.tim.naziv = timIme;
      profilState.tim.predmet = timPredmet || "—";
      profilState.tim.vidljivost = timVis;
      profilState.tim.kod_tima = kodTima;
      if (timOpis) profilState.tim.opis = timOpis;
    }

    document.getElementById("acc-team-name").textContent = profilState.tim.naziv;
    document.getElementById("acc-team-subject").textContent = profilState.tim.predmet;
    document.getElementById("acc-team-vis").textContent =
      profilState.tim.vidljivost === "Private" && profilState.tim.kod_tima
        ? `Private (kod: ${profilState.tim.kod_tima})`
        : profilState.tim.vidljivost;
    document.getElementById("acc-team-desc").textContent = profilState.tim.opis;

    postaviEditMod(false);
  } catch (err) {
    alert("Greška pri čuvanju izmena: " + err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Sačuvaj izmene";
  }
});

// Učitavanje svih sačuvanih podataka iz baze čim se stranica otvori
(async () => {
  const { data: { user } } = await db.auth.getUser();
  if (!user) return;
  trenutniUser = user;

  if (typeof sacuvajKorisnikaUBazi === "function") {
    await sacuvajKorisnikaUBazi(user);
  }

  const { data: kData } = await db
    .from("korisnik")
    .update({ poslednja_prijava: new Date().toISOString() })
    .eq("korisnik_id", user.id)
    .select()
    .single();

  const m = user.user_metadata || {};
  const ulogaStr = (kData?.uloga || m.uloga || "student").toLowerCase();
  const jeMentor = ulogaStr === "mentor";

  profilState.ime = kData?.ime_i_prezime || m.ime || user.email.split("@")[0];

  if (kData?.avatar_url) {
    profilState.avatarUrl = kData.avatar_url;
    const imgEl = document.getElementById("acc-avatar-img");
    imgEl.src = kData.avatar_url;
    imgEl.hidden = false;
    document.getElementById("acc-avatar-placeholder").hidden = true;
  }

  if (Array.isArray(kData?.paragrafi) && kData.paragrafi.length > 0) {
    profilState.paragrafi = kData.paragrafi;
  }

  if (Array.isArray(kData?.galerija)) {
    profilState.slike = kData.galerija;
  }

  if (!jeMentor) {
    const { data: tData } = await db
      .from("tim")
      .select("*")
      .eq("admin_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (tData) {
      trenutniTimId = tData.tim_id;
      profilState.tim = {
        naziv: tData.naziv,
        predmet: tData.predmet || "—",
        vidljivost: tData.vidljivost || "Public",
        opis: tData.opis || "Nema opisa.",
        kod_tima: tData.kod_tima || null
      };

      document.getElementById("acc-team-name").textContent = profilState.tim.naziv;
      document.getElementById("acc-team-subject").textContent = profilState.tim.predmet;
      document.getElementById("acc-team-vis").textContent =
        profilState.tim.vidljivost === "Private" && profilState.tim.kod_tima
          ? `Private (kod: ${profilState.tim.kod_tima})`
          : profilState.tim.vidljivost;
      document.getElementById("acc-team-desc").textContent = profilState.tim.opis;
    }
  }

  document.getElementById("acc-name-display").textContent = profilState.ime;
  document.getElementById("acc-role-badge").textContent = jeMentor ? "Mentor" : "Student";
  document.getElementById("acc-email").textContent = user.email;
  document.getElementById("acc-id").textContent = user.id;

  const sadaAktivan = !document.hidden;
  document.getElementById("acc-status-text").textContent = sadaAktivan ? "Trenutno aktivan" : "Neaktivan";
  document.getElementById("acc-last-seen").textContent =
    `Poslednja prijava: ${vremeOdSada(user.last_sign_in_at)}`;

  if (jeMentor) {
    document.getElementById("acc-bio-heading").textContent = "Predmeti i mentorsko iskustvo";
    document.getElementById("tim").hidden = true;
  }

  renderParagrafi();
  renderGalerija();
})();