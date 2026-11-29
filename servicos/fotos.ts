/**
 * Fotos de referência do objetivo (decisão 47): a foto de hoje e a foto de onde a pessoa quer chegar.
 * Ficam só neste computador, numa pasta ao lado do banco (fora do git); nada é enviado para fora.
 * Não há análise por IA: a foto é só uma referência visual para a própria pessoa.
 * A tela reduz a foto antes de enviar; aqui só se aceita JPEG.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { validarData } from "../engine/datas";
import { ErroMotor } from "../engine/erros";
import { type Banco, agoraIso } from "../db/conexao";

export type TipoFoto = "atual" | "objetivo";

/** Limite técnico do arquivo depois de reduzido pela tela (não é regra de saúde). */
export const LIMITE_BYTES = 600_000;
export const PREFIXO = "data:image/jpeg;base64,";

export interface Foto {
  id: number;
  tipo: TipoFoto;
  data: string;
}

function invalido(mensagem: string): never {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem);
}

export function salvarFoto(db: Banco, usuarioId: number, pasta: string, tipo: unknown, dataUrl: unknown, hoje: string): Foto {
  if (tipo !== "atual" && tipo !== "objetivo") invalido("Tipo de foto inválido.");
  validarData(hoje);
  if (typeof dataUrl !== "string" || !dataUrl.startsWith(PREFIXO)) invalido("Envie a foto em JPEG.");
  const bytes = Buffer.from(dataUrl.slice(PREFIXO.length), "base64");
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) invalido("O arquivo não é uma foto JPEG.");
  if (bytes.length > LIMITE_BYTES) invalido("A foto ficou grande demais. Tente outra foto.");

  mkdirSync(pasta, { recursive: true });
  // A foto do objetivo é uma só: a nova substitui a anterior. As de hoje ficam como histórico.
  if (tipo === "objetivo") for (const f of listarFotos(db, usuarioId).filter((x) => x.tipo === "objetivo")) removerFoto(db, usuarioId, pasta, f.id);
  const arquivo = `${tipo}-${hoje}-${Date.now()}.jpg`;
  writeFileSync(join(pasta, arquivo), bytes);
  const id = Number(
    db.prepare("INSERT INTO foto (usuario_id, tipo, data, arquivo, criado_em) VALUES (?, ?, ?, ?, ?)").run(usuarioId, tipo, hoje, arquivo, agoraIso())
      .lastInsertRowid,
  );
  return { id, tipo, data: hoje };
}

export function listarFotos(db: Banco, usuarioId: number): Foto[] {
  return db.prepare("SELECT id, tipo, data FROM foto WHERE usuario_id = ? ORDER BY data, id").all(usuarioId) as unknown as Foto[];
}

/** Caminho do arquivo de uma foto do usuário, ou null. Só devolve arquivos dentro da pasta de fotos. */
export function caminhoDaFoto(db: Banco, usuarioId: number, pasta: string, id: number): string | null {
  const l = db.prepare("SELECT arquivo FROM foto WHERE id = ? AND usuario_id = ?").get(id, usuarioId) as { arquivo: string } | undefined;
  if (!l) return null;
  const base = resolve(pasta);
  const caminho = resolve(base, l.arquivo);
  return caminho.startsWith(base + sep) ? caminho : null;
}

export function removerFoto(db: Banco, usuarioId: number, pasta: string, id: unknown): void {
  if (typeof id !== "number" || !Number.isInteger(id)) invalido("Foto inválida.");
  const caminho = caminhoDaFoto(db, usuarioId, pasta, id);
  db.prepare("DELETE FROM foto WHERE id = ? AND usuario_id = ?").run(id, usuarioId);
  if (caminho) rmSync(caminho, { force: true });
}
