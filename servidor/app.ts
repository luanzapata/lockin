/**
 * Servidor local do Lock IN (SPEC decisão 33): só atende o próprio computador.
 * Entrega as telas (pasta `web/`) e as operações do app em `/api/...`.
 * Não calcula nada: chama os serviços e o motor, que continuam sem saber que existe uma tela.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Banco } from "../db/conexao";
import { obterPerfil } from "../db/usuarios";

export const PASTA_WEB = resolve(dirname(fileURLToPath(import.meta.url)), "..", "web");

const TIPOS: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const HOSTS_ACEITOS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface OpcoesServidor {
  db: Banco;
  usuarioId: number;
  pastaWeb?: string;
}

/** Erro com código HTTP e mensagem em português, mostrada na tela. */
export class ErroHttp extends Error {
  readonly status: number;
  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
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

/** Estado geral, usado pela tela para decidir o que mostrar ao abrir. */
export function estadoDoApp(db: Banco, usuarioId: number) {
  const perfil = obterPerfil(db, usuarioId);
  return {
    etapaCadastro: perfil.etapaCadastro,
    cadastroConcluido: perfil.etapaCadastro === "concluido",
  };
}

async function atender(req: IncomingMessage, res: ServerResponse, o: OpcoesServidor): Promise<void> {
  if (!hostLocal(req)) throw new ErroHttp(403, "O Lock IN só atende este computador.");
  const metodo = req.method ?? "GET";
  const url = new URL(req.url ?? "/", "http://localhost");

  if (url.pathname.startsWith("/api/")) {
    if (url.pathname === "/api/estado" && metodo === "GET") return enviarJson(res, 200, estadoDoApp(o.db, o.usuarioId));
    throw new ErroHttp(404, "Operação não encontrada.");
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
      enviarJson(res, 500, { erro: "Algo deu errado no app. Detalhes na janela do Lock IN." });
    });
  });
}
