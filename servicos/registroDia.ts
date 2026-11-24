/**
 * Dia a dia pelas telas (SPEC 6): painel, check-in, "algo mudou", detalhes do dia e registro de peso.
 *
 * Fechamento: um dia passado é fechado automaticamente (o fuso define quando o dia acaba, SPEC 3.7);
 * qualquer mudança num dia (hoje ou passado) refecha esse dia na hora, para o saldo ficar sempre certo.
 */
import { CATALOGO, type Catalogo, PARAMETROS, type Parametros } from "../engine/config";
import { type Data, diaDaSemana, somarDias, validarData } from "../engine/datas";
import { type StatusDia, prazoDetalhamento, prazoExpirado } from "../engine/dia";
import { ErroMotor } from "../engine/erros";
import { buscarAtividade, faixaDeEsforco } from "../engine/gasto";
import { projecaoChegada, ritmoReal } from "../engine/peso";
import { type ItemRealizado, listarRefeicoes, obterPlanoAlimentar, registrarRefeicao, removerRefeicao } from "../db/alimentacao";
import { type Banco, transacao } from "../db/conexao";
import {
  type NovoAjuste, type OQueMudou, limparFechamentoDia, listarAjustesTreino, listarDias, obterDia, registrarAjusteTreino, removerAjusteTreino,
} from "../db/dias";
import { obterMetaAtiva } from "../db/metas";
import { listarPesos, registrarPeso } from "../db/pesos";
import { obterDiasDaSemana, treinosDoDiaDaSemana } from "../db/rotina";
import { obterPerfil } from "../db/usuarios";
import { algoMudou, alteracaoDetalhada, deveriaPedirConfirmacao, fecharDia, type ResultadoFechamento, seguiOPlano } from "./diaADia";
import { hojeNoFuso } from "./fluxoCadastro";
import { planoDaSemana, tendenciaAte } from "./semana";
import { type AlimentoTaco, porcaoTaco } from "./taco";

function invalido(mensagem: string, detalhes: Record<string, unknown> = {}): never {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem, detalhes);
}

// ---------- Período de uso ----------

/** Primeiro dia acompanhado: o dia em que a meta atual passou a valer (no fuso do usuário). */
export function inicioDoAcompanhamento(db: Banco, usuarioId: number): Data | null {
  const meta = obterMetaAtiva(db, usuarioId);
  if (!meta) return null;
  return hojeNoFuso(obterPerfil(db, usuarioId).fuso, new Date(meta.criadaEm));
}

/** Só dias entre o início do acompanhamento e hoje podem ser registrados. */
export function exigirDiaValido(db: Banco, usuarioId: number, data: unknown, hoje: Data): Data {
  if (typeof data !== "string") invalido("Data inválida.", { data });
  validarData(data);
  const inicio = inicioDoAcompanhamento(db, usuarioId);
  if (!inicio) throw new ErroMotor("CADASTRO_INCOMPLETO", "Conclua o cadastro primeiro.", { item: "meta" });
  if (data > hoje) invalido("Não dá para registrar um dia que ainda não chegou.", { data });
  if (data < inicio) invalido("Esse dia é anterior ao início do acompanhamento.", { data, inicio });
  return data;
}

// ---------- Fechamento ----------

/**
 * Fecha os dias passados que ainda não foram fechados (dias presumidos, sem interação).
 * Dias que pedem confirmação de ingestão baixa ficam abertos e aparecem como aviso no painel.
 */
export function fecharDiasPassados(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): Data[] {
  const inicio = inicioDoAcompanhamento(db, usuarioId);
  if (!inicio) return [];
  const ontem = somarDias(hoje, -1);
  const pedemConfirmacao: Data[] = [];
  for (let d = inicio; d <= ontem; d = somarDias(d, 1)) {
    if (obterDia(db, usuarioId, d)?.fechadoEm) continue;
    const r = fecharDia(db, usuarioId, d, {}, P, C);
    if (r.tipo === "requer_confirmacao") pedemConfirmacao.push(d);
  }
  return pedemConfirmacao;
}

