import { beforeEach, describe, expect, it } from "vitest";
import { CARDAPIO } from "../engine/config";
import { ErroMotor } from "../engine/erros";
import { abrirBanco, type Banco } from "../db/conexao";
import { historicoDeMetas, obterMetaAtiva } from "../db/metas";
import { obterPerfil, usuarioPrincipal } from "../db/usuarios";
import {
  adicionarTreinoDoCadastro, concluirCadastro, concluirEtapa, estadoDoCadastro, guardarRascunhoMeta, hojeNoFuso, obterRascunhoMeta,
  previaMeta, proporDieta, proporTreino, responderTriagem, salvarRotinaPorPerguntas, salvarTreinoMontado, sugerirObjetivoDoCadastro, revisaoDoCadastro, salvarCorpo, salvarDiasDoCadastro, salvarPlanoDoDia, salvarPreferenciasDoCadastro,
  salvarRotinaDoCadastro,
} from "./fluxoCadastro";

const HOJE = "2026-11-23"; // segunda-feira
let db: Banco;
let u: number;

const CORPO = { sexo: "masculino" as const, nascimento: "1995-05-10", alturaCm: 178, pesoKg: 90 };
const SEM_RISCO = { gravidezOuAmamentacao: false, historicoTranstornoAlimentar: false, condicaoQueExigeAcompanhamento: false };
const META_VERDE = { objetivo: "emagrecer" as const, pesoAlvoKg: 80, modo: "data", dataAlvo: "2027-06-01" };
const META_VERMELHA = { objetivo: "emagrecer" as const, pesoAlvoKg: 80, modo: "data", dataAlvo: "2026-12-20" };
const ROTINA_UTIL = [
  { codigo: "07030", minutos: 480 }, { codigo: "11582", minutos: 480 }, { codigo: "07020", minutos: 300 },
  { codigo: "16015", minutos: 60 }, { codigo: "07040", minutos: 120 },
];
const ROTINA_FOLGA = [{ codigo: "07030", minutos: 540 }, { codigo: "07020", minutos: 600 }, { codigo: "07040", minutos: 300 }];
const SEMANA = ["util", "util", "util", "util", "util", "folga", "folga"];
const PLANO = [{ nome: "Almoço", itens: [{ alimento: "Arroz, feijão e frango", quantidade: 1, unidade: "prato", kcal: 2000 }] }];

function codigo(f: () => unknown): string | undefined {
  try {
    f();
  } catch (e) {
    if (e instanceof ErroMotor) return e.codigo;
    throw e;
  }
  return undefined;
}

function ateRotina() {
  salvarCorpo(db, u, CORPO, HOJE);
  responderTriagem(db, u, SEM_RISCO, HOJE);
  guardarRascunhoMeta(db, u, META_VERDE, HOJE);
  salvarRotinaDoCadastro(db, u, "util", ROTINA_UTIL);
  salvarRotinaDoCadastro(db, u, "folga", ROTINA_FOLGA);
  salvarDiasDoCadastro(db, u, SEMANA);
  concluirEtapa(db, u, "rotina", HOJE);
}

function ateRevisao() {
  ateRotina();
  concluirEtapa(db, u, "treinos", HOJE);
  salvarPlanoDoDia(db, u, "util", PLANO);
  salvarPlanoDoDia(db, u, "folga", PLANO);
  concluirEtapa(db, u, "alimentacao", HOJE);
  salvarPreferenciasDoCadastro(db, u, { fuso: "America/Sao_Paulo" }, HOJE);
}

beforeEach(() => {
  db = abrirBanco(":memory:");
  u = usuarioPrincipal(db);
});

