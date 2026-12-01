import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { carregarConfigTreino, TREINO as T } from "./config";
import treinoJson from "../config/treino.json";
import { ErroMotor } from "./erros";
import { diasDaFrequencia, espalharDias, exerciciosQueCabem, montarTreino, type EntradaTreino } from "./treino";

const SEG_A_SEX = [0, 1, 2, 3, 4];
const BASE: EntradaTreino = { diasDisponiveis: SEG_A_SEX, diasPorSemana: 3, minutos: 60, local: "academia", nivel: "iniciante", divisao: "auto" };

const codigoErro = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : "outro";
  }
  return undefined;
};

const distancia = (a: number, b: number) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));

describe("dias de treino espalhados na semana", () => {
  it("3 dias entre segunda e sexta: segunda, quarta e sexta", () => {
    expect(espalharDias(SEG_A_SEX, 3)).toEqual([0, 2, 4]);
  });

  it("2 dias na semana toda ficam com pelo menos 3 dias de intervalo", () => {
    const d = espalharDias([0, 1, 2, 3, 4, 5, 6], 2);
    expect(distancia(d[0]!, d[1]!)).toBeGreaterThanOrEqual(3);
  });
});

describe("montarTreino (SPEC 3.8, decisão 46)", () => {
  it("iniciante, 3 dias: corpo inteiro em seg/qua/sex, 2 séries de 8 a 12 (ACSM 2009)", () => {
    const f = montarTreino(BASE, T);
    expect(f.divisao.codigo).toBe("FB");
    expect(f.treinos).toHaveLength(1);
    expect(f.treinos[0]!.diasDaSemana).toEqual([0, 2, 4]);
    expect(f.treinos[0]!.exercicios[0]).toMatchObject({ series: 2, repeticoes: "8 a 12", descanso: "1 a 2 min" });
    expect(f.atividade).toBe("02054");
    expect(f.avisos).toEqual([]);
  });

  it("5 dias livres e ABCDE escolhida: um treino por dia e aviso de cada grupo 1 vez por semana", () => {
    const f = montarTreino({ ...BASE, diasPorSemana: 5, nivel: "avancado", divisao: "ABCDE" }, T);
    expect(f.treinos.map((t) => [t.letra, t.diasDaSemana])).toEqual([["A", [0]], ["B", [1]], ["C", [2]], ["D", [3]], ["E", [4]]]);
    expect(f.avisos).toContainEqual(expect.objectContaining({ tipo: "poucas_vezes_por_grupo", vezes: 1, minimo: T.regras.vezesPorGrupoMinimo }));
    expect((f.avisos[0] as { grupos: string[] }).grupos).toContain("Peito");
  });

  it("o app escolhe: com 5 dias fica AB (cada grupo ao menos 2 vezes); ABC escolhida avisa só os grupos de 1 vez", () => {
    const f = montarTreino({ ...BASE, diasPorSemana: 5, nivel: "intermediario" }, T);
    expect(f.divisao.codigo).toBe("AB");
    expect(f.treinos.map((t) => t.diasDaSemana)).toEqual([[0, 2, 4], [1, 3]]);
    expect(f.avisos).toEqual([]);
    const abc = montarTreino({ ...BASE, diasPorSemana: 5, nivel: "intermediario", divisao: "ABC" }, T);
    expect(abc.treinos.map((t) => t.diasDaSemana)).toEqual([[0, 3], [1, 4], [2]]);
    expect(abc.avisos).toEqual([{ tipo: "poucas_vezes_por_grupo", vezes: 1, minimo: 2, grupos: ["Pernas (coxas)", "Glúteos e posterior de coxa", "Panturrilha"], todos: false }]);
  });

  it("corpo inteiro em dias seguidos: escolhido pela pessoa, recusa; com o app escolhendo, troca de divisão", () => {
    const seguidos = { ...BASE, diasDisponiveis: [0, 1, 2], diasPorSemana: 3 };
    expect(codigoErro(() => montarTreino({ ...seguidos, divisao: "FB" }, T))).toBe("ENTRADA_INVALIDA");
    const f = montarTreino(seguidos, T);
    expect(f.divisao.codigo).not.toBe("FB");
    expect(f.avisos).toContainEqual({ tipo: "divisao_trocada", pedida: "FB", usada: f.divisao.codigo });
  });

  it("iniciante com mais de 3 dias recebe aviso neutro (ACSM 2009: 2 a 3 dias)", () => {
    const f = montarTreino({ ...BASE, diasPorSemana: 5 }, T);
    expect(f.avisos).toContainEqual({ tipo: "iniciante_muitos_dias", dias: 5, maximo: T.regras.diasMaximosIniciante });
  });

  it("menos tempo, menos exercícios; em casa só exercícios com o peso do corpo", () => {
    const curto = montarTreino({ ...BASE, minutos: 30 }, T);
    const longo = montarTreino({ ...BASE, minutos: 90 }, T);
    expect(curto.treinos[0]!.exercicios.length).toBeLessThan(longo.treinos[0]!.exercicios.length);
    const casa = montarTreino({ ...BASE, local: "casa" }, T);
    const deCasa = new Set(T.grupos.flatMap((g) => g.casa));
    expect(casa.treinos[0]!.exercicios.every((x) => deCasa.has(x.nome))).toBe(true);
    expect(casa.atividade).toBe("02022");
  });

  it("tempo por exercício segue séries × (repetições × segundos + descanso)", () => {
    const iniciante = T.niveis.find((n) => n.codigo === "iniciante")!;
    const porExercicio = (iniciante.series * (iniciante.repeticoesMax * T.regras.segundosPorRepeticao + T.regras.descansoMaximoSegundos)) / 60;
    expect(exerciciosQueCabem(60, iniciante, T)).toBe(Math.floor(60 / porExercicio));
  });

  it("troca de exercício só por outro do mesmo grupo", () => {
    const f = montarTreino(BASE, T);
    const primeiro = f.treinos[0]!.exercicios[0]!;
    const outro = primeiro.alternativas.find((n) => n !== primeiro.nome)!;
    expect(montarTreino({ ...BASE, trocas: { "A-0": outro } }, T).treinos[0]!.exercicios[0]!.nome).toBe(outro);
    expect(codigoErro(() => montarTreino({ ...BASE, trocas: { "A-0": "Supino reto com barra" } }, T))).toBe("ENTRADA_INVALIDA");
  });

  it("recusa entradas inválidas", () => {
    expect(codigoErro(() => montarTreino({ ...BASE, diasPorSemana: 4, diasDisponiveis: [0, 2, 4] }, T))).toBe("ENTRADA_INVALIDA");
    expect(codigoErro(() => montarTreino({ ...BASE, diasPorSemana: 7, diasDisponiveis: [0, 1, 2, 3, 4, 5, 6] }, T))).toBe("ENTRADA_INVALIDA");
    expect(codigoErro(() => montarTreino({ ...BASE, divisao: "ABCD", diasPorSemana: 3 }, T))).toBe("ENTRADA_INVALIDA");
    expect(codigoErro(() => montarTreino({ ...BASE, nivel: "elite" }, T))).toBe("ENTRADA_INVALIDA");
    expect(codigoErro(() => montarTreino({ ...BASE, minutos: 0 }, T))).toBe("ENTRADA_INVALIDA");
  });

  it("propriedade: o mesmo treino nunca cai em dias seguidos, e todo dia escolhido recebe um treino", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 0, max: 6 }), { minLength: 1, maxLength: 7 }),
        fc.integer({ min: 1, max: 6 }),
        fc.constantFrom("iniciante", "intermediario", "avancado"),
        fc.constantFrom("auto", ...T.divisoes.map((d) => d.codigo)),
        fc.constantFrom(30, 45, 60, 90),
        (disponiveis, n, nivel, divisao, minutos) => {
          let f;
          try {
            f = montarTreino({ diasDisponiveis: disponiveis, diasPorSemana: n, minutos, local: "academia", nivel, divisao }, T);
          } catch (e) {
            return e instanceof ErroMotor && e.codigo === "ENTRADA_INVALIDA";
          }
          const todos = f.treinos.flatMap((t) => t.diasDaSemana);
          expect(todos).toHaveLength(n);
          expect(new Set(todos).size).toBe(n);
          for (const d of todos) expect(disponiveis).toContain(d);
          for (const t of f.treinos) {
            expect(t.exercicios.length).toBeGreaterThan(0);
            for (const a of t.diasDaSemana) for (const b of t.diasDaSemana) if (a !== b) expect(distancia(a, b)).toBeGreaterThanOrEqual(T.regras.intervaloMinimoMesmoTreinoDias);
          }
          return true;
        },
      ),
    );
  });
});

