/**
 * O mesmo banco do PC, dentro do celular (decisão 106): imita a parte do `node:sqlite` (DatabaseSync) que o app usa
 * — prepare().get/all/run, exec, close e isTransaction — sobre o SQLite em WebAssembly (sql.js). Assim db/, servicos/
 * e o motor rodam sem mudança. O banco fica na memória; quem usa salva os bytes (exportar) no próprio aparelho.
 */
import type { Database as BancoSqlJs, SqlJsStatic, SqlValue, Statement } from "sql.js";

type Parametro = SqlValue | boolean | bigint | undefined;

let sqlJs: SqlJsStatic | null = null;
let bytesIniciais: Uint8Array | null = null;

/** Prepara o sql.js e os bytes salvos (ou null, para um banco novo) antes de abrir o banco. */
export function definirSqlJs(SQL: SqlJsStatic, bytes: Uint8Array | null): void {
  sqlJs = SQL;
  bytesIniciais = bytes;
}

const converter = (v: Parametro): SqlValue => {
  if (v === undefined) throw new TypeError("Valor indefinido enviado ao banco.");
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "bigint") return Number(v);
  return v;
};

class Consulta {
  constructor(private readonly banco: DatabaseSync, private readonly sql: string) {}

  private executar<T>(params: Parametro[], fn: (st: Statement) => T): T {
    const st = this.banco.statement(this.sql);
    try {
      st.bind(params.map(converter));
      return fn(st);
    } finally {
      st.reset();
    }
  }

  get(...params: Parametro[]): Record<string, SqlValue> | undefined {
    return this.executar(params, (st) => (st.step() ? st.getAsObject() : undefined));
  }

  all(...params: Parametro[]): Record<string, SqlValue>[] {
    return this.executar(params, (st) => {
      const linhas: Record<string, SqlValue>[] = [];
      while (st.step()) linhas.push(st.getAsObject());
      return linhas;
    });
  }

  run(...params: Parametro[]): { changes: number; lastInsertRowid: number } {
    this.executar(params, (st) => {
      while (st.step()) { /* consome a instrução */ }
    });
    return this.banco.resultadoDaEscrita();
  }
}

export class DatabaseSync {
  private readonly db: BancoSqlJs;
  /** Instruções já preparadas, reaproveitadas (o sql.js guarda cada uma na memória do WebAssembly). */
  private cache = new Map<string, Statement>();
  private emTransacao = false;

  constructor(_caminho?: string) {
    if (!sqlJs) throw new Error("O banco do celular ainda não foi preparado (definirSqlJs).");
    this.db = bytesIniciais ? new sqlJs.Database(bytesIniciais) : new sqlJs.Database();
  }

  get isTransaction(): boolean {
    return this.emTransacao;
  }

  /** Uso interno da Consulta. */
  statement(sql: string): Statement {
    let st = this.cache.get(sql);
    if (!st) {
      st = this.db.prepare(sql);
      this.cache.set(sql, st);
    }
    return st;
  }

  /** Uso interno da Consulta: o que a última escrita mudou. */
  resultadoDaEscrita(): { changes: number; lastInsertRowid: number } {
    const id = this.db.exec("SELECT last_insert_rowid()")[0]?.values[0]?.[0];
    return { changes: this.db.getRowsModified(), lastInsertRowid: Number(id ?? 0) };
  }

  prepare(sql: string): Consulta {
    return new Consulta(this, sql);
  }

  exec(sql: string): void {
    const comando = sql.trim().toUpperCase();
    this.db.exec(sql);
    if (comando.startsWith("BEGIN")) this.emTransacao = true;
    else if (comando.startsWith("COMMIT") || comando.startsWith("ROLLBACK") || comando.startsWith("END")) this.emTransacao = false;
  }

  /** Bytes do banco inteiro, para guardar no aparelho ou exportar. */
  exportar(): Uint8Array {
    // O sql.js libera as instruções preparadas ao exportar: o cache recomeça.
    this.cache.clear();
    const bytes = this.db.export();
    // Exportar desliga as chaves estrangeiras na conexão; liga de novo, como o app espera.
    this.db.exec("PRAGMA foreign_keys = ON;");
    return bytes;
  }

  close(): void {
    for (const st of this.cache.values()) st.free();
    this.cache.clear();
    this.db.close();
  }
}
