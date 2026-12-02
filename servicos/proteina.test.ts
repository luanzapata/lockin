import { beforeEach, describe, expect, it } from "vitest";
import { compararComAsOpcoes, macrosDaPorcao, refeicaoBoaParaOCardapio, somarMacros } from "../engine/alimentos";
import { obterPlanoAlimentar } from "../db/alimentacao";
import { ErroMotor } from "../engine/erros";
import { abrirBanco, type Banco } from "../db/conexao";
import { usuarioPrincipal } from "../db/usuarios";
import { cadastroCompleto } from "./apoioTestes";
import { adicionarTreinoDoCadastro, ajudaParaOpcao, ajustarCardapioAMeta, balancoDoPlano, concluirEtapa, estadoDoCadastro, guardarRascunhoMeta, mudarMeta, perfilDoUsuario, responderTriagem, salvarCorpo, salvarDiasDoCadastro, salvarPlanoDoDia, salvarRotinaDoCadastro } from "./fluxoCadastro";
import { adicionarRefeicaoAoCardapio, ajustarRefeicaoDoDia, detalhesDoDia, marcarTreinoDoDia, marcarTreinoNaoFeito, previaRefeicaoDoDia, marcarComida, painel, proteinaDoDia, registrarCardio, registrarPesoDoDia, registrarSeguiOPlano, removerCardio, salvarDetalhesDoDia } from "./registroDia";
import { definirMeta } from "./cadastro";
import { resumoDiario, resumoSemanal } from "./resumos";
import type { AlimentoTaco } from "./taco";

const INICIO = "2026-11-23"; // segunda-feira
const TACO: AlimentoTaco[] = [
  { id: 488, nome: "Ovo cozido", categoria: "t", kcal: 145.7, proteinaG: 13.3, lipidiosG: 9.5, carboidratoG: 0.6, fibraG: 0 },
  { id: 448, nome: "Iogurte natural", categoria: "t", kcal: 51.5, proteinaG: 4.1, lipidiosG: 3.0, carboidratoG: 1.9, fibraG: 0 },
  { id: 410, nome: "Frango grelhado", categoria: "t", kcal: 159.2, proteinaG: 32.0, lipidiosG: 2.5, carboidratoG: 0, fibraG: 0 },
];

const codigo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : "outro";
  }
  return undefined;
};

describe("macros da porção (decisão 56)", () => {
  it("proporção dos valores por 100 g; valor que a TACO não informa continua desconhecido", () => {
    expect(macrosDaPorcao({ proteinaG: 13.3, carboidratoG: 0.6, lipidiosG: 9.5 }, 90)).toEqual({ proteinaG: 13.3 * 0.9, carboidratoG: 0.6 * 0.9, lipidiosG: 9.5 * 0.9 });
    expect(macrosDaPorcao({ proteinaG: null, carboidratoG: 10, lipidiosG: 1 }, 50).proteinaG).toBeNull();
    expect(somarMacros([{ proteinaG: 10, carboidratoG: 5, lipidiosG: 1 }, { proteinaG: null, carboidratoG: 1, lipidiosG: 1 }])).toEqual({ proteinaG: 10, carboidratoG: 6, lipidiosG: 2, completo: false });
  });
});

describe("balanço do plano na alimentação (decisões 54 e 55)", () => {
  let db: Banco;
  let u: number;
  beforeEach(() => {
    db = abrirBanco(":memory:");
    u = usuarioPrincipal(db);
    salvarCorpo(db, u, { sexo: "masculino", nascimento: "1995-05-10", alturaCm: 178, pesoKg: 90 }, INICIO);
    responderTriagem(db, u, { gravidezOuAmamentacao: false, historicoTranstornoAlimentar: false, condicaoQueExigeAcompanhamento: false }, INICIO);
    guardarRascunhoMeta(db, u, { objetivo: "emagrecer", pesoAlvoKg: 80, modo: "data", dataAlvo: "2027-06-01" }, INICIO);
    salvarRotinaDoCadastro(db, u, "util", [{ codigo: "07030", minutos: 480 }, { codigo: "11582", minutos: 480 }, { codigo: "07020", minutos: 480 }]);
    salvarDiasDoCadastro(db, u, Array(7).fill("util"));
    concluirEtapa(db, u, "rotina", INICIO);
  });

  it("basal + dia a dia + treinos = gasto médio; treino mais calórico sobe a meta de calorias", () => {
    concluirEtapa(db, u, "treinos", INICIO);
    const sem = balancoDoPlano(db, u, INICIO);
    const c = sem.composicao;
    expect(c.basal + c.rotina + c.treinos).toBeCloseTo(sem.gastoMedio, 6);
    expect(c.treinos).toBe(0);
    expect(sem.previa.semaforoCompleto).toBe(true);

    adicionarTreinoDoCadastro(db, u, { codigo: "15430", minutos: 90, esforco: 7, diasDaSemana: [1, 3], aproximado: true, atividadeReal: "jiu-jitsu" });
    const com = balancoDoPlano(db, u, INICIO);
    expect(com.composicao.treinos).toBeGreaterThan(0);
    expect(com.previa.metaCalorica!).toBeGreaterThan(sem.previa.metaCalorica!);
    expect(com.previa.deficit.D).toBeCloseTo(sem.previa.deficit.D, 6); // a data manda no déficit; o treino, no quanto comer
  });

  it("a mesma data pode ser vermelha sem treino e não ser com treino (o veredito depende do gasto)", () => {
    // 85 kg até 25/01/2027: só com trabalho sentado, o déficit passa de 25% do gasto (vermelho);
    // com jiu-jitsu 6 vezes por semana, o gasto sobe e a mesma meta fica verde.
    guardarRascunhoMeta(db, u, { objetivo: "emagrecer", pesoAlvoKg: 85, modo: "data", dataAlvo: "2027-01-25" }, INICIO);
    concluirEtapa(db, u, "treinos", INICIO);
    const sem = balancoDoPlano(db, u, INICIO);
    adicionarTreinoDoCadastro(db, u, { codigo: "15430", minutos: 120, esforco: 7, diasDaSemana: [0, 1, 2, 3, 4, 5], aproximado: true, atividadeReal: "jiu-jitsu" });
    const com = balancoDoPlano(db, u, INICIO);
    expect(sem.previa.cor).toBe("vermelho");
    expect(sem.previa.motivos).toContain("deficit_acima_do_limite");
    expect(com.previa.cor).toBe("verde");
    expect(com.previa.metaCalorica!).toBeGreaterThan(sem.previa.metaCalorica!);
  });
});

