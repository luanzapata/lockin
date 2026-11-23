/**
 * Meta calórica diária (SPEC seção 4.3).
 *
 * Meta = (G − D) ÷ (1 − t)
 *   G: gasto do dia sem o efeito térmico dos alimentos (kcal)
 *   D: déficit desejado sobre o gasto total (kcal/dia)
 *   t: TEF, fração da ingestão (vem da configuração, nunca fixo no código)
 */
export function metaCalorica(G: number, D: number, t: number): number {
  if (!(t >= 0 && t < 1)) {
    throw new RangeError(`TEF inválido: ${t}. Deve estar entre 0 e 1 (exclusive).`);
  }
  return (G - D) / (1 - t);
}

/** Gasto total = G + t × ingestão (SPEC seção 4.3). */
export function gastoTotal(G: number, ingestao: number, t: number): number {
  return G + t * ingestao;
}
