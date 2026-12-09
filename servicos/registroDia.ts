/**
 * Dia a dia pelas telas (SPEC 6): painel, check-in, "algo mudou", detalhes do dia e registro de peso.
 *
 * Fechamento: um dia passado é fechado automaticamente (o fuso define quando o dia acaba, SPEC 3.7);
 * qualquer mudança num dia (hoje ou passado) refecha esse dia na hora, para o saldo ficar sempre certo.
 */
import { medidasComProprias } from "./alimentosProprios";
import { CARDAPIO, CATALOGO, type Catalogo, PARAMETROS, type Parametros } from "../engine/config";
import { type Data, diaDaSemana, somarDias, validarData } from "../engine/datas";
import { type StatusDia, prazoDetalhamento, prazoExpirado } from "../engine/dia";
import { deficitDoPeriodo, deficitFeito } from "../engine/resumo";
import { ErroMotor } from "../engine/erros";
import { buscarAtividade, faixaDeEsforco, gastoDoDia } from "../engine/gasto";
import { projecaoChegada, ritmoReal } from "../engine/peso";
import { metasDeMacros, progressoDaMeta, proteinaDiaria } from "../engine/objetivo";
import { metaDoDiaComCardio } from "../engine/metaCalorica";
import { compararComAsOpcoes, macrosDaPorcao, refeicaoBoaParaOCardapio } from "../engine/alimentos";
import {
  type ItemAlimento, type ItemRealizado, type RefeicaoParaSalvar, listarRefeicoes, marcarOpcaoComida, obterPlanoAlimentar, opcoesComidas,
  fixarPlanoDoDia, planoDoDia, registrarRefeicao, removerRefeicao, salvarPlanoAlimentar,
} from "../db/alimentacao";
import { type Banco, transacao } from "../db/conexao";
import {
  type NovoAjuste, type OQueMudou, limparFechamentoDia, listarAjustesTreino, listarDias, obterDia, registrarAjusteTreino, removerAjusteTreino,
  obterRespostaTreino, salvarRespostaTreino, salvarStatusDia,
} from "../db/dias";
import { historicoDeMetas, obterMetaAtiva } from "../db/metas";
import { listarPesos, registrarPeso } from "../db/pesos";
import { fichasDosTreinos, listarTreinosPlanejados, obterBlocosDoPerfil, obterDiasDaSemana, obterTreinoPlanejado, tipoDoDia } from "../db/rotina";
import { obterPerfil } from "../db/usuarios";
import { algoMudou, alteracaoDetalhada, deveriaPedirConfirmacao, fecharDia, gastoRealDoDia, type ResultadoFechamento, seguiOPlano } from "./diaADia";
import { aguaDoDia } from "./agua";
import { hojeNoFuso, pisoDoUsuario } from "./fluxoCadastro";
import { fazMusculacao, planoDaSemana, tendenciaAte } from "./semana";
import { reescalarOpcao } from "../engine/cardapio";
import { type AlimentoTaco, porcaoTaco } from "./taco";

function invalido(mensagem: string, detalhes: Record<string, unknown> = {}): never {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem, detalhes);
}

// ---------- Período de uso ----------

/**
 * Primeiro dia acompanhado: o dia em que a primeira meta passou a valer (no fuso do usuário). Decisão 68: mudar a
 * meta depois não zera o histórico; os dias já fechados guardam o saldo com o déficit que valia neles.
 */
