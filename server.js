const express = require("express");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 3000; // drugi port: PORT=3001 npm start

// Servira sajt iz foldera "public"
app.use(express.static(path.join(__dirname, "public")));

// Test ruta
app.get("/api/test", (req, res) => {
  res.json({ status: "OK", poruka: "MentorMatch Express server radi!" });
});

module.exports = app;

if (require.main === module) {
  // .jsx stranice se prevode same pri pokretanju i posle svake izmene (scripts/build.js)
  require("./scripts/build")
    .napravi({ prati: true, logLevel: "warning" })
    .catch((err) => console.error("Prevođenje .jsx nije uspelo:", err.message))
    .finally(() => {
      // Express 5 poziva ovu funkciju i kad pokretanje NE uspe (npr. port je zauzet)
      app.listen(PORT, (err) => {
        if (err) {
          console.error(err.code === "EADDRINUSE"
            ? `Port ${PORT} je zauzet - server je verovatno već pokrenut. Ugasi ga ili pokreni na drugom portu: PORT=3001 npm start`
            : `Server nije pokrenut: ${err.message}`);
          process.exit(1);
        }
        console.log(`Server je pokrenut na: http://localhost:${PORT}`);
      });
    });
}
