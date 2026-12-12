// ===== SUPABASE: drug ovde pravi konekciju (URL i anon ključ) =====

function isLoggedIn() {
  // SUPABASE: ovde proveriti da li postoji sesija (getSession)
  return localStorage.getItem("loggedIn") === "yes";
}

function login(email, password) {
  // SUPABASE: ovde ide signInWithPassword
  localStorage.setItem("loggedIn", "yes");
  location.href = "account.html";
}

function signUp(email, password) {
  // SUPABASE: ovde ide signUp
  localStorage.setItem("loggedIn", "yes");
  location.href = "account.html";
}

function logout() {
  // SUPABASE: ovde ide signOut
  localStorage.removeItem("loggedIn");
  location.href = "index.html";
}

// Prikazuje i sakriva delove stranice
document.querySelectorAll(".guest").forEach(el => el.hidden = isLoggedIn());
document.querySelectorAll(".user").forEach(el => el.hidden = !isLoggedIn());

// Login i sign up forme
function handleForm(id, action) {
  const form = document.getElementById(id);
  if (!form) return;
  form.addEventListener("submit", e => {
    e.preventDefault();
    action(form.email.value, form.password.value);
  });
}
handleForm("login-form", login);
handleForm("signup-form", signUp);