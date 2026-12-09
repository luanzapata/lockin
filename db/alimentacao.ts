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

/** Uma das opções equivalentes de uma refeição (montador de dieta, decisão 45). */
export interface OpcaoPlano {
  numero: number;
  nome: string | null;
  itens: ItemAlimento[];
  kcal: number;
}

export interface RefeicaoPlano {
  id: number;
  nome: string;
  /** Itens da primeira opção (num plano informado à mão há uma opção só). */
  itens: ItemAlimento[];
  opcoes: OpcaoPlano[];
  /** Calorias que o plano conta: a maior entre as opções (decisão 45). */
  kcal: number;
}

export interface RefeicaoParaSalvar {
  nome: string;
  /** Plano com uma opção só. */
  itens?: ItemAlimento[];
  /** Plano com opções equivalentes (montador de dieta). */
  opcoes?: { nome?: string | null; itens: ItemAlimento[] }[];
}

/**
 * Substitui todo o plano de um tipo de dia. Retorna os ids das refeições, na ordem dada.
 * Decisão 59: as refeições que já existem são atualizadas no lugar, pela posição (a 1ª continua sendo a 1ª),
 * para não quebrar o que aponta para elas (refeições registradas que substituem uma do plano e a opção comida).
 * As refeições que sobram são desligadas, não apagadas (decisão 130): os dias passados ainda apontam para elas.
 */
export function salvarPlanoAlimentar(db: Banco, usuarioId: number, tipo: TipoDia, refeicoes: RefeicaoParaSalvar[]): number[] {
  return transacao(db, () => {
    const existentes = (
      db.prepare("SELECT id FROM plano_refeicao WHERE usuario_id = ? AND tipo_dia = ? AND ativo = 1 ORDER BY ordem, id").all(usuarioId, tipo) as { id: number }[]
    ).map((l) => l.id);
    for (const id of existentes.slice(refeicoes.length)) db.prepare("UPDATE plano_refeicao SET ativo = 0 WHERE id = ?").run(id);
    const insR = db.prepare("INSERT INTO plano_refeicao (usuario_id, tipo_dia, nome, ordem) VALUES (?, ?, ?, ?)");
    const updR = db.prepare("UPDATE plano_refeicao SET nome = ?, ordem = ? WHERE id = ?");
    const delI = db.prepare("DELETE FROM plano_item WHERE refeicao_id = ?");
    const insI = db.prepare(
      "INSERT INTO plano_item (refeicao_id, alimento, quantidade, unidade, kcal, taco_id, opcao, opcao_nome) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    return refeicoes.map((r, ordem) => {
      const reaproveitado = existentes[ordem];
      let id: number;
      if (reaproveitado !== undefined) {
        updR.run(r.nome, ordem, reaproveitado);
        delI.run(reaproveitado);
        id = reaproveitado;
      } else {
        id = Number(insR.run(usuarioId, tipo, r.nome, ordem).lastInsertRowid);
      }
      const opcoes = r.opcoes ?? [{ nome: null, itens: r.itens ?? [] }];
      opcoes.forEach((o, n) => {
        for (const i of o.itens) insI.run(id, i.alimento, i.quantidade, i.unidade, i.kcal, i.tacoId ?? null, n + 1, o.nome ?? null);
      });
      return id;
    });
  });
}

export function obterPlanoAlimentar(db: Banco, usuarioId: number, tipo: TipoDia): RefeicaoPlano[] {
  const refeicoes = db
    .prepare("SELECT id, nome FROM plano_refeicao WHERE usuario_id = ? AND tipo_dia = ? AND ativo = 1 ORDER BY ordem, id")
    .all(usuarioId, tipo) as { id: number; nome: string }[];
  const itens = db.prepare(
    "SELECT alimento, quantidade, unidade, kcal, taco_id, opcao, opcao_nome FROM plano_item WHERE refeicao_id = ? ORDER BY opcao, id",
  );
  type Linha = Omit<ItemAlimento, "tacoId"> & { taco_id: number | null; opcao: number; opcao_nome: string | null };
  return refeicoes.map((r) => {
    const opcoes: OpcaoPlano[] = [];
    for (const { taco_id, opcao, opcao_nome, ...i } of itens.all(r.id) as unknown as Linha[]) {
      let o = opcoes.find((x) => x.numero === opcao);
      if (!o) opcoes.push((o = { numero: opcao, nome: opcao_nome, itens: [], kcal: 0 }));
      o.itens.push({ ...i, tacoId: taco_id });
      o.kcal += i.kcal;
    }
    return { id: r.id, nome: r.nome, itens: opcoes[0]?.itens ?? [], opcoes, kcal: opcoes.length ? Math.max(...opcoes.map((o) => o.kcal)) : 0 };
  });
}

// ---------- O cardápio de cada dia (decisão 130) ----------

