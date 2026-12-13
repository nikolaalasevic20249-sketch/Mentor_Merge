// ===== AUTOMATSKI TESTOVI =====
// Pokretanje: npm test  (prvo se prevode .jsx stranice, pa ovi testovi)
// Koristi samo ugrađeni Node test runner, bez dodatnih paketa.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const http = require("http");

const pub = path.join(__dirname, "..", "public");
const app = require("../server");

let server, port;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  port = server.address().port;
});
test.after(() => server.close());

const status = (putanja) => new Promise((resolve, reject) => {
  http.get({ host: "127.0.0.1", port, path: putanja }, (res) => { res.resume(); resolve(res.statusCode); })
    .on("error", reject);
});

const stranice = fs.readdirSync(pub).filter((f) => f.endsWith(".html"));
const html = (s) => fs.readFileSync(path.join(pub, s), "utf8");

test("server se učitava bez paketa koji nisu instalirani", () => {
  const paket = require("../package.json");
  for (const ime of Object.keys(paket.dependencies)) {
    assert.doesNotThrow(() => require.resolve(ime), `${ime} nije instaliran - pokreni npm install`);
  }
});

test("svaka stranica se otvara (200)", async () => {
  for (const s of stranice) assert.equal(await status("/" + s), 200, s);
});

test("svaki lokalni .js/.css koji stranica učitava postoji", async () => {
  for (const s of stranice) {
    const linkovi = [...html(s).matchAll(/(?:src|href)="([^"#?]+\.(?:js|css))"/g)]
      .map((m) => m[1]).filter((l) => !/^https?:/.test(l));
    for (const l of linkovi) assert.equal(await status("/" + l), 200, `${s} -> ${l}`);
  }
});

test("stranice ne učitavaju Babel, a biblioteke imaju tačnu verziju", () => {
  for (const s of stranice) {
    const h = html(s);
    assert.doesNotMatch(h, /babel/i, `${s} još učitava Babel`);
    for (const [, url] of h.matchAll(/src="(https?:\/\/[^"]+)"/g)) {
      assert.match(url, /@\d+\.\d+\.\d+/, `${s}: ${url} nema tačnu verziju`);
    }
  }
});

test("svaki .jsx je preveden u dist/*.js i to je ispravan JavaScript", () => {
  for (const f of fs.readdirSync(pub).filter((x) => x.endsWith(".jsx"))) {
    const izlaz = path.join(pub, "dist", f.replace(/\.jsx$/, ".js"));
    assert.ok(fs.existsSync(izlaz), `nema ${izlaz}`);
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(izlaz, "utf8"), { filename: izlaz }), f);
  }
});

test("obični skriptovi su ispravan JavaScript", () => {
  for (const f of ["auth.js", "opcije.js", "inbox.js"]) {
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.join(pub, f), "utf8")), f);
  }
});

test("Pretraga: upiti pri otvaranju idu odjednom, a posle lajka se ne učitava cela lista", () => {
  const src = fs.readFileSync(path.join(pub, "search.jsx"), "utf8");
  const telo = src.slice(src.indexOf("const osveziListu"), src.indexOf("useEffect(() => {\n    osveziListu();"));
  assert.match(telo, /Promise\.all\(\[/, "osveziListu treba da šalje upite odjednom");
  assert.doesNotMatch(telo, /select\("\*"\)/, "osveziListu ne treba da traži sve kolone");
  const prihvati = src.slice(src.indexOf("async function prihvatiOsobu"), src.indexOf("function odbijOsobu"));
  assert.doesNotMatch(prihvati, /osveziListu\(\)/, "posle lajka treba osveziStanje, ne osveziListu");
});
