import { beforeEach, describe, expect, it } from "vitest";
import { TREINO } from "../engine/config";
import { ErroMotor } from "../engine/erros";
import { progressaoDoExercicio, resumirSessoes } from "../engine/progressao";
import { modeloDeFicha } from "../engine/treino";
import { abrirBanco, type Banco } from "../db/conexao";
import { cadastroCompleto } from "./apoioTestes";
import { cargasDoTreino, registrarCargas } from "./cargas";
import { adicionarTreinoDoCadastro, estadoDoCadastro, salvarFichaPropria } from "./fluxoCadastro";

const INICIO = "2026-11-23";
const codigo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : "outro";
  }
  return undefined;
};

const FICHA = {
  treinos: [
    { letra: "A", nome: "Peito e tríceps", diasDaSemana: [0, 3], minutos: 70, exercicios: [
      { grupo: "peito", nome: "Supino reto com barra", series: 4, repeticoes: "6 a 8", descanso: "2 min" },
      { grupo: "outro", nome: "Supino com pegada fechada (meu)", series: 3, repeticoes: "10", descanso: "" },
    ] },
    { letra: "B", nome: "Pernas", diasDaSemana: [1, 4], minutos: 60, exercicios: [{ grupo: "pernas", nome: "Agachamento livre", series: 5, repeticoes: "5", descanso: "3 min" }] },
  ],
};

describe("modelo de ficha (decisão 75)", () => {
  it("traz os treinos da divisão com séries e repetições do nível, sem dias", () => {
    const m = modeloDeFicha("ABC", "academia", "intermediario", TREINO);
    expect(m.map((t) => t.letra)).toEqual(["A", "B", "C"]);
    expect(m[0]!.exercicios[0]).toMatchObject({ series: 3, repeticoes: "8 a 12" });
  });
});

describe("ficha própria (decisão 75)", () => {
  let db: Banco;
  let u: number;
  beforeEach(() => {
    db = abrirBanco(":memory:");
    ({ u } = cadastroCompleto(db, INICIO));
  });

  it("salva exatamente como a pessoa montou (séries, repetições, exercício próprio) e substitui a ficha anterior", () => {
    salvarFichaPropria(db, u, FICHA);
    let e = estadoDoCadastro(db, u, INICIO);
    let montados = e.treinos.filter((t) => e.fichas[t.id]);
    expect(montados.map((t) => [t.grupoMuscular, t.minutos, t.diasDaSemana])).toEqual([
      ["Treino A: Peito e tríceps", 70, [0, 3]], ["Treino B: Pernas", 60, [1, 4]],
    ]);
    expect(e.fichas[montados[0]!.id]).toEqual([
      { grupo: "peito", nome: "Supino reto com barra", series: 4, repeticoes: "6 a 8", descanso: "2 min" },
      { grupo: "outro", nome: "Supino com pegada fechada (meu)", series: 3, repeticoes: "10", descanso: "" },
    ]);
    salvarFichaPropria(db, u, { treinos: [FICHA.treinos[1]] });
    e = estadoDoCadastro(db, u, INICIO);
    montados = e.treinos.filter((t) => e.fichas[t.id]);
    expect(montados.map((t) => t.grupoMuscular)).toEqual(["Treino B: Pernas"]);
  });

  it("atividades à parte (corrida, luta) continuam; entradas inválidas são recusadas", () => {
    adicionarTreinoDoCadastro(db, u, { codigo: "12050", esforco: 7, minutos: 30, diasDaSemana: [6] });
    salvarFichaPropria(db, u, FICHA);
    expect(estadoDoCadastro(db, u, INICIO).treinos.some((t) => t.codigo === "12050")).toBe(true);
    expect(codigo(() => salvarFichaPropria(db, u, { treinos: [] }))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarFichaPropria(db, u, { treinos: [{ ...FICHA.treinos[0], diasDaSemana: [] }] }))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarFichaPropria(db, u, { treinos: [{ ...FICHA.treinos[0], exercicios: [{ nome: "X", series: 0, repeticoes: "10" }] }] }))).toBe("ENTRADA_INVALIDA");
  });
});

