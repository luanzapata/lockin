import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import { abrirBanco } from "./conexao";
import { historicoDeMetas, obterMetaAtiva } from "./metas";
import { MIGRACOES } from "./migracoes";

const pasta = mkdtempSync(join(tmpdir(), "lockin-migracao-"));
afterAll(() => rmSync(pasta, { recursive: true, force: true }));

describe("migração 6 (decisão 47): metas de antes viram objetivo 'emagrecer'", () => {
  it("preserva as metas, a ativa e os modos", () => {
    const caminho = join(pasta, "antigo.sqlite");
    const velho = new DatabaseSync(caminho);
    velho.exec("PRAGMA foreign_keys = ON;");
    for (const m of MIGRACOES.slice(0, 5)) velho.exec(m);
    velho.exec("PRAGMA user_version = 5");
    velho.exec("INSERT INTO usuario (id, criado_em) VALUES (1, '2026-11-01T10:00:00Z')");
    velho.exec(`INSERT INTO meta (usuario_id, peso_alvo_kg, modo, data_alvo, ativa, versao_parametros, criada_em)
                VALUES (1, 80, 'data', '2027-06-01', 0, 'v1', '2026-11-01T10:00:00Z')`);
    velho.exec(`INSERT INTO meta (usuario_id, peso_alvo_kg, modo, ritmo_unidade, ritmo_valor, ativa, versao_parametros, criada_em)
                VALUES (1, 78, 'ritmo', 'kg', 0.5, 1, 'v2', '2026-11-10T10:00:00Z')`);
    velho.close();

    const db = abrirBanco(caminho);
    expect(obterMetaAtiva(db, 1)).toMatchObject({ objetivo: "emagrecer", pesoAlvoKg: 78, modo: "ritmo", ritmo: { unidade: "kg", valor: 0.5 } });
    expect(historicoDeMetas(db, 1).map((m) => [m.objetivo, m.modo])).toEqual([["emagrecer", "data"], ["emagrecer", "ritmo"]]);
    // A regra de uma meta ativa por usuário continua valendo.
    expect(() => db.exec(`INSERT INTO meta (usuario_id, objetivo, peso_alvo_kg, modo, ativa, versao_parametros, criada_em)
                          VALUES (1, 'manter', 78, 'manter', 1, 'v3', '2026-11-20T10:00:00Z')`)).toThrow();
    db.close();
  });
});
