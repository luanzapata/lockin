/**
 * Regras dos resumos (SPEC 6.6 e decisões 42 a 44). Funções puras: recebem números e status, devolvem números.
 */
import type { StatusDia } from "./dia";
import { exigirNumeroFinito } from "./erros";

/**
 * Impacto de um saldo na data de chegada, em dias (SPEC 6.5: X = saldo ÷ D).
 * Positivo: a meta chega mais perto; negativo: mais longe. Sem déficit planejado, não há impacto a medir.
 */
export function impactoEmDias(saldo: number, D: number): number | null {
  exigirNumeroFinito(saldo, "saldo");
  exigirNumeroFinito(D, "D");
  return D > 0 ? saldo / D : null;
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