/**
 * Refecha o dia depois de uma mudança. Se agora a ingestão pede confirmação, o fechamento antigo é
 * desfeito: o dia fica em aberto (fora do saldo) até o usuário confirmar ou corrigir.
 */
function refechar(db: Banco, usuarioId: number, data: Data, P: Parametros, C: Catalogo): ResultadoFechamento {
  const r = fecharDia(db, usuarioId, data, {}, P, C);
  if (r.tipo === "requer_confirmacao") limparFechamentoDia(db, usuarioId, data);
  return r;
}

// ---------- Ações do dia (SPEC 6.2) ----------

export function registrarSeguiOPlano(db: Banco, usuarioId: number, data: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  return transacao(db, () => {
    // "Segui o plano" desfaz exceções registradas antes para esse dia.
    for (const r of listarRefeicoes(db, usuarioId, d)) removerRefeicao(db, usuarioId, r.id);
    for (const a of listarAjustesTreino(db, usuarioId, d)) removerAjusteTreino(db, usuarioId, a.id);
    seguiOPlano(db, usuarioId, d);
    return refechar(db, usuarioId, d, P, C);
  });
}

export function registrarAlgoMudou(db: Banco, usuarioId: number, data: unknown, oQueMudou: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  if (oQueMudou !== null && oQueMudou !== undefined && oQueMudou !== "comida" && oQueMudou !== "treino" && oQueMudou !== "ambos") {
    invalido("Escolha comida, treino ou os dois.", { oQueMudou });
  }
  return transacao(db, () => {
    algoMudou(db, usuarioId, d, (oQueMudou ?? null) as OQueMudou | null);
    return refechar(db, usuarioId, d, P, C);
  });
}

/** Repete o fechamento confirmando que a ingestão baixa é real (jejum, dia de doença). */
export function confirmarIngestaoBaixa(db: Banco, usuarioId: number, data: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  return fecharDia(db, usuarioId, d, { confirmarIngestaoBaixa: true }, P, C);
}

// ---------- Detalhar o dia (SPEC 6.1 a 6.3) ----------

function lerItem(it: Record<string, unknown>, estimativa: boolean, taco: AlimentoTaco[] | null): ItemRealizado {
  if (it?.tacoId !== undefined && it.tacoId !== null) {
    if (!taco) throw new ErroMotor("CADASTRO_INCOMPLETO", "A tabela TACO não está instalada neste computador.", { item: "taco" });
    const { alimento, kcal } = porcaoTaco(taco, it.tacoId, it.quantidade);
    return { alimento: alimento.nome, quantidade: it.quantidade as number, unidade: "g", kcal, origem: "base_nutricional" };
  }
  const alimento = typeof it?.alimento === "string" ? it.alimento.trim() : "";
  if (!alimento) invalido("Informe o nome de cada alimento.");
  const kcal = it.kcal;
  if (typeof kcal !== "number" || !Number.isFinite(kcal) || kcal < 0) invalido(`Informe as calorias de "${alimento}".`, { alimento });
  const q = it.quantidade;
  const quantidade = typeof q === "number" && Number.isFinite(q) && q > 0 ? q : null;
  const unidade = typeof it.unidade === "string" && it.unidade.trim() ? it.unidade.trim() : null;
  return { alimento, quantidade, unidade, kcal, origem: estimativa || it.estimativa === true ? "estimativa" : "manual" };
}

