// Monta a skill do lockin para a Agensi: empacota o motor num único script (scripts/lockin.mjs) e gera
// skill-agensi/lockin-skill.zip com SKILL.md, LICENSE.md e o script. Uso: node skill-agensi/montar.mjs
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const aqui = fileURLToPath(new URL(".", import.meta.url));
const raiz = fileURLToPath(new URL("..", import.meta.url));
const pacote = `${aqui}pacote/lockin`;

// As tabelas de alimentos ficam fora do git (npm run taco e npm run pof as geram). A skill leva as duas embutidas.
const tacoArq = `${raiz}dados/taco.json`;
const pofArq = `${raiz}dados/pof.json`;
if (!existsSync(tacoArq)) {
  console.error("Falta dados/taco.json. Rode: npm run taco");
  process.exit(1);
}
if (!existsSync(pofArq)) console.warn("Aviso: sem dados/pof.json, os pratos prontos do IBGE ficam de fora. Rode: npm run pof");
const alimentosVirtuais = {
  name: "lockin-alimentos",
  setup(b) {
    b.onResolve({ filter: /^lockin:alimentos$/ }, () => ({ path: "lockin:alimentos", namespace: "lockin" }));
    b.onLoad({ filter: /.*/, namespace: "lockin" }, () => ({
      contents: `export const taco = ${readFileSync(tacoArq, "utf8")};\n` +
        `export const pof = ${existsSync(pofArq) ? readFileSync(pofArq, "utf8") : "null"};\n`,
      loader: "js",
    }));
  },
};

await build({
  plugins: [alimentosVirtuais],
  entryPoints: [`${aqui}fonte/cli.ts`],
  outfile: `${pacote}/scripts/lockin.mjs`,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  logLevel: "warning",
});

const zip = `${aqui}lockin-skill.zip`;
rmSync(zip, { force: true });
if (process.platform === "win32") {
  // Compress-Archive do PowerShell 5.1 grava "lockin\SKILL.md" com barra invertida, que quebra no Linux.
  // Aqui cada arquivo entra com "/".
  const ps = `
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $base = (Resolve-Path '${aqui}pacote').Path
    $z = [IO.Compression.ZipFile]::Open('${zip}', 'Create')
    Get-ChildItem -Recurse -File '${pacote}' | ForEach-Object {
      $nome = $_.FullName.Substring($base.Length + 1).Replace('\\', '/')
      [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z, $_.FullName, $nome)
    }
    $z.Dispose()`;
  execFileSync("powershell", ["-NoProfile", "-Command", ps]);
} else {
  execFileSync("zip", ["-r", zip, "lockin"], { cwd: `${aqui}pacote` });
}
console.log(`Skill montada em ${zip}`);
