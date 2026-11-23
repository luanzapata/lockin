import { describe, expect, it } from "vitest";
import { PARAMETROS as P } from "./config";
import { deficitModoData, deficitModoRitmo } from "./deficit";
import { inicioDaSemana } from "./datas";
import { metaDaSemana, verificarPlanoAlimentar } from "./metaCalorica";

describe("SPEC 4.3: meta fixa na semana, sobre o gasto médio previsto", () => {
  it("semana de 2.400 todos os dias, D 500: meta 2.111,1", () => {
    const r = metaDaSemana(Array(7).fill(2400), 500, P);
    expect(r.gMedio).toBe(2400);
    expect(r.meta).toBeCloseTo(2111.1, 1);
  });
  it("usa a média dos 7 dias", () => {
    const r = metaDaSemana([2200, 2200, 2200, 2200, 2200, 2600, 2700], 500, P);
    expect(r.gMedio).toBeCloseTo(16300 / 7, 9);
  });
  it("semana começa na segunda (decisão 10)", () => {
    expect(inicioDaSemana("2026-11-23")).toBe("2026-11-23"); // segunda
    expect(inicioDaSemana("2026-11-29")).toBe("2026-11-23"); // domingo
    expect(inicioDaSemana("2026-11-30")).toBe("2026-11-30"); // segunda seguinte
  });
});

describe("SPEC 3.5: plano alimentar x meta (aviso acima de 10%)", () => {
  it("exatamente 10% não avisa", () => {
    expect(verificarPlanoAlimentar(2310, 2100, P).aviso).toBe(false);
  });
  it("acima de 10% avisa, para mais ou para menos", () => {
    expect(verificarPlanoAlimentar(2311, 2100, P).aviso).toBe(true);
    expect(verificarPlanoAlimentar(1889, 2100, P).aviso).toBe(true);
  });
});

describe("SPEC 4.3 e 4.5: modo por data", () => {
  const r = deficitModoData({ pesoTendencia: 90, pesoAlvo: 80, hoje: "2026-01-05", dataAlvo: "2026-06-08" }, P);
  it("10 kg em 154 dias: D = 77.000 ÷ 154 = 500 kcal/dia", () => {
    expect(r.diasRestantes).toBe(154);
    expect(r.D).toBeCloseTo(500, 9);
  });
  it("ritmo necessário = 10 ÷ 154 × 7 ÷ 90 × 100 ≈ 0,505%/semana", () => {
    expect(r.ritmoPercentualSemana).toBeCloseTo(0.50505, 4);
  });
  it("borda: meta já atingida → D = 0", () => {
    const a = deficitModoData({ pesoTendencia: 79.9, pesoAlvo: 80, hoje: "2026-01-05", dataAlvo: "2026-06-08" }, P);
    expect(a.metaAtingida).toBe(true);
    expect(a.D).toBe(0);
  });
  it("data-alvo hoje ou no passado é recusada", () => {
    expect(() => deficitModoData({ pesoTendencia: 90, pesoAlvo: 80, hoje: "2026-01-05", dataAlvo: "2026-01-05" }, P)).toThrow(
      expect.objectContaining({ codigo: "DATA_ALVO_PASSADA" }),
    );
  });
});

describe("SPEC 4.6: modo por ritmo", () => {
  it("0,5 kg/semana: D = 550 kcal/dia e chegada em 140 dias", () => {
    const r = deficitModoRitmo({ pesoTendencia: 90, pesoAlvo: 80, hoje: "2026-01-05", ritmo: { unidade: "kg", valor: 0.5 } }, P);
    expect(r.D).toBeCloseTo(550, 9);
    expect(r.diasRestantes).toBe(140);
    expect(r.dataAlvo).toBe("2026-05-25");
  });
  it("1% por semana a 90 kg = 0,9 kg/semana, D = 990, 78 dias", () => {
    const r = deficitModoRitmo({ pesoTendencia: 90, pesoAlvo: 80, hoje: "2026-01-05", ritmo: { unidade: "percentual", valor: 1 } }, P);
    expect(r.D).toBeCloseTo(990, 9);
    expect(r.ritmoPercentualSemana).toBeCloseTo(1, 9);
    expect(r.diasRestantes).toBe(78);
  });
});
