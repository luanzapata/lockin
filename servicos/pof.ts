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
import type { AlimentoTaco, BaseTaco } from "./taco";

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

/** Carrega `dados/pof.json`; devolve null se a tabela ainda não foi importada. */
export function carregarBasePof(caminho: string = CAMINHO_POF): BaseTaco | null {
  if (!existsSync(caminho)) return null;
  return JSON.parse(readFileSync(caminho, "utf8")) as BaseTaco;
}

/**
 * Junta a TACO e a tabela do IBGE numa só lista para a busca e as contas (decisão 80). A TACO vem primeiro.
 * Funciona com só uma das duas instalada; sem nenhuma, devolve null.
 */
export function juntarBases(taco: BaseTaco | null, pof: BaseTaco | null): BaseTaco | null {
  if (!taco && !pof) return null;
  if (!pof) return taco;
  if (!taco) return pof;
  return {
    fonte: `${taco.fonte} | ${pof.fonte}`,
    arquivoOrigem: `${taco.arquivoOrigem} + ${pof.arquivoOrigem}`,
    sha256Origem: taco.sha256Origem,
    alimentos: [...taco.alimentos, ...pof.alimentos],
  };
}