describe("progressão de carga (decisão 76)", () => {
  it("resume cada sessão e compara a última com a anterior", () => {
    const series = [
      { data: "2026-11-23", serie: 1, repeticoes: 10, pesoKg: 40 }, { data: "2026-11-23", serie: 2, repeticoes: 8, pesoKg: 40 },
      { data: "2026-11-26", serie: 1, repeticoes: 8, pesoKg: 42.5 }, { data: "2026-11-26", serie: 2, repeticoes: 6, pesoKg: 42.5 },
    ];
    expect(resumirSessoes(series)[0]).toEqual({ data: "2026-11-23", series: 2, maiorPesoKg: 40, repeticoesNoMaiorPeso: 10, volumeKg: 720, repeticoesTotais: 18 });
    const p = progressaoDoExercicio(series);
    expect(p.tendencia).toBe("subiu");
    expect(p.melhorPesoKg).toBe(42.5);
    // Mesmo peso, mais repetições também é progresso.
    expect(progressaoDoExercicio([...series, { data: "2026-11-30", serie: 1, repeticoes: 10, pesoKg: 42.5 }]).tendencia).toBe("subiu");
    expect(progressaoDoExercicio([...series, { data: "2026-11-30", serie: 1, repeticoes: 6, pesoKg: 40 }]).tendencia).toBe("caiu");
  });

  it("registra o treino do dia, preenche com a última vez e mostra a progressão", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    salvarFichaPropria(db, u, FICHA);
    const e = estadoDoCadastro(db, u, INICIO);
    const a = e.treinos.find((t) => t.grupoMuscular === "Treino A: Peito e tríceps")!;
    registrarCargas(db, u, { data: "2026-11-23", treinoId: a.id, exercicios: [{ nome: "Supino reto com barra", series: [{ repeticoes: 8, pesoKg: 60 }, { repeticoes: 7, pesoKg: 60 }] }] }, "2026-11-23");
    const r = registrarCargas(db, u, { data: "2026-11-26", treinoId: a.id, exercicios: [{ nome: "Supino reto com barra", series: [{ repeticoes: 8, pesoKg: 62.5 }, { repeticoes: null, pesoKg: null }] }] }, "2026-11-26");
    const supino = r.exercicios.find((x) => x.nome === "Supino reto com barra")!;
    expect(supino.doDia).toEqual([{ serie: 1, repeticoes: 8, pesoKg: 62.5 }]);
    expect(supino.ultimaVez).toEqual({ data: "2026-11-23", series: [{ repeticoes: 8, pesoKg: 60 }, { repeticoes: 7, pesoKg: 60 }] });
    expect(supino.tendencia).toBe("subiu");
    expect(supino.melhorPesoKg).toBe(62.5);
    // Registrar de novo o mesmo dia substitui.
    registrarCargas(db, u, { data: "2026-11-26", treinoId: a.id, exercicios: [{ nome: "Supino reto com barra", series: [{ repeticoes: 9, pesoKg: 62.5 }] }] }, "2026-11-26");
    expect(cargasDoTreino(db, u, a.id, "2026-11-26").exercicios[0]!.doDia).toEqual([{ serie: 1, repeticoes: 9, pesoKg: 62.5 }]);
    expect(codigo(() => registrarCargas(db, u, { data: "2026-12-30", treinoId: a.id, exercicios: [] }, "2026-11-26"))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => registrarCargas(db, u, { data: "2026-11-26", treinoId: 9999, exercicios: [] }, "2026-11-26"))).toBe("ENTRADA_INVALIDA");
    db.close();
  });
});

describe("ficha e treinos por vezes por semana (decisão 120)", () => {
  it("a ficha inteira tem uma frequência que se reveza entre os treinos; atividade avulsa também", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    const semDias = { treinos: FICHA.treinos.map(({ diasDaSemana: _d, ...t }) => t), vezesPorSemana: 3 };
    salvarFichaPropria(db, u, semDias);
    const ficha = estadoDoCadastro(db, u, INICIO).treinos.filter((t) => t.grupoMuscular?.startsWith("Treino"));
    expect(ficha.map((t) => t.diasDaSemana.length)).toEqual([2, 1]);
    adicionarTreinoDoCadastro(db, u, { codigo: "12050", minutos: 30, esforco: 6, vezesPorSemana: 2 });
    expect(estadoDoCadastro(db, u, INICIO).treinos.find((t) => t.codigo === "12050")!.diasDaSemana).toHaveLength(2);
    expect(codigo(() => salvarFichaPropria(db, u, { ...semDias, vezesPorSemana: 1 }))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => adicionarTreinoDoCadastro(db, u, { codigo: "12050", minutos: 30, esforco: 6, vezesPorSemana: 0 }))).toBe("ENTRADA_INVALIDA");
  });
});
