/**
 * Resumos diário, semanal e mensal (SPEC 6.6). Só leem os dados e chamam o motor; nada é gravado,
 * exceto o fechamento automático dos dias passados (decisão 39), feito antes de montar o resumo.
 */
import { CATALOGO, type Catalogo, PARAMETROS, type Parametros } from "../engine/config";
import { type Data, diaDaSemana, inicioDaSemana, somarDias, validarData } from "../engine/datas";
import { type StatusDia, entraNasMedias, prazoExpirado } from "../engine/dia";
import { ErroMotor } from "../engine/erros";
import { type Treino, gastoDoDia } from "../engine/gasto";
import { gastoTotal } from "../engine/metaCalorica";
import { pesoTendencia, projecaoChegada, ritmoReal } from "../engine/peso";
import { aderencia, corDoDia, deficitDoPeriodo, deficitFeito, feedbackDaSemana, feedbackDoDia, impactoEmDias, metaSemanalBatida } from "../engine/resumo";
import type { Banco } from "../db/conexao";
import { listarAjustesTreino, listarDias, listarEscolhas, obterDia } from "../db/dias";
import { obterMetaAtiva } from "../db/metas";
import { listarPesos } from "../db/pesos";
import { obterBlocosDoPerfil } from "../db/rotina";
import { treinosDoDia } from "./diaADia";
import { exigirDiaValido, fecharDiasPassados, inicioDoAcompanhamento, proteinaDoDia } from "./registroDia";
import { planoDaSemana, type PlanoSemana, treinosDaSemana } from "./semana";
import type { AlimentoTaco } from "./taco";

const maior = (a: Data, b: Data) => (a > b ? a : b);
const menor = (a: Data, b: Data) => (a < b ? a : b);

function exigirInicio(db: Banco, usuarioId: number): Data {
  const inicio = inicioDoAcompanhamento(db, usuarioId);
  if (!inicio) throw new ErroMotor("CADASTRO_INCOMPLETO", "Conclua o cadastro primeiro.", { item: "meta" });
  return inicio;
}

interface DiaDoPeriodo {
  data: Data;
  status: StatusDia;
  semDetalhes: boolean;
  /** Números do fechamento; null quando o dia não foi fechado (pendente ou hoje ainda em andamento). */
  ingestao: number | null;
  gastoReal: number | null;
  deficitPlanejado: number | null;
  saldo: number | null;
  /** Decisão 79: déficit feito (negativo = superávit). */
  deficitFeito: number | null;
}

/** Dias do período dentro do acompanhamento. Hoje só entra se já tiver algum registro. */
function diasDoPeriodo(db: Banco, usuarioId: number, de: Data, ate: Data, hoje: Data, P: Parametros): DiaDoPeriodo[] {
  const inicio = exigirInicio(db, usuarioId);
  const a = maior(de, inicio);
  const b = menor(ate, hoje);
  if (a > b) return [];
  const registrados = new Map(listarDias(db, usuarioId, a, b).map((d) => [d.data, d]));
  const dias: DiaDoPeriodo[] = [];
  for (let d = a; d <= b; d = somarDias(d, 1)) {
    const r = registrados.get(d);
    if (d === hoje && !r) continue;
    const status = r?.status ?? "presumido";
    const fechado = Boolean(r?.fechadoEm) && r!.saldo !== null;
    dias.push({
      data: d, status, semDetalhes: status === "pendente" && prazoExpirado(d, hoje, P),
      ingestao: fechado ? r!.ingestao : null, gastoReal: fechado ? r!.gastoReal : null,
      deficitPlanejado: fechado ? r!.deficitPlanejado : null, saldo: fechado ? r!.saldo : null,
      deficitFeito: fechado ? deficitFeito(r!.saldo!, r!.deficitPlanejado!) : null,
    });
  }
  return dias;
}

function nomeAtividade(codigo: string, C: Catalogo): string {
  return C.atividades.find((a) => a.codigo === codigo)?.nome ?? codigo;
}

/** Calorias líquidas de treino (acima do que seria gasto sentado no mesmo tempo) de um dia. */
function kcalTreinos(plano: PlanoSemana, db: Banco, usuarioId: number, data: Data, treinos: Treino[], P: Parametros, C: Catalogo): number {
  if (treinos.length === 0) return 0;
  const tipo = plano.tipos[diaDaSemana(data)]!;
  return gastoDoDia({ tmb: plano.tmb.tmb, orcamento: obterBlocosDoPerfil(db, usuarioId, tipo), treinos }, C, P).kcalTreinoLiquido;
}