describe("config/treino.json", () => {
  it("é válido: regras com fonte, grupos com exercícios para cada local, atividades do catálogo", () => {
    expect(() => carregarConfigTreino()).not.toThrow();
  });

  it("recusa regra sem fonte", () => {
    const ruim = structuredClone(treinoJson) as unknown as NonNullable<Parameters<typeof carregarConfigTreino>[0]>;
    ruim.regras.segundosPorRepeticao!.fonte = "";
    expect(codigoErro(() => carregarConfigTreino(ruim))).toBe("CATALOGO_INVALIDO");
  });
});

describe("foco do treino (decisão 107)", () => {
  const INFERIORES = new Set(["pernas", "posterior", "panturrilha"]);
  /** Quantos exercícios de pernas e glúteos e quantos da parte de cima, somando a semana. */
  const volume = (e: EntradaTreino) => {
    const f = montarTreino(e, T);
    let baixo = 0;
    let cima = 0;
    for (const t of f.treinos) for (const x of t.exercicios) {
      if (x.grupo === "abdomen") continue;
      if (INFERIORES.has(x.grupo)) baixo += t.diasDaSemana.length;
      else cima += t.diasDaSemana.length;
    }
    return { baixo, cima, ficha: f };
  };

  it("sem foco, fica o corpo todo (respostas antigas continuam iguais)", () => {
    const f = montarTreino(BASE, T);
    expect(f.foco.codigo).toBe("equilibrado");
    expect(f.treinos).toEqual(montarTreino({ ...BASE, foco: "equilibrado" }, T).treinos);
  });

  it("pernas e glúteos no ABC: dois dos três treinos são de pernas e há mais volume embaixo", () => {
    const { baixo, cima, ficha } = volume({ ...BASE, nivel: "intermediario", divisao: "ABC", foco: "inferiores" });
    expect(ficha.treinos.map((t) => t.exercicios[0]!.grupo)).toEqual(["pernas", "costas", "posterior"]);
    expect(baixo).toBeGreaterThan(cima);
    expect(volume({ ...BASE, nivel: "intermediario", divisao: "ABC" }).baixo).toBeLessThan(baixo);
  });

  it("em toda divisão, o foco em pernas dá mais volume embaixo e o foco na parte de cima, em cima", () => {
    for (const d of T.divisoes) {
      const dias = Math.max(d.treinos.length, 3);
      const e = { ...BASE, diasDisponiveis: [0, 1, 2, 3, 4, 5, 6], diasPorSemana: dias, minutos: 90, nivel: "intermediario", divisao: d.codigo };
      const base = volume(e);
      const baixo = volume({ ...e, foco: "inferiores" });
      const cima = volume({ ...e, foco: "superiores" });
      expect(baixo.baixo / (baixo.baixo + baixo.cima)).toBeGreaterThan(base.baixo / (base.baixo + base.cima));
      expect(cima.cima / (cima.baixo + cima.cima)).toBeGreaterThanOrEqual(base.cima / (base.baixo + base.cima));
      // Sem largar a outra parte: os dois lados aparecem na semana.
      expect(baixo.cima).toBeGreaterThan(0);
      expect(cima.baixo).toBeGreaterThan(0);
    }
  });

  it("o foco não muda os dias nem as 48 h entre treinos iguais", () => {
    const e = { ...BASE, diasPorSemana: 4, nivel: "intermediario", divisao: "auto" };
    const a = montarTreino(e, T);
    const b = montarTreino({ ...e, foco: "inferiores" }, T);
    expect(b.divisao).toEqual(a.divisao);
    expect(b.treinos.map((t) => t.diasDaSemana)).toEqual(a.treinos.map((t) => t.diasDaSemana));
  });

  it("recusa foco desconhecido e foco que muda as letras da divisão", () => {
    expect(codigoErro(() => montarTreino({ ...BASE, foco: "bracos" }, T))).toBe("ENTRADA_INVALIDA");
    const ruim = structuredClone(treinoJson) as unknown as NonNullable<Parameters<typeof carregarConfigTreino>[0]>;
    ruim.focos.lista[1]!.divisoes!.AB = ruim.focos.lista[1]!.divisoes!.AB!.slice(0, 1);
    expect(codigoErro(() => carregarConfigTreino(ruim))).toBe("CATALOGO_INVALIDO");
  });
});

describe("frequência sem dias fixos (decisão 120)", () => {
  it("espalha as sessões pela semana e reveza entre os treinos", () => {
    expect(diasDaFrequencia(3)).toEqual([espalharDias([0, 1, 2, 3, 4, 5, 6], 3)]);
    const abc = diasDaFrequencia(5, 3);
    expect(abc.map((d) => d.length)).toEqual([2, 2, 1]);
    expect(new Set(abc.flat()).size).toBe(5);
    expect(() => diasDaFrequencia(0)).toThrow(ErroMotor);
    expect(() => diasDaFrequencia(8)).toThrow(ErroMotor);
    expect(() => diasDaFrequencia(2, 3)).toThrow(ErroMotor);
  });
});
