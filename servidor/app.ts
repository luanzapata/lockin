/**
 * Servidor local do lockin (SPEC decisão 33): só atende o próprio computador.
 * Entrega as telas (pasta `web/`) e as operações do app em `/api/...`.
 * Não calcula nada: chama os serviços e o motor, que continuam sem saber que existe uma tela.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import * as fotos from "../servicos/fotos";
import { type ArmazemFotos, ErroHttp, executarRota, type OpcoesApp } from "./rotas";

export { ErroHttp, estadoDoApp } from "./rotas";

export const PASTA_WEB = resolve(dirname(fileURLToPath(import.meta.url)), "..", "web");

const TIPOS: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

const HOSTS_ACEITOS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface OpcoesServidor extends Omit<OpcoesApp, "fotos" | "aposZerar"> {
  pastaWeb?: string;
  /** Pasta das fotos de referência do objetivo (decisão 47); fica ao lado do banco, fora do git. */
  pastaFotos?: string;
}

function exigirPastaFotos(o: OpcoesServidor): string {
  if (!o.pastaFotos) throw new ErroHttp(404, "As fotos não estão disponíveis neste modo.");
  return o.pastaFotos;
}

/** No PC, as fotos ficam numa pasta ao lado do banco. */
function fotosNaPasta(o: OpcoesServidor): ArmazemFotos | undefined {
  const pasta = o.pastaFotos;
  if (!pasta) return undefined;
  return {
    salvar: (tipo, dataUrl, hoje) => fotos.salvarFoto(o.db, o.usuarioId, pasta, tipo, dataUrl, hoje),
    remover: (id) => fotos.removerFoto(o.db, o.usuarioId, pasta, id),
  };
}

function enviarJson(res: ServerResponse, status: number, corpo: unknown): void {
  res.writeHead(status, { "Content-Type": TIPOS[".json"], "Cache-Control": "no-store" });
  res.end(JSON.stringify(corpo));
}

/** Aceita só pedidos feitos ao próprio computador (evita que um site externo converse com o app). */
function hostLocal(req: IncomingMessage): boolean {
  const host = req.headers.host ?? "";
  const nome = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0]!;
  return HOSTS_ACEITOS.has(nome);
}

async function servirArquivo(res: ServerResponse, pastaWeb: string, caminhoUrl: string, metodo: string): Promise<void> {
  let caminho: string;
  try {
    caminho = decodeURIComponent(caminhoUrl);
  } catch {
    throw new ErroHttp(400, "Endereço inválido.");
  }
  if (caminho === "/" || caminho === "") caminho = "/index.html";
  const arquivo = resolve(pastaWeb, "." + caminho);
  if (arquivo !== pastaWeb && !arquivo.startsWith(pastaWeb + sep)) throw new ErroHttp(404, "Página não encontrada.");
  let conteudo: Buffer;
  try {
    conteudo = await readFile(arquivo);
  } catch {
    throw new ErroHttp(404, "Página não encontrada.");
  }
  res.writeHead(200, {
    "Content-Type": TIPOS[extname(arquivo).toLowerCase()] ?? "application/octet-stream",
    "Cache-Control": "no-cache",
  });
  res.end(metodo === "HEAD" ? undefined : conteudo);
}

const LIMITE_CORPO_BYTES = 1_000_000;

async function lerJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const partes: Buffer[] = [];
  let total = 0;
  for await (const parte of req) {
    total += (parte as Buffer).length;
    if (total > LIMITE_CORPO_BYTES) throw new ErroHttp(413, "Dados grandes demais.");
    partes.push(parte as Buffer);
  }
  if (total === 0) return {};
  try {
    const v = JSON.parse(Buffer.concat(partes).toString("utf8"));
    if (v === null || typeof v !== "object" || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new ErroHttp(400, "Dados em formato inválido.");
  }
}

async function atender(req: IncomingMessage, res: ServerResponse, o: OpcoesServidor): Promise<void> {
  if (!hostLocal(req)) throw new ErroHttp(403, "O lockin só atende este computador.");
  const metodo = req.method ?? "GET";
  const url = new URL(req.url ?? "/", "http://localhost");

  // A foto em si (imagem, não JSON): GET /api/fotos/123
  const foto = /^\/api\/fotos\/(\d+)$/.exec(url.pathname);
  if (foto && metodo === "GET") {
    const caminho = fotos.caminhoDaFoto(o.db, o.usuarioId, exigirPastaFotos(o), Number(foto[1]));
    if (!caminho) throw new ErroHttp(404, "Foto não encontrada.");
    let conteudo: Buffer;
    try {
      conteudo = await readFile(caminho);
    } catch {
      throw new ErroHttp(404, "Foto não encontrada.");
    }
    res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" });
    return void res.end(conteudo);
  }

  if (url.pathname.startsWith("/api/")) {
    if (metodo === "POST" && !String(req.headers["content-type"] ?? "").startsWith("application/json")) {
      throw new ErroHttp(415, "Envie os dados em JSON.");
    }
    const corpo = metodo === "POST" ? await lerJson(req) : {};
    const fotosPc = fotosNaPasta(o);
    const r = executarRota({ ...o, ...(fotosPc ? { fotos: fotosPc } : {}) }, metodo, url, corpo);
    return enviarJson(res, r.status, r.corpo);
  }

  if (metodo !== "GET" && metodo !== "HEAD") throw new ErroHttp(405, "Operação não permitida.");
  return servirArquivo(res, o.pastaWeb ?? PASTA_WEB, url.pathname, metodo);
}

export function criarServidor(o: OpcoesServidor): Server {
  return createServer((req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    atender(req, res, o).catch((e: unknown) => {
      if (res.headersSent) return res.end();
      if (e instanceof ErroHttp) return enviarJson(res, e.status, { erro: e.message });
      console.error(e);
      enviarJson(res, 500, { erro: "Algo deu errado no app. Detalhes na janela do lockin." });
    });
  });
}
