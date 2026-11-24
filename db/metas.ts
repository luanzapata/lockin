/** Meta versionada (SPEC 3.2 e 9). Definir uma nova meta desativa a anterior, que fica no histórico. */
import { validarData } from "../engine/datas";
import { type Banco, agoraIso, transacao } from "./conexao";

export type DefinicaoMeta =
  | { pesoAlvoKg: number; modo: "data"; dataAlvo: string }
  | { pesoAlvoKg: number; modo: "ritmo"; ritmo: { unidade: "kg" | "percentual"; valor: number } };

export type Meta = DefinicaoMeta & { id: number; versaoParametros: string; criadaEm: string };

interface LinhaMeta {
  id: number;
  peso_alvo_kg: number;
  modo: "data" | "ritmo";
  data_alvo: string | null;
  ritmo_unidade: "kg" | "percentual" | null;
  ritmo_valor: number | null;
  versao_parametros: string;
  criada_em: string;
}

function paraMeta(l: LinhaMeta): Meta {
  const base = { id: l.id, pesoAlvoKg: l.peso_alvo_kg, versaoParametros: l.versao_parametros, criadaEm: l.criada_em };
  return l.modo === "data"
    ? { ...base, modo: "data", dataAlvo: l.data_alvo! }
    : { ...base, modo: "ritmo", ritmo: { unidade: l.ritmo_unidade!, valor: l.ritmo_valor! } };
}

export function salvarMeta(db: Banco, usuarioId: number, m: DefinicaoMeta, versaoParametros: string): number {
  if (m.modo === "data") validarData(m.dataAlvo);
  return transacao(db, () => {
    db.prepare("UPDATE meta SET ativa = 0 WHERE usuario_id = ? AND ativa = 1").run(usuarioId);
    const r = db
      .prepare(
        `INSERT INTO meta (usuario_id, peso_alvo_kg, modo, data_alvo, ritmo_unidade, ritmo_valor, ativa, versao_parametros, criada_em)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        usuarioId, m.pesoAlvoKg, m.modo,
        m.modo === "data" ? m.dataAlvo : null,
        m.modo === "ritmo" ? m.ritmo.unidade : null,
        m.modo === "ritmo" ? m.ritmo.valor : null,
        versaoParametros, agoraIso(),
      );
    return Number(r.lastInsertRowid);
  });
}

export function obterMetaAtiva(db: Banco, usuarioId: number): Meta | null {
  const l = db.prepare("SELECT * FROM meta WHERE usuario_id = ? AND ativa = 1").get(usuarioId) as LinhaMeta | undefined;
  return l ? paraMeta(l) : null;
}

export function historicoDeMetas(db: Banco, usuarioId: number): Meta[] {
  return (db.prepare("SELECT * FROM meta WHERE usuario_id = ? ORDER BY id").all(usuarioId) as unknown as LinhaMeta[]).map(paraMeta);
}
