/**
 * Déficit diário necessário e ritmo (SPEC 4.3, 4.5 e 4.6).
 */
import type { Parametros } from "./config";
import { type Data, diasEntre, somarDias } from "./datas";
import { ErroMotor, exigirPositivo } from "./erros";

export interface PlanoDeficit {
  kgAPerder: number;
  /** Déficit diário D (kcal/dia). */
  D: number;
  ritmoKgSemana: number;
  /** Ritmo semanal necessário em % do peso tendência atual: define a cor do semáforo. */
  ritmoPercentualSemana: number;
  dataAlvo: Data;
  diasRestantes: number;
  metaAtingida: boolean;
}

/** Ritmo semanal (% do peso) correspondente a um déficit diário D. */
export function ritmoPercentualDeDeficit(D: number, pesoTendencia: number, P: Parametros): number {
  exigirPositivo(pesoTendencia, "peso tendência");
  return ((D * 7) / P.kcalPorKgGordura / pesoTendencia) * 100;
}

function metaJaAtingida(hoje: Data): PlanoDeficit {
  return { kgAPerder: 0, D: 0, ritmoKgSemana: 0, ritmoPercentualSemana: 0, dataAlvo: hoje, diasRestantes: 0, metaAtingida: true };
}

/**
 * Objetivos de manter o peso (decisão 47: manter, ou trocar gordura por músculo): déficit zero.
 * A meta calórica fica no gasto do dia (com TEF); não há data de chegada.
 */
export function deficitManutencao(hoje: Data): PlanoDeficit {
  return { kgAPerder: 0, D: 0, ritmoKgSemana: 0, ritmoPercentualSemana: 0, dataAlvo: hoje, diasRestantes: 0, metaAtingida: false };
}

/** Modo por data (SPEC 4.3 e 4.5): D = (peso tendência − alvo) × kcal/kg ÷ dias restantes. */
export function deficitModoData(
  e: { pesoTendencia: number; pesoAlvo: number; hoje: Data; dataAlvo: Data },
  P: Parametros,
): PlanoDeficit {
  exigirPositivo(e.pesoTendencia, "peso tendência");
  exigirPositivo(e.pesoAlvo, "peso-alvo");
  const kg = e.pesoTendencia - e.pesoAlvo;
  if (kg <= 0) return metaJaAtingida(e.hoje);
  const dias = diasEntre(e.hoje, e.dataAlvo);
  if (dias <= 0) {
    throw new ErroMotor("DATA_ALVO_PASSADA", "A data-alvo precisa ser depois de hoje.", { hoje: e.hoje, dataAlvo: e.dataAlvo });
  }
  const D = (kg * P.kcalPorKgGordura) / dias;
  return {
    kgAPerder: kg,
    D,
    ritmoKgSemana: (kg / dias) * 7,
    ritmoPercentualSemana: ((kg / dias) * 7 / e.pesoTendencia) * 100,
    dataAlvo: e.dataAlvo,
    diasRestantes: dias,
    metaAtingida: false,
  };
}

/**
 * Modo por ritmo (SPEC 4.6): o usuário escolhe kg/semana ou % do peso por semana;
 * o app calcula D e a data projetada (arredondada para cima, em dias inteiros).
 */
export function deficitModoRitmo(
  e: { pesoTendencia: number; pesoAlvo: number; hoje: Data; ritmo: { unidade: "kg" | "percentual"; valor: number } },
  P: Parametros,
): PlanoDeficit {
  exigirPositivo(e.pesoTendencia, "peso tendência");
  exigirPositivo(e.pesoAlvo, "peso-alvo");
  exigirPositivo(e.ritmo.valor, "ritmo");
  const kg = e.pesoTendencia - e.pesoAlvo;
  if (kg <= 0) return metaJaAtingida(e.hoje);
  const ritmoKg = e.ritmo.unidade === "kg" ? e.ritmo.valor : (e.ritmo.valor / 100) * e.pesoTendencia;
  const dias = Math.ceil((kg / ritmoKg) * 7);
  return {
    kgAPerder: kg,
    D: (ritmoKg * P.kcalPorKgGordura) / 7,
    ritmoKgSemana: ritmoKg,
    ritmoPercentualSemana: (ritmoKg / e.pesoTendencia) * 100,
    dataAlvo: somarDias(e.hoje, dias),
    diasRestantes: dias,
    metaAtingida: false,
  };
}
