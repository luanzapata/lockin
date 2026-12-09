/**
 * Regras do cadastro que dependem de mais de uma tabela (SPEC 3): rotina que fecha em 24 h,
 * treinos que cabem no tempo de descanso/TV e meta segura.
 */
import { validarPesoAlvo } from "../engine/basal";
import { CATALOGO, type Catalogo, PARAMETROS, type Parametros } from "../engine/config";
import type { Data } from "../engine/datas";
import type { PlanoDeficit } from "../engine/deficit";
import { ErroMotor } from "../engine/erros";
import { type BlocoRotina, buscarAtividade, faixaDeEsforco, situacaoOrcamento } from "../engine/gasto";
import { metaDaSemana } from "../engine/metaCalorica";
import { type Cor, type MotivoSemaforo, avaliarSemaforo, corPorRitmo } from "../engine/semaforo";
import { type SugestaoDatas, sugerirDatas } from "../engine/sugestao";
import type { Banco } from "../db/conexao";
import { type DefinicaoMeta, salvarMeta } from "../db/metas";
import { listarPesos } from "../db/pesos";
import {
  type NovoTreinoPlanejado, type TipoDia, inserirTreinoPlanejado, listarTreinosPlanejados, obterBlocosDoPerfil,
  obterDiasDaSemana, registrarPedidoAtividade, salvarBlocosDoPerfil, salvarDiasDaSemana,
} from "../db/rotina";
import { obterPerfil } from "../db/usuarios";
import { comPesoDeChegada, exigirCorpo, exigirTriagemLiberada, gastoDaSemana, tendenciaAte, deficitDaMeta } from "./semana";

function minutosSentado(blocos: BlocoRotina[], P: Parametros): number {
  return blocos.filter((b) => b.codigo === P.categoriaSubstituidaPorTreino).reduce((s, b) => s + b.minutos, 0);
}

/**
 * Confere, para cada dia da semana, se os treinos cabem no tempo de descanso/TV do perfil do dia.
 * Recebe os dados propostos (ainda não salvos) para validar antes de gravar.
 */
function verificarTreinosCabem(
  tipos: (TipoDia | null)[],
  blocos: Record<TipoDia, BlocoRotina[]>,
  treinos: { minutos: number; diasDaSemana: number[] }[],
  P: Parametros,
): void {
  tipos.forEach((tipo, dia) => {
    if (tipo === null || blocos[tipo].length === 0) return;
    const usados = treinos.filter((t) => t.diasDaSemana.includes(dia)).reduce((s, t) => s + t.minutos, 0);
    const disponivel = minutosSentado(blocos[tipo], P);
    if (usados > disponivel) {
      throw new ErroMotor("TREINO_NAO_CABE", "Os treinos deste dia não cabem no tempo de descanso/TV. Ajuste a rotina de 24 h.", {
        diaDaSemana: dia, minutosTreino: usados, minutosDisponiveis: disponivel,
      });
    }
  });
}

function blocosAtuais(db: Banco, usuarioId: number): Record<TipoDia, BlocoRotina[]> {
  return { util: obterBlocosDoPerfil(db, usuarioId, "util"), folga: obterBlocosDoPerfil(db, usuarioId, "folga") };
}

/** SPEC 3.3: o orçamento precisa fechar em 24 h, e os treinos já cadastrados precisam continuar cabendo. */
export function salvarRotina(db: Banco, usuarioId: number, tipo: TipoDia, blocos: BlocoRotina[], P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): void {
  const s = situacaoOrcamento(blocos, C);
  if (!s.fecha) throw new ErroMotor("ORCAMENTO_NAO_FECHA", "A rotina precisa somar exatamente 24 horas.", { ...s });
  verificarTreinosCabem(obterDiasDaSemana(db, usuarioId), { ...blocosAtuais(db, usuarioId), [tipo]: blocos }, listarTreinosPlanejados(db, usuarioId), P);
  salvarBlocosDoPerfil(db, usuarioId, tipo, blocos);
}

export function salvarTiposDaSemana(db: Banco, usuarioId: number, tipos: TipoDia[], P: Parametros = PARAMETROS): void {
  verificarTreinosCabem(tipos, blocosAtuais(db, usuarioId), listarTreinosPlanejados(db, usuarioId), P);
  salvarDiasDaSemana(db, usuarioId, tipos);
}

