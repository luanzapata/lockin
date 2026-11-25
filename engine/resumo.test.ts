import { describe, expect, it } from "vitest";
import { aderencia, deficitDoPeriodo, deficitFeito, impactoEmDias, metaSemanalBatida } from "./resumo";

describe("impacto do saldo na data (SPEC 6.5)", () => {
  it("saldo ÷ déficit diário planejado", () => {
    expect(impactoEmDias(1000, 500)).toBe(2);
    expect(impactoEmDias(-250, 500)).toBe(-0.5);
  });
  it("sem déficit planejado (meta atingida), não há impacto", () => {
    expect(impactoEmDias(300, 0)).toBeNull();
  });
});

describe("meta semanal batida (decisão 43)", () => {
  it("soma dos saldos contabilizados não negativa", () => {
    expect(metaSemanalBatida([-100, 50, 50])).toBe(true);
    expect(metaSemanalBatida([-100, 50])).toBe(false);
  });
  it("sem dias contabilizados, ainda não há resposta", () => {
    expect(metaSemanalBatida([])).toBeNull();
  });
});

describe("aderência (decisão 44)", () => {
  it("conta registrados, presumidos e pendentes; dia pendente fica fora dos contabilizados", () => {
    expect(
      aderencia([
        { status: "confirmado", saldo: 10 },
        { status: "alterado", saldo: -20 },
        { status: "presumido", saldo: 0 },
        { status: "pendente", saldo: null },
      ]),
    ).toEqual({ dias: 4, registrados: 2, presumidos: 1, pendentes: 1, noPlanoOuMelhor: 2, contabilizados: 3 });
  });
});

describe("déficit feito (decisão 79)", () => {
  it("é o planejado mais o saldo; negativo é superávit", () => {
    expect(deficitFeito(-79, 481)).toBe(402);
    expect(deficitFeito(-600, 481)).toBe(-119);
    expect(deficitFeito(0, 481)).toBe(481);
  });
  it("no período soma só os dias contabilizados", () => {
    expect(deficitDoPeriodo([{ saldo: -79, deficitPlanejado: 481 }, { saldo: null, deficitPlanejado: null }, { saldo: 20, deficitPlanejado: 481 }]))
      .toEqual({ feito: 903, planejado: 962 });
    expect(deficitDoPeriodo([{ saldo: null, deficitPlanejado: null }])).toBeNull();
  });
});