describe("cadastro em etapas (SPEC 3, decisões 23 e 32)", () => {
  it("percorre as etapas na ordem e conclui salvando a meta", () => {
    expect(obterPerfil(db, u).etapaCadastro).toBe("corpo");
    salvarCorpo(db, u, CORPO, HOJE);
    expect(obterPerfil(db, u).etapaCadastro).toBe("triagem");
    expect(responderTriagem(db, u, SEM_RISCO, HOJE).liberado).toBe(true);
    expect(obterPerfil(db, u).etapaCadastro).toBe("meta");
    guardarRascunhoMeta(db, u, META_VERDE, HOJE);
    expect(obterPerfil(db, u).etapaCadastro).toBe("rotina");
    expect(obterMetaAtiva(db, u)).toBeNull(); // decisão 32: só rascunho até a revisão

    ateRevisao(); // repetir as etapas anteriores não regride o progresso
    expect(obterPerfil(db, u).etapaCadastro).toBe("revisao");

    const r = concluirCadastro(db, u, HOJE);
    expect(r?.previa.cor).toBe("verde");
    expect(obterPerfil(db, u).etapaCadastro).toBe("concluido");
    expect(obterMetaAtiva(db, u)).toMatchObject({ objetivo: "emagrecer" as const, pesoAlvoKg: 80, modo: "data", dataAlvo: "2027-06-01" });
    expect(obterRascunhoMeta(db, u)).toBeNull();
  });

  it("não deixa pular etapas", () => {
    expect(codigo(() => previaMeta(db, u, META_VERDE, HOJE))).toBe("CADASTRO_INCOMPLETO");
    expect(codigo(() => salvarRotinaDoCadastro(db, u, "util", ROTINA_UTIL))).toBe("CADASTRO_INCOMPLETO");
    expect(codigo(() => concluirEtapa(db, u, "alimentacao", HOJE))).toBe("CADASTRO_INCOMPLETO");
    expect(codigo(() => concluirCadastro(db, u, HOJE))).toBe("CADASTRO_INCOMPLETO");
  });

  it("corpo: registra o peso de hoje e recusa dados inválidos", () => {
    expect(codigo(() => salvarCorpo(db, u, { ...CORPO, alturaCm: 0 }, HOJE))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarCorpo(db, u, { ...CORPO, nascimento: "2030-01-01" }, HOJE))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarCorpo(db, u, { ...CORPO, gordura: { percentual: 120, metodo: "dexa" } }, HOJE))).toBe("ENTRADA_INVALIDA");
    salvarCorpo(db, u, CORPO, HOJE);
    expect(estadoDoCadastro(db, u, HOJE).pesoHoje).toBe(90);
  });

  it("triagem: com resposta de risco, o cadastro para e não libera a meta", () => {
    salvarCorpo(db, u, CORPO, HOJE);
    const r = responderTriagem(db, u, { ...SEM_RISCO, historicoTranstornoAlimentar: true }, HOJE);
    expect(r).toEqual({ liberado: false, motivos: ["transtorno_alimentar"] });
    expect(obterPerfil(db, u).etapaCadastro).toBe("triagem");
    expect(codigo(() => previaMeta(db, u, META_VERDE, HOJE))).toBe("CADASTRO_INCOMPLETO");
  });

  it("triagem: menor de 18 anos é bloqueado", () => {
    salvarCorpo(db, u, { ...CORPO, nascimento: "2010-01-01" }, HOJE);
    expect(responderTriagem(db, u, SEM_RISCO, HOJE).motivos).toEqual(["menor_de_idade"]);
  });

  it("meta: prévia antes da rotina avalia só o ritmo (decisão 25)", () => {
    salvarCorpo(db, u, CORPO, HOJE);
    responderTriagem(db, u, SEM_RISCO, HOJE);
    const p = previaMeta(db, u, META_VERDE, HOJE);
    expect(p.semaforoCompleto).toBe(false);
    expect(p.cor).toBe("verde");
  });

  it("meta (decisão 54): sem veredito na etapa; a vermelha vira rascunho, mas a revisão não salva e traz as datas seguras", () => {
    ateRotina();
    guardarRascunhoMeta(db, u, META_VERMELHA, HOJE);
    expect(obterRascunhoMeta(db, u)).toMatchObject({ dataAlvo: META_VERMELHA.dataAlvo });
    concluirEtapa(db, u, "treinos", HOJE);
    salvarPlanoDoDia(db, u, "util", PLANO);
    salvarPlanoDoDia(db, u, "folga", PLANO);
    concluirEtapa(db, u, "alimentacao", HOJE);
    try {
      concluirCadastro(db, u, HOJE);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ErroMotor);
      expect((e as ErroMotor).codigo).toBe("META_INSEGURA");
      expect((e as ErroMotor).detalhes.sugestao).toMatchObject({ primeiraSegura: expect.any(String) });
    }
    expect(obterMetaAtiva(db, u)).toBeNull();
  });

  it("meta: peso-alvo com IMC abaixo de 18,5 é bloqueado", () => {
    salvarCorpo(db, u, CORPO, HOJE);
    responderTriagem(db, u, SEM_RISCO, HOJE);
    expect(codigo(() => previaMeta(db, u, { ...META_VERDE, pesoAlvoKg: 55 }, HOJE))).toBe("META_INSEGURA");
  });

  it("rotina: precisa fechar 24 h e ter os dias da semana definidos", () => {
    salvarCorpo(db, u, CORPO, HOJE);
    responderTriagem(db, u, SEM_RISCO, HOJE);
    guardarRascunhoMeta(db, u, META_VERDE, HOJE);
    expect(codigo(() => salvarRotinaDoCadastro(db, u, "util", ROTINA_UTIL.slice(1)))).toBe("ORCAMENTO_NAO_FECHA");
    salvarRotinaDoCadastro(db, u, "util", ROTINA_UTIL);
    expect(codigo(() => concluirEtapa(db, u, "rotina", HOJE))).toBe("CADASTRO_INCOMPLETO");
    salvarDiasDoCadastro(db, u, SEMANA);
    expect(codigo(() => concluirEtapa(db, u, "rotina", HOJE))).toBe("CADASTRO_INCOMPLETO"); // falta a folga
    salvarRotinaDoCadastro(db, u, "folga", ROTINA_FOLGA);
    expect(concluirEtapa(db, u, "rotina", HOJE)).toBe("treinos");
  });

  it("treinos: aceita treino que cabe e registra atividade aproximada", () => {
    ateRotina();
    const id = adicionarTreinoDoCadastro(db, u, { codigo: "02054", minutos: 60, esforco: 6, diasDaSemana: [0, 2, 4] });
    expect(id).toBeGreaterThan(0);
    adicionarTreinoDoCadastro(db, u, { codigo: "02214", minutos: 30, esforco: 8, diasDaSemana: [1], aproximado: true, atividadeReal: "CrossFit" });
    expect(estadoDoCadastro(db, u, HOJE).treinos).toHaveLength(2);
    expect(codigo(() => adicionarTreinoDoCadastro(db, u, { codigo: "02054", minutos: 400, esforco: 6, diasDaSemana: [0] }))).toBe("TREINO_NAO_CABE");
    expect(codigo(() => adicionarTreinoDoCadastro(db, u, { codigo: "02054", minutos: 30, esforco: 6, diasDaSemana: [0], aproximado: true }))).toBe("ENTRADA_INVALIDA");
  });

  it("alimentação: exige plano para cada tipo de dia usado e valida os itens", () => {
    ateRotina();
    concluirEtapa(db, u, "treinos", HOJE);
    expect(codigo(() => salvarPlanoDoDia(db, u, "util", [{ nome: "Almoço", itens: [] }]))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarPlanoDoDia(db, u, "util", [{ nome: "Almoço", itens: [{ alimento: "Arroz", quantidade: 100, unidade: "g", kcal: -1 }] }]))).toBe("ENTRADA_INVALIDA");
    salvarPlanoDoDia(db, u, "util", PLANO);
    expect(codigo(() => concluirEtapa(db, u, "alimentacao", HOJE))).toBe("CADASTRO_INCOMPLETO");
    salvarPlanoDoDia(db, u, "folga", PLANO);
    expect(concluirEtapa(db, u, "alimentacao", HOJE)).toBe("revisao"); // decisão 52: sem etapa de preferências
  });

  it("preferências: recusa fuso desconhecido", () => {
    ateRotina();
    concluirEtapa(db, u, "treinos", HOJE);
    salvarPlanoDoDia(db, u, "util", PLANO);
    salvarPlanoDoDia(db, u, "folga", PLANO);
    concluirEtapa(db, u, "alimentacao", HOJE);
    expect(codigo(() => salvarPreferenciasDoCadastro(db, u, { fuso: "Lugar/Inexistente" }, HOJE))).toBe("ENTRADA_INVALIDA");
  });

  it("revisão: semáforo completo, meta calórica e conferência do plano alimentar (SPEC 3.5)", () => {
    ateRevisao();
    const r = revisaoDoCadastro(db, u, HOJE);
    expect(r.previa.semaforoCompleto).toBe(true);
    expect(r.previa.metaCalorica).toBeGreaterThan(0);
    expect(r.planos.map((p) => p.tipo).sort()).toEqual(["folga", "util"]);
    for (const p of r.planos) expect(p).toMatchObject({ total: 2000, aviso: expect.any(Boolean) });
  });

  it("revisão: meta que fica vermelha com a rotina não é salva", () => {
    salvarCorpo(db, u, CORPO, HOJE);
    responderTriagem(db, u, SEM_RISCO, HOJE);
    // Verde/amarela só pelo ritmo, mas com uma rotina muito parada o déficit passa do limite.
    guardarRascunhoMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 80, modo: "ritmo", ritmo: { unidade: "percentual", valor: 1 } }, HOJE);
    salvarRotinaDoCadastro(db, u, "util", [{ codigo: "07030", minutos: 720 }, { codigo: "07020", minutos: 720 }]);
    salvarDiasDoCadastro(db, u, Array(7).fill("util"));
    concluirEtapa(db, u, "rotina", HOJE);
    concluirEtapa(db, u, "treinos", HOJE);
    salvarPlanoDoDia(db, u, "util", PLANO);
    concluirEtapa(db, u, "alimentacao", HOJE);
    salvarPreferenciasDoCadastro(db, u, { fuso: "America/Sao_Paulo" }, HOJE);
    expect(revisaoDoCadastro(db, u, HOJE).previa.cor).toBe("vermelho");
    expect(codigo(() => concluirCadastro(db, u, HOJE))).toBe("META_INSEGURA");
    expect(historicoDeMetas(db, u)).toHaveLength(0);
    expect(obterPerfil(db, u).etapaCadastro).toBe("revisao");
  });
});

