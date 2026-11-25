import { beforeEach, describe, expect, it } from "vitest";
import { ErroMotor } from "../engine/erros";
import { obterPlanoAlimentar } from "../db/alimentacao";
import { abrirBanco, type Banco } from "../db/conexao";
import { listarAjustesTreino, obterDia } from "../db/dias";
import { listarPesos } from "../db/pesos";
import { listarTreinosPlanejados } from "../db/rotina";
import { usuarioPrincipal } from "../db/usuarios";
import {
  adicionarTreinoDoCadastro, concluirCadastro, concluirEtapa, guardarRascunhoMeta, responderTriagem, salvarCorpo,
  salvarDiasDoCadastro, salvarPlanoDoDia, salvarPreferenciasDoCadastro, salvarRotinaDoCadastro,
} from "./fluxoCadastro";
import {
  confirmarIngestaoBaixa, detalhesDoDia, fecharDiasPassados, painel, registrarAlgoMudou, registrarPesoDoDia,
  registrarSeguiOPlano, salvarDetalhesDoDia,
} from "./registroDia";

const INICIO = "2026-11-23"; // segunda-feira
const QUA = "2026-11-25";
const QUI = "2026-11-26";
let db: Banco;
let u: number;
let almocoId: number;
let cafeId: number;
let treinoId: number;

const TACO = [
  { id: 3, nome: "Arroz, tipo 1, cozido", categoria: "Cereais e derivados", kcal: 128.3, proteinaG: 2.5, lipidiosG: 0.2, carboidratoG: 28.1, fibraG: 1.6 },
];

function codigo(f: () => unknown): string | undefined {
  try {
    f();
  } catch (e) {
    if (e instanceof ErroMotor) return e.codigo;
    throw e;
  }
  return undefined;
}

beforeEach(() => {
  db = abrirBanco(":memory:");
  u = usuarioPrincipal(db);
  salvarCorpo(db, u, { sexo: "masculino", nascimento: "1995-05-10", alturaCm: 178, pesoKg: 90 }, INICIO);
  responderTriagem(db, u, { gravidezOuAmamentacao: false, historicoTranstornoAlimentar: false, condicaoQueExigeAcompanhamento: false }, INICIO);
  guardarRascunhoMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 80, modo: "data", dataAlvo: "2027-06-01" }, INICIO);
  salvarRotinaDoCadastro(db, u, "util", [
    { codigo: "07030", minutos: 480 }, { codigo: "11582", minutos: 480 }, { codigo: "07020", minutos: 300 },
    { codigo: "16015", minutos: 60 }, { codigo: "07040", minutos: 120 },
  ]);
  salvarDiasDoCadastro(db, u, Array(7).fill("util"));
  concluirEtapa(db, u, "rotina", INICIO);
  adicionarTreinoDoCadastro(db, u, { codigo: "02054", minutos: 60, esforco: 6, diasDaSemana: [0, 2, 4] });
  concluirEtapa(db, u, "treinos", INICIO);
  salvarPlanoDoDia(db, u, "util", [
    { nome: "Café da manhã", itens: [{ alimento: "Pão com ovo", quantidade: 1, unidade: "porção", kcal: 500 }] },
    { nome: "Almoço", itens: [{ alimento: "Prato feito", quantidade: 1, unidade: "prato", kcal: 1500 }] },
  ]);
  concluirEtapa(db, u, "alimentacao", INICIO);
  salvarPreferenciasDoCadastro(db, u, { fuso: "America/Sao_Paulo" }, INICIO);
  concluirCadastro(db, u, INICIO);
  // A meta guarda a hora real em que foi salva; fixa no dia de início para os testes.
  db.prepare("UPDATE meta SET criada_em = ?").run(`${INICIO}T15:00:00.000Z`);
  [cafeId, almocoId] = obterPlanoAlimentar(db, u, "util").map((r) => r.id) as [number, number];
  treinoId = listarTreinosPlanejados(db, u)[0]!.id;
});

