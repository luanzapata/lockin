/** Dia registrado, ajustes de treino e escolhas (SPEC 6 e 9). Dia sem linha no banco é "presumido". */
import type { StatusDia } from "../engine/dia";
import { validarData } from "../engine/datas";
import { type Banco, agoraIso, deBool, paraBool } from "./conexao";

export type OQueMudou = "comida" | "treino" | "ambos";

export interface DiaRegistrado {
  data: string;
  status: StatusDia;
  oQueMudou: OQueMudou | null;
  estimativa: boolean;
  ingestaoBaixaConfirmada: boolean;
  gastoReal: number | null;
  ingestao: number | null;
  deficitPlanejado: number | null;
  saldo: number | null;
  fechadoEm: string | null;
}

interface LinhaDia {
  data: string;
  status: StatusDia;
  o_que_mudou: OQueMudou | null;
  estimativa: number;
  ingestao_baixa_confirmada: number;
  gasto_real: number | null;
  ingestao: number | null;
  deficit_planejado: number | null;
  saldo: number | null;
  fechado_em: string | null;
}

function paraDia(l: LinhaDia): DiaRegistrado {
  return {
    data: l.data,
    status: l.status,
    oQueMudou: l.o_que_mudou,
    estimativa: paraBool(l.estimativa),
    ingestaoBaixaConfirmada: paraBool(l.ingestao_baixa_confirmada),
    gastoReal: l.gasto_real,
    ingestao: l.ingestao,
    deficitPlanejado: l.deficit_planejado,
    saldo: l.saldo,
    fechadoEm: l.fechado_em,
  };
}

export function obterDia(db: Banco, usuarioId: number, data: string): DiaRegistrado | null {
  const l = db.prepare("SELECT * FROM dia WHERE usuario_id = ? AND data = ?").get(usuarioId, data) as LinhaDia | undefined;
  return l ? paraDia(l) : null;
}

export function listarDias(db: Banco, usuarioId: number, de: string, ate: string): DiaRegistrado[] {
  return (db.prepare("SELECT * FROM dia WHERE usuario_id = ? AND data BETWEEN ? AND ? ORDER BY data").all(usuarioId, de, ate) as unknown as LinhaDia[]).map(paraDia);
}

/** Muda o status (e o que mudou), sem mexer nos números do fechamento. */
export function salvarStatusDia(
  db: Banco,
  usuarioId: number,
  data: string,
  s: { status: StatusDia; oQueMudou?: OQueMudou | null; estimativa?: boolean },
): void {
  validarData(data);
  db.prepare(
    `INSERT INTO dia (usuario_id, data, status, o_que_mudou, estimativa, atualizado_em) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (usuario_id, data) DO UPDATE SET status = excluded.status, o_que_mudou = excluded.o_que_mudou,
       estimativa = excluded.estimativa, atualizado_em = excluded.atualizado_em`,
  ).run(usuarioId, data, s.status, s.oQueMudou ?? null, deBool(s.estimativa ?? false), agoraIso());
}

export function salvarFechamentoDia(
  db: Banco,
  usuarioId: number,
  data: string,
  f: { status: StatusDia; gastoReal: number | null; ingestao: number | null; deficitPlanejado: number | null; saldo: number | null; ingestaoBaixaConfirmada: boolean },
): void {
  const agora = agoraIso();
  db.prepare(
    `INSERT INTO dia (usuario_id, data, status, gasto_real, ingestao, deficit_planejado, saldo, ingestao_baixa_confirmada, fechado_em, atualizado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (usuario_id, data) DO UPDATE SET status = excluded.status, gasto_real = excluded.gasto_real,
       ingestao = excluded.ingestao, deficit_planejado = excluded.deficit_planejado, saldo = excluded.saldo,
       ingestao_baixa_confirmada = excluded.ingestao_baixa_confirmada, fechado_em = excluded.fechado_em,
       atualizado_em = excluded.atualizado_em`,
  ).run(usuarioId, data, f.status, f.gastoReal, f.ingestao, f.deficitPlanejado, f.saldo, deBool(f.ingestaoBaixaConfirmada), agora, agora);
}

/** Desfaz o fechamento (números e data), por exemplo quando o dia passa a pedir confirmação de ingestão baixa. */
export function limparFechamentoDia(db: Banco, usuarioId: number, data: string): void {
  db.prepare(
    `UPDATE dia SET gasto_real = NULL, ingestao = NULL, deficit_planejado = NULL, saldo = NULL, fechado_em = NULL,
       ingestao_baixa_confirmada = 0, atualizado_em = ? WHERE usuario_id = ? AND data = ?`,
  ).run(agoraIso(), usuarioId, data);
}

// ---------- Ajustes de treino (SPEC 6.3) ----------

export type AjusteSalvo =
  | { id: number; tipo: "feito"; treinoPlanejadoId: number; minutos: number | null }
  | { id: number; tipo: "nao_feito"; treinoPlanejadoId: number }
  | { id: number; tipo: "trocado"; treinoPlanejadoId: number; codigo: string; minutos: number; esforco: number | null }
  | { id: number; tipo: "extra"; codigo: string; minutos: number; esforco: number | null };

