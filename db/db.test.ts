import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import parametrosJson from "../config/parametros.json";
import { MIGRACOES } from "./migracoes";
import { abrirBanco, versaoDoBanco } from "./conexao";
import { listarRefeicoes, obterPlanoAlimentar, registrarRefeicao, salvarPlanoAlimentar, totalDoPlano } from "./alimentacao";
import { datasDeDeslizes, listarAjustesTreino, obterDia, registrarAjusteTreino, registrarEscolha, salvarStatusDia } from "./dias";
import { historicoDeMetas, obterMetaAtiva, salvarMeta } from "./metas";
import { listarPesos, registrarPeso } from "./pesos";
import { inserirTreinoPlanejado, listarTreinosPlanejados, desativarTreinoPlanejado, salvarDiasDaSemana, tipoDoDia, treinosDoDiaDaSemana } from "./rotina";
import { obterPerfil, salvarDadosCorpo, salvarTriagem, usuarioPrincipal } from "./usuarios";

const pastaTemp = mkdtempSync(join(tmpdir(), "lockin-teste-"));
afterAll(() => rmSync(pastaTemp, { recursive: true, force: true }));

describe("banco: abertura e migrações", () => {
  it("cria o arquivo, aplica as migrações e reabre sem duplicar nada", () => {
    const caminho = join(pastaTemp, "teste.sqlite");
    const db1 = abrirBanco(caminho);
    expect(versaoDoBanco(db1)).toBe(MIGRACOES.length);
    const u = usuarioPrincipal(db1);
    registrarPeso(db1, u, "2026-01-01", 80);
    db1.close();

    const db2 = abrirBanco(caminho);
    expect(versaoDoBanco(db2)).toBe(MIGRACOES.length);
    expect(usuarioPrincipal(db2)).toBe(u);
    expect(listarPesos(db2, u)).toEqual([{ data: "2026-01-01", kg: 80 }]);
    db2.close();
  });

  it("guarda uma cópia da configuração de parâmetros em uso (SPEC 9)", () => {
    const db = abrirBanco(":memory:");
    const r = db.prepare("SELECT versao, conteudo_json FROM configuracao_historico").all() as { versao: string; conteudo_json: string }[];
    expect(r).toHaveLength(1);
    expect(r[0]!.versao).toBe(parametrosJson.versao);
    expect(JSON.parse(r[0]!.conteudo_json).parametros.tef.valor).toBe(0.1);
  });
});

describe("banco: perfil, peso e meta", () => {
  const db = abrirBanco(":memory:");
  const u = usuarioPrincipal(db);

  it("perfil começa vazio e salva corpo e triagem", () => {
    expect(obterPerfil(db, u)).toMatchObject({ sexo: null, unidade: "kg", etapaCadastro: "corpo", triagem: null });
    salvarDadosCorpo(db, u, { sexo: "feminino", nascimento: "1990-05-10", alturaCm: 165, gordura: { percentual: 28, metodo: "dexa" } });
    salvarTriagem(db, u, { gravidezOuAmamentacao: false, historicoTranstornoAlimentar: false, condicaoQueExigeAcompanhamento: false });
    const p = obterPerfil(db, u);
    expect(p).toMatchObject({ sexo: "feminino", nascimento: "1990-05-10", alturaCm: 165, gordura: { percentual: 28, metodo: "dexa" } });
    expect(p.triagem?.gravidezOuAmamentacao).toBe(false);
  });

  it("peso: um registro por dia; registrar de novo substitui", () => {
    registrarPeso(db, u, "2026-01-02", 70);
    registrarPeso(db, u, "2026-01-01", 71);
    registrarPeso(db, u, "2026-01-02", 69.5);
    expect(listarPesos(db, u)).toEqual([{ data: "2026-01-01", kg: 71 }, { data: "2026-01-02", kg: 69.5 }]);
    expect(listarPesos(db, u, "2026-01-01")).toHaveLength(1);
  });

  it("peso inválido é recusado pelo banco", () => {
    expect(() => registrarPeso(db, u, "2026-01-03", 0)).toThrow();
  });

  it("meta: só uma ativa; as anteriores ficam no histórico", () => {
    salvarMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 65, modo: "data", dataAlvo: "2026-06-01" }, "v1");
    salvarMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 64, modo: "ritmo", ritmo: { unidade: "kg", valor: 0.4 } }, "v2");
    expect(obterMetaAtiva(db, u)).toMatchObject({ objetivo: "emagrecer" as const, pesoAlvoKg: 64, modo: "ritmo", ritmo: { unidade: "kg", valor: 0.4 }, versaoParametros: "v2" });
    expect(historicoDeMetas(db, u)).toHaveLength(2);
  });
});

