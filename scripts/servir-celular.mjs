// Serve a pasta dist-celular/ para testar o app do celular no navegador (só este computador).
// Uso: npm run celular:servir  (porta 4395, ou LOCKIN_PORTA_CELULAR)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const pasta = resolve(fileURLToPath(new URL("../dist-celular", import.meta.url)));
const porta = Number(process.env.LOCKIN_PORTA_CELULAR ?? 4395);
const tipos = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
};

createServer(async (req, res) => {
  let caminho = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
  if (caminho.endsWith("/")) caminho += "index.html";
  const arquivo = resolve(pasta, "." + caminho);
  if (!arquivo.startsWith(pasta + sep)) return res.writeHead(404).end();
  try {
    const corpo = await readFile(arquivo);
    res.writeHead(200, { "Content-Type": tipos[extname(arquivo)] ?? "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(corpo);
  } catch {
    res.writeHead(404).end("Não encontrado");
  }
}).listen(porta, "127.0.0.1", () => console.log(`App do celular em http://localhost:${porta}`));
