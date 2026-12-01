/**
 * Fluxos do dia a dia (SPEC 6): "algo mudou", "segui o plano", detalhar a alteração e fechar o dia.
 *
 * Ingestão do dia:
 * - confirmado e presumido: total do plano alimentar do tipo do dia;
 * - alterado: plano − refeições do plano que foram substituídas + refeições registradas.
 * Treinos do dia (decisão 120): os que a pessoa marcou (feito, trocado, extra). Sem resposta e sem ajustes, o dia
 * fica com a média dos treinos da semana (o gasto previsto do dia).
 */
import { CATALOGO, type Catalogo, PARAMETROS, type Parametros } from "../engine/config";
import { type Data, diaDaSemana, diasEntre, somarDias } from "../engine/datas";
import { type StatusDia, checarPlausibilidade, precisaPedirConfirmacao, prazoExpirado, saldoDoDia } from "../engine/dia";
import { deficitFeito } from "../engine/resumo";
import { ErroMotor } from "../engine/erros";
import { type Treino, gastoDoDia } from "../engine/gasto";
import { listarRefeicoes, obterPlanoAlimentar } from "../db/alimentacao";
import type { Banco } from "../db/conexao";
import { type OQueMudou, listarAjustesTreino, obterDia, obterRespostaTreino, salvarFechamentoDia, salvarStatusDia } from "../db/dias";
import { listarPesos } from "../db/pesos";
import { obterBlocosDoPerfil, obterTreinoPlanejado } from "../db/rotina";
import { planoDaSemana } from "./semana";

/** SPEC 6.2: botão "algo mudou", com o segundo toque opcional (comida, treino ou os dois). */
export function algoMudou(db: Banco, usuarioId: number, data: Data, oQueMudou: OQueMudou | null = null): void {
  salvarStatusDia(db, usuarioId, data, { status: "pendente", oQueMudou });
}

/** SPEC 6.2: check-in "segui o plano". */
export function seguiOPlano(db: Banco, usuarioId: number, data: Data): void {
  salvarStatusDia(db, usuarioId, data, { status: "confirmado" });
}

/**
 * Marca a alteração como detalhada (depois de registrar refeições e/ou ajustes de treino).
 * `estimativa`: saída rápida ("refeição fora de casa, tamanho médio"), com confiança menor.
 */
export function alteracaoDetalhada(db: Banco, usuarioId: number, data: Data, oQueMudou: OQueMudou, estimativa = false): void {
  salvarStatusDia(db, usuarioId, data, { status: "alterado", oQueMudou, estimativa });
}

export interface SituacaoDia {
  status: StatusDia;
  /** Alteração pendente cujo prazo de detalhamento passou (SPEC 6.2). */
  semDetalhes: boolean;
}

export function situacaoDoDia(db: Banco, usuarioId: number, data: Data, hoje: Data, P: Parametros = PARAMETROS): SituacaoDia {
  const status = obterDia(db, usuarioId, data)?.status ?? "presumido";
  return { status, semDetalhes: status === "pendente" && prazoExpirado(data, hoje, P) };
}

/**
 * Decisão 120: treinos feitos no dia. `null` quando a pessoa não respondeu nem registrou nada: o gasto do dia é o
 * previsto (média dos treinos da semana). "Descanso" deixa só as atividades extras. "Feito" usa o treino marcado
 * (com a duração ajustada, se houver), "trocado" a atividade da troca e "não feito" (registros antigos) não soma.
 */
export function treinosDoDia(db: Banco, usuarioId: number, data: Data): Treino[] | null {
  const resposta = obterRespostaTreino(db, usuarioId, data);
  const ajustes = listarAjustesTreino(db, usuarioId, data);
  if (resposta === null && ajustes.length === 0) return null;
  const treinos: Treino[] = [];
  for (const a of ajustes) {
    if (a.tipo === "extra") treinos.push({ codigo: a.codigo, minutos: a.minutos });
    if (resposta === "descanso") continue;
    if (a.tipo === "trocado") treinos.push({ codigo: a.codigo, minutos: a.minutos });
    if (a.tipo === "feito") {
      const t = obterTreinoPlanejado(db, usuarioId, a.treinoPlanejadoId);
      if (!t) throw new ErroMotor("ENTRADA_INVALIDA", "Esse treino não existe.", { treinoPlanejadoId: a.treinoPlanejadoId, data });
      treinos.push({ codigo: t.codigo, minutos: a.minutos ?? t.minutos });
    }
  }
  return treinos;
}

function ingestaoDoDia(db: Banco, usuarioId: number, data: Data, tipo: "util" | "folga", status: StatusDia): number {
  const plano = obterPlanoAlimentar(db, usuarioId, tipo);
  if (plano.length === 0) {
    throw new ErroMotor("CADASTRO_INCOMPLETO", "Preencha o plano alimentar antes de fechar o dia.", { item: "alimentacao", tipo });
  }
  if (status !== "alterado") return plano.reduce((s, r) => s + r.kcal, 0);
  const realizadas = listarRefeicoes(db, usuarioId, data);
  const substituidas = new Set(realizadas.map((r) => r.substituiPlanoRefeicaoId).filter((id): id is number => id !== null));
  const doPlano = plano.filter((r) => !substituidas.has(r.id)).reduce((s, r) => s + r.kcal, 0);
  return doPlano + realizadas.reduce((s, r) => s + r.kcal, 0);
}

export type ResultadoFechamento =
  | { tipo: "fechado"; status: StatusDia; gastoReal: number; ingestao: number; deficitPlanejado: number; saldo: number; deficitFeito: number; limitadoAZero: boolean }
  | { tipo: "pendente"; status: "pendente" }
  | { tipo: "requer_confirmacao"; ingestao: number; limite: number };

/**
 * Fecha (ou refecha) o dia: calcula gasto real, ingestão e saldo e grava.
 * Se a ingestão ficar abaixo do limite de plausibilidade, não grava e pede confirmação
 * (repita com `confirmarIngestaoBaixa: true` se for jejum ou dia de doença).
 */
export function fecharDia(
  db: Banco,
  usuarioId: number,
  data: Data,
  opcoes: { confirmarIngestaoBaixa?: boolean } = {},
  P: Parametros = PARAMETROS,
  C: Catalogo = CATALOGO,
): ResultadoFechamento {
  const registrado = obterDia(db, usuarioId, data);
  const status: StatusDia = registrado?.status ?? "presumido";
  if (status === "pendente") {
    salvarFechamentoDia(db, usuarioId, data, { status, gastoReal: null, ingestao: null, deficitPlanejado: null, saldo: null, ingestaoBaixaConfirmada: false });
    return { tipo: "pendente", status };
  }

  const semana = planoDaSemana(db, usuarioId, data, P, C);
  const tipo = semana.tipos[diaDaSemana(data)]!;
  const feitos = treinosDoDia(db, usuarioId, data);
  const gReal = feitos === null
    ? semana.gPorDia[diaDaSemana(data)]!
    : gastoDoDia({ tmb: semana.tmb.tmb, orcamento: obterBlocosDoPerfil(db, usuarioId, tipo), treinos: feitos }, C, P).G;
  const ingestao = ingestaoDoDia(db, usuarioId, data, tipo, status);

  const confirmada = opcoes.confirmarIngestaoBaixa === true || registrado?.ingestaoBaixaConfirmada === true;
  const plaus = checarPlausibilidade(ingestao, semana.tmb.tmb, P);
  if (plaus.requerConfirmacao && !confirmada) return { tipo: "requer_confirmacao", ingestao, limite: plaus.limite };

  const D = semana.deficit.D;
  const s = saldoDoDia({ status, gReal, ingestao, D }, P);
  if (!s.contabilizado) throw new Error("Estado inesperado: dia não pendente sem saldo.");
  salvarFechamentoDia(db, usuarioId, data, {
    status, gastoReal: gReal, ingestao, deficitPlanejado: D, saldo: s.saldo, ingestaoBaixaConfirmada: plaus.requerConfirmacao && confirmada,
  });
  return { tipo: "fechado", status, gastoReal: gReal, ingestao, deficitPlanejado: D, saldo: s.saldo, deficitFeito: deficitFeito(s.saldo, D), limitadoAZero: s.limitadoAZero };
}

/**
 * SPEC 6.2: após N dias presumidos seguidos (até ontem), o app pede uma confirmação.
 * Conta a partir do primeiro registro de peso (início do uso).
 */
export function deveriaPedirConfirmacao(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS): boolean {
  const pesos = listarPesos(db, usuarioId);
  if (pesos.length === 0) return false;
  const inicio = pesos[0]!.data;
  const ontem = somarDias(hoje, -1);
  const total = diasEntre(inicio, ontem) + 1;
  if (total <= 0) return false;
  const status: StatusDia[] = [];
  for (let i = 0; i < total; i++) {
    const d = somarDias(inicio, i);
    status.push(obterDia(db, usuarioId, d)?.status ?? "presumido");
  }
  return precisaPedirConfirmacao(status, P);
}
