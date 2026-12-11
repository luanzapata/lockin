import { describe, expect, it } from "vitest";
import { PARAMETROS as P } from "./config";
import { somarDias } from "./datas";
import { type RegistroPeso, pesoTendencia, projecaoChegada, ritmoReal } from "./peso";

const INICIO = "2026-01-01";
/** 30 dias caindo 0,1 kg/dia a partir de 90 kg. */
const queda: RegistroPeso[] = Array.from({ length: 30 }, (_, i) => ({ data: somarDias(INICIO, i), kg: 90 - 0.1 * i }));
const hoje = somarDias(INICIO, 29);

describe("SPEC 4.7: peso tendência (média móvel de 7 dias)", () => {
  it("média dos registros nos 7 dias que terminam na data", () => {
    // dias 23 a 29 → média = 90 − 0,1 × 26 = 87,4
    expect(pesoTendencia(queda, hoje, P)).toBeCloseTo(87.4, 9);
  });
  it("ignora registros fora da janela e funciona com dias faltando", () => {
    const poucos = [{ data: "2026-01-01", kg: 100 }, { data: "2026-01-10", kg: 80 }, { data: "2026-01-12", kg: 82 }];
    expect(pesoTendencia(poucos, "2026-01-12", P)).toBeCloseTo(81, 9);
  });
  it("sem registros na janela → null", () => {
    expect(pesoTendencia(queda, "2026-03-01", P)).toBeNull();
  });
});

describe("SPEC 4.7: ritmo real (14 dias) e projeção", () => {
  it("queda de 0,1 kg/dia → −0,7 kg/semana", () => {
    expect(ritmoReal(queda, hoje, P)?.kgPorSemana).toBeCloseTo(-0.7, 9);
  });
  it("projeção: de 87,4 até 85,55 a 0,7 kg/semana = 18,5 → 19 dias", () => {
    const r = projecaoChegada({ pesoTendencia: 87.4, pesoAlvo: 85.55, ritmo: ritmoReal(queda, hoje, P), hoje }, P);
    expect(r).toEqual({ tipo: "data", data: somarDias(hoje, 19), dias: 19 });
  });
  it("dados insuficientes quando não há 14 dias de histórico", () => {
    const curto = queda.slice(-5);
    expect(ritmoReal(curto, hoje, P)).toBeNull();
    expect(projecaoChegada({ pesoTendencia: 87.4, pesoAlvo: 80, ritmo: null, hoje }, P).tipo).toBe("dados_insuficientes");
  });
  it("peso estável → sem queda, sem data", () => {
    const estavel = queda.map((r) => ({ ...r, kg: 85 }));
    expect(projecaoChegada({ pesoTendencia: 85, pesoAlvo: 80, ritmo: ritmoReal(estavel, hoje, P), hoje }, P).tipo).toBe("sem_queda");
  });
  it("borda: meta já atingida", () => {
    expect(projecaoChegada({ pesoTendencia: 79.9, pesoAlvo: 80, ritmo: { kgPorSemana: -0.5, percentualPorSemana: -0.6 }, hoje }, P))
      .toEqual({ tipo: "atingida", data: hoje });
  });
});

describe("Peso inválido fora da janela não quebra a média (revisão de 11/12/2026)", () => {
  it("um registro de 0 kg antigo é ignorado", () => {
    const comErroAntigo: RegistroPeso[] = [{ data: INICIO, kg: 0 }, ...queda.slice(1)];
    expect(pesoTendencia(comErroAntigo, hoje, P)).toBeCloseTo(87.4, 9);
  });
  it("um registro de 0 kg dentro da janela continua sendo recusado", () => {
    const comErroRecente: RegistroPeso[] = [...queda.slice(0, -1), { data: hoje, kg: 0 }];
    expect(() => pesoTendencia(comErroRecente, hoje, P)).toThrow();
  });
});
