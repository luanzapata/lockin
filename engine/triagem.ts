/**
 * Triagem de saúde (SPEC 3.6). Em qualquer um destes casos o plano de déficit não é gerado
 * automaticamente e o app explica que é necessário acompanhamento profissional.
 */
import type { Parametros } from "./config";

export interface RespostasTriagem {
  idade: number;
  gravidezOuAmamentacao: boolean;
  historicoTranstornoAlimentar: boolean;
  condicaoQueExigeAcompanhamento: boolean;
}

export type MotivoTriagem = "menor_de_idade" | "gravidez_ou_amamentacao" | "transtorno_alimentar" | "condicao_de_saude";

export function avaliarTriagem(r: RespostasTriagem, P: Parametros) {
  const motivos: MotivoTriagem[] = [];
  if (!(r.idade >= P.idadeMinima)) motivos.push("menor_de_idade");
  if (r.gravidezOuAmamentacao) motivos.push("gravidez_ou_amamentacao");
  if (r.historicoTranstornoAlimentar) motivos.push("transtorno_alimentar");
  if (r.condicaoQueExigeAcompanhamento) motivos.push("condicao_de_saude");
  return { liberado: motivos.length === 0, motivos };
}