export function inicioDoAcompanhamento(db: Banco, usuarioId: number): Data | null {
  if (!obterMetaAtiva(db, usuarioId)) return null;
  const primeira = historicoDeMetas(db, usuarioId)[0]!;
  return hojeNoFuso(obterPerfil(db, usuarioId).fuso, new Date(primeira.criadaEm));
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
  const tipos = obterDiasDaSemana(db, usuarioId);
  for (let d = inicio; d <= ontem; d = somarDias(d, 1)) {
    if (!obterDia(db, usuarioId, d)?.fechadoEm) {
      const r = fecharDia(db, usuarioId, d, {}, P, C);
      if (r.tipo === "requer_confirmacao") pedemConfirmacao.push(d);
    }
    // Decisão 130: o dia passou, então fica com o cardápio que valia nele.
    const tipo = tipos[diaDaSemana(d)];
    if (tipo) fixarPlanoDoDia(db, usuarioId, d, tipo);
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
    // Decisões 120 e 130: treinar ou descansar não é exceção, então o treino marcado e a resposta do dia continuam.
    for (const a of listarAjustesTreino(db, usuarioId, d)) if (a.tipo !== "feito") removerAjusteTreino(db, usuarioId, a.id);
    if (obterRespostaTreino(db, usuarioId, d) === "treinei" && listarAjustesTreino(db, usuarioId, d).length === 0) salvarRespostaTreino(db, usuarioId, d, null);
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
    const proteinaG = alimento.proteinaG === null ? null : macrosDaPorcao(alimento, it.quantidade as number).proteinaG;
    const nome = typeof it.apelido === "string" && it.apelido.trim() ? it.apelido.trim().slice(0, 60) : alimento.nome;
    return { alimento: nome, quantidade: it.quantidade as number, unidade: "g", kcal, origem: "base_nutricional", tacoId: alimento.id, proteinaG };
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
  const idsPlano = new Set(planoDoDia(db, usuarioId, d, tipo).map((r) => r.id));
  // Decisão 120: qualquer treino da pessoa vale em qualquer dia (e os já marcados no dia, mesmo de uma ficha antiga).
  const idsTreinos = new Set([
    ...listarTreinosPlanejados(db, usuarioId).map((t) => t.id),
    ...listarAjustesTreino(db, usuarioId, d).flatMap((a) => (a.tipo === "extra" ? [] : [a.treinoPlanejadoId])),
  ]);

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
    // Decisão 120: a resposta do treino do dia acompanha o que foi detalhado.
    const treinou = ajustes.some((a) => a.tipo === "feito" || a.tipo === "trocado");
    if (treinou) salvarRespostaTreino(db, usuarioId, d, "treinei");
    else if (obterRespostaTreino(db, usuarioId, d) === "treinei") salvarRespostaTreino(db, usuarioId, d, null);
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
export function detalhesDoDia(db: Banco, usuarioId: number, data: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, taco: AlimentoTaco[] | null = null) {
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
      ? { ingestao: registrado.ingestao, gastoReal: registrado.gastoReal, deficitPlanejado: registrado.deficitPlanejado, saldo: registrado.saldo,
          deficitFeito: deficitFeito(registrado.saldo, registrado.deficitPlanejado!) }
      : null,
    plano: planoDoDia(db, usuarioId, d, tipo),
    // Proteína do dia: meta e o que foi marcado como comido (mesma conta do painel, decisão 57).
    proteina: proteinaDoDia(db, usuarioId, d, hoje, taco, P),
    // Medidas caseiras (decisões 51 e 80) para registrar "2 fatias de pizza" em vez de gramas.
    medidas: medidasComProprias(db, usuarioId, CARDAPIO.medidas),
    // Decisão 120: os treinos marcados como feitos no dia (para ajustar a duração ou a troca) e a lista de todos.
    respostaTreino: obterRespostaTreino(db, usuarioId, d),
    treinosPlanejados: listarAjustesTreino(db, usuarioId, d)
      .flatMap((a) => (a.tipo === "feito" || a.tipo === "trocado" ? [obterTreinoPlanejado(db, usuarioId, a.treinoPlanejadoId)!] : []))
      .map((t) => ({ ...t, nome: nomeAtividade(t.codigo) })),
    todosOsTreinos: listarTreinosPlanejados(db, usuarioId).map((t) => ({ id: t.id, titulo: t.grupoMuscular, nome: t.aproximado && t.atividadeReal ? t.atividadeReal : nomeAtividade(t.codigo), minutos: t.minutos })),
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

// ---------- Proteína do dia (decisão 57) ----------

/**
 * Quanto de proteína a pessoa comeu num dia e quanto falta para a meta do objetivo. Conta as opções do plano
 * marcadas como comidas (refeições não substituídas) e as refeições registradas fora do plano. Alimentos
 * digitados à mão não têm proteína conhecida e aparecem como "sem informação".
 */
export function proteinaDoDia(db: Banco, usuarioId: number, data: Data, hoje: Data, taco: AlimentoTaco[] | null, P: Parametros = PARAMETROS) {
  validarData(data);
  const meta = obterMetaAtiva(db, usuarioId);
  if (!meta) throw new ErroMotor("CADASTRO_INCOMPLETO", "Conclua o cadastro primeiro.", { item: "meta" });
  const tendencia = tendenciaAte(listarPesos(db, usuarioId, hoje), hoje, P);
  const alvo = proteinaDiaria(
    { objetivo: meta.objetivo, pesoAtualKg: tendencia?.kg ?? meta.pesoAlvoKg, pesoAlvoKg: meta.pesoAlvoKg, musculacao: fazMusculacao(db, usuarioId) },
    P,
  );
  const porId = new Map((taco ?? []).map((a) => [a.id, a]));
  const proteinaItem = (i: { tacoId?: number | null; quantidade: number }) => {
    const a = i.tacoId ? porId.get(i.tacoId) : undefined;
    return a && a.proteinaG !== null && i.quantidade > 0 ? macrosDaPorcao(a, i.quantidade).proteinaG! : null;
  };
  const tipo = tipoDoDia(db, usuarioId, data) ?? "util";
  const registradas = listarRefeicoes(db, usuarioId, data);
  const substituidas = new Set(registradas.map((r) => r.substituiPlanoRefeicaoId).filter((x): x is number => x !== null));
  const marcadas = opcoesComidas(db, usuarioId, data);
  const plano = planoDoDia(db, usuarioId, data, tipo);
  const refeicoes = plano.map((r) => ({
    id: r.id,
    nome: r.nome,
    substituida: substituidas.has(r.id),
    marcada: marcadas.get(r.id) ?? null,
    opcoes: r.opcoes.map((o) => {
      const valores = o.itens.map((i) => proteinaItem(i));
      return {
        numero: o.numero,
        nome: o.nome ?? (r.opcoes.length > 1 ? `Opção ${o.numero}` : "Como no plano"),
        kcal: o.kcal,
        proteinaG: valores.some((v) => v === null) && valores.every((v) => v === null) ? null : valores.reduce<number>((s, v) => s + (v ?? 0), 0),
        itens: o.itens.map((i) => ({ alimento: i.alimento, tacoId: i.tacoId ?? null, quantidade: i.quantidade, unidade: i.unidade, kcal: i.kcal })),
      };
    }),
  }));
  const fora = registradas.map((r) => ({
    nome: r.nome,
    substituiPlanoRefeicaoId: r.substituiPlanoRefeicaoId,
    kcal: r.kcal,
    itens: r.itens.map((i) => ({ alimento: i.alimento, tacoId: i.tacoId ?? null, quantidade: i.quantidade ?? null, kcal: i.kcal, proteinaG: i.proteinaG ?? null })),
    proteinaG: r.itens.reduce((s, i) => s + (i.proteinaG ?? 0), 0),
    semInformacao: r.itens.filter((i) => i.proteinaG === null || i.proteinaG === undefined).length,
  }));
  const doPlano = refeicoes
    .filter((r) => !r.substituida && r.marcada !== null)
    .reduce((s, r) => s + (r.opcoes.find((o) => o.numero === r.marcada)?.proteinaG ?? 0), 0);
  const consumidaG = doPlano + fora.reduce((s, r) => s + r.proteinaG, 0);
  // Decisão 64: as calorias do que foi marcado e registrado até agora, para acompanhar o dia ao lado da meta.
  const kcalMarcada =
    refeicoes.filter((r) => !r.substituida && r.marcada !== null).reduce((s, r) => s + (r.opcoes.find((o) => o.numero === r.marcada)?.kcal ?? 0), 0) +
    registradas.reduce((s, r) => s + r.kcal, 0);
  // Decisão 74: o resto do dia se ajusta ao que já foi comido. O que falta para a meta de calorias e de proteína
  // é dividido entre as refeições ainda não comidas, na proporção do plano, e as porções delas são reajustadas
  // só para hoje (o cardápio salvo não muda). Fica igual ao plano quando a diferença está dentro da tolerância.
  const semana = planoDaSemana(db, usuarioId, data, P);
  const metaKcal = semana.metaCalorica;
  // Decisão 120: a meta do dia acompanha o treino. Sem resposta, é a meta da semana (o dia conta a média dos treinos).
  // Com "treinei" ou "descanso", soma a diferença entre o gasto real do dia e o previsto: treino acima da média sobe a
  // meta do dia, descanso desce. Na semana, com a frequência planejada, as diferenças se anulam e o déficit não muda.
  // Decisão 122: o cardio (atividade extra) fica à parte. Ganhar massa: entra inteiro na meta do dia. Emagrecer ou
  // definir: o cardápio não muda e o gasto só aumenta o déficit do dia, a não ser que passe do limite seguro.
  const previstoHoje = semana.gPorDia[diaDaSemana(data)]!;
  const gasto = gastoRealDoDia(db, usuarioId, data, previstoHoje, semana.tmb.tmb, tipo, CATALOGO, P);
  const treinoKcal = gasto.base - previstoHoje;
  const piso = pisoDoUsuario(db, usuarioId, P);
  const comCardio = metaDoDiaComCardio(
    { metaSemCardio: Math.max(metaKcal + treinoKcal, piso), cardioKcal: gasto.cardio, gDoDia: gasto.total, ganhar: meta.objetivo === "ganhar" }, P,
  );
  const alvoDoDia = Math.max(comCardio.meta, piso);
  const cardio = { kcal: gasto.cardio, motivo: comCardio.motivo, aMaisNaMeta: alvoDoDia - Math.max(metaKcal + treinoKcal, piso) };
  const semTreinoKcal = treinoKcal < 0 ? -treinoKcal : 0;
  const faltam = refeicoes.filter((r) => !r.substituida && r.marcada === null);
  const comida = refeicoes.length - faltam.length + fora.filter((f) => f.substituiPlanoRefeicaoId === null).length > 0;
  const planoQueFalta = faltam.reduce((s, r) => s + Math.max(...r.opcoes.map((o) => o.kcal)), 0);
  const restoKcal = alvoDoDia - kcalMarcada;
  const restoProteina = Math.max(alvo.gramas - consumidaG, 0);
  // Decisão 120 (no lugar da 89): as refeições que faltam já vêm ajustadas para a meta do dia, e marcar uma opção
  // registra a versão ajustada (`marcarComida`). Seguindo o plano antigo, o dia fecharia em kcalMarcada + planoQueFalta.
  let restoDoDia: {
    metaKcal: number; restoKcal: number; ajustado: boolean; metaAlcancada: boolean; planoQueFalta: number; seguindoOPlano: number;
    semTreinoKcal: number; treinoKcal: number; metaDoDia: number; respostaTreino: "treinei" | "descanso" | null;
    cardio: typeof cardio;
  } = {
    metaKcal, restoKcal, ajustado: false, metaAlcancada: comida && restoKcal <= 0, planoQueFalta,
    seguindoOPlano: kcalMarcada + planoQueFalta - alvoDoDia, semTreinoKcal,
    treinoKcal, metaDoDia: alvoDoDia, respostaTreino: obterRespostaTreino(db, usuarioId, data), cardio,
  };
  const ajustes = new Map<number, { alvoKcal: number; planoKcal: number; automatico: boolean; opcoes: { numero: number; kcal: number; proteinaG: number | null; itens: { tacoId: number | null; alimento: string; quantidade: number; kcal: number }[] }[] }>();
  if ((comida || Math.abs(alvoDoDia - metaKcal) >= 1) && taco && faltam.length > 0 && planoQueFalta > 0 && restoKcal > 0 && Math.abs(restoKcal - planoQueFalta) / planoQueFalta > P.toleranciaPorcaoAbaixo) {
    const kcalMap = new Map(taco.map((a) => [a.id, a.kcal]));
    const macros = new Map(taco.map((a) => [a.id, { proteinaG: a.proteinaG, carboidratoG: a.carboidratoG, lipidiosG: a.lipidiosG }]));
    for (const r of faltam) {
      const planoR = Math.max(...r.opcoes.map((o) => o.kcal));
      const alvoR = (restoKcal * planoR) / planoQueFalta;
      const protR = (restoProteina * planoR) / planoQueFalta;
      const opcoesR = plano.find((x) => x.id === r.id)!.opcoes.map((o) => {
        const nova = reescalarOpcao(
          o.itens.map((i) => ({ alimento: i.alimento, quantidade: i.quantidade, kcal: i.kcal, tacoId: i.tacoId ?? null })),
          alvoR, alvoR * (1 - P.toleranciaPorcaoAbaixo), kcalMap, P, CARDAPIO, macros, protR,
        );
        const porId = new Map((nova?.itens ?? []).map((i) => [i.tacoId, i]));
        const itens = o.itens.map((i) => {
          const n = i.tacoId ? porId.get(i.tacoId) : undefined;
          return { tacoId: i.tacoId ?? null, alimento: i.alimento, quantidade: n ? n.gramas : i.quantidade, kcal: n ? n.kcal : i.kcal };
        });
        const prot = itens.reduce((s, i) => s + (proteinaItem({ tacoId: i.tacoId, quantidade: i.quantidade }) ?? 0), 0);
        return { numero: o.numero, kcal: itens.reduce((s, i) => s + i.kcal, 0), proteinaG: prot, itens };
      });
      // Decisão 120: o ajuste vale sozinho (marcar a opção registra a versão ajustada) só quando as porções novas ficam
      // dentro do que não gera aviso de refeição longe do plano (decisão 77). Mudança maior continua só sugestão.
      const automatico = opcoesR.every((o) => compararComAsOpcoes({ kcal: o.kcal, proteinaG: null }, r.opcoes, P.avisoRefeicaoForaDoPlanoFracao).avisos.length === 0);
      ajustes.set(r.id, { alvoKcal: alvoR, planoKcal: planoR, opcoes: opcoesR, automatico });
    }
    restoDoDia = { ...restoDoDia, ajustado: true };
  }
  // Decisão 95: gordura e carboidrato do que foi comido (alimentos da TACO/IBGE) contra as metas do dia.
  const gorduraCarbo = (itens: { tacoId?: number | null; quantidade: number | null }[]) =>
    itens.reduce(
      (s, i) => {
        const a = i.tacoId ? porId.get(i.tacoId) : undefined;
        if (!a || !i.quantidade || i.quantidade <= 0) return s;
        const m = macrosDaPorcao(a, i.quantidade);
        return { gorduraG: s.gorduraG + (m.lipidiosG ?? 0), carboidratoG: s.carboidratoG + (m.carboidratoG ?? 0) };
      },
      { gorduraG: 0, carboidratoG: 0 },
    );
  const comidoGC = [
    ...refeicoes
      .filter((r) => !r.substituida && r.marcada !== null)
      .map((r) => gorduraCarbo(r.opcoes.find((o) => o.numero === r.marcada)?.itens ?? [])),
    ...fora.map((f) => gorduraCarbo(f.itens)),
  ].reduce((s, x) => ({ gorduraG: s.gorduraG + x.gorduraG, carboidratoG: s.carboidratoG + x.carboidratoG }), { gorduraG: 0, carboidratoG: 0 });
  const metasGC = metasDeMacros(alvoDoDia, alvo.gramas, P);
  const macros = {
    gordura: { consumidaG: comidoGC.gorduraG, metaG: metasGC.gorduraG },
    carboidrato: { consumidaG: comidoGC.carboidratoG, metaG: metasGC.carboidratoG },
  };
  // Decisão 103: cada opção leva também gordura e carboidrato, para a linha do dia mostrar kcal, P, C e G.
  const refeicoesComAjuste = refeicoes.map((r) => ({ ...r, opcoes: r.opcoes.map((o) => ({ ...o, ...gorduraCarbo(o.itens) })), ajuste: ajustes.get(r.id) ?? null }));
  // Decisão 77: a refeição registrada no lugar de uma do plano é comparada com as opções dela.
  const foraComparada = fora.map((f) => {
    const r = f.substituiPlanoRefeicaoId === null ? null : refeicoes.find((x) => x.id === f.substituiPlanoRefeicaoId);
    return { ...f, ...gorduraCarbo(f.itens), comparacao: r ? compararComAsOpcoes({ kcal: f.kcal, proteinaG: f.proteinaG }, r.opcoes, P.avisoRefeicaoForaDoPlanoFracao) : null };
  });
  return {
    data, metaG: alvo.gramas, gPorKg: alvo.gPorKg, consumidaG, faltaG: Math.max(alvo.gramas - consumidaG, 0), kcalMarcada,
    refeicoes: refeicoesComAjuste, fora: foraComparada, restoDoDia, macros, metaKcal, metaDoDia: alvoDoDia,
  };
}

/**
 * Ajusta uma refeição do plano no próprio dia (decisão 63): "comi 3 ovos em vez de 1". A refeição passa a ser
 * registrada com o que foi comido de verdade (substitui a do plano) e o dia é refechado, então as calorias e a
 * proteína do dia contam o real. As outras exceções do dia (refeições e treinos) continuam como estavam.
 * Com `itens` null, a refeição volta a ser a do plano.
 */
export function ajustarRefeicaoDoDia(
  db: Banco, usuarioId: number, data: unknown, refeicaoId: unknown, itens: unknown, hoje: Data,
  taco: AlimentoTaco[] | null, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO,
) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  const tipo = tipoDoDia(db, usuarioId, d) ?? "util";
  const refeicao = planoDoDia(db, usuarioId, d, tipo).find((x) => x.id === refeicaoId);
  if (!refeicao) invalido("Essa refeição não está no plano desse dia.", { refeicaoId });
  if (itens !== null && (!Array.isArray(itens) || itens.length === 0)) invalido("Informe o que você comeu.");
  // Reconstrói as exceções atuais do dia, trocando só a desta refeição.
  const registro = obterDia(db, usuarioId, d);
  const atuais = listarRefeicoes(db, usuarioId, d)
    .filter((x) => x.substituiPlanoRefeicaoId !== refeicao!.id)
    .map((x) => ({
      nome: x.nome,
      substituiPlanoRefeicaoId: x.substituiPlanoRefeicaoId,
      itens: x.itens.map((i) =>
        i.tacoId && i.quantidade
          ? { tacoId: i.tacoId, quantidade: i.quantidade, apelido: i.alimento }
          : { alimento: i.alimento, quantidade: i.quantidade, unidade: i.unidade, kcal: i.kcal, estimativa: i.origem === "estimativa" },
      ),
    }));
  const refeicoes = itens === null ? atuais : [...atuais, { nome: refeicao!.nome, substituiPlanoRefeicaoId: refeicao!.id, itens }];
  const ajustes = listarAjustesTreino(db, usuarioId, d).map((a) => ({ ...a }));
  // "Voltar ao plano" também desmarca a opção (decisão 120: ela pode ter sido marcada junto com a versão ajustada).
  if (itens === null) marcarOpcaoComida(db, usuarioId, d, refeicao!.id, null);
  let fechamento = salvarDetalhesDoDia(db, usuarioId, d, { refeicoes, ajustes, estimativa: registro?.estimativa ?? false }, hoje, taco, P, C);
  // Decisão 130: desfazer o ajuste de uma refeição não confirma o dia. Sem outra refeição registrada, ele volta a
  // presumido. "Treinei" e cardio não são mudança do plano (decisões 120 e 122); treino trocado, não feito ou com outra
  // duração é, e mantém o dia alterado.
  const mudouTreino = ajustes.some((a) => a.tipo === "trocado" || a.tipo === "nao_feito" || (a.tipo === "feito" && a.minutos !== null));
  if (itens === null && atuais.length === 0 && !mudouTreino) {
    salvarStatusDia(db, usuarioId, d, { status: "presumido" });
    if (d === hoje) limparFechamentoDia(db, usuarioId, d);
    else fechamento = refechar(db, usuarioId, d, P, C);
  }
  return { fechamento, proteina: proteinaDoDia(db, usuarioId, d, hoje, taco, P) };
}

/**
 * Prévia do editor do lápis (decisão 77): calorias e proteína do que a pessoa está montando para uma refeição do
 * plano e a comparação com as opções dela. Não grava nada.
 */
export function previaRefeicaoDoDia(
  db: Banco, usuarioId: number, data: unknown, refeicaoId: unknown, itens: unknown, hoje: Data,
  taco: AlimentoTaco[] | null, P: Parametros = PARAMETROS,
) {
  const d = typeof data === "string" ? validarData(data) : hoje;
  if (!taco) invalido("A tabela TACO não está instalada.");
  if (!Array.isArray(itens)) invalido("Itens inválidos.");
  const pr = proteinaDoDia(db, usuarioId, d, hoje, taco, P);
  const refeicao = pr.refeicoes.find((r) => r.id === refeicaoId);
  if (!refeicao) invalido("Essa refeição não está no plano desse dia.", { refeicaoId });
  let kcal = 0;
  let proteinaG = 0;
  let semProteina = false;
  for (const i of itens as { tacoId?: unknown; quantidade?: unknown }[]) {
    if (typeof i?.quantidade !== "number" || !(i.quantidade > 0)) continue;
    const { alimento, kcal: k } = porcaoTaco(taco!, i.tacoId, i.quantidade);
    kcal += k;
    if (alimento.proteinaG === null) semProteina = true;
    else proteinaG += macrosDaPorcao(alimento, i.quantidade).proteinaG!;
  }
  // Decisão 94: sem a proteína de algum alimento, a refeição não pode ser confirmada como boa.
  const proteinaAvaliada = semProteina ? null : proteinaG;
  const comparacao = compararComAsOpcoes({ kcal, proteinaG: proteinaAvaliada }, refeicao!.opcoes, P.avisoRefeicaoForaDoPlanoFracao);
  return {
    kcal, proteinaG, comparacao,
    boa: refeicaoBoaParaOCardapio(comparacao.avisos, proteinaAvaliada),
    marcada: refeicao!.marcada,
    opcoes: refeicao!.opcoes.map((o) => ({ numero: o.numero, nome: o.nome, kcal: o.kcal })),
  };
}

/**
 * Decisão 94, "adicionar ao cardápio fixo": a refeição que a pessoa comeu, quando é boa (ver `refeicaoBoaParaOCardapio`),
 * entra no cardápio do tipo de dia no lugar da opção `substituirOpcao` da mesma refeição. As outras opções e as outras
 * refeições ficam como estão, e os ids da refeição são mantidos. O dia não muda: o que foi comido continua registrado.
 */
export function adicionarRefeicaoAoCardapio(
  db: Banco, usuarioId: number, data: unknown, refeicaoId: unknown, itens: unknown, substituirOpcao: unknown, hoje: Data,
  taco: AlimentoTaco[] | null, P: Parametros = PARAMETROS,
) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  if (!taco) invalido("A tabela TACO não está instalada.");
  if (!Array.isArray(itens) || itens.length === 0) invalido("Informe o que você comeu.");
  const tipo = tipoDoDia(db, usuarioId, d) ?? "util";
  const planoDoTipo = obterPlanoAlimentar(db, usuarioId, tipo);
  const refeicao = planoDoTipo.find((r) => r.id === refeicaoId);
  if (!refeicao) invalido("Essa refeição não está no plano desse dia.", { refeicaoId });
  if (!refeicao!.opcoes.some((o) => o.numero === substituirOpcao)) invalido("Escolha qual opção do cardápio será trocada.", { substituirOpcao });
  const previa = previaRefeicaoDoDia(db, usuarioId, d, refeicaoId, itens, hoje, taco, P);
  if (!previa.boa) {
    invalido("Esta refeição não está boa para o cardápio: passa muito das calorias das opções ou tem pouca proteína.", { refeicaoId });
  }
  const novaOpcao: ItemAlimento[] = itens.map((i: Record<string, unknown>) => {
    const q = i?.quantidade;
    if (typeof q !== "number" || !(q > 0)) invalido("Informe a quantidade de cada alimento.");
    const { alimento, kcal } = porcaoTaco(taco, i.tacoId, q);
    const nome = typeof i.apelido === "string" && i.apelido.trim() ? i.apelido.trim().slice(0, 60) : alimento.nome;
    return { alimento: nome, quantidade: q, unidade: "g", kcal, tacoId: alimento.id };
  });
  const refeicoesParaSalvar: RefeicaoParaSalvar[] = planoDoTipo.map((r) => ({
    nome: r.nome,
    opcoes: r.opcoes.map((o) =>
      r.id === refeicao!.id && o.numero === substituirOpcao ? { nome: null, itens: novaOpcao } : { nome: o.nome, itens: o.itens },
    ),
  }));
  transacao(db, () => salvarPlanoAlimentar(db, usuarioId, tipo, refeicoesParaSalvar));
  return { cardapio: obterPlanoAlimentar(db, usuarioId, tipo), kcal: previa.kcal, proteinaG: previa.proteinaG, proteina: proteinaDoDia(db, usuarioId, d, hoje, taco, P) };
}

/**
 * Decisão 90: "Não treinei hoje" direto no painel (ou desfaz). Substitui só o ajuste desse treino; as refeições
 * registradas e os outros ajustes do dia continuam. O dia é refechado, e a proteína do dia volta com a sugestão.
 */
export function marcarTreinoNaoFeito(
  db: Banco, usuarioId: number, data: unknown, treinoPlanejadoId: unknown, naoFeito: unknown, hoje: Data,
  taco: AlimentoTaco[] | null, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO,
) {
  if (typeof naoFeito !== "boolean") invalido("Diga se o treino foi feito ou não.");
  return marcarTreinoDoDia(db, usuarioId, data, treinoPlanejadoId, naoFeito ? "nao_feito" : null, hoje, taco, P, C);
}

/**
 * Decisão 120: treino do dia, sem dia fixo. `estado` "feito" marca um treino da pessoa (qualquer um) e a resposta
 * do dia vira "treinei"; `null` desmarca esse treino. "descanso" (ou "nao_feito", nome antigo) diz que não treinou:
 * tira os treinos marcados e guarda "descanso". Sem `treinoPlanejadoId` e com `estado` null, apaga a resposta do dia.
 * Treinar ou descansar não é desvio do plano: o status do dia não muda; o dia é refechado com o gasto real e a
 * proteína do dia volta com o resto do dia já ajustado.
 */
export function marcarTreinoDoDia(
  db: Banco, usuarioId: number, data: unknown, treinoPlanejadoId: unknown, estado: unknown, hoje: Data,
  taco: AlimentoTaco[] | null, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO,
) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  if (estado !== null && estado !== "feito" && estado !== "descanso" && estado !== "nao_feito") invalido("Diga se treinou ou não.");
  return transacao(db, () => {
    const ajustes = listarAjustesTreino(db, usuarioId, d);
    const tirar = (id: number | null) => {
      for (const a of ajustes) if (a.tipo !== "extra" && (id === null || a.treinoPlanejadoId === id)) removerAjusteTreino(db, usuarioId, a.id);
    };
    if (estado === "descanso" || estado === "nao_feito") {
      tirar(null);
      salvarRespostaTreino(db, usuarioId, d, "descanso");
    } else if (treinoPlanejadoId === null || treinoPlanejadoId === undefined) {
      if (estado !== null) invalido("Escolha qual treino você fez.");
      tirar(null);
      salvarRespostaTreino(db, usuarioId, d, null);
    } else {
      const ativo = listarTreinosPlanejados(db, usuarioId).some((t) => t.id === treinoPlanejadoId);
      const jaMarcado = ajustes.some((a) => a.tipo !== "extra" && a.treinoPlanejadoId === treinoPlanejadoId);
      if (!ativo && !jaMarcado) invalido("Esse treino não está na sua lista.", { treinoPlanejadoId });
      tirar(treinoPlanejadoId as number);
      if (estado === "feito") registrarAjusteTreino(db, usuarioId, d, { tipo: "feito", treinoPlanejadoId: treinoPlanejadoId as number, minutos: null });
      const treinou = listarAjustesTreino(db, usuarioId, d).some((a) => a.tipo === "feito" || a.tipo === "trocado");
      salvarRespostaTreino(db, usuarioId, d, treinou ? "treinei" : null);
    }
    const fechamento = refechar(db, usuarioId, d, P, C);
    return { fechamento, proteina: proteinaDoDia(db, usuarioId, d, hoje, taco, P) };
  });
}

