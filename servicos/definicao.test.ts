import { describe, expect, it } from "vitest";
import { ErroMotor } from "../engine/erros";
import { somarDias } from "../engine/datas";
import { abrirBanco } from "../db/conexao";
import { listarCinturas, obterMetaAtiva } from "../db/metas";
import { cadastroCompleto } from "./apoioTestes";
import { mudarMeta, niveisDeDefinicaoDoCadastro, perfilDoUsuario, registrarCinturaDoDia } from "./fluxoCadastro";

const INICIO = "2026-11-23";
const codigo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : String(e);
  }
  return undefined;
};
// 178 cm, 90 kg, homem; com 100 cm de cintura, RFM = 64 − 20 × 1,78 = 28,4%.
const pronto = () => {
  const db = abrirBanco(":memory:");
  const { u } = cadastroCompleto(db, INICIO);
  return { db, u };
};

describe("definir o corpo com nível de definição (decisão 92)", () => {
  it("sem cintura nem medida, estima pelo IMC e pela idade (decisão 113) e salva a meta", () => {
    const { db, u } = pronto();
    // 90 kg em 1,78 m (IMC 28,4), 31 anos, homem: 1,2 × 28,4 + 0,23 × 31 − 10,8 − 5,4 ≈ 25,0%
    const r = niveisDeDefinicaoDoCadastro(db, u, {}, INICIO);
    expect(r.metodo).toBe("imc");
    expect(r.gorduraPct).toBeCloseTo(25, 0);
    const n = r.niveis.find((x) => x.nivel === "em_forma")!;
    expect(n.ritmo!.pctPorSemana).toBeGreaterThan(0);
    expect(n.ritmo!.pctPorMes).toBeCloseTo((n.ritmo!.pctPorSemana / 7) * (365.25 / 12), 6);
    const salvo = mudarMeta(db, u, { objetivo: "recomposicao", nivel: "em_forma", dataAlvo: "2027-12-01" }, INICIO);
    expect(obterMetaAtiva(db, u)).toMatchObject({ gordura: { metodo: "imc", nivel: "em_forma" } });
    // ritmo médio até a data escolhida: os pontos de % divididos pelas semanas
    const g = salvo.destino.gordura!;
    expect(g.ritmo!.pctPorSemana).toBeCloseTo(((g.inicialPct - g.alvoPct) / g.ritmo!.dias) * 7, 6);
  });

  it("mostra a gordura pela cintura e os níveis com a data sugerida", () => {
    const { db, u } = pronto();
    const r = niveisDeDefinicaoDoCadastro(db, u, { cinturaCm: 100 }, INICIO);
    expect(r.gorduraPct).toBeCloseTo(28.4, 6);
    expect(r.metodo).toBe("cintura");
    for (const n of r.niveis) {
      expect(n.disponivel).toBe(true);
      expect(n.dataSugerida! > INICIO).toBe(true);
    }
    // Só a prévia: a cintura não foi guardada.
    expect(listarCinturas(db, u)).toEqual([]);
  });

  it("salva a meta com o % do começo, a meta do nível, o peso estimado e a data; guarda a cintura", () => {
    const { db, u } = pronto();
    const data = niveisDeDefinicaoDoCadastro(db, u, { cinturaCm: 100 }, INICIO).niveis.find((n) => n.nivel === "em_forma")!.dataSugerida!;
    mudarMeta(db, u, { objetivo: "recomposicao", nivel: "em_forma", dataAlvo: data, cinturaCm: 100 }, INICIO);
    const m = obterMetaAtiva(db, u)!;
    expect(m).toMatchObject({ objetivo: "recomposicao", modo: "data", dataAlvo: data, gordura: { inicialPct: 28.4, alvoPct: 17, nivel: "em_forma", metodo: "cintura" } });
    expect(m.pesoAlvoKg).toBeCloseTo(Math.round(((90 * (1 - 0.284)) / 0.83) * 10) / 10, 6);
    expect(listarCinturas(db, u)).toEqual([{ data: INICIO, cm: 100 }]);
  });

  it("meta no vermelho não é salva (data perto demais)", () => {
    const { db, u } = pronto();
    expect(codigo(() => mudarMeta(db, u, { objetivo: "recomposicao", nivel: "definido", dataAlvo: somarDias(INICIO, 14), cinturaCm: 100 }, INICIO)))
      .toBe("META_INSEGURA");
  });

  it("não aceita um nível em que a pessoa já está", () => {
    const { db, u } = pronto();
    // 70 cm: RFM ≈ 13,1%, abaixo da meta de "em forma" (17%).
    expect(niveisDeDefinicaoDoCadastro(db, u, { cinturaCm: 70 }, INICIO).niveis.find((n) => n.nivel === "em_forma")!.disponivel).toBe(false);
    expect(codigo(() => mudarMeta(db, u, { objetivo: "recomposicao", nivel: "em_forma", dataAlvo: "2027-12-01", cinturaCm: 70 }, INICIO))).toBe("ENTRADA_INVALIDA");
  });

  it("sem nível, continua só manter (sem data)", () => {
    const { db, u } = pronto();
    mudarMeta(db, u, { objetivo: "recomposicao" }, INICIO);
    expect(obterMetaAtiva(db, u)!.modo).toBe("manter");
    expect(perfilDoUsuario(db, u, INICIO).progresso).toBeNull();
  });

  it("a barra do Perfil anda com a cintura medida depois do começo", () => {
    const { db, u } = pronto();
    mudarMeta(db, u, { objetivo: "recomposicao", nivel: "em_forma", dataAlvo: "2027-12-01", cinturaCm: 100 }, INICIO);
    db.prepare("UPDATE meta SET criada_em = ? WHERE ativa = 1").run(`${INICIO}T15:00:00.000Z`);
    let pr = perfilDoUsuario(db, u, INICIO).progresso!;
    expect(pr).toMatchObject({ tipo: "gordura", inicialPct: 28.4, alvoPct: 17, fracao: 0 });
    const depois = somarDias(INICIO, 14);
    registrarCinturaDoDia(db, u, 95, depois);
    pr = perfilDoUsuario(db, u, depois).progresso!;
    const atual = 64 - 20 * (178 / 95);
    expect(pr.tipo).toBe("gordura");
    if (pr.tipo !== "gordura") return;
    expect(pr.atualPct).toBeCloseTo(Math.round(atual * 10) / 10, 6);
    expect(pr.fracao).toBeCloseTo((28.4 - atual) / (28.4 - 17), 6);
    expect(pr.fonte).toEqual({ tipo: "cintura", data: depois });
  });

  it("emagrecer tem a barra pelo peso", () => {
    const { db, u } = pronto();
    expect(perfilDoUsuario(db, u, INICIO).progresso).toMatchObject({ tipo: "peso", alvoKg: 80 });
  });
});

