/**
 * Deslize: saldo acumulado negativo (SPEC 6.4).
 *
 * A) Estender a data: nova data = data-alvo + dívida ÷ D (dias arredondados para cima). D não muda.
 * B) Redistribuir: novo D = D + dívida ÷ dias restantes.
 *
 * Recomendação:
 * - B é bloqueada se resultar em vermelho (regra inviolável: nunca levar ao vermelho).
 * - Recomenda B só quando: situação atual verde, B verde, aumento ≤ limite configurado
 *   e os deslizes não estão se repetindo.
 * - Nos demais casos recomenda A (inclui: já no amarelo, B no amarelo, deslizes repetidos,
 *   aumento acima do limite).
 * - Se a própria situação atual (A) já estiver vermelha, não há recomendação automática:
 *   a meta precisa ser refeita com uma data mais distante (SPEC 5).
 */
import type { Parametros, Sexo } from "./config";
import { type Data, diasEntre, somarDias } from "./datas";
import { exigirPositivo } from "./erros";
import { type ResultadoSemaforo, avaliarSemaforoPorDeficit } from "./semaforo";

export interface OpcaoDeslize {
  tipo: "estender" | "redistribuir";
  D: number;
  dataAlvo: Data;
  aumentoDiarioKcal: number;
  diasExtras: number;
  semaforo: ResultadoSemaforo;
  bloqueada: boolean;
  motivoBloqueio?: "levaria_ao_vermelho" | "sem_dias_restantes";
}

export type MotivoRecomendacao =
  | "redistribuir_pequeno_e_verde"
  | "ja_no_amarelo"
  | "redistribuir_levaria_ao_amarelo"
  | "redistribuir_bloqueado"
  | "deslizes_repetidos"
  | "aumento_acima_do_limite"
  | "meta_atual_no_vermelho";

export interface ResultadoDeslize {
  divida: number;
  estender: OpcaoDeslize;
  redistribuir: OpcaoDeslize;
  recomendada: "estender" | "redistribuir" | null;
  motivo: MotivoRecomendacao;
  deslizesRepetidos: boolean;
}

/** Quantos deslizes ocorreram na janela configurada que termina hoje (inclusive). */
export function contarDeslizesRecentes(datasDeslizes: Data[], hoje: Data, P: Parametros): number {
  return datasDeslizes.filter((d) => {
    const atras = diasEntre(d, hoje);
    return atras >= 0 && atras < P.deslizesRepetidosJanelaDias;
  }).length;
}

export function opcoesDeslize(
  e: {
    /** Dívida = valor absoluto do saldo acumulado negativo (kcal). */
    divida: number;
    D: number;
    /** Gasto médio previsto da semana, sem TEF. */
    G: number;
    pesoTendencia: number;
    sexo: Sexo;
    hoje: Data;
    dataAlvo: Data;
    /** Datas dos deslizes recentes, incluindo o atual. */
    datasDeslizes: Data[];
  },
  P: Parametros,
): ResultadoDeslize {
  exigirPositivo(e.divida, "dívida");
  exigirPositivo(e.D, "D");
  const base = { G: e.G, pesoTendencia: e.pesoTendencia, sexo: e.sexo };

  const diasExtras = Math.ceil(e.divida / e.D);
  const semA = avaliarSemaforoPorDeficit({ ...base, D: e.D }, P);
  const estender: OpcaoDeslize = {
    tipo: "estender",
    D: e.D,
    dataAlvo: somarDias(e.dataAlvo, diasExtras),
    aumentoDiarioKcal: 0,
    diasExtras,
    semaforo: semA,
    bloqueada: false,
  };

  const diasRestantes = diasEntre(e.hoje, e.dataAlvo);
  let redistribuir: OpcaoDeslize;
  if (diasRestantes <= 0) {
    redistribuir = {
      tipo: "redistribuir", D: e.D, dataAlvo: e.dataAlvo, aumentoDiarioKcal: 0, diasExtras: 0,
      semaforo: semA, bloqueada: true, motivoBloqueio: "sem_dias_restantes",
    };
  } else {
    const aumento = e.divida / diasRestantes;
    const novoD = e.D + aumento;
    const semB = avaliarSemaforoPorDeficit({ ...base, D: novoD }, P);
    const vermelho = semB.cor === "vermelho";
    redistribuir = {
      tipo: "redistribuir", D: novoD, dataAlvo: e.dataAlvo, aumentoDiarioKcal: aumento, diasExtras: 0,
      semaforo: semB, bloqueada: vermelho,
      ...(vermelho ? { motivoBloqueio: "levaria_ao_vermelho" as const } : {}),
    };
  }

  const repetidos = contarDeslizesRecentes(e.datasDeslizes, e.hoje, P) >= P.deslizesRepetidosQuantidade;
  const r = (recomendada: ResultadoDeslize["recomendada"], motivo: MotivoRecomendacao): ResultadoDeslize => ({
    divida: e.divida, estender, redistribuir, recomendada, motivo, deslizesRepetidos: repetidos,
  });

  if (semA.cor === "vermelho") return r(null, "meta_atual_no_vermelho");
  if (semA.cor === "amarelo") return r("estender", "ja_no_amarelo");
  if (redistribuir.bloqueada) return r("estender", "redistribuir_bloqueado");
  if (redistribuir.semaforo.cor === "amarelo") return r("estender", "redistribuir_levaria_ao_amarelo");
  if (repetidos) return r("estender", "deslizes_repetidos");
  if (redistribuir.aumentoDiarioKcal > P.redistribuicaoAumentoMaximoKcal) return r("estender", "aumento_acima_do_limite");
  return r("redistribuir", "redistribuir_pequeno_e_verde");
}
