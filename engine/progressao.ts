/**
 * Progressão de carga (decisão 76): a partir das séries registradas de um exercício (data, repetições, peso),
 * resume cada sessão e compara a última com a anterior. Só contas simples: maior peso, volume (repetições × peso)
 * e repetições no maior peso. Nenhuma estimativa de força máxima (exigiria fórmula com fonte). Função pura.
 */

export interface SerieRegistrada {
  data: string;
  serie: number;
  repeticoes: number;
  pesoKg: number | null;
}

export interface SessaoResumo {
  data: string;
  series: number;
  maiorPesoKg: number | null;
  repeticoesNoMaiorPeso: number | null;
  /** Soma de repetições × peso das séries com peso. */
  volumeKg: number;
  repeticoesTotais: number;
}

export function resumirSessoes(series: SerieRegistrada[]): SessaoResumo[] {
  const porData = new Map<string, SerieRegistrada[]>();
  for (const s of series) porData.set(s.data, [...(porData.get(s.data) ?? []), s]);
  return [...porData.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([data, lista]) => {
      const comPeso = lista.filter((s) => s.pesoKg !== null && s.pesoKg > 0);
      const maior = comPeso.length ? Math.max(...comPeso.map((s) => s.pesoKg!)) : null;
      return {
        data,
        series: lista.length,
        maiorPesoKg: maior,
        repeticoesNoMaiorPeso: maior === null ? null : Math.max(...comPeso.filter((s) => s.pesoKg === maior).map((s) => s.repeticoes)),
        volumeKg: comPeso.reduce((t, s) => t + s.repeticoes * s.pesoKg!, 0),
        repeticoesTotais: lista.reduce((t, s) => t + s.repeticoes, 0),
      };
    });
}

export type Tendencia = "subiu" | "manteve" | "caiu" | "primeira";

/** Compara a última sessão com a anterior: pelo maior peso; com o mesmo peso, pelas repetições nele. */
export function progressaoDoExercicio(series: SerieRegistrada[]) {
  const sessoes = resumirSessoes(series);
  const ultima = sessoes.at(-1) ?? null;
  const anterior = sessoes.at(-2) ?? null;
  const melhorPesoKg = sessoes.reduce<number | null>((m, s) => (s.maiorPesoKg !== null && (m === null || s.maiorPesoKg > m) ? s.maiorPesoKg : m), null);
  let tendencia: Tendencia = "primeira";
  if (ultima && anterior) {
    const a = anterior.maiorPesoKg ?? 0;
    const u = ultima.maiorPesoKg ?? 0;
    if (u > a) tendencia = "subiu";
    else if (u < a) tendencia = "caiu";
    else {
      const ra = anterior.repeticoesNoMaiorPeso ?? anterior.repeticoesTotais;
      const ru = ultima.repeticoesNoMaiorPeso ?? ultima.repeticoesTotais;
      tendencia = ru > ra ? "subiu" : ru < ra ? "caiu" : "manteve";
    }
  }
  return { sessoes, ultima, anterior, melhorPesoKg, tendencia };
}
