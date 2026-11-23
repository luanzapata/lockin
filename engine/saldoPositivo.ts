/**
 * Saldo positivo semanal (SPEC 6.5).
 *
 * Manter o plano: a meta chega X dias mais perto, X = saldo ÷ D.
 * Usar parte da margem: no máximo a fração configurada do saldo (padrão 50%).
 * Padrão: o saldo adianta a meta; liberar calorias é escolha explícita do usuário.
 */
import type { Parametros } from "./config";
import { ErroMotor, exigirNumeroFinito, exigirPositivo } from "./erros";

export function opcoesSaldoPositivo(e: { saldo: number; D: number }, P: Parametros) {
  exigirPositivo(e.saldo, "saldo");
  exigirPositivo(e.D, "D");
  return {
    padrao: "manter" as const,
    manter: { diasMaisPerto: e.saldo / e.D },
    usarMargem: { maximoConsumoKcal: P.fracaoMaximaMargemConsumo * e.saldo },
  };
}

/** Dias de adiantamento que sobram depois de consumir parte da margem. */
export function diasMaisPertoAposConsumo(e: { saldo: number; D: number; consumoKcal: number }, P: Parametros): number {
  exigirPositivo(e.saldo, "saldo");
  exigirPositivo(e.D, "D");
  exigirNumeroFinito(e.consumoKcal, "consumo");
  const maximo = P.fracaoMaximaMargemConsumo * e.saldo;
  if (e.consumoKcal < 0 || e.consumoKcal > maximo) {
    throw new ErroMotor("CONSUMO_ACIMA_DO_LIMITE", "Consumo fora do limite da margem.", { consumo: e.consumoKcal, maximo });
  }
  return (e.saldo - e.consumoKcal) / e.D;
}