describe("hojeNoFuso", () => {
  it("usa o fuso do usuário para decidir a data", () => {
    const agora = new Date("2026-11-24T01:30:00Z");
    expect(hojeNoFuso("America/Sao_Paulo", agora)).toBe("2026-11-23");
    expect(hojeNoFuso("UTC", agora)).toBe("2026-11-24");
  });
});

describe("plano alimentar com alimentos da TACO (decisão 28)", () => {
  const TACO = [
    { id: 3, nome: "Arroz, tipo 1, cozido", categoria: "Cereais e derivados", kcal: 128.3, proteinaG: 2.5, lipidiosG: 0.2, carboidratoG: 28.1, fibraG: 1.6 },
  ];

  it("usa nome e calorias da tabela, pela quantidade em gramas (ignora kcal enviada pela tela)", async () => {
    const { obterPlanoAlimentar } = await import("../db/alimentacao");
    ateRotina();
    concluirEtapa(db, u, "treinos", HOJE);
    salvarPlanoDoDia(db, u, "util", [{ nome: "Almoço", itens: [
      { tacoId: 3, alimento: "qualquer", quantidade: 150, unidade: "colher", kcal: 9999 },
      { alimento: "Feijão caseiro", quantidade: 1, unidade: "concha", kcal: 140 },
    ] }], TACO);
    const [almoco] = obterPlanoAlimentar(db, u, "util");
    expect(almoco!.itens).toEqual([
      { alimento: "Arroz, tipo 1, cozido", quantidade: 150, unidade: "g", kcal: 192, tacoId: 3 },
      { alimento: "Feijão caseiro", quantidade: 1, unidade: "concha", kcal: 140, tacoId: null },
    ]);
    expect(almoco!.kcal).toBe(332);
  });

  it("recusa item da TACO quando a tabela não está instalada ou o alimento não existe", () => {
    ateRotina();
    concluirEtapa(db, u, "treinos", HOJE);
    const plano = (tacoId: number) => [{ nome: "Almoço", itens: [{ tacoId, quantidade: 100 }] }];
    expect(codigo(() => salvarPlanoDoDia(db, u, "util", plano(3), null))).toBe("CADASTRO_INCOMPLETO");
    expect(codigo(() => salvarPlanoDoDia(db, u, "util", plano(999), TACO))).toBe("CODIGO_DESCONHECIDO");
  });
});

