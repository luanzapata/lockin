// Monta o app do celular (decisão 106) na pasta dist-celular/: as telas de web/, o motor empacotado para o
// navegador (motor.js), o SQLite em WebAssembly e as tabelas de alimentos. Uso: npm run celular
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const destino = `${raiz}dist-celular/`;
rmSync(destino, { recursive: true, force: true });
mkdirSync(`${destino}dados`, { recursive: true });

// 1. As telas, iguais às do PC.
cpSync(`${raiz}web`, destino, { recursive: true });

// 2. O motor para o navegador. node:sqlite vira o adaptador do sql.js; o resto de node:* vira o "node falso".
const trocaNode = {
  name: "node-no-celular",
  setup(b) {
    b.onResolve({ filter: /^node:sqlite$/ }, () => ({ path: `${raiz}celular/sqlite.ts` }));
    b.onResolve({ filter: /^node:(fs|fs\/promises|path|url)$/ }, () => ({ path: `${raiz}celular/node-falso.ts` }));
  },
};
await build({
  entryPoints: [`${raiz}celular/principal.ts`],
  outfile: `${destino}motor.js`,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  sourcemap: false,
  plugins: [trocaNode],
  logLevel: "warning",
});

// 3. O SQLite em WebAssembly.
cpSync(`${raiz}node_modules/sql.js/dist/sql-wasm-browser.wasm`, `${destino}sql-wasm-browser.wasm`);

// 4. As tabelas de alimentos (geradas por npm run taco e npm run pof).
for (const t of ["taco.json", "pof.json"]) {
  if (existsSync(`${raiz}dados/${t}`)) cpSync(`${raiz}dados/${t}`, `${destino}dados/${t}`);
  else console.warn(`Aviso: dados/${t} não existe; o app do celular fica sem essa tabela.`);
}

// 5. A página carrega o motor antes das telas.
const indice = readFileSync(`${destino}index.html`, "utf8");
const marca = '<script type="module" src="app.js"></script>';
if (!indice.includes(marca)) throw new Error("index.html mudou: não achei o script das telas.");
writeFileSync(`${destino}index.html`, indice.replace(marca, `<script type="module" src="motor.js"></script>\n  ${marca}`));

// 6. Tudo o que o app precisa para abrir sem internet já na primeira visita (decisão 130).
const extras = ["motor.js", "sql-wasm-browser.wasm", "dados/taco.json", "dados/pof.json"].filter((f) => existsSync(`${destino}${f}`));
const sw = readFileSync(`${destino}sw.js`, "utf8");
const lista = "const TELAS = [";
if (!sw.includes(lista)) throw new Error("sw.js mudou: não achei a lista de telas.");
writeFileSync(`${destino}sw.js`, sw.replace(lista, `${lista}\n  ${extras.map((f) => JSON.stringify(f)).join(", ")},`));

console.log("App do celular montado em dist-celular/.");
