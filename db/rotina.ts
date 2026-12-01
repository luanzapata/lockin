/** Perfis de dia (orçamento de 24 h), dias da semana e treinos planejados (SPEC 3.3 e 3.4). */
import { diaDaSemana } from "../engine/datas";
import type { BlocoRotina } from "../engine/gasto";
import { type Banco, agoraIso, deBool, paraBool, transacao } from "./conexao";

export type TipoDia = "util" | "folga";

export function salvarBlocosDoPerfil(db: Banco, usuarioId: number, tipo: TipoDia, blocos: BlocoRotina[]): void {
  transacao(db, () => {
    db.prepare("DELETE FROM perfil_dia_bloco WHERE usuario_id = ? AND tipo = ?").run(usuarioId, tipo);
    const ins = db.prepare("INSERT INTO perfil_dia_bloco (usuario_id, tipo, codigo, minutos) VALUES (?, ?, ?, ?)");
    for (const b of blocos) if (b.minutos > 0) ins.run(usuarioId, tipo, b.codigo, b.minutos);
  });
}

export function obterBlocosDoPerfil(db: Banco, usuarioId: number, tipo: TipoDia): BlocoRotina[] {
  return (
    db.prepare("SELECT codigo, minutos FROM perfil_dia_bloco WHERE usuario_id = ? AND tipo = ? ORDER BY codigo").all(usuarioId, tipo) as {
      codigo: string;
      minutos: number;
    }[]
  ).map((l) => ({ codigo: l.codigo, minutos: l.minutos }));
}

/** `tipos[0]` = segunda ... `tipos[6]` = domingo. */
export function salvarDiasDaSemana(db: Banco, usuarioId: number, tipos: TipoDia[]): void {
  if (tipos.length !== 7) throw new Error("Informe o tipo dos 7 dias da semana.");
  transacao(db, () => {
    const ins = db.prepare(
      `INSERT INTO dia_semana_tipo (usuario_id, dia_semana, tipo) VALUES (?, ?, ?)
       ON CONFLICT (usuario_id, dia_semana) DO UPDATE SET tipo = excluded.tipo`,
    );
    tipos.forEach((t, i) => ins.run(usuarioId, i, t));
  });
}

export function obterDiasDaSemana(db: Banco, usuarioId: number): (TipoDia | null)[] {
  const linhas = db.prepare("SELECT dia_semana, tipo FROM dia_semana_tipo WHERE usuario_id = ?").all(usuarioId) as {
    dia_semana: number;
    tipo: TipoDia;
  }[];
  const r: (TipoDia | null)[] = Array(7).fill(null);
  for (const l of linhas) r[l.dia_semana] = l.tipo;
  return r;
}

export function tipoDoDia(db: Banco, usuarioId: number, data: string): TipoDia | null {
  return obterDiasDaSemana(db, usuarioId)[diaDaSemana(data)] ?? null;
}

// ---------- Treinos planejados ----------

export interface NovoTreinoPlanejado {
  codigo: string;
  minutos: number;
  esforco: number;
  diasDaSemana: number[];
  grupoMuscular?: string | null;
  /** SPEC 3.4: atividade fora do catálogo registrada com uma atividade aproximada. */
  aproximado?: boolean;
  atividadeReal?: string | null;
}

export interface TreinoPlanejado extends Required<Omit<NovoTreinoPlanejado, "grupoMuscular" | "atividadeReal">> {
  id: number;
  grupoMuscular: string | null;
  atividadeReal: string | null;
}

