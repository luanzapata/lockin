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
