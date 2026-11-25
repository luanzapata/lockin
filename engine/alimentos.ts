/**
 * Calorias de uma porção a partir do valor por 100 g de uma base nutricional (SPEC 3.5 e decisão 28).
 * A base (TACO) fornece os valores; o motor só faz a proporção.
 */
import { exigirNumeroFinito, exigirPositivo } from "./erros";

export function kcalDaPorcao(kcalPor100g: number, gramas: number): number {
  exigirNumeroFinito(kcalPor100g, "calorias por 100 g");
  exigirPositivo(gramas, "quantidade em gramas");
  return (kcalPor100g * gramas) / 100;
}

/** Macronutrientes por 100 g (TACO). Valor null = a tabela não informa. */
export interface Macros {
  proteinaG: number | null;
  carboidratoG: number | null;
  lipidiosG: number | null;
}

/** Macronutrientes de uma porção em gramas (decisão 56): a mesma proporção das calorias. */
export function macrosDaPorcao(por100g: Macros, gramas: number): Macros {
  exigirPositivo(gramas, "quantidade em gramas");
  const f = (v: number | null) => (v === null ? null : (v * gramas) / 100);
  return { proteinaG: f(por100g.proteinaG), carboidratoG: f(por100g.carboidratoG), lipidiosG: f(por100g.lipidiosG) };
}

/** Soma macros; um valor desconhecido (null) conta como zero, e `completo` diz se faltou algum. */
export function somarMacros(lista: Macros[]): Macros & { completo: boolean } {
  const soma = (k: keyof Macros) => lista.reduce((s, m) => s + (m[k] ?? 0), 0);
  const completo = lista.every((m) => m.proteinaG !== null && m.carboidratoG !== null && m.lipidiosG !== null);
  return { proteinaG: soma("proteinaG"), carboidratoG: soma("carboidratoG"), lipidiosG: soma("lipidiosG"), completo };
}

export type AvisoRefeicao = "muito_acima" | "muito_abaixo" | "pouca_proteina";

/**
 * Compara uma refeição comida com as opções do plano para ela (decisão 77). Avisa quando as calorias passam
 * da maior opção ou ficam abaixo da menor além da fração do parâmetro, ou quando a proteína fica abaixo da opção
 * com menos proteína além da mesma fração. Dentro da faixa das opções, nenhum aviso. Só informa; não bloqueia.
 */
export function compararComAsOpcoes(
  comida: { kcal: number; proteinaG: number | null },
  opcoes: { kcal: number; proteinaG: number | null }[],
  fracao: number,
): { avisos: AvisoRefeicao[]; menorKcal: number; maiorKcal: number; menorProteinaG: number | null } {
  exigirNumeroFinito(comida.kcal, "calorias da refeição");
  if (opcoes.length === 0) return { avisos: [], menorKcal: 0, maiorKcal: 0, menorProteinaG: null };
  const menorKcal = Math.min(...opcoes.map((o) => o.kcal));
  const maiorKcal = Math.max(...opcoes.map((o) => o.kcal));
  const prots = opcoes.map((o) => o.proteinaG).filter((p): p is number => p !== null);
  const menorProteinaG = prots.length ? Math.min(...prots) : null;
  const avisos: AvisoRefeicao[] = [];
  if (comida.kcal > maiorKcal * (1 + fracao)) avisos.push("muito_acima");
  if (comida.kcal < menorKcal * (1 - fracao)) avisos.push("muito_abaixo");
  if (menorProteinaG !== null && comida.proteinaG !== null && comida.proteinaG < menorProteinaG * (1 - fracao)) avisos.push("pouca_proteina");
  return { avisos, menorKcal, maiorKcal, menorProteinaG };
}
