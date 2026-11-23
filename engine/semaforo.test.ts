import { describe, expect, it } from "vitest";
import { PARAMETROS as P } from "./config";
import { avaliarSemaforo } from "./semaforo";

const base = { G: 2400, D: 500, sexo: "masculino" as const };

describe("SPEC 5: cor pelo ritmo (limites exatos ficam na cor mais segura)", () => {
  it("0,50% → verde", () => expect(avaliarSemaforo({ ...base, ritmoPercentualSemana: 0.5 }, P).cor).toBe("verde"));
  it("exatamente 0,75% → verde", () => expect(avaliarSemaforo({ ...base, ritmoPercentualSemana: 0.75 }, P).cor).toBe("verde"));
  it("0,76% → amarelo", () => expect(avaliarSemaforo({ ...base, ritmoPercentualSemana: 0.76 }, P).cor).toBe("amarelo"));
  it("exatamente 1,0% → amarelo", () => expect(avaliarSemaforo({ ...base, ritmoPercentualSemana: 1.0 }, P).cor).toBe("amarelo"));
  it("1,01% → vermelho", () => {
    const r = avaliarSemaforo({ ...base, ritmoPercentualSemana: 1.01 }, P);
    expect(r.cor).toBe("vermelho");
    expect(r.motivos).toContain("ritmo_acima_do_limite");
  });
});

describe("SPEC 5: vermelho pelo piso calórico", () => {
  it("mulher: meta 1.333 (acima de 1.200) não dispara", () => {
    expect(avaliarSemaforo({ G: 1700, D: 500, sexo: "feminino", ritmoPercentualSemana: 0.5 }, P).motivos).not.toContain("abaixo_do_piso");
  });
  it("mulher: meta 1.111 (abaixo de 1.200) → vermelho", () => {
    const r = avaliarSemaforo({ G: 1500, D: 500, sexo: "feminino", ritmoPercentualSemana: 0.5 }, P);
    expect(r.cor).toBe("vermelho");
    expect(r.motivos).toContain("abaixo_do_piso");
  });
  it("homem: meta 1.444 (abaixo de 1.500) → vermelho", () => {
    const r = avaliarSemaforo({ G: 1800, D: 500, sexo: "masculino", ritmoPercentualSemana: 0.5 }, P);
    expect(r.metaCalorica).toBeCloseTo(1444.4, 1);
    expect(r.motivos).toContain("abaixo_do_piso");
  });
});

describe("SPEC 5: vermelho pelo déficit acima de 25% do gasto total com TEF", () => {
  it("G 3.000, D 800: limite 811,1 → não dispara", () => {
    const r = avaliarSemaforo({ G: 3000, D: 800, sexo: "masculino", ritmoPercentualSemana: 0.5 }, P);
    expect(r.deficitMaximo).toBeCloseTo(811.1, 1);
    expect(r.motivos).not.toContain("deficit_acima_do_limite");
  });
  it("G 3.000, D 900: limite 808,3 → vermelho", () => {
    const r = avaliarSemaforo({ G: 3000, D: 900, sexo: "masculino", ritmoPercentualSemana: 0.5 }, P);
    expect(r.cor).toBe("vermelho");
    expect(r.motivos).toEqual(["deficit_acima_do_limite"]);
  });
});
