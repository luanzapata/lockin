/**
 * Bloco E (SPEC 6.4 e 6.5, decisão 81): no começo de cada semana, o app olha a semana anterior (segunda a domingo)
 * e, se o saldo dela ficou negativo (deslize) ou positivo, oferece as opções do motor. A escolha fica no histórico.
 *
 * - Deslize, "estender": a data de chegada vai para frente (dias extras = dívida ÷ D) e o déficit diário fica igual.
 *   Na meta por data, salva uma nova versão da meta com a data nova; na meta por ritmo, nada muda (a chegada já se
 *   move sozinha, porque o ritmo é o mesmo).
 * - Deslize, "redistribuir": a data fica. Na meta por data, nada a salvar: toda segunda o déficit é recalculado pelo
 *   peso até a data, o que já espalha a diferença pelos dias que faltam (somar a dívida por fora contaria duas vezes).
 *   Na meta por ritmo, a meta passa a ser por data, com a data de chegada de hoje. Vermelho fica bloqueado.
 * - Saldo positivo, "manter" (padrão): o adiantamento fica. "Usar parte da margem": até a fração configurada do saldo
 *   fica liberada na semana seguinte; o que for comido dentro dela não vira deslize (`saldoParaDecisao`).
 * Objetivo "definir o corpo" (déficit zero) não tem deslize nem saldo a decidir.
 */
import type { Catalogo, Parametros } from "../engine/config";
import { CATALOGO, PARAMETROS } from "../engine/config";
import { type Data, inicioDaSemana, somarDias, validarData } from "../engine/datas";
import { opcoesDeslize } from "../engine/deslize";
import { ErroMotor } from "../engine/erros";
import { diasMaisPertoAposConsumo, opcoesSaldoPositivo, saldoParaDecisao } from "../engine/saldoPositivo";
import type { Banco } from "../db/conexao";
import { datasDeDeslizes, listarDias, listarEscolhas, registrarEscolha } from "../db/dias";
import { obterMetaAtiva } from "../db/metas";
import { definirMeta } from "./cadastro";
import { inicioDoAcompanhamento } from "./registroDia";
import { planoDaSemana } from "./semana";

function invalido(mensagem: string, detalhes: Record<string, unknown> = {}): never {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem, detalhes);
}

/** Margem liberada para a semana de `hoje`: a escolha "usar parte da margem" feita no fim da semana anterior. */
export function margemDaSemana(db: Banco, usuarioId: number, hoje: Data): number {
  const domingoAnterior = somarDias(inicioDaSemana(hoje), -1);
  const e = listarEscolhas(db, usuarioId, domingoAnterior, domingoAnterior).find((x) => x.tipo === "saldo" && x.escolhida === "usar_margem");
  const consumo = (e?.opcoes as { consumoKcal?: number } | undefined)?.consumoKcal;
  return typeof consumo === "number" && consumo > 0 ? consumo : 0;
}

/**
 * A decisão pendente da semana passada, ou null quando não há o que decidir (nenhum dia contado, saldo zero,
 * objetivo sem déficit, semana antes do acompanhamento ou escolha já feita).
 */
export function decisaoDaSemanaPassada(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  const meta = obterMetaAtiva(db, usuarioId);
  const inicio = inicioDoAcompanhamento(db, usuarioId);
  if (!meta || meta.modo === "manter" || !inicio) return null;
  const segundaAtual = inicioDaSemana(hoje);
  const domingo = somarDias(segundaAtual, -1);
  const segunda = somarDias(segundaAtual, -7);
  if (inicio > domingo) return null;
  if (listarEscolhas(db, usuarioId, domingo, domingo).length > 0) return null;

  const contados = listarDias(db, usuarioId, inicio > segunda ? inicio : segunda, domingo).filter((d) => d.fechadoEm && d.saldo !== null);
  if (contados.length === 0) return null;
  const saldoSemana = contados.reduce((s, d) => s + d.saldo!, 0);
  const margemUsavel = margemDaSemana(db, usuarioId, domingo);
  const saldo = saldoParaDecisao(saldoSemana, margemUsavel);
  if (Math.round(saldo) === 0) return null;

  const plano = planoDaSemana(db, usuarioId, hoje, P, C);
  // Decisão 130: com a meta fora do limite seguro, primeiro a pessoa escolhe uma data nova (aviso do painel).
  if (plano.limite) return null;
  const D = plano.deficit.D;
  if (!(D > 0)) return null;
  const base = {
    semana: { segunda, domingo }, diasContados: contados.length, saldoSemana, margemUsavel, saldo, modo: meta.modo, D,
    limiteRedistribuicaoKcal: P.redistribuicaoAumentoMaximoKcal,
  };

  if (saldo < 0) {
    const opcoes = opcoesDeslize({
      divida: -saldo, D, G: plano.gMedio, pesoTendencia: plano.pesoTendencia.kg, sexo: plano.corpo.sexo, hoje,
      dataAlvo: plano.deficit.dataAlvo, datasDeslizes: [...datasDeDeslizes(db, usuarioId), domingo],
    }, P);
    return { ...base, tipo: "deslize" as const, deslize: opcoes };
  }
  return { ...base, tipo: "saldo" as const, saldoPositivo: opcoesSaldoPositivo({ saldo, D }, P) };
}

