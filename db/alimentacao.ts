/** Plano alimentar por tipo de dia (SPEC 3.5) e refeições realizadas (SPEC 6.1 e 9). */
import { validarData } from "../engine/datas";
import { type Banco, agoraIso, transacao } from "./conexao";
import type { TipoDia } from "./rotina";

export interface ItemAlimento {
  alimento: string;
  quantidade: number;
  unidade: string;
  kcal: number;
  /** Número do alimento na TACO, quando veio da base nutricional (decisão 28). */
  tacoId?: number | null;
}

export interface RefeicaoPlano {
  id: number;
  nome: string;
  itens: ItemAlimento[];
  kcal: number;
}

/** Substitui todo o plano de um tipo de dia. Retorna os ids das refeições, na ordem dada. */
export function salvarPlanoAlimentar(
  db: Banco,
  usuarioId: number,
  tipo: TipoDia,
  refeicoes: { nome: string; itens: ItemAlimento[] }[],
): number[] {
  return transacao(db, () => {
    db.prepare("DELETE FROM plano_refeicao WHERE usuario_id = ? AND tipo_dia = ?").run(usuarioId, tipo);
    const insR = db.prepare("INSERT INTO plano_refeicao (usuario_id, tipo_dia, nome, ordem) VALUES (?, ?, ?, ?)");
    const insI = db.prepare("INSERT INTO plano_item (refeicao_id, alimento, quantidade, unidade, kcal, taco_id) VALUES (?, ?, ?, ?, ?, ?)");
    return refeicoes.map((r, ordem) => {
      const id = Number(insR.run(usuarioId, tipo, r.nome, ordem).lastInsertRowid);
      for (const i of r.itens) insI.run(id, i.alimento, i.quantidade, i.unidade, i.kcal, i.tacoId ?? null);
      return id;
    });
  });
}

export function obterPlanoAlimentar(db: Banco, usuarioId: number, tipo: TipoDia): RefeicaoPlano[] {
  const refeicoes = db
    .prepare("SELECT id, nome FROM plano_refeicao WHERE usuario_id = ? AND tipo_dia = ? ORDER BY ordem, id")
    .all(usuarioId, tipo) as { id: number; nome: string }[];
  const itens = db.prepare("SELECT alimento, quantidade, unidade, kcal, taco_id FROM plano_item WHERE refeicao_id = ? ORDER BY id");
  return refeicoes.map((r) => {
    const lista = (itens.all(r.id) as unknown as (Omit<ItemAlimento, "tacoId"> & { taco_id: number | null })[]).map(
      ({ taco_id, ...i }) => ({ ...i, tacoId: taco_id }),
    );
    return { id: r.id, nome: r.nome, itens: lista, kcal: lista.reduce((s, i) => s + i.kcal, 0) };
  });
}

export function totalDoPlano(db: Banco, usuarioId: number, tipo: TipoDia): number {
  return obterPlanoAlimentar(db, usuarioId, tipo).reduce((s, r) => s + r.kcal, 0);
}

// ---------- Refeições realizadas ----------

export type OrigemItem = "manual" | "estimativa" | "base_nutricional";

export interface ItemRealizado {
  alimento: string;
  quantidade?: number | null;
  unidade?: string | null;
  kcal: number;
  origem: OrigemItem;
}

export interface RefeicaoRealizada {
  id: number;
  nome: string;
  substituiPlanoRefeicaoId: number | null;
  itens: ItemRealizado[];
  kcal: number;
}

export function registrarRefeicao(
  db: Banco,
  usuarioId: number,
  data: string,
  r: { nome: string; substituiPlanoRefeicaoId?: number | null; itens: ItemRealizado[] },
): number {
  validarData(data);
  return transacao(db, () => {
    const id = Number(
      db
        .prepare("INSERT INTO refeicao (usuario_id, data, nome, substitui_plano_refeicao_id, criado_em) VALUES (?, ?, ?, ?, ?)")
        .run(usuarioId, data, r.nome, r.substituiPlanoRefeicaoId ?? null, agoraIso()).lastInsertRowid,
    );
    const ins = db.prepare("INSERT INTO refeicao_item (refeicao_id, alimento, quantidade, unidade, kcal, origem) VALUES (?, ?, ?, ?, ?, ?)");
    for (const i of r.itens) ins.run(id, i.alimento, i.quantidade ?? null, i.unidade ?? null, i.kcal, i.origem);
    return id;
  });
}

export function removerRefeicao(db: Banco, usuarioId: number, refeicaoId: number): void {
  db.prepare("DELETE FROM refeicao WHERE id = ? AND usuario_id = ?").run(refeicaoId, usuarioId);
}

export function listarRefeicoes(db: Banco, usuarioId: number, data: string): RefeicaoRealizada[] {
  const refeicoes = db
    .prepare("SELECT id, nome, substitui_plano_refeicao_id FROM refeicao WHERE usuario_id = ? AND data = ? ORDER BY id")
    .all(usuarioId, data) as { id: number; nome: string; substitui_plano_refeicao_id: number | null }[];
  const itens = db.prepare("SELECT alimento, quantidade, unidade, kcal, origem FROM refeicao_item WHERE refeicao_id = ? ORDER BY id");
  return refeicoes.map((r) => {
    const lista = (itens.all(r.id) as unknown as ItemRealizado[]).map((i) => ({ ...i }));
    return { id: r.id, nome: r.nome, substituiPlanoRefeicaoId: r.substitui_plano_refeicao_id, itens: lista, kcal: lista.reduce((s, i) => s + i.kcal, 0) };
  });
}
