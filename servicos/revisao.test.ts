/** Decisão 130: correções da revisão de dezembro de 2026. */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { abrirBanco } from "../db/conexao";
import { obterDia, obterRespostaTreino } from "../db/dias";
import { registrarPeso } from "../db/pesos";
import { PARAMETROS as P } from "../engine/config";
import { somarDias } from "../engine/datas";
import { avaliarSemaforoPorDeficit, deficitMaximoSeguro } from "../engine/semaforo";
import { cadastroCompleto } from "./apoioTestes";
import { balancoDoPlano, mudarMeta, perfilDoUsuario, salvarPlanoDoDia } from "./fluxoCadastro";
import { ajustarRefeicaoDoDia, detalhesDoDia, marcarTreinoDoDia, painel, registrarCardio, registrarSeguiOPlano, salvarDetalhesDoDia } from "./registroDia";
import { resumoDiario, resumoSemanal } from "./resumos";
import { planoDaSemana } from "./semana";

const INICIO = "2026-12-07"; // segunda-feira
const novo = () => {
  const db = abrirBanco(":memory:");
  return { db, ...cadastroCompleto(db, INICIO) };
};

describe("meta que não cabe no limite seguro", () => {
  it("propriedade: o maior déficit seguro nunca é vermelho, e 1 kcal a mais é", () => {
    fc.assert(fc.property(
      fc.double({ min: 1000, max: 4500, noNaN: true }), fc.double({ min: 40, max: 200, noNaN: true }), fc.constantFrom("masculino" as const, "feminino" as const),
      (G, pesoTendencia, sexo) => {
        const D = deficitMaximoSeguro({ G, pesoTendencia, sexo }, P);
        if (D > 0) expect(avaliarSemaforoPorDeficit({ D, G, pesoTendencia, sexo }, P).cor).not.toBe("vermelho");
        expect(avaliarSemaforoPorDeficit({ D: D + 1.001, G, pesoTendencia, sexo }, P).cor).toBe("vermelho");
      },
    ));
  });

  it("quem emagrece mais devagar continua com o app aberto e calorias seguras, antes e depois da data", () => {
    const { db, u } = novo();
    for (let i = 0; i <= 190; i += 7) registrarPeso(db, u, somarDias(INICIO, i), Math.round((90 - (8 * Math.min(i, 176)) / 176) * 10) / 10);
    const motivos = new Set<string>();
    for (let i = 0; i <= 190; i += 3) {
      const h = somarDias(INICIO, i);
      const p = painel(db, u, h);
      const s = planoDaSemana(db, u, h);
      expect(p.metaCalorica).toBeGreaterThanOrEqual(P.pisoCaloricoMasculino);
      expect(avaliarSemaforoPorDeficit({ D: s.deficit.D, G: s.gMedio, pesoTendencia: s.pesoTendencia.kg, sexo: "masculino" }, P).cor).not.toBe("vermelho");
      expect(p.semaforo.cor === "vermelho").toBe(p.meta.limite !== null);
      if (p.meta.limite) motivos.add(p.meta.limite.motivo);
    }
    expect([...motivos]).toEqual(["acima_do_seguro", "data_passou"]);

    const hoje = somarDias(INICIO, 190);
    expect(resumoDiario(db, u, hoje, hoje).metaCalorica).toBeGreaterThan(0);
    expect(resumoSemanal(db, u, hoje, hoje).metaCalorica).toBeGreaterThan(0);
    expect(perfilDoUsuario(db, u, hoje).previa.motivos).toEqual(["data_passou"]);
    const dataAlvo = balancoDoPlano(db, u, hoje).previa.sugestao!.primeiraVerde!;
    mudarMeta(db, u, { objetivo: "emagrecer", pesoAlvoKg: 80, modo: "data", dataAlvo }, hoje);
    expect(painel(db, u, hoje).meta).toMatchObject({ limite: null, dataAlvo });
  }, 20_000);
});

describe("o painel com o peso parado", () => {
  it("sobra de arredondamento no ritmo não derruba o painel", () => {
    const { db, u } = novo();
    const hoje = "2027-01-30";
    registrarPeso(db, u, somarDias(hoje, -P.janelaRitmoRealDias), 80.4);
    for (let i = 5; i >= 0; i--) registrarPeso(db, u, somarDias(hoje, -i), 80.4);
    expect(painel(db, u, hoje).projecao).toEqual({ tipo: "sem_queda" });
  });
});

describe("o dia registrado", () => {
  it('"Segui o plano" mantém o treino marcado e o gasto dele', () => {
    const { db, u, treinoId } = novo();
    const gasto = () => obterDia(db, u, INICIO)!.gastoReal;
    marcarTreinoDoDia(db, u, INICIO, treinoId, "feito", INICIO, null);
    const comTreino = gasto();
    registrarSeguiOPlano(db, u, INICIO, INICIO);
    expect(gasto()).toBe(comTreino);
    expect(obterRespostaTreino(db, u, INICIO)).toBe("treinei");
  });

  it('"Segui o plano" apaga o treino trocado e volta para a média da semana', () => {
    const { db, u, treinoId } = novo();
    registrarSeguiOPlano(db, u, INICIO, INICIO);
    const media = obterDia(db, u, INICIO)!.gastoReal;
    salvarDetalhesDoDia(db, u, INICIO, { ajustes: [{ tipo: "trocado", treinoPlanejadoId: treinoId, codigo: "02054", minutos: 30 }] }, INICIO);
    registrarSeguiOPlano(db, u, INICIO, INICIO);
    expect(obterRespostaTreino(db, u, INICIO)).toBeNull();
    expect(obterDia(db, u, INICIO)!.gastoReal).toBe(media);
  });

  it("voltar uma refeição ao plano não confirma o dia, mesmo com treino e cardio", () => {
    const { db, u, cafeId, treinoId } = novo();
    marcarTreinoDoDia(db, u, INICIO, treinoId, "feito", INICIO, null);
    registrarCardio(db, u, INICIO, "17190", 20, INICIO, null);
    ajustarRefeicaoDoDia(db, u, INICIO, cafeId, [{ alimento: "Pão", kcal: 300 }], INICIO, null);
    expect(obterDia(db, u, INICIO)!.status).toBe("alterado");
    ajustarRefeicaoDoDia(db, u, INICIO, cafeId, null, INICIO, null);
    expect(obterDia(db, u, INICIO)).toMatchObject({ status: "presumido", fechadoEm: null });
    expect(detalhesDoDia(db, u, INICIO, INICIO).ajustes).toHaveLength(2);
  });

  it("corrigir um dia antigo usa a meta que valia nele; o dia da mudança usa a nova", () => {
    const { db, u, treinoId } = novo();
    const hoje = "2026-12-15";
    painel(db, u, hoje);
    const D = obterDia(db, u, INICIO)!.deficitPlanejado!;
    mudarMeta(db, u, { objetivo: "recomposicao" }, hoje);
    marcarTreinoDoDia(db, u, INICIO, treinoId, "feito", hoje, null);
    marcarTreinoDoDia(db, u, hoje, treinoId, "feito", hoje, null);
    expect(D).toBeGreaterThan(0);
    expect(obterDia(db, u, INICIO)!.deficitPlanejado).toBe(D);
    expect(obterDia(db, u, hoje)!.deficitPlanejado).toBe(0);
  });

  it("mudar o cardápio não muda os dias que passaram, e hoje usa o novo", () => {
    const { db, u, almocoId } = novo();
    const hoje = "2026-12-08";
    const troca = { refeicoes: [{ nome: "Almoço", substituiPlanoRefeicaoId: almocoId, itens: [{ alimento: "Salada", kcal: 1200 }] }] };
    salvarDetalhesDoDia(db, u, INICIO, troca, INICIO);
    painel(db, u, hoje);
    salvarPlanoDoDia(db, u, "util", [{ nome: "Única", itens: [{ alimento: "Prato", quantidade: 1, unidade: "prato", kcal: 2000 }] }]);
    marcarTreinoDoDia(db, u, INICIO, null, "descanso", hoje, null);
    expect(obterDia(db, u, INICIO)!.ingestao).toBe(1700);
    expect(detalhesDoDia(db, u, INICIO, hoje).plano.map((r) => r.nome)).toEqual(["Café da manhã", "Almoço"]);
    salvarDetalhesDoDia(db, u, INICIO, troca, hoje);
    expect(obterDia(db, u, INICIO)!.ingestao).toBe(1700);
    expect(detalhesDoDia(db, u, hoje, hoje).plano.map((r) => r.nome)).toEqual(["Única"]);
  });
});
