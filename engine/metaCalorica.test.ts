import { describe, expect, it } from "vitest";
import config from "../config/parametros.json";
import { gastoTotal, metaCalorica } from "./metaCalorica";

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
