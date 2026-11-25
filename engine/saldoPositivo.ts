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
    throw new ErroMotor("CONSUMO_ACIMA_DO_LIMITE", `Dá para usar até ${Math.floor(maximo)} kcal da margem.`, { consumo: e.consumoKcal, maximo });
  }
  return (e.saldo - e.consumoKcal) / e.D;
}

/**
 * Decisão 81: o saldo da semana que vai para a decisão (deslize ou saldo positivo). A margem que a pessoa liberou
 * na semana anterior ("usar parte da margem") cobre o que foi comido a mais, até o valor liberado: não vira deslize.
 * A margem só desconta dívida; nunca cria saldo positivo.
 */
export function saldoParaDecisao(saldoSemana: number, margemLiberadaKcal: number): number {
  exigirNumeroFinito(saldoSemana, "saldo da semana");
  exigirNumeroFinito(margemLiberadaKcal, "margem liberada");
  if (margemLiberadaKcal < 0) throw new ErroMotor("ENTRADA_INVALIDA", "Margem liberada negativa.", { margemLiberadaKcal });
  if (saldoSemana >= 0) return saldoSemana;
  return Math.min(saldoSemana + margemLiberadaKcal, 0);
}
