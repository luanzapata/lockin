import { describe, expect, it } from "vitest";
import { saldoParaDecisao } from "../engine/saldoPositivo";
import { ErroMotor } from "../engine/erros";
import { abrirBanco } from "../db/conexao";
import { listarEscolhas } from "../db/dias";
import { obterMetaAtiva } from "../db/metas";
import { cadastroCompleto } from "./apoioTestes";
import { painel, salvarDetalhesDoDia } from "./registroDia";
import { decisaoDaSemanaPassada, escolherDaSemanaPassada, margemDaSemana } from "./semanaPassada";

const SEG = "2026-11-23";
const PROX_SEG = "2026-11-30";
const DEPOIS = "2026-12-07";
type Decisao = NonNullable<ReturnType<typeof decisaoDaSemanaPassada>>;
const deslize = (d: Decisao | null) => {
  if (d?.tipo !== "deslize") throw new Error(`esperava deslize, veio ${d?.tipo ?? "nada"}`);
  return d;
};
const positivo = (d: Decisao | null) => {
  if (d?.tipo !== "saldo") throw new Error(`esperava saldo positivo, veio ${d?.tipo ?? "nada"}`);
  return d;
};
const codigo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : String(e);
  }
  return undefined;
};

function semanaCom(registro: (db: ReturnType<typeof abrirBanco>, u: number, ids: { cafeId: number; almocoId: number }) => void) {
  const db = abrirBanco(":memory:");
  const ids = cadastroCompleto(db, SEG);
  registro(db, ids.u, ids);
  painel(db, ids.u, PROX_SEG); // fecha os dias passados, como ao abrir o app
  return { db, ...ids };
}

describe("margem liberada cobre o que foi comido a mais (decisão 81)", () => {
  it("só desconta dívida, nunca cria saldo positivo", () => {
    expect(saldoParaDecisao(-300, 500)).toBe(0);
    expect(saldoParaDecisao(-800, 500)).toBe(-300);
    expect(saldoParaDecisao(200, 500)).toBe(200);
    expect(saldoParaDecisao(-100, 0)).toBe(-100);
  });
});

