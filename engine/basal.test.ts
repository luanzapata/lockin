import { describe, expect, it } from "vitest";
import { PARAMETROS as P } from "./config";
import { calcularTmb, imc, tmbKatchMcArdle, tmbMifflinStJeor, validarPesoAlvo } from "./basal";
import { idadeEmAnos } from "./datas";

describe("SPEC 4.1: Mifflin-St Jeor", () => {
  it("homem 80 kg, 180 cm, 30 anos = 1.780 kcal", () => {
    expect(tmbMifflinStJeor("masculino", 80, 180, 30)).toBeCloseTo(1780, 6);
  });
  it("mulher 60 kg, 165 cm, 25 anos = 1.345,25 kcal", () => {
    expect(tmbMifflinStJeor("feminino", 60, 165, 25)).toBeCloseTo(1345.25, 6);
  });
});

describe("SPEC 4.1: Katch-McArdle só com método confiável", () => {
  it("80 kg com 20% de gordura = 370 + 21,6 × 64 = 1.752,4 kcal", () => {
    expect(tmbKatchMcArdle(80, 20)).toBeCloseTo(1752.4, 6);
  });
  it("DEXA: usa Katch-McArdle", () => {
    const r = calcularTmb({ sexo: "masculino", pesoKg: 80, alturaCm: 180, idade: 30, gordura: { percentual: 20, metodo: "dexa" } }, P);
    expect(r.formula).toBe("katch-mcardle");
    expect(r.tmb).toBeCloseTo(1752.4, 6);
  });
  it("balança doméstica: mantém Mifflin e mostra Katch só como comparação", () => {
    const r = calcularTmb({ sexo: "masculino", pesoKg: 80, alturaCm: 180, idade: 30, gordura: { percentual: 20, metodo: "balanca_domestica" } }, P);
    expect(r.formula).toBe("mifflin-st-jeor");
    expect(r.tmb).toBeCloseTo(1780, 6);
    expect(r.katchComparacao).toBeCloseTo(1752.4, 6);
  });
  it("sem percentual de gordura: Mifflin, sem comparação", () => {
    const r = calcularTmb({ sexo: "feminino", pesoKg: 60, alturaCm: 165, idade: 25 }, P);
    expect(r).toEqual({ tmb: 1345.25, formula: "mifflin-st-jeor" });
  });
  it("recusa percentual de gordura fora de 0 a 100", () => {
    expect(() => tmbKatchMcArdle(80, 0)).toThrow();
    expect(() => tmbKatchMcArdle(80, 100)).toThrow();
  });
});

describe("SPEC 3.1: idade calculada pela data de nascimento", () => {
  it("faz aniversário no dia certo", () => {
    expect(idadeEmAnos("1996-11-24", "2026-11-23")).toBe(29);
    expect(idadeEmAnos("1996-11-23", "2026-11-23")).toBe(30);
  });
  it("nascido em 29/02", () => {
    expect(idadeEmAnos("2004-02-29", "2026-02-28")).toBe(21);
    expect(idadeEmAnos("2004-02-29", "2026-03-01")).toBe(22);
  });
});

describe("SPEC 3.2: IMC do peso-alvo", () => {
  it("IMC de 70 kg e 175 cm ≈ 22,86", () => {
    expect(imc(70, 175)).toBeCloseTo(22.857, 3);
  });
  it("bloqueia peso-alvo com IMC abaixo de 18,5", () => {
    expect(validarPesoAlvo(56, 175, P).aceito).toBe(false);
  });
  it("aceita IMC exatamente 18,5", () => {
    expect(validarPesoAlvo(56.65625, 175, P).aceito).toBe(true);
  });
});

describe("Sexo inválido é recusado (revisão de 11/12/2026)", () => {
  it.each(["male", "M", "Masculino", ""])("\"%s\" lança ENTRADA_INVALIDA em vez de virar feminino", (sexo) => {
    expect(() => tmbMifflinStJeor(sexo as never, 80, 180, 30)).toThrow(/Sexo deve ser/);
  });
});
