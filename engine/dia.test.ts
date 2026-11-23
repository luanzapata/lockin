import { describe, expect, it } from "vitest";
import { PARAMETROS as P } from "./config";
import {
  checarPlausibilidade, entraNaCalibracao, entraNasMedias, prazoDetalhamento, prazoExpirado,
  precisaPedirConfirmacao, presumidosSeguidos, saldoAcumulado, saldoDoDia,
} from "./dia";

describe("SPEC 4.4: déficit realizado e saldo", () => {
  it("comer a meta exata dá saldo zero", () => {
    const r = saldoDoDia({ status: "confirmado", gReal: 2400, ingestao: 1900 / 0.9, D: 500 }, P);
    expect(r.contabilizado && r.saldo).toBeCloseTo(0, 9);
  });
  it("confirmado, ingestão 2.000: gasto total 2.600, déficit 600, saldo +100", () => {
    const r = saldoDoDia({ status: "confirmado", gReal: 2400, ingestao: 2000, D: 500 }, P);
    expect(r).toMatchObject({ contabilizado: true, limitadoAZero: false });
    if (r.contabilizado) {
      expect(r.gastoTotalReal).toBeCloseTo(2600, 9);
      expect(r.deficitRealizado).toBeCloseTo(600, 9);
      expect(r.saldo).toBeCloseTo(100, 9);
    }
  });
  it("saldo acumulado ignora dias pendentes", () => {
    const dias = [
      saldoDoDia({ status: "confirmado", gReal: 2400, ingestao: 2000, D: 500 }, P),
      saldoDoDia({ status: "pendente", gReal: 2400, ingestao: 0, D: 500 }, P),
      saldoDoDia({ status: "alterado", gReal: 2400, ingestao: 2300, D: 500 }, P),
    ];
    expect(saldoAcumulado(dias)).toBeCloseTo(100 - 170, 9);
  });
});

describe("SPEC 6.2: status do dia", () => {
  it("presumido nunca cria saldo positivo", () => {
    const r = saldoDoDia({ status: "presumido", gReal: 2400, ingestao: 2000, D: 500 }, P);
    expect(r).toMatchObject({ contabilizado: true, saldo: 0, limitadoAZero: true });
  });
  it("presumido mantém saldo negativo", () => {
    const r = saldoDoDia({ status: "presumido", gReal: 2400, ingestao: 2300, D: 500 }, P);
    expect(r.contabilizado && r.saldo).toBeCloseTo(-170, 9);
  });
  it("pendente não gera saldo e fica fora de calibração e médias", () => {
    expect(saldoDoDia({ status: "pendente", gReal: 2400, ingestao: 2000, D: 500 }, P)).toEqual({
      contabilizado: false, motivo: "alteracao_pendente",
    });
    expect(entraNaCalibracao("pendente")).toBe(false);
    expect(entraNasMedias("pendente")).toBe(false);
  });
  it("calibração usa apenas confirmado e alterado", () => {
    expect(entraNaCalibracao("confirmado")).toBe(true);
    expect(entraNaCalibracao("alterado")).toBe(true);
    expect(entraNaCalibracao("presumido")).toBe(false);
  });
  it("prazo de detalhamento: até o fim do dia seguinte", () => {
    expect(prazoDetalhamento("2026-11-23", P)).toBe("2026-11-24");
    expect(prazoExpirado("2026-11-23", "2026-11-24", P)).toBe(false);
    expect(prazoExpirado("2026-11-23", "2026-11-25", P)).toBe(true);
  });
  it("borda: alteração detalhada depois do prazo vira 'alterado' e volta a contar", () => {
    expect(prazoExpirado("2026-11-20", "2026-11-23", P)).toBe(true);
    const r = saldoDoDia({ status: "alterado", gReal: 2400, ingestao: 2600, D: 500 }, P);
    // gasto total 2.400 + 260 = 2.660; déficit 60; saldo 60 − 500 = −440
    expect(r.contabilizado && r.saldo).toBeCloseTo(-440, 9);
  });
  it("após 3 presumidos seguidos, pede confirmação", () => {
    expect(presumidosSeguidos(["confirmado", "presumido", "presumido", "presumido"])).toBe(3);
    expect(precisaPedirConfirmacao(["confirmado", "presumido", "presumido", "presumido"], P)).toBe(true);
    expect(precisaPedirConfirmacao(["presumido", "presumido", "confirmado"], P)).toBe(false);
  });
  it("plausibilidade: abaixo de metade do basal exige confirmação", () => {
    expect(checarPlausibilidade(899, 1800, P).requerConfirmacao).toBe(true);
    expect(checarPlausibilidade(900, 1800, P).requerConfirmacao).toBe(false);
  });
  it("jejum real (ingestão zero) é possível, mas pede confirmação", () => {
    expect(checarPlausibilidade(0, 1800, P).requerConfirmacao).toBe(true);
    expect(saldoDoDia({ status: "alterado", gReal: 2400, ingestao: 0, D: 500 }, P).contabilizado).toBe(true);
  });
});
