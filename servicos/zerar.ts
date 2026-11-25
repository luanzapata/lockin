/**
 * Começar do zero (decisão 83): apaga os dados da pessoa (cadastro, metas, dias, refeições, treinos, pesos, fotos
 * registradas, escolhas) para recomeçar o acompanhamento. Antes, guarda uma cópia do banco inteiro ao lado dele;
 * se a cópia falhar, nada é apagado. Exige a palavra "ZERAR" digitada, para não acontecer por engano.
 * Os arquivos de foto ficam na pasta (a cópia ainda aponta para eles). O histórico das versões de configuração
 * não é dado pessoal e fica.
 */
import { join } from "node:path";
import { ErroMotor } from "../engine/erros";
import type { Banco } from "../db/conexao";

/** Tabelas que não são apagadas: a pessoa (o id continua o mesmo) e o histórico das versões de configuração. */
const FICAM = new Set(["usuario", "configuracao_historico"]);

export const PALAVRA_DE_CONFIRMACAO = "ZERAR";

export function zerarDados(db: Banco, entrada: Record<string, unknown>, pastaCopias: string | null, hoje: string) {
  if (typeof entrada.confirmacao !== "string" || entrada.confirmacao.trim().toUpperCase() !== PALAVRA_DE_CONFIRMACAO) {
    throw new ErroMotor("ENTRADA_INVALIDA", `Para apagar, digite ${PALAVRA_DE_CONFIRMACAO}.`);
  }
  let copia: string | null = null;
  if (pastaCopias) {
    copia = join(pastaCopias, `copia-antes-de-zerar-${hoje}-${Date.now()}.sqlite`);
    db.prepare("VACUUM INTO ?").run(copia);
  }
  const tabelas = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[])
    .map((t) => t.name)
    .filter((t) => !FICAM.has(t));
  // As chaves estrangeiras ficam desligadas só durante a limpeza, para apagar tudo sem depender da ordem.
  db.exec("PRAGMA foreign_keys = OFF");
  try {
    db.exec("BEGIN");
    for (const t of tabelas) db.exec(`DELETE FROM "${t}"`);
    // Cada pessoa volta com um perfil vazio, como logo depois de criada (o cadastro recomeça da primeira etapa).
    const agora = new Date().toISOString();
    for (const { id } of db.prepare("SELECT id FROM usuario").all() as { id: number }[]) {
      db.prepare("INSERT INTO perfil (usuario_id, atualizado_em) VALUES (?, ?)").run(id, agora);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  } finally {
    db.exec("PRAGMA foreign_keys = ON");
  }
  return { apagadas: tabelas.length, copia };
}
