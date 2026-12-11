/**
 * Meta de água (decisão 102). Funções puras: a meta vem dos parâmetros (EFSA), e a garrafa é a da própria pessoa.
 */
import type { Parametros } from "./config";
import { ErroMotor, exigirNumeroFinito, exigirSexo } from "./erros";

/**
 * Quanto beber por dia, em ml (decisão 104): 1 ml por kcal gasta no dia (NRC 1989), então a meta depende do corpo,
 * da rotina e dos treinos de cada pessoa e sobe em dia de treino. Nunca fica abaixo do mínimo da EFSA para o sexo.
 * Sem o gasto (cadastro incompleto), fica no mínimo.
 */
export function metaDeAgua(sexo: "masculino" | "feminino" | null, gastoKcal: number | null, P: Parametros): number {
  if (sexo !== null) exigirSexo(sexo);
  const minimo = sexo === "masculino" ? P.aguaMlPorDiaMasculino : P.aguaMlPorDiaFeminino;
  if (gastoKcal === null) return minimo;
  exigirNumeroFinito(gastoKcal, "gasto do dia");
  return Math.max(minimo, Math.round(gastoKcal * P.aguaMlPorKcal));
}

/** Quantas garrafas por dia: a meta dividida pela garrafa, arredondada para cima (não fica abaixo da meta). */
export function garrafasPorDia(metaMl: number, garrafaMl: number): number {
  exigirNumeroFinito(metaMl, "meta de água");
  exigirNumeroFinito(garrafaMl, "garrafa");
  if (garrafaMl <= 0) throw new ErroMotor("ENTRADA_INVALIDA", "A garrafa precisa ter mais de 0 ml.", { garrafaMl });
  return Math.ceil(metaMl / garrafaMl);
}

/**
 * Espalha as garrafas do dia entre as refeições, para lembrar de beber ao longo do dia: cada posição é "depois desta
 * refeição". A diferença entre as posições é no máximo de uma garrafa, e as que sobram ficam nas primeiras.
 * Sem refeições, tudo fica numa posição só.
 */
export function distribuirGarrafas(garrafas: number, refeicoes: number): number[] {
  if (!Number.isInteger(garrafas) || garrafas < 0) throw new ErroMotor("ENTRADA_INVALIDA", "Garrafas inválidas.", { garrafas });
  const n = Math.max(1, refeicoes);
  const base = Math.floor(garrafas / n);
  const resto = garrafas % n;
  return Array.from({ length: n }, (_, i) => base + (i < resto ? 1 : 0));
}
