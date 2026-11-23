/**
 * Meta calórica diária (SPEC 4.3) e conferência do plano alimentar (SPEC 3.5).
 *
 * Meta = (G − D) ÷ (1 − t)
 *   G: gasto do dia sem o efeito térmico dos alimentos (kcal)
 *   D: déficit desejado sobre o gasto total (kcal/dia)
 *   t: TEF, fração da ingestão (vem da configuração, nunca fixo no código)
 */
import type { Parametros } from "./config";
import { ErroMotor, exigirNumeroFinito, exigirPositivo } from "./erros";

export function metaCalorica(G: number, D: number, t: number): number {
  exigirNumeroFinito(G, "G");
  exigirNumeroFinito(D, "D");
  if (!(t >= 0 && t < 1)) {
    throw new RangeError(`TEF inválido: ${t}. Deve estar entre 0 e 1 (exclusive).`);
  }
  return (G - D) / (1 - t);
}

/** Gasto total = G + t × ingestão (SPEC 4.3). */
export function gastoTotal(G: number, ingestao: number, t: number): number {
  return G + t * ingestao;
}

/**
 * SPEC 4.3: a meta é fixa dentro da semana (segunda a domingo), calculada sobre o gasto médio
 * previsto dos 7 dias. O basal é recalculado na mesma ocasião (decisão fechada 13).
 */
export function metaDaSemana(gastosPrevistos: number[], D: number, P: Parametros) {
  if (gastosPrevistos.length !== 7) {
    throw new ErroMotor("ENTRADA_INVALIDA", "A semana precisa de 7 gastos previstos.", { dias: gastosPrevistos.length });
  }
  gastosPrevistos.forEach((g, i) => exigirPositivo(g, `G do dia ${i + 1}`));
  const gMedio = gastosPrevistos.reduce((s, g) => s + g, 0) / 7;
  return { gMedio, meta: metaCalorica(gMedio, D, P.tef) };
}

/** SPEC 3.5: avisa quando o total do plano alimentar difere da meta mais que a fração configurada. */
export function verificarPlanoAlimentar(totalPlanoKcal: number, metaKcal: number, P: Parametros) {
  exigirNumeroFinito(totalPlanoKcal, "total do plano");
  exigirPositivo(metaKcal, "meta");
  const diferenca = totalPlanoKcal - metaKcal;
  const fracao = Math.abs(diferenca) / metaKcal;
  return { diferenca, fracao, aviso: fracao > P.avisoPlanoAlimentarFracao };
}
