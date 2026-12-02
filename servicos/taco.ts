/**
 * Base nutricional TACO (SPEC decisão 28): Tabela Brasileira de Composição de Alimentos, 4ª edição
 * revisada e ampliada, NEPA/UNICAMP, 2011. Valores por 100 g de parte comestível.
 *
 * A planilha oficial é baixada para `dados/taco-original/` e convertida para `dados/taco.json`
 * pelo comando `npm run taco` (fora do git, como os demais dados locais).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import NOMES_TACO from "../config/nomes-taco.json";
import { kcalDaPorcao } from "../engine/alimentos";
import { ErroMotor } from "../engine/erros";

export const FONTE_TACO =
  "Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição revisada e ampliada. NEPA/UNICAMP, Campinas, 2011. nepa.unicamp.br";

export const CAMINHO_TACO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dados", "taco.json");

export interface AlimentoTaco {
  /** Número do alimento na TACO. */
  id: number;
  nome: string;
  categoria: string;
  /** Valores por 100 g; null quando a TACO não informa (NA, *, vazio). "Tr" (traços) vira 0. */
  kcal: number;
  proteinaG: number | null;
  lipidiosG: number | null;
  carboidratoG: number | null;
  fibraG: number | null;
  /** Item do dia a dia (leite líquido, café coado, chás): aparece primeiro na busca (decisão 86). */
  basico?: boolean;
  /** Alimento cadastrado pela própria pessoa (decisão 97): aparece antes de tudo na busca. */
  proprio?: boolean;
  /** Produto de marca com os números do rótulo (decisão 110): aparece logo depois dos alimentos da pessoa. */
  marca?: boolean;
  /** Outras palavras que também acham o alimento na busca ("redbull", "energetico"). */
  apelidos?: string[];
  /** Item da TACO fora da lista do dia a dia (decisão 121): some da busca, mas segue no cardápio e nas contas. */
  foraDaBusca?: boolean;
  /** Falso quando a pessoa apagou o alimento dela: some da busca, mas segue nas contas dos dias registrados. */
  ativo?: boolean;
}

export interface BaseTaco {
  fonte: string;
  arquivoOrigem: string;
  sha256Origem: string;
  alimentos: AlimentoTaco[];
}