/** Grava a escolha da semana passada e aplica o que ela muda na meta (ver o comentário do arquivo). */
export function escolherDaSemanaPassada(
  db: Banco, usuarioId: number, entrada: Record<string, unknown>, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO,
) {
  validarData(hoje);
  const d = decisaoDaSemanaPassada(db, usuarioId, hoje, P, C);
  if (!d) invalido("Não há escolha pendente da semana passada.");
  const meta = obterMetaAtiva(db, usuarioId)!;
  const escolhida = entrada.escolhida;

  if (d!.tipo === "deslize") {
    const o = d!.deslize!;
    if (escolhida !== "estender" && escolhida !== "redistribuir") invalido("Escolha estender a data ou manter a data.", { escolhida });
    if (o.recomendada === null) invalido("A meta atual está no vermelho. Refaça a meta no Perfil, com uma data mais distante.");
    const opcao = escolhida === "estender" ? o.estender : o.redistribuir;
    if (opcao.bloqueada) invalido("Essa opção está bloqueada: levaria o plano ao vermelho.", { motivo: opcao.motivoBloqueio });
    if (escolhida === "estender" && meta.modo === "data") {
      definirMeta(db, usuarioId, { objetivo: "emagrecer", pesoAlvoKg: meta.pesoAlvoKg, modo: "data", dataAlvo: o.estender.dataAlvo }, hoje, P, C);
    }
    if (escolhida === "redistribuir" && meta.modo === "ritmo") {
      definirMeta(db, usuarioId, { objetivo: "emagrecer", pesoAlvoKg: meta.pesoAlvoKg, modo: "data", dataAlvo: o.redistribuir.dataAlvo }, hoje, P, C);
    }
    registrarEscolha(db, usuarioId, {
      data: d!.semana.domingo, tipo: "deslize", recomendada: o.recomendada, escolhida: escolhida as string,
      opcoes: { saldoSemana: d!.saldoSemana, margemUsavel: d!.margemUsavel, divida: o.divida, estender: o.estender, redistribuir: o.redistribuir, motivo: o.motivo },
    });
    return { tipo: "deslize" as const, escolhida, dataAlvo: opcao.dataAlvo, diasExtras: opcao.diasExtras, aumentoDiarioKcal: opcao.aumentoDiarioKcal };
  }

  const s = d!.saldoPositivo!;
  if (escolhida !== "manter" && escolhida !== "usar_margem") invalido("Escolha manter o plano ou usar parte da margem.", { escolhida });
  let consumoKcal = 0;
  if (escolhida === "usar_margem") {
    consumoKcal = typeof entrada.consumoKcal === "number" ? Math.round(entrada.consumoKcal) : NaN;
    if (!(consumoKcal > 0)) invalido("Informe quantas calorias da margem você quer usar.");
  }
  // Valida o limite da margem (lança CONSUMO_ACIMA_DO_LIMITE acima da fração configurada).
  const diasMaisPerto = diasMaisPertoAposConsumo({ saldo: d!.saldo, D: d!.D, consumoKcal }, P);
  registrarEscolha(db, usuarioId, {
    data: d!.semana.domingo, tipo: "saldo", recomendada: s.padrao, escolhida: escolhida as string,
    opcoes: { saldoSemana: d!.saldoSemana, saldo: d!.saldo, manter: s.manter, usarMargem: s.usarMargem, consumoKcal },
  });
  return { tipo: "saldo" as const, escolhida, consumoKcal, diasMaisPerto };
}