describe("proteína do dia (decisão 57)", () => {
  let db: Banco;
  let u: number;
  beforeEach(() => {
    db = abrirBanco(":memory:");
    ({ u } = cadastroCompleto(db, INICIO));
    // Plano com opções da TACO no café (ovo ou iogurte) e frango no almoço.
    salvarPlanoDoDia(db, u, "util", [
      { nome: "Café da manhã", opcoes: [
        { nome: "Ovos", itens: [{ tacoId: 488, quantidade: 90 }] },
        { nome: "Iogurte", itens: [{ tacoId: 448, quantidade: 400 }] },
      ] },
      { nome: "Almoço", itens: [{ tacoId: 410, quantidade: 150 }] },
    ], TACO);
  });

  it("meta pelo objetivo (2,2 g/kg do peso-alvo para emagrecer com musculação, decisão 112) e nada comido ainda", () => {
    const p = proteinaDoDia(db, u, INICIO, INICIO, TACO);
    expect(p.metaG).toBeCloseTo(2.2 * 80, 6);
    expect(p.consumidaG).toBe(0);
    expect(p.refeicoes[0]!.opcoes.map((o) => o.proteinaG)).toEqual([13.3 * 0.9, 4.1 * 4]);
  });

  it("marcar a opção comida soma a proteína dela; trocar de opção troca a soma; desmarcar tira", () => {
    const [cafe, almoco] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    expect(marcarComida(db, u, INICIO, cafe!.id, 2, INICIO, TACO).consumidaG).toBeCloseTo(16.4, 6);
    expect(marcarComida(db, u, INICIO, cafe!.id, 1, INICIO, TACO).consumidaG).toBeCloseTo(11.97, 6);
    const r = marcarComida(db, u, INICIO, almoco!.id, 1, INICIO, TACO);
    expect(r.consumidaG).toBeCloseTo(11.97 + 48, 6);
    expect(r.faltaG).toBeCloseTo(176 - 59.97, 6);
    expect(marcarComida(db, u, INICIO, cafe!.id, null, INICIO, TACO).consumidaG).toBeCloseTo(48, 6);
  });

  it("refeição registrada fora do plano entra com a proteína da TACO; a refeição substituída deixa de contar a opção", () => {
    const [cafe] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    marcarComida(db, u, INICIO, cafe!.id, 1, INICIO, TACO);
    salvarDetalhesDoDia(db, u, INICIO, {
      refeicoes: [{ nome: "Café na padaria", substituiPlanoRefeicaoId: cafe!.id, itens: [{ tacoId: 410, quantidade: 100 }] }],
      ajustes: [],
    }, INICIO, TACO);
    const p = proteinaDoDia(db, u, INICIO, INICIO, TACO);
    expect(p.refeicoes[0]!.substituida).toBe(true);
    expect(p.consumidaG).toBeCloseTo(32, 6);
    expect(p.fora).toMatchObject([{ nome: "Café na padaria", proteinaG: 32, semInformacao: 0 }]);
  });

  it("decisão 95: gordura e carboidrato do que foi comido, com as metas do dia", () => {
    const [cafe, almoco] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    marcarComida(db, u, INICIO, cafe!.id, 1, INICIO, TACO);
    const p = marcarComida(db, u, INICIO, almoco!.id, 1, INICIO, TACO);
    expect(p.macros.gordura.consumidaG).toBeCloseTo(9.5 * 0.9 + 2.5 * 1.5, 6);
    expect(p.macros.carboidrato.consumidaG).toBeCloseTo(0.6 * 0.9, 6);
    expect(p.macros.gordura.metaG).toBeCloseTo((p.metaKcal * 0.3) / 9, 6);
    expect(p.metaG * 4 + p.macros.gordura.metaG * 9 + p.macros.carboidrato.metaG * 4).toBeCloseTo(p.metaKcal, 6);
  });

  it("o painel traz a proteína de hoje; opção ou refeição inválida e dia futuro são recusados", () => {
    expect(painel(db, u, INICIO, undefined, undefined, TACO).proteina.metaG).toBeCloseTo(176, 6);
    const [cafe] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    expect(codigo(() => marcarComida(db, u, INICIO, cafe!.id, 9, INICIO, TACO))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => marcarComida(db, u, INICIO, 9999, 1, INICIO, TACO))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => marcarComida(db, u, "2026-11-30", cafe!.id, 1, INICIO, TACO))).toBe("ENTRADA_INVALIDA");
  });

  it("decisão 118: marcar todas as refeições confirma o dia; desmarcar uma volta a presumido", () => {
    const [cafe, almoco] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    const status = () => painel(db, u, INICIO, undefined, undefined, TACO).hojeDia.status;
    marcarComida(db, u, INICIO, cafe!.id, 1, INICIO, TACO);
    expect(status()).toBe("presumido");
    marcarComida(db, u, INICIO, almoco!.id, 1, INICIO, TACO);
    expect(status()).toBe("confirmado");
    marcarComida(db, u, INICIO, cafe!.id, null, INICIO, TACO);
    expect(status()).toBe("presumido");
  });

  it("decisão 118: dia com alteração registrada não muda de status ao marcar", () => {
    const [cafe, almoco] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    ajustarRefeicaoDoDia(db, u, INICIO, cafe!.id, [{ tacoId: 410, quantidade: 100 }], INICIO, TACO);
    marcarComida(db, u, INICIO, almoco!.id, 1, INICIO, TACO);
    expect(painel(db, u, INICIO, undefined, undefined, TACO).hojeDia.status).toBe("alterado");
  });
});

