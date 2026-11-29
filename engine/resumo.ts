/**
 * Regras dos resumos (SPEC 6.6 e decisões 42 a 44). Funções puras: recebem números e status, devolvem números.
 */
import type { StatusDia } from "./dia";
import type { AvisoRefeicao } from "./alimentos";
import { exigirNumeroFinito } from "./erros";

/**
 * Impacto de um saldo na data de chegada, em dias (SPEC 6.5: X = saldo ÷ D).
 * Positivo: a meta chega mais perto; negativo: mais longe. Sem déficit planejado (manter o peso), não há impacto a medir.
 * Ganhar massa (decisão 111): D é negativo, e a conta vale igual: comer menos que o plano (saldo positivo) afasta a meta.
 */
export function impactoEmDias(saldo: number, D: number): number | null {
  exigirNumeroFinito(saldo, "saldo");
  exigirNumeroFinito(D, "D");
  return D !== 0 ? saldo / D : null;
}

/**
 * Decisão 79: o déficit feito num dia, como a tela mostra ("déficit de 402 kcal" ou, se negativo, "superávit").
 * É o déficit planejado mais o saldo (SPEC 4.4: saldo = déficit realizado − D). Dia presumido tem o saldo limitado
 * a zero (regra 9), então aparece com o déficit planejado.
 */
export function deficitFeito(saldo: number, D: number): number {
  exigirNumeroFinito(saldo, "saldo");
  exigirNumeroFinito(D, "D");
  return D + saldo;
}

/** Soma do déficit feito e do planejado nos dias contabilizados de um período (decisão 79). */
export function deficitDoPeriodo(dias: { saldo: number | null; deficitPlanejado: number | null }[]): { feito: number; planejado: number } | null {
  const conta = dias.filter((d) => d.saldo !== null && d.deficitPlanejado !== null);
  if (conta.length === 0) return null;
  return {
    feito: conta.reduce((s, d) => s + deficitFeito(d.saldo!, d.deficitPlanejado!), 0),
    planejado: conta.reduce((s, d) => s + d.deficitPlanejado!, 0),
  };
}

/**
 * Decisão 43: a meta da semana é batida quando a soma dos saldos dos dias contabilizados não é negativa,
 * ou seja, o déficit realizado alcançou o planejado. Sem nenhum dia contabilizado, ainda não há resposta.
 */
export function metaSemanalBatida(saldosContabilizados: number[]): boolean | null {
  if (saldosContabilizados.length === 0) return null;
  saldosContabilizados.forEach((s) => exigirNumeroFinito(s, "saldo"));
  return saldosContabilizados.reduce((a, s) => a + s, 0) >= 0;
}

export interface Aderencia {
  dias: number;
  /** Dias com check-in ou exceção detalhada (confirmado ou alterado): os que entram na calibração. */
  registrados: number;
  presumidos: number;
  /** Alteração pendente (inclui "sem detalhes"): ficam fora do saldo e das médias. */
  pendentes: number;
  /** Dias contabilizados com saldo ≥ 0 (déficit realizado alcançou o planejado). */
  noPlanoOuMelhor: number;
  contabilizados: number;
}

/** Decisão 44: aderência = quanto do período foi registrado e quantos dias alcançaram o déficit planejado. */
export function aderencia(dias: { status: StatusDia; saldo: number | null }[]): Aderencia {
  const contabilizados = dias.filter((d) => d.status !== "pendente" && d.saldo !== null);
  return {
    dias: dias.length,
    registrados: dias.filter((d) => d.status === "confirmado" || d.status === "alterado").length,
    presumidos: dias.filter((d) => d.status === "presumido").length,
    pendentes: dias.filter((d) => d.status === "pendente").length,
    noPlanoOuMelhor: contabilizados.filter((d) => d.saldo! >= 0).length,
    contabilizados: contabilizados.length,
  };
}

/** Dados do dia que alimentam o resumo escrito (decisão 98). Tudo já calculado pelo motor e pelos serviços. */
export interface EntradaFeedback {
  /** Calorias comidas; null quando o dia ainda não foi fechado. */
  comeu: number | null;
  metaKcal: number;
  proteina: { metaG: number; consumidaG: number; registrado: boolean };
  gordura: { metaG: number; consumidaG: number } | null;
  /** Treinos planejados no dia e se foram feitos (null = ainda falta detalhar). */
  temTreinoPlanejado: boolean;
  treinou: boolean | null;
  /** Refeições comidas fora do plano ou no lugar de uma do plano, com os avisos da comparação com as opções. */
  refeicoes: { nome: string; avisos: AvisoRefeicao[] }[];
}

