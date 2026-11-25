// Cria (ou atualiza) o atalho "lockin" na área de trabalho do Windows (e apaga o antigo "Lock IN", se existir).
// Uso: npm run atalho
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "win32") {
  console.log("O atalho automático só existe no Windows. Use `npm start` para abrir o app.");
  process.exit(0);
}

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const alvo = resolve(raiz, "Abrir lockin.cmd");
const aspas = (s) => "'" + s.replace(/'/g, "''") + "'";

// WindowStyle 7 = abre a janela já minimizada.
const comando = [
  "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
  "$desktop = [Environment]::GetFolderPath('Desktop')",
  "$antigo = Join-Path $desktop 'Lock IN.lnk'",
  "if (Test-Path -LiteralPath $antigo) { Remove-Item -LiteralPath $antigo }",
  "$caminho = Join-Path $desktop 'lockin.lnk'",
  "$atalho = (New-Object -ComObject WScript.Shell).CreateShortcut($caminho)",
  `$atalho.TargetPath = ${aspas(alvo)}`,
  `$atalho.WorkingDirectory = ${aspas(raiz)}`,
  "$atalho.WindowStyle = 7",
  "$atalho.Description = 'Abrir o lockin'",
  "$atalho.IconLocation = \"$env:SystemRoot\\System32\\imageres.dll,-1029\"",
  "$atalho.Save()",
  "Write-Output $caminho",
].join("; ");

const caminho = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", comando], { encoding: "utf8" }).trim();
console.log(`Atalho criado: ${caminho}`);
console.log("Dê dois cliques nele para abrir o lockin.");
