const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// Servira tvoj sajt iz foldera "public"
app.use(express.static(path.join(__dirname, "public")));

// Test ruta
app.get("/api/test", (req, res) => {
  res.json({ status: "OK", poruka: "MentorMatch Express server radi!" });
});

app.listen(PORT, () => {
  console.log(`Server je pokrenut na: http://localhost:${PORT}`);
});