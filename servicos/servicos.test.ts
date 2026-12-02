/**
 * Cenário completo: uma pessoa faz o cadastro e usa o app por alguns dias.
 * Valores de referência calculados à mão:
 *   homem, nascido em 10/01/1996, 180 cm, peso tendência 80 kg em 05/01/2026 (29 anos)
 *   TMB = 800 + 1.125 − 145 + 5 = 1.785 → 74,375 kcal por MET-hora
 *   dia útil = 29,8 MET-h; folga = 29,5 MET-h; musculação 60 min seg/qua/sex = +2,5 MET-h
 *   G útil com treino = 2.402,3125; útil sem treino = 2.216,375; folga = 2.194,0625
 *   G médio = 16.027,8125 ÷ 7 = 2.289,6875
 *   meta: 75 kg em 140 dias → D = 5 × 7.700 ÷ 140 = 275; ritmo 0,3125%/semana (verde)
 *   meta calórica = (2.289,6875 − 275) ÷ 0,9 = 2.238,5417
 */
import { beforeEach, describe, expect, it } from "vitest";
import { ErroMotor } from "../engine/erros";
import { abrirBanco, type Banco } from "../db/conexao";
import { obterPlanoAlimentar, registrarRefeicao, salvarPlanoAlimentar } from "../db/alimentacao";
import { obterDia, registrarAjusteTreino } from "../db/dias";
import { historicoDeMetas } from "../db/metas";
import { registrarPeso } from "../db/pesos";
import { listarPedidosAtividade, treinosDoDiaDaSemana } from "../db/rotina";
import { salvarDadosCorpo, salvarTriagem, usuarioPrincipal } from "../db/usuarios";
import { adicionarTreino, definirMeta, previaDaMeta, salvarRotina, salvarTiposDaSemana } from "./cadastro";
import { algoMudou, alteracaoDetalhada, deveriaPedirConfirmacao, fecharDia, seguiOPlano, situacaoDoDia } from "./diaADia";
import { planoDaSemana } from "./semana";

const SEGUNDA = "2026-01-05";
const UTIL = [
  { codigo: "07030", minutos: 480 }, { codigo: "07020", minutos: 240 }, { codigo: "11582", minutos: 480 },
  { codigo: "07040", minutos: 120 }, { codigo: "17152", minutos: 60 }, { codigo: "16010", minutos: 60 },
];
const FOLGA = [
  { codigo: "07030", minutos: 540 }, { codigo: "07020", minutos: 600 }, { codigo: "07040", minutos: 180 }, { codigo: "05030", minutos: 120 },
];
const item = (alimento: string, kcal: number) => ({ alimento, quantidade: 1, unidade: "porção", kcal });

function erroCom(codigo: string) {
  return expect.objectContaining({ codigo });
}

let db: Banco;
let u: number;

function cadastroBasico(): void {
  salvarDadosCorpo(db, u, { sexo: "masculino", nascimento: "1996-01-10", alturaCm: 180 });
  salvarTriagem(db, u, { gravidezOuAmamentacao: false, historicoTranstornoAlimentar: false, condicaoQueExigeAcompanhamento: false });
  for (const d of ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", SEGUNDA]) registrarPeso(db, u, d, 80);
}

function cadastroCompleto(): void {
  cadastroBasico();
  salvarRotina(db, u, "util", UTIL);
  salvarRotina(db, u, "folga", FOLGA);
  salvarTiposDaSemana(db, u, ["util", "util", "util", "util", "util", "folga", "folga"]);
  adicionarTreino(db, u, { codigo: "02054", minutos: 60, esforco: 5, diasDaSemana: [0, 2, 4] });
  salvarPlanoAlimentar(db, u, "util", [
    { nome: "Café", itens: [item("Café da manhã", 400)] },
    { nome: "Almoço", itens: [item("Almoço", 800)] },
    { nome: "Lanche", itens: [item("Lanche", 300)] },
    { nome: "Jantar", itens: [item("Jantar", 700)] },
  ]);
  salvarPlanoAlimentar(db, u, "folga", [{ nome: "Dia todo", itens: [item("Refeições de folga", 2300)] }]);
  definirMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 75, modo: "data", dataAlvo: "2026-05-25" }, SEGUNDA);
}

