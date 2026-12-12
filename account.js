let editMode = false;

// Podaci profila u memoriji (spremni da ih ortak poveže sa Supabase tabelama)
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
    opis: "Napravi tim na Home stranici ili podesi detalje klikom na Uredi profil."
  }
};

// Računa "pre koliko vremena" od date ISO vrednosti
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

// Renderovanje paragrafa (View mod vs Edit mod)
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

// Renderovanje slika u galeriji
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

// Prebacivanje između pregleda i editovanja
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
    document.getElementById("edit-team-desc").value = profilState.tim.opis;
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

// Upload profilne slike
document.getElementById("avatar-file-input").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  profilState.avatarUrl = url;
  const imgEl = document.getElementById("acc-avatar-img");
  imgEl.src = url;
  imgEl.hidden = false;
  document.getElementById("acc-avatar-placeholder").hidden = true;
});

// Upload slika u galeriju
document.getElementById("gallery-file-input").addEventListener("change", (e) => {
  Array.from(e.target.files).forEach(file => {
    profilState.slike.push(URL.createObjectURL(file));
  });
  renderGalerija();
});

// Čuvanje izmena na stranici
document.getElementById("save-profile-btn").addEventListener("click", () => {
  const novoIme = document.getElementById("acc-name-input").value.trim();
  if (novoIme) {
    profilState.ime = novoIme;
    document.getElementById("acc-name-display").textContent = novoIme;
  }

  profilState.paragrafi = profilState.paragrafi.map(t => t.trim()).filter(Boolean);

  const timIme = document.getElementById("edit-team-name").value.trim();
  const timPredmet = document.getElementById("edit-team-subject").value.trim();
  const timOpis = document.getElementById("edit-team-desc").value.trim();
  const timVis = document.querySelector('input[name="acc-team-vis"]:checked').value;

  if (timIme) profilState.tim.naziv = timIme;
  profilState.tim.predmet = timPredmet || "—";
  profilState.tim.vidljivost = timVis;
  if (timOpis) profilState.tim.opis = timOpis;

  document.getElementById("acc-team-name").textContent = profilState.tim.naziv;
  document.getElementById("acc-team-subject").textContent = profilState.tim.predmet;
  document.getElementById("acc-team-vis").textContent = profilState.tim.vidljivost;
  document.getElementById("acc-team-desc").textContent = profilState.tim.opis;

  postaviEditMod(false);
});

// Inicijalizacija Account stranice sa Supabase podacima korisnika
(async () => {
  const { data: { user } } = await db.auth.getUser();
  if (!user) return;

  const m = user.user_metadata || {};
  const jeMentor = (m.uloga || "").toLowerCase() === "mentor";
  profilState.ime = m.ime || user.email.split("@")[0];

  document.getElementById("acc-name-display").textContent = profilState.ime;
  document.getElementById("acc-role-badge").textContent = jeMentor ? "Mentor" : "Student";
  document.getElementById("acc-email").textContent = user.email;
  document.getElementById("acc-id").textContent = user.id;

  // Status aktivnosti + poslednja prijava ("pre koliko vremena od sad")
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