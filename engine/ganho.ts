/**
 * Ganho de massa (decisão 111, item em aberto 10): comer acima do gasto, junto com o treino de força.
 *
 * Regras de Iraki J et al., Nutrition Recommendations for Bodybuilders in the Off-Season (Sports, 2019):
 * - comer de ~10% a ~20% acima da manutenção (o que mantém o peso);
 * - ganhar de ~0,25% a ~0,5% do peso por semana; quem treina há mais tempo fica no limite de baixo.
 *
 * O app oferece só esses dois ritmos (o de baixo e o de cima da faixa), então nenhuma proposta passa do recomendado.
 * A meta do dia é a manutenção × (1 + superávit). Na fórmula do motor, Meta = (G − D) ÷ (1 − t), isso dá
 * D = −superávit × G: um "déficit" negativo. A data de chegada é estimada pelo ritmo, e o peso real corrige depois.
 *
 * O peso de chegada não pode passar para a obesidade (IMC 30, OMS): fica no vermelho e não é salvo. Entre o
 * sobrepeso (IMC 25) e 30, fica no amarelo: com treino, parte do peso pode ser músculo, e a cintura ajuda a conferir.
 */
import { imc } from "./basal";
import type { Parametros } from "./config";
import { type Data, somarDias } from "./datas";
import type { PlanoDeficit } from "./deficit";
import { ErroMotor, exigirPositivo } from "./erros";
import type { Cor } from "./semaforo";

export type RitmoGanho = "devagar" | "rapido";

export interface OpcaoGanho {
  codigo: RitmoGanho;
  /** Ganho esperado, em % do peso por semana. */
  ritmoPctSemana: number;
  /** Quanto comer acima da manutenção (fração: 0,1 = 10%). */
  superavitFracao: number;
}

/** Os dois ritmos de ganho, do mais conservador para o mais rápido. */
export function opcoesDeGanho(P: Parametros): OpcaoGanho[] {
  return [
    { codigo: "devagar", ritmoPctSemana: P.ganhoRitmoDevagarPctSemana, superavitFracao: P.ganhoSuperavitDevagarFracao },
    { codigo: "rapido", ritmoPctSemana: P.ganhoRitmoRapidoPctSemana, superavitFracao: P.ganhoSuperavitRapidoFracao },
  ];
}

/** A opção de um ritmo salvo (em % do peso por semana). Outro valor não é aceito: o app só propõe os dois. */
export function opcaoDoRitmo(ritmoPctSemana: number, P: Parametros): OpcaoGanho {
  const o = opcoesDeGanho(P).find((x) => Math.abs(x.ritmoPctSemana - ritmoPctSemana) < 1e-9);
  if (!o) throw new ErroMotor("ENTRADA_INVALIDA", "Escolha um dos ritmos de ganho do app.", { ritmoPctSemana });
  return o;
}

export interface PlanoGanho extends PlanoDeficit {
  /** Quilos a ganhar até o peso de chegada (0 quando já chegou). */
  kgAGanhar: number;
  /**
   * `kcalAMais`: quanto a meta do dia fica acima da que mantém o peso (−D ÷ (1 − t)); null sem a rotina.
   * É maior que −D porque a digestão (TEF) também gasta parte do que se come a mais.
   */
  ganho: OpcaoGanho & { kgSemana: number; kcalAMais: number | null };
}

/**
 * Plano de ganho: superávit pela manutenção e data de chegada pelo ritmo (arredondada para cima, em dias).
 * `G`: gasto previsto do dia sem TEF; null enquanto a rotina não foi preenchida (o superávit fica 0 até lá).
 * Já no peso de chegada (ou acima), o plano é de manutenção: sem superávit.
 */
export function planoDeGanho(
  e: { pesoTendencia: number; pesoAlvo: number; hoje: Data; ritmoPctSemana: number; G: number | null },
  P: Parametros,
): PlanoGanho {
  exigirPositivo(e.pesoTendencia, "peso tendência");
  exigirPositivo(e.pesoAlvo, "peso de chegada");
  const opcao = opcaoDoRitmo(e.ritmoPctSemana, P);
  const kgSemana = (opcao.ritmoPctSemana / 100) * e.pesoTendencia;
  const base = { kgAPerder: 0, ritmoKgSemana: 0, ritmoPercentualSemana: 0 };
  const kg = e.pesoAlvo - e.pesoTendencia;
  if (kg <= 0) return { ...base, ganho: { ...opcao, kgSemana, kcalAMais: 0 }, kgAGanhar: 0, D: 0, dataAlvo: e.hoje, diasRestantes: 0, metaAtingida: true };
  if (e.G !== null) exigirPositivo(e.G, "G");
  const dias = Math.ceil((kg / kgSemana) * 7);
  const D = e.G === null ? 0 : -opcao.superavitFracao * e.G;
  return {
    ...base,
    ganho: { ...opcao, kgSemana, kcalAMais: e.G === null ? null : -D / (1 - P.tef) },
    kgAGanhar: kg,
    D,
    dataAlvo: somarDias(e.hoje, dias),
    diasRestantes: dias,
    metaAtingida: false,
  };
}

export type MotivoGanho = "alvo_sobrepeso" | "alvo_obesidade";

/**
 * Cor do peso de chegada do ganho de massa: verde até antes do sobrepeso (IMC 25), amarelo até antes da
 * obesidade (IMC 30) e vermelho a partir daí (não é salvo).
 */
export function corDoPesoDeChegada(pesoAlvoKg: number, alturaCm: number, P: Parametros): { cor: Cor; motivos: MotivoGanho[]; imc: number } {
  const valor = imc(pesoAlvoKg, alturaCm);
  if (valor >= P.imcObesidade) return { cor: "vermelho", motivos: ["alvo_obesidade"], imc: valor };
  if (valor >= P.imcSobrepeso) return { cor: "amarelo", motivos: ["alvo_sobrepeso"], imc: valor };
  return { cor: "verde", motivos: [], imc: valor };
}

/** Maior peso de chegada aceito para a altura (antes do IMC de obesidade), para a tela sugerir. */
export function pesoMaximoDeChegada(alturaCm: number, P: Parametros): number {
  exigirPositivo(alturaCm, "altura");
  return P.imcObesidade * (alturaCm / 100) ** 2;
}