/** O cardápio que vale num dia: o guardado quando o dia passou ou, sem ele (hoje), o atual do tipo de dia. */
export function planoDoDia(db: Banco, usuarioId: number, data: string, tipo: TipoDia): RefeicaoPlano[] {
  const l = db
    .prepare("SELECT v.conteudo_json FROM dia d JOIN plano_versao v ON v.id = d.plano_versao_id WHERE d.usuario_id = ? AND d.data = ?")
    .get(usuarioId, data) as { conteudo_json: string } | undefined;
  return l ? (JSON.parse(l.conteudo_json) as RefeicaoPlano[]) : obterPlanoAlimentar(db, usuarioId, tipo);
}

/** Guarda o cardápio atual num dia que passou (só na primeira vez), para ele não mudar com o cardápio novo. */
export function fixarPlanoDoDia(db: Banco, usuarioId: number, data: string, tipo: TipoDia): void {
  const dia = db.prepare("SELECT plano_versao_id FROM dia WHERE usuario_id = ? AND data = ?").get(usuarioId, data) as { plano_versao_id: number | null } | undefined;
  if (!dia || dia.plano_versao_id !== null) return;
  const plano = obterPlanoAlimentar(db, usuarioId, tipo);
  if (plano.length === 0) return;
  const json = JSON.stringify(plano);
  db.prepare("INSERT OR IGNORE INTO plano_versao (usuario_id, conteudo_json) VALUES (?, ?)").run(usuarioId, json);
  db.prepare(
    "UPDATE dia SET plano_versao_id = (SELECT id FROM plano_versao WHERE usuario_id = ? AND conteudo_json = ?) WHERE usuario_id = ? AND data = ?",
  ).run(usuarioId, json, usuarioId, data);
}

// ---------- Respostas do montador de dieta (decisão 45) ----------

export function salvarPreferenciaDieta(db: Banco, usuarioId: number, respostas: unknown): void {
  db.prepare(
    `INSERT INTO preferencia_dieta (usuario_id, respostas_json, atualizado_em) VALUES (?, ?, ?)
     ON CONFLICT (usuario_id) DO UPDATE SET respostas_json = excluded.respostas_json, atualizado_em = excluded.atualizado_em`,
  ).run(usuarioId, JSON.stringify(respostas), agoraIso());
}

export function obterPreferenciaDieta<T>(db: Banco, usuarioId: number): T | null {
  const l = db.prepare("SELECT respostas_json FROM preferencia_dieta WHERE usuario_id = ?").get(usuarioId) as { respostas_json: string } | undefined;
  return l ? (JSON.parse(l.respostas_json) as T) : null;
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
  /** Alimento da TACO e a proteína da porção (decisão 57); null quando digitado à mão. */
  tacoId?: number | null;
  proteinaG?: number | null;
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
    const ins = db.prepare(
      "INSERT INTO refeicao_item (refeicao_id, alimento, quantidade, unidade, kcal, origem, taco_id, proteina_g) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const i of r.itens) ins.run(id, i.alimento, i.quantidade ?? null, i.unidade ?? null, i.kcal, i.origem, i.tacoId ?? null, i.proteinaG ?? null);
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
  const itens = db.prepare("SELECT alimento, quantidade, unidade, kcal, origem, taco_id, proteina_g FROM refeicao_item WHERE refeicao_id = ? ORDER BY id");
  type Linha = Omit<ItemRealizado, "tacoId" | "proteinaG"> & { taco_id: number | null; proteina_g: number | null };
  return refeicoes.map((r) => {
    const lista = (itens.all(r.id) as unknown as Linha[]).map(({ taco_id, proteina_g, ...i }) => ({ ...i, tacoId: taco_id, proteinaG: proteina_g }));
    return { id: r.id, nome: r.nome, substituiPlanoRefeicaoId: r.substitui_plano_refeicao_id, itens: lista, kcal: lista.reduce((s, i) => s + i.kcal, 0) };
  });
}

// ---------- Opção do plano que a pessoa comeu (decisão 57) ----------

/** Marca (ou desmarca, com `opcao` null) a opção comida numa refeição do plano, num dia. */
export function marcarOpcaoComida(db: Banco, usuarioId: number, data: string, planoRefeicaoId: number, opcao: number | null): void {
  validarData(data);
  if (opcao === null) {
    db.prepare("DELETE FROM opcao_comida WHERE usuario_id = ? AND data = ? AND plano_refeicao_id = ?").run(usuarioId, data, planoRefeicaoId);
    return;
  }
  db.prepare(
    `INSERT INTO opcao_comida (usuario_id, data, plano_refeicao_id, opcao) VALUES (?, ?, ?, ?)
     ON CONFLICT (usuario_id, data, plano_refeicao_id) DO UPDATE SET opcao = excluded.opcao`,
  ).run(usuarioId, data, planoRefeicaoId, opcao);
}

export function opcoesComidas(db: Banco, usuarioId: number, data: string): Map<number, number> {
  const linhas = db.prepare("SELECT plano_refeicao_id, opcao FROM opcao_comida WHERE usuario_id = ? AND data = ?").all(usuarioId, data) as {
    plano_refeicao_id: number;
    opcao: number;
  }[];
  return new Map(linhas.map((l) => [l.plano_refeicao_id, l.opcao]));
}
