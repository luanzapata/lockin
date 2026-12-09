/** Meta versionada (SPEC 3.2 e 9). Definir uma nova meta desativa a anterior, que fica no histórico. */
import { validarData } from "../engine/datas";
import { type Banco, agoraIso, transacao } from "./conexao";

/**
 * Objetivo e meta (decisões 47 e 49). Emagrecer tem peso-alvo e data ou ritmo. Definir o corpo (recomposição) usa o
 * modo "manter": déficit zero, e o peso-alvo é o peso de referência (o peso tendência de quando a meta foi definida).
 * O banco ainda aceita o objetivo "manter" (migração 6); ele foi unido à recomposição e é lido como tal.
 */
export type DefinicaoMeta =
  | { objetivo: "emagrecer"; pesoAlvoKg: number; modo: "data"; dataAlvo: string }
  | { objetivo: "emagrecer"; pesoAlvoKg: number; modo: "ritmo"; ritmo: { unidade: "kg" | "percentual"; valor: number } }
  | { objetivo: "recomposicao"; pesoAlvoKg: number; modo: "manter" }
  | { objetivo: "recomposicao"; pesoAlvoKg: number; modo: "data"; dataAlvo: string; gordura: GorduraDaMeta }
  /**
   * Decisão 116: chegar ao % de gordura mantendo o peso (déficit zero). O peso-alvo é o peso de hoje e a data é a
   * estimada pelo ganho de massa magra por semana.
   */
  | { objetivo: "recomposicao"; pesoAlvoKg: number; modo: "manter"; dataAlvo: string; gordura: GorduraDaMeta }
  /** Decisão 111: ganhar massa. Peso de chegada e o ritmo escolhido (um dos dois do app, em % do peso por semana). */
  | { objetivo: "ganhar"; pesoAlvoKg: number; modo: "ritmo"; ritmo: { unidade: "percentual"; valor: number } };

/**
 * Decisão 92: definir o corpo com um nível de definição. O % de gordura do começo (medido ou estimado pela cintura),
 * a meta de % do nível escolhido e o peso de chegada estimado (massa magra igual).
 */
export interface GorduraDaMeta {
  inicialPct: number;
  alvoPct: number;
  nivel: "definido" | "em_forma" | "media";
  /** Decisão 113: "imc" quando a gordura de hoje foi estimada pelo IMC e pela idade (sem a cintura). */
  metodo: "medida" | "cintura" | "imc";
}

/** Metas salvas antes da decisão 47 não têm objetivo: eram todas para emagrecer. */
export function comObjetivo(d: Omit<DefinicaoMeta, "objetivo"> & { objetivo?: string }): DefinicaoMeta {
  if (d.modo === "manter") return { ...d, objetivo: "recomposicao" } as DefinicaoMeta;
  if (d.objetivo === "recomposicao" && "gordura" in d) return d as DefinicaoMeta;
  if (d.objetivo === "ganhar") return d as DefinicaoMeta;
  return { ...d, objetivo: "emagrecer" } as DefinicaoMeta;
}

export type Meta = DefinicaoMeta & { id: number; versaoParametros: string; criadaEm: string; vigenteDesde: string | null };

interface LinhaMeta {
  id: number;
  objetivo: "emagrecer" | "recomposicao" | "manter" | "ganhar";
  peso_alvo_kg: number;
  modo: "data" | "ritmo" | "manter";
  data_alvo: string | null;
  ritmo_unidade: "kg" | "percentual" | null;
  ritmo_valor: number | null;
  gordura_inicial_pct: number | null;
  gordura_alvo_pct: number | null;
  gordura_nivel: GorduraDaMeta["nivel"] | null;
  gordura_metodo: GorduraDaMeta["metodo"] | null;
  versao_parametros: string;
  criada_em: string;
  vigente_desde: string | null;
}

function paraMeta(l: LinhaMeta): Meta {
  const base = { id: l.id, pesoAlvoKg: l.peso_alvo_kg, versaoParametros: l.versao_parametros, criadaEm: l.criada_em, vigenteDesde: l.vigente_desde };
  if (l.modo === "manter" && l.gordura_nivel && l.data_alvo) {
    return {
      ...base, objetivo: "recomposicao", modo: "manter", dataAlvo: l.data_alvo,
      gordura: { inicialPct: l.gordura_inicial_pct!, alvoPct: l.gordura_alvo_pct!, nivel: l.gordura_nivel, metodo: l.gordura_metodo! },
    };
  }
  if (l.modo === "manter") return { ...base, objetivo: "recomposicao", modo: "manter" };
  if (l.objetivo === "ganhar") return { ...base, objetivo: "ganhar", modo: "ritmo", ritmo: { unidade: "percentual", valor: l.ritmo_valor! } };
  if (l.objetivo === "recomposicao" && l.modo === "data") {
    return {
      ...base, objetivo: "recomposicao", modo: "data", dataAlvo: l.data_alvo!,
      gordura: { inicialPct: l.gordura_inicial_pct!, alvoPct: l.gordura_alvo_pct!, nivel: l.gordura_nivel!, metodo: l.gordura_metodo! },
    };
  }
  return l.modo === "data"
    ? { ...base, objetivo: "emagrecer", modo: "data", dataAlvo: l.data_alvo! }
    : { ...base, objetivo: "emagrecer", modo: "ritmo", ritmo: { unidade: l.ritmo_unidade!, valor: l.ritmo_valor! } };
}

/** `vigenteDesde`: o dia (no fuso da pessoa) em que a meta passa a valer (decisão 130). */
export function salvarMeta(db: Banco, usuarioId: number, m: DefinicaoMeta, versaoParametros: string, vigenteDesde: string | null = null): number {
  if ("dataAlvo" in m) validarData(m.dataAlvo);
  const g = "gordura" in m ? m.gordura : null;
  return transacao(db, () => {
    db.prepare("UPDATE meta SET ativa = 0 WHERE usuario_id = ? AND ativa = 1").run(usuarioId);
    const r = db
      .prepare(
        `INSERT INTO meta (usuario_id, objetivo, peso_alvo_kg, modo, data_alvo, ritmo_unidade, ritmo_valor,
           gordura_inicial_pct, gordura_alvo_pct, gordura_nivel, gordura_metodo, ativa, versao_parametros, criada_em, vigente_desde)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      )
      .run(
        usuarioId, m.objetivo, m.pesoAlvoKg, m.modo,
        "dataAlvo" in m ? m.dataAlvo : null,
        m.modo === "ritmo" ? m.ritmo.unidade : null,
        m.modo === "ritmo" ? m.ritmo.valor : null,
        g?.inicialPct ?? null, g?.alvoPct ?? null, g?.nivel ?? null, g?.metodo ?? null,
        versaoParametros, agoraIso(), vigenteDesde,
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

// ---------- Cintura (decisão 47): ajuda a escolher o objetivo e a acompanhar a recomposição ----------

export function registrarCintura(db: Banco, usuarioId: number, data: string, cm: number): void {
  validarData(data);
  db.prepare(
    "INSERT INTO medida_cintura (usuario_id, data, cm) VALUES (?, ?, ?) ON CONFLICT (usuario_id, data) DO UPDATE SET cm = excluded.cm",
  ).run(usuarioId, data, cm);
}

export function listarCinturas(db: Banco, usuarioId: number): { data: string; cm: number }[] {
  return db.prepare("SELECT data, cm FROM medida_cintura WHERE usuario_id = ? ORDER BY data").all(usuarioId) as { data: string; cm: number }[];
}