const juntar = (nomes: string[]) => (nomes.length <= 1 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`);
const minuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/**
 * Resumo escrito do dia (decisão 99): no máximo duas frases neutras, sem bronca e sem prêmio (regra 11). A primeira
 * fala das calorias e, se o dia passou da meta, das refeições que mais pesaram. A segunda traz o principal ponto a
 * ajustar, nesta ordem: proteína que faltou, gordura acima da meta, treino planejado não feito. Diferenças dentro da
 * folga (`feedbackFolgaFracao`) não são comentadas. Não é IA: cada frase vem de um número ou aviso já calculado.
 */
export function feedbackDoDia(e: EntradaFeedback, folga: number): string[] {
  exigirNumeroFinito(folga, "folga");
  const frases: string[] = [];
  let caloriasNaMeta = false;
  if (e.comeu !== null) {
    const diff = e.comeu - e.metaKcal;
    const pesaram = e.refeicoes.filter((r) => r.avisos.includes("muito_acima")).map((r) => minuscula(r.nome));
    if (Math.abs(diff) <= e.metaKcal * folga) caloriasNaMeta = true;
    else if (diff > 0) frases.push(`Você comeu ${Math.round(diff)} kcal acima da meta do dia${pesaram.length ? `, puxadas principalmente por ${juntar(pesaram)}` : ""}.`);
    else frases.push(`Você comeu ${Math.round(-diff)} kcal abaixo da meta do dia.`);
  }
  const faltaProteina = e.proteina.metaG - e.proteina.consumidaG;
  if (e.proteina.registrado && faltaProteina > e.proteina.metaG * folga) {
    frases.push(`Faltaram ${Math.round(faltaProteina)} g de proteína: ovo, iogurte natural ou frango numa próxima refeição ajudam.`);
  } else if (e.gordura && e.gordura.consumidaG > e.gordura.metaG * (1 + folga)) {
    frases.push("A gordura passou da meta: vale escolher opções com menos óleo, queijo e frituras.");
  } else if (e.temTreinoPlanejado && e.treinou === false) {
    frases.push("O treino planejado não foi feito; o gasto do dia já considera isso.");
  }
  if (frases.length === 0 && (caloriasNaMeta || e.proteina.registrado)) frases.push("Dia dentro do plano: nada importante a ajustar.");
  return frases;
}

export type CorDoDia = "verde" | "amarelo" | "vermelho";

/**
 * Decisão 100: a cor com que o dia fechou, pela distância entre o que foi comido e a meta de calorias do dia, para
 * cima ou para baixo. Verde: até `diaVerdeFracao` da meta; amarelo: até `diaAmareloFracao`; vermelho: além disso.
 */
export function corDoDia(comeu: number, metaKcal: number, verde: number, amarelo: number): CorDoDia {
  exigirNumeroFinito(comeu, "calorias comidas");
  exigirNumeroFinito(metaKcal, "meta de calorias");
  const distancia = Math.abs(comeu - metaKcal);
  if (distancia <= metaKcal * verde) return "verde";
  if (distancia <= metaKcal * amarelo) return "amarelo";
  return "vermelho";
}

/** Dados da semana para o resumo escrito (decisão 101): médias por dia e somas dos dias com refeição marcada. */
export interface EntradaFeedbackSemana {
  /** Média por dia do que foi comido nos dias contabilizados; null sem nenhum dia fechado. */
  mediaComeu: number | null;
  metaKcal: number;
  /** Somas dos dias com alguma refeição marcada. */
  proteina: { metaG: number; consumidaG: number; dias: number };
  gordura: { metaG: number; consumidaG: number } | null;
  treinosNaoFeitos: number;
}

/**
 * Decisão 101: o mesmo resumo escrito do dia (decisão 99), para a semana. No máximo duas frases: a média de calorias
 * por dia contra a meta e o principal ajuste (proteína por dia que faltou, gordura acima da meta, treinos não feitos).
 */
export function feedbackDaSemana(e: EntradaFeedbackSemana, folga: number): string[] {
  exigirNumeroFinito(folga, "folga");
  const frases: string[] = [];
  let caloriasNaMeta = false;
  if (e.mediaComeu !== null) {
    const diff = e.mediaComeu - e.metaKcal;
    if (Math.abs(diff) <= e.metaKcal * folga) caloriasNaMeta = true;
    else frases.push(`Em média, você comeu ${Math.round(Math.abs(diff))} kcal por dia ${diff > 0 ? "acima" : "abaixo"} da meta.`);
  }
  const p = e.proteina;
  const faltaPorDia = p.dias > 0 ? (p.metaG - p.consumidaG) / p.dias : 0;
  if (p.dias > 0 && faltaPorDia > (p.metaG / p.dias) * folga) {
    frases.push(`Faltaram, em média, ${Math.round(faltaPorDia)} g de proteína por dia: ovo, iogurte natural ou frango ajudam a fechar.`);
  } else if (e.gordura && e.gordura.consumidaG > e.gordura.metaG * (1 + folga)) {
    frases.push("A gordura passou da meta na semana: vale escolher opções com menos óleo, queijo e frituras.");
  } else if (e.treinosNaoFeitos > 0) {
    frases.push(e.treinosNaoFeitos === 1
      ? "Um treino planejado não foi feito; o gasto da semana já considera isso."
      : `${e.treinosNaoFeitos} treinos planejados não foram feitos; o gasto da semana já considera isso.`);
  }
  if (frases.length === 0 && (caloriasNaMeta || p.dias > 0)) frases.push("Semana dentro do plano: nada importante a ajustar.");
  return frases;
}
