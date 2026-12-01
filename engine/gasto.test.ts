import { describe, expect, it } from "vitest";
import { CATALOGO as C, PARAMETROS as P } from "./config";
import { type BlocoRotina, gastoDoDia, gastoMedioDoDia, selecionarVariante, situacaoOrcamento, treinosRealizados } from "./gasto";

// Dia útil de referência (TMB 1.780): soma de MET × horas = 29,8
const DIA_UTIL: BlocoRotina[] = [
  { codigo: "07030", minutos: 480 }, // dormindo 8 h × 1,0 = 8,0
  { codigo: "07020", minutos: 240 }, // descanso/TV 4 h × 1,0 = 4,0
  { codigo: "11582", minutos: 480 }, // computador 8 h × 1,3 = 10,4
  { codigo: "07040", minutos: 120 }, // em pé 2 h × 1,3 = 2,6
  { codigo: "17152", minutos: 60 }, // caminhada lenta 1 h × 2,8 = 2,8
  { codigo: "16010", minutos: 60 }, // dirigindo 1 h × 2,0 = 2,0
];

describe("SPEC 3.3: orçamento de 24 horas", () => {
  it("dia completo fecha em 1.440 minutos", () => {
    expect(situacaoOrcamento(DIA_UTIL, C)).toEqual({ totalMinutos: 1440, faltaMinutos: 0, fecha: true });
  });
  it("mostra quanto falta distribuir", () => {
    const incompleto = DIA_UTIL.map((b) => (b.codigo === "16010" ? { ...b, minutos: 50 } : b));
    expect(situacaoOrcamento(incompleto, C).faltaMinutos).toBe(10);
  });
  it("borda: orçamento que não fecha impede o cálculo do gasto", () => {
    const incompleto = DIA_UTIL.slice(1);
    expect(() => gastoDoDia({ tmb: 1780, orcamento: incompleto, treinos: [] }, C, P)).toThrow(
      expect.objectContaining({ codigo: "ORCAMENTO_NAO_FECHA" }),
    );
  });
  it("recusa categoria fora da tabela", () => {
    expect(() => situacaoOrcamento([{ codigo: "99999", minutos: 1440 }], C)).toThrow(
      expect.objectContaining({ codigo: "CODIGO_DESCONHECIDO" }),
    );
  });
});

describe("SPEC 4.2: gasto do dia sem TEF", () => {
  it("sem treino: G = 1.780 ÷ 24 × 29,8 = 2.210,17 kcal", () => {
    const r = gastoDoDia({ tmb: 1780, orcamento: DIA_UTIL, treinos: [] }, C, P);
    expect(r.metHoras).toBeCloseTo(29.8, 9);
    expect(r.G).toBeCloseTo(2210.1667, 3);
  });
  it("treino de 60 min (musculação 3,5) substitui 1 h de descanso/TV (1,0): G = 1.780 ÷ 24 × 32,3", () => {
    const r = gastoDoDia({ tmb: 1780, orcamento: DIA_UTIL, treinos: [{ codigo: "02054", minutos: 60 }] }, C, P);
    expect(r.metHoras).toBeCloseTo(32.3, 9);
    expect(r.G).toBeCloseTo(2395.5833, 3);
    expect(r.kcalTreinoLiquido).toBeCloseTo(185.4167, 3);
  });
  it("vários treinos no mesmo dia somam", () => {
    const r = gastoDoDia(
      { tmb: 1780, orcamento: DIA_UTIL, treinos: [{ codigo: "02054", minutos: 60 }, { codigo: "17190", minutos: 30 }] },
      C,
      P,
    );
    expect(r.metHoras).toBeCloseTo(32.3 - 0.5 + 1.9, 9);
  });
  it("borda: treino maior que as horas de descanso/TV é recusado", () => {
    expect(() => gastoDoDia({ tmb: 1780, orcamento: DIA_UTIL, treinos: [{ codigo: "02054", minutos: 241 }] }, C, P)).toThrow(
      expect.objectContaining({ codigo: "TREINO_NAO_CABE" }),
    );
  });
  it("treino que ocupa exatamente as horas disponíveis é aceito", () => {
    expect(() => gastoDoDia({ tmb: 1780, orcamento: DIA_UTIL, treinos: [{ codigo: "02054", minutos: 240 }] }, C, P)).not.toThrow();
  });
});