import { recomposicaoMantendoOPeso } from "../engine/gordura";
import { PARAMETROS as P } from "../engine/config";
import { planoDaSemana } from "./semana";

describe("chegar ao % de gordura mantendo o peso (decisão 116)", () => {
  it("o motor troca gordura por músculo no ritmo de massa magra por semana", () => {
    // 73 kg, de 19,3% para 13%: 4,6 kg de gordura saem e 4,6 kg de músculo entram, a 0,1 kg por semana
    const r = recomposicaoMantendoOPeso({ pesoKg: 73, inicialPct: 19.3, alvoPct: 13, hoje: "2026-11-30" }, P)!;
    expect(r.kgATrocar).toBeCloseTo(4.599, 3);
    expect(r.dias).toBe(Math.ceil((4.599 / P.recomposicaoMassaMagraKgSemana) * 7));
    expect(r.ritmo.pctPorSemana).toBeCloseTo((6.3 / r.dias) * 7, 6);
    expect(recomposicaoMantendoOPeso({ pesoKg: 73, inicialPct: 12, alvoPct: 13, hoje: "2026-11-30" }, P)).toBeNull();
  });

  it("salva a meta com o peso de hoje, sem déficit, e a data estimada; os níveis mostram as duas formas", () => {
    const { db, u } = pronto();
    const n = niveisDeDefinicaoDoCadastro(db, u, { cinturaCm: 100 }, INICIO).niveis.find((x) => x.nivel === "em_forma")!;
    expect(n.mantendoOPeso!.dataAlvo > n.dataSugerida!).toBe(true); // mantendo o peso leva mais tempo
    const r = mudarMeta(db, u, { objetivo: "recomposicao", nivel: "em_forma", caminho: "manter", cinturaCm: 100 }, INICIO);
    const meta = obterMetaAtiva(db, u)!;
    expect(meta).toMatchObject({ objetivo: "recomposicao", modo: "manter", pesoAlvoKg: 90, dataAlvo: n.mantendoOPeso!.dataAlvo, gordura: { nivel: "em_forma", metodo: "cintura" } });
    expect(r.previa.deficit.D).toBe(0);
    expect(planoDaSemana(db, u, INICIO).deficit.D).toBe(0);
    expect(r.destino.gordura!.ritmo!.dataAlvo).toBe(n.mantendoOPeso!.dataAlvo);
  });

  it("a barra de progresso anda pela cintura", () => {
    const { db, u } = pronto();
    mudarMeta(db, u, { objetivo: "recomposicao", nivel: "em_forma", caminho: "manter", cinturaCm: 100 }, INICIO);
    registrarCinturaDoDia(db, u, 97, somarDias(INICIO, 30));
    const pr = perfilDoUsuario(db, u, somarDias(INICIO, 30)).progresso!;
    expect(pr).toMatchObject({ tipo: "gordura" });
    expect((pr as { atualPct: number }).atualPct).toBeLessThan(28.4);
  });
});
