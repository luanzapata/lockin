/**
 * Montador de dieta (SPEC 3.8, decisões 29 e 45): a partir da meta calórica do motor, da quantidade de
 * refeições e das restrições do usuário, propõe opções equivalentes para cada refeição do dia.
 *
 * Regras:
 * - A meta do dia é dividida entre as refeições pelos pesos de refeição grande e pequena (configuração).
 * - Cada opção vem do cardápio base (config/cardapio.json); nenhuma opção contém algo que o usuário exclui.
 * - As porções ajustáveis são multiplicadas pelo mesmo fator para a opção chegar à parte da meta da refeição;
 *   as gramas são arredondadas para o passo mais próximo e, se faltar, completadas no alimento menos calórico,
 *   então nenhuma opção fica abaixo da sua parte (nem o dia abaixo da meta) e o excesso fica pequeno.
 * - As opções de uma refeição têm praticamente as mesmas calorias; o plano conta a maior delas.
 * Função pura: as calorias por 100 g (TACO) chegam como entrada.
 */
import { kcalDaPorcao } from "./alimentos";
import type { Cardapio, LugarRefeicao, Parametros, RefeicaoModelo } from "./config";
import { ErroMotor, exigirPositivo } from "./erros";

export interface EntradaCardapio {
  metaKcal: number;
  refeicoesPorDia: number;
  /** Códigos de restrição que o usuário não come (alergia, gosto ou estilo). */
  excluir: string[];
  /** Por refeição (na ordem do dia): quantas vezes o usuário pediu "outras opções". */
  deslocamentos?: number[];
}

export interface ItemProposto {
  tacoId: number;
  nome: string;
  gramas: number;
  kcal: number;
  fixo: boolean;
}

export interface OpcaoProposta {
  id: string;
  nome: string;
  itens: ItemProposto[];
  kcal: number;
}

export interface RefeicaoProposta {
  nome: string;
  momento: LugarRefeicao["momento"];
  alvoKcal: number;
  opcoes: OpcaoProposta[];
  /** Quantas opções diferentes existem para esta refeição com as restrições dadas. */
  totalDeOpcoes: number;
}

export interface CardapioProposto {
  metaKcal: number;
  refeicoes: RefeicaoProposta[];
  /** Soma da maior opção de cada refeição: é o que o plano conta. */
  totalKcal: number;
}

/** Calorias de cada refeição do dia, pelos pesos de refeição grande e pequena. */
export function dividirMeta(metaKcal: number, lugares: LugarRefeicao[], P: Parametros): number[] {
  exigirPositivo(metaKcal, "meta calórica");
  const pesos = lugares.map((l) => (l.porte === "grande" ? P.pesoRefeicaoGrande : P.pesoRefeicaoPequena));
  const soma = pesos.reduce((s, p) => s + p, 0);
  return pesos.map((p) => (metaKcal * p) / soma);
}

const kcalItem = (kcal100: number, gramas: number) => Math.round(kcalDaPorcao(kcal100, gramas));