describe("montador de dieta (SPEC 3.8, decisão 45)", () => {
  // TACO de mentira com todos os alimentos do cardápio base (a tabela real fica fora do git).
  const TACO_FALSA = [...new Set(CARDAPIO.refeicoes.flatMap((r) => r.itens.map((i) => i.tacoId)))].map((id) => ({
    id, nome: `Alimento ${id}`, categoria: "teste", kcal: 60 + (id % 9) * 35, proteinaG: null, lipidiosG: null, carboidratoG: null, fibraG: null,
  }));
  const RESPOSTAS = { refeicoesPorDia: 4, estilo: "tudo", alergias: ["amendoim"], naoCome: ["ovo"] };

  function ateAlimentacao() {
    ateRotina();
    concluirEtapa(db, u, "treinos", HOJE);
  }

  it("propõe opções que somam a meta do motor, sem o que a pessoa não come, e guarda as respostas", () => {
    ateAlimentacao();
    const p = proporDieta(db, u, RESPOSTAS, HOJE, TACO_FALSA);
    const meta = revisaoParcial().metaCalorica!;
    expect(p.metaKcal).toBeCloseTo(meta, 6);
    expect(p.totalKcal).toBeGreaterThanOrEqual(meta);
    expect(p.verificacao.aviso).toBe(false);
    expect(p.refeicoes).toHaveLength(4);
    for (const r of p.refeicoes) for (const o of r.opcoes) {
      const contem = CARDAPIO.refeicoes.find((m) => m.id === o.id)!.contem;
      expect(contem).not.toContain("ovo");
      expect(contem).not.toContain("amendoim");
    }
    expect(estadoDoCadastro(db, u, HOJE).montadorDieta.respostas).toEqual(RESPOSTAS);
  });

  it("sem a TACO instalada ou antes da etapa, não propõe nada", () => {
    expect(codigo(() => proporDieta(db, u, RESPOSTAS, HOJE, TACO_FALSA))).toBe("CADASTRO_INCOMPLETO");
    ateAlimentacao();
    expect(codigo(() => proporDieta(db, u, RESPOSTAS, HOJE, null))).toBe("CADASTRO_INCOMPLETO");
    expect(codigo(() => proporDieta(db, u, { ...RESPOSTAS, refeicoesPorDia: 8 }, HOJE, TACO_FALSA))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => proporDieta(db, u, { ...RESPOSTAS, naoCome: ["chocolate"] }, HOJE, TACO_FALSA))).toBe("ENTRADA_INVALIDA");
  });

  it("o cardápio aceito vira o plano: cada refeição guarda as opções, e o plano conta a maior", () => {
    ateAlimentacao();
    const p = proporDieta(db, u, RESPOSTAS, HOJE, TACO_FALSA);
    const refeicoes = p.refeicoes.map((r) => ({
      nome: r.nome,
      opcoes: r.opcoes.map((o) => ({ nome: o.nome, itens: o.itens.map((i) => ({ tacoId: i.tacoId, quantidade: i.gramas, apelido: i.nome })) })),
    }));
    salvarPlanoDoDia(db, u, "util", refeicoes, TACO_FALSA);
    const plano = estadoDoCadastro(db, u, HOJE).alimentacao.util;
    expect(plano.map((r) => r.opcoes.length)).toEqual(p.refeicoes.map((r) => r.opcoes.length));
    expect(plano[0]!.opcoes[0]!.nome).toBe(p.refeicoes[0]!.opcoes[0]!.nome);
    expect(plano[0]!.opcoes[0]!.itens[0]!.alimento).toBe(p.refeicoes[0]!.opcoes[0]!.itens[0]!.nome);
    expect(plano.reduce((s, r) => s + r.kcal, 0)).toBe(p.totalKcal);
  });

  function revisaoParcial() {
    return previaMeta(db, u, META_VERDE, HOJE);
  }
});