/** Decisão 120: calorias médias dos treinos num dia (cada treino entra com vezes por semana ÷ 7). */
function kcalMedia(
  plano: PlanoSemana, db: Banco, usuarioId: number, data: Data, treinos: { codigo: string; minutos: number; vezesPorSemana: number }[], P: Parametros, C: Catalogo,
): number {
  return treinos.reduce((s, t) => s + (t.vezesPorSemana / 7) * kcalTreinos(plano, db, usuarioId, data, [{ codigo: t.codigo, minutos: t.minutos }], P, C), 0);
}

const media = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null);

/** Um dia entra na conta da proteína do período só se a pessoa marcou alguma refeição (ou registrou uma fora do plano). */
const temRegistro = (pr: ReturnType<typeof proteinaDoDia>) => pr.refeicoes.some((r) => r.marcada !== null) || pr.fora.length > 0;

// ---------- Diário ----------

export function resumoDiario(db: Banco, usuarioId: number, data: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, taco: AlimentoTaco[] | null = null) {
  const d = exigirDiaValido(db, usuarioId, data, hoje);
  fecharDiasPassados(db, usuarioId, hoje, P, C);
  const plano = planoDaSemana(db, usuarioId, d, P, C);
  const pr = proteinaDoDia(db, usuarioId, d, hoje, taco, P);
  const r = obterDia(db, usuarioId, d);
  const status: StatusDia = r?.status ?? "presumido";
  const fechado = Boolean(r?.fechadoEm) && r!.saldo !== null;
  // Decisão 120: sem dia fixo, o planejado é a frequência da semana; o previsto do dia é a média (vezes ÷ 7).
  const planejados = treinosDaSemana(db, usuarioId);
  const realizados = status === "pendente" ? null : treinosDoDia(db, usuarioId, d);

  let numeros = null;
  if (fechado) {
    const total = gastoTotal(r!.gastoReal!, r!.ingestao!, P.tef);
    numeros = {
      ingestao: r!.ingestao!,
      gastoSemDigestao: r!.gastoReal!,
      gastoTotal: total,
      deficitRealizado: total - r!.ingestao!,
      deficitPlanejado: r!.deficitPlanejado!,
      saldo: r!.saldo!,
      deficitFeito: deficitFeito(r!.saldo!, r!.deficitPlanejado!),
      impactoDias: impactoEmDias(r!.saldo!, r!.deficitPlanejado!),
      // Decisão 89: quanto o que foi comido ficou acima (positivo) ou abaixo da meta de calorias do dia.
      comeuMenosMeta: r!.ingestao! - plano.metaCalorica,
      // Decisão 100: verde (na meta ou perto), amarelo ou vermelho.
      cor: corDoDia(r!.ingestao!, plano.metaCalorica, P.diaVerdeFracao, P.diaAmareloFracao),
    };
  }
  return {
    data: d,
    hoje,
    tipo: plano.tipos[diaDaSemana(d)]!,
    status,
    oQueMudou: r?.oQueMudou ?? null,
    estimativa: r?.estimativa ?? false,
    semDetalhes: status === "pendente" && prazoExpirado(d, hoje, P),
    emAndamento: d === hoje && !fechado,
    metaCalorica: plano.metaCalorica,
    semaforo: plano.semaforo.cor,
    numeros,
    // Proteína do dia: meta e o que foi marcado como comido (só o que a pessoa registrou).
    proteina: { metaG: pr.metaG, consumidaG: pr.consumidaG, registrado: temRegistro(pr) },
    feedback: feedbackDoDia({
      comeu: numeros ? numeros.ingestao : null,
      metaKcal: plano.metaCalorica,
      proteina: { metaG: pr.metaG, consumidaG: pr.consumidaG, registrado: temRegistro(pr) },
      gordura: pr.macros.gordura,
      temTreinoPlanejado: planejados.length > 0,
      treinou: realizados === null ? null : realizados.length > 0,
      // Refeição pulada (registro sem alimentos) não é avaliada.
      refeicoes: pr.fora.flatMap((f) => (f.comparacao && f.itens.length > 0 ? [{ nome: f.nome, avisos: f.comparacao.avisos }] : [])),
    }, P.feedbackFolgaFracao),
    treinos: {
      planejados: planejados.map((t) => ({ nome: nomeAtividade(t.codigo, C), minutos: t.minutos, vezesPorSemana: t.vezesPorSemana })),
      realizados: realizados?.map((t) => ({ nome: nomeAtividade(t.codigo, C), minutos: t.minutos })) ?? null,
      kcalPrevista: kcalMedia(plano, db, usuarioId, d, planejados, P, C),
      // Sem resposta (e não pendente), o dia conta a média dos treinos: o real é igual ao previsto.
      kcalReal: realizados ? kcalTreinos(plano, db, usuarioId, d, realizados, P, C) : status === "pendente" ? null : kcalMedia(plano, db, usuarioId, d, planejados, P, C),
    },
  };
}

