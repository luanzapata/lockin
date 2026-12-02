import { describe, expect, it } from "vitest";
import config from "../config/parametros.json";
import { gastoTotal, metaCalorica, metaDoDiaComCardio, metaMinimaSegura } from "./metaCalorica";
import { PARAMETROS } from "./config";
import { avaliarSemaforo } from "./semaforo";

const t = config.parametros.tef.valor;

describe("SPEC 4.3: caso de referência (G = 2.400, D = 500, t = 0,10)", () => {
  const G = 2400;
  const D = 500;
  const meta = metaCalorica(G, D, t);

  it("meta calórica = 2.111,1 kcal", () => {
    expect(meta).toBeCloseTo(2111.1, 1);
  });

  it("TEF = 211,1 kcal", () => {
    expect(t * meta).toBeCloseTo(211.1, 1);
  });

  it("gasto total = 2.611,1 kcal", () => {
    expect(gastoTotal(G, meta, t)).toBeCloseTo(2611.1, 1);
  });

  it("déficit sobre o gasto total = 500 kcal", () => {
    expect(gastoTotal(G, meta, t) - meta).toBeCloseTo(D, 6);
  });
});

describe("metaCalorica: entradas inválidas", () => {
  it("recusa TEF fora de [0, 1)", () => {
    expect(() => metaCalorica(2400, 500, 1)).toThrow(RangeError);
    expect(() => metaCalorica(2400, 500, -0.1)).toThrow(RangeError);
  });
});

describe("decisão 122: meta do dia com cardio", () => {
  const P = PARAMETROS;

  it("a meta mínima segura fica exatamente no limite do déficit máximo do semáforo", () => {
    const G = 3000;
    const meta = metaMinimaSegura(G, P);
    const D = G - meta * (1 - P.tef);
    expect(D).toBeCloseTo(P.deficitMaximoFracaoGastoTotal * gastoTotal(G, meta, P.tef), 6);
    // Um pouco acima da mínima já não é vermelho por déficit.
    const r = avaliarSemaforo({ ritmoPercentualSemana: 0, G, D: G - (meta + 1) * (1 - P.tef), sexo: "masculino" }, P);
    expect(r.motivos).not.toContain("deficit_acima_do_limite");
  });

  it("emagrecer ou definir: cardio normal não muda a meta", () => {
    expect(metaDoDiaComCardio({ metaSemCardio: 2200, cardioKcal: 300, gDoDia: 2700, ganhar: false }, P)).toEqual({ meta: 2200, motivo: "nao_muda" });
  });

  it("emagrecer ou definir: cardio muito grande sobe a meta só até o limite seguro", () => {
    const gDoDia = 4500;
    const r = metaDoDiaComCardio({ metaSemCardio: 2000, cardioKcal: 1800, gDoDia, ganhar: false }, P);
    expect(r.motivo).toBe("limite_seguro");
    expect(r.meta).toBeCloseTo(metaMinimaSegura(gDoDia, P), 6);
    expect(r.meta).toBeLessThan(2000 + 1800);
  });

  it("ganhar massa: o gasto do cardio entra inteiro na meta", () => {
    expect(metaDoDiaComCardio({ metaSemCardio: 3000, cardioKcal: 250, gDoDia: 3000, ganhar: true }, P)).toEqual({ meta: 3250, motivo: "ganho" });
  });

  it("sem cardio, nada muda", () => {
    expect(metaDoDiaComCardio({ metaSemCardio: 2000, cardioKcal: 0, gDoDia: 2400, ganhar: true }, P)).toEqual({ meta: 2000, motivo: "sem_cardio" });
  });
});