/** Ajusta as porções de uma refeição modelo para chegar a `alvo` kcal, sem ficar abaixo. */
export function ajustarPorcoes(
  modelo: RefeicaoModelo,
  alvo: number,
  kcalPor100g: ReadonlyMap<number, number>,
  P: Parametros,
): OpcaoProposta {
  const passo = P.arredondamentoPorcaoGramas;
  const k = (id: number) => {
    const v = kcalPor100g.get(id);
    if (v === undefined) throw new ErroMotor("CODIGO_DESCONHECIDO", `Alimento ${id} não encontrado na TACO.`, { tacoId: id });
    return v;
  };
  const fixos = modelo.itens.filter((i) => i.fixo).reduce((s, i) => s + kcalDaPorcao(k(i.tacoId), i.gramas), 0);
  const ajustaveis = modelo.itens.filter((i) => !i.fixo).reduce((s, i) => s + kcalDaPorcao(k(i.tacoId), i.gramas), 0);
  const fator = Math.max(alvo - fixos, 0) / ajustaveis;
  const itens: ItemProposto[] = modelo.itens.map((i) => {
    const gramas = i.fixo ? i.gramas : Math.max(passo, Math.round((i.gramas * fator) / passo) * passo);
    return { tacoId: i.tacoId, nome: i.nome, gramas, kcal: kcalItem(k(i.tacoId), gramas), fixo: Boolean(i.fixo) };
  });
  // Se o arredondamento deixou abaixo do alvo, completa no alimento ajustável menos calórico (passa menos do alvo).
  const alvoInteiro = Math.ceil(alvo);
  const menor = itens.filter((i) => !i.fixo).reduce((a, b) => (k(b.tacoId) < k(a.tacoId) ? b : a));
  while (itens.reduce((s, i) => s + i.kcal, 0) < alvoInteiro) {
    menor.gramas += passo;
    menor.kcal = kcalItem(k(menor.tacoId), menor.gramas);
  }
  return { id: modelo.id, nome: modelo.nome, itens, kcal: itens.reduce((s, i) => s + i.kcal, 0) };
}

/** Refeições do cardápio base que servem para o momento e não contêm nada excluído. */
export function refeicoesPermitidas(C: Cardapio, momento: LugarRefeicao["momento"], excluir: string[], kcalPor100g: ReadonlyMap<number, number>): RefeicaoModelo[] {
  const fora = new Set(excluir);
  return C.refeicoes.filter(
    (r) => r.momento === momento && !r.contem.some((c) => fora.has(c)) && r.itens.every((i) => kcalPor100g.has(i.tacoId)),
  );
}

export function montarCardapio(e: EntradaCardapio, C: Cardapio, kcalPor100g: ReadonlyMap<number, number>, P: Parametros): CardapioProposto {
  const lugares = C.estruturas[String(e.refeicoesPorDia)];
  if (!lugares) {
    throw new ErroMotor("ENTRADA_INVALIDA", "Escolha quantas refeições por dia.", { opcoes: Object.keys(C.estruturas) });
  }
  const conhecidas = new Set(C.restricoes.map((r) => r.codigo));
  for (const x of e.excluir) if (!conhecidas.has(x)) throw new ErroMotor("ENTRADA_INVALIDA", "Restrição desconhecida.", { restricao: x });
  const alvos = dividirMeta(e.metaKcal, lugares, P);
  const porPagina = P.opcoesPorRefeicao;

  const refeicoes = lugares.map((lugar, i): RefeicaoProposta => {
    const candidatas = refeicoesPermitidas(C, lugar.momento, e.excluir, kcalPor100g);
    if (candidatas.length === 0) {
      throw new ErroMotor("ENTRADA_INVALIDA", `Com essas restrições não há opções para "${lugar.nome}". Revise as restrições ou informe sua dieta à mão.`, { refeicao: lugar.nome });
    }
    // Refeições do mesmo momento (almoço e jantar, os dois lanches) começam em páginas diferentes.
    const ordem = lugares.slice(0, i).filter((l) => l.momento === lugar.momento).length;
    const pagina = ordem + Math.max(0, Math.trunc(e.deslocamentos?.[i] ?? 0));
    const quantas = Math.min(porPagina, candidatas.length);
    const inicio = (pagina * porPagina) % candidatas.length;
    const escolhidas = Array.from({ length: quantas }, (_, j) => candidatas[(inicio + j) % candidatas.length]!);
    return {
      nome: lugar.nome,
      momento: lugar.momento,
      alvoKcal: Math.round(alvos[i]!),
      opcoes: escolhidas.map((m) => ajustarPorcoes(m, alvos[i]!, kcalPor100g, P)),
      totalDeOpcoes: candidatas.length,
    };
  });
  return {
    metaKcal: e.metaKcal,
    refeicoes,
    totalKcal: refeicoes.reduce((s, r) => s + Math.max(...r.opcoes.map((o) => o.kcal)), 0),
  };
}