// ---------- Semanal ----------

export function resumoSemanal(db: Banco, usuarioId: number, data: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, taco: AlimentoTaco[] | null = null) {
  if (typeof data !== "string") throw new ErroMotor("ENTRADA_INVALIDA", "Data inválida.", { data });
  validarData(data);
  const inicio = exigirInicio(db, usuarioId);
  fecharDiasPassados(db, usuarioId, hoje, P, C);
  const segunda = inicioDaSemana(data);
  const domingo = somarDias(segunda, 6);
  if (domingo < inicio || segunda > hoje) throw new ErroMotor("ENTRADA_INVALIDA", "Essa semana está fora do acompanhamento.", { segunda });
  const plano = planoDaSemana(db, usuarioId, menor(domingo, hoje), P, C);
  const dias = diasDoPeriodo(db, usuarioId, segunda, domingo, hoje, P);

  // Treinos: só nos dias já contabilizados (fechados); pendentes ficam de fora, como no saldo.
  // Decisão 120: planejados = a frequência da semana; feitos = os marcados. O previsto de cada dia é a média dos
  // treinos; o real, o que foi marcado (sem resposta, a média).
  const semanaDeTreinos = treinosDaSemana(db, usuarioId);
  const t = { planejados: 0, feitos: 0, naoFeitos: 0, trocados: 0, extras: 0, kcalPrevista: 0, kcalReal: 0 };
  for (const d of dias) {
    if (d.saldo === null) continue;
    const ajustes = listarAjustesTreino(db, usuarioId, d.data);
    t.feitos += ajustes.filter((a) => a.tipo === "feito").length;
    t.trocados += ajustes.filter((a) => a.tipo === "trocado").length;
    t.extras += ajustes.filter((a) => a.tipo === "extra").length;
    const mediaDia = kcalMedia(plano, db, usuarioId, d.data, semanaDeTreinos, P, C);
    const feitos = treinosDoDia(db, usuarioId, d.data);
    t.kcalPrevista += mediaDia;
    t.kcalReal += feitos === null ? mediaDia : kcalTreinos(plano, db, usuarioId, d.data, feitos, P, C);
  }
  t.planejados = Math.round(semanaDeTreinos.reduce((s, x) => s + x.vezesPorSemana, 0));
  t.naoFeitos = Math.max(t.planejados - t.feitos - t.trocados, 0);

  // Proteína: dias já chegados do período com alguma refeição marcada; a meta soma só esses dias.
  const proteinaDias: { data: Data; consumidaG: number; metaG: number }[] = [];
  const gordura = { consumidaG: 0, metaG: 0 };
  for (let d = maior(segunda, inicio); d <= menor(domingo, hoje); d = somarDias(d, 1)) {
    const pr = proteinaDoDia(db, usuarioId, d, hoje, taco, P);
    if (!temRegistro(pr)) continue;
    proteinaDias.push({ data: d, consumidaG: pr.consumidaG, metaG: pr.metaG });
    gordura.consumidaG += pr.macros.gordura.consumidaG;
    gordura.metaG += pr.macros.gordura.metaG;
  }
  const proteina = {
    consumidaG: proteinaDias.reduce((s, d) => s + d.consumidaG, 0),
    metaG: proteinaDias.reduce((s, d) => s + d.metaG, 0),
    dias: proteinaDias,
  };

  const contabilizados = dias.filter((d) => d.saldo !== null);
  const saldo = contabilizados.reduce((s, d) => s + d.saldo!, 0);
  const nasMedias = contabilizados.filter((d) => entraNasMedias(d.status));
  const mediaComeu = media(nasMedias.map((d) => d.ingestao!));
  const cor = (comeu: number) => corDoDia(comeu, plano.metaCalorica, P.diaVerdeFracao, P.diaAmareloFracao);
  return {
    segunda,
    domingo,
    hoje,
    metaCalorica: plano.metaCalorica,
    deficitPlanejado: plano.deficit.D,
    semaforo: plano.semaforo.cor,
    // Decisão 101: cada dia fechado ganha a cor do dia (decisão 100); a semana, a cor da média por dia.
    dias: dias.map((d) => ({ ...d, cor: d.ingestao !== null && d.status !== "pendente" ? cor(d.ingestao) : null })),
    cor: mediaComeu === null ? null : cor(mediaComeu),
    feedback: feedbackDaSemana({
      mediaComeu,
      metaKcal: plano.metaCalorica,
      proteina: { metaG: proteina.metaG, consumidaG: proteina.consumidaG, dias: proteinaDias.length },
      gordura: proteinaDias.length ? gordura : null,
      treinosNaoFeitos: t.naoFeitos,
    }, P.feedbackFolgaFracao),
    proteina,
    treinos: { ...t, efeitoLiquido: t.kcalReal - t.kcalPrevista },
    saldo,
    deficitDoPeriodo: deficitDoPeriodo(contabilizados),
    metaBatida: metaSemanalBatida(contabilizados.map((d) => d.saldo!)),
    impactoDias: impactoEmDias(saldo, plano.deficit.D),
    aderencia: aderencia(dias),
    semDetalhes: dias.filter((d) => d.semDetalhes).map((d) => d.data),
    medias: {
      ingestao: mediaComeu,
      gastoSemDigestao: media(nasMedias.map((d) => d.gastoReal!)),
      // O gasto total por dia (o mesmo número do "Gastou" do resumo do dia).
      gasto: media(nasMedias.map((d) => gastoTotal(d.gastoReal!, d.ingestao!, P.tef))),
    },
  };
}