describe("SPEC 3.4: variante pelo esforço", () => {
  it("HIIT esforço 5 (moderado) e 8 (vigoroso) escolhem sozinhos", () => {
    expect(selecionarVariante("HIIT", 5, C, P)).toMatchObject({ tipo: "automatica", atividade: { codigo: "02210" } });
    expect(selecionarVariante("HIIT", 8, C, P)).toMatchObject({ tipo: "automatica", atividade: { codigo: "02214" } });
  });
  it("HIIT esforço 2 (leve) não tem variante: o usuário escolhe (decisão 9)", () => {
    const r = selecionarVariante("HIIT", 2, C, P);
    expect(r.tipo).toBe("escolha");
    if (r.tipo === "escolha") {
      expect(r.motivo).toBe("sem_variante_para_esforco");
      expect(r.opcoes.map((o) => o.codigo)).toEqual(["02210", "02214"]);
    }
  });
  it("limites das faixas: 3 é leve, 4 é moderada, 6 é moderada, 7 é vigorosa", () => {
    expect(selecionarVariante("Calistenia", 3, C, P)).toMatchObject({ atividade: { codigo: "02024" } });
    expect(selecionarVariante("Calistenia", 4, C, P)).toMatchObject({ atividade: { codigo: "02022" } });
    expect(selecionarVariante("Calistenia", 6, C, P)).toMatchObject({ atividade: { codigo: "02022" } });
    expect(selecionarVariante("Calistenia", 7, C, P)).toMatchObject({ atividade: { codigo: "02020" } });
  });
  it("corrida: velocidade manda, o usuário escolhe", () => {
    expect(selecionarVariante("Corrida", 9, C, P)).toMatchObject({ tipo: "escolha", motivo: "variantes_nao_sao_por_esforco" });
  });
  it("atividade com valor único usa sempre esse valor", () => {
    expect(selecionarVariante("Zumba", 1, C, P)).toMatchObject({ tipo: "automatica", atividade: { codigo: "02310" } });
  });
  it("esforço fora de 1 a 10 é recusado", () => {
    expect(() => selecionarVariante("HIIT", 0, C, P)).toThrow();
    expect(() => selecionarVariante("HIIT", 11, C, P)).toThrow();
    expect(() => selecionarVariante("HIIT", 5.5, C, P)).toThrow();
  });
});

describe("SPEC 6.3: estados de treino", () => {
  const plano = [{ codigo: "02054", minutos: 60 }, { codigo: "17190", minutos: 30 }];
  it("sem ajuste, o planejado conta como feito", () => {
    expect(treinosRealizados(plano, [])).toEqual(plano);
  });
  it("feito com duração ajustada", () => {
    expect(treinosRealizados(plano, [{ tipo: "feito", indice: 0, minutos: 45 }])[0]).toEqual({ codigo: "02054", minutos: 45 });
  });
  it("não feito: sai da lista e as horas voltam a descanso/TV", () => {
    const feitos = treinosRealizados(plano, [{ tipo: "nao_feito", indice: 0 }]);
    expect(feitos).toEqual([{ codigo: "17190", minutos: 30 }]);
    const DIA = [
      { codigo: "07030", minutos: 480 }, { codigo: "07020", minutos: 240 }, { codigo: "11582", minutos: 480 },
      { codigo: "07040", minutos: 120 }, { codigo: "17152", minutos: 60 }, { codigo: "16010", minutos: 60 },
    ];
    const comTudo = gastoDoDia({ tmb: 1780, orcamento: DIA, treinos: plano }, C, P).G;
    const semMusculacao = gastoDoDia({ tmb: 1780, orcamento: DIA, treinos: feitos }, C, P).G;
    expect(comTudo - semMusculacao).toBeCloseTo((1780 / 24) * 2.5, 6);
  });
  it("trocado e extra", () => {
    const r = treinosRealizados(plano, [
      { tipo: "trocado", indice: 1, novo: { codigo: "02310", minutos: 50 } },
      { tipo: "extra", treino: { codigo: "15610", minutos: 90 } },
    ]);
    expect(r).toEqual([{ codigo: "02054", minutos: 60 }, { codigo: "02310", minutos: 50 }, { codigo: "15610", minutos: 90 }]);
  });
});

describe("gasto médio do dia, treinos sem dia fixo (decisão 120)", () => {
  it("cada treino entra com vezes ÷ 7; na semana, soma o mesmo que pôr cada sessão num dia", () => {
    const corrida = { codigo: "12050", minutos: 30 };
    const sem = gastoDoDia({ tmb: 1780, orcamento: DIA_UTIL, treinos: [] }, C, P);
    const com = gastoDoDia({ tmb: 1780, orcamento: DIA_UTIL, treinos: [corrida] }, C, P);
    const medio = gastoMedioDoDia({ tmb: 1780, orcamento: DIA_UTIL, treinos: [{ ...corrida, vezesPorSemana: 3 }] }, C, P);
    expect(medio.G).toBeCloseTo(sem.G + (3 / 7) * com.kcalTreinoLiquido, 9);
    expect(7 * medio.G).toBeCloseTo(3 * com.G + 4 * sem.G, 6);
    expect(gastoMedioDoDia({ tmb: 1780, orcamento: DIA_UTIL, treinos: [] }, C, P).G).toBeCloseTo(sem.G, 9);
    expect(() => gastoMedioDoDia({ tmb: 1780, orcamento: DIA_UTIL, treinos: [{ ...corrida, vezesPorSemana: 8 }] }, C, P)).toThrow();
  });
});