function lerAjuste(a: Record<string, unknown>, planejados: Set<number>, P: Parametros, C: Catalogo): NovoAjuste {
  const minutosOk = (m: unknown) => typeof m === "number" && Number.isInteger(m) && m > 0;
  const exigirPlanejado = () => {
    if (typeof a.treinoPlanejadoId !== "number" || !planejados.has(a.treinoPlanejadoId)) {
      invalido("Esse treino não estava planejado para esse dia.", { treinoPlanejadoId: a.treinoPlanejadoId });
    }
    return a.treinoPlanejadoId;
  };
  const atividade = () => {
    if (typeof a.codigo !== "string") invalido("Escolha a atividade.");
    buscarAtividade(a.codigo, C);
    if (!minutosOk(a.minutos)) invalido("Informe a duração em minutos.", { minutos: a.minutos });
    const esforco = a.esforco === null || a.esforco === undefined ? null : (faixaDeEsforco(a.esforco as number, P), a.esforco as number);
    return { codigo: a.codigo, minutos: a.minutos as number, esforco };
  };
  switch (a?.tipo) {
    case "feito": {
      const id = exigirPlanejado();
      if (a.minutos !== null && a.minutos !== undefined && !minutosOk(a.minutos)) invalido("Duração inválida.", { minutos: a.minutos });
      return { tipo: "feito", treinoPlanejadoId: id, minutos: (a.minutos as number | undefined) ?? null };
    }
    case "nao_feito":
      return { tipo: "nao_feito", treinoPlanejadoId: exigirPlanejado() };
    case "trocado":
      return { tipo: "trocado", treinoPlanejadoId: exigirPlanejado(), ...atividade() };
    case "extra":
      return { tipo: "extra", ...atividade() };
    default:
      invalido("Tipo de ajuste de treino inválido.", { tipo: a?.tipo });
  }
}

export interface EntradaDetalhes {
  refeicoes?: unknown;
  ajustes?: unknown;
  /** Saída rápida: "não lembro exatamente", fecha o dia com confiança menor (SPEC 6.2). */
  estimativa?: unknown;
}

/**
 * Substitui todas as exceções do dia (refeições e ajustes de treino) pelas enviadas, marca o dia como
 * "alterado" e refecha. Sem nenhuma exceção, o dia volta a seguir o plano (confirmado).
 */
export function salvarDetalhesDoDia(
  db: Banco, usuarioId: number, data: unknown, e: EntradaDetalhes, hoje: Data,
  taco: AlimentoTaco[] | null = null, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO,
) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  const estimativa = e.estimativa === true;
  const tipo = obterDiasDaSemana(db, usuarioId)[diaDaSemana(d)];
  if (!tipo) throw new ErroMotor("CADASTRO_INCOMPLETO", "Defina o tipo de cada dia da semana.", { item: "rotina" });
  const idsPlano = new Set(obterPlanoAlimentar(db, usuarioId, tipo).map((r) => r.id));
  const idsTreinos = new Set(treinosDoDiaDaSemana(db, usuarioId, diaDaSemana(d)).map((t) => t.id));

  if (!Array.isArray(e.refeicoes ?? [])) invalido("Refeições inválidas.");
  if (!Array.isArray(e.ajustes ?? [])) invalido("Ajustes de treino inválidos.");
  const refeicoes = ((e.refeicoes ?? []) as Record<string, unknown>[]).map((r) => {
    const nome = typeof r?.nome === "string" && r.nome.trim() ? r.nome.trim() : invalido("Informe o nome de cada refeição.");
    const sub = r.substituiPlanoRefeicaoId;
    if (sub !== null && sub !== undefined && (typeof sub !== "number" || !idsPlano.has(sub))) {
      invalido("Essa refeição não faz parte do plano desse dia.", { substituiPlanoRefeicaoId: sub });
    }
    if (!Array.isArray(r.itens)) invalido(`Itens inválidos em "${nome}".`);
    if (r.itens.length === 0 && (sub === null || sub === undefined)) invalido(`Adicione pelo menos um alimento em "${nome}".`);
    return { nome, substituiPlanoRefeicaoId: (sub as number | undefined) ?? null, itens: r.itens.map((it: Record<string, unknown>) => lerItem(it, estimativa, taco)) };
  });
  const subs = refeicoes.map((r) => r.substituiPlanoRefeicaoId).filter((x) => x !== null);
  if (new Set(subs).size !== subs.length) invalido("Cada refeição do plano só pode ser substituída uma vez.");
  const ajustes = ((e.ajustes ?? []) as Record<string, unknown>[]).map((a) => lerAjuste(a, idsTreinos, P, C));
  const porTreino = ajustes.filter((a) => a.tipo !== "extra").map((a) => (a as { treinoPlanejadoId: number }).treinoPlanejadoId);
  if (new Set(porTreino).size !== porTreino.length) invalido("Cada treino planejado só pode ter um ajuste.");

  return transacao(db, () => {
    for (const r of listarRefeicoes(db, usuarioId, d)) removerRefeicao(db, usuarioId, r.id);
    for (const a of listarAjustesTreino(db, usuarioId, d)) removerAjusteTreino(db, usuarioId, a.id);
    for (const r of refeicoes) registrarRefeicao(db, usuarioId, d, r);
    for (const a of ajustes) registrarAjusteTreino(db, usuarioId, d, a);
    if (refeicoes.length === 0 && ajustes.length === 0) {
      seguiOPlano(db, usuarioId, d);
    } else {
      const comida = refeicoes.length > 0;
      const treino = ajustes.length > 0;
      alteracaoDetalhada(db, usuarioId, d, comida && treino ? "ambos" : comida ? "comida" : "treino", estimativa);
    }
    // Valida o gasto do dia (treino que não cabe na rotina desfaz tudo).
    return refechar(db, usuarioId, d, P, C);
  });
}