// ---------- Mensal ----------

export function resumoMensal(db: Banco, usuarioId: number, mes: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  if (typeof mes !== "string" || !/^\d{4}-\d{2}$/.test(mes)) throw new ErroMotor("ENTRADA_INVALIDA", "Mês inválido (use AAAA-MM).", { mes });
  const de = validarData(`${mes}-01`);
  let ate = de;
  while (somarDias(ate, 1).slice(0, 7) === mes) ate = somarDias(ate, 1);
  const inicio = exigirInicio(db, usuarioId);
  if (ate < inicio || de > hoje) throw new ErroMotor("ENTRADA_INVALIDA", "Esse mês está fora do acompanhamento.", { mes });
  fecharDiasPassados(db, usuarioId, hoje, P, C);
  const meta = obterMetaAtiva(db, usuarioId)!;
  const referencia = menor(ate, hoje);

  const todos = listarPesos(db, usuarioId);
  const registros = new Map(todos.map((p) => [p.data, p.kg]));
  const serie: { data: Data; kg: number | null; tendencia: number | null }[] = [];
  for (let d = de; d <= referencia; d = somarDias(d, 1)) {
    serie.push({ data: d, kg: registros.get(d) ?? null, tendencia: pesoTendencia(todos.filter((p) => p.data <= d), d, P) });
  }
  const comTendencia = serie.filter((s) => s.tendencia !== null);
  const ritmo = ritmoReal(todos.filter((p) => p.data <= referencia), referencia, P);
  const tendenciaFinal = comTendencia.at(-1)?.tendencia ?? null;

  const dias = diasDoPeriodo(db, usuarioId, de, ate, hoje, P);
  const contabilizados = dias.filter((d) => d.saldo !== null);
  const saldo = contabilizados.reduce((s, d) => s + d.saldo!, 0);
  const D = contabilizados.at(-1)?.deficitPlanejado ?? null;

  return {
    mes,
    de,
    ate,
    hoje,
    pesoAlvoKg: meta.pesoAlvoKg,
    peso: {
      serie,
      inicio: comTendencia[0]?.tendencia ?? null,
      fim: tendenciaFinal,
      variacao: comTendencia.length >= 2 ? tendenciaFinal! - comTendencia[0]!.tendencia! : null,
    },
    ritmoReal: ritmo,
    projecao: projecaoChegada({ pesoTendencia: tendenciaFinal, pesoAlvo: meta.pesoAlvoKg, ritmo, hoje: referencia, ganhar: meta.objetivo === "ganhar" }, P),
    aderencia: aderencia(dias),
    saldo,
    deficitDoPeriodo: deficitDoPeriodo(contabilizados),
    impactoDias: D !== null ? impactoEmDias(saldo, D) : null,
    escolhas: listarEscolhas(db, usuarioId, de, ate),
  };
}