/**
 * Decisão 122: cardio feito no dia ("+ Outro treino" → Cardio). Entra como atividade extra: soma no gasto do dia e no
 * déficit. A meta do dia só muda para quem quer ganhar massa (ou se o déficit passaria do limite seguro). Como treinar
 * ou descansar, não é desvio do plano: o status do dia não muda. Devolve a proteína do dia já com a meta nova.
 */
export function registrarCardio(
  db: Banco, usuarioId: number, data: unknown, codigo: unknown, minutos: unknown, hoje: Data,
  taco: AlimentoTaco[] | null, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO,
) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  if (typeof codigo !== "string" || !C.cardio.tipos.some((t) => t.opcoes.some((o) => o.codigo === codigo))) invalido("Escolha o tipo de cardio.", { codigo });
  if (typeof minutos !== "number" || !Number.isInteger(minutos) || minutos <= 0) invalido("Informe quantos minutos durou.", { minutos });
  return transacao(db, () => {
    registrarAjusteTreino(db, usuarioId, d, { tipo: "extra", codigo: codigo as string, minutos: minutos as number, esforco: null });
    // Valida o gasto do dia: cardio que não cabe na rotina desfaz tudo.
    const fechamento = refechar(db, usuarioId, d, P, C);
    return { fechamento, proteina: proteinaDoDia(db, usuarioId, d, hoje, taco, P), cardios: cardiosDoDia(db, usuarioId, d, C) };
  });
}

