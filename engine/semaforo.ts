/**
 * Semáforo de segurança (SPEC 5).
 *
 * Verde: ritmo até o limite verde/amarelo (inclusive).
 * Amarelo: acima disso até o limite amarelo/vermelho (inclusive).
 * Vermelho: acima do limite amarelo/vermelho, OU meta calórica abaixo do piso,
 *           OU déficit acima da fração máxima do gasto total com TEF (decisão fechada 11).
 */
import type { Parametros, Sexo } from "./config";
import { exigirNumeroFinito, exigirPositivo, exigirSexo } from "./erros";
import { gastoTotal, metaCalorica, metaMinimaSegura } from "./metaCalorica";
import { ritmoPercentualDeDeficit } from "./deficit";

export type Cor = "verde" | "amarelo" | "vermelho";

export type MotivoSemaforo =
  | "ritmo_agressivo" | "ritmo_acima_do_limite" | "abaixo_do_piso" | "deficit_acima_do_limite"
  // Ganho de massa (decisão 111): peso de chegada no sobrepeso (amarelo) ou na obesidade (vermelho).
  | "alvo_sobrepeso" | "alvo_obesidade"
  // Decisão 130: a data da meta chegou e o peso ainda não.
  | "data_passou";

export interface ResultadoSemaforo {
  cor: Cor;
  motivos: MotivoSemaforo[];
  metaCalorica: number;
  piso: number;
  gastoTotalNaMeta: number;
  deficitMaximo: number;
  ritmoPercentualSemana: number;
}

const ORDEM: Record<Cor, number> = { verde: 0, amarelo: 1, vermelho: 2 };

export function corMaisGrave(a: Cor, b: Cor): Cor {
  return ORDEM[a] >= ORDEM[b] ? a : b;
}

/**
 * Só o critério de ritmo. Usado enquanto o gasto (G) ainda não é conhecido, por exemplo
 * no cadastro da meta antes da rotina: o semáforo completo vem depois.
 */
export function corPorRitmo(ritmoPercentualSemana: number, P: Parametros): { cor: Cor; motivos: MotivoSemaforo[] } {
  exigirNumeroFinito(ritmoPercentualSemana, "ritmo");
  if (ritmoPercentualSemana > P.semaforoLimiteAmareloVermelho) return { cor: "vermelho", motivos: ["ritmo_acima_do_limite"] };
  if (ritmoPercentualSemana > P.semaforoLimiteVerdeAmarelo) return { cor: "amarelo", motivos: ["ritmo_agressivo"] };
  return { cor: "verde", motivos: [] };
}

export function avaliarSemaforo(
  e: { ritmoPercentualSemana: number; G: number; D: number; sexo: Sexo },
  P: Parametros,
): ResultadoSemaforo {
  exigirPositivo(e.G, "G");
  exigirNumeroFinito(e.D, "D");
  exigirSexo(e.sexo);
  const porRitmo = corPorRitmo(e.ritmoPercentualSemana, P);
  const motivos: MotivoSemaforo[] = [...porRitmo.motivos];
  let cor: Cor = porRitmo.cor;

  const meta = metaCalorica(e.G, e.D, P.tef);
  const piso = e.sexo === "masculino" ? P.pisoCaloricoMasculino : P.pisoCaloricoFeminino;
  if (meta < piso) {
    cor = "vermelho";
    motivos.push("abaixo_do_piso");
  }

  const total = gastoTotal(e.G, meta, P.tef);
  const deficitMaximo = P.deficitMaximoFracaoGastoTotal * total;
  if (e.D > deficitMaximo) {
    cor = "vermelho";
    motivos.push("deficit_acima_do_limite");
  }

  return {
    cor,
    motivos,
    metaCalorica: meta,
    piso,
    gastoTotalNaMeta: total,
    deficitMaximo,
    ritmoPercentualSemana: e.ritmoPercentualSemana,
  };
}

/** Atalho: avalia o semáforo a partir de um déficit D, derivando o ritmo pelo peso tendência. */
export function avaliarSemaforoPorDeficit(
  e: { D: number; G: number; pesoTendencia: number; sexo: Sexo },
  P: Parametros,
): ResultadoSemaforo {
  return avaliarSemaforo(
    { ritmoPercentualSemana: ritmoPercentualDeDeficit(e.D, e.pesoTendencia, P), G: e.G, D: e.D, sexo: e.sexo },
    P,
  );
}

/**
 * Decisão 130: o maior déficit diário (kcal inteiras) que não deixa o semáforo vermelho, pelos três critérios da
 * SPEC 5 (ritmo, piso de calorias e fração máxima do gasto total). Zero quando nem um déficit pequeno é seguro.
 */
export function deficitMaximoSeguro(e: { G: number; pesoTendencia: number; sexo: Sexo }, P: Parametros): number {
  exigirPositivo(e.G, "G");
  exigirPositivo(e.pesoTendencia, "peso tendência");
  exigirSexo(e.sexo);
  const piso = e.sexo === "masculino" ? P.pisoCaloricoMasculino : P.pisoCaloricoFeminino;
  const porRitmo = ((P.semaforoLimiteAmareloVermelho / 100) * e.pesoTendencia * P.kcalPorKgGordura) / 7;
  const porCalorias = e.G - Math.max(piso, metaMinimaSegura(e.G, P)) * (1 - P.tef);
  return Math.max(Math.floor(Math.min(porRitmo, porCalorias)), 0);
}
