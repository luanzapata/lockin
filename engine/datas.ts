/**
 * Datas do motor são strings "AAAA-MM-DD" (dia local do usuário, já resolvido pelo fuso
 * na camada do app). Internamente as contas usam UTC para não sofrer com horário de verão.
 */
import { ErroMotor } from "./erros";

export type Data = string;

const MS_POR_DIA = 86_400_000;
const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;

function paraMs(data: Data): number {
  const m = FORMATO.exec(data);
  if (!m) throw new ErroMotor("DATA_INVALIDA", `Data inválida: "${data}". Use AAAA-MM-DD.`, { data });
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  const ms = Date.UTC(ano, mes - 1, dia);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    throw new ErroMotor("DATA_INVALIDA", `Data inexistente: "${data}".`, { data });
  }
  return ms;
}

function deMs(ms: number): Data {
  return new Date(ms).toISOString().slice(0, 10);
}

export function validarData(data: Data): Data {
  paraMs(data);
  return data;
}

/** A data (AAAA-MM-DD) de um instante no fuso informado. */
export function dataNoFuso(fuso: string, instante: Date): Data {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(instante);
}

/** Número de dias de `de` até `ate` (positivo se `ate` for depois). */
export function diasEntre(de: Data, ate: Data): number {
  return Math.round((paraMs(ate) - paraMs(de)) / MS_POR_DIA);
}

export function somarDias(data: Data, dias: number): Data {
  if (!Number.isInteger(dias)) {
    throw new ErroMotor("ENTRADA_INVALIDA", `Quantidade de dias deve ser inteira (recebido: ${dias}).`, { dias });
  }
  return deMs(paraMs(data) + dias * MS_POR_DIA);
}

/** 0 = segunda-feira ... 6 = domingo (semana começa na segunda: decisão fechada 10). */
export function diaDaSemana(data: Data): number {
  return (new Date(paraMs(data)).getUTCDay() + 6) % 7;
}

/** Segunda-feira da semana que contém `data`. */
export function inicioDaSemana(data: Data): Data {
  return somarDias(data, -diaDaSemana(data));
}

/** Idade em anos completos na data de referência (SPEC 3.1: idade se atualiza sozinha). */
export function idadeEmAnos(nascimento: Data, referencia: Data): number {
  paraMs(nascimento);
  paraMs(referencia);
  const [an, mn, dn] = nascimento.split("-").map(Number) as [number, number, number];
  const [ar, mr, dr] = referencia.split("-").map(Number) as [number, number, number];
  let idade = ar - an;
  if (mr < mn || (mr === mn && dr < dn)) idade -= 1;
  if (idade < 0) {
    throw new ErroMotor("DATA_INVALIDA", "Data de nascimento depois da data de referência.", { nascimento, referencia });
  }
  return idade;
}