describe("montador de treino (SPEC 3.8, decisão 46)", () => {
  const RESPOSTAS = { diasDisponiveis: [0, 1, 2, 3, 4], diasPorSemana: 3, minutos: 60, local: "academia", nivel: "intermediario", divisao: "ABC" };

  function ateTreinos() {
    ateRotina();
  }

  it("propõe a ficha e guarda as respostas", () => {
    ateTreinos();
    const f = proporTreino(db, u, RESPOSTAS);
    expect(f.treinos.map((t) => t.letra)).toEqual(["A", "B", "C"]);
    expect(estadoDoCadastro(db, u, HOJE).montadorTreino.respostas).toEqual({ ...RESPOSTAS, foco: "equilibrado" });
  });

  it("salvar: cada treino vira um treino planejado com a musculação do catálogo e a ficha de exercícios", () => {
    ateTreinos();
    adicionarTreinoDoCadastro(db, u, { codigo: "12050", esforco: 7, minutos: 30, diasDaSemana: [5] }); // corrida à mão
    salvarTreinoMontado(db, u, RESPOSTAS);
    const e = estadoDoCadastro(db, u, HOJE);
    const montados = e.treinos.filter((t) => e.fichas[t.id]);
    expect(montados.map((t) => [t.codigo, t.minutos, t.diasDaSemana, t.grupoMuscular])).toEqual([
      ["02054", 60, [0], "Treino A: Peito, ombros e tríceps"],
      ["02054", 60, [2], "Treino B: Costas, bíceps e abdômen"],
      ["02054", 60, [4], "Treino C: Pernas e glúteos"],
    ]);
    expect(e.fichas[montados[0]!.id]![0]).toMatchObject({ nome: "Supino reto com barra", series: 3, repeticoes: "8 a 12" });

    // Montar de novo substitui a ficha anterior; o treino informado à mão continua.
    salvarTreinoMontado(db, u, { ...RESPOSTAS, divisao: "auto", nivel: "iniciante" });
    const depois = estadoDoCadastro(db, u, HOJE);
    expect(depois.treinos.filter((t) => depois.fichas[t.id]).map((t) => t.grupoMuscular)).toEqual(["Treino A: Corpo inteiro"]);
    expect(depois.treinos.some((t) => t.codigo === "12050")).toBe(true);
  });

  it("treino que não cabe na rotina não é salvo (nem apaga a ficha anterior)", () => {
    ateTreinos();
    salvarTreinoMontado(db, u, RESPOSTAS);
    expect(codigo(() => salvarTreinoMontado(db, u, { ...RESPOSTAS, minutos: 400 }))).toBe("TREINO_NAO_CABE");
    const e = estadoDoCadastro(db, u, HOJE);
    expect(e.treinos.filter((t) => e.fichas[t.id])).toHaveLength(3);
  });

  it("antes da etapa ou com respostas inválidas, não monta", () => {
    expect(codigo(() => proporTreino(db, u, RESPOSTAS))).toBe("CADASTRO_INCOMPLETO");
    ateTreinos();
    expect(codigo(() => proporTreino(db, u, { ...RESPOSTAS, diasDisponiveis: "seg" }))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => proporTreino(db, u, { ...RESPOSTAS, local: "praia" }))).toBe("ENTRADA_INVALIDA");
  });
});