beforeEach(() => {
  db = abrirBanco(":memory:");
  u = usuarioPrincipal(db);
});

describe("cadastro: rotina e treinos", () => {
  it("rotina que não soma 24 h é recusada", () => {
    expect(() => salvarRotina(db, u, "util", UTIL.slice(1))).toThrow(erroCom("ORCAMENTO_NAO_FECHA"));
  });
  it("treino maior que o tempo de descanso/TV é recusado", () => {
    salvarRotina(db, u, "util", UTIL);
    salvarTiposDaSemana(db, u, Array(7).fill("util"));
    expect(() => adicionarTreino(db, u, { codigo: "02054", minutos: 241, esforco: 5, diasDaSemana: [0] })).toThrow(erroCom("TREINO_NAO_CABE"));
    adicionarTreino(db, u, { codigo: "02054", minutos: 200, esforco: 5, diasDaSemana: [0] });
    expect(() => adicionarTreino(db, u, { codigo: "17190", minutos: 41, esforco: 3, diasDaSemana: [0] })).toThrow(erroCom("TREINO_NAO_CABE"));
  });
  it("mudar a rotina e deixar um treino sem espaço é recusado", () => {
    salvarRotina(db, u, "util", UTIL);
    salvarTiposDaSemana(db, u, Array(7).fill("util"));
    adicionarTreino(db, u, { codigo: "02054", minutos: 120, esforco: 5, diasDaSemana: [0] });
    const menosTV = UTIL.map((b) => (b.codigo === "07020" ? { ...b, minutos: 60 } : b.codigo === "07030" ? { ...b, minutos: 660 } : b));
    expect(() => salvarRotina(db, u, "util", menosTV)).toThrow(erroCom("TREINO_NAO_CABE"));
  });
  it("atividade fora do catálogo: registra o treino aproximado e o pedido", () => {
    salvarRotina(db, u, "util", UTIL);
    salvarTiposDaSemana(db, u, Array(7).fill("util"));
    adicionarTreino(db, u, { codigo: "02040", minutos: 60, esforco: 8, diasDaSemana: [1], aproximado: true, atividadeReal: "CrossFit" });
    expect(treinosDoDiaDaSemana(db, u, 1)[0]).toMatchObject({ aproximado: true, atividadeReal: "CrossFit" });
    expect(listarPedidosAtividade(db, u)).toEqual([{ nome: "CrossFit", codigoAproximado: "02040" }]);
  });
  it("atividade e esforço inválidos são recusados", () => {
    expect(() => adicionarTreino(db, u, { codigo: "99999", minutos: 60, esforco: 5, diasDaSemana: [0] })).toThrow(erroCom("CODIGO_DESCONHECIDO"));
    expect(() => adicionarTreino(db, u, { codigo: "02054", minutos: 60, esforco: 11, diasDaSemana: [0] })).toThrow(erroCom("ENTRADA_INVALIDA"));
  });
});