describe("painel (SPEC 4.7 e 6.6)", () => {
  it("no primeiro dia: meta, semáforo, hoje presumido e projeção com dados insuficientes", () => {
    const p = painel(db, u, INICIO);
    expect(p.meta).toMatchObject({ objetivo: "emagrecer" as const, pesoAlvoKg: 80, dataAlvo: "2027-06-01" });
    expect(p.semaforo.cor).not.toBe("vermelho");
    expect(p.metaCalorica).toBeGreaterThan(0);
    expect(p.hojeDia).toMatchObject({ tipo: "util", status: "presumido", planoKcal: 2000 });
    expect(p.hojeDia.treinos).toHaveLength(1);
    expect(p.ritmoReal).toBeNull();
    expect(p.projecao).toEqual({ tipo: "dados_insuficientes" });
    expect(p.dias.map((d) => d.data)).toEqual([INICIO]);
    expect(p.avisos).toEqual([]);
  });

  it("fecha sozinho os dias passados; dia presumido nunca tem saldo positivo", () => {
    const p = painel(db, u, QUI);
    expect(p.dias.map((d) => d.data)).toEqual([QUI, QUA, "2026-11-24", INICIO]);
    for (const d of [INICIO, "2026-11-24", QUA]) {
      const r = obterDia(db, u, d)!;
      expect(r.fechadoEm).not.toBeNull();
      expect(r.saldo!).toBeLessThanOrEqual(0);
    }
    expect(obterDia(db, u, QUI)).toBeNull(); // hoje só fecha quando acabar (ou quando algo for registrado)
    expect(p.avisos).toContainEqual({ tipo: "presumidos_seguidos", quantidade: 3 });
  });

  it("dia com alteração pendente: aviso para detalhar até o fim do dia seguinte, depois 'sem detalhes'", () => {
    registrarAlgoMudou(db, u, QUA, "comida", QUA);
    expect(obterDia(db, u, QUA)).toMatchObject({ status: "pendente", oQueMudou: "comida", saldo: null });
    expect(painel(db, u, QUI).avisos).toContainEqual({ tipo: "detalhar", data: QUA, prazo: QUI });
    expect(painel(db, u, "2026-11-27").avisos).toContainEqual({ tipo: "sem_detalhes", data: QUA });
  });
});

describe("check-in e exceções (SPEC 6.1 a 6.3)", () => {
  it("'segui o plano' confirma e calcula o saldo do dia", () => {
    const r = registrarSeguiOPlano(db, u, QUA, QUI);
    expect(r).toMatchObject({ tipo: "fechado", status: "confirmado", ingestao: 2000 });
    expect(obterDia(db, u, QUA)!.status).toBe("confirmado");
  });

  it("detalhar: troca o almoço (TACO + manual) e marca o treino como não feito", () => {
    const r = salvarDetalhesDoDia(db, u, QUA, {
      refeicoes: [{ nome: "Almoço fora", substituiPlanoRefeicaoId: almocoId, itens: [
        { tacoId: 3, quantidade: 200 },
        { alimento: "Feijoada", quantidade: 1, unidade: "prato", kcal: 650 },
      ] }],
      ajustes: [{ tipo: "nao_feito", treinoPlanejadoId: treinoId }],
    }, QUI, TACO);
    // Ingestão = plano (2000) − almoço do plano (1500) + almoço registrado (257 + 650).
    expect(r).toMatchObject({ tipo: "fechado", status: "alterado", ingestao: 500 + 257 + 650 });
    expect(obterDia(db, u, QUA)).toMatchObject({ status: "alterado", oQueMudou: "ambos" });

    const d = detalhesDoDia(db, u, QUA, QUI);
    expect(d.refeicoes[0]!.itens.map((i) => i.origem)).toEqual(["base_nutricional", "manual"]);
    expect(d.ajustes).toEqual([expect.objectContaining({ tipo: "nao_feito", treinoPlanejadoId: treinoId })]);
  });

  it("treino não feito reduz o gasto real do dia", () => {
    const feito = registrarSeguiOPlano(db, u, QUA, QUI);
    const naoFeito = salvarDetalhesDoDia(db, u, QUA, { ajustes: [{ tipo: "nao_feito", treinoPlanejadoId: treinoId }] }, QUI);
    if (feito.tipo !== "fechado" || naoFeito.tipo !== "fechado") throw new Error("esperava dia fechado");
    expect(naoFeito.gastoReal).toBeLessThan(feito.gastoReal);
    expect(naoFeito.saldo).toBeLessThan(feito.saldo);
  });

  it("detalhar de novo substitui as exceções; sem exceções o dia volta a seguir o plano", () => {
    salvarDetalhesDoDia(db, u, QUA, { ajustes: [{ tipo: "extra", codigo: "17200", minutos: 30, esforco: 5 }] }, QUI);
    expect(listarAjustesTreino(db, u, QUA)).toHaveLength(1);
    salvarDetalhesDoDia(db, u, QUA, { refeicoes: [], ajustes: [] }, QUI);
    expect(listarAjustesTreino(db, u, QUA)).toHaveLength(0);
    expect(obterDia(db, u, QUA)!.status).toBe("confirmado");
  });

  it("saída rápida: estimativa marca o dia e os itens com confiança menor", () => {
    salvarDetalhesDoDia(db, u, QUA, {
      estimativa: true,
      refeicoes: [{ nome: "Jantar fora", itens: [{ alimento: "Rodízio", kcal: 1200 }] }],
    }, QUI);
    expect(obterDia(db, u, QUA)!.estimativa).toBe(true);
    expect(detalhesDoDia(db, u, QUA, QUI).refeicoes[0]!.itens[0]!.origem).toBe("estimativa");
  });

  it("ingestão muito baixa pede confirmação antes de fechar (SPEC 6.2)", () => {
    const r = salvarDetalhesDoDia(db, u, QUA, {
      refeicoes: [
        { nome: "Pulei", substituiPlanoRefeicaoId: cafeId, itens: [] },
        { nome: "Pulei", substituiPlanoRefeicaoId: almocoId, itens: [] },
      ],
    }, QUI);
    expect(r.tipo).toBe("requer_confirmacao");
    expect(painel(db, u, QUI).avisos).toContainEqual({ tipo: "confirmar_ingestao", data: QUA });
    expect(confirmarIngestaoBaixa(db, u, QUA, QUI)).toMatchObject({ tipo: "fechado", ingestao: 0 });
    expect(painel(db, u, QUI).avisos).not.toContainEqual({ tipo: "confirmar_ingestao", data: QUA });
  });

  it("recusa datas fora do acompanhamento e exceções inválidas, sem gravar nada", () => {
    expect(codigo(() => registrarSeguiOPlano(db, u, "2026-11-27", QUI))).toBe("ENTRADA_INVALIDA"); // futuro
    expect(codigo(() => registrarSeguiOPlano(db, u, "2026-11-20", QUI))).toBe("ENTRADA_INVALIDA"); // antes do início
    expect(codigo(() => salvarDetalhesDoDia(db, u, QUA, { refeicoes: [{ nome: "X", substituiPlanoRefeicaoId: 9999, itens: [] }] }, QUI))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarDetalhesDoDia(db, u, "2026-11-24", { ajustes: [{ tipo: "nao_feito", treinoPlanejadoId: treinoId }] }, QUI))).toBe("ENTRADA_INVALIDA"); // terça não tem treino
    expect(codigo(() => salvarDetalhesDoDia(db, u, QUA, { ajustes: [
      { tipo: "nao_feito", treinoPlanejadoId: treinoId }, { tipo: "feito", treinoPlanejadoId: treinoId, minutos: 30 },
    ] }, QUI))).toBe("ENTRADA_INVALIDA");
    // Treino extra que não cabe no tempo de descanso: nada é gravado.
    expect(() => salvarDetalhesDoDia(db, u, QUA, { ajustes: [{ tipo: "extra", codigo: "17200", minutos: 600, esforco: 5 }] }, QUI)).toThrow(ErroMotor);
    expect(listarAjustesTreino(db, u, QUA)).toHaveLength(0);
    expect(obterDia(db, u, QUA)).toBeNull();
  });
});