describe("objetivo (SPEC 3.2, decisão 47)", () => {
  function ateMeta() {
    salvarCorpo(db, u, CORPO, HOJE);
    responderTriagem(db, u, SEM_RISCO, HOJE);
  }

  it("recomposição: sem peso-alvo nem data; o peso de referência é o peso de hoje e o déficit é zero", () => {
    ateMeta();
    const p = guardarRascunhoMeta(db, u, { objetivo: "recomposicao" }, HOJE);
    expect(obterRascunhoMeta(db, u)).toEqual({ objetivo: "recomposicao", pesoAlvoKg: CORPO.pesoKg, modo: "manter" });
    expect(p.deficit.D).toBe(0);
    expect(p.cor).toBe("verde");
    expect(p.destino).toMatchObject({ objetivo: "recomposicao", pesoAlvoKg: CORPO.pesoKg });
    expect(p.destino.proteina.gramas).toBeCloseTo(2.0 * CORPO.pesoKg, 6);
  });

  it("emagrecer mostra o destino: IMC de hoje e do alvo, faixa saudável e proteína pelo peso-alvo", () => {
    ateMeta();
    const p = previaMeta(db, u, META_VERDE, HOJE);
    expect(p.destino.imcAtual).toBeCloseTo(90 / 1.78 ** 2, 6);
    expect(p.destino.imcAlvo).toBeCloseTo(80 / 1.78 ** 2, 6);
    expect(p.destino.faixaSaudavel.maxKg).toBeCloseTo(25 * 1.78 ** 2, 6);
    expect(p.destino.proteina.pesoBaseKg).toBe(80);
  });

  it("metas sem objetivo (de antes) contam como emagrecer", () => {
    ateMeta();
    guardarRascunhoMeta(db, u, { pesoAlvoKg: 80, modo: "data", dataAlvo: "2027-06-01" }, HOJE);
    expect(obterRascunhoMeta(db, u)?.objetivo).toBe("emagrecer");
  });

  it("cadastro completo para definir o corpo: a meta salva guarda o objetivo e o plano tem déficit zero", () => {
    ateMeta();
    guardarRascunhoMeta(db, u, { objetivo: "manter" }, HOJE); // "manter" antigo vira definir o corpo (decisão 49)
    salvarRotinaDoCadastro(db, u, "util", ROTINA_UTIL);
    salvarRotinaDoCadastro(db, u, "folga", ROTINA_FOLGA);
    salvarDiasDoCadastro(db, u, SEMANA);
    concluirEtapa(db, u, "rotina", HOJE);
    concluirEtapa(db, u, "treinos", HOJE);
    salvarPlanoDoDia(db, u, "util", PLANO);
    salvarPlanoDoDia(db, u, "folga", PLANO);
    concluirEtapa(db, u, "alimentacao", HOJE);
    salvarPreferenciasDoCadastro(db, u, { fuso: "America/Sao_Paulo" }, HOJE);
    const r = concluirCadastro(db, u, HOJE);
    expect(r?.previa.deficit.D).toBe(0);
    expect(obterMetaAtiva(db, u)).toMatchObject({ objetivo: "recomposicao", modo: "manter", pesoAlvoKg: CORPO.pesoKg });
  });

  it("'não sei meu objetivo': sugere pelo IMC e pela cintura, e guarda a cintura", () => {
    ateMeta();
    // 90 kg e 1,78 m: IMC 28,4 (sobrepeso, OMS).
    expect(sugerirObjetivoDoCadastro(db, u, { cinturaCm: 98 }, HOJE)).toMatchObject({
      objetivo: "emagrecer", motivos: ["imc_sobrepeso", "cintura_risco"],
    });
    expect(previaMeta(db, u, { objetivo: "recomposicao" }, HOJE).destino.cinturaCm).toBe(98);
    expect(codigo(() => sugerirObjetivoDoCadastro(db, u, { cinturaCm: -1 }, HOJE))).toBe("ENTRADA_INVALIDA");
  });

  it("objetivo desconhecido é recusado", () => {
    ateMeta();
    expect(codigo(() => previaMeta(db, u, { objetivo: "ganhar_massa" }, HOJE))).toBe("ENTRADA_INVALIDA");
  });
});

