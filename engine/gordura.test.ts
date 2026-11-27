import { describe, expect, it } from "vitest";
import { PARAMETROS as P } from "./config";
import {
  alvoDoNivel, gorduraComOPeso, gorduraPelaCintura, niveisDeDefinicao, pesoParaGordura, progressoDaGordura,
} from "./gordura";

describe("gordura e nível de definição (decisão 92)", () => {
  it("estima a gordura pela cintura e pela altura (RFM)", () => {
    expect(gorduraPelaCintura({ sexo: "masculino", alturaCm: 171, cinturaCm: 84 }, P)).toBeCloseTo(64 - 20 * (171 / 84), 6);
    expect(gorduraPelaCintura({ sexo: "feminino", alturaCm: 165, cinturaCm: 75 }, P)).toBeCloseTo(76 - 20 * (165 / 75), 6);
    expect(() => gorduraPelaCintura({ sexo: "masculino", alturaCm: 171, cinturaCm: 0 }, P)).toThrow();
  });

  it("cada nível tem a meta do limite de cima da faixa da ACE", () => {
    expect([alvoDoNivel("definido", "masculino", P), alvoDoNivel("em_forma", "masculino", P), alvoDoNivel("media", "masculino", P)]).toEqual([13, 17, 24]);
    expect([alvoDoNivel("definido", "feminino", P), alvoDoNivel("em_forma", "feminino", P), alvoDoNivel("media", "feminino", P)]).toEqual([20, 24, 31]);
  });

  it("o peso de chegada mantém a massa magra, e a conta volta ao mesmo %", () => {
    const peso = pesoParaGordura({ pesoKg: 73, gorduraAtualPct: 23.3, gorduraAlvoPct: 17 });
    expect(peso).toBeCloseTo((73 * 0.767) / 0.83, 6);
    expect(gorduraComOPeso({ pesoInicialKg: 73, gorduraInicialPct: 23.3, pesoAtualKg: peso })).toBeCloseTo(17, 6);
    expect(gorduraComOPeso({ pesoInicialKg: 73, gorduraInicialPct: 23.3, pesoAtualKg: 73 })).toBeCloseTo(23.3, 6);
  });

  it("só oferece os níveis abaixo da gordura de hoje", () => {
    const n = niveisDeDefinicao({ sexo: "masculino", pesoKg: 73, gorduraAtualPct: 23.3 }, P);
    expect(n.map((x) => [x.nivel, x.disponivel])).toEqual([["definido", true], ["em_forma", true], ["media", false]]);
    expect(n.find((x) => x.nivel === "media")!.pesoAlvoKg).toBeNull();
    expect(n.find((x) => x.nivel === "definido")!.pesoAlvoKg!).toBeLessThan(n.find((x) => x.nivel === "em_forma")!.pesoAlvoKg!);
  });

  it("a barra de progresso fica entre 0 e 1", () => {
    const base = { inicialPct: 24, alvoPct: 17, diasPassados: 35, diasTotais: 70 };
    expect(progressoDaGordura({ ...base, atualPct: 20.5 }).fracao).toBeCloseTo(0.5, 6);
    expect(progressoDaGordura({ ...base, atualPct: 20.5 }).fracaoTempo).toBeCloseTo(0.5, 6);
    expect(progressoDaGordura({ ...base, atualPct: 25 }).fracao).toBe(0);
    expect(progressoDaGordura({ ...base, atualPct: 15 }).fracao).toBe(1);
    expect(progressoDaGordura({ ...base, atualPct: 15 }).faltaPct).toBe(0);
  });
});