describe("banco: rotina, treinos, alimentação e dias", () => {
  const db = abrirBanco(":memory:");
  const u = usuarioPrincipal(db);

  it("tipo do dia pela semana (segunda = 0)", () => {
    salvarDiasDaSemana(db, u, ["util", "util", "util", "util", "util", "folga", "folga"]);
    expect(tipoDoDia(db, u, "2026-01-05")).toBe("util"); // segunda
    expect(tipoDoDia(db, u, "2026-01-10")).toBe("folga"); // sábado
  });

  it("treinos planejados por dia da semana; desativar remove do plano", () => {
    const id = inserirTreinoPlanejado(db, u, { codigo: "02054", minutos: 60, esforco: 5, diasDaSemana: [0, 2, 4], grupoMuscular: "pernas" });
    inserirTreinoPlanejado(db, u, { codigo: "17190", minutos: 30, esforco: 3, diasDaSemana: [0] });
    expect(treinosDoDiaDaSemana(db, u, 0).map((t) => t.codigo)).toEqual(["02054", "17190"]);
    expect(treinosDoDiaDaSemana(db, u, 1)).toEqual([]);
    expect(listarTreinosPlanejados(db, u)[0]).toMatchObject({ id, diasDaSemana: [0, 2, 4], grupoMuscular: "pernas", aproximado: false });
    desativarTreinoPlanejado(db, u, id);
    expect(treinosDoDiaDaSemana(db, u, 0).map((t) => t.codigo)).toEqual(["17190"]);
  });

  it("plano alimentar por tipo de dia e refeições que substituem o plano", () => {
    const [cafe, almoco] = salvarPlanoAlimentar(db, u, "util", [
      { nome: "Café", itens: [{ alimento: "Pão", quantidade: 50, unidade: "g", kcal: 130 }, { alimento: "Ovo", quantidade: 2, unidade: "un", kcal: 140 }] },
      { nome: "Almoço", itens: [{ alimento: "Arroz", quantidade: 150, unidade: "g", kcal: 190 }] },
    ]);
    expect(totalDoPlano(db, u, "util")).toBe(460);
    expect(obterPlanoAlimentar(db, u, "util").map((r) => r.nome)).toEqual(["Café", "Almoço"]);
    registrarRefeicao(db, u, "2026-01-05", { nome: "Almoço fora", substituiPlanoRefeicaoId: almoco!, itens: [{ alimento: "Prato feito", kcal: 800, origem: "estimativa" }] });
    expect(listarRefeicoes(db, u, "2026-01-05")).toMatchObject([{ nome: "Almoço fora", substituiPlanoRefeicaoId: almoco, kcal: 800 }]);
    expect(cafe).toBeTypeOf("number");
  });

  it("refeição com opções equivalentes (decisão 45): o plano conta a maior delas", () => {
    salvarPlanoAlimentar(db, u, "folga", [
      {
        nome: "Café",
        opcoes: [
          { nome: "Pão com ovo", itens: [{ alimento: "Pão", quantidade: 50, unidade: "g", kcal: 150 }, { alimento: "Ovo", quantidade: 100, unidade: "g", kcal: 146 }] },
          { nome: "Iogurte", itens: [{ alimento: "Iogurte", quantidade: 170, unidade: "g", kcal: 300, tacoId: 448 }] },
        ],
      },
    ]);
    const [cafe] = obterPlanoAlimentar(db, u, "folga");
    expect(cafe!.opcoes.map((o) => [o.numero, o.nome, o.kcal])).toEqual([[1, "Pão com ovo", 296], [2, "Iogurte", 300]]);
    expect(cafe!.kcal).toBe(300);
    expect(cafe!.itens.map((i) => i.alimento)).toEqual(["Pão", "Ovo"]);
    expect(cafe!.opcoes[1]!.itens[0]!.tacoId).toBe(448);
    expect(totalDoPlano(db, u, "folga")).toBe(300);
  });

  it("status do dia, ajustes de treino e escolhas", () => {
    expect(obterDia(db, u, "2026-01-05")).toBeNull();
    salvarStatusDia(db, u, "2026-01-05", { status: "pendente", oQueMudou: "comida" });
    expect(obterDia(db, u, "2026-01-05")).toMatchObject({ status: "pendente", oQueMudou: "comida", saldo: null });
    registrarAjusteTreino(db, u, "2026-01-05", { tipo: "extra", codigo: "15610", minutos: 60, esforco: 6 });
    expect(listarAjustesTreino(db, u, "2026-01-05")).toMatchObject([{ tipo: "extra", codigo: "15610", minutos: 60 }]);
    registrarEscolha(db, u, { data: "2026-01-06", tipo: "deslize", opcoes: { a: 1 }, recomendada: "estender", escolhida: "estender" });
    expect(datasDeDeslizes(db, u)).toEqual(["2026-01-06"]);
  });

  it("ajuste de troca sem atividade nova é recusado pelo banco", () => {
    expect(() =>
      db.prepare("INSERT INTO treino_ajuste (usuario_id, data, tipo, treino_planejado_id, criado_em) VALUES (?, ?, 'trocado', 1, 'x')").run(u, "2026-01-05"),
    ).toThrow();
  });
});

