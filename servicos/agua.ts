/**
 * Água do dia (decisão 102): a meta (EFSA, nos parâmetros), a garrafa da pessoa, quantas garrafas beber e onde
 * lembrar delas entre as refeições, e quantas ela já marcou como bebidas.
 */
import { PARAMETROS, type Parametros } from "../engine/config";
import { type Data, diaDaSemana, validarData } from "../engine/datas";
import { distribuirGarrafas, garrafasPorDia, metaDeAgua } from "../engine/agua";
import { ErroMotor } from "../engine/erros";
import type { Banco } from "../db/conexao";
import { obterPlanoAlimentar } from "../db/alimentacao";
import { tipoDoDia } from "../db/rotina";
import { obterPerfil } from "../db/usuarios";
import { gastoDaSemana } from "./semana";

function invalido(mensagem: string, detalhes: Record<string, unknown> = {}): never {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem, detalhes);
}

function garrafaSalva(db: Banco, usuarioId: number): number | null {
  const r = db.prepare("SELECT ml FROM agua_garrafa WHERE usuario_id = ?").get(usuarioId) as { ml: number } | undefined;
  return r?.ml ?? null;
}

function bebidasNoDia(db: Banco, usuarioId: number, data: Data): number {
  const r = db.prepare("SELECT garrafas FROM agua_dia WHERE usuario_id = ? AND data = ?").get(usuarioId, data) as { garrafas: number } | undefined;
  return r?.garrafas ?? 0;
}

/** Gasto previsto do dia (com os treinos planejados); null enquanto o cadastro não permite calcular. */
function gastoDoDia(db: Banco, usuarioId: number, data: Data, P: Parametros): number | null {
  try {
    return gastoDaSemana(db, usuarioId, data, P).gPorDia[diaDaSemana(data)] ?? null;
  } catch (e) {
    if (e instanceof ErroMotor) return null;
    throw e;
  }
}

export function aguaDoDia(db: Banco, usuarioId: number, data: Data, P: Parametros = PARAMETROS) {
  validarData(data);
  const metaMl = metaDeAgua(obterPerfil(db, usuarioId).sexo, gastoDoDia(db, usuarioId, data, P), P);
  const garrafaMl = garrafaSalva(db, usuarioId);
  if (garrafaMl === null) return { metaMl, garrafaMl: null, garrafas: null, bebidas: 0, porRefeicao: null };
  const garrafas = garrafasPorDia(metaMl, garrafaMl);
  const refeicoes = obterPlanoAlimentar(db, usuarioId, tipoDoDia(db, usuarioId, data) ?? "util").length;
  return { metaMl, garrafaMl, garrafas, bebidas: Math.min(bebidasNoDia(db, usuarioId, data), garrafas), porRefeicao: distribuirGarrafas(garrafas, refeicoes) };
}

/** Tamanho da garrafa (ou copo) da pessoa, em ml. */
export function salvarGarrafa(db: Banco, usuarioId: number, ml: unknown, hoje: Data, P: Parametros = PARAMETROS) {
  if (typeof ml !== "number" || !Number.isFinite(ml) || ml < P.aguaGarrafaMinMl || ml > P.aguaGarrafaMaxMl) {
    invalido(`Informe o tamanho da garrafa em ml (de ${P.aguaGarrafaMinMl} a ${P.aguaGarrafaMaxMl}).`, { ml });
  }
  db.prepare("INSERT INTO agua_garrafa (usuario_id, ml) VALUES (?, ?) ON CONFLICT(usuario_id) DO UPDATE SET ml = excluded.ml").run(usuarioId, Math.round(ml));
  return aguaDoDia(db, usuarioId, hoje, P);
}

/** Quantas garrafas a pessoa já bebeu no dia (marcar e desmarcar é só mudar o número). */
export function marcarAgua(db: Banco, usuarioId: number, data: unknown, garrafas: unknown, hoje: Data, P: Parametros = PARAMETROS) {
  const d = typeof data === "string" ? validarData(data) : hoje;
  if (d > hoje) invalido("Não dá para marcar um dia que ainda não chegou.");
  if (typeof garrafas !== "number" || !Number.isInteger(garrafas) || garrafas < 0) invalido("Número de garrafas inválido.", { garrafas });
  db.prepare("INSERT INTO agua_dia (usuario_id, data, garrafas) VALUES (?, ?, ?) ON CONFLICT(usuario_id, data) DO UPDATE SET garrafas = excluded.garrafas")
    .run(usuarioId, d, garrafas);
  return aguaDoDia(db, usuarioId, d, P);
}
