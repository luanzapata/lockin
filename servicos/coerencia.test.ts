/**
 * Decisão 126: o Perfil, a Dieta e o painel mostram a mesma meta (a da semana) e um rascunho do cadastro não muda
 * nada depois que o cadastro termina.
 */
import { describe, expect, it } from "vitest";
import { ErroMotor } from "../engine/erros";
import { somarDias } from "../engine/datas";
import { abrirBanco } from "../db/conexao";
import { obterMetaAtiva } from "../db/metas";
import { cadastroCompleto } from "./apoioTestes";
import { ajustarCardapioAMeta, balancoDoPlano, guardarRascunhoMeta, mudarMeta, obterRascunhoMeta, perfilDoUsuario } from "./fluxoCadastro";
import { planoDaSemana } from "./semana";

const INICIO = "2026-11-23"; // segunda-feira
const pronto = () => {
  const db = abrirBanco(":memory:");
  const { u } = cadastroCompleto(db, INICIO);
  return { db, u };
};
const codigo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : String(e);
  }
  return undefined;
};

describe("a mesma meta no Perfil, na Dieta e no painel (decisão 126)", () => {
  it("calorias e cor iguais em todos os dias da semana, mesmo com a data se aproximando", () => {
    const { db, u } = pronto();
    mudarMeta(db, u, { objetivo: "recomposicao", nivel: "em_forma", dataAlvo: "2027-06-01" }, INICIO);
    for (let i = 0; i < 7; i++) {
      const dia = somarDias(INICIO, i);
      const semana = planoDaSemana(db, u, dia);
      const perfil = perfilDoUsuario(db, u, dia);
      const dieta = balancoDoPlano(db, u, dia);
      expect(perfil.previa.metaCalorica).toBeCloseTo(semana.metaCalorica, 6);
      expect(dieta.previa.metaCalorica).toBeCloseTo(semana.metaCalorica, 6);
      expect(perfil.previa.cor).toBe(semana.semaforo.cor);
      expect(dieta.previa.cor).toBe(semana.semaforo.cor);
      // Os dias até a chegada contam de hoje.
      expect(perfil.previa.deficit.diasRestantes).toBe(Math.round((Date.parse("2027-06-01") - Date.parse(dia)) / 864e5));
    }
  });

  it("depois do cadastro, a Dieta não grava rascunho; um que tenha sobrado é ignorado e sai ao mudar a meta", () => {
    const { db, u } = pronto();
    expect(codigo(() => guardarRascunhoMeta(db, u, { objetivo: "recomposicao" }, INICIO))).toBe("ENTRADA_INVALIDA");
    // Rascunho que sobrou de uma versão anterior do app: "manter o peso" no lugar da meta de emagrecer.
    db.prepare("INSERT INTO rascunho_meta (usuario_id, definicao_json, atualizado_em) VALUES (?, ?, ?)")
      .run(u, JSON.stringify({ objetivo: "recomposicao", pesoAlvoKg: 90, modo: "manter" }), `${INICIO}T12:00:00.000Z`);
    expect(obterRascunhoMeta(db, u)).toBeNull();
    const dieta = balancoDoPlano(db, u, INICIO);
    expect(dieta.meta).toMatchObject({ objetivo: "emagrecer", modo: "data" });
    expect(dieta.previa.metaCalorica).toBeCloseTo(planoDaSemana(db, u, INICIO).metaCalorica, 6);
    mudarMeta(db, u, { objetivo: "emagrecer", pesoAlvoKg: 82, modo: "data", dataAlvo: "2027-06-01" }, INICIO);
    expect(db.prepare("SELECT COUNT(*) AS n FROM rascunho_meta").get()).toMatchObject({ n: 0 });
    expect(obterMetaAtiva(db, u)).toMatchObject({ pesoAlvoKg: 82 });
  });

  it("o Perfil diz se o cardápio ficou longe da meta nova", () => {
    const { db, u } = pronto();
    // O cardápio de teste tem 2.000 kcal; manter o peso pede bem mais que isso.
    mudarMeta(db, u, { objetivo: "recomposicao" }, INICIO);
    expect(perfilDoUsuario(db, u, INICIO).cardapioForaDaMeta).toBe(true);
  });
});

describe("o treino do destino é o que a pessoa cadastrou (decisão 126)", () => {
  it("conta as sessões de musculação por semana", () => {
    const { db, u } = pronto();
    // cadastroCompleto: musculação 60 min seg/qua/sex
    expect(perfilDoUsuario(db, u, INICIO).destino.musculacaoPorSemana).toBe(3);
  });
});

describe("ajustar o cardápio avisa o que não pôde mudar (decisão 126)", () => {
  it("itens digitados à mão ficam iguais e o resultado diz que o cardápio continua longe", () => {
    const { db, u } = pronto();
    mudarMeta(db, u, { objetivo: "recomposicao" }, INICIO);
    // O cardápio de teste é todo digitado à mão (sem item da TACO).
    expect(ajustarCardapioAMeta(db, u, INICIO, []).aindaLonge).toBe(true);
  });
});
