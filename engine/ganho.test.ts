import { describe, expect, it } from "vitest";
import { PARAMETROS as P } from "./config";
import { corDoPesoDeChegada, opcaoDoRitmo, opcoesDeGanho, pesoMaximoDeChegada, planoDeGanho } from "./ganho";
import { gastoTotal, metaCalorica } from "./metaCalorica";
import { avaliarSemaforo } from "./semaforo";

describe("ganho de massa (decisão 111)", () => {
  it("oferece só os dois ritmos de Iraki 2019, do mais conservador ao mais rápido", () => {
    const o = opcoesDeGanho(P);
    expect(o.map((x) => [x.codigo, x.ritmoPctSemana, x.superavitFracao])).toEqual([["devagar", 0.25, 0.1], ["rapido", 0.5, 0.2]]);
    expect(() => opcaoDoRitmo(1, P)).toThrow(/ritmos/);
  });

  it("a meta fica 10% acima da manutenção no ritmo devagar (e 20% no rápido)", () => {
    const G = 2400;
    const manutencao = metaCalorica(G, 0, P.tef);
    for (const [ritmo, f] of [[0.25, 0.1], [0.5, 0.2]] as const) {
      const p = planoDeGanho({ pesoTendencia: 70, pesoAlvo: 75, hoje: "2026-12-07", ritmoPctSemana: ritmo, G }, P);
      expect(p.D).toBeLessThan(0);
      expect(metaCalorica(G, p.D, P.tef)).toBeCloseTo(manutencao * (1 + f), 6);
      // comendo a meta, o resultado do dia é um superávit igual a −D
      const meta = metaCalorica(G, p.D, P.tef);
      expect(meta - gastoTotal(G, meta, P.tef)).toBeCloseTo(-p.D, 6);
      // o que a tela mostra como "comer a mais" é a diferença entre a meta e a manutenção
      expect(p.ganho.kcalAMais).toBeCloseTo(meta - manutencao, 6);
    }
  });

  it("estima a chegada pelo ritmo: 5 kg a 0,25% de 70 kg por semana", () => {
    const p = planoDeGanho({ pesoTendencia: 70, pesoAlvo: 75, hoje: "2026-12-07", ritmoPctSemana: 0.25, G: 2400 }, P);
    expect(p.kgAGanhar).toBe(5);
    expect(p.ganho.kgSemana).toBeCloseTo(0.175, 6);
    expect(p.diasRestantes).toBe(Math.ceil((5 / 0.175) * 7));
    expect(p.metaAtingida).toBe(false);
  });

  it("sem a rotina ainda, o superávit fica zero; no peso de chegada, vira manutenção", () => {
    expect(planoDeGanho({ pesoTendencia: 70, pesoAlvo: 75, hoje: "2026-12-07", ritmoPctSemana: 0.5, G: null }, P).D).toBe(0);
    const chegou = planoDeGanho({ pesoTendencia: 75.2, pesoAlvo: 75, hoje: "2026-12-07", ritmoPctSemana: 0.5, G: 2400 }, P);
    expect(chegou).toMatchObject({ D: 0, metaAtingida: true, kgAGanhar: 0 });
  });

  it("o superávit nunca deixa o semáforo vermelho pelo piso ou pelo déficit", () => {
    const p = planoDeGanho({ pesoTendencia: 60, pesoAlvo: 66, hoje: "2026-12-07", ritmoPctSemana: 0.5, G: 1500 }, P);
    expect(avaliarSemaforo({ ritmoPercentualSemana: p.ritmoPercentualSemana, G: 1500, D: p.D, sexo: "feminino" }, P).cor).toBe("verde");
  });

  it("peso de chegada: verde até o sobrepeso, amarelo até a obesidade e vermelho a partir do IMC 30", () => {
    // 1,75 m: IMC 25 = 76,6 kg e IMC 30 = 91,9 kg
    expect(corDoPesoDeChegada(76, 175, P).cor).toBe("verde");
    expect(corDoPesoDeChegada(80, 175, P)).toMatchObject({ cor: "amarelo", motivos: ["alvo_sobrepeso"] });
    expect(corDoPesoDeChegada(92, 175, P)).toMatchObject({ cor: "vermelho", motivos: ["alvo_obesidade"] });
    expect(pesoMaximoDeChegada(175, P)).toBeCloseTo(91.875, 3);
  });
});

import { progressoDaMeta } from "./objetivo";
describe("barra de progresso do ganho (decisão 111)", () => {
  it("anda para cima: de 70 para 75 kg, com 72 kg hoje, é 40% do caminho", () => {
    expect(progressoDaMeta({ pesoInicialKg: 70, pesoAtualKg: 72, pesoAlvoKg: 75, ganhar: true })).toMatchObject({ totalKg: 5, feitoKg: 2, faltaKg: 3, fracao: 0.4 });
  });
});

import { projecaoChegada } from "./peso";
describe("projeção de chegada ao ganhar massa (decisão 111)", () => {
  it("usa o ritmo real para cima e avisa quando o peso não sobe", () => {
    const base = { pesoTendencia: 70, pesoAlvo: 72, hoje: "2026-12-07", ganhar: true };
    expect(projecaoChegada({ ...base, ritmo: { kgPorSemana: 0.2, percentualPorSemana: 0.29 } }, P)).toEqual({ tipo: "data", data: "2027-02-15", dias: 70 });
    expect(projecaoChegada({ ...base, ritmo: { kgPorSemana: -0.1, percentualPorSemana: -0.1 } }, P)).toEqual({ tipo: "sem_subida" });
    expect(projecaoChegada({ ...base, pesoTendencia: 72.1, ritmo: { kgPorSemana: 0.1, percentualPorSemana: 0.1 } }, P).tipo).toBe("atingida");
  });
});

import { impactoEmDias } from "./resumo";
describe("impacto na chegada ao ganhar massa (decisão 111)", () => {
  it("comer menos que o plano afasta a chegada; comer mais aproxima", () => {
    expect(impactoEmDias(200, -400)).toBe(-0.5);
    expect(impactoEmDias(-200, -400)).toBe(0.5);
    expect(impactoEmDias(100, 0)).toBeNull();
  });
});