export type NovoAjuste = AjusteSalvo extends infer A ? (A extends { id: number } ? Omit<A, "id"> : never) : never;

export function registrarAjusteTreino(db: Banco, usuarioId: number, data: string, a: NovoAjuste): number {
  validarData(data);
  const r = db
    .prepare(
      `INSERT INTO treino_ajuste (usuario_id, data, tipo, treino_planejado_id, codigo, minutos, esforco, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      usuarioId, data, a.tipo,
      a.tipo === "extra" ? null : a.treinoPlanejadoId,
      a.tipo === "trocado" || a.tipo === "extra" ? a.codigo : null,
      a.tipo === "nao_feito" ? null : a.minutos,
      a.tipo === "trocado" || a.tipo === "extra" ? a.esforco : null,
      agoraIso(),
    );
  return Number(r.lastInsertRowid);
}

export function removerAjusteTreino(db: Banco, usuarioId: number, ajusteId: number): void {
  db.prepare("DELETE FROM treino_ajuste WHERE id = ? AND usuario_id = ?").run(ajusteId, usuarioId);
}

export function listarAjustesTreino(db: Banco, usuarioId: number, data: string): AjusteSalvo[] {
  const linhas = db
    .prepare("SELECT id, tipo, treino_planejado_id, codigo, minutos, esforco FROM treino_ajuste WHERE usuario_id = ? AND data = ? ORDER BY id")
    .all(usuarioId, data) as { id: number; tipo: AjusteSalvo["tipo"]; treino_planejado_id: number | null; codigo: string | null; minutos: number | null; esforco: number | null }[];
  return linhas.map((l): AjusteSalvo => {
    switch (l.tipo) {
      case "feito": return { id: l.id, tipo: "feito", treinoPlanejadoId: l.treino_planejado_id!, minutos: l.minutos };
      case "nao_feito": return { id: l.id, tipo: "nao_feito", treinoPlanejadoId: l.treino_planejado_id! };
      case "trocado": return { id: l.id, tipo: "trocado", treinoPlanejadoId: l.treino_planejado_id!, codigo: l.codigo!, minutos: l.minutos!, esforco: l.esforco };
      case "extra": return { id: l.id, tipo: "extra", codigo: l.codigo!, minutos: l.minutos!, esforco: l.esforco };
    }
  });
}

// ---------- Escolhas (SPEC 6.4 e 6.5) ----------

export function registrarEscolha(
  db: Banco,
  usuarioId: number,
  e: { data: string; tipo: "deslize" | "saldo"; opcoes: unknown; recomendada: string | null; escolhida: string },
): number {
  validarData(e.data);
  return Number(
    db
      .prepare("INSERT INTO escolha (usuario_id, data, tipo, opcoes_json, recomendada, escolhida, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(usuarioId, e.data, e.tipo, JSON.stringify(e.opcoes), e.recomendada, e.escolhida, agoraIso()).lastInsertRowid,
  );
}

export function listarEscolhas(db: Banco, usuarioId: number, de: string, ate: string) {
  return (
    db.prepare("SELECT data, tipo, opcoes_json, recomendada, escolhida FROM escolha WHERE usuario_id = ? AND data BETWEEN ? AND ? ORDER BY id").all(
      usuarioId, de, ate,
    ) as { data: string; tipo: "deslize" | "saldo"; opcoes_json: string; recomendada: string | null; escolhida: string }[]
  ).map((l) => ({ data: l.data, tipo: l.tipo, opcoes: JSON.parse(l.opcoes_json) as unknown, recomendada: l.recomendada, escolhida: l.escolhida }));
}

/** Datas em que houve deslize (para a regra de deslizes repetidos). */
export function datasDeDeslizes(db: Banco, usuarioId: number): string[] {
  return (db.prepare("SELECT data FROM escolha WHERE usuario_id = ? AND tipo = 'deslize' ORDER BY data").all(usuarioId) as { data: string }[]).map((l) => l.data);
}

// ---------- Treino do dia (decisão 120) ----------

export type RespostaTreino = "treinei" | "descanso";

export function obterRespostaTreino(db: Banco, usuarioId: number, data: string): RespostaTreino | null {
  const l = db.prepare("SELECT resposta FROM dia_treino WHERE usuario_id = ? AND data = ?").get(usuarioId, data) as { resposta: RespostaTreino } | undefined;
  return l?.resposta ?? null;
}

/** Grava "treinei" ou "descanso" para o dia; `null` apaga a resposta. */
export function salvarRespostaTreino(db: Banco, usuarioId: number, data: string, resposta: RespostaTreino | null): void {
  validarData(data);
  if (resposta === null) {
    db.prepare("DELETE FROM dia_treino WHERE usuario_id = ? AND data = ?").run(usuarioId, data);
    return;
  }
  db.prepare(
    `INSERT INTO dia_treino (usuario_id, data, resposta, atualizado_em) VALUES (?, ?, ?, ?)
     ON CONFLICT (usuario_id, data) DO UPDATE SET resposta = excluded.resposta, atualizado_em = excluded.atualizado_em`,
  ).run(usuarioId, data, resposta, agoraIso());
}