function valor(celula: string | undefined): number | null {
  const t = (celula ?? "").trim();
  if (t === "Tr") return 0;
  if (t === "" || t === "NA" || t === "*") return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const arred = (n: number | null, casas: number) => (n === null ? null : Math.round(n * 10 ** casas) / 10 ** casas);

/**
 * Converte as linhas da aba principal da TACO ("CMVCol taco3") em alimentos.
 * Colunas usadas: 0 número, 1 descrição, 3 energia (kcal), 5 proteína, 6 lipídeos, 8 carboidrato, 9 fibra.
 * Linhas com só um texto na primeira coluna são títulos de categoria.
 */
export function converterTaco(linhas: string[][]): AlimentoTaco[] {
  const alimentos: AlimentoTaco[] = [];
  let categoria = "";
  for (const l of linhas) {
    const preenchidas = l.filter((c) => c.trim() !== "");
    const numero = Number(l[0]);
    if (preenchidas.length === 1 && l[0]?.trim() && !Number.isInteger(numero)) {
      categoria = l[0].trim();
      continue;
    }
    if (!Number.isInteger(numero) || numero <= 0) continue;
    const nome = (l[1] ?? "").replace(/\s+/g, " ").trim();
    const kcal = valor(l[3]);
    if (!nome || kcal === null) continue;
    alimentos.push({
      id: numero,
      nome,
      categoria,
      kcal: arred(kcal, 1)!,
      proteinaG: arred(valor(l[5]), 1),
      lipidiosG: arred(valor(l[6]), 1),
      carboidratoG: arred(valor(l[8]), 1),
      fibraG: arred(valor(l[9]), 1),
    });
  }
  return alimentos;
}

/** Carrega `dados/taco.json`; devolve null se a tabela ainda não foi importada. */
export function carregarBaseTaco(caminho: string = CAMINHO_TACO): BaseTaco | null {
  if (!existsSync(caminho)) return null;
  const base = JSON.parse(readFileSync(caminho, "utf8")) as BaseTaco;
  return { ...base, alimentos: comNomesClaros(base.alimentos) };
}

/**
 * Decisões 86 e 121: só os itens da TACO em `naBusca` (config/nomes-taco.json), os do dia a dia, aparecem na busca,
 * com um nome simples. Os outros ficam na base (cardápio, dias já registrados), marcados `foraDaBusca`.
 * Valores e número do alimento não mudam.
 */
export function comNomesClaros(
  alimentos: AlimentoTaco[], naBusca: Record<string, string> = NOMES_TACO.naBusca, basicos: string[] = NOMES_TACO.basicos,
): AlimentoTaco[] {
  return alimentos.map((a) => {
    const nome = naBusca[String(a.id)];
    return {
      ...a,
      ...(nome ? { nome } : { foraDaBusca: true }),
      ...(basicos.includes(String(a.id)) ? { basico: true } : {}),
    };
  });
}

/** Minúsculas e sem acentos, para buscar "acucar" e achar "Açúcar". */
export function normalizar(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Grafias diferentes do mesmo alimento (decisão 80): quem digita uma acha também as outras. Só nomes, sem números.
 * A tabela do IBGE escreve "calabreza" e "esfirra"; a TACO, "mussarela" e "hambúrguer".
 */
const SINONIMOS: string[][] = [
  ["calabresa", "calabreza"],
  ["esfiha", "esfirra", "esfira"],
  ["kibe", "quibe"],
  ["mussarela", "mucarela", "mozarela", "muzzarela", "mozzarella"],
  ["hamburguer", "hamburger"],
  ["cachorro-quente", "cachorro quente", "hot dog", "hotdog"],
  ["acai", "assai"],
  ["strogonoff", "estrogonofe", "stroganoff", "estrogonoff"],
  ["sorvete", "picole"],
  ["cachaca", "aguardente", "pinga"],
  ["mexido", "omelete"],
  ["blanquet", "peito de peru"],
  ["coado", "infusao"],
  ["cafezinho", "cafe"],
];
const ALTERNATIVAS = new Map(SINONIMOS.flatMap((grupo) => grupo.map((p) => [p, grupo] as const)));

/**
 * Busca por palavras: todas as palavras digitadas precisam aparecer no nome (em qualquer ordem),
 * aceitando as grafias de SINONIMOS.
 * Ordena primeiro os nomes que começam pela primeira palavra, depois os mais curtos.
 */
export function buscarAlimentos(alimentos: AlimentoTaco[], termo: string, limite = 15): AlimentoTaco[] {
  const palavras = normalizar(termo).split(/[\s,]+/).filter((p) => p.length > 0);
  if (palavras.length === 0) return [];
  const opcoes = palavras.map((p) => ALTERNATIVAS.get(p) ?? [p]);
  const achados = alimentos
    .filter((a) => a.ativo !== false && !a.foraDaBusca)
    .map((a) => ({ a, n: normalizar(a.nome), busca: normalizar([a.nome, ...(a.apelidos ?? [])].join(" ")) }))
    .filter(({ busca }) => opcoes.every((alt) => alt.some((p) => busca.includes(p))));
  const comeca = (n: string) => (opcoes[0]!.some((p) => n.startsWith(p)) ? 0 : 1);
  achados.sort((x, y) => {
    const px = comeca(x.n);
    const py = comeca(y.n);
    // Decisões 84 e 86: com o mesmo começo, primeiro os básicos (leite líquido, café, chás), depois a TACO
    // (tabela principal) e por fim os pratos do IBGE.
    // Decisão 97: os alimentos da própria pessoa (como o whey dela) vêm antes de todos.
    // Decisão 110: os produtos de marca vêm junto com os básicos (quem digita "bis" quer o Bis, não biscoito).
    const ordem = (a: AlimentoTaco) => (a.proprio ? -1 : a.basico || a.marca ? 0 : a.id > 100000 ? 2 : 1);
    const ix = ordem(x.a);
    const iy = ordem(y.a);
    return px - py || ix - iy || x.n.length - y.n.length || x.a.id - y.a.id;
  });
  return achados.slice(0, limite).map(({ a }) => a);
}

export function alimentoPorId(alimentos: AlimentoTaco[], id: unknown): AlimentoTaco {
  const a = typeof id === "number" ? alimentos.find((x) => x.id === id) : undefined;
  if (!a) throw new ErroMotor("CODIGO_DESCONHECIDO", "Alimento não encontrado na tabela TACO.", { id });
  return a;
}

/** Calorias de uma porção em gramas de um alimento da TACO. */
export function porcaoTaco(alimentos: AlimentoTaco[], id: unknown, gramas: unknown): { alimento: AlimentoTaco; kcal: number } {
  const alimento = alimentoPorId(alimentos, id);
  return { alimento, kcal: Math.round(kcalDaPorcao(alimento.kcal, gramas as number)) };
}