describe("rotina por perguntas no cadastro (decisão 50)", () => {
  const UTIL = { sonoHoras: 7.5, trabalho: "11582", trabalhoHoras: 9, deslocamento: "16010", deslocamentoMinutos: 40, tarefasMinutos: 30 };
  const FOLGA = { sonoHoras: 9, tarefasMinutos: 90 };

  function ateRotinaEtapa() {
    salvarCorpo(db, u, CORPO, HOJE);
    responderTriagem(db, u, SEM_RISCO, HOJE);
    guardarRascunhoMeta(db, u, META_VERDE, HOJE);
  }

  it("monta os dois tipos de dia, salva os dias da semana, guarda as respostas e conclui a etapa", () => {
    ateRotinaEtapa();
    salvarRotinaPorPerguntas(db, u, { tipos: SEMANA, util: UTIL, folga: FOLGA }, HOJE);
    const e = estadoDoCadastro(db, u, HOJE);
    expect(e.etapa).toBe("treinos");
    expect(e.rotina.util.find((b) => b.codigo === "11582")?.minutos).toBe(540);
    expect(e.rotina.util.find((b) => b.codigo === "07030")?.minutos).toBe(450);
    expect(e.rotina.folga.reduce((s, b) => s + b.minutos, 0)).toBe(1440);
    expect(e.perguntasRotina.respostas?.util?.trabalho).toBe("11582");
  });

  it("erro num tipo de dia diz qual é e não salva nada", () => {
    ateRotinaEtapa();
    expect(codigo(() => salvarRotinaPorPerguntas(db, u, { tipos: SEMANA, util: { ...UTIL, trabalhoHoras: 20 }, folga: FOLGA }, HOJE))).toBe("ENTRADA_INVALIDA");
    const e = estadoDoCadastro(db, u, HOJE);
    expect(e.rotina.util).toEqual([]);
    expect(e.etapa).toBe("rotina");
  });
});
