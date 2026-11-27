/**
 * Servidor local do lockin (SPEC decisão 33): só atende o próprio computador.
 * Entrega as telas (pasta `web/`) e as operações do app em `/api/...`.
 * Não calcula nada: chama os serviços e o motor, que continuam sem saber que existe uma tela.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { macrosDaPorcao } from "../engine/alimentos";
import { ErroMotor } from "../engine/erros";
import type { Banco } from "../db/conexao";
import { obterPerfil } from "../db/usuarios";
import * as cadastro from "../servicos/fluxoCadastro";
import * as dia from "../servicos/registroDia";
import * as resumos from "../servicos/resumos";
import * as cargas from "../servicos/cargas";
import * as fotos from "../servicos/fotos";
import * as semanaPassada from "../servicos/semanaPassada";
import * as zerar from "../servicos/zerar";
import { type BaseTaco, buscarAlimentos, porcaoTaco } from "../servicos/taco";
import * as proprios from "../servicos/alimentosProprios";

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
  /** Pasta das fotos de referência do objetivo (decisão 47); fica ao lado do banco, fora do git. */
  pastaFotos?: string;
  /** Pasta onde fica a cópia do banco antes de zerar (decisão 83); null no banco de teste em memória. */
  pastaCopias?: string | null;
}

function exigirPastaFotos(o: OpcoesServidor): string {
  if (!o.pastaFotos) throw new ErroHttp(404, "As fotos não estão disponíveis neste modo.");
  return o.pastaFotos;
}

/** TACO e IBGE (se instalados) com os alimentos da própria pessoa (decisão 97). */
function alimentos(o: OpcoesServidor) {
  return proprios.baseComProprios(o.db, o.usuarioId, o.taco?.alimentos ?? null);
}

