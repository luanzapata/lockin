/**
 * Abre o banco SQLite local (embutido no Node.js), aplica as migrações pendentes e
 * registra a versão atual da configuração de parâmetros.
 */
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import parametrosJson from "../config/parametros.json";
import { MIGRACOES } from "./migracoes";

export type Banco = DatabaseSync;

/** Arquivo padrão dos dados pessoais: lock-in/dados/lockin.sqlite (fora do git). */
export const CAMINHO_PADRAO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dados", "lockin.sqlite");

export function agoraIso(): string {
  return new Date().toISOString();
}

export function abrirBanco(caminho: string = CAMINHO_PADRAO): Banco {
  if (caminho !== ":memory:") mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec("PRAGMA foreign_keys = ON;");
  migrar(db);
  registrarConfiguracao(db, parametrosJson.versao, JSON.stringify(parametrosJson));
  return db;
}

export function versaoDoBanco(db: Banco): number {
  return (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
}

export function migrar(db: Banco): void {
  const atual = versaoDoBanco(db);
  if (atual > MIGRACOES.length) {
    throw new Error(`O banco está na versão ${atual}, mais nova que este programa (${MIGRACOES.length}). Atualize o programa.`);
  }
  for (let v = atual; v < MIGRACOES.length; v++) {
    transacao(db, () => {
      db.exec(MIGRACOES[v]!);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}

/**
 * Executa `fn` numa transação: ou tudo é salvo, ou nada é.
 * Dentro de outra transação, só executa `fn`: quem abriu a transação de fora decide salvar ou desfazer.
 */
export function transacao<T>(db: Banco, fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec("BEGIN");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function registrarConfiguracao(db: Banco, versao: string, conteudoJson: string): void {
  db.prepare("INSERT OR IGNORE INTO configuracao_historico (versao, conteudo_json, registrado_em) VALUES (?, ?, ?)").run(
    versao,
    conteudoJson,
    agoraIso(),
  );
}

export const paraBool = (v: unknown): boolean => v === 1 || v === 1n;
export const deBool = (b: boolean): number => (b ? 1 : 0);