describe("cadastro: meta", () => {
  it("sem triagem respondida, não gera meta", () => {
    salvarDadosCorpo(db, u, { sexo: "masculino", nascimento: "1996-01-10", alturaCm: 180 });
    registrarPeso(db, u, SEGUNDA, 80);
    expect(() => previaDaMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 75, modo: "data", dataAlvo: "2026-05-25" }, SEGUNDA)).toThrow(erroCom("CADASTRO_INCOMPLETO"));
  });
  it("triagem com restrição bloqueia o plano", () => {
    cadastroBasico();
    salvarTriagem(db, u, { gravidezOuAmamentacao: false, historicoTranstornoAlimentar: true, condicaoQueExigeAcompanhamento: false });
    expect(() => previaDaMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 75, modo: "data", dataAlvo: "2026-05-25" }, SEGUNDA)).toThrow(erroCom("TRIAGEM_BLOQUEIA"));
  });
  it("menor de idade é bloqueado pela triagem", () => {
    cadastroBasico();
    salvarDadosCorpo(db, u, { sexo: "masculino", nascimento: "2010-01-01", alturaCm: 180 });
    expect(() => previaDaMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 75, modo: "data", dataAlvo: "2026-05-25" }, SEGUNDA)).toThrow(erroCom("TRIAGEM_BLOQUEIA"));
  });
  it("peso-alvo com IMC abaixo de 18,5 é recusado", () => {
    cadastroBasico();
    expect(() => definirMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 55, modo: "data", dataAlvo: "2026-12-01" }, SEGUNDA)).toThrow(erroCom("META_INSEGURA"));
  });
  it("antes da rotina, a prévia usa só o ritmo", () => {
    cadastroBasico();
    const p = previaDaMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 75, modo: "data", dataAlvo: "2026-05-25" }, SEGUNDA);
    expect(p).toMatchObject({ cor: "verde", semaforoCompleto: false, metaCalorica: null });
    expect(p.deficit.D).toBeCloseTo(275, 9);
  });
  it("meta vermelha não é aceita e vem com sugestão de data", () => {
    cadastroBasico();
    let erro: unknown;
    try {
      definirMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 70, modo: "data", dataAlvo: "2026-02-04" }, SEGUNDA);
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ErroMotor);
    const detalhes = (erro as ErroMotor).detalhes as { sugestao: { primeiraSegura: string; primeiraVerde: string } };
    expect(detalhes.sugestao.primeiraSegura > "2026-02-04").toBe(true);
    expect(detalhes.sugestao.primeiraVerde >= detalhes.sugestao.primeiraSegura).toBe(true);
    expect(historicoDeMetas(db, u)).toHaveLength(0);
    // a data sugerida é aceita
    expect(() => definirMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 70, modo: "data", dataAlvo: detalhes.sugestao.primeiraVerde }, SEGUNDA)).not.toThrow();
  });
});

describe("plano da semana (valores de referência no topo do arquivo)", () => {
  it("basal, gasto por dia, déficit, meta calórica e semáforo", () => {
    cadastroCompleto();
    const p = planoDaSemana(db, u, "2026-01-08");
    expect(p.segunda).toBe(SEGUNDA);
    expect(p.pesoTendencia.kg).toBe(80);
    expect(p.tmb.tmb).toBeCloseTo(1785, 9);
    // Decisão 120: sem dia fixo, cada dia leva a média do treino (3 × 185,9375 ÷ 7 = 79,6875 kcal).
    expect(p.gPorDia[0]).toBeCloseTo(2216.375 + 79.6875, 6); // dia útil
    expect(p.gPorDia[1]).toBeCloseTo(2216.375 + 79.6875, 6); // dia útil: igual, o treino não tem dia
    expect(p.gPorDia[5]).toBeCloseTo(2194.0625 + 79.6875, 6); // sábado (folga)
    expect(p.gMedio).toBeCloseTo(2289.6875, 6);
    expect(p.deficit.D).toBeCloseTo(275, 9);
    expect(p.metaCalorica).toBeCloseTo(2238.5417, 3);
    expect(p.semaforo.cor).toBe("verde");
    expect(p.avisosPlanoAlimentar.util).toMatchObject({ total: 2200, aviso: false });
  });
  it("cadastro incompleto informa o que falta", () => {
    cadastroBasico();
    expect(() => planoDaSemana(db, u, SEGUNDA)).toThrow(erroCom("CADASTRO_INCOMPLETO"));
  });
});