/** Tudo o que a tela de um dia precisa: plano, treinos planejados, exceções já registradas e situação. */
export function detalhesDoDia(db: Banco, usuarioId: number, data: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  const tipo = obterDiasDaSemana(db, usuarioId)[diaDaSemana(d)]!;
  const registrado = obterDia(db, usuarioId, d);
  const status: StatusDia = registrado?.status ?? "presumido";
  const nomeAtividade = (codigo: string) => C.atividades.find((a) => a.codigo === codigo)?.nome ?? codigo;
  return {
    data: d,
    hoje,
    tipo,
    status,
    oQueMudou: registrado?.oQueMudou ?? null,
    estimativa: registrado?.estimativa ?? false,
    prazoDetalhamento: status === "pendente" ? prazoDetalhamento(d, P) : null,
    semDetalhes: status === "pendente" && prazoExpirado(d, hoje, P),
    fechamento: registrado?.fechadoEm && registrado.saldo !== null
      ? { ingestao: registrado.ingestao, gastoReal: registrado.gastoReal, deficitPlanejado: registrado.deficitPlanejado, saldo: registrado.saldo }
      : null,
    plano: obterPlanoAlimentar(db, usuarioId, tipo),
    treinosPlanejados: treinosDoDiaDaSemana(db, usuarioId, diaDaSemana(d)).map((t) => ({ ...t, nome: nomeAtividade(t.codigo) })),
    refeicoes: listarRefeicoes(db, usuarioId, d),
    ajustes: listarAjustesTreino(db, usuarioId, d).map((a) => ("codigo" in a ? { ...a, nome: nomeAtividade(a.codigo) } : a)),
  };
}

// ---------- Peso (SPEC 3.1 e 4.7) ----------

export function registrarPesoDoDia(db: Banco, usuarioId: number, kg: unknown, data: unknown, hoje: Data): void {
  if (typeof kg !== "number" || !Number.isFinite(kg) || kg <= 0) invalido("Informe o peso em kg (um número maior que zero).", { kg });
  const d = data === undefined || data === null ? hoje : exigirDiaValido(db, usuarioId, data, hoje);
  registrarPeso(db, usuarioId, d, kg);
}

// ---------- Painel (SPEC 4.7, 6.2 e 6.6) ----------

export type Aviso =
  | { tipo: "detalhar"; data: Data; prazo: Data }
  | { tipo: "sem_detalhes"; data: Data }
  | { tipo: "confirmar_ingestao"; data: Data }
  | { tipo: "presumidos_seguidos"; quantidade: number };

export function painel(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  const meta = obterMetaAtiva(db, usuarioId);
  if (!meta) throw new ErroMotor("CADASTRO_INCOMPLETO", "Conclua o cadastro primeiro.", { item: "meta" });
  const inicio = inicioDoAcompanhamento(db, usuarioId)!;
  const pedemConfirmacao = fecharDiasPassados(db, usuarioId, hoje, P, C);

  const semana = planoDaSemana(db, usuarioId, hoje, P, C);
  const pesos = listarPesos(db, usuarioId, hoje);
  const tendencia = tendenciaAte(pesos, hoje, P);
  const ritmo = ritmoReal(pesos, hoje, P);
  const projecao = projecaoChegada({ pesoTendencia: tendencia?.kg ?? null, pesoAlvo: meta.pesoAlvoKg, ritmo, hoje });

  // Últimos 7 dias (dentro do acompanhamento), do mais recente para o mais antigo.
  const de = [somarDias(hoje, -6), inicio].sort().at(-1)!;
  const registrados = new Map(listarDias(db, usuarioId, de, hoje).map((d) => [d.data, d]));
  const dias: { data: Data; status: StatusDia; saldo: number | null; semDetalhes: boolean }[] = [];
  for (let d = hoje; d >= de; d = somarDias(d, -1)) {
    const r = registrados.get(d);
    const status = r?.status ?? "presumido";
    dias.push({ data: d, status, saldo: r?.fechadoEm ? r.saldo : null, semDetalhes: status === "pendente" && prazoExpirado(d, hoje, P) });
  }

  // Saldo da semana atual (segunda até hoje), só dias fechados e contabilizados.
  const saldoSemana = listarDias(db, usuarioId, [semana.segunda, inicio].sort().at(-1)!, hoje)
    .reduce((s, d) => s + (d.fechadoEm && d.saldo !== null ? d.saldo : 0), 0);

  const avisos: Aviso[] = [];
  for (const d of listarDias(db, usuarioId, inicio, hoje)) {
    if (d.status !== "pendente") continue;
    if (prazoExpirado(d.data, hoje, P)) avisos.push({ tipo: "sem_detalhes", data: d.data });
    else avisos.push({ tipo: "detalhar", data: d.data, prazo: prazoDetalhamento(d.data, P) });
  }
  for (const d of pedemConfirmacao) avisos.push({ tipo: "confirmar_ingestao", data: d });
  if (deveriaPedirConfirmacao(db, usuarioId, hoje, P)) avisos.push({ tipo: "presumidos_seguidos", quantidade: P.presumidosSeguidosParaConfirmacao });

  const tipoHoje = semana.tipos[diaDaSemana(hoje)]!;
  const hojeReg = obterDia(db, usuarioId, hoje);
  const nomeAtividade = (codigo: string) => C.atividades.find((a) => a.codigo === codigo)?.nome ?? codigo;

  return {
    hoje,
    meta: {
      pesoAlvoKg: meta.pesoAlvoKg,
      modo: meta.modo,
      dataAlvo: semana.deficit.dataAlvo,
      deficitDiario: semana.deficit.D,
      ritmoPercentualSemana: semana.deficit.ritmoPercentualSemana,
      metaAtingida: semana.deficit.metaAtingida,
    },
    semaforo: semana.semaforo,
    metaCalorica: semana.metaCalorica,
    peso: { tendencia, ultimoRegistro: pesos.at(-1) ?? null, registradoHoje: pesos.at(-1)?.data === hoje },
    ritmoReal: ritmo,
    projecao,
    hojeDia: {
      tipo: tipoHoje,
      status: (hojeReg?.status ?? "presumido") as StatusDia,
      oQueMudou: hojeReg?.oQueMudou ?? null,
      planoKcal: obterPlanoAlimentar(db, usuarioId, tipoHoje).reduce((s, r) => s + r.kcal, 0),
      treinos: treinosDoDiaDaSemana(db, usuarioId, diaDaSemana(hoje)).map((t) => ({ nome: nomeAtividade(t.codigo), minutos: t.minutos })),
      fechamento: hojeReg?.fechadoEm && hojeReg.saldo !== null ? { ingestao: hojeReg.ingestao, gastoReal: hojeReg.gastoReal, saldo: hojeReg.saldo } : null,
    },
    saldoSemana,
    dias,
    avisos,
  };
}