/** Decisão 122: tira um cardio (atividade extra) do dia. */
export function removerCardio(
  db: Banco, usuarioId: number, data: unknown, id: unknown, hoje: Data,
  taco: AlimentoTaco[] | null, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO,
) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  if (!listarAjustesTreino(db, usuarioId, d).some((a) => a.id === id && a.tipo === "extra")) invalido("Esse cardio não está nesse dia.", { id });
  return transacao(db, () => {
    removerAjusteTreino(db, usuarioId, id as number);
    const fechamento = refechar(db, usuarioId, d, P, C);
    return { fechamento, proteina: proteinaDoDia(db, usuarioId, d, hoje, taco, P), cardios: cardiosDoDia(db, usuarioId, d, C) };
  });
}

/** Decisão 122: atividades extras do dia, para a janela "Treino de hoje". */
function cardiosDoDia(db: Banco, usuarioId: number, data: Data, C: Catalogo) {
  const rotulo = (codigo: string) => {
    for (const t of C.cardio.tipos) {
      const o = t.opcoes.find((x) => x.codigo === codigo);
      if (o) return t.opcoes.length > 1 ? `${t.nome.replace(/ \(.*\)$/, "")} · ${o.rotulo}` : t.nome;
    }
    return C.atividades.find((a) => a.codigo === codigo)?.nome ?? codigo;
  };
  return listarAjustesTreino(db, usuarioId, data).flatMap((a) => (a.tipo === "extra" ? [{ id: a.id, nome: rotulo(a.codigo), minutos: a.minutos }] : []));
}

/**
 * "Comi esta opção" (ou desmarca, com `opcao` null).
 * Decisão 118 (o painel não tem mais "Segui o plano"): num dia sem alterações, marcar todas as refeições do plano
 * confirma o dia, como o antigo "Segui o plano". Desmarcar uma delas volta o dia a presumido. Dias com alteração
 * (status alterado ou pendente) não mudam de status por aqui.
 */
export function marcarComida(
  db: Banco, usuarioId: number, data: unknown, refeicaoId: unknown, opcao: unknown, hoje: Data, taco: AlimentoTaco[] | null,
  P: Parametros = PARAMETROS, C: Catalogo = CATALOGO,
) {
  const d = typeof data === "string" ? validarData(data) : hoje;
  if (d > hoje) invalido("Não dá para marcar um dia que ainda não chegou.");
  const tipo = tipoDoDia(db, usuarioId, d) ?? "util";
  const refeicao = planoDoDia(db, usuarioId, d, tipo).find((r) => r.id === refeicaoId);
  if (!refeicao) invalido("Essa refeição não está no plano desse dia.", { refeicaoId });
  if (opcao !== null && !refeicao!.opcoes.some((o) => o.numero === opcao)) invalido("Opção inválida.", { opcao });
  // Decisão 120: com as porções do dia ajustadas (treino, descanso ou o que já foi comido), marcar a opção registra
  // a versão ajustada, como se a pessoa tivesse dito "comi esta versão".
  const ajuste = opcao === null ? null : proteinaDoDia(db, usuarioId, d, hoje, taco, P).refeicoes.find((r) => r.id === refeicao!.id)?.ajuste;
  const ajusteAuto = ajuste?.automatico ? ajuste.opcoes.find((o) => o.numero === opcao) : undefined;
  if (ajusteAuto && d >= (inicioDoAcompanhamento(db, usuarioId) ?? d)) {
    return transacao(db, () => {
      marcarOpcaoComida(db, usuarioId, d, refeicao!.id, opcao as number);
      const itens = ajusteAuto.itens.map((i) =>
        i.tacoId ? { tacoId: i.tacoId, quantidade: i.quantidade, apelido: i.alimento } : { alimento: i.alimento, quantidade: i.quantidade, unidade: "porção", kcal: i.kcal },
      );
      return ajustarRefeicaoDoDia(db, usuarioId, d, refeicao!.id, itens, hoje, taco, P, C).proteina;
    });
  }
  return transacao(db, () => {
    marcarOpcaoComida(db, usuarioId, d, refeicao!.id, opcao as number | null);
    const pr = proteinaDoDia(db, usuarioId, d, hoje, taco, P);
    const registro = obterDia(db, usuarioId, d);
    const status: StatusDia = registro?.status ?? "presumido";
    const inicio = inicioDoAcompanhamento(db, usuarioId);
    if (!inicio || d < inicio || (status !== "presumido" && status !== "confirmado")) return pr;
    const todas = pr.refeicoes.length > 0 && pr.refeicoes.every((r) => r.marcada !== null || r.substituida);
    if (todas && status === "presumido") {
      seguiOPlano(db, usuarioId, d);
      refechar(db, usuarioId, d, P, C);
    } else if (!todas && status === "confirmado") {
      salvarStatusDia(db, usuarioId, d, { status: "presumido" });
      if (d === hoje) limparFechamentoDia(db, usuarioId, d);
      else refechar(db, usuarioId, d, P, C);
    }
    return pr;
  });
}

export function painel(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, taco: AlimentoTaco[] | null = null) {
  const fichas = fichasDosTreinos(db, usuarioId);
  const meta = obterMetaAtiva(db, usuarioId);
  if (!meta) throw new ErroMotor("CADASTRO_INCOMPLETO", "Conclua o cadastro primeiro.", { item: "meta" });
  const inicio = inicioDoAcompanhamento(db, usuarioId)!;
  const pedemConfirmacao = fecharDiasPassados(db, usuarioId, hoje, P, C);

  const semana = planoDaSemana(db, usuarioId, hoje, P, C);
  const pesos = listarPesos(db, usuarioId, hoje);
  const tendencia = tendenciaAte(pesos, hoje, P);
  const ritmo = ritmoReal(pesos, hoje, P);
  const projecao = projecaoChegada({ pesoTendencia: tendencia?.kg ?? null, pesoAlvo: meta.pesoAlvoKg, ritmo, hoje, ganhar: meta.objetivo === "ganhar" }, P);
  // Progresso até o peso-alvo desde o início do acompanhamento (decisão 53); só para emagrecer.
  const pesoInicial = tendenciaAte(pesos, inicio, P) ?? pesos[0] ?? null;
  const progresso =
    meta.modo !== "manter" && pesoInicial && tendencia
      ? progressoDaMeta({ pesoInicialKg: pesoInicial.kg, pesoAtualKg: tendencia.kg, pesoAlvoKg: meta.pesoAlvoKg })
      : null;

  // Últimos 7 dias (dentro do acompanhamento), do mais recente para o mais antigo.
  const de = [somarDias(hoje, -6), inicio].sort().at(-1)!;
  const registrados = new Map(listarDias(db, usuarioId, de, hoje).map((d) => [d.data, d]));
  const dias: { data: Data; status: StatusDia; saldo: number | null; deficitFeito: number | null; semDetalhes: boolean }[] = [];
  for (let d = hoje; d >= de; d = somarDias(d, -1)) {
    const r = registrados.get(d);
    const status = r?.status ?? "presumido";
    const fechado = Boolean(r?.fechadoEm) && r!.saldo !== null && r!.deficitPlanejado !== null;
    dias.push({
      data: d, status, saldo: r?.fechadoEm ? r.saldo : null,
      deficitFeito: fechado ? deficitFeito(r!.saldo!, r!.deficitPlanejado!) : null,
      semDetalhes: status === "pendente" && prazoExpirado(d, hoje, P),
    });
  }

  // Saldo da semana atual (segunda até hoje), só dias fechados e contabilizados.
  const diasDaSemana = listarDias(db, usuarioId, [semana.segunda, inicio].sort().at(-1)!, hoje).filter((d) => d.fechadoEm);
  const saldoSemana = diasDaSemana.reduce((s, d) => s + (d.saldo !== null ? d.saldo : 0), 0);
  // Decisão 79: o déficit feito na semana e o planejado, para mostrar "déficit de X kcal" ou "superávit".
  const deficitSemana = deficitDoPeriodo(diasDaSemana);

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
      objetivo: meta.objetivo,
      pesoAlvoKg: meta.pesoAlvoKg,
      modo: meta.modo,
      dataAlvo: semana.deficit.dataAlvo,
      deficitDiario: semana.deficit.D,
      ritmoPercentualSemana: semana.deficit.ritmoPercentualSemana,
      metaAtingida: semana.deficit.metaAtingida,
      // Decisão 130: a meta não cabe no que é seguro (ou a data passou); o painel pede uma data nova.
      limite: semana.limite,
    },
    semaforo: semana.semaforo,
    metaCalorica: semana.metaCalorica,
    peso: { tendencia, ultimoRegistro: pesos.at(-1) ?? null, registradoHoje: pesos.at(-1)?.data === hoje },
    ritmoReal: ritmo,
    projecao,
    progresso,
    proteina: proteinaDoDia(db, usuarioId, hoje, hoje, taco, P),
    agua: aguaDoDia(db, usuarioId, hoje, P),
    hojeDia: {
      tipo: tipoHoje,
      status: (hojeReg?.status ?? "presumido") as StatusDia,
      oQueMudou: hojeReg?.oQueMudou ?? null,
      planoKcal: obterPlanoAlimentar(db, usuarioId, tipoHoje).reduce((s, r) => s + r.kcal, 0),
      // Decisão 66: o cardápio se afastou da meta de hoje (a meta muda com o peso e os treinos)?
      cardapioForaDaMeta:
        Math.abs(obterPlanoAlimentar(db, usuarioId, tipoHoje).reduce((s, r) => s + r.kcal, 0) - semana.metaCalorica) / semana.metaCalorica >
        P.toleranciaPorcaoAbaixo,
      // Decisão 120: "Treinei" abre todos os treinos da pessoa (sem dia fixo) para marcar o que fez hoje.
      respostaTreino: obterRespostaTreino(db, usuarioId, hoje),
      // Decisão 122: cardio do dia e os tipos para escolher.
      cardios: cardiosDoDia(db, usuarioId, hoje, C),
      tiposCardio: C.cardio.tipos,
      treinos: listarTreinosPlanejados(db, usuarioId).map((t) => ({
        id: t.id,
        feito: listarAjustesTreino(db, usuarioId, hoje).some((a) => a.tipo === "feito" && a.treinoPlanejadoId === t.id),
        nome: t.aproximado && t.atividadeReal ? t.atividadeReal : nomeAtividade(t.codigo),
        titulo: t.grupoMuscular,
        minutos: t.minutos,
        exercicios: fichas[t.id] ?? [],
      })),
      fechamento: hojeReg?.fechadoEm && hojeReg.saldo !== null
        ? { ingestao: hojeReg.ingestao, gastoReal: hojeReg.gastoReal, saldo: hojeReg.saldo, deficitFeito: deficitFeito(hojeReg.saldo, hojeReg.deficitPlanejado!) }
        : null,
    },
    saldoSemana,
    deficitSemana,
    dias,
    avisos,
    // Pesos dos últimos 30 dias, para o mini gráfico do painel (decisão 60).
    pesosRecentes: pesos.filter((x) => x.data >= somarDias(hoje, -30)),
    // Medidas caseiras (IBGE), para a tela mostrar "3 unidades" ao ajustar uma refeição (decisões 51 e 63).
    medidas: medidasComProprias(db, usuarioId, CARDAPIO.medidas),
  };
}
