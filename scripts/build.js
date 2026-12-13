// ===== PREVOĐENJE .jsx =====
// Prevodi public/*.jsx u public/dist/*.js (JSX -> običan JavaScript), da browser ne mora da
// preuzima Babel (2,25 MB) i prevodi stranicu pri svakom otvaranju.
//
// Ne treba ga pokretati ručno: server.js ga pokreće sam i prati izmene .jsx fajlova.
// Ručno (npr. za statički hosting): npm run build

const fs = require("fs");
const path = require("path");

const pub = path.join(__dirname, "..", "public");

function opcije(logLevel) {
  return {
    entryPoints: fs.readdirSync(pub).filter((f) => f.endsWith(".jsx")).map((f) => path.join(pub, f)),
    outdir: path.join(pub, "dist"),
    loader: { ".jsx": "jsx" },
    jsx: "transform",            // <div> -> React.createElement("div")
    target: "es2019",
    minify: true,
    sourcemap: true,             // greške u konzoli pokazuju red iz .jsx fajla
    logLevel
    // bez "bundle" i "format": fajlovi ostaju obične skripte koje dele globalne
    // promenljive sa auth.js i opcije.js, isto kao ranije sa Babelom
  };
}

// prati = true: posle prvog prevođenja nastavlja da prevodi svaku izmenu .jsx fajla
async function napravi({ prati = false, logLevel = "info" } = {}) {
  let esbuild;
  try {
    esbuild = require("esbuild");
  } catch {
    console.warn("esbuild nije instaliran (pokreni npm install) - koriste se već prevedeni fajlovi iz public/dist.");
    return;
  }
  if (!prati) return esbuild.build(opcije(logLevel));
  const ctx = await esbuild.context(opcije(logLevel));
  await ctx.rebuild();
  await ctx.watch();
  return ctx;
}

module.exports = { napravi };

if (require.main === module) {
  napravi().catch(() => process.exit(1));
}
