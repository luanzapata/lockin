/**
 * Servidor local do Lock IN (SPEC decisão 33): só atende o próprio computador.
 * Entrega as telas (pasta `web/`) e as operações do app em `/api/...`.
 * Não calcula nada: chama os serviços e o motor, que continuam sem saber que existe uma tela.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { ErroMotor } from "../engine/erros";
import type { Banco } from "../db/conexao";
import { obterPerfil } from "../db/usuarios";
import * as cadastro from "../servicos/fluxoCadastro";
import * as dia from "../servicos/registroDia";
import * as resumos from "../servicos/resumos";
import { type BaseTaco, buscarAlimentos, porcaoTaco } from "../servicos/taco";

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
  /** Relógio (os testes fixam a data). */
  agora?: () => Date;
  /** Tabela TACO carregada (null se ainda não foi importada com `npm run taco`). */
  taco?: BaseTaco | null;
}

function exigirTaco(o: OpcoesServidor) {
  if (!o.taco) throw new ErroHttp(404, "A tabela TACO não está instalada neste computador. Rode: npm run taco");
  return o.taco.alimentos;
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

type Rota = (o: OpcoesServidor, corpo: Record<string, unknown>, hoje: string, url: URL) => unknown;

/** Operações do app. A chave é "MÉTODO /caminho". */
const ROTAS: Record<string, Rota> = {
  "GET /api/estado": (o) => estadoDoApp(o.db, o.usuarioId),

  // Cadastro em etapas (SPEC 3)
  "GET /api/cadastro": (o, _c, hoje) => cadastro.estadoDoCadastro(o.db, o.usuarioId, hoje),
  "POST /api/cadastro/corpo": (o, c, hoje) => cadastro.salvarCorpo(o.db, o.usuarioId, c as unknown as cadastro.EntradaCorpo, hoje),
  "POST /api/cadastro/triagem": (o, c, hoje) => cadastro.responderTriagem(o.db, o.usuarioId, c as unknown as cadastro.EntradaTriagem, hoje),
  "POST /api/cadastro/meta/previa": (o, c, hoje) => cadastro.previaMeta(o.db, o.usuarioId, c, hoje),
  "POST /api/cadastro/meta": (o, c, hoje) => cadastro.guardarRascunhoMeta(o.db, o.usuarioId, c, hoje),
  "POST /api/cadastro/rotina": (o, c) => cadastro.salvarRotinaDoCadastro(o.db, o.usuarioId, c.tipo, c.blocos),
  "POST /api/cadastro/dias": (o, c) => cadastro.salvarDiasDoCadastro(o.db, o.usuarioId, c.tipos),
  "POST /api/cadastro/variante": (_o, c) => cadastro.varianteDoTreino(c.grupo, c.esforco),
  "POST /api/cadastro/treinos": (o, c) => ({ id: cadastro.adicionarTreinoDoCadastro(o.db, o.usuarioId, c) }),
  "POST /api/cadastro/treinos/remover": (o, c) => cadastro.removerTreino(o.db, o.usuarioId, c.id),
  "POST /api/cadastro/alimentacao": (o, c) => cadastro.salvarPlanoDoDia(o.db, o.usuarioId, c.tipo, c.refeicoes, o.taco?.alimentos ?? null),
  "POST /api/cadastro/dieta/propor": (o, c, hoje) => cadastro.proporDieta(o.db, o.usuarioId, c, hoje, o.taco?.alimentos ?? null),
  "POST /api/cadastro/preferencias": (o, c, hoje) => cadastro.salvarPreferenciasDoCadastro(o.db, o.usuarioId, c, hoje),
  "POST /api/cadastro/etapa": (o, c, hoje) => ({ proxima: cadastro.concluirEtapa(o.db, o.usuarioId, c.etapa as never, hoje) }),
  "GET /api/cadastro/revisao": (o, _c, hoje) => cadastro.revisaoDoCadastro(o.db, o.usuarioId, hoje),
  "POST /api/cadastro/concluir": (o, _c, hoje) => cadastro.concluirCadastro(o.db, o.usuarioId, hoje),

  // Dia a dia (SPEC 6)
  "GET /api/painel": (o, _c, hoje) => dia.painel(o.db, o.usuarioId, hoje),
  "GET /api/dia": (o, _c, hoje, url) => dia.detalhesDoDia(o.db, o.usuarioId, url.searchParams.get("data") ?? hoje, hoje),
  "POST /api/dia/segui": (o, c, hoje) => dia.registrarSeguiOPlano(o.db, o.usuarioId, c.data ?? hoje, hoje),
  "POST /api/dia/algo-mudou": (o, c, hoje) => dia.registrarAlgoMudou(o.db, o.usuarioId, c.data ?? hoje, c.oQueMudou, hoje),
  "POST /api/dia/detalhes": (o, c, hoje) => dia.salvarDetalhesDoDia(o.db, o.usuarioId, c.data, c, hoje, o.taco?.alimentos ?? null),
  "POST /api/dia/confirmar-ingestao": (o, c, hoje) => dia.confirmarIngestaoBaixa(o.db, o.usuarioId, c.data, hoje),
  "POST /api/peso": (o, c, hoje) => dia.registrarPesoDoDia(o.db, o.usuarioId, c.kg, c.data, hoje),
  "POST /api/variante": (_o, c) => cadastro.varianteDoTreino(c.grupo, c.esforco),
  "GET /api/catalogo": (o, _c, hoje) => cadastro.estadoDoCadastro(o.db, o.usuarioId, hoje).catalogo,

  // Resumos (SPEC 6.6)
  "GET /api/resumo/dia": (o, _c, hoje, url) => resumos.resumoDiario(o.db, o.usuarioId, url.searchParams.get("data") ?? hoje, hoje),
  "GET /api/resumo/semana": (o, _c, hoje, url) => resumos.resumoSemanal(o.db, o.usuarioId, url.searchParams.get("data") ?? hoje, hoje),
  "GET /api/resumo/mes": (o, _c, hoje, url) => resumos.resumoMensal(o.db, o.usuarioId, url.searchParams.get("mes") ?? hoje.slice(0, 7), hoje),

  // Base nutricional TACO (decisão 28)
  "GET /api/alimentos": (o, _c, _h, url) => ({
    instalada: Boolean(o.taco),
    fonte: o.taco?.fonte ?? null,
    alimentos: o.taco ? buscarAlimentos(o.taco.alimentos, url.searchParams.get("q") ?? "") : [],
  }),
  "POST /api/alimentos/porcao": (o, c) => {
    const r = porcaoTaco(exigirTaco(o), c.id, c.quantidade);
    return { id: r.alimento.id, nome: r.alimento.nome, quantidade: c.quantidade, unidade: "g", kcal: r.kcal };
  },
};

/** "Hoje" no fuso do usuário (SPEC 3.7). */
function hojeDoUsuario(o: OpcoesServidor): string {
  return cadastro.hojeNoFuso(obterPerfil(o.db, o.usuarioId).fuso, o.agora?.() ?? new Date());
}

async function atender(req: IncomingMessage, res: ServerResponse, o: OpcoesServidor): Promise<void> {
  if (!hostLocal(req)) throw new ErroHttp(403, "O Lock IN só atende este computador.");
  const metodo = req.method ?? "GET";
  const url = new URL(req.url ?? "/", "http://localhost");

  if (url.pathname.startsWith("/api/")) {
    const rota = ROTAS[`${metodo} ${url.pathname}`];
    if (!rota) throw new ErroHttp(404, "Operação não encontrada.");
    if (metodo === "POST" && !String(req.headers["content-type"] ?? "").startsWith("application/json")) {
      throw new ErroHttp(415, "Envie os dados em JSON.");
    }
    const corpo = metodo === "POST" ? await lerJson(req) : {};
    try {
      const resultado = rota(o, corpo, hojeDoUsuario(o), url);
      return enviarJson(res, 200, resultado ?? { ok: true });
    } catch (e) {
      if (e instanceof ErroMotor) return enviarJson(res, 400, { erro: e.message, codigo: e.codigo, detalhes: e.detalhes });
      throw e;
    }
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
