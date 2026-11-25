import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import { ErroMotor } from "../engine/erros";
import { abrirBanco } from "../db/conexao";
import { obterPerfil, usuarioPrincipal } from "../db/usuarios";
import { cadastroCompleto } from "./apoioTestes";
import { estadoDoCadastro, mudarRotina, perfilDoUsuario, registrarCinturaDoDia } from "./fluxoCadastro";
import { zerarDados } from "./zerar";

const INICIO = "2026-11-23";
const codigo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : String(e);
  }
  return undefined;
};
const concluido = (db: ReturnType<typeof abrirBanco>, u: number) => obterPerfil(db, u).etapaCadastro === "concluido";
const ROTINA = (trabalho: string | null, horas: number) => ({
  tipos: ["util", "util", "util", "util", "util", "folga", "folga"],
  util: { sonoHoras: 8, trabalho, trabalhoHoras: horas, deslocamento: null, deslocamentoMinutos: 0, tarefasMinutos: 0 },
  folga: { sonoHoras: 8, trabalho: null, trabalhoHoras: 0, deslocamento: null, deslocamentoMinutos: 0, tarefasMinutos: 60 },
});

describe("mudar a rotina depois do cadastro (decisão 82)", () => {
  it("salva e devolve o gasto e a meta antes e depois", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    const r = mudarRotina(db, u, ROTINA("11582", 8), INICIO);
    expect(r.antes.gastoMedio).toBeGreaterThan(0);
    // Um trabalho mais parado diminui o gasto e a meta.
    const r2 = mudarRotina(db, u, ROTINA(null, 0), INICIO);
    expect(r2.antes.gastoMedio).toBeCloseTo(r.depois.gastoMedio, 6);
    expect(r2.depois.gastoMedio).toBeLessThan(r2.antes.gastoMedio);
    expect(r2.depois.metaCalorica).toBeLessThan(r2.antes.metaCalorica);
    expect(["verde", "amarelo", "vermelho"]).toContain(r2.depois.cor);
    expect(estadoDoCadastro(db, u, INICIO).rotina.dias).toEqual(ROTINA(null, 0).tipos);
  });
});

describe("cintura no acompanhamento (decisão 82)", () => {
  it("uma medida por dia; a do mesmo dia é substituída; aparece no perfil", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    registrarCinturaDoDia(db, u, 95, INICIO);
    registrarCinturaDoDia(db, u, 94.5, INICIO);
    const lista = registrarCinturaDoDia(db, u, 93, "2026-11-30");
    expect(lista).toEqual([{ data: INICIO, cm: 94.5 }, { data: "2026-11-30", cm: 93 }]);
    expect(perfilDoUsuario(db, u, "2026-11-30").cinturas).toEqual(lista);
    expect(codigo(() => registrarCinturaDoDia(db, u, -3, INICIO))).toBe("ENTRADA_INVALIDA");
  });
});

describe("começar do zero (decisão 83)", () => {
  const pasta = mkdtempSync(join(tmpdir(), "lockin-zerar-"));
  afterAll(() => rmSync(pasta, { recursive: true, force: true }));

  it("só com ZERAR digitado; guarda uma cópia completa antes; apaga os dados e mantém a pessoa", () => {
    const caminho = join(pasta, "lockin.sqlite");
    const db = abrirBanco(caminho);
    const { u } = cadastroCompleto(db, INICIO);
    registrarCinturaDoDia(db, u, 95, INICIO);
    expect(codigo(() => zerarDados(db, { confirmacao: "sim" }, pasta, INICIO))).toBe("ENTRADA_INVALIDA");
    expect(concluido(db, u)).toBe(true);

    const r = zerarDados(db, { confirmacao: "zerar" }, pasta, INICIO);
    expect(r.copia && existsSync(r.copia)).toBe(true);
    // A cópia tem os dados de antes.
    const copia = new DatabaseSync(r.copia!, { readOnly: true });
    expect((copia.prepare("SELECT COUNT(*) AS n FROM meta").get() as { n: number }).n).toBeGreaterThan(0);
    copia.close();
    // O banco ficou vazio, com a mesma pessoa, e o cadastro recomeça.
    expect(usuarioPrincipal(db)).toBe(u);
    for (const t of ["meta", "dia", "plano_refeicao", "treino_planejado", "registro_peso", "medida_cintura"]) {
      expect((db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n).toBe(0);
    }
    expect(concluido(db, u)).toBe(false);
    expect(obterPerfil(db, u).etapaCadastro).toBe("corpo");
    // E dá para fazer o cadastro de novo.
    cadastroCompleto(db, INICIO);
    expect(concluido(db, u)).toBe(true);
    db.close();
  });
});
