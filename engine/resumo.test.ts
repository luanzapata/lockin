import { describe, expect, it } from "vitest";
import { aderencia, corDoDia, deficitDoPeriodo, deficitFeito, feedbackDaSemana, feedbackDoDia, impactoEmDias, metaSemanalBatida } from "./resumo";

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

describe("resumo escrito do dia (decisão 99)", () => {
  const FOLGA = 0.05;
  const base = {
    comeu: 2000, metaKcal: 2000, proteina: { metaG: 150, consumidaG: 150, registrado: true }, gordura: null,
    temTreinoPlanejado: false, treinou: null, refeicoes: [] as { nome: string; avisos: ("muito_acima" | "muito_abaixo" | "pouca_proteina")[] }[],
  };
  it("dia dentro do plano vira uma frase só; sem nada registrado e dia aberto, nada", () => {
    expect(feedbackDoDia(base, FOLGA)).toEqual(["Dia dentro do plano: nada importante a ajustar."]);
    expect(feedbackDoDia({ ...base, comeu: null, proteina: { metaG: 150, consumidaG: 0, registrado: false } }, FOLGA)).toEqual([]);
  });
  it("diferenças dentro da folga não são comentadas (2 g de proteína, 80 kcal em 2000)", () => {
    expect(feedbackDoDia({ ...base, comeu: 2080, proteina: { metaG: 150, consumidaG: 148, registrado: true } }, FOLGA)).toEqual(["Dia dentro do plano: nada importante a ajustar."]);
  });
  it("no máximo duas frases: calorias com as refeições que pesaram, e o principal ajuste", () => {
    const f = feedbackDoDia({
      ...base, comeu: 2148, proteina: { metaG: 150, consumidaG: 120.4, registrado: true }, gordura: { metaG: 60, consumidaG: 75 },
      temTreinoPlanejado: true, treinou: false,
      refeicoes: [{ nome: "Café da manhã", avisos: ["muito_acima"] }, { nome: "Almoço", avisos: [] }, { nome: "Jantar", avisos: ["muito_acima", "pouca_proteina"] }],
    }, FOLGA);
    expect(f).toEqual([
      "Você comeu 148 kcal acima da meta do dia, puxadas principalmente por café da manhã e jantar.",
      "Faltaram 30 g de proteína: ovo, iogurte natural ou frango numa próxima refeição ajudam.",
    ]);
  });
  it("sem proteína faltando, o ajuste é a gordura; sem gordura acima, o treino não feito", () => {
    expect(feedbackDoDia({ ...base, comeu: 1800, gordura: { metaG: 60, consumidaG: 75 } }, FOLGA)).toEqual([
      "Você comeu 200 kcal abaixo da meta do dia.",
      "A gordura passou da meta: vale escolher opções com menos óleo, queijo e frituras.",
    ]);
    expect(feedbackDoDia({ ...base, temTreinoPlanejado: true, treinou: false }, FOLGA)).toEqual(["O treino planejado não foi feito; o gasto do dia já considera isso."]);
  });
});

describe("cor do dia (decisão 100)", () => {
  it("verde até 5% da meta, amarelo até 15%, vermelho além; vale para cima e para baixo", () => {
    expect(corDoDia(2000, 2000, 0.05, 0.15)).toBe("verde");
    expect(corDoDia(2100, 2000, 0.05, 0.15)).toBe("verde");
    expect(corDoDia(1900, 2000, 0.05, 0.15)).toBe("verde");
    expect(corDoDia(2663, 2515, 0.05, 0.15)).toBe("amarelo");
    expect(corDoDia(1750, 2000, 0.05, 0.15)).toBe("amarelo");
    expect(corDoDia(2301, 2000, 0.05, 0.15)).toBe("vermelho");
    expect(corDoDia(1600, 2000, 0.05, 0.15)).toBe("vermelho");
  });
});

describe("resumo escrito da semana (decisão 101)", () => {
  const base = { mediaComeu: 2000, metaKcal: 2000, proteina: { metaG: 600, consumidaG: 600, dias: 4 }, gordura: null, treinosNaoFeitos: 0 };
  it("semana na meta vira uma frase; sem nada registrado, nada", () => {
    expect(feedbackDaSemana(base, 0.05)).toEqual(["Semana dentro do plano: nada importante a ajustar."]);
    expect(feedbackDaSemana({ ...base, mediaComeu: null, proteina: { metaG: 0, consumidaG: 0, dias: 0 } }, 0.05)).toEqual([]);
  });
  it("média por dia acima da meta e proteína por dia que faltou, no máximo duas frases", () => {
    expect(feedbackDaSemana({ ...base, mediaComeu: 2200, proteina: { metaG: 600, consumidaG: 480, dias: 4 }, gordura: { metaG: 240, consumidaG: 320 }, treinosNaoFeitos: 2 }, 0.05)).toEqual([
      "Em média, você comeu 200 kcal por dia acima da meta.",
      "Faltaram, em média, 30 g de proteína por dia: ovo, iogurte natural ou frango ajudam a fechar.",
    ]);
  });
  it("sem proteína faltando: gordura acima; sem gordura: treinos não feitos", () => {
    expect(feedbackDaSemana({ ...base, mediaComeu: 1800, gordura: { metaG: 240, consumidaG: 320 } }, 0.05)).toEqual([
      "Em média, você comeu 200 kcal por dia abaixo da meta.",
      "A gordura passou da meta na semana: vale escolher opções com menos óleo, queijo e frituras.",
    ]);
    expect(feedbackDaSemana({ ...base, treinosNaoFeitos: 2 }, 0.05)).toEqual(["2 treinos planejados não foram feitos; o gasto da semana já considera isso."]);
    expect(feedbackDaSemana({ ...base, treinosNaoFeitos: 1 }, 0.05)).toEqual(["Um treino planejado não foi feito; o gasto da semana já considera isso."]);
  });
});
