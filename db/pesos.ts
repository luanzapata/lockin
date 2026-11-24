/** Registros de peso (SPEC 3.1 e 4.7). Sempre em kg; um registro por dia (registrar de novo substitui). */
import { validarData } from "../engine/datas";
import type { RegistroPeso } from "../engine/peso";
import { type Banco, agoraIso } from "./conexao";

export function registrarPeso(db: Banco, usuarioId: number, data: string, kg: number): void {
  validarData(data);
  db.prepare(
    `INSERT INTO registro_peso (usuario_id, data, kg, registrado_em) VALUES (?, ?, ?, ?)
     ON CONFLICT (usuario_id, data) DO UPDATE SET kg = excluded.kg, registrado_em = excluded.registrado_em`,
  ).run(usuarioId, data, kg, agoraIso());
}

export function removerPeso(db: Banco, usuarioId: number, data: string): void {
  db.prepare("DELETE FROM registro_peso WHERE usuario_id = ? AND data = ?").run(usuarioId, data);
}

/** Registros em ordem de data, opcionalmente até uma data (inclusive). */
export function listarPesos(db: Banco, usuarioId: number, ate?: string): RegistroPeso[] {
  const sql = ate
    ? "SELECT data, kg FROM registro_peso WHERE usuario_id = ? AND data <= ? ORDER BY data"
    : "SELECT data, kg FROM registro_peso WHERE usuario_id = ? ORDER BY data";
  const linhas = (ate ? db.prepare(sql).all(usuarioId, ate) : db.prepare(sql).all(usuarioId)) as { data: string; kg: number }[];
  return linhas.map((l) => ({ data: l.data, kg: l.kg }));
}
