/**
 * Pratos prontos e alimentos como são comidos no Brasil (decisão 80): IBGE, Pesquisa de Orçamentos Familiares
 * 2008-2009, Tabelas de Composição Nutricional dos Alimentos Consumidos no Brasil (Tabela 1: energia,
 * macronutrientes e fibra por 100 g). Completa a TACO com pizza, sanduíche, sushi, pudim, esfirra, salgados etc.
 *
 * O PDF oficial (liv50002.pdf) fica em `dados/pof-original/`, com o texto extraído por `pdftotext -raw`
 * (tabela1.txt). `npm run pof` converte esse texto em `dados/pof.json` (fora do git, como a TACO).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import SELECAO_JSON from "../config/pof-selecao.json";
import { misturaPor100g } from "../engine/alimentos";
import type { AlimentoTaco, BaseTaco } from "./taco";
import { alimentosDeMarca } from "./marcas";
import { alimentosDaTbca } from "./tbca";

export interface SelecaoPof {
  fonte: string;
  criterio: string;
  itens: { codigo: number; preparacao?: number; nome?: string; basico?: boolean }[];
  misturas?: { id: number; nome: string; basico?: boolean; partes: { id: number; gramas: number }[] }[];
}

/** Decisão 84: só os itens do IBGE que a TACO não tem (config/pof-selecao.json). */
export const SELECAO_POF = SELECAO_JSON as SelecaoPof;

export const FONTE_POF =
  "IBGE. Pesquisa de Orçamentos Familiares 2008-2009: Tabelas de Composição Nutricional dos Alimentos Consumidos no Brasil. Rio de Janeiro: IBGE, 2011. Tabela 1.";

export const CAMINHO_POF = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dados", "pof.json");

/** Etiqueta da categoria dos alimentos vindos do IBGE, para a tela poder mostrar a origem. */
export const CATEGORIA_POF = "IBGE (POF 2008-2009)";

/**
 * Id numérico de um alimento do IBGE: código do alimento (7 dígitos) × 100 + código da preparação (1 a 99).
 * Nunca colide com os números da TACO (1 a 597), então os dois cabem na mesma coluna `taco_id`.
 */
export function idPof(codigo: number, preparacao: number): number {
  return codigo * 100 + preparacao;
}

const NUM = String.raw`(-|\d+(?:,\d+)?)`;
const LINHA = new RegExp(String.raw`^(\d{7}) (.+?) (\d{1,2}) (.+?) ${NUM} ${NUM} ${NUM} ${NUM} ${NUM}$`);

/** "-" na Tabela 1 = valor ausente ou não disponível (nota 2 da tabela): fica null, não zero. */
function valor(t: string): number | null {
  return t === "-" ? null : Number(t.replace(",", "."));
}

/**
 * Lê as linhas da Tabela 1 no texto do PDF (pdftotext -raw): código, descrição, código e nome da preparação,
 * energia (kcal), proteína, lipídios, carboidrato e fibra, por 100 g. Para no começo da Tabela 2.
 * A preparação entra no nome quando não é "Não se aplica" ("Batata-inglesa, frito(a)").
 */
export function converterPof(texto: string): AlimentoTaco[] {
  const alimentos: AlimentoTaco[] = [];
  const vistos = new Set<number>();
  for (const bruta of texto.split(/\r?\n/)) {
    const l = bruta.trim();
    if (l.startsWith("Tabela 2 - Gorduras e açúcar na composição")) break;
    const m = LINHA.exec(l);
    if (!m) continue;
    const kcal = valor(m[5]!);
    if (kcal === null) continue;
    const id = idPof(Number(m[1]), Number(m[3]));
    if (vistos.has(id)) continue;
    vistos.add(id);
    const preparacao = m[4]!.trim();
    alimentos.push({
      id,
      nome: preparacao === "Não se aplica" ? m[2]!.trim() : `${m[2]!.trim()}, ${preparacao.toLowerCase()}`,
      categoria: CATEGORIA_POF,
      kcal,
      proteinaG: valor(m[6]!),
      lipidiosG: valor(m[7]!),
      carboidratoG: valor(m[8]!),
      fibraG: valor(m[9]!),
    });
  }
  return alimentos;
}

/**
 * Decisão 84: fica só o que está na seleção (alimentos que a TACO não tem), na ordem dela, com o nome mais claro
 * quando a seleção dá um. Item da seleção que não está na tabela é ignorado (o importador avisa).
 */
export function selecionarPof(alimentos: AlimentoTaco[], selecao: SelecaoPof = SELECAO_POF): AlimentoTaco[] {
  const porId = new Map(alimentos.map((a) => [a.id, a]));
  return selecao.itens.flatMap((i) => {
    const a = porId.get(idPof(i.codigo, i.preparacao ?? 99));
    return a ? [{ ...a, ...(i.nome ? { nome: i.nome } : {}), ...(i.basico ? { basico: true } : {}) }] : [];
  });
}

/** Carrega `dados/pof.json` já com a seleção aplicada; devolve null se a tabela ainda não foi importada. */
export function carregarBasePof(caminho: string = CAMINHO_POF): BaseTaco | null {
  if (!existsSync(caminho)) return null;
  const base = JSON.parse(readFileSync(caminho, "utf8")) as BaseTaco;
  return { ...base, alimentos: selecionarPof(base.alimentos) };
}

/**
 * Junta a TACO e a tabela do IBGE numa só lista para a busca e as contas (decisão 80). A TACO vem primeiro.
 * Funciona com só uma das duas instalada; sem nenhuma, devolve null.
 */
export function juntarBases(taco: BaseTaco | null, pof: BaseTaco | null): BaseTaco | null {
  if (!taco && !pof) return null;
  // Decisão 110: os produtos de marca (config/marcas.json) entram sempre que há uma tabela instalada.
  // Decisão 117: e os itens da TBCA (config/tbca.json): tilápia, peixes regionais e pratos japoneses.
  const comMarcas = (b: BaseTaco): BaseTaco => ({ ...b, alimentos: [...b.alimentos, ...alimentosDaTbca(), ...alimentosDeMarca()] });
  if (!pof) return comMarcas(taco!);
  if (!taco) return comMarcas(pof);
  return comMarcas({
    fonte: `${taco.fonte} | ${pof.fonte}`,
    arquivoOrigem: `${taco.arquivoOrigem} + ${pof.arquivoOrigem}`,
    sha256Origem: taco.sha256Origem,
    alimentos: comMisturas([...taco.alimentos, ...pof.alimentos]),
  });
}

/**
 * Decisão 87: acrescenta as misturas da seleção (café com leite com açúcar ou com adoçante), calculadas pelo motor
 * a partir das partes. Mistura com alguma parte ausente fica de fora.
 */
export function comMisturas(alimentos: AlimentoTaco[], selecao: SelecaoPof = SELECAO_POF): AlimentoTaco[] {
  const porId = new Map(alimentos.map((a) => [a.id, a]));
  const extras = (selecao.misturas ?? []).flatMap((m) => {
    const partes = m.partes.map((p) => ({ a: porId.get(p.id), gramas: p.gramas }));
    if (partes.some((p) => !p.a)) return [];
    const v = misturaPor100g(partes.map((p) => ({ por100g: p.a!, gramas: p.gramas })));
    return [{
      id: m.id, nome: m.nome, categoria: CATEGORIA_POF, kcal: v.kcal, proteinaG: v.proteinaG, lipidiosG: v.lipidiosG,
      carboidratoG: v.carboidratoG, fibraG: null, ...(m.basico ? { basico: true } : {}),
    }];
  });
  return [...alimentos, ...extras];
}
