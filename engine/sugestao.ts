/**
 * SPEC 5: quando a meta fica no vermelho, o app sugere uma data mais distante.
 * Procura a primeira data (dia a dia) em que a meta deixa de ser vermelha e a primeira em que fica verde.
 * Sem o gasto (G), usa só o critério de ritmo.
 */
import type { Parametros, Sexo } from "./config";
import { type Data, somarDias } from "./datas";
import { deficitModoData } from "./deficit";
import { type Cor, avaliarSemaforo, corPorRitmo } from "./semaforo";

export interface SugestaoDatas {
  /** Primeira data que não é vermelha (pode ser amarela). */
  primeiraSegura: Data | null;
  /** Primeira data verde. */
  primeiraVerde: Data | null;
}

export function sugerirDatas(
  e: { pesoTendencia: number; pesoAlvo: number; hoje: Data; G: number | null; sexo: Sexo; limiteDias?: number },
  P: Parametros,
): SugestaoDatas {
  const limite = e.limiteDias ?? 3650;
  let primeiraSegura: Data | null = null;
  for (let dias = 1; dias <= limite; dias++) {
    const dataAlvo = somarDias(e.hoje, dias);
    const plano = deficitModoData({ pesoTendencia: e.pesoTendencia, pesoAlvo: e.pesoAlvo, hoje: e.hoje, dataAlvo }, P);
    if (plano.metaAtingida) return { primeiraSegura: e.hoje, primeiraVerde: e.hoje };
    const cor: Cor =
      e.G === null
        ? corPorRitmo(plano.ritmoPercentualSemana, P).cor
        : avaliarSemaforo({ ritmoPercentualSemana: plano.ritmoPercentualSemana, G: e.G, D: plano.D, sexo: e.sexo }, P).cor;
    if (cor !== "vermelho" && primeiraSegura === null) primeiraSegura = dataAlvo;
    if (cor === "verde") return { primeiraSegura: primeiraSegura ?? dataAlvo, primeiraVerde: dataAlvo };
  }
  return { primeiraSegura, primeiraVerde: null };
}