describe("peso e fechamento automático", () => {
  it("registra o peso de hoje", () => {
    registrarPesoDoDia(db, u, 89.4, undefined, QUI);
    expect(listarPesos(db, u).at(-1)).toEqual({ data: QUI, kg: 89.4 });
    expect(codigo(() => registrarPesoDoDia(db, u, 0, undefined, QUI))).toBe("ENTRADA_INVALIDA");
  });

  it("não refecha dias já fechados", () => {
    fecharDiasPassados(db, u, QUI);
    const antes = obterDia(db, u, INICIO)!.fechadoEm;
    fecharDiasPassados(db, u, QUI);
    expect(obterDia(db, u, INICIO)!.fechadoEm).toBe(antes);
  });
});

describe("começando no meio da semana (decisão 38)", () => {
  it("a primeira semana usa o primeiro peso registrado, mesmo sem peso antes da segunda-feira", () => {
    // Move o início (meta e peso) para quarta-feira; a segunda dessa semana fica sem peso anterior.
    db.prepare("UPDATE meta SET criada_em = ?").run(`${QUA}T15:00:00.000Z`);
    db.prepare("UPDATE registro_peso SET data = ?").run(QUA);
    const p = painel(db, u, "2026-11-27");
    expect(p.dias.map((d) => d.data)).toEqual(["2026-11-27", QUI, QUA]);
    expect(obterDia(db, u, QUA)!.fechadoEm).not.toBeNull();
  });
});

describe("dia já fechado que passa a pedir confirmação", () => {
  it("desfaz o saldo antigo e mostra o aviso até confirmar", () => {
    fecharDiasPassados(db, u, QUI); // QUA fecha como presumido
    expect(obterDia(db, u, QUA)!.saldo).not.toBeNull();
    const r = salvarDetalhesDoDia(db, u, QUA, {
      refeicoes: [
        { nome: "Pulei", substituiPlanoRefeicaoId: cafeId, itens: [] },
        { nome: "Pulei", substituiPlanoRefeicaoId: almocoId, itens: [] },
      ],
    }, QUI);
    expect(r.tipo).toBe("requer_confirmacao");
    expect(obterDia(db, u, QUA)).toMatchObject({ status: "alterado", saldo: null, fechadoEm: null });
    expect(painel(db, u, QUI).avisos).toContainEqual({ tipo: "confirmar_ingestao", data: QUA });
  });
});
