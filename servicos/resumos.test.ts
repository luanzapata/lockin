import { beforeEach, describe, expect, it } from "vitest";
import { ErroMotor } from "../engine/erros";
import { abrirBanco, type Banco } from "../db/conexao";
import { registrarEscolha } from "../db/dias";
import { registrarPeso } from "../db/pesos";
import { cadastroCompleto } from "./apoioTestes";
import { registrarAlgoMudou, registrarSeguiOPlano, salvarDetalhesDoDia } from "./registroDia";
import { resumoDiario, resumoMensal, resumoSemanal } from "./resumos";

const SEG = "2026-11-23";
const TER = "2026-11-24";
const QUA = "2026-11-25";
const QUI = "2026-11-26";
const DOM = "2026-11-29";
let db: Banco;
let ids: ReturnType<typeof cadastroCompleto>;

const codigo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof ErroMotor) return e.codigo;
    throw e;
  }
  return undefined;
};

beforeEach(() => {
  db = abrirBanco(":memory:");
  ids = cadastroCompleto(db, SEG);
});

describe("resumo diário (SPEC 6.6)", () => {
  it("ingestão, gasto, déficit realizado vs planejado, saldo, status e semáforo", () => {
    registrarSeguiOPlano(db, ids.u, SEG, TER);
    const r = resumoDiario(db, ids.u, SEG, TER);
    expect(r).toMatchObject({ status: "confirmado", tipo: "util", emAndamento: false });
    expect(r.semaforo).toBe("verde");
    const n = r.numeros!;
    expect(n.ingestao).toBe(2000);
    expect(n.gastoTotal).toBeCloseTo(n.gastoSemDigestao + 0.1 * 2000, 6);
    expect(n.deficitRealizado).toBeCloseTo(n.gastoTotal - 2000, 6);
    expect(n.saldo).toBeCloseTo(n.deficitRealizado - n.deficitPlanejado, 6);
    // Decisão 79: o déficit mostrado na tela é o planejado mais o saldo (igual ao realizado num dia registrado).
    expect(n.deficitFeito).toBeCloseTo(n.deficitRealizado, 6);
    // Decisão 89: quanto o que foi comido ficou acima ou abaixo da meta do dia.
    expect(n.comeuMenosMeta).toBeCloseTo(2000 - r.metaCalorica, 6);
    expect(n.impactoDias).toBeCloseTo(n.saldo / n.deficitPlanejado, 6);
    expect(r.treinos.planejados).toHaveLength(1); // segunda tem musculação
    expect(r.treinos.kcalReal).toBeCloseTo(r.treinos.kcalPrevista, 6);
  });

  it("hoje sem registro fica 'em andamento', sem números", () => {
    const r = resumoDiario(db, ids.u, TER, TER);
    expect(r).toMatchObject({ emAndamento: true, numeros: null });
  });

  it("dia pendente não tem números nem treinos realizados", () => {
    registrarAlgoMudou(db, ids.u, SEG, "treino", TER);
    const r = resumoDiario(db, ids.u, SEG, TER);
    expect(r).toMatchObject({ status: "pendente", numeros: null });
    expect(r.treinos.realizados).toBeNull();
  });
});

describe("resumo semanal (SPEC 6.6)", () => {
  it("treinos planejados vs feitos, extras, calorias previstas vs reais e efeito líquido", () => {
    registrarSeguiOPlano(db, ids.u, SEG, QUI);
    salvarDetalhesDoDia(db, ids.u, TER, { ajustes: [{ tipo: "extra", codigo: "17200", minutos: 30, esforco: 5 }] }, QUI);
    salvarDetalhesDoDia(db, ids.u, QUA, { ajustes: [{ tipo: "feito", treinoPlanejadoId: ids.treinoId }] }, QUI);
    const r = resumoSemanal(db, ids.u, QUA, QUI);
    expect(r.segunda).toBe(SEG);
    expect(r.domingo).toBe(DOM);
    expect(r.dias.map((d) => d.data)).toEqual([SEG, TER, QUA]); // quinta (hoje) ainda sem registro
    // Decisão 120: planejados = a frequência da semana (3 vezes); feitos = os marcados.
    expect(r.treinos).toMatchObject({ planejados: 3, feitos: 1, naoFeitos: 2, trocados: 0, extras: 1 });
    expect(r.treinos.efeitoLiquido).toBeCloseTo(r.treinos.kcalReal - r.treinos.kcalPrevista, 6);
    expect(r.aderencia).toMatchObject({ dias: 3, registrados: 3, presumidos: 0, pendentes: 0 });
  });

  it("saldo da semana, meta batida e impacto na data", () => {
    registrarSeguiOPlano(db, ids.u, SEG, QUI);
    const r = resumoSemanal(db, ids.u, SEG, QUI);
    const soma = r.dias.reduce((s, d) => s + (d.saldo ?? 0), 0);
    expect(r.saldo).toBeCloseTo(soma, 6);
    expect(r.metaBatida).toBe(r.saldo >= 0);
    expect(r.impactoDias).toBeCloseTo(r.saldo / r.deficitPlanejado, 6);
  });

  it("alteração sem detalhes aparece na semana e fica fora do saldo e das médias", () => {
    registrarAlgoMudou(db, ids.u, SEG, "comida", SEG);
    const r = resumoSemanal(db, ids.u, SEG, QUI); // prazo de segunda acabou na terça
    expect(r.semDetalhes).toEqual([SEG]);
    expect(r.dias.find((d) => d.data === SEG)!.saldo).toBeNull();
    expect(r.aderencia.pendentes).toBe(1);
  });

  it("recusa semana fora do acompanhamento", () => {
    expect(codigo(() => resumoSemanal(db, ids.u, "2026-11-10", QUI))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => resumoSemanal(db, ids.u, "2026-12-07", QUI))).toBe("ENTRADA_INVALIDA");
  });
});

describe("resumo mensal (SPEC 6.6)", () => {
  it("tendência do peso, ritmo real, projeção, aderência e escolhas", () => {
    // Pesos caindo 0,1 kg por dia desde 3 semanas antes (início do uso conta pela meta).
    for (let i = 0; i <= 21; i++) {
      const d = new Date(Date.UTC(2026, 10, 9 + i)).toISOString().slice(0, 10);
      registrarPeso(db, ids.u, d, Math.round((92 - i * 0.1) * 10) / 10);
    }
    registrarEscolha(db, ids.u, { data: TER, tipo: "saldo", opcoes: { manter: 1 }, recomendada: "manter", escolhida: "manter" });
    const r = resumoMensal(db, ids.u, "2026-11", "2026-11-30");
    expect(r.de).toBe("2026-11-01");
    expect(r.ate).toBe("2026-11-30");
    expect(r.peso.serie).toHaveLength(30);
    expect(r.peso.variacao!).toBeLessThan(0);
    expect(r.ritmoReal!.kgPorSemana).toBeCloseTo(-0.7, 1);
    expect(r.projecao.tipo).toBe("data");
    expect(r.aderencia.dias).toBe(7); // 23 a 29 de novembro (o dia 30 é hoje e ainda não tem registro)
    expect(r.escolhas).toHaveLength(1);
  });

  it("recusa mês inválido ou fora do acompanhamento", () => {
    expect(codigo(() => resumoMensal(db, ids.u, "2026-13", QUI))).toBe("DATA_INVALIDA");
    expect(codigo(() => resumoMensal(db, ids.u, "11/2026", QUI))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => resumoMensal(db, ids.u, "2026-10", QUI))).toBe("ENTRADA_INVALIDA");
  });
});