function exigirTaco(o: OpcoesServidor) {
  const base = alimentos(o);
  if (!base) throw new ErroHttp(404, "A tabela de alimentos não está instalada neste computador. Rode: npm run taco (e npm run pof)");
  return base;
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
  "GET /api/cadastro": (o, _c, hoje) => cadastro.estadoDoCadastro(o.db, o.usuarioId, hoje, undefined, undefined, undefined, undefined, alimentos(o)),
  "POST /api/cadastro/corpo": (o, c, hoje) => cadastro.salvarCorpo(o.db, o.usuarioId, c as unknown as cadastro.EntradaCorpo, hoje),
  "POST /api/cadastro/triagem": (o, c, hoje) => cadastro.responderTriagem(o.db, o.usuarioId, c as unknown as cadastro.EntradaTriagem, hoje),
  "POST /api/cadastro/meta/previa": (o, c, hoje) => cadastro.previaMeta(o.db, o.usuarioId, c, hoje),
  "POST /api/cadastro/objetivo/sugerir": (o, c, hoje) => cadastro.sugerirObjetivoDoCadastro(o.db, o.usuarioId, c, hoje),
  "POST /api/cadastro/meta": (o, c, hoje) => cadastro.guardarRascunhoMeta(o.db, o.usuarioId, c, hoje),
  "POST /api/cadastro/rotina/perguntas": (o, c, hoje) => cadastro.salvarRotinaPorPerguntas(o.db, o.usuarioId, c, hoje),
  "POST /api/cadastro/rotina": (o, c) => cadastro.salvarRotinaDoCadastro(o.db, o.usuarioId, c.tipo, c.blocos),
  "POST /api/cadastro/dias": (o, c) => cadastro.salvarDiasDoCadastro(o.db, o.usuarioId, c.tipos),
  "POST /api/cadastro/variante": (_o, c) => cadastro.varianteDoTreino(c.grupo, c.esforco),
  "POST /api/cadastro/treinos": (o, c) => ({ id: cadastro.adicionarTreinoDoCadastro(o.db, o.usuarioId, c) }),
  "POST /api/cadastro/treinos/remover": (o, c) => cadastro.removerTreino(o.db, o.usuarioId, c.id),
  "POST /api/cadastro/alimentacao": (o, c) => cadastro.salvarPlanoDoDia(o.db, o.usuarioId, c.tipo, c.refeicoes, alimentos(o)),
  "POST /api/cadastro/treino/propor": (o, c) => cadastro.proporTreino(o.db, o.usuarioId, c),
  "POST /api/cadastro/treino/modelo": (_o, c) => cadastro.modeloDeFichaDoCadastro(c),
  "POST /api/cadastro/treino/ficha": (o, c) => cadastro.salvarFichaPropria(o.db, o.usuarioId, c),
  "POST /api/cadastro/treino/salvar": (o, c) => cadastro.salvarTreinoMontado(o.db, o.usuarioId, c),
  "GET /api/cadastro/balanco": (o, _c, hoje) => cadastro.balancoDoPlano(o.db, o.usuarioId, hoje),
  // Progressão de carga (decisão 76)
  "GET /api/cargas": (o, _c, hoje, url) => cargas.cargasDoTreino(o.db, o.usuarioId, Number(url.searchParams.get("treino")), url.searchParams.get("data") ?? hoje),
  "POST /api/cargas": (o, c, hoje) => cargas.registrarCargas(o.db, o.usuarioId, c, hoje),

  // Perfil (decisões 68 e 69)
  "GET /api/perfil": (o, _c, hoje) => cadastro.perfilDoUsuario(o.db, o.usuarioId, hoje),
  "POST /api/perfil/meta": (o, c, hoje) => cadastro.mudarMeta(o.db, o.usuarioId, c, hoje),
  "POST /api/dieta/ajustar-a-meta": (o, _c, hoje) => cadastro.ajustarCardapioAMeta(o.db, o.usuarioId, hoje, alimentos(o)),
  "POST /api/cadastro/dieta/propor": (o, c, hoje) => cadastro.proporDieta(o.db, o.usuarioId, c, hoje, alimentos(o)),
  "POST /api/cadastro/preferencias": (o, c, hoje) => cadastro.salvarPreferenciasDoCadastro(o.db, o.usuarioId, c, hoje),
  "POST /api/cadastro/etapa": (o, c, hoje) => ({ proxima: cadastro.concluirEtapa(o.db, o.usuarioId, c.etapa as never, hoje) }),
  "GET /api/cadastro/revisao": (o, _c, hoje) => cadastro.revisaoDoCadastro(o.db, o.usuarioId, hoje),
  "POST /api/cadastro/concluir": (o, _c, hoje) => cadastro.concluirCadastro(o.db, o.usuarioId, hoje),

  // Dia a dia (SPEC 6)
  // O painel fecha os dias passados primeiro; depois vêm a decisão da semana passada e a margem desta (bloco E).
  "GET /api/painel": (o, _c, hoje) => {
    const p = dia.painel(o.db, o.usuarioId, hoje, undefined, undefined, alimentos(o));
    return {
      ...p,
      semanaPassada: semanaPassada.decisaoDaSemanaPassada(o.db, o.usuarioId, hoje),
      margemDaSemana: semanaPassada.margemDaSemana(o.db, o.usuarioId, hoje),
    };
  },
  "POST /api/zerar": (o, c, hoje) => zerar.zerarDados(o.db, c, o.pastaCopias ?? null, hoje),
  "POST /api/cadastro/objetivo/niveis": (o, c, hoje) => cadastro.niveisDeDefinicaoDoCadastro(o.db, o.usuarioId, c, hoje),
  "POST /api/cintura": (o, c, hoje) => cadastro.registrarCinturaDoDia(o.db, o.usuarioId, c.cm, hoje),
  "POST /api/rotina": (o, c, hoje) => cadastro.mudarRotina(o.db, o.usuarioId, c, hoje),
  "POST /api/semana/escolha": (o, c, hoje) => semanaPassada.escolherDaSemanaPassada(o.db, o.usuarioId, c, hoje),
  "POST /api/dia/refeicao": (o, c, hoje) => dia.ajustarRefeicaoDoDia(o.db, o.usuarioId, c.data, c.refeicaoId, c.itens ?? null, hoje, alimentos(o)),
  "POST /api/dia/refeicao/previa": (o, c, hoje) => dia.previaRefeicaoDoDia(o.db, o.usuarioId, c.data, c.refeicaoId, c.itens, hoje, alimentos(o)),
  "POST /api/dia/refeicao/cardapio": (o, c, hoje) =>
    dia.adicionarRefeicaoAoCardapio(o.db, o.usuarioId, c.data, c.refeicaoId, c.itens, c.substituirOpcao, hoje, alimentos(o)),
  "POST /api/dia/treino": (o, c, hoje) =>
    "estado" in c
      ? dia.marcarTreinoDoDia(o.db, o.usuarioId, c.data, c.treinoPlanejadoId, c.estado, hoje, alimentos(o))
      : dia.marcarTreinoNaoFeito(o.db, o.usuarioId, c.data, c.treinoPlanejadoId, c.naoFeito, hoje, alimentos(o)),
  "POST /api/dia/comi": (o, c, hoje) => dia.marcarComida(o.db, o.usuarioId, c.data, c.refeicaoId, c.opcao ?? null, hoje, alimentos(o)),
  "GET /api/dia": (o, _c, hoje, url) => dia.detalhesDoDia(o.db, o.usuarioId, url.searchParams.get("data") ?? hoje, hoje),
  "POST /api/dia/segui": (o, c, hoje) => dia.registrarSeguiOPlano(o.db, o.usuarioId, c.data ?? hoje, hoje),
  "POST /api/dia/algo-mudou": (o, c, hoje) => dia.registrarAlgoMudou(o.db, o.usuarioId, c.data ?? hoje, c.oQueMudou, hoje),
  "POST /api/dia/detalhes": (o, c, hoje) => dia.salvarDetalhesDoDia(o.db, o.usuarioId, c.data, c, hoje, alimentos(o)),
  "POST /api/dia/confirmar-ingestao": (o, c, hoje) => dia.confirmarIngestaoBaixa(o.db, o.usuarioId, c.data, hoje),
  "POST /api/peso": (o, c, hoje) => dia.registrarPesoDoDia(o.db, o.usuarioId, c.kg, c.data, hoje),
  "POST /api/variante": (_o, c) => cadastro.varianteDoTreino(c.grupo, c.esforco),
  "GET /api/catalogo": (o, _c, hoje) => cadastro.estadoDoCadastro(o.db, o.usuarioId, hoje).catalogo,

  // Resumos (SPEC 6.6)
  "GET /api/resumo/dia": (o, _c, hoje, url) => resumos.resumoDiario(o.db, o.usuarioId, url.searchParams.get("data") ?? hoje, hoje),
  "GET /api/resumo/semana": (o, _c, hoje, url) => resumos.resumoSemanal(o.db, o.usuarioId, url.searchParams.get("data") ?? hoje, hoje),
  "GET /api/resumo/mes": (o, _c, hoje, url) => resumos.resumoMensal(o.db, o.usuarioId, url.searchParams.get("mes") ?? hoje.slice(0, 7), hoje),

  // Fotos de referência do objetivo (decisão 47), só neste computador
  "GET /api/fotos": (o) => fotos.listarFotos(o.db, o.usuarioId),
  "POST /api/fotos": (o, c, hoje) => fotos.salvarFoto(o.db, o.usuarioId, exigirPastaFotos(o), c.tipo, c.dataUrl, hoje),
  "POST /api/fotos/remover": (o, c) => fotos.removerFoto(o.db, o.usuarioId, exigirPastaFotos(o), c.id),

  // Base nutricional TACO (decisão 28)
  "GET /api/alimentos": (o, _c, _h, url) => ({
    instalada: Boolean(alimentos(o)),
    fonte: o.taco?.fonte ?? null,
    alimentos: buscarAlimentos(alimentos(o) ?? [], url.searchParams.get("q") ?? ""),
  }),
  // Alimentos da própria pessoa (decisão 97), como o whey
  "GET /api/alimentos/proprios": (o) => proprios.listarAlimentosProprios(o.db, o.usuarioId),
  "POST /api/alimentos/proprios": (o, c) => proprios.salvarAlimentoProprio(o.db, o.usuarioId, c),
  "POST /api/alimentos/proprios/remover": (o, c) => { proprios.removerAlimentoProprio(o.db, o.usuarioId, c.id); return { ok: true }; },
  "POST /api/alimentos/porcao": (o, c) => {
    const r = porcaoTaco(exigirTaco(o), c.id, c.quantidade);
    return { id: r.alimento.id, nome: r.alimento.nome, quantidade: c.quantidade, unidade: "g", kcal: r.kcal, macros: macrosDaPorcao(r.alimento, c.quantidade as number) };
  },
};

/** "Hoje" no fuso do usuário (SPEC 3.7). */
function hojeDoUsuario(o: OpcoesServidor): string {
  return cadastro.hojeNoFuso(obterPerfil(o.db, o.usuarioId).fuso, o.agora?.() ?? new Date());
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
      enviarJson(res, 500, { erro: "Algo deu errado no app. Detalhes na janela do lockin." });
    });
  });
}