describe("proteína no dia e nos resumos (decisão 98)", () => {
  let db: Banco;
  let u: number;
  beforeEach(() => {
    db = abrirBanco(":memory:");
    ({ u } = cadastroCompleto(db, INICIO));
    salvarPlanoDoDia(db, u, "util", [
      { nome: "Café da manhã", opcoes: [
        { nome: "Ovos", itens: [{ tacoId: 488, quantidade: 45 }] },
        { nome: "Iogurte", itens: [{ tacoId: 448, quantidade: 400 }] },
      ] },
      { nome: "Almoço", itens: [{ tacoId: 410, quantidade: 150 }] },
    ], TACO);
  });

  it("o dia traz a meta de proteína e o que foi marcado como comido", () => {
    expect(detalhesDoDia(db, u, INICIO, INICIO, undefined, undefined, TACO).proteina).toMatchObject({ metaG: 176, consumidaG: 0 });
    const [cafe] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    marcarComida(db, u, INICIO, cafe!.id, 2, INICIO, TACO);
    expect(detalhesDoDia(db, u, INICIO, INICIO, undefined, undefined, TACO).proteina.consumidaG).toBeCloseTo(16.4, 6);
  });

  it("resumo diário traz meta e comido; sem nada marcado, 'registrado' é falso", () => {
    expect(resumoDiario(db, u, INICIO, INICIO, undefined, undefined, TACO).proteina).toEqual({ metaG: 176, consumidaG: 0, registrado: false });
    const [cafe] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    marcarComida(db, u, INICIO, cafe!.id, 2, INICIO, TACO);
    expect(resumoDiario(db, u, INICIO, INICIO, undefined, undefined, TACO).proteina).toMatchObject({ metaG: 176, registrado: true });
  });

  it("resumo semanal soma só os dias já chegados com refeição marcada", () => {
    const TER = "2026-11-24";
    const QUA = "2026-11-25";
    const [cafe] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    marcarComida(db, u, INICIO, cafe!.id, 2, INICIO, TACO);
    // Terça sem nada marcado fica de fora; quarta ainda não chegou (hoje é terça).
    let s = resumoSemanal(db, u, INICIO, TER, undefined, undefined, TACO);
    expect(s.proteina.dias.map((d) => d.data)).toEqual([INICIO]);
    expect(s.proteina.consumidaG).toBeCloseTo(16.4, 6);
    expect(s.proteina.metaG).toBeCloseTo(176, 6);
    // Terça com o almoço marcado entra na conta; a meta da semana soma os dois dias.
    const [, almoco] = proteinaDoDia(db, u, TER, TER, TACO).refeicoes;
    marcarComida(db, u, TER, almoco!.id, 1, TER, TACO);
    s = resumoSemanal(db, u, INICIO, QUA, undefined, undefined, TACO);
    expect(s.proteina.dias.map((d) => d.data)).toEqual([INICIO, TER]);
    expect(s.proteina.consumidaG).toBeCloseTo(16.4 + 48, 6);
    expect(s.proteina.metaG).toBeCloseTo(352, 6);
  });
});