describe("dia a dia", () => {
  beforeEach(cadastroCompleto);

  it("dia sem interação é presumido e nunca gera saldo positivo", () => {
    // segunda (decisão 120, média do treino): G 2.296,0625 + TEF 220 − ingestão 2.200 = 316,0625; menos D 275 = +41,1 → limitado a 0
    expect(fecharDia(db, u, SEGUNDA)).toMatchObject({ tipo: "fechado", status: "presumido", saldo: 0, limitadoAZero: true });
  });
  it("'segui o plano' confirma e conta o saldo positivo", () => {
    seguiOPlano(db, u, SEGUNDA);
    const r = fecharDia(db, u, SEGUNDA);
    expect(r).toMatchObject({ tipo: "fechado", status: "confirmado", ingestao: 2200 });
    if (r.tipo === "fechado") expect(r.saldo).toBeCloseTo(41.0625, 6);
    expect(obterDia(db, u, SEGUNDA)?.saldo).toBeCloseTo(41.0625, 6);
  });
  it("alterado: futebol extra e jantar fora no lugar do jantar do plano", () => {
    const terca = "2026-01-06";
    algoMudou(db, u, terca, "ambos");
    expect(fecharDia(db, u, terca)).toEqual({ tipo: "pendente", status: "pendente" });
    const jantar = obterPlanoAlimentar(db, u, "util").find((r) => r.nome === "Jantar")!;
    registrarRefeicao(db, u, terca, { nome: "Pizza", substituiPlanoRefeicaoId: jantar.id, itens: [{ alimento: "Pizza", kcal: 1200, origem: "estimativa" }] });
    registrarAjusteTreino(db, u, terca, { tipo: "extra", codigo: "15610", minutos: 60, esforco: 6 });
    alteracaoDetalhada(db, u, terca, "ambos", true);
    // Futebol: 74,375 × (29,8 − 1 + 7) = 2.662,625 sem treino nenhum. Decisão 122: sem "Treinei"/"Não treinei", o dia
    // fica com a média dos treinos da semana (+79,6875) e o futebol soma a ela: G = 2.742,3125.
    // ingestão = 2.200 − 700 + 1.200 = 2.700; déficit = 312,3125; saldo = −42,375 + 79,6875 = 37,3125
    const r = fecharDia(db, u, terca);
    expect(r).toMatchObject({ tipo: "fechado", status: "alterado", ingestao: 2700 });
    if (r.tipo === "fechado") {
      expect(r.gastoReal).toBeCloseTo(2742.3125, 6);
      expect(r.saldo).toBeCloseTo(37.3125, 6);
    }
  });
  it("treino não feito: as horas voltam a descanso/TV", () => {
    const quarta = "2026-01-07";
    const treino = treinosDoDiaDaSemana(db, u, 2)[0]!;
    registrarAjusteTreino(db, u, quarta, { tipo: "nao_feito", treinoPlanejadoId: treino.id });
    alteracaoDetalhada(db, u, quarta, "treino");
    // G = 2.216,375; ingestão 2.200 → déficit 236,375 → saldo −38,625
    const r = fecharDia(db, u, quarta);
    if (r.tipo !== "fechado") throw new Error("esperava dia fechado");
    expect(r.gastoReal).toBeCloseTo(2216.375, 6);
    expect(r.saldo).toBeCloseTo(-38.625, 6);
  });
  it("ingestão muito baixa pede confirmação antes de fechar", () => {
    const quinta = "2026-01-08";
    for (const r of obterPlanoAlimentar(db, u, "util")) {
      registrarRefeicao(db, u, quinta, { nome: `Pulei ${r.nome}`, substituiPlanoRefeicaoId: r.id, itens: [] });
    }
    registrarRefeicao(db, u, quinta, { nome: "Sopa", itens: [{ alimento: "Sopa", kcal: 500, origem: "manual" }] });
    alteracaoDetalhada(db, u, quinta, "comida");
    expect(fecharDia(db, u, quinta)).toMatchObject({ tipo: "requer_confirmacao", ingestao: 500, limite: 892.5 });
    expect(obterDia(db, u, quinta)?.fechadoEm).toBeNull();
    expect(fecharDia(db, u, quinta, { confirmarIngestaoBaixa: true })).toMatchObject({ tipo: "fechado", ingestao: 500 });
  });
  it("alteração pendente vira 'sem detalhes' depois do prazo", () => {
    algoMudou(db, u, SEGUNDA);
    expect(situacaoDoDia(db, u, SEGUNDA, "2026-01-06")).toEqual({ status: "pendente", semDetalhes: false });
    expect(situacaoDoDia(db, u, SEGUNDA, "2026-01-07")).toEqual({ status: "pendente", semDetalhes: true });
  });
  it("após 3 dias presumidos seguidos, pede confirmação", () => {
    expect(deveriaPedirConfirmacao(db, u, SEGUNDA)).toBe(true); // 01 a 04/01 sem interação
    seguiOPlano(db, u, "2026-01-04");
    expect(deveriaPedirConfirmacao(db, u, SEGUNDA)).toBe(false);
  });
});
