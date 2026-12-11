/**
 * Objetivo da pessoa (SPEC 3.2 e decisões 47 e 49): emagrecer, ou definir o corpo (manter o peso,
 * perder gordura e ganhar músculo, a recomposição). Ganhar massa (superávit) segue em aberto (item 10).
 *
 * Funções puras: faixa de peso saudável para a altura, meta de proteína por dia e a sugestão de objetivo
 * para quem não sabe escolher. Todos os limites vêm da configuração, com fonte (OMS e ISSN).
 */
import { imc } from "./basal";
import type { Parametros, Sexo } from "./config";
import { exigirPositivo, exigirSexo } from "./erros";

export type Objetivo = "emagrecer" | "recomposicao" | "ganhar";
export const OBJETIVOS: readonly Objetivo[] = ["emagrecer", "recomposicao", "ganhar"];

/** Faixa de peso com IMC saudável para a altura (OMS: de 18,5 até antes de 25). */
export function faixaPesoSaudavel(alturaCm: number, P: Parametros): { minKg: number; maxKg: number } {
  exigirPositivo(alturaCm, "altura");
  const m2 = (alturaCm / 100) ** 2;
  return { minKg: P.imcMinimoPesoAlvo * m2, maxKg: P.imcSobrepeso * m2 };
}

/**
 * Proteína por dia (ISSN 2017). Para emagrecer, a conta usa o menor entre o peso atual e o peso-alvo,
 * para não superestimar a necessidade de quem tem bastante gordura a perder.
 */
export function proteinaDiaria(
  e: { objetivo: Objetivo; pesoAtualKg: number; pesoAlvoKg: number; musculacao?: boolean },
  P: Parametros,
): { gramas: number; gPorKg: number; pesoBaseKg: number; musculacao: boolean } {
  exigirPositivo(e.pesoAtualKg, "peso atual");
  exigirPositivo(e.pesoAlvoKg, "peso-alvo");
  const doObjetivo = e.objetivo === "emagrecer" ? P.proteinaEmagrecerGPorKg : e.objetivo === "ganhar" ? P.proteinaGanharGPorKg : P.proteinaRecomposicaoGPorKg;
  // Decisão 112: com musculação na semana, o topo da faixa (2,2 g/kg), que nunca fica abaixo do valor do objetivo.
  const musculacao = e.musculacao === true;
  const gPorKg = musculacao ? Math.max(doObjetivo, P.proteinaComMusculacaoGPorKg) : doObjetivo;
  const pesoBaseKg = e.objetivo === "emagrecer" ? Math.min(e.pesoAtualKg, e.pesoAlvoKg) : e.pesoAtualKg;
  return { gramas: gPorKg * pesoBaseKg, gPorKg, pesoBaseKg, musculacao };
}

/**
 * Metas de gordura e de carboidrato do dia (decisão 95). Gordura: a fração da energia do parâmetro (OMS, até 30%).
 * Carboidrato: o que sobra da meta de calorias depois da proteína e da gordura (fatores de Atwater), nunca negativo.
 */
export function metasDeMacros(
  metaKcal: number,
  proteinaG: number,
  P: Parametros,
): { gorduraG: number; carboidratoG: number } {
  exigirPositivo(metaKcal, "meta de calorias");
  const gorduraG = (metaKcal * P.gorduraFracaoEnergia) / P.kcalPorGramaGordura;
  const sobra = metaKcal - proteinaG * P.kcalPorGramaProteina - gorduraG * P.kcalPorGramaGordura;
  return { gorduraG, carboidratoG: Math.max(sobra, 0) / P.kcalPorGramaCarboidrato };
}

export type MotivoSugestao = "imc_sobrepeso" | "cintura_risco" | "peso_saudavel";

/**
 * "Não sei qual é o meu objetivo": sugestão determinística, que a pessoa pode aceitar ou não.
 * IMC de sobrepeso (OMS) ou cintura de risco (OMS) → emagrecer; peso saudável → definir o corpo.
 */
export function sugerirObjetivo(
  e: { pesoKg: number; alturaCm: number; sexo: Sexo; cinturaCm: number | null },
  P: Parametros,
): { objetivo: Objetivo; motivos: MotivoSugestao[]; imc: number } {
  const valor = imc(e.pesoKg, e.alturaCm);
  const motivos: MotivoSugestao[] = [];
  if (valor >= P.imcSobrepeso) motivos.push("imc_sobrepeso");
  if (e.cinturaCm !== null) {
    exigirPositivo(e.cinturaCm, "cintura");
    exigirSexo(e.sexo);
    const limite = e.sexo === "masculino" ? P.cinturaRiscoMasculino : P.cinturaRiscoFeminino;
    if (e.cinturaCm >= limite) motivos.push("cintura_risco");
  }
  if (motivos.length > 0) return { objetivo: "emagrecer", motivos, imc: valor };
  return { objetivo: "recomposicao", motivos: ["peso_saudavel"], imc: valor };
}

/**
 * Progresso até o peso-alvo (decisão 53, painel): quanto já foi desde o início do acompanhamento e quanto falta,
 * pelo peso tendência. A fração fica entre 0 e 1 (peso subindo conta como zero; passar do alvo, como 1).
 */
export function progressoDaMeta(e: { pesoInicialKg: number; pesoAtualKg: number; pesoAlvoKg: number; ganhar?: boolean }) {
  exigirPositivo(e.pesoInicialKg, "peso inicial");
  exigirPositivo(e.pesoAtualKg, "peso atual");
  exigirPositivo(e.pesoAlvoKg, "peso-alvo");
  // Ganhar massa (decisão 111): o caminho é para cima.
  const s = e.ganhar ? -1 : 1;
  const totalKg = Math.max(s * (e.pesoInicialKg - e.pesoAlvoKg), 0);
  const feitoKg = s * (e.pesoInicialKg - e.pesoAtualKg);
  const faltaKg = Math.max(s * (e.pesoAtualKg - e.pesoAlvoKg), 0);
  const fracao = totalKg === 0 ? 1 : Math.min(Math.max(feitoKg / totalKg, 0), 1);
  return { totalKg, feitoKg, faltaKg, fracao };
}
