// Decisão 106: o app inteiro roda sobre o SQLite do celular (sql.js) com o mesmo resultado do node:sqlite.
// O node:sqlite é trocado pelo adaptador só neste arquivo de teste.
import initSqlJs from "sql.js";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("node:sqlite", async () => ({ DatabaseSync: (await import("./sqlite")).DatabaseSync }));

const { definirSqlJs, DatabaseSync } = await import("./sqlite");
const { abrirBanco, transacao, versaoDoBanco } = await import("../db/conexao");
const { MIGRACOES } = await import("../db/migracoes");
const { cadastroCompleto } = await import("../servicos/apoioTestes");
const dia = await import("../servicos/registroDia");
const { resumoDiario, resumoSemanal } = await import("../servicos/resumos");
const { marcarAgua, salvarGarrafa } = await import("../servicos/agua");
const { zerarDados } = await import("../servicos/zerar");

const SEG = "2026-11-23";
const TER = "2026-11-24";

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
beforeAll(async () => {
  SQL = await initSqlJs();
  definirSqlJs(SQL, null);
});

describe("banco do celular (decisão 106)", () => {
  it("aplica todas as migrações e guarda a versão", () => {
    const db = abrirBanco(":memory:");
    expect(versaoDoBanco(db)).toBe(MIGRACOES.length);
  });

  it("cadastro, dia a dia, resumos e água funcionam como no PC", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, SEG);
    dia.registrarSeguiOPlano(db, u, SEG, TER);
    const r = resumoDiario(db, u, SEG, TER);
    expect(r.status).toBe("confirmado");
    expect(r.numeros!.ingestao).toBe(2000);
    expect(resumoSemanal(db, u, SEG, TER).dias.length).toBeGreaterThan(0);
    expect(dia.painel(db, u, TER).hoje).toBe(TER);
    salvarGarrafa(db, u, 500, TER);
    expect(marcarAgua(db, u, TER, 2, TER).bebidas).toBe(2);
  });

  it("transação desfaz tudo quando dá erro", () => {
    const db = abrirBanco(":memory:");
    db.exec("CREATE TABLE t (x INTEGER)");
    expect(() => transacao(db, () => {
      db.prepare("INSERT INTO t (x) VALUES (?)").run(1);
      throw new Error("falhou");
    })).toThrow("falhou");
    expect(db.prepare("SELECT COUNT(*) AS n FROM t").get()).toEqual({ n: 0 });
    expect(db.isTransaction).toBe(false);
  });

  it("exportar e abrir de novo mantém os dados, e o banco continua usável depois de exportar", () => {
    const db = abrirBanco(":memory:") as unknown as InstanceType<typeof DatabaseSync>;
    const { u } = cadastroCompleto(db as never, SEG);
    const bytes = db.exportar();
    dia.registrarPesoDoDia(db as never, u, 80, SEG, SEG); // continua funcionando depois de exportar
    definirSqlJs(SQL, bytes);
    const reaberto = abrirBanco(":memory:");
    expect(reaberto.prepare("SELECT etapa_cadastro FROM perfil WHERE usuario_id = ?").get(u)).toEqual({ etapa_cadastro: "concluido" });
    definirSqlJs(SQL, null);
  });

  it("começar do zero apaga os dados (sem cópia em arquivo no celular)", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, SEG);
    expect(zerarDados(db, { confirmacao: "ZERAR" }, null, SEG).copia).toBeNull();
    expect(db.prepare("SELECT etapa_cadastro FROM perfil WHERE usuario_id = ?").get(u)).toMatchObject({ etapa_cadastro: "corpo" });
  });
});