describe("ajustar a refeição comida e calorias marcadas (decisões 63 e 64)", () => {
  let db: Banco;
  let u: number;
  beforeEach(() => {
    db = abrirBanco(":memory:");
    ({ u } = cadastroCompleto(db, INICIO));
    salvarPlanoDoDia(db, u, "util", [
      { nome: "Café da manhã", opcoes: [
        { nome: "Ovos", itens: [{ tacoId: 488, quantidade: 45 }] },
        { nome: "Iogurte", itens: [{ tacoId: 448, quantidade: 400 }] },
      ] },
      { nome: "Almoço", itens: [{ tacoId: 410, quantidade: 150 }] },
    ], TACO);
  });

  it("calorias marcadas somam as opções comidas", () => {
    const [cafe, almoco] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    marcarComida(db, u, INICIO, cafe!.id, 1, INICIO, TACO);
    const p = marcarComida(db, u, INICIO, almoco!.id, 1, INICIO, TACO);
    expect(p.kcalMarcada).toBe(cafe!.opcoes[0]!.kcal + almoco!.opcoes[0]!.kcal);
  });

  it("comi 3 ovos em vez de 1: a refeição vira registro, o dia é alterado e conta o real; o almoço continua do plano", () => {
    const [cafe] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    const r = ajustarRefeicaoDoDia(db, u, INICIO, cafe!.id, [{ tacoId: 488, quantidade: 135, apelido: "Ovo cozido" }], INICIO, TACO);
    expect(r.proteina.refeicoes[0]!.substituida).toBe(true);
    expect(r.proteina.fora[0]).toMatchObject({ nome: "Café da manhã", proteinaG: expect.closeTo(13.3 * 1.35, 6) });
    expect(r.proteina.fora[0]!.itens[0]!.alimento).toBe("Ovo cozido");
    const d = detalhesDoDia(db, u, INICIO, INICIO);
    expect(d.status).toBe("alterado");
    // Ingestão = plano − café do plano (a maior opção) + o que foi comido.
    const cafePlano = Math.max(...cafe!.opcoes.map((o) => o.kcal));
    // (plano de teste pequeno: abaixo da metade do basal, o app pede confirmação, decisão 39)
    expect(r.fechamento).toMatchObject({ ingestao: d.plano.reduce((s, x) => s + x.kcal, 0) - cafePlano + Math.round(145.7 * 1.35) });
  });

  it("decisão 77: trocar o alimento e avisar quando a refeição fica longe das opções da dieta", () => {
    const [cafe] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    // Opções do café: ovos (≈66 kcal, 6 g) e iogurte (≈206 kcal, 16 g). Três ovos ficam dentro da faixa.
    expect(previaRefeicaoDoDia(db, u, INICIO, cafe!.id, [{ tacoId: 488, quantidade: 135 }], INICIO, TACO).comparacao.avisos).toEqual([]);
    // Trocar os ovos por 300 g de frango: bem acima da maior opção.
    const frango = previaRefeicaoDoDia(db, u, INICIO, cafe!.id, [{ tacoId: 410, quantidade: 300 }], INICIO, TACO);
    expect(frango.kcal).toBe(Math.round(159.2 * 3));
    expect(frango.comparacao.avisos).toEqual(["muito_acima"]);
    // Só um pouco de iogurte: abaixo da menor opção e com pouca proteína.
    expect(previaRefeicaoDoDia(db, u, INICIO, cafe!.id, [{ tacoId: 448, quantidade: 50 }], INICIO, TACO).comparacao.avisos).toEqual(["muito_abaixo", "pouca_proteina"]);
    // Depois de salvar, o painel mostra o mesmo aviso na refeição registrada.
    const r = ajustarRefeicaoDoDia(db, u, INICIO, cafe!.id, [{ tacoId: 410, quantidade: 300 }], INICIO, TACO);
    expect(r.proteina.fora[0]!.comparacao!.avisos).toEqual(["muito_acima"]);
    expect(codigo(() => previaRefeicaoDoDia(db, u, INICIO, 9999, [], INICIO, TACO))).toBe("ENTRADA_INVALIDA");
  });

  it("as outras exceções do dia (refeição extra, treino extra) continuam; itens null volta ao plano", () => {
    const [cafe] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    salvarDetalhesDoDia(db, u, INICIO, {
      refeicoes: [{ nome: "Lanche", itens: [{ tacoId: 448, quantidade: 200 }] }],
      ajustes: [{ tipo: "extra", codigo: "15610", minutos: 60 }],
    }, INICIO, TACO);
    ajustarRefeicaoDoDia(db, u, INICIO, cafe!.id, [{ tacoId: 488, quantidade: 135 }], INICIO, TACO);
    let d = detalhesDoDia(db, u, INICIO, INICIO);
    expect(d.refeicoes.map((x) => x.nome).sort()).toEqual(["Café da manhã", "Lanche"]);
    expect(d.ajustes).toHaveLength(1);
    ajustarRefeicaoDoDia(db, u, INICIO, cafe!.id, null, INICIO, TACO);
    d = detalhesDoDia(db, u, INICIO, INICIO);
    expect(d.refeicoes.map((x) => x.nome)).toEqual(["Lanche"]);
    expect(d.ajustes).toHaveLength(1);
  });

  it("recusa refeição fora do plano e lista vazia", () => {
    expect(codigo(() => ajustarRefeicaoDoDia(db, u, INICIO, 9999, [{ tacoId: 488, quantidade: 45 }], INICIO, TACO))).toBe("ENTRADA_INVALIDA");
    const [cafe] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    expect(codigo(() => ajustarRefeicaoDoDia(db, u, INICIO, cafe!.id, [], INICIO, TACO))).toBe("ENTRADA_INVALIDA");
  });
});

describe("ajustar o cardápio à meta (decisão 66)", () => {
  it("cardápio acima da meta volta para perto dela; ids, opções e itens à mão ficam", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    // Plano com 3 opções da TACO bem acima da meta e um item digitado à mão.
    salvarPlanoDoDia(db, u, "util", [
      { nome: "Café", opcoes: [
        { nome: "Ovos", itens: [{ tacoId: 488, quantidade: 450 }] },
        { nome: "Iogurte", itens: [{ tacoId: 448, quantidade: 1200 }] },
      ] },
      { nome: "Almoço", itens: [{ tacoId: 410, quantidade: 900 }, { alimento: "Suco caseiro", quantidade: 1, unidade: "copo", kcal: 120 }] },
    ], TACO);
    const antes = estadoDoCadastro(db, u, INICIO).alimentacao.util;
    const r = ajustarCardapioAMeta(db, u, INICIO, TACO);
    const depois = estadoDoCadastro(db, u, INICIO).alimentacao.util;
    expect(r.planos[0]!.antes).toBeGreaterThan(r.metaKcal * 1.05);
    expect(Math.abs(r.planos[0]!.depois - r.metaKcal) / r.metaKcal).toBeLessThan(0.1);
    expect(depois.map((x) => x.id)).toEqual(antes.map((x) => x.id));
    expect(depois[0]!.opcoes.map((o) => o.nome)).toEqual(["Ovos", "Iogurte"]);
    expect(depois[1]!.itens.find((i) => i.alimento === "Suco caseiro")).toMatchObject({ kcal: 120, quantidade: 1 });
    // Ovos em unidades inteiras de 45 g (medida caseira do IBGE).
    expect(depois[0]!.opcoes[0]!.itens[0]!.quantidade % 45).toBe(0);
    db.close();
  });
});