describe("transacao aninhada", () => {
  it("uma falha na transação de fora desfaz também o que a de dentro gravou", async () => {
    const { abrirBanco, transacao } = await import("./conexao");
    const { criarUsuario } = await import("./usuarios");
    const db = abrirBanco(":memory:");
    expect(() =>
      transacao(db, () => {
        transacao(db, () => criarUsuario(db));
        throw new Error("falha");
      }),
    ).toThrow("falha");
    expect((db.prepare("SELECT count(*) AS n FROM usuario").get() as { n: number }).n).toBe(0);
    expect(db.isTransaction).toBe(false);
  });
});

describe("plano alimentar editado depois (decisão 59)", () => {
  it("mantém os ids das refeições por posição; registros que substituem uma refeição continuam ligados a ela", () => {
    const db = abrirBanco(":memory:");
    const u = usuarioPrincipal(db);
    const item = (kcal: number) => [{ alimento: "x", quantidade: 1, unidade: "porção", kcal }];
    const [cafe, almoco, jantar] = salvarPlanoAlimentar(db, u, "util", [
      { nome: "Café", itens: item(300) }, { nome: "Almoço", itens: item(700) }, { nome: "Jantar", itens: item(600) },
    ]);
    registrarRefeicao(db, u, "2026-11-24", { nome: "Almoço fora", substituiPlanoRefeicaoId: almoco!, itens: [{ alimento: "PF", kcal: 900, origem: "estimativa" }] });

    const novos = salvarPlanoAlimentar(db, u, "util", [{ nome: "Café da manhã", itens: item(350) }, { nome: "Almoço", itens: item(750) }]);
    expect(novos).toEqual([cafe, almoco]);
    expect(obterPlanoAlimentar(db, u, "util").map((r) => [r.nome, r.kcal])).toEqual([["Café da manhã", 350], ["Almoço", 750]]);
    expect(listarRefeicoes(db, u, "2026-11-24")[0]!.substituiPlanoRefeicaoId).toBe(almoco);
    expect(obterPlanoAlimentar(db, u, "util").some((r) => r.id === jantar)).toBe(false);

    const tres = salvarPlanoAlimentar(db, u, "util", [{ nome: "A", itens: item(1) }, { nome: "B", itens: item(1) }, { nome: "C", itens: item(1) }]);
    expect(tres.slice(0, 2)).toEqual([cafe, almoco]);
    db.close();
  });
});
