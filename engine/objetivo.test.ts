import { describe, expect, it } from "vitest";
import { PARAMETROS as P } from "./config";
import { deficitManutencao } from "./deficit";
import { faixaPesoSaudavel, metasDeMacros, progressoDaMeta, proteinaDiaria, sugerirObjetivo } from "./objetivo";
import { avaliarSemaforo } from "./semaforo";

describe("metas de gordura e carboidrato (decisão 95)", () => {
  it("gordura é 30% das calorias; carboidrato é o que sobra depois da proteína e da gordura", () => {
    const m = metasDeMacros(2000, 160, P);
    expect(m.gorduraG).toBeCloseTo((2000 * 0.3) / 9, 6);
    expect(m.carboidratoG).toBeCloseTo((2000 - 160 * 4 - 600) / 4, 6);
    // As três metas somam a meta de calorias.
    expect(160 * 4 + m.gorduraG * 9 + m.carboidratoG * 4).toBeCloseTo(2000, 6);
  });

  it("carboidrato nunca fica negativo", () => {
    expect(metasDeMacros(1000, 300, P).carboidratoG).toBe(0);
  });
});

describe("faixa de peso saudável (OMS: IMC de 18,5 até antes de 25)", () => {
  it("1,78 m: de 58,6 a 79,2 kg", () => {
    const f = faixaPesoSaudavel(178, P);
    expect(f.minKg).toBeCloseTo(58.6, 1);
    expect(f.maxKg).toBeCloseTo(79.2, 1);
  });
});

describe("proteína por dia (ISSN 2017)", () => {
  it("emagrecer usa o menor entre peso atual e peso-alvo", () => {
    expect(proteinaDiaria({ objetivo: "emagrecer", pesoAtualKg: 90, pesoAlvoKg: 80 }, P)).toEqual({ gramas: P.proteinaEmagrecerGPorKg * 80, gPorKg: P.proteinaEmagrecerGPorKg, pesoBaseKg: 80, musculacao: false });
  });

  it("com musculação, qualquer objetivo sobe para o topo da faixa, 2,2 g/kg (decisão 112)", () => {
    expect(P.proteinaComMusculacaoGPorKg).toBe(2.2);
    for (const objetivo of ["emagrecer", "recomposicao", "ganhar"] as const) {
      const com = proteinaDiaria({ objetivo, pesoAtualKg: 70, pesoAlvoKg: 70, musculacao: true }, P);
      const sem = proteinaDiaria({ objetivo, pesoAtualKg: 70, pesoAlvoKg: 70 }, P);
      expect(com).toMatchObject({ gPorKg: 2.2, musculacao: true });
      expect(com.gramas).toBeCloseTo(154, 6);
      expect(sem.gPorKg).toBe(2);
    }
  });

  it("definir o corpo usa o peso atual", () => {
    expect(proteinaDiaria({ objetivo: "recomposicao", pesoAtualKg: 75, pesoAlvoKg: 75 }, P).gramas).toBeCloseTo(P.proteinaRecomposicaoGPorKg * 75, 6);
  });
});

describe("sugestão de objetivo para quem não sabe escolher", () => {
  const BASE = { alturaCm: 178, sexo: "masculino" as const, cinturaCm: null };

  it("IMC de sobrepeso → emagrecer", () => {
    expect(sugerirObjetivo({ ...BASE, pesoKg: 90 }, P)).toMatchObject({ objetivo: "emagrecer", motivos: ["imc_sobrepeso"] });
  });

  it("peso saudável mas cintura de risco → emagrecer", () => {
    expect(sugerirObjetivo({ ...BASE, pesoKg: 75, cinturaCm: P.cinturaRiscoMasculino }, P)).toMatchObject({ objetivo: "emagrecer", motivos: ["cintura_risco"] });
  });

  it("limite de cintura depende do sexo", () => {
    const r = sugerirObjetivo({ ...BASE, sexo: "feminino", alturaCm: 165, pesoKg: 60, cinturaCm: P.cinturaRiscoFeminino }, P);
    expect(r.objetivo).toBe("emagrecer");
  });

  it("peso saudável e cintura fora do risco → definir o corpo", () => {
    expect(sugerirObjetivo({ ...BASE, pesoKg: 75, cinturaCm: 85 }, P)).toMatchObject({ objetivo: "recomposicao", motivos: ["peso_saudavel"] });
  });
});

describe("definir o corpo: manutenção (decisões 47 e 49)", () => {
  it("déficit zero: a meta calórica é o gasto com TEF e o semáforo fica verde", () => {
    const d = deficitManutencao("2026-11-24");
    expect(d.D).toBe(0);
    const s = avaliarSemaforo({ ritmoPercentualSemana: d.ritmoPercentualSemana, G: 2400, D: d.D, sexo: "masculino" }, P);
    expect(s.cor).toBe("verde");
    expect(s.metaCalorica).toBeCloseTo(2400 / (1 - P.tef), 6);
  });
});

describe("progresso até o peso-alvo (decisão 53)", () => {
  it("90 → 80 kg, hoje 86,8: 3,2 kg feitos de 10, 32% do caminho", () => {
    const p = progressoDaMeta({ pesoInicialKg: 90, pesoAtualKg: 86.8, pesoAlvoKg: 80 });
    expect(p.feitoKg).toBeCloseTo(3.2, 6);
    expect(p.totalKg).toBe(10);
    expect(p.faltaKg).toBeCloseTo(6.8, 6);
    expect(p.fracao).toBeCloseTo(0.32, 6);
  });

  it("a fração fica entre 0 e 1: peso subindo conta como zero; passar do alvo, como 1", () => {
    expect(progressoDaMeta({ pesoInicialKg: 90, pesoAtualKg: 91, pesoAlvoKg: 80 }).fracao).toBe(0);
    expect(progressoDaMeta({ pesoInicialKg: 90, pesoAtualKg: 79, pesoAlvoKg: 80 }).fracao).toBe(1);
  });
});