describe("decisão da semana passada (SPEC 6.4 e 6.5, decisão 81)", () => {
  it("semana com comida a mais: oferece estender ou manter a data; estender salva a nova data e não pergunta de novo", () => {
    const { db, u } = semanaCom((db, u) => {
      salvarDetalhesDoDia(db, u, "2026-11-24", { refeicoes: [{ nome: "Pizza", itens: [{ alimento: "Pizza", quantidade: 1, unidade: "pizza", kcal: 2000 }] }], ajustes: [] }, "2026-11-24", null);
    });
    // Ainda na mesma semana, nada a decidir.
    expect(decisaoDaSemanaPassada(db, u, "2026-11-28")).toBeNull();
    const d = deslize(decisaoDaSemanaPassada(db, u, PROX_SEG));
    expect(d.semana).toEqual({ segunda: SEG, domingo: "2026-11-29" });
    expect(d.saldo).toBeLessThan(0);
    expect(d.deslize.divida).toBeCloseTo(-d.saldo, 6);
    const antes = obterMetaAtiva(db, u)!;
    const r = escolherDaSemanaPassada(db, u, { escolhida: "estender" }, PROX_SEG);
    const depois = obterMetaAtiva(db, u)!;
    expect(depois.id).not.toBe(antes.id);
    expect(depois.modo === "data" && depois.dataAlvo).toBe(d.deslize.estender.dataAlvo);
    expect(r.diasExtras).toBe(Math.ceil(d.deslize.divida / d.D));
    expect(listarEscolhas(db, u, "2026-11-29", "2026-11-29")).toMatchObject([{ tipo: "deslize", escolhida: "estender" }]);
    expect(decisaoDaSemanaPassada(db, u, PROX_SEG)).toBeNull();
    expect(codigo(() => escolherDaSemanaPassada(db, u, { escolhida: "estender" }, PROX_SEG))).toBe("ENTRADA_INVALIDA");
  });

  it("manter a data (redistribuir) na meta por data não muda a meta: o recálculo semanal pelo peso espalha a diferença", () => {
    const { db, u } = semanaCom((db, u) => {
      salvarDetalhesDoDia(db, u, "2026-11-24", { refeicoes: [{ nome: "Lanche", itens: [{ alimento: "Doce", quantidade: 1, unidade: "un", kcal: 600 }] }], ajustes: [] }, "2026-11-24", null);
    });
    const antes = obterMetaAtiva(db, u)!;
    const d = deslize(decisaoDaSemanaPassada(db, u, PROX_SEG));
    expect(d.deslize.redistribuir.bloqueada).toBe(false);
    escolherDaSemanaPassada(db, u, { escolhida: "redistribuir" }, PROX_SEG);
    expect(obterMetaAtiva(db, u)!.id).toBe(antes.id);
  });

  it("semana com déficit maior: manter o plano é o padrão; usar a margem respeita o limite e cobre a semana seguinte", () => {
    const { db, u, cafeId } = semanaCom((db, u, { cafeId }) => {
      for (const dia of ["2026-11-24", "2026-11-25", "2026-11-26"]) {
        salvarDetalhesDoDia(db, u, dia, { refeicoes: [{ nome: "Café (pulei)", substituiPlanoRefeicaoId: cafeId, itens: [] }], ajustes: [] }, dia, null);
      }
    });
    const d = positivo(decisaoDaSemanaPassada(db, u, PROX_SEG));
    expect(d.saldoPositivo.padrao).toBe("manter");
    const maximo = d.saldoPositivo.usarMargem.maximoConsumoKcal;
    expect(maximo).toBeCloseTo(d.saldo * 0.5, 6);
    expect(codigo(() => escolherDaSemanaPassada(db, u, { escolhida: "usar_margem", consumoKcal: maximo + 50 }, PROX_SEG))).toBe("CONSUMO_ACIMA_DO_LIMITE");
    expect(codigo(() => escolherDaSemanaPassada(db, u, { escolhida: "usar_margem" }, PROX_SEG))).toBe("ENTRADA_INVALIDA");
    const r = escolherDaSemanaPassada(db, u, { escolhida: "usar_margem", consumoKcal: 400 }, PROX_SEG);
    expect(r.diasMaisPerto).toBeCloseTo((d.saldo - 400) / d.D, 6);
    expect(margemDaSemana(db, u, PROX_SEG)).toBe(400);
    expect(margemDaSemana(db, u, DEPOIS)).toBe(0);

    // Na semana seguinte, 300 kcal a mais ficam dentro da margem: não viram deslize.
    salvarDetalhesDoDia(db, u, "2026-12-01", { refeicoes: [{ nome: "Sobremesa", itens: [{ alimento: "Doce", quantidade: 1, unidade: "un", kcal: 300 }] }], ajustes: [] }, "2026-12-01", null);
    painel(db, u, DEPOIS);
    // (o cardápio de teste passa um pouco da meta, então a semana tem também pequenos déficits menores)
    const seguinte = deslize(decisaoDaSemanaPassada(db, u, DEPOIS));
    expect(seguinte.margemUsavel).toBe(400);
    expect(seguinte.saldo).toBeCloseTo(Math.min(seguinte.saldoSemana + 400, 0), 6);
    void cafeId;
  });

  it("objetivo sem déficit (definir o corpo) não tem decisão", () => {
    const { db, u } = semanaCom((db, u) => {
      db.prepare("UPDATE meta SET modo = 'manter', objetivo = 'recomposicao', data_alvo = NULL WHERE usuario_id = ?").run(u);
    });
    expect(decisaoDaSemanaPassada(db, u, PROX_SEG)).toBeNull();
    expect(codigo(() => escolherDaSemanaPassada(db, u, { escolhida: "manter" }, PROX_SEG))).toBe("ENTRADA_INVALIDA");
  });
});