describe("montar minha opção (decisão 119)", () => {
  it("mostra o alvo da refeição, soma o que foi montado e ajusta as quantidades ao alvo; refeição desconhecida é recusada", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    salvarPlanoDoDia(db, u, "util", [
      { nome: "Café", opcoes: [{ nome: "Ovos", itens: [{ tacoId: 488, quantidade: 180 }] }] },
      { nome: "Almoço", itens: [{ tacoId: 410, quantidade: 600 }] },
    ], TACO);
    const r = ajudaParaOpcao(db, u, { refeicao: "Café", itens: [{ tacoId: 410, quantidade: 100 }] }, INICIO, TACO);
    const meta = ajustarCardapioAMeta(db, u, INICIO, TACO).metaKcal;
    // O café tem 262 kcal de 1.217 no plano: o alvo é essa parte da meta do dia.
    expect(r.alvoKcal).toBeCloseTo((meta * Math.round(1.457 * 180)) / (Math.round(1.457 * 180) + Math.round(1.592 * 600)), 0);
    expect(r.kcal).toBe(159);
    expect(r.proteinaG).toBeCloseTo(32, 6);
    expect(r.ajustada).not.toBeNull();
    // Em medidas caseiras inteiras (filé), chega bem mais perto do alvo do que o que foi montado.
    expect(Math.abs(r.ajustada!.reduce((s, i) => s + i.kcal, 0) - r.alvoKcal)).toBeLessThan(Math.abs(r.kcal - r.alvoKcal) / 3);
    expect(codigo(() => ajudaParaOpcao(db, u, { refeicao: "Ceia", itens: [] }, INICIO, TACO))).toBe("ENTRADA_INVALIDA");
    db.close();
  });
});

describe("perfil e mudar a meta (decisões 68 e 69)", () => {
  it("mostra os dados; mudar a meta salva a nova, guarda a antiga no histórico e não zera o acompanhamento", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    const amanha = "2026-11-24";
    registrarSeguiOPlano(db, u, INICIO, amanha);
    const antes = perfilDoUsuario(db, u, amanha);
    expect(antes.corpo).toMatchObject({ sexo: "masculino", alturaCm: 178 });
    expect(antes.meta).toMatchObject({ objetivo: "emagrecer", pesoAlvoKg: 80 });

    mudarMeta(db, u, { objetivo: "emagrecer", pesoAlvoKg: 78, modo: "data", dataAlvo: "2027-09-01" }, amanha);
    const depois = perfilDoUsuario(db, u, amanha);
    expect(depois.meta).toMatchObject({ pesoAlvoKg: 78, dataAlvo: "2027-09-01" });
    expect(depois.historicoDeMetas.map((m) => m.pesoAlvoKg)).toEqual([80, 78]);
    // O dia de ontem continua no acompanhamento (o painel ainda o mostra).
    expect(painel(db, u, amanha).dias.map((d) => d.data)).toContain(INICIO);

    mudarMeta(db, u, { objetivo: "recomposicao" }, amanha);
    expect(perfilDoUsuario(db, u, amanha).meta).toMatchObject({ objetivo: "recomposicao", modo: "manter" });
    db.close();
  });

  it("meta vermelha não é salva e volta com as datas seguras", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    expect(codigo(() => mudarMeta(db, u, { objetivo: "emagrecer", pesoAlvoKg: 75, modo: "data", dataAlvo: "2027-01-01" }, INICIO))).toBe("META_INSEGURA");
    expect(perfilDoUsuario(db, u, INICIO).meta.pesoAlvoKg).toBe(80);
    db.close();
  });
});

describe("o aviso some depois de ajustar o cardápio (decisão 70)", () => {
  it("mesmo com o peso mudando no meio da semana, o ajuste usa a meta do painel", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    salvarPlanoDoDia(db, u, "util", [
      { nome: "Café", itens: [{ tacoId: 488, quantidade: 450 }] },
      { nome: "Almoço", itens: [{ tacoId: 410, quantidade: 900 }] },
    ], TACO);
    const quarta = "2026-11-25";
    registrarPesoDoDia(db, u, 86, quarta, quarta); // peso cai: a meta "de hoje" difere da meta da semana
    expect(painel(db, u, quarta, undefined, undefined, TACO).hojeDia.cardapioForaDaMeta).toBe(true);
    ajustarCardapioAMeta(db, u, quarta, TACO);
    expect(painel(db, u, quarta, undefined, undefined, TACO).hojeDia.cardapioForaDaMeta).toBe(false);
    db.close();
  });
});