export function inserirTreinoPlanejado(db: Banco, usuarioId: number, t: NovoTreinoPlanejado): number {
  return transacao(db, () => {
    const r = db
      .prepare(
        `INSERT INTO treino_planejado (usuario_id, codigo, minutos, esforco, grupo_muscular, aproximado, atividade_real, ativo, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      )
      .run(usuarioId, t.codigo, t.minutos, t.esforco, t.grupoMuscular ?? null, deBool(t.aproximado ?? false), t.atividadeReal ?? null, agoraIso());
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare("INSERT INTO treino_planejado_dia (treino_id, dia_semana) VALUES (?, ?)");
    for (const d of new Set(t.diasDaSemana)) ins.run(id, d);
    return id;
  });
}

/** Desativa (não apaga) para manter o histórico dos dias passados. */
export function desativarTreinoPlanejado(db: Banco, usuarioId: number, treinoId: number): void {
  db.prepare("UPDATE treino_planejado SET ativo = 0 WHERE id = ? AND usuario_id = ?").run(treinoId, usuarioId);
}

interface LinhaTreino {
  id: number;
  codigo: string;
  minutos: number;
  esforco: number;
  grupo_muscular: string | null;
  aproximado: number;
  atividade_real: string | null;
  ativo: number;
  dias: string | null;
}

function paraTreino(l: LinhaTreino): TreinoPlanejado {
  return {
    id: l.id,
    codigo: l.codigo,
    minutos: l.minutos,
    esforco: l.esforco,
    grupoMuscular: l.grupo_muscular,
    aproximado: paraBool(l.aproximado),
    atividadeReal: l.atividade_real,
    diasDaSemana: l.dias ? l.dias.split(",").map(Number).sort() : [],
  };
}

const SQL_TREINOS = `
  SELECT t.*, (SELECT group_concat(dia_semana) FROM treino_planejado_dia d WHERE d.treino_id = t.id) AS dias
  FROM treino_planejado t WHERE t.usuario_id = ? AND t.ativo = 1`;

export function listarTreinosPlanejados(db: Banco, usuarioId: number): TreinoPlanejado[] {
  return (db.prepare(`${SQL_TREINOS} ORDER BY t.id`).all(usuarioId) as unknown as LinhaTreino[]).map(paraTreino);
}

/** Um treino pelo id, mesmo desativado (dias passados podem apontar para uma ficha antiga). */
export function obterTreinoPlanejado(db: Banco, usuarioId: number, treinoId: number): TreinoPlanejado | null {
  const sql = `SELECT t.*, (SELECT group_concat(dia_semana) FROM treino_planejado_dia d WHERE d.treino_id = t.id) AS dias
    FROM treino_planejado t WHERE t.usuario_id = ? AND t.id = ?`;
  const l = db.prepare(sql).get(usuarioId, treinoId) as LinhaTreino | undefined;
  return l ? paraTreino(l) : null;
}

/** Treinos ativos planejados para um dia da semana (0 = segunda), em ordem de cadastro. */
export function treinosDoDiaDaSemana(db: Banco, usuarioId: number, dia: number): TreinoPlanejado[] {
  return listarTreinosPlanejados(db, usuarioId).filter((t) => t.diasDaSemana.includes(dia));
}

export function registrarPedidoAtividade(db: Banco, usuarioId: number, nome: string, codigoAproximado: string | null): void {
  db.prepare("INSERT INTO pedido_atividade (usuario_id, nome, codigo_aproximado, criado_em) VALUES (?, ?, ?, ?)").run(
    usuarioId, nome, codigoAproximado, agoraIso(),
  );
}

export function listarPedidosAtividade(db: Banco, usuarioId: number): { nome: string; codigoAproximado: string | null }[] {
  return (
    db.prepare("SELECT nome, codigo_aproximado FROM pedido_atividade WHERE usuario_id = ? ORDER BY id").all(usuarioId) as {
      nome: string;
      codigo_aproximado: string | null;
    }[]
  ).map((l) => ({ nome: l.nome, codigoAproximado: l.codigo_aproximado }));
}

// ---------- Ficha do treino montado pelo app (SPEC 3.8, decisão 46) ----------

export interface ExercicioFicha {
  grupo: string;
  nome: string;
  series: number;
  repeticoes: string;
  descanso: string;
}

export function salvarFicha(db: Banco, treinoId: number, exercicios: ExercicioFicha[]): void {
  transacao(db, () => {
    db.prepare("DELETE FROM ficha_exercicio WHERE treino_id = ?").run(treinoId);
    const ins = db.prepare("INSERT INTO ficha_exercicio (treino_id, ordem, grupo, nome, series, repeticoes, descanso) VALUES (?, ?, ?, ?, ?, ?, ?)");
    exercicios.forEach((x, i) => ins.run(treinoId, i, x.grupo, x.nome, x.series, x.repeticoes, x.descanso));
  });
}

/** Fichas dos treinos ativos que foram montados pelo app, por id do treino. */
export function fichasDosTreinos(db: Banco, usuarioId: number): Record<number, ExercicioFicha[]> {
  const linhas = db
    .prepare(
      `SELECT f.treino_id, f.grupo, f.nome, f.series, f.repeticoes, f.descanso FROM ficha_exercicio f
       JOIN treino_planejado t ON t.id = f.treino_id WHERE t.usuario_id = ? AND t.ativo = 1 ORDER BY f.treino_id, f.ordem`,
    )
    .all(usuarioId) as unknown as (ExercicioFicha & { treino_id: number })[];
  const r: Record<number, ExercicioFicha[]> = {};
  for (const { treino_id, ...x } of linhas) (r[treino_id] ??= []).push({ ...x });
  return r;
}

export function salvarPreferenciaTreino(db: Banco, usuarioId: number, respostas: unknown): void {
  db.prepare(
    `INSERT INTO preferencia_treino (usuario_id, respostas_json, atualizado_em) VALUES (?, ?, ?)
     ON CONFLICT (usuario_id) DO UPDATE SET respostas_json = excluded.respostas_json, atualizado_em = excluded.atualizado_em`,
  ).run(usuarioId, JSON.stringify(respostas), agoraIso());
}

export function obterPreferenciaTreino<T>(db: Banco, usuarioId: number): T | null {
  const l = db.prepare("SELECT respostas_json FROM preferencia_treino WHERE usuario_id = ?").get(usuarioId) as { respostas_json: string } | undefined;
  return l ? (JSON.parse(l.respostas_json) as T) : null;
}
