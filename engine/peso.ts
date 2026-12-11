/**
 * Peso tendência, ritmo real e projeção de chegada (SPEC 4.7).
 */
import type { Parametros } from "./config";
import { type Data, diasEntre, somarDias, validarData } from "./datas";
import { exigirPositivo } from "./erros";

export interface RegistroPeso {
  data: Data;
  kg: number;
}

/**
 * Média móvel dos registros de peso com data dentro da janela que termina em `data`
 * (inclusive). Sem registro na janela, retorna null.
 */
export function pesoTendencia(registros: RegistroPeso[], data: Data, P: Parametros): number | null {
  validarData(data);
  const inicio = somarDias(data, -(P.janelaMediaMovelDias - 1));
  // Só os pesos que entram na média são validados: um registro inválido antigo não quebra a conta de hoje.
  const naJanela = registros.filter((r) => diasEntre(inicio, r.data) >= 0 && diasEntre(r.data, data) >= 0);
  naJanela.forEach((r) => exigirPositivo(r.kg, "peso"));
  if (naJanela.length === 0) return null;
  return naJanela.reduce((s, r) => s + r.kg, 0) / naJanela.length;
}

export interface RitmoReal {
  /** Variação do peso tendência por semana (negativo = perdendo). */
  kgPorSemana: number;
  percentualPorSemana: number;
}

/**
 * Ritmo real: variação do peso tendência entre hoje e o início da janela configurada
 * (decisão fechada 15). Sem dados nas duas pontas, retorna null ("dados insuficientes").
 */
export function ritmoReal(registros: RegistroPeso[], hoje: Data, P: Parametros): RitmoReal | null {
  const janela = P.janelaRitmoRealDias;
  const atual = pesoTendencia(registros, hoje, P);
  const anterior = pesoTendencia(registros, somarDias(hoje, -janela), P);
  if (atual === null || anterior === null) return null;
  const kgPorSemana = ((atual - anterior) / janela) * 7;
  return { kgPorSemana, percentualPorSemana: (kgPorSemana / atual) * 100 };
}

export type Projecao =
  | { tipo: "atingida"; data: Data }
  | { tipo: "data"; data: Data; dias: number }
  | { tipo: "sem_queda" }
  /** Ganhar massa (decisão 111): o peso não está subindo no ritmo atual. */
  | { tipo: "sem_subida" }
  | { tipo: "dados_insuficientes" };

/**
 * Data estimada em que o peso tendência alcança o alvo mantendo o ritmo real atual (para cima, ao ganhar massa).
 * Decisão 130: um ritmo quase zero (até sobra de arredondamento) que passaria de `projecaoMaximaDias` é peso parado.
 */
export function projecaoChegada(
  e: { pesoTendencia: number | null; pesoAlvo: number; ritmo: RitmoReal | null; hoje: Data; ganhar?: boolean },
  P: Parametros,
): Projecao {
  if (e.pesoTendencia === null || e.ritmo === null) return { tipo: "dados_insuficientes" };
  if (e.ganhar) {
    if (e.pesoTendencia >= e.pesoAlvo) return { tipo: "atingida", data: e.hoje };
    if (e.ritmo.kgPorSemana <= 0) return { tipo: "sem_subida" };
    const dias = Math.ceil(((e.pesoAlvo - e.pesoTendencia) / e.ritmo.kgPorSemana) * 7);
    if (dias > P.projecaoMaximaDias) return { tipo: "sem_subida" };
    return { tipo: "data", data: somarDias(e.hoje, dias), dias };
  }
  if (e.pesoTendencia <= e.pesoAlvo) return { tipo: "atingida", data: e.hoje };
  if (e.ritmo.kgPorSemana >= 0) return { tipo: "sem_queda" };
  const dias = Math.ceil(((e.pesoTendencia - e.pesoAlvo) / -e.ritmo.kgPorSemana) * 7);
  if (dias > P.projecaoMaximaDias) return { tipo: "sem_queda" };
  return { tipo: "data", data: somarDias(e.hoje, dias), dias };
}