describe("resto do dia se ajusta ao que foi comido (decisão 74)", () => {
  function preparar() {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    const meta = painel(db, u, INICIO).metaCalorica;
    // Cardápio do tamanho da meta: café 30% (ovos), almoço 70% (frango), em medidas de 45 g e 100 g... em gramas.
    const ovos = Math.round(((meta * 0.3) / 1.457) / 45) * 45;
    const frango = Math.round((meta - (ovos * 1.457)) / 1.592 / 5) * 5;
    salvarPlanoDoDia(db, u, "util", [
      { nome: "Café", itens: [{ tacoId: 488, quantidade: ovos }] },
      { nome: "Almoço", itens: [{ tacoId: 410, quantidade: frango }] },
    ], TACO);
    const [cafe, almoco] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    return { db, u, cafe: cafe!, almoco: almoco!, ovos };
  }

  it("comendo como no plano, nada muda", () => {
    const { db, u, cafe } = preparar();
    const p = marcarComida(db, u, INICIO, cafe.id, 1, INICIO, TACO);
    expect(p.restoDoDia.ajustado).toBe(false);
    expect(p.refeicoes[1]!.ajuste).toBeNull();
  });

  it("comeu menos no café: o almoço sobe para fechar a meta; comeu mais: o almoço desce", () => {
    const { db, u, cafe, almoco, ovos } = preparar();
    const menos = ajustarRefeicaoDoDia(db, u, INICIO, cafe.id, [{ tacoId: 488, quantidade: ovos / 3 }], INICIO, TACO).proteina;
    expect(menos.restoDoDia.ajustado).toBe(true);
    expect(menos.refeicoes[1]!.ajuste!.opcoes[0]!.kcal).toBeGreaterThan(almoco.opcoes[0]!.kcal);
    // O que foi comido + o almoço ajustado fica perto da meta.
    expect(Math.abs(menos.kcalMarcada + menos.refeicoes[1]!.ajuste!.opcoes[0]!.kcal - menos.restoDoDia.metaKcal) / menos.restoDoDia.metaKcal).toBeLessThan(0.05);

    const mais = ajustarRefeicaoDoDia(db, u, INICIO, cafe.id, [{ tacoId: 488, quantidade: ovos * 2 }], INICIO, TACO).proteina;
    expect(mais.refeicoes[1]!.ajuste!.opcoes[0]!.kcal).toBeLessThan(almoco.opcoes[0]!.kcal);
    // O cardápio salvo não muda.
    expect(estadoDoCadastro(db, u, INICIO).alimentacao.util[1]!.kcal).toBe(almoco.opcoes[0]!.kcal);
  });

  it("decisão 120: descanso desce a meta do dia, treino sobe, sem resposta fica na meta da semana; na semana se anulam", () => {
    const { db, u, almoco } = preparar();
    const treinoId = painel(db, u, INICIO).hojeDia.treinos[0]!.id;
    const semResposta = proteinaDoDia(db, u, INICIO, INICIO, TACO);
    expect(semResposta.metaDoDia).toBeCloseTo(semResposta.metaKcal, 6);
    expect(semResposta.restoDoDia.respostaTreino).toBeNull();

    const desc = marcarTreinoDoDia(db, u, INICIO, null, "descanso", INICIO, TACO).proteina;
    expect(desc.restoDoDia.respostaTreino).toBe("descanso");
    expect(desc.metaDoDia).toBeLessThan(desc.metaKcal);
    expect(desc.restoDoDia.treinoKcal).toBeCloseTo(desc.metaDoDia - desc.metaKcal, 6);
    // As refeições que faltam já vêm ajustadas para a meta do dia.
    expect(desc.restoDoDia.ajustado).toBe(true);
    expect(desc.refeicoes[1]!.ajuste!.alvoKcal).toBeLessThan(Math.max(...almoco.opcoes.map((o) => o.kcal)));

    const trein = marcarTreinoDoDia(db, u, INICIO, treinoId, "feito", INICIO, TACO).proteina;
    expect(trein.restoDoDia.respostaTreino).toBe("treinei");
    expect(trein.metaDoDia).toBeGreaterThan(trein.metaKcal);
    expect(painel(db, u, INICIO).hojeDia.treinos[0]!.feito).toBe(true);
    // Cadastro de teste: 3 treinos por semana. 3 dias de treino e 4 de descanso deixam a semana na meta.
    expect(3 * (trein.metaDoDia - trein.metaKcal) + 4 * (desc.metaDoDia - desc.metaKcal)).toBeCloseTo(0, 6);
    // Treinar ou descansar não é desvio do plano: o status do dia não muda.
    expect(detalhesDoDia(db, u, INICIO, INICIO).status).toBe("presumido");

    marcarTreinoDoDia(db, u, INICIO, null, null, INICIO, TACO);
    expect(proteinaDoDia(db, u, INICIO, INICIO, TACO).metaDoDia).toBeCloseTo(semResposta.metaKcal, 6);
    expect(detalhesDoDia(db, u, INICIO, INICIO).ajustes).toEqual([]);
    expect(codigo(() => marcarTreinoDoDia(db, u, INICIO, 99999, "feito", INICIO, TACO))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => marcarTreinoDoDia(db, u, INICIO, treinoId, "talvez", INICIO, TACO))).toBe("ENTRADA_INVALIDA");
  });

  it("decisão 122: emagrecendo, um cardio normal soma no gasto do dia sem mudar a meta nem o cardápio", () => {
    const { db, u } = preparar();
    const antes = proteinaDoDia(db, u, INICIO, INICIO, TACO);
    const r = registrarCardio(db, u, INICIO, "17190", 30, INICIO, TACO);
    expect(r.proteina.restoDoDia.cardio.kcal).toBeGreaterThan(0);
    expect(r.proteina.restoDoDia.cardio.motivo).toBe("nao_muda");
    expect(r.proteina.metaDoDia).toBeCloseTo(antes.metaDoDia, 6);
    // Sem "Treinei"/"Não treinei", o dia continua com a média dos treinos: o cardio não apaga essa parte.
    expect(r.proteina.restoDoDia.treinoKcal).toBeCloseTo(0, 6);
    // O gasto do dia (déficit) cresce com o cardio, e o status do dia não muda.
    const cardio = painel(db, u, INICIO).hojeDia.cardios;
    expect(cardio).toEqual([{ id: expect.any(Number), nome: "Caminhada · Normal (4,5 a 5,5 km/h)", minutos: 30 }]);
    expect(detalhesDoDia(db, u, INICIO, INICIO).status).toBe("presumido");
    const sem = removerCardio(db, u, INICIO, cardio[0]!.id, INICIO, TACO).proteina;
    expect(sem.restoDoDia.cardio.kcal).toBe(0);
    expect(painel(db, u, INICIO).hojeDia.cardios).toEqual([]);
  });

  it("decisão 122: cardio enorme sobe a meta só até o limite seguro do déficit", () => {
    const { db, u } = preparar();
    const antes = proteinaDoDia(db, u, INICIO, INICIO, TACO);
    const r = registrarCardio(db, u, INICIO, "12120", 150, INICIO, TACO).proteina;
    expect(r.restoDoDia.cardio.motivo).toBe("limite_seguro");
    expect(r.metaDoDia).toBeGreaterThan(antes.metaDoDia);
    expect(r.metaDoDia).toBeLessThan(antes.metaDoDia + r.restoDoDia.cardio.kcal);
    expect(r.restoDoDia.ajustado).toBe(true);
  });

  it("decisão 122: ganhando massa, o cardio entra inteiro na meta do dia", () => {
    const { db, u } = preparar();
    definirMeta(db, u, { objetivo: "ganhar", pesoAlvoKg: 93, modo: "ritmo", ritmo: { unidade: "percentual", valor: 0.25 } }, INICIO);
    const antes = proteinaDoDia(db, u, INICIO, INICIO, TACO);
    const r = registrarCardio(db, u, INICIO, "01016", 40, INICIO, TACO).proteina;
    expect(r.restoDoDia.cardio.motivo).toBe("ganho");
    expect(r.metaDoDia).toBeCloseTo(antes.metaDoDia + r.restoDoDia.cardio.kcal, 6);
  });

  it("decisão 122: só aceita cardio da lista e minutos inteiros", () => {
    const { db, u } = preparar();
    expect(codigo(() => registrarCardio(db, u, INICIO, "15610", 30, INICIO, TACO))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => registrarCardio(db, u, INICIO, "17190", 0, INICIO, TACO))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => removerCardio(db, u, INICIO, 99999, INICIO, TACO))).toBe("ENTRADA_INVALIDA");
  });

  it("decisão 120: qualquer treino vale em qualquer dia; descansar tira os treinos marcados", () => {
    const { db, u } = preparar();
    const terca = "2026-11-24"; // no cadastro antigo, terça não tinha treino
    const treinoId = painel(db, u, terca).hojeDia.treinos[0]!.id;
    const r = marcarTreinoDoDia(db, u, terca, treinoId, "feito", terca, TACO).proteina;
    expect(r.metaDoDia).toBeGreaterThan(r.metaKcal);
    marcarTreinoDoDia(db, u, terca, null, "descanso", terca, TACO);
    expect(detalhesDoDia(db, u, terca, terca).ajustes).toEqual([]);
    expect(detalhesDoDia(db, u, terca, terca).respostaTreino).toBe("descanso");
  });

  it("decisão 120: com as porções ajustadas, marcar a opção registra a versão ajustada; mudança grande fica só sugestão", () => {
    const { db, u, cafe, almoco, ovos } = preparar();
    // Um ovo a mais no café: o almoço desce um pouco e o ajuste vale sozinho.
    const pouco = ajustarRefeicaoDoDia(db, u, INICIO, cafe.id, [{ tacoId: 488, quantidade: ovos + 45 }], INICIO, TACO).proteina;
    const aj = pouco.refeicoes[1]!.ajuste!;
    expect(aj.automatico).toBe(true);
    const depois = marcarComida(db, u, INICIO, almoco.id, 1, INICIO, TACO);
    expect(depois.refeicoes[1]!.substituida).toBe(true);
    expect(depois.kcalMarcada).toBeCloseTo(pouco.kcalMarcada + aj.opcoes[0]!.kcal, 6);

    // O dobro do café: o almoço mudaria demais; o ajuste fica só como sugestão e marcar conta o plano.
    const outro = preparar();
    const muito = ajustarRefeicaoDoDia(outro.db, outro.u, INICIO, outro.cafe.id, [{ tacoId: 488, quantidade: outro.ovos * 2 }], INICIO, TACO).proteina;
    expect(muito.refeicoes[1]!.ajuste!.automatico).toBe(false);
    const marcado = marcarComida(outro.db, outro.u, INICIO, outro.almoco.id, 1, INICIO, TACO);
    expect(marcado.refeicoes[1]!.substituida).toBe(false);
    expect(marcado.kcalMarcada).toBeCloseTo(muito.kcalMarcada + outro.almoco.opcoes[0]!.kcal, 6);
  });
});

describe("refeição longe das opções da dieta (decisão 77)", () => {
  const opcoes = [{ kcal: 400, proteinaG: 30 }, { kcal: 500, proteinaG: 25 }];
  it("dentro da faixa das opções (com a folga do parâmetro) não avisa", () => {
    expect(compararComAsOpcoes({ kcal: 400 * 0.75, proteinaG: 25 * 0.75 }, opcoes, 0.25).avisos).toEqual([]);
    expect(compararComAsOpcoes({ kcal: 500 * 1.25, proteinaG: 40 }, opcoes, 0.25).avisos).toEqual([]);
  });
  it("acima da maior, abaixo da menor ou com pouca proteína avisa", () => {
    expect(compararComAsOpcoes({ kcal: 626, proteinaG: 30 }, opcoes, 0.25).avisos).toEqual(["muito_acima"]);
    expect(compararComAsOpcoes({ kcal: 299, proteinaG: 18 }, opcoes, 0.25).avisos).toEqual(["muito_abaixo", "pouca_proteina"]);
    expect(compararComAsOpcoes({ kcal: 450, proteinaG: null }, opcoes, 0.25).avisos).toEqual([]);
    expect(compararComAsOpcoes({ kcal: 450, proteinaG: 10 }, [], 0.25).avisos).toEqual([]);
  });
});

describe("refeição boa entra no cardápio fixo (decisão 94)", () => {
  it("boa = sem aviso de muitas calorias e sem pouca proteína; calorias baixas não desqualificam; proteína desconhecida não confirma", () => {
    expect(refeicaoBoaParaOCardapio([], 20)).toBe(true);
    expect(refeicaoBoaParaOCardapio(["muito_abaixo"], 20)).toBe(true);
    expect(refeicaoBoaParaOCardapio(["muito_acima"], 20)).toBe(false);
    expect(refeicaoBoaParaOCardapio(["pouca_proteina"], 20)).toBe(false);
    expect(refeicaoBoaParaOCardapio([], null)).toBe(false);
  });

  let db: Banco;
  let u: number;
  beforeEach(() => {
    db = abrirBanco(":memory:");
    ({ u } = cadastroCompleto(db, INICIO));
    salvarPlanoDoDia(db, u, "util", [
      { nome: "Café da manhã", opcoes: [
        { nome: "Ovos", itens: [{ tacoId: 488, quantidade: 90 }] },
        { nome: "Iogurte", itens: [{ tacoId: 448, quantidade: 400 }] },
      ] },
      { nome: "Almoço", itens: [{ tacoId: 410, quantidade: 150 }] },
    ], TACO);
  });

  it("a prévia diz se a refeição é boa e lista as opções do cardápio", () => {
    const [cafe] = proteinaDoDia(db, u, INICIO, INICIO, TACO).refeicoes;
    const ok = previaRefeicaoDoDia(db, u, INICIO, cafe!.id, [{ tacoId: 488, quantidade: 135 }], INICIO, TACO);
    expect(ok.boa).toBe(true);
    expect(ok.opcoes.map((o) => o.numero)).toEqual([1, 2]);
    expect(previaRefeicaoDoDia(db, u, INICIO, cafe!.id, [{ tacoId: 410, quantidade: 300 }], INICIO, TACO).boa).toBe(false);
  });

  it("troca a opção escolhida pela refeição comida; as outras opções e refeições e os ids continuam", () => {
    const [cafe, almoco] = obterPlanoAlimentar(db, u, "util");
    const r = adicionarRefeicaoAoCardapio(db, u, INICIO, cafe!.id, [{ tacoId: 488, quantidade: 135, apelido: "Ovo cozido" }], 2, INICIO, TACO);
    const plano = obterPlanoAlimentar(db, u, "util");
    expect(plano.map((x) => x.id)).toEqual([cafe!.id, almoco!.id]);
    expect(plano[0]!.opcoes).toHaveLength(2);
    expect(plano[0]!.opcoes[0]).toMatchObject({ numero: 1, nome: "Ovos" });
    expect(plano[0]!.opcoes[1]!.itens).toEqual([{ alimento: "Ovo cozido", quantidade: 135, unidade: "g", kcal: Math.round(145.7 * 1.35), tacoId: 488 }]);
    expect(plano[1]!.kcal).toBe(almoco!.kcal);
    expect(r.kcal).toBe(Math.round(145.7 * 1.35));
    // O dia não muda: nada é registrado como comido; só o cardápio fixo muda.
    expect(detalhesDoDia(db, u, INICIO, INICIO).refeicoes).toEqual([]);
  });

  it("recusa refeição que não é boa, opção inexistente e refeição fora do plano; o plano fica como estava", () => {
    const [cafe] = obterPlanoAlimentar(db, u, "util");
    const antes = JSON.stringify(obterPlanoAlimentar(db, u, "util"));
    expect(codigo(() => adicionarRefeicaoAoCardapio(db, u, INICIO, cafe!.id, [{ tacoId: 410, quantidade: 300 }], 1, INICIO, TACO))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => adicionarRefeicaoAoCardapio(db, u, INICIO, cafe!.id, [{ tacoId: 488, quantidade: 135 }], 9, INICIO, TACO))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => adicionarRefeicaoAoCardapio(db, u, INICIO, 9999, [{ tacoId: 488, quantidade: 135 }], 1, INICIO, TACO))).toBe("ENTRADA_INVALIDA");
    expect(JSON.stringify(obterPlanoAlimentar(db, u, "util"))).toBe(antes);
  });
});
