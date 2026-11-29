import { describe, expect, it } from "vitest";
import { distribuirGarrafas, garrafasPorDia, metaDeAgua } from "./agua";
import { PARAMETROS } from "./config";

describe("meta de água (decisão 102)", () => {
  it("decisão 104: 1 ml por kcal gasta no dia, nunca abaixo do mínimo da EFSA para o sexo", () => {
    expect(metaDeAgua("masculino", 2264, PARAMETROS)).toBe(2264);
    expect(metaDeAgua("masculino", 2600, PARAMETROS)).toBe(2600); // dia de treino: gasto maior, mais água
    expect(metaDeAgua("masculino", 1800, PARAMETROS)).toBe(2000);
    expect(metaDeAgua("feminino", 1500, PARAMETROS)).toBe(1600);
    expect(metaDeAgua("feminino", null, PARAMETROS)).toBe(1600);
  });
  it("garrafas por dia arredondam para cima, para não ficar abaixo da meta", () => {
    expect(garrafasPorDia(2000, 500)).toBe(4);
    expect(garrafasPorDia(2000, 600)).toBe(4);
    expect(garrafasPorDia(1600, 1000)).toBe(2);
    expect(() => garrafasPorDia(2000, 0)).toThrow();
  });
  it("espalha as garrafas entre as refeições, com diferença de no máximo uma", () => {
    expect(distribuirGarrafas(4, 4)).toEqual([1, 1, 1, 1]);
    expect(distribuirGarrafas(5, 4)).toEqual([2, 1, 1, 1]);
    expect(distribuirGarrafas(2, 4)).toEqual([1, 1, 0, 0]);
    expect(distribuirGarrafas(3, 0)).toEqual([3]);
  });
});