/** SPEC 3.4: valida atividade, esforço e espaço na rotina; registra o pedido se a atividade for aproximada. */
export function adicionarTreino(db: Banco, usuarioId: number, t: NovoTreinoPlanejado, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): number {
  buscarAtividade(t.codigo, C);
  faixaDeEsforco(t.esforco, P);
  if (!Number.isInteger(t.minutos) || t.minutos <= 0) throw new ErroMotor("ENTRADA_INVALIDA", "Duração do treino inválida.", { minutos: t.minutos });
  if (t.diasDaSemana.length === 0 || t.diasDaSemana.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    throw new ErroMotor("ENTRADA_INVALIDA", "Escolha os dias da semana do treino.", { dias: t.diasDaSemana });
  }
  verificarTreinosCabem(obterDiasDaSemana(db, usuarioId), blocosAtuais(db, usuarioId), [...listarTreinosPlanejados(db, usuarioId), t], P);
  const id = inserirTreinoPlanejado(db, usuarioId, t);
  if (t.aproximado && t.atividadeReal) registrarPedidoAtividade(db, usuarioId, t.atividadeReal, t.codigo);
  return id;
}

export interface PreviaMeta {
  deficit: PlanoDeficit;
  cor: Cor;
  motivos: MotivoSemaforo[];
  /** false quando a rotina ainda não foi preenchida: só o critério de ritmo foi avaliado. */
  semaforoCompleto: boolean;
  metaCalorica: number | null;
  sugestao: SugestaoDatas | null;
}

/**
 * SPEC 3.2: mostra o semáforo da meta antes de salvar (usado em tempo real na tela).
 * Se a rotina já estiver completa, avalia o semáforo inteiro; senão, só o ritmo.
 */
export function previaDaMeta(db: Banco, usuarioId: number, def: DefinicaoMeta, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): PreviaMeta {
  const perfil = obterPerfil(db, usuarioId);
  const corpo = exigirCorpo(perfil);
  exigirTriagemLiberada(perfil, corpo.nascimento, hoje, P);
  const imc = validarPesoAlvo(def.pesoAlvoKg, corpo.alturaCm, P);
  if (!imc.aceito) {
    throw new ErroMotor("META_INSEGURA", "O peso-alvo fica abaixo do IMC mínimo aceito.", { imc: imc.imc, imcMinimo: imc.imcMinimo });
  }
  const pt = tendenciaAte(listarPesos(db, usuarioId, hoje), hoje, P);
  if (!pt) throw new ErroMotor("CADASTRO_INCOMPLETO", "Registre seu peso antes de definir a meta.", { item: "peso" });

  // Gasto médio previsto, se a rotina já estiver completa.
  let gMedio: number | null = null;
  try {
    gMedio = gastoDaSemana(db, usuarioId, hoje, P, C, hoje).gMedio;
  } catch (e) {
    if (!(e instanceof ErroMotor && e.codigo === "CADASTRO_INCOMPLETO")) throw e;
  }

  const deficit = deficitDaMeta(def, pt.kg, hoje, P, gMedio);

  if (gMedio === null) {
    const r = comPesoDeChegada(corPorRitmo(deficit.ritmoPercentualSemana, P), def, corpo.alturaCm, P);
    return {
      deficit, cor: r.cor, motivos: r.motivos, semaforoCompleto: false, metaCalorica: null,
      sugestao: r.cor === "vermelho" && def.objetivo !== "ganhar" ? sugerirDatas({ pesoTendencia: pt.kg, pesoAlvo: def.pesoAlvoKg, hoje, G: null, sexo: corpo.sexo }, P) : null,
    };
  }
  const s = comPesoDeChegada(avaliarSemaforo({ ritmoPercentualSemana: deficit.ritmoPercentualSemana, G: gMedio, D: deficit.D, sexo: corpo.sexo }, P), def, corpo.alturaCm, P);
  return {
    deficit, cor: s.cor, motivos: s.motivos, semaforoCompleto: true, metaCalorica: metaDaSemana(Array(7).fill(gMedio), deficit.D, P).meta,
    sugestao: s.cor === "vermelho" && def.objetivo !== "ganhar" ? sugerirDatas({ pesoTendencia: pt.kg, pesoAlvo: def.pesoAlvoKg, hoje, G: gMedio, sexo: corpo.sexo }, P) : null,
  };
}

/**
 * SPEC 3.2 e princípio 6: uma meta vermelha não é aceita. Retorna a prévia e o id salvo,
 * ou lança META_INSEGURA com a sugestão de data mais distante.
 */
export function definirMeta(db: Banco, usuarioId: number, def: DefinicaoMeta, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  const previa = previaDaMeta(db, usuarioId, def, hoje, P, C);
  if (previa.cor === "vermelho") {
    const mensagem = def.objetivo === "ganhar"
      ? "Este peso de chegada passa para a obesidade pela OMS (IMC 30). Escolha um peso menor."
      : "Esta meta está no vermelho. Escolha uma data mais distante.";
    throw new ErroMotor("META_INSEGURA", mensagem, {
      motivos: previa.motivos, sugestao: previa.sugestao,
    });
  }
  const id = salvarMeta(db, usuarioId, def, P.versao, hoje);
  return { id, previa };
}
