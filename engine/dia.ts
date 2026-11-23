/**
 * Status do dia, saldo e regras do dia a dia (SPEC 4.4 e 6.2).
 */
import type { Parametros } from "./config";
import { type Data, diasEntre, somarDias } from "./datas";
import { ErroMotor, exigirNumeroFinito, exigirPositivo } from "./erros";
import { gastoTotal } from "./metaCalorica";

export type StatusDia = "confirmado" | "alterado" | "pendente" | "presumido";

export type ResultadoSaldo =
  | { contabilizado: true; gastoTotalReal: number; deficitRealizado: number; saldo: number; limitadoAZero: boolean }
  | { contabilizado: false; motivo: "alteracao_pendente" };

/**
 * SPEC 4.4:
 *   gasto total real = G real + t × ingestão
 *   déficit realizado = gasto total real − ingestão
 *   saldo = déficit realizado − D
 * Regras (SPEC 6.2): dia pendente não gera saldo; dia presumido nunca gera saldo positivo.
 * Para dia presumido, quem chama passa a ingestão do plano e o G com os treinos planejados.
 */
export function saldoDoDia(
  e: { status: StatusDia; gReal: number; ingestao: number; D: number },
  P: Parametros,
): ResultadoSaldo {
  if (e.status === "pendente") return { contabilizado: false, motivo: "alteracao_pendente" };
  exigirPositivo(e.gReal, "G real");
  exigirNumeroFinito(e.ingestao, "ingestão");
  if (e.ingestao < 0) throw new ErroMotor("ENTRADA_INVALIDA", "Ingestão não pode ser negativa.", { ingestao: e.ingestao });
  exigirNumeroFinito(e.D, "D");
  const total = gastoTotal(e.gReal, e.ingestao, P.tef);
  const deficitRealizado = total - e.ingestao;
  const bruto = deficitRealizado - e.D;
  const limitar = e.status === "presumido" && bruto > 0;
  return {
    contabilizado: true,
    gastoTotalReal: total,
    deficitRealizado,
    saldo: limitar ? 0 : bruto,
    limitadoAZero: limitar,
  };
}

/** Soma dos saldos contabilizados (dias pendentes ficam de fora). */
export function saldoAcumulado(resultados: ResultadoSaldo[]): number {
  return resultados.reduce((s, r) => (r.contabilizado ? s + r.saldo : s), 0);
}

/** SPEC 6.2 e 8: calibração usa apenas dias confirmados ou alterados. */
export function entraNaCalibracao(status: StatusDia): boolean {
  return status === "confirmado" || status === "alterado";
}

/** SPEC 6.2: dia pendente fica fora das médias. */
export function entraNasMedias(status: StatusDia): boolean {
  return status !== "pendente";
}

/** Último dia (inclusive) para detalhar uma alteração pendente: fim do dia seguinte. */
export function prazoDetalhamento(dataDoDia: Data, P: Parametros): Data {
  return somarDias(dataDoDia, P.prazoDetalhamentoDias);
}

/** Depois do prazo, o dia pendente aparece como "sem detalhes" (continua fora do saldo). */
export function prazoExpirado(dataDoDia: Data, hoje: Data, P: Parametros): boolean {
  return diasEntre(prazoDetalhamento(dataDoDia, P), hoje) > 0;
}

/** Quantos dias presumidos seguidos há no fim da lista (ordem cronológica). */
export function presumidosSeguidos(statusEmOrdem: StatusDia[]): number {
  let n = 0;
  for (let i = statusEmOrdem.length - 1; i >= 0 && statusEmOrdem[i] === "presumido"; i--) n++;
  return n;
}

/** SPEC 6.2: após N dias presumidos seguidos, o app pede uma confirmação. */
export function precisaPedirConfirmacao(statusEmOrdem: StatusDia[], P: Parametros): boolean {
  return presumidosSeguidos(statusEmOrdem) >= P.presumidosSeguidosParaConfirmacao;
}

/**
 * SPEC 6.2 e decisão fechada 16: ingestão abaixo da fração configurada do basal
 * exige confirmação explícita antes de fechar o dia.
 */
export function checarPlausibilidade(ingestao: number, tmb: number, P: Parametros) {
  exigirNumeroFinito(ingestao, "ingestão");
  exigirPositivo(tmb, "TMB");
  const limite = P.plausibilidadeFracaoBasal * tmb;
  return { requerConfirmacao: ingestao < limite, limite };
}
