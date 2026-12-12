document.addEventListener("DOMContentLoaded", async () => {
    const lekcije = [null, null, null];
    let aktivniSlot = 0;
  
    const lessonModal = document.getElementById("lesson-modal");
    const teamModal = document.getElementById("team-modal");
  
    if (lessonModal) lessonModal.hidden = true;
    if (teamModal) teamModal.hidden = true;
  
    function osveziLekcije() {
      const slotovi = document.querySelectorAll("#lessons-slots .lesson-circle");
      let popunjeno = 0;
  
      slotovi.forEach((btn, idx) => {
        const naziv = lekcije[idx];
        if (naziv) {
          popunjeno++;
          btn.className = "lesson-circle filled";
          btn.innerHTML = `
            <span class="lesson-icon">
              <svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h14"/></svg>
            </span>
            <span class="lesson-name">${naziv}</span>
          `;
        } else {
          btn.className = "lesson-circle empty";
          btn.innerHTML = `<span class="plus-sign">+</span>`;
        }
      });
  
      const counter = document.getElementById("lessons-counter");
      if (counter) counter.textContent = `${popunjeno} / 3`;
    }
  
    document.querySelectorAll("#lessons-slots .lesson-circle").forEach(btn => {
      btn.addEventListener("click", () => {
        aktivniSlot = Number(btn.dataset.slot);
        document.getElementById("lesson-input").value = lekcije[aktivniSlot] || "";
        lessonModal.hidden = false;
      });
    });
  
    document.querySelectorAll(".tag-pill").forEach(tag => {
      tag.addEventListener("click", () => {
        document.getElementById("lesson-input").value = tag.dataset.tag;
      });
    });
  
    document.getElementById("save-lesson-btn")?.addEventListener("click", () => {
      const val = document.getElementById("lesson-input").value.trim();
      lekcije[aktivniSlot] = val || null;
      osveziLekcije();
      lessonModal.hidden = true;
    });
  
    document.getElementById("remove-lesson-btn")?.addEventListener("click", () => {
      lekcije[aktivniSlot] = null;
      osveziLekcije();
      lessonModal.hidden = true;
    });
  
    document.getElementById("team-action-card")?.addEventListener("click", () => {
      teamModal.hidden = false;
    });
  
    document.getElementById("close-team-modal")?.addEventListener("click", () => {
      teamModal.hidden = true;
    });
  
    document.getElementById("create-team-btn")?.addEventListener("click", () => {
      const imeTima = document.getElementById("team-name-input").value.trim();
      const predmet = document.getElementById("team-lesson-input").value.trim();
      const vis = document.querySelector('input[name="team-vis"]:checked')?.value || "public";
      if (!imeTima) return;
  
      const opis = `${vis === "private" ? "Private tim (#BBL-42)" : "Public tim"} • Traži: ${predmet || "Nije izabrano"}`;
      document.getElementById("team-card-title").textContent = imeTima;
      document.getElementById("team-card-desc").textContent = opis;
      document.getElementById("home-team-mini-title").textContent = imeTima;
      document.getElementById("home-team-mini-desc").textContent = opis;
      teamModal.hidden = true;
    });
  
    document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) backdrop.hidden = true;
      });
    });
  
    // Prikaz Guest vs User koristeći njihov trenutniKorisnik() iz auth.js
    const guestBox = document.querySelector(".guest-welcome");
    const userBox = document.querySelector(".user-home");
  
    try {
      const user = typeof trenutniKorisnik === "function" ? await trenutniKorisnik() : null;
      if (guestBox) guestBox.hidden = !!user;
      if (userBox) userBox.hidden = !user;
  
      if (user) {
        const m = user.user_metadata || {};
        const ime = m.ime || user.email.split("@")[0];
        const jeMentor = (m.uloga || "").toLowerCase() === "mentor";
  
        document.getElementById("welcome-title").textContent = `Zdravo, ${ime.split(" ")[0]}!`;
        document.getElementById("home-user-name").textContent = ime;
        document.getElementById("role-pill").textContent = jeMentor ? "Mentor" : "Student";
  
        // Provera nepročitanih obaveštenja iz njihove tabele "obavestenje" za tačkicu na zvoncu
        const { count } = await db
          .from("obavestenje")
          .select("*", { count: "exact", head: true })
          .eq("korisnik_id", user.id)
          .eq("procitano", false);
  
        const notifDot = document.getElementById("home-notif-dot");
        if (notifDot) notifDot.hidden = !(count && count > 0);
  
        if (jeMentor) {
          document.getElementById("lessons-title").textContent = "Predmeti koje predajem";
          document.getElementById("home-user-desc").textContent = "Mentorski profil, opis i predavanja.";
          const miniTeam = document.getElementById("home-team-mini");
          if (miniTeam) miniTeam.hidden = true;
          document.getElementById("team-card-title").textContent = "Pronađi studente i timove";
          document.getElementById("team-card-desc").textContent = "Pretraži studente kojima treba pomoć iz tvojih predmeta.";
          document.getElementById("team-action-card").onclick = () => location.href = "search.html";
        }
      }
    } catch (err) {
      console.error("Greška pri učitavanju korisnika:", err);
      if (guestBox) guestBox.hidden = false;
      if (userBox) userBox.hidden = true;
    }
  });