/**
 * Gasto do dia sem TEF (SPEC 4.2), orçamento de 24 h (SPEC 3.3), escolha de variante por esforço
 * (SPEC 3.4) e estados de treino (SPEC 6.3).
 *
 * G = (TMB ÷ 24) × soma de (MET × horas) das 24 horas do dia.
 * Tempo em minutos inteiros (24 h = 1.440 min) para evitar erro de arredondamento.
 */
import type { Atividade, Catalogo, Intensidade, Parametros } from "./config";
import { ErroMotor, exigirPositivo } from "./erros";

export const MINUTOS_DO_DIA = 1440;

export interface BlocoRotina {
  codigo: string;
  minutos: number;
}

export interface Treino {
  codigo: string;
  minutos: number;
}

function exigirMinutos(minutos: number, nome: string, permitirZero: boolean): void {
  if (!Number.isInteger(minutos) || minutos < 0 || (!permitirZero && minutos === 0)) {
    throw new ErroMotor("ENTRADA_INVALIDA", `${nome}: minutos devem ser um inteiro ${permitirZero ? "≥ 0" : "> 0"}.`, { minutos });
  }
}

function metRotina(codigo: string, catalogo: Catalogo): number {
  const item = catalogo.rotina.find((r) => r.codigo === codigo);
  if (!item) throw new ErroMotor("CODIGO_DESCONHECIDO", `Categoria de rotina desconhecida: ${codigo}.`, { codigo });
  return item.met;
}

export function buscarAtividade(codigo: string, catalogo: Catalogo): Atividade {
  const item = catalogo.atividades.find((a) => a.codigo === codigo);
  if (!item) throw new ErroMotor("CODIGO_DESCONHECIDO", `Atividade desconhecida: ${codigo}.`, { codigo });
  return item;
}

export interface SituacaoOrcamento {
  totalMinutos: number;
  /** Positivo: falta distribuir. Negativo: passou de 24 h. */
  faltaMinutos: number;
  fecha: boolean;
}

/** SPEC 3.3: o orçamento precisa somar 24 h; o app mostra quanto falta distribuir. */
export function situacaoOrcamento(orcamento: BlocoRotina[], catalogo: Catalogo): SituacaoOrcamento {
  let total = 0;
  for (const bloco of orcamento) {
    metRotina(bloco.codigo, catalogo);
    exigirMinutos(bloco.minutos, `Rotina ${bloco.codigo}`, true);
    total += bloco.minutos;
  }
  return { totalMinutos: total, faltaMinutos: MINUTOS_DO_DIA - total, fecha: total === MINUTOS_DO_DIA };
}

export interface ResultadoGasto {
  /** Gasto do dia sem TEF (kcal). */
  G: number;
  /** Soma de MET × horas nas 24 h. */
  metHoras: number;
  /** Calorias atribuídas aos treinos acima do que seria gasto sentado no mesmo tempo. */
  kcalTreinoLiquido: number;
}

/**
 * SPEC 4.2: o tempo de treino substitui a categoria configurada ("Sentado, descanso ou TV").
 * Se o treino não couber nessas horas, é recusado (decisão fechada 8).
 */
export function gastoDoDia(
  entrada: { tmb: number; orcamento: BlocoRotina[]; treinos: Treino[] },
  catalogo: Catalogo,
  P: Parametros,
): ResultadoGasto {
  exigirPositivo(entrada.tmb, "TMB");
  const situacao = situacaoOrcamento(entrada.orcamento, catalogo);
  if (!situacao.fecha) {
    throw new ErroMotor("ORCAMENTO_NAO_FECHA", "O orçamento de 24 h não fecha.", { ...situacao });
  }
  const codigoSentado = P.categoriaSubstituidaPorTreino;
  const metSentado = metRotina(codigoSentado, catalogo);
  const minutosSentado = entrada.orcamento
    .filter((b) => b.codigo === codigoSentado)
    .reduce((s, b) => s + b.minutos, 0);

  let minutosTreino = 0;
  let metMinTreino = 0;
  for (const t of entrada.treinos) {
    exigirMinutos(t.minutos, `Treino ${t.codigo}`, false);
    minutosTreino += t.minutos;
    metMinTreino += buscarAtividade(t.codigo, catalogo).met * t.minutos;
  }
  if (minutosTreino > minutosSentado) {
    throw new ErroMotor("TREINO_NAO_CABE", "O treino é maior que o tempo disponível na categoria substituída.", {
      minutosTreino,
      minutosDisponiveis: minutosSentado,
      categoria: codigoSentado,
    });
  }

  let metMin = 0;
  for (const b of entrada.orcamento) metMin += metRotina(b.codigo, catalogo) * b.minutos;
  metMin += metMinTreino - metSentado * minutosTreino;

  const kcalPorMetHora = entrada.tmb / 24;
  const metHoras = metMin / 60;
  return {
    G: kcalPorMetHora * metHoras,
    metHoras,
    kcalTreinoLiquido: (kcalPorMetHora * (metMinTreino - metSentado * minutosTreino)) / 60,
  };
}

/**
 * Decisão 120: os treinos não têm dia fixo, só quantas vezes por semana. O gasto previsto de um dia (sem treino
 * marcado) é a rotina mais a média dos treinos: cada treino entra com `vezes ÷ 7` do que ele soma acima de ficar
 * sentado. Na soma da semana, dá o mesmo que pôr cada sessão num dia.
 */
export function gastoMedioDoDia(
  entrada: { tmb: number; orcamento: BlocoRotina[]; treinos: (Treino & { vezesPorSemana: number })[] },
  catalogo: Catalogo,
  P: Parametros,
): ResultadoGasto {
  const base = gastoDoDia({ tmb: entrada.tmb, orcamento: entrada.orcamento, treinos: [] }, catalogo, P);
  let liquido = 0;
  for (const t of entrada.treinos) {
    if (!(t.vezesPorSemana >= 0 && t.vezesPorSemana <= 7)) throw new ErroMotor("ENTRADA_INVALIDA", "Vezes por semana deve ser de 0 a 7.", { vezes: t.vezesPorSemana });
    const um = gastoDoDia({ tmb: entrada.tmb, orcamento: entrada.orcamento, treinos: [{ codigo: t.codigo, minutos: t.minutos }] }, catalogo, P);
    liquido += (t.vezesPorSemana / 7) * um.kcalTreinoLiquido;
  }
  return { G: base.G + liquido, metHoras: base.metHoras + liquido / (entrada.tmb / 24), kcalTreinoLiquido: liquido };
}

// ---------- Esforço e variantes (SPEC 3.4) ----------

export function faixaDeEsforco(esforco: number, P: Parametros): Intensidade {
  if (!Number.isInteger(esforco) || esforco < 1 || esforco > 10) {
    throw new ErroMotor("ENTRADA_INVALIDA", "Esforço deve ser um inteiro de 1 a 10.", { esforco });
  }
  if (esforco <= P.intensidadeLeveMaximo) return "leve";
  if (esforco <= P.intensidadeModeradaMaximo) return "moderada";
  return "vigorosa";
}

export type SelecaoVariante =
  | { tipo: "automatica"; atividade: Atividade }
  | { tipo: "escolha"; opcoes: Atividade[]; motivo: "sem_variante_para_esforco" | "variantes_nao_sao_por_esforco" };

/**
 * Seleciona a variante de um grupo de atividades:
 * - grupo com uma única atividade: usa ela;
 * - grupo em que todas as variantes são por esforço (leve/moderada/vigorosa): usa a da faixa do esforço;
 *   se a faixa não existir, o usuário escolhe (decisão fechada 9);
 * - grupo cujas variantes são por velocidade, carga ou modalidade: o usuário escolhe.
 */
export function selecionarVariante(grupo: string, esforco: number, catalogo: Catalogo, P: Parametros): SelecaoVariante {
  const faixa = faixaDeEsforco(esforco, P);
  const variantes = catalogo.atividades.filter((a) => a.grupo === grupo);
  if (variantes.length === 0) throw new ErroMotor("CODIGO_DESCONHECIDO", `Grupo de atividade desconhecido: ${grupo}.`, { grupo });
  if (variantes.length === 1) return { tipo: "automatica", atividade: variantes[0]! };
  if (!variantes.every((v) => v.intensidade !== undefined)) {
    return { tipo: "escolha", opcoes: variantes, motivo: "variantes_nao_sao_por_esforco" };
  }
  const exata = variantes.find((v) => v.intensidade === faixa);
  if (exata) return { tipo: "automatica", atividade: exata };
  return { tipo: "escolha", opcoes: variantes, motivo: "sem_variante_para_esforco" };
}

// ---------- Estados de treino (SPEC 6.3) ----------

export type AjusteTreino =
  | { tipo: "feito"; indice: number; minutos?: number }
  | { tipo: "nao_feito"; indice: number }
  | { tipo: "trocado"; indice: number; novo: Treino }
  | { tipo: "extra"; treino: Treino };

/**
 * Lista de treinos efetivamente feitos no dia, a partir do plano e dos ajustes do usuário.
 * Sem ajuste, o treino planejado conta como feito (modelo "plano por padrão", SPEC 6.1).
 * Treino não feito sai da lista: as horas voltam a "Sentado" automaticamente em gastoDoDia.
 */
export function treinosRealizados(planejados: Treino[], ajustes: AjusteTreino[]): Treino[] {
  const resultado: (Treino | null)[] = planejados.map((t) => ({ ...t }));
  const extras: Treino[] = [];
  for (const a of ajustes) {
    if (a.tipo === "extra") {
      extras.push({ ...a.treino });
      continue;
    }
    if (!Number.isInteger(a.indice) || a.indice < 0 || a.indice >= planejados.length) {
      throw new ErroMotor("ENTRADA_INVALIDA", "Ajuste aponta para um treino planejado inexistente.", { indice: a.indice });
    }
    if (a.tipo === "nao_feito") resultado[a.indice] = null;
    else if (a.tipo === "trocado") resultado[a.indice] = { ...a.novo };
    else if (a.minutos !== undefined) resultado[a.indice] = { ...planejados[a.indice]!, minutos: a.minutos };
  }
  return [...resultado.filter((t): t is Treino => t !== null), ...extras];
}
