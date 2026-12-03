/**
 * Fluxo do cadastro em etapas, usado pelas telas (SPEC 3 e decisões 23, 25 e 32):
 * corpo → triagem → meta (prévia) → rotina → treinos → alimentação → preferências → revisão.
 * Cada etapa só é concluída quando o que ela exige está salvo. A meta fica como rascunho até a revisão
 * final, quando o semáforo completo (com rotina e treinos) decide se ela pode ser salva.
 */
import { medidasComProprias } from "./alimentosProprios";
import {
  CARDAPIO, type Cardapio, CATALOGO, type Catalogo, type ConfigTreino, PARAMETROS, type Parametros, type Sexo, TREINO,
} from "../engine/config";
import { diasDaFrequencia, type FichaProposta, modeloDeFicha, montarTreino } from "../engine/treino";
import { type CardapioProposto, montarCardapio, reescalarOpcao } from "../engine/cardapio";
import { type Data, diasEntre, idadeEmAnos, validarData } from "../engine/datas";
import { ErroMotor } from "../engine/erros";
import { type BlocoRotina, MINUTOS_DO_DIA, selecionarVariante } from "../engine/gasto";
import { verificarPlanoAlimentar } from "../engine/metaCalorica";
import { avaliarTriagem } from "../engine/triagem";
import { type RespostasDia, rotinaDasRespostas } from "../engine/rotinaSimples";
import { imc } from "../engine/basal";
import { macrosDaPorcao } from "../engine/alimentos";
import { faixaPesoSaudavel, type Objetivo, progressoDaMeta, proteinaDiaria, sugerirObjetivo } from "../engine/objetivo";
import {
  alvoDoNivel, gorduraComOPeso, gorduraPelaCintura, gorduraPeloImc, NIVEIS_GORDURA, recomposicaoMantendoOPeso, ritmoDeGordura, type NivelGordura, niveisDeDefinicao, pesoParaGordura,
  progressoDaGordura,
} from "../engine/gordura";
import { sugerirDatas } from "../engine/sugestao";
import { opcoesDeGanho, pesoMaximoDeChegada } from "../engine/ganho";
import {
  type ItemAlimento, obterPlanoAlimentar, type RefeicaoPlano, obterPreferenciaDieta, type RefeicaoParaSalvar, salvarPlanoAlimentar, salvarPreferenciaDieta,
} from "../db/alimentacao";
import { type Banco, agoraIso, transacao } from "../db/conexao";
import {
  comObjetivo, type DefinicaoMeta, type GorduraDaMeta, historicoDeMetas, listarCinturas, type Meta, obterMetaAtiva, registrarCintura,
} from "../db/metas";
import { listarPesos, registrarPeso } from "../db/pesos";
import {
  type TipoDia, desativarTreinoPlanejado, fichasDosTreinos, listarTreinosPlanejados, obterBlocosDoPerfil, obterDiasDaSemana,
  obterPreferenciaTreino, salvarFicha, salvarPreferenciaTreino,
} from "../db/rotina";
import {
  ETAPAS_CADASTRO, type EtapaCadastro, obterPerfil, salvarDadosCorpo, salvarEtapaCadastro, salvarPreferencias, salvarTriagem,
} from "../db/usuarios";
import { adicionarTreino, definirMeta, previaDaMeta, type PreviaMeta, salvarRotina, salvarTiposDaSemana } from "./cadastro";
import { type AlimentoTaco, porcaoTaco } from "./taco";
import { exigirCorpo, exigirTriagemLiberada, fazMusculacao, gastoDaSemana, tendenciaAte, planoDaSemana } from "./semana";

// ---------- Datas e validação de entrada ----------

/** Data de hoje no fuso do usuário (SPEC 3.7: o fuso define quando o dia fecha). */
export function hojeNoFuso(fuso: string, agora: Date = new Date()): Data {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

function invalido(mensagem: string, detalhes: Record<string, unknown> = {}): never {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem, detalhes);
}

function numeroPositivo(v: unknown, nome: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) invalido(`Informe ${nome} (um número maior que zero).`, { nome });
  return v;
}

function texto(v: unknown, nome: string): string {
  if (typeof v !== "string" || v.trim() === "") invalido(`Informe ${nome}.`, { nome });
  return v.trim();
}

function booleano(v: unknown, nome: string): boolean {
  if (typeof v !== "boolean") invalido(`Responda: ${nome}.`, { nome });
  return v;
}

function tipoDia(v: unknown): TipoDia {
  if (v !== "util" && v !== "folga") invalido("Tipo de dia inválido.", { tipo: v });
  return v;
}

// ---------- Etapas ----------

const indice = (e: EtapaCadastro) => ETAPAS_CADASTRO.indexOf(e);

function etapaAtual(db: Banco, usuarioId: number): EtapaCadastro {
  return obterPerfil(db, usuarioId).etapaCadastro;
}

/** Só avança: refazer uma etapa anterior não apaga o progresso. */
function avancarPara(db: Banco, usuarioId: number, etapa: EtapaCadastro): void {
  if (indice(etapa) > indice(etapaAtual(db, usuarioId))) salvarEtapaCadastro(db, usuarioId, etapa);
}

function exigirEtapaLiberada(db: Banco, usuarioId: number, etapa: EtapaCadastro): void {
  const atual = etapaAtual(db, usuarioId);
  if (indice(etapa) > indice(atual)) {
    throw new ErroMotor("CADASTRO_INCOMPLETO", "Conclua as etapas anteriores primeiro.", { etapa, atual });
  }
}

function tiposUsados(db: Banco, usuarioId: number): TipoDia[] {
  return [...new Set(obterDiasDaSemana(db, usuarioId).filter((t): t is TipoDia => t !== null))];
}

/**
 * Confere o que a etapa exige e libera a próxima. As etapas "treinos" e "preferencias" não exigem nada
 * (treino é opcional; preferências têm valor padrão). A revisão é concluída por `concluirCadastro`.
 */
export function concluirEtapa(db: Banco, usuarioId: number, etapa: EtapaCadastro, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): EtapaCadastro {
  exigirEtapaLiberada(db, usuarioId, etapa);
  const perfil = obterPerfil(db, usuarioId);
  switch (etapa) {
    case "corpo":
      exigirCorpo(perfil);
      if (listarPesos(db, usuarioId, hoje).length === 0) throw new ErroMotor("CADASTRO_INCOMPLETO", "Informe seu peso de hoje.", { item: "peso" });
      break;
    case "triagem":
      exigirTriagemLiberada(perfil, exigirCorpo(perfil).nascimento, hoje, P);
      break;
    case "meta":
      if (!obterRascunhoMeta(db, usuarioId)) throw new ErroMotor("CADASTRO_INCOMPLETO", "Defina sua meta.", { item: "meta" });
      break;
    case "rotina":
      gastoDaSemana(db, usuarioId, hoje, P, C, hoje);
      break;
    case "alimentacao":
      for (const t of tiposUsados(db, usuarioId)) {
        if (obterPlanoAlimentar(db, usuarioId, t).length === 0) {
          throw new ErroMotor("CADASTRO_INCOMPLETO", `Informe o plano alimentar do dia ${t === "util" ? "útil" : "de folga"}.`, { item: "alimentacao", tipo: t });
        }
      }
      break;
    case "treinos":
    case "preferencias":
      break;
    case "revisao":
    case "concluido":
      throw new ErroMotor("ENTRADA_INVALIDA", "A revisão é concluída ao salvar a meta.", { etapa });
  }
  let proxima = ETAPAS_CADASTRO[indice(etapa) + 1]!;
  // Decisão 52: a etapa de preferências saiu da tela; vale o padrão do Brasil (horário de Brasília e kg).
  if (proxima === "preferencias") proxima = "revisao";
  avancarPara(db, usuarioId, proxima);
  return proxima;
}

// ---------- Etapa 1: corpo (SPEC 3.1) ----------

export interface EntradaCorpo {
  sexo: Sexo;
  nascimento: Data;
  alturaCm: number;
  pesoKg: number;
  gordura?: { percentual: number; metodo: string } | null;
}

export function salvarCorpo(db: Banco, usuarioId: number, e: EntradaCorpo, hoje: Data): void {
  if (e.sexo !== "masculino" && e.sexo !== "feminino") invalido("Escolha o sexo biológico.", { campo: "sexo" });
  validarData(texto(e.nascimento, "a data de nascimento"));
  if (e.nascimento >= hoje) invalido("A data de nascimento precisa ser anterior a hoje.", { campo: "nascimento" });
  const alturaCm = numeroPositivo(e.alturaCm, "a altura em cm");
  const pesoKg = numeroPositivo(e.pesoKg, "o peso em kg");
  let gordura: EntradaCorpo["gordura"] = null;
  if (e.gordura) {
    const percentual = numeroPositivo(e.gordura.percentual, "o percentual de gordura");
    if (percentual >= 100) invalido("O percentual de gordura precisa ser menor que 100.", { campo: "gordura" });
    gordura = { percentual, metodo: texto(e.gordura.metodo, "o método de medição da gordura") };
  }
  transacao(db, () => {
    salvarDadosCorpo(db, usuarioId, { sexo: e.sexo, nascimento: e.nascimento, alturaCm, gordura });
    registrarPeso(db, usuarioId, hoje, pesoKg);
  });
  concluirEtapa(db, usuarioId, "corpo", hoje);
}

// ---------- Etapa 2: triagem (SPEC 3.6 e decisão 23) ----------

export interface EntradaTriagem {
  gravidezOuAmamentacao: boolean;
  historicoTranstornoAlimentar: boolean;
  condicaoQueExigeAcompanhamento: boolean;
}

export function responderTriagem(db: Banco, usuarioId: number, e: EntradaTriagem, hoje: Data, P: Parametros = PARAMETROS) {
  exigirEtapaLiberada(db, usuarioId, "triagem");
  const respostas = {
    gravidezOuAmamentacao: booleano(e.gravidezOuAmamentacao, "gravidez ou amamentação"),
    historicoTranstornoAlimentar: booleano(e.historicoTranstornoAlimentar, "histórico de transtorno alimentar"),
    condicaoQueExigeAcompanhamento: booleano(e.condicaoQueExigeAcompanhamento, "condição de saúde que exige acompanhamento"),
  };
  salvarTriagem(db, usuarioId, respostas);
  const corpo = exigirCorpo(obterPerfil(db, usuarioId));
  const r = avaliarTriagem({ idade: idadeEmAnos(corpo.nascimento, hoje), ...respostas }, P);
  if (r.liberado) concluirEtapa(db, usuarioId, "triagem", hoje, P);
  return r;
}

// ---------- Etapa 3: meta (prévia e rascunho; decisões 25 e 32) ----------

/** Peso tendência de hoje: é o peso de referência dos objetivos de manter o peso (decisão 47). */
function pesoDeReferencia(db: Banco, usuarioId: number, hoje: Data, P: Parametros): number {
  const pt = tendenciaAte(listarPesos(db, usuarioId, hoje), hoje, P);
  if (!pt) throw new ErroMotor("CADASTRO_INCOMPLETO", "Registre seu peso antes de definir a meta.", { item: "peso" });
  return Math.round(pt.kg * 10) / 10;
}

/** Cintura opcional enviada junto com a meta (decisão 92): vazio = usar a última medida. */
function cinturaDaEntrada(v: unknown): number | null {
  return v === null || v === undefined || v === "" ? null : numeroPositivo(v, "a cintura em cm");
}

/**
 * Gordura de hoje (decisão 92): a medida do cadastro, se o método for confiável; senão, a estimativa pela cintura
 * (a enviada agora ou a última registrada). Decisão 113: sem cintura, a estimativa pelo IMC e pela idade (a cintura
 * é opcional e só melhora a conta).
 */
function gorduraDeHoje(db: Banco, usuarioId: number, cinturaCm: number | null, hoje: Data, P: Parametros) {
  const corpo = exigirCorpo(obterPerfil(db, usuarioId));
  if (corpo.gordura && P.metodosGorduraConfiaveis.includes(corpo.gordura.metodo)) {
    return { pct: corpo.gordura.percentual, metodo: "medida" as const, cinturaCm: null };
  }
  const cm = cinturaCm ?? listarCinturas(db, usuarioId).at(-1)?.cm ?? null;
  if (cm === null) {
    const pesoKg = pesoDeReferencia(db, usuarioId, hoje, P);
    const pct = gorduraPeloImc({ sexo: corpo.sexo, pesoKg, alturaCm: corpo.alturaCm, idade: idadeEmAnos(corpo.nascimento, hoje) }, P);
    if (!(pct > 0 && pct < 100)) return null;
    return { pct, metodo: "imc" as const, cinturaCm: null };
  }
  const pct = gorduraPelaCintura({ sexo: corpo.sexo, alturaCm: corpo.alturaCm, cinturaCm: cm }, P);
  if (!(pct > 0 && pct < 100)) invalido("Confira a medida da cintura: com ela a estimativa de gordura fica fora do possível.", { campo: "cintura" });
  return { pct, metodo: "cintura" as const, cinturaCm: cm };
}

const umaCasa = (v: number) => Math.round(v * 10) / 10;

function lerDefinicaoMeta(db: Banco, usuarioId: number, d: unknown, hoje: Data, P: Parametros): DefinicaoMeta {
  const e = (d ?? {}) as Record<string, unknown>;
  const objetivo = e.objetivo ?? "emagrecer";
  // "manter" foi unido a "definir o corpo" (decisão 49).
  if (objetivo === "recomposicao" || objetivo === "manter") {
    const pesoRef = pesoDeReferencia(db, usuarioId, hoje, P);
    if (e.nivel === null || e.nivel === undefined || e.nivel === "") return { objetivo: "recomposicao", pesoAlvoKg: pesoRef, modo: "manter" };
    // Decisão 92: nível de definição → meta de % de gordura, peso de chegada e data.
    if (!NIVEIS_GORDURA.includes(e.nivel as NivelGordura)) invalido("Escolha o nível de definição.", { campo: "nivel" });
    const nivel = e.nivel as NivelGordura;
    const g = gorduraDeHoje(db, usuarioId, cinturaDaEntrada(e.cinturaCm), hoje, P);
    if (!g) invalido("Informe a medida da cintura para o app estimar a sua gordura de hoje.", { campo: "cintura" });
    const corpo = exigirCorpo(obterPerfil(db, usuarioId));
    const alvoPct = alvoDoNivel(nivel, corpo.sexo, P);
    const inicialPct = umaCasa(g.pct);
    if (alvoPct >= inicialPct) invalido("Você já está nesse nível de definição. Escolha outro ou só manter.", { campo: "nivel" });
    // Decisão 116: chegar a esse % mantendo o peso de hoje; a data sai do ganho de massa magra por semana.
    if (e.caminho === "manter") {
      const r = recomposicaoMantendoOPeso({ pesoKg: pesoRef, inicialPct, alvoPct, hoje }, P)!;
      return { objetivo: "recomposicao", pesoAlvoKg: pesoRef, modo: "manter", dataAlvo: r.dataAlvo, gordura: { inicialPct, alvoPct, nivel, metodo: g.metodo } };
    }
    return {
      objetivo: "recomposicao",
      pesoAlvoKg: umaCasa(pesoParaGordura({ pesoKg: pesoRef, gorduraAtualPct: inicialPct, gorduraAlvoPct: alvoPct })),
      modo: "data",
      dataAlvo: validarData(texto(e.dataAlvo, "a data para chegar")),
      gordura: { inicialPct, alvoPct, nivel, metodo: g.metodo },
    };
  }
  // Decisão 111: ganhar massa, com peso de chegada e um dos dois ritmos do app ("devagar" ou "rapido").
  if (objetivo === "ganhar") {
    const pesoAlvoKg = numeroPositivo(e.pesoAlvoKg, "o peso de chegada em kg");
    const pesoRef = pesoDeReferencia(db, usuarioId, hoje, P);
    if (pesoAlvoKg <= pesoRef) invalido(`O peso de chegada precisa ser maior que o de hoje (${String(pesoRef).replace(".", ",")} kg).`, { campo: "pesoAlvoKg" });
    const opcao = opcoesDeGanho(P).find((o) => o.codigo === e.ritmoGanho);
    if (!opcao) invalido("Escolha o ritmo de ganho.", { campo: "ritmoGanho" });
    return { objetivo, pesoAlvoKg, modo: "ritmo", ritmo: { unidade: "percentual", valor: opcao.ritmoPctSemana } };
  }
  if (objetivo !== "emagrecer") invalido("Escolha o seu objetivo.", { campo: "objetivo" });
  const pesoAlvoKg = numeroPositivo(e.pesoAlvoKg, "o peso-alvo em kg");
  if (e.modo === "data") return { objetivo, pesoAlvoKg, modo: "data", dataAlvo: validarData(texto(e.dataAlvo, "a data-alvo")) };
  if (e.modo === "ritmo") {
    const r = (e.ritmo ?? {}) as Record<string, unknown>;
    if (r.unidade !== "kg" && r.unidade !== "percentual") invalido("Escolha o ritmo em kg ou em % por semana.", { campo: "ritmo" });
    return { objetivo, pesoAlvoKg, modo: "ritmo", ritmo: { unidade: r.unidade, valor: numeroPositivo(r.valor, "o ritmo semanal") } };
  }
  invalido("Escolha definir a meta por data ou por ritmo.", { campo: "modo" });
}

/**
 * Decisão 92: a gordura de hoje e os níveis de definição para escolher, cada um com a meta de %, o peso de chegada
 * estimado e a data sugerida (a primeira verde do semáforo, ou a primeira que não é vermelha).
 */
export function niveisDeDefinicaoDoCadastro(
  db: Banco, usuarioId: number, e: Record<string, unknown>, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO,
) {
  exigirEtapaLiberada(db, usuarioId, "meta");
  const corpo = exigirCorpo(obterPerfil(db, usuarioId));
  const pesoKg = pesoDeReferencia(db, usuarioId, hoje, P);
  const g = gorduraDeHoje(db, usuarioId, cinturaDaEntrada(e.cinturaCm), hoje, P);
  const ultimaCintura = listarCinturas(db, usuarioId).at(-1) ?? null;
  if (!g) return { gorduraPct: null, metodo: null, pesoKg, ultimaCintura, niveis: [] };
  let G: number | null = null;
  try {
    G = gastoDaSemana(db, usuarioId, hoje, P, C, hoje).gMedio;
  } catch (erro) {
    if (!(erro instanceof ErroMotor && erro.codigo === "CADASTRO_INCOMPLETO")) throw erro;
  }
  const gorduraPct = umaCasa(g.pct);
  return {
    gorduraPct, metodo: g.metodo, pesoKg, ultimaCintura,
    niveis: niveisDeDefinicao({ sexo: corpo.sexo, pesoKg, gorduraAtualPct: gorduraPct }, P).map((n) => {
      if (!n.disponivel) return { ...n, dataSugerida: null, ritmo: null, mantendoOPeso: null };
      const pesoAlvoKg = umaCasa(n.pesoAlvoKg!);
      const datas = sugerirDatas({ pesoTendencia: pesoKg, pesoAlvo: pesoAlvoKg, hoje, G, sexo: corpo.sexo }, P);
      const dataSugerida = datas.primeiraVerde ?? datas.primeiraSegura;
      // Decisão 113: quanto de gordura sai por semana e por mês até a data sugerida.
      return {
        ...n, pesoAlvoKg, dataSugerida,
        ritmo: dataSugerida ? ritmoDeGordura({ inicialPct: gorduraPct, alvoPct: n.alvoPct, hoje, dataAlvo: dataSugerida }) : null,
        // Decisão 116: o mesmo nível sem perder peso (trocando gordura por músculo), com a data estimada.
        mantendoOPeso: recomposicaoMantendoOPeso({ pesoKg, inicialPct: gorduraPct, alvoPct: n.alvoPct, hoje }, P),
      };
    }),
  };
}

/** Onde a pessoa quer chegar, para a tela mostrar o destino (decisão 47). */
export interface DestinoObjetivo {
  objetivo: Objetivo;
  pesoAtualKg: number;
  pesoAlvoKg: number;
  imcAtual: number;
  imcAlvo: number;
  faixaSaudavel: { minKg: number; maxKg: number };
  proteina: { gramas: number; gPorKg: number; pesoBaseKg: number; musculacao: boolean };
  /** Decisão 126: quantas vezes por semana a pessoa faz musculação, pelos treinos cadastrados (0 = nenhuma). */
  musculacaoPorSemana: number;
  cinturaCm: number | null;
  /** Decisão 92: % de gordura do começo e a meta do nível escolhido (só em definir o corpo com nível). */
  gordura: (GorduraDaMeta & { ritmo: ReturnType<typeof ritmoDeGordura> }) | null;
  /** Decisão 116: chegar ao % de gordura mantendo o peso de hoje (sem déficit). */
  mantendoOPeso: boolean;
}

export type PreviaObjetivo = PreviaMeta & { destino: DestinoObjetivo };

/** Decisão 126: sessões de musculação por semana, somando os treinos ativos do grupo "Musculação". */
function musculacaoPorSemana(db: Banco, usuarioId: number, C: Catalogo = CATALOGO): number {
  const musculacao = new Set(C.atividades.filter((a) => a.grupo === "Musculação").map((a) => a.codigo));
  return listarTreinosPlanejados(db, usuarioId).filter((t) => musculacao.has(t.codigo)).reduce((n, t) => n + t.diasDaSemana.length, 0);
}

/**
 * Decisão 126: a meta ativa avaliada como o painel a avalia, pela semana (peso tendência de segunda-feira e déficit
 * contado da segunda). Assim o Perfil, a Dieta e o painel mostram a mesma cor e as mesmas calorias, e a cor não
 * muda de um dia para o outro no meio da semana. Os dias que faltam são contados de hoje.
 */
export function previaDaSemana(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): PreviaMeta {
  const meta = obterMetaAtiva(db, usuarioId);
  if (!meta) throw new ErroMotor("CADASTRO_INCOMPLETO", "Conclua o cadastro primeiro.", { item: "meta" });
  const s = planoDaSemana(db, usuarioId, hoje, P, C);
  const deficit = { ...s.deficit, diasRestantes: s.deficit.metaAtingida ? 0 : Math.max(diasEntre(hoje, s.deficit.dataAlvo), 0) };
  const pt = tendenciaAte(listarPesos(db, usuarioId, hoje), hoje, P) ?? s.pesoTendencia;
  return {
    deficit, cor: s.semaforo.cor, motivos: s.semaforo.motivos, semaforoCompleto: true, metaCalorica: s.metaCalorica,
    sugestao: s.semaforo.cor === "vermelho" && meta.objetivo !== "ganhar" && meta.modo !== "manter"
      ? sugerirDatas({ pesoTendencia: pt.kg, pesoAlvo: meta.pesoAlvoKg, hoje, G: s.gMedio, sexo: s.corpo.sexo }, P)
      : null,
  };
}

function destinoDaMeta(db: Banco, usuarioId: number, def: DefinicaoMeta, hoje: Data, P: Parametros): DestinoObjetivo {
  const corpo = exigirCorpo(obterPerfil(db, usuarioId));
  const pesoAtualKg = tendenciaAte(listarPesos(db, usuarioId, hoje), hoje, P)!.kg;
  const cinturas = listarCinturas(db, usuarioId);
  return {
    objetivo: def.objetivo,
    pesoAtualKg,
    pesoAlvoKg: def.pesoAlvoKg,
    imcAtual: imc(pesoAtualKg, corpo.alturaCm),
    imcAlvo: imc(def.pesoAlvoKg, corpo.alturaCm),
    faixaSaudavel: faixaPesoSaudavel(corpo.alturaCm, P),
    proteina: proteinaDiaria({ objetivo: def.objetivo, pesoAtualKg, pesoAlvoKg: def.pesoAlvoKg, musculacao: fazMusculacao(db, usuarioId) }, P),
    musculacaoPorSemana: musculacaoPorSemana(db, usuarioId),
    cinturaCm: cinturas.at(-1)?.cm ?? null,
    gordura: "gordura" in def
      ? { ...def.gordura, ritmo: ritmoDeGordura({ inicialPct: def.gordura.inicialPct, alvoPct: def.gordura.alvoPct, hoje, dataAlvo: def.dataAlvo }) }
      : null,
    mantendoOPeso: def.modo === "manter",
  };
}

export function previaMeta(db: Banco, usuarioId: number, def: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): PreviaObjetivo {
  exigirEtapaLiberada(db, usuarioId, "meta");
  const definicao = lerDefinicaoMeta(db, usuarioId, def, hoje, P);
  return { ...previaDaMeta(db, usuarioId, definicao, hoje, P, C), destino: destinoDaMeta(db, usuarioId, definicao, hoje, P) };
}

/** A cintura medida para a meta (decisão 92) entra no acompanhamento, uma por dia. */
function guardarCinturaDaMeta(db: Banco, usuarioId: number, def: unknown, hoje: Data) {
  const cm = cinturaDaEntrada((def as Record<string, unknown> | null)?.cinturaCm);
  if (cm !== null) registrarCintura(db, usuarioId, hoje, cm);
}

export function obterRascunhoMeta(db: Banco, usuarioId: number): DefinicaoMeta | null {
  // Decisão 126: o rascunho só vale durante o cadastro. Depois dele, a meta é sempre a ativa (um rascunho que tenha
  // sobrado não muda a Dieta nem o cardápio às escondidas).
  if (etapaAtual(db, usuarioId) === "concluido") return null;
  const l = db.prepare("SELECT definicao_json FROM rascunho_meta WHERE usuario_id = ?").get(usuarioId) as { definicao_json: string } | undefined;
  return l ? comObjetivo(JSON.parse(l.definicao_json)) : null;
}

/**
 * "Não sei qual é o meu objetivo" (decisões 47 e 49): sugestão pelo IMC e pela cintura (opcional, fica guardada).
 * A pessoa escolhe depois.
 */
export function sugerirObjetivoDoCadastro(db: Banco, usuarioId: number, e: Record<string, unknown>, hoje: Data, P: Parametros = PARAMETROS) {
  exigirEtapaLiberada(db, usuarioId, "meta");
  const corpo = exigirCorpo(obterPerfil(db, usuarioId));
  const cinturaCm = e.cinturaCm === null || e.cinturaCm === undefined || e.cinturaCm === "" ? null : numeroPositivo(e.cinturaCm, "a cintura em cm");
  if (cinturaCm !== null) registrarCintura(db, usuarioId, hoje, cinturaCm);
  return sugerirObjetivo({ pesoKg: pesoDeReferencia(db, usuarioId, hoje, P), alturaCm: corpo.alturaCm, sexo: corpo.sexo, cinturaCm }, P);
}

/**
 * Guarda a meta escolhida até a revisão. Decisão 54: nesta etapa não há veredito; se a meta é segura depende
 * também do gasto com rotina e treinos, então o semáforo completo aparece na alimentação e na revisão, e meta
 * vermelha continua sem ser salva (princípio 6: `concluirCadastro` recusa). Peso-alvo com IMC baixo segue bloqueado.
 */
export function guardarRascunhoMeta(db: Banco, usuarioId: number, def: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): PreviaObjetivo {
  exigirEtapaLiberada(db, usuarioId, "meta");
  if (etapaAtual(db, usuarioId) === "concluido") {
    throw new ErroMotor("ENTRADA_INVALIDA", "O cadastro já foi concluído: mude a meta em Perfil, \"Mudar o objetivo ou a meta\".", { item: "meta" });
  }
  const definicao = lerDefinicaoMeta(db, usuarioId, def, hoje, P);
  const previa = previaMeta(db, usuarioId, definicao, hoje, P, C);
  guardarCinturaDaMeta(db, usuarioId, def, hoje);
  db.prepare(
    `INSERT INTO rascunho_meta (usuario_id, definicao_json, atualizado_em) VALUES (?, ?, ?)
     ON CONFLICT (usuario_id) DO UPDATE SET definicao_json = excluded.definicao_json, atualizado_em = excluded.atualizado_em`,
  ).run(usuarioId, JSON.stringify(definicao), agoraIso());
  concluirEtapa(db, usuarioId, "meta", hoje, P, C);
  return previa;
}

// ---------- Etapa 4: rotina de 24 h (SPEC 3.3) ----------

export function salvarRotinaDoCadastro(db: Banco, usuarioId: number, tipo: unknown, blocos: unknown, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): void {
  exigirEtapaLiberada(db, usuarioId, "rotina");
  if (!Array.isArray(blocos)) invalido("Rotina inválida.");
  const lista: BlocoRotina[] = blocos.map((b: Record<string, unknown>) => {
    const minutos = b?.minutos;
    if (typeof minutos !== "number" || !Number.isInteger(minutos) || minutos < 0) invalido("Os minutos de cada atividade precisam ser um número inteiro.", { bloco: b });
    return { codigo: texto(b.codigo, "a atividade da rotina"), minutos };
  });
  salvarRotina(db, usuarioId, tipoDia(tipo), lista.filter((b) => b.minutos > 0), P, C);
}

// ---------- Etapa 4 por perguntas (decisão 50) ----------

function lerRespostasDia(v: unknown, tipo: TipoDia): RespostasDia {
  const e = (v ?? {}) as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === "number" ? x : x === null || x === undefined || x === "" ? 0 : Number.NaN);
  const codigo = (x: unknown) => (typeof x === "string" && x ? x : null);
  return {
    sonoHoras: num(e.sonoHoras),
    trabalho: tipo === "util" ? codigo(e.trabalho) : null,
    trabalhoHoras: tipo === "util" ? num(e.trabalhoHoras) : 0,
    deslocamento: tipo === "util" ? codigo(e.deslocamento) : null,
    deslocamentoMinutos: tipo === "util" ? num(e.deslocamentoMinutos) : 0,
    tarefasMinutos: num(e.tarefasMinutos),
  };
}

/**
 * Salva a rotina a partir das perguntas: os tipos dos 7 dias e, para cada tipo usado, as respostas do dia.
 * O orçamento de 24 h é montado pelo motor (`rotinaDasRespostas`) e passa pelas mesmas conferências.
 */
export function salvarRotinaPorPerguntas(
  db: Banco, usuarioId: number, e: Record<string, unknown>, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO,
): void {
  exigirEtapaLiberada(db, usuarioId, "rotina");
  const tipos = e.tipos;
  if (!Array.isArray(tipos) || tipos.length !== 7) invalido("Escolha o tipo dos 7 dias da semana.");
  const usados = [...new Set((tipos as unknown[]).map(tipoDia))];
  const respostas: Partial<Record<TipoDia, RespostasDia>> = {};
  transacao(db, () => {
    for (const t of usados) {
      const r = lerRespostasDia(e[t], t);
      let blocos;
      try {
        blocos = rotinaDasRespostas(r, C, P);
      } catch (erro) {
        if (erro instanceof ErroMotor) throw new ErroMotor(erro.codigo, `${t === "util" ? "Dia de trabalho" : "Dia de folga"}: ${erro.message}`, erro.detalhes);
        throw erro;
      }
      salvarRotina(db, usuarioId, t, blocos, P, C);
      respostas[t] = r;
    }
    salvarTiposDaSemana(db, usuarioId, (tipos as unknown[]).map(tipoDia), P);
    db.prepare(
      `INSERT INTO preferencia_rotina (usuario_id, respostas_json, atualizado_em) VALUES (?, ?, ?)
       ON CONFLICT (usuario_id) DO UPDATE SET respostas_json = excluded.respostas_json, atualizado_em = excluded.atualizado_em`,
    ).run(usuarioId, JSON.stringify(respostas), agoraIso());
    concluirEtapa(db, usuarioId, "rotina", hoje, P, C);
  });
}

function respostasDaRotina(db: Banco, usuarioId: number): Partial<Record<TipoDia, RespostasDia>> | null {
  const l = db.prepare("SELECT respostas_json FROM preferencia_rotina WHERE usuario_id = ?").get(usuarioId) as { respostas_json: string } | undefined;
  return l ? JSON.parse(l.respostas_json) : null;
}

/** `tipos[0]` = segunda ... `tipos[6]` = domingo. */
export function salvarDiasDoCadastro(db: Banco, usuarioId: number, tipos: unknown, P: Parametros = PARAMETROS): void {
  exigirEtapaLiberada(db, usuarioId, "rotina");
  if (!Array.isArray(tipos) || tipos.length !== 7) invalido("Escolha o tipo dos 7 dias da semana.");
  salvarTiposDaSemana(db, usuarioId, tipos.map(tipoDia), P);
}

// ---------- Etapa 5: treinos (SPEC 3.4) ----------

export function adicionarTreinoDoCadastro(db: Banco, usuarioId: number, t: Record<string, unknown>, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): number {
  exigirEtapaLiberada(db, usuarioId, "treinos");
  // Decisão 120: a pessoa diz quantas vezes por semana (os dias ficam por conta dela); `diasDaSemana` ainda é aceito.
  const dias = t.vezesPorSemana !== undefined ? diasDaFrequencia(t.vezesPorSemana as number)[0] : t.diasDaSemana;
  if (!Array.isArray(dias)) invalido("Diga quantas vezes por semana você faz esse treino.");
  const aproximado = t.aproximado === true;
  return adicionarTreino(
    db, usuarioId,
    {
      codigo: texto(t.codigo, "a atividade"),
      minutos: t.minutos as number,
      esforco: t.esforco as number,
      diasDaSemana: dias as number[],
      grupoMuscular: typeof t.grupoMuscular === "string" && t.grupoMuscular.trim() ? t.grupoMuscular.trim() : null,
      aproximado,
      atividadeReal: aproximado ? texto(t.atividadeReal, "o nome da atividade que você pratica") : null,
    },
    P, C,
  );
}

export function varianteDoTreino(grupo: unknown, esforco: unknown, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  return selecionarVariante(texto(grupo, "a atividade"), esforco as number, C, P);
}

export function removerTreino(db: Banco, usuarioId: number, treinoId: unknown): void {
  if (typeof treinoId !== "number" || !Number.isInteger(treinoId)) invalido("Treino inválido.", { treinoId });
  desativarTreinoPlanejado(db, usuarioId, treinoId);
}

// ---------- Etapa 5: montador de treino (SPEC 3.8, decisões 30 e 46) ----------

export interface RespostasTreino {
  diasDisponiveis: number[];
  diasPorSemana: number;
  minutos: number;
  local: string;
  nivel: string;
  divisao: string;
  /** Decisão 107; respostas antigas, sem foco, ficam com o corpo todo. */
  foco: string;
}

export function lerRespostasTreino(e: Record<string, unknown>): RespostasTreino {
  // Decisão 120: o montador não pergunta mais os dias livres; sem eles, a semana toda está disponível.
  const dias = e.diasDisponiveis === undefined ? [0, 1, 2, 3, 4, 5, 6] : e.diasDisponiveis;
  if (!Array.isArray(dias) || dias.some((d) => typeof d !== "number")) invalido("Marque os dias em que você pode treinar.", { campo: "diasDisponiveis" });
  const inteiro = (v: unknown, nome: string) => (typeof v === "number" && Number.isInteger(v) ? v : invalido(`Informe ${nome}.`, { campo: nome }));
  return {
    diasDisponiveis: [...new Set(dias as number[])].sort((a, b) => a - b),
    diasPorSemana: inteiro(e.diasPorSemana, "quantos dias quer treinar"),
    minutos: inteiro(e.minutos, "o tempo de cada treino"),
    // Decisão 49: o montador parte do princípio de que a pessoa treina em academia.
    local: e.local === undefined ? "academia" : texto(e.local, "onde você treina"),
    nivel: texto(e.nivel, "há quanto tempo você treina"),
    divisao: typeof e.divisao === "string" && e.divisao ? e.divisao : "auto",
    foco: e.foco === undefined ? "equilibrado" : texto(e.foco, "o foco do treino"),
  };
}

function trocasDoTreino(v: unknown): Record<string, string> {
  if (v === undefined || v === null) return {};
  if (typeof v !== "object" || Array.isArray(v) || Object.values(v).some((x) => typeof x !== "string")) invalido("Trocas de exercício inválidas.");
  return v as Record<string, string>;
}

function fichaDasRespostas(r: RespostasTreino, trocas: Record<string, string>, T: ConfigTreino): FichaProposta {
  return montarTreino({ ...r, local: r.local as FichaProposta["local"], trocas }, T);
}

/** Propõe a ficha a partir das respostas (e guarda as respostas para a próxima vez). */
export function proporTreino(db: Banco, usuarioId: number, e: Record<string, unknown>, T: ConfigTreino = TREINO): FichaProposta {
  exigirEtapaLiberada(db, usuarioId, "treinos");
  const respostas = lerRespostasTreino(e);
  const ficha = fichaDasRespostas(respostas, trocasDoTreino(e.trocas), T);
  salvarPreferenciaTreino(db, usuarioId, respostas);
  return ficha;
}

/**
 * Salva a ficha montada: cada treino (A, B, C...) vira um treino planejado nos seus dias, com a atividade do
 * local (o MET vem do catálogo) e a ficha de exercícios. Uma ficha montada antes é substituída; treinos
 * informados à mão (corrida, futebol...) continuam. Tudo passa pela conferência de que o treino cabe na rotina.
 * O esforço guardado é o limite da faixa moderada (decisão 46): as cargas do ACSM 2009 para 8 a 12 repetições
 * são moderadas, e a atividade do local tem um MET só, então o esforço não muda as calorias.
 */
export function salvarTreinoMontado(
  db: Banco, usuarioId: number, e: Record<string, unknown>, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, T: ConfigTreino = TREINO,
): FichaProposta {
  exigirEtapaLiberada(db, usuarioId, "treinos");
  const respostas = lerRespostasTreino(e);
  const ficha = fichaDasRespostas(respostas, trocasDoTreino(e.trocas), T);
  transacao(db, () => {
    for (const id of Object.keys(fichasDosTreinos(db, usuarioId))) desativarTreinoPlanejado(db, usuarioId, Number(id));
    for (const t of ficha.treinos) {
      const id = adicionarTreino(
        db, usuarioId,
        {
          codigo: ficha.atividade, minutos: ficha.minutos, esforco: P.intensidadeModeradaMaximo, diasDaSemana: t.diasDaSemana,
          grupoMuscular: `Treino ${t.letra}: ${t.nome}`,
        },
        P, C,
      );
      salvarFicha(db, id, t.exercicios.map(({ grupo, nome, series, repeticoes, descanso }) => ({ grupo, nome, series, repeticoes, descanso })));
    }
    salvarPreferenciaTreino(db, usuarioId, respostas);
  });
  return ficha;
}

// ---------- Ficha própria, editada pela pessoa (decisão 75) ----------

const textoCurto = (v: unknown, nome: string, max: number) => {
  const t = texto(v, nome);
  if (t.length > max) invalido(`${nome[0]!.toUpperCase()}${nome.slice(1)} pode ter até ${max} letras.`, { nome });
  return t;
};

/**
 * Salva a ficha exatamente como a pessoa montou: treinos (A, B...) com nome, dias, duração e exercícios com séries,
 * repetições e descanso. Cada treino vira um treino planejado de musculação (o MET do catálogo dá as calorias) e a
 * ficha fica guardada. Substitui a ficha anterior; cardio e esportes informados à parte continuam.
 */
export function salvarFichaPropria(
  db: Banco, usuarioId: number, e: Record<string, unknown>, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, T: ConfigTreino = TREINO,
) {
  exigirEtapaLiberada(db, usuarioId, "treinos");
  if (!Array.isArray(e.treinos) || e.treinos.length === 0) invalido("Monte pelo menos um treino.");
  // Decisão 120: com `vezesPorSemana`, a ficha inteira tem uma frequência e as sessões se revezam entre os treinos.
  const rodizio = e.vezesPorSemana !== undefined ? diasDaFrequencia(e.vezesPorSemana as number, e.treinos.length) : null;
  const treinos = (e.treinos as Record<string, unknown>[]).map((t, n) => {
    const nome = textoCurto(t?.nome, `o nome do treino ${n + 1}`, 60);
    const dias = rodizio ? rodizio[n] : t.diasDaSemana;
    if (!Array.isArray(dias) || dias.length === 0) invalido(`Escolha os dias do treino "${nome}".`);
    const minutos = t.minutos;
    if (typeof minutos !== "number" || !Number.isInteger(minutos) || minutos <= 0) invalido(`Informe a duração do treino "${nome}" em minutos.`);
    if (!Array.isArray(t.exercicios) || t.exercicios.length === 0) invalido(`Adicione pelo menos um exercício em "${nome}".`);
    const exercicios = (t.exercicios as Record<string, unknown>[]).map((x) => {
      const exNome = textoCurto(x?.nome, "o nome do exercício", 80);
      const series = x.series;
      if (typeof series !== "number" || !Number.isInteger(series) || series < 1 || series > 20) invalido(`Séries de "${exNome}": um número de 1 a 20.`);
      return {
        grupo: typeof x.grupo === "string" && x.grupo ? x.grupo.slice(0, 30) : "outro",
        nome: exNome,
        series: series as number,
        repeticoes: textoCurto(x.repeticoes, `as repetições de "${exNome}"`, 20),
        descanso: typeof x.descanso === "string" ? x.descanso.trim().slice(0, 20) : "",
      };
    });
    const letra = typeof t.letra === "string" && t.letra.trim() ? t.letra.trim().slice(0, 3) : String.fromCharCode(65 + n);
    return { letra, nome, dias: dias as number[], minutos: minutos as number, exercicios };
  });
  transacao(db, () => {
    for (const id of Object.keys(fichasDosTreinos(db, usuarioId))) desativarTreinoPlanejado(db, usuarioId, Number(id));
    for (const t of treinos) {
      const id = adicionarTreino(
        db, usuarioId,
        { codigo: T.locais[0]!.atividade, minutos: t.minutos, esforco: P.intensidadeModeradaMaximo, diasDaSemana: t.dias, grupoMuscular: `Treino ${t.letra}: ${t.nome}` },
        P, C,
      );
      salvarFicha(db, id, t.exercicios);
    }
  });
  return { treinos: treinos.length };
}

export function modeloDeFichaDoCadastro(e: Record<string, unknown>, T: ConfigTreino = TREINO) {
  return modeloDeFicha(typeof e.divisao === "string" ? e.divisao : "ABC", "academia", typeof e.nivel === "string" ? e.nivel : "intermediario", T);
}

// ---------- Etapa 6: plano alimentar (SPEC 3.5) ----------

/**
 * Itens com `tacoId` vêm da TACO: as calorias são as da tabela, calculadas pela quantidade em gramas
 * (o valor de kcal enviado pela tela é ignorado). O nome é o da TACO, a não ser que venha um `apelido`
 * (o montador usa "Ovo cozido" em vez de "Ovo, de galinha, inteiro, cozido/10minutos").
 * Os demais itens são digitados pelo usuário.
 */
function lerItensDoPlano(itens: unknown, nome: string, taco: AlimentoTaco[] | null): ItemAlimento[] {
  if (!Array.isArray(itens) || itens.length === 0) invalido(`Adicione pelo menos um alimento em "${nome}".`, { refeicao: nome });
  return itens.map((it: Record<string, unknown>) => {
    if (it?.tacoId !== undefined && it.tacoId !== null) {
      if (!taco) throw new ErroMotor("CADASTRO_INCOMPLETO", "A tabela TACO não está instalada neste computador.", { item: "taco" });
      const gramas = numeroPositivo(it.quantidade, "a quantidade em gramas");
      const { alimento, kcal } = porcaoTaco(taco, it.tacoId, gramas);
      const apelido = typeof it.apelido === "string" && it.apelido.trim() ? it.apelido.trim().slice(0, 60) : alimento.nome;
      return { alimento: apelido, quantidade: gramas, unidade: "g", kcal, tacoId: alimento.id };
    }
    const alimento = texto(it?.alimento, `o alimento em "${nome}"`);
    const kcal = it.kcal;
    if (typeof kcal !== "number" || !Number.isFinite(kcal) || kcal < 0) invalido(`Informe as calorias de "${alimento}".`, { alimento });
    return { alimento, quantidade: numeroPositivo(it.quantidade, `a quantidade de "${alimento}"`), unidade: texto(it.unidade, `a unidade de "${alimento}"`), kcal };
  });
}

/**
 * Salva o plano de um tipo de dia. Cada refeição traz `itens` (uma opção só) ou `opcoes`
 * (opções equivalentes do montador de dieta, decisão 45).
 */
export function salvarPlanoDoDia(db: Banco, usuarioId: number, tipo: unknown, refeicoes: unknown, taco: AlimentoTaco[] | null = null): void {
  exigirEtapaLiberada(db, usuarioId, "alimentacao");
  const t = tipoDia(tipo);
  if (!Array.isArray(refeicoes)) invalido("Plano alimentar inválido.");
  const lista = refeicoes.map((r: Record<string, unknown>, i: number): RefeicaoParaSalvar => {
    const nome = texto(r?.nome, `o nome da refeição ${i + 1}`);
    if (Array.isArray(r.opcoes)) {
      if (r.opcoes.length === 0) invalido(`Escolha pelo menos uma opção em "${nome}".`, { refeicao: nome });
      return {
        nome,
        opcoes: r.opcoes.map((o: Record<string, unknown>) => ({
          nome: typeof o?.nome === "string" && o.nome.trim() ? o.nome.trim().slice(0, 80) : null,
          itens: lerItensDoPlano(o?.itens, nome, taco),
        })),
      };
    }
    return { nome, itens: lerItensDoPlano(r.itens, nome, taco) };
  });
  salvarPlanoAlimentar(db, usuarioId, t, lista);
}

// ---------- Etapa 6: balanço do plano (decisões 54 e 55) ----------

/**
 * O que a tela de alimentação mostra antes da dieta: de onde vem o gasto (basal, rotina, treinos), a meta de
 * calorias que sai do objetivo e da data, o semáforo completo (agora que rotina e treinos são conhecidos)
 * e a meta de proteína.
 */
export function balancoDoPlano(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  exigirEtapaLiberada(db, usuarioId, "alimentacao");
  const definicao = obterRascunhoMeta(db, usuarioId) ?? obterMetaAtiva(db, usuarioId);
  if (!definicao) throw new ErroMotor("CADASTRO_INCOMPLETO", "Defina sua meta.", { item: "meta" });
  const gasto = gastoDaSemana(db, usuarioId, hoje, P, C, hoje);
  // Decisão 126: depois do cadastro, o semáforo e as calorias são os da semana, os mesmos do painel e do Perfil.
  const previaBruta = obterRascunhoMeta(db, usuarioId) ? previaDaMeta(db, usuarioId, definicao, hoje, P, C) : previaDaSemana(db, usuarioId, hoje, P, C);
  // Decisão 70: a meta de calorias mostrada e usada no cardápio é a mesma do painel.
  const previa = previaBruta.metaCalorica !== null ? { ...previaBruta, metaCalorica: metaParaODia(db, usuarioId, hoje, P, C) } : previaBruta;
  const destino = destinoDaMeta(db, usuarioId, definicao, hoje, P);
  return {
    meta: definicao,
    composicao: gasto.composicao,
    gastoMedio: gasto.gMedio,
    /** Gasto com a digestão (TEF) na meta, para a conta "gasto − meta = déficit" fechar na tela. */
    gastoTotalNaMeta: previa.metaCalorica !== null ? gasto.gMedio + P.tef * previa.metaCalorica : null,
    previa,
    proteina: destino.proteina,
    // Decisão 66: totais do cardápio salvo e se algum se afastou da meta além da tolerância.
    cardapio: tiposUsados(db, usuarioId).map((tipo) => {
      const total = obterPlanoAlimentar(db, usuarioId, tipo).reduce((s, r) => s + r.kcal, 0);
      return { tipo, total, foraDaMeta: total > 0 && previa.metaCalorica !== null && Math.abs(total - previa.metaCalorica) / previa.metaCalorica > P.toleranciaPorcaoAbaixo };
    }),
  };
}

// ---------- Etapa 6: montador de dieta (SPEC 3.8, decisões 29 e 45) ----------

export interface RespostasDieta {
  refeicoesPorDia: number;
  estilo: string;
  alergias: string[];
  naoCome: string[];
}

function listaDeCodigos(v: unknown, conhecidos: Set<string>, nome: string): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || !conhecidos.has(x))) invalido(`Resposta inválida em ${nome}.`, { nome });
  return [...new Set(v as string[])];
}

export function lerRespostasDieta(e: Record<string, unknown>, K: Cardapio = CARDAPIO): RespostasDieta {
  const n = e.refeicoesPorDia;
  if (typeof n !== "number" || !K.estruturas[String(n)]) invalido("Escolha quantas refeições você quer fazer por dia.", { campo: "refeicoesPorDia" });
  const estilo = e.estilo;
  if (typeof estilo !== "string" || !K.estilos.some((x) => x.codigo === estilo)) invalido("Escolha como você come.", { campo: "estilo" });
  const codigos = new Set(K.restricoes.map((r) => r.codigo));
  return {
    refeicoesPorDia: n,
    estilo,
    alergias: listaDeCodigos(e.alergias, codigos, "alergias"),
    naoCome: listaDeCodigos(e.naoCome, codigos, "alimentos que você não come"),
  };
}

/** Tudo o que fica de fora: alergias, o que a pessoa não come e o que o estilo (vegetariano, vegano) tira. */
export function excluidosDaDieta(r: RespostasDieta, K: Cardapio = CARDAPIO): string[] {
  const estilo = K.estilos.find((x) => x.codigo === r.estilo)!;
  return [...new Set([...r.alergias, ...r.naoCome, ...estilo.exclui])];
}

/** Meta calórica do dia usada pelo montador: a do rascunho do cadastro ou, depois dele, a da meta ativa. */
function metaParaODia(db: Banco, usuarioId: number, hoje: Data, P: Parametros, C: Catalogo): number {
  // Decisão 70: depois do cadastro, a meta de calorias é a da semana, a mesma que o painel mostra
  // (calculada com o peso tendência de segunda-feira); assim o cardápio ajustado bate com o painel.
  if (!obterRascunhoMeta(db, usuarioId) && obterMetaAtiva(db, usuarioId)) return planoDaSemana(db, usuarioId, hoje, P, C).metaCalorica;
  const definicao = obterRascunhoMeta(db, usuarioId) ?? obterMetaAtiva(db, usuarioId);
  if (!definicao) throw new ErroMotor("CADASTRO_INCOMPLETO", "Defina sua meta antes de montar a dieta.", { item: "meta" });
  const meta = previaDaMeta(db, usuarioId, definicao, hoje, P, C).metaCalorica;
  if (meta === null) throw new ErroMotor("CADASTRO_INCOMPLETO", "Preencha sua rotina antes de montar a dieta.", { item: "rotina" });
  return meta;
}

export function pisoDoUsuario(db: Banco, usuarioId: number, P: Parametros): number {
  return exigirCorpo(obterPerfil(db, usuarioId)).sexo === "masculino" ? P.pisoCaloricoMasculino : P.pisoCaloricoFeminino;
}

/**
 * "Ajustar o cardápio à meta" (decisão 66): quando a meta muda (peso, treinos, data), o cardápio salvo é
 * reajustado à meta atual. Mantém a proporção entre as refeições, os mesmos alimentos e as mesmas opções;
 * só as porções mudam (em medidas caseiras). Itens digitados à mão ficam como estão.
 */
export function ajustarCardapioAMeta(
  db: Banco, usuarioId: number, hoje: Data, taco: AlimentoTaco[] | null,
  P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, K: Cardapio = CARDAPIO,
) {
  exigirEtapaLiberada(db, usuarioId, "alimentacao");
  if (!taco) throw new ErroMotor("CADASTRO_INCOMPLETO", "A tabela TACO não está instalada neste computador.", { item: "taco" });
  const metaKcal = metaParaODia(db, usuarioId, hoje, P, C);
  const pisoKcal = pisoDoUsuario(db, usuarioId, P);
  const kcal = new Map(taco.map((a) => [a.id, a.kcal]));
  const macros = new Map(taco.map((a) => [a.id, { proteinaG: a.proteinaG, carboidratoG: a.carboidratoG, lipidiosG: a.lipidiosG }]));
  const definicao = obterRascunhoMeta(db, usuarioId) ?? obterMetaAtiva(db, usuarioId)!;
  const proteinaG = destinoDaMeta(db, usuarioId, definicao, hoje, P).proteina.gramas;
  const resultado: { tipo: TipoDia; antes: number; depois: number }[] = [];
  transacao(db, () => {
    for (const tipo of tiposUsados(db, usuarioId)) {
      const plano = obterPlanoAlimentar(db, usuarioId, tipo);
      const total = plano.reduce((s, r) => s + r.kcal, 0);
      if (plano.length === 0 || total <= 0) continue;
      const refeicoes = plano.map((r) => {
        const alvo = (metaKcal * r.kcal) / total;
        const minimo = Math.max(alvo * (1 - P.toleranciaPorcaoAbaixo), (alvo * pisoKcal) / metaKcal);
        return {
          nome: r.nome,
          opcoes: r.opcoes.map((o) => {
            const nova = reescalarOpcao(
              o.itens.map((i) => ({ alimento: i.alimento, quantidade: i.quantidade, kcal: i.kcal, tacoId: i.tacoId ?? null })),
              alvo, minimo, kcal, P, K, macros, (proteinaG * alvo) / metaKcal,
            );
            if (!nova) return { nome: o.nome, itens: o.itens };
            const porId = new Map(nova.itens.map((i) => [i.tacoId, i]));
            return {
              nome: o.nome,
              itens: o.itens.map((i) => {
                const n = i.tacoId ? porId.get(i.tacoId) : undefined;
                return n ? { ...i, quantidade: n.gramas, kcal: n.kcal } : i;
              }),
            };
          }),
        };
      });
      salvarPlanoAlimentar(db, usuarioId, tipo, refeicoes);
      resultado.push({ tipo, antes: total, depois: obterPlanoAlimentar(db, usuarioId, tipo).reduce((s, r) => s + r.kcal, 0) });
    }
  });
  if (resultado.length === 0) throw new ErroMotor("CADASTRO_INCOMPLETO", "Não há cardápio para ajustar.", { item: "alimentacao" });
  // Decisão 126: itens digitados à mão não mudam sozinhos; a tela avisa quando o cardápio continua longe da meta.
  const aindaLonge = resultado.some((r) => Math.abs(r.depois - metaKcal) / metaKcal > P.toleranciaPorcaoAbaixo);
  return { metaKcal, planos: resultado, aindaLonge };
}

/**
 * Decisão 119, "Montar minha opção" na página Dieta: a pessoa monta uma opção para uma refeição e o app mostra o alvo
 * dessa refeição (a parte da meta do dia que cabe a ela, como em `ajustarCardapioAMeta`), as calorias e os macros do
 * que ela montou e, se der, as mesmas comidas com as quantidades ajustadas ao alvo (`reescalarOpcao`). Não grava nada.
 */
export function ajudaParaOpcao(
  db: Banco, usuarioId: number, entrada: { refeicao?: unknown; itens?: unknown }, hoje: Data, taco: AlimentoTaco[] | null,
  P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, K: Cardapio = CARDAPIO,
) {
  exigirEtapaLiberada(db, usuarioId, "alimentacao");
  if (!taco) throw new ErroMotor("CADASTRO_INCOMPLETO", "A tabela TACO não está instalada neste computador.", { item: "taco" });
  const tipos = tiposUsados(db, usuarioId);
  const tipo = tipos.includes("util") ? "util" : tipos[0];
  const plano = tipo ? obterPlanoAlimentar(db, usuarioId, tipo) : [];
  const total = plano.reduce((s, r) => s + r.kcal, 0);
  const refeicao = plano.find((r) => r.nome === entrada.refeicao);
  if (!refeicao || total <= 0) throw new ErroMotor("ENTRADA_INVALIDA", "Essa refeição não está no seu cardápio.", { refeicao: entrada.refeicao });
  if (!Array.isArray(entrada.itens)) throw new ErroMotor("ENTRADA_INVALIDA", "Itens inválidos.");
  const metaKcal = metaParaODia(db, usuarioId, hoje, P, C);
  const pisoKcal = pisoDoUsuario(db, usuarioId, P);
  const definicao = obterRascunhoMeta(db, usuarioId) ?? obterMetaAtiva(db, usuarioId)!;
  const proteinaDia = destinoDaMeta(db, usuarioId, definicao, hoje, P).proteina.gramas;
  const alvoKcal = (metaKcal * refeicao.kcal) / total;
  const alvoProteinaG = (proteinaDia * alvoKcal) / metaKcal;
  const minimo = Math.max(alvoKcal * (1 - P.toleranciaPorcaoAbaixo), (alvoKcal * pisoKcal) / metaKcal);

  const itens = (entrada.itens as { tacoId?: unknown; quantidade?: unknown }[])
    .filter((i) => typeof i?.quantidade === "number" && i.quantidade > 0)
    .map((i) => {
      const { alimento, kcal } = porcaoTaco(taco, i.tacoId, i.quantidade);
      return { alimento, gramas: i.quantidade as number, kcal };
    });
  const somar = (k: "proteinaG" | "carboidratoG" | "lipidiosG") =>
    itens.reduce((s, i) => s + (macrosDaPorcao(i.alimento, i.gramas)[k] ?? 0), 0);
  const kcalMap = new Map(taco.map((a) => [a.id, a.kcal]));
  const macrosMap = new Map(taco.map((a) => [a.id, { proteinaG: a.proteinaG, carboidratoG: a.carboidratoG, lipidiosG: a.lipidiosG }]));
  const nova = itens.length
    ? reescalarOpcao(itens.map((i) => ({ alimento: i.alimento.nome, quantidade: i.gramas, kcal: i.kcal, tacoId: i.alimento.id })), alvoKcal, minimo, kcalMap, P, K, macrosMap, alvoProteinaG)
    : null;
  return {
    alvoKcal, alvoProteinaG,
    kcal: itens.reduce((s, i) => s + i.kcal, 0),
    proteinaG: somar("proteinaG"), carboidratoG: somar("carboidratoG"), lipidiosG: somar("lipidiosG"),
    ajustada: nova ? nova.itens.map((i) => ({ tacoId: i.tacoId, gramas: i.gramas, kcal: i.kcal })) : null,
  };
}

export type PropostaDieta = CardapioProposto & {
  respostas: RespostasDieta;
  verificacao: ReturnType<typeof verificarPlanoAlimentar>;
};

/**
 * Propõe o cardápio a partir das respostas e guarda as respostas para a próxima vez.
 * `deslocamentos[i]` = quantas vezes o usuário pediu "outras opções" na refeição i.
 */
export function proporDieta(
  db: Banco, usuarioId: number, e: Record<string, unknown>, hoje: Data, taco: AlimentoTaco[] | null,
  P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, K: Cardapio = CARDAPIO,
): PropostaDieta {
  exigirEtapaLiberada(db, usuarioId, "alimentacao");
  if (!taco) throw new ErroMotor("CADASTRO_INCOMPLETO", "A tabela TACO não está instalada neste computador. Rode: npm run taco", { item: "taco" });
  const respostas = lerRespostasDieta(e, K);
  const deslocamentos = Array.isArray(e.deslocamentos) ? e.deslocamentos.map((x) => (typeof x === "number" && x >= 0 ? Math.trunc(x) : 0)) : [];
  const metaKcal = metaParaODia(db, usuarioId, hoje, P, C);
  const kcal = new Map(taco.map((a) => [a.id, a.kcal]));
  const macros = new Map(taco.map((a) => [a.id, { proteinaG: a.proteinaG, carboidratoG: a.carboidratoG, lipidiosG: a.lipidiosG }]));
  const pisoKcal = pisoDoUsuario(db, usuarioId, P);
  const definicao = obterRascunhoMeta(db, usuarioId) ?? obterMetaAtiva(db, usuarioId)!;
  const proteinaG = destinoDaMeta(db, usuarioId, definicao, hoje, P).proteina.gramas;
  const proposta = montarCardapio(
    { metaKcal, refeicoesPorDia: respostas.refeicoesPorDia, excluir: excluidosDaDieta(respostas, K), deslocamentos, pisoKcal, proteinaG }, K, kcal, P, macros,
  );
  salvarPreferenciaDieta(db, usuarioId, respostas);
  return { ...proposta, respostas, verificacao: verificarPlanoAlimentar(proposta.totalKcal, metaKcal, P) };
}

// ---------- Etapa 7: preferências (SPEC 3.7) ----------

export function salvarPreferenciasDoCadastro(db: Banco, usuarioId: number, e: { fuso?: unknown }, hoje: Data): void {
  exigirEtapaLiberada(db, usuarioId, "preferencias");
  const fuso = texto(e.fuso, "o fuso horário");
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: fuso });
  } catch {
    invalido("Fuso horário desconhecido.", { fuso });
  }
  // Decisão 34: na v1 local o peso é sempre em kg.
  salvarPreferencias(db, usuarioId, { unidade: "kg", fuso, idioma: "pt-BR" });
  concluirEtapa(db, usuarioId, "preferencias", hoje);
}

// ---------- Etapa 8: revisão e conclusão (decisão 32) ----------

export function revisaoDoCadastro(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  exigirEtapaLiberada(db, usuarioId, "revisao");
  const definicao = obterRascunhoMeta(db, usuarioId) ?? obterMetaAtiva(db, usuarioId);
  if (!definicao) throw new ErroMotor("CADASTRO_INCOMPLETO", "Defina sua meta.", { item: "meta" });
  const gasto = gastoDaSemana(db, usuarioId, hoje, P, C, hoje);
  const previa = previaDaMeta(db, usuarioId, definicao, hoje, P, C);
  const planos = tiposUsados(db, usuarioId).map((tipo) => {
    const total = obterPlanoAlimentar(db, usuarioId, tipo).reduce((s, r) => s + r.kcal, 0);
    return { tipo, total, ...(previa.metaCalorica !== null ? verificarPlanoAlimentar(total, previa.metaCalorica, P) : {}) };
  });
  return {
    meta: definicao,
    previa,
    pesoTendencia: gasto.pesoTendencia,
    tmb: gasto.tmb,
    gastoMedio: gasto.gMedio,
    composicao: gasto.composicao,
    planos,
    destino: destinoDaMeta(db, usuarioId, definicao, hoje, P),
  };
}

/** Salva a meta (só se não estiver no vermelho) e conclui o cadastro. */
export function concluirCadastro(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  exigirEtapaLiberada(db, usuarioId, "revisao");
  const definicao = obterRascunhoMeta(db, usuarioId);
  if (!definicao) {
    if (obterMetaAtiva(db, usuarioId)) {
      avancarPara(db, usuarioId, "concluido");
      return null;
    }
    throw new ErroMotor("CADASTRO_INCOMPLETO", "Defina sua meta.", { item: "meta" });
  }
  return transacao(db, () => {
    const r = definirMeta(db, usuarioId, definicao, hoje, P, C);
    db.prepare("DELETE FROM rascunho_meta WHERE usuario_id = ?").run(usuarioId);
    avancarPara(db, usuarioId, "concluido");
    return r;
  });
}

// ---------- Tudo o que a tela do cadastro precisa ----------

/** Itens do plano vindos da TACO ganham os macros da porção (decisão 56), para a tela mostrar. */
export function planoComMacros(plano: RefeicaoPlano[], taco: AlimentoTaco[] | null) {
  const porId = new Map((taco ?? []).map((a) => [a.id, a]));
  const comMacros = (i: ItemAlimento) => {
    const a = i.tacoId ? porId.get(i.tacoId) : undefined;
    return { ...i, macros: a && i.quantidade > 0 ? macrosDaPorcao(a, i.quantidade) : null };
  };
  return plano.map((r) => ({ ...r, itens: r.itens.map(comMacros), opcoes: r.opcoes.map((o) => ({ ...o, itens: o.itens.map(comMacros) })) }));
}

/** Quem parou na etapa de preferências (antes da decisão 52) segue direto para a revisão. */
function pularPreferencias(db: Banco, usuarioId: number): void {
  if (etapaAtual(db, usuarioId) === "preferencias") avancarPara(db, usuarioId, "revisao");
}

export function estadoDoCadastro(
  db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, K: Cardapio = CARDAPIO, T: ConfigTreino = TREINO,
  taco: AlimentoTaco[] | null = null,
) {
  pularPreferencias(db, usuarioId);
  const perfil = obterPerfil(db, usuarioId);
  const pesos = listarPesos(db, usuarioId, hoje);
  const grupos: {
    grupo: string;
    atividades: { codigo: string; nome: string; met: number; intensidade: string | null; padrao: boolean; explicacao: string | null }[];
  }[] = [];
  for (const a of C.atividades) {
    let g = grupos.find((x) => x.grupo === a.grupo);
    if (!g) grupos.push((g = { grupo: a.grupo, atividades: [] }));
    g.atividades.push({
      codigo: a.codigo, nome: a.nome, met: a.met, intensidade: a.intensidade ?? null, padrao: a.padrao ?? false, explicacao: a.explicacao ?? null,
    });
  }
  return {
    hoje,
    etapa: perfil.etapaCadastro,
    etapas: ETAPAS_CADASTRO,
    perfil,
    pesoHoje: pesos.find((p) => p.data === hoje)?.kg ?? null,
    pesoTendencia: tendenciaAte(pesos, hoje, P),
    // Peso, IMC e faixa saudável de hoje, para a tela do objetivo (decisão 47).
    corpoAtual: (() => {
      const pt = tendenciaAte(pesos, hoje, P);
      if (!pt || !perfil.alturaCm) return null;
      return {
        pesoKg: pt.kg, imc: imc(pt.kg, perfil.alturaCm), faixaSaudavel: faixaPesoSaudavel(perfil.alturaCm, P),
        // Decisão 111: os ritmos de ganho e o maior peso de chegada aceito (antes da obesidade).
        ganho: { opcoes: opcoesDeGanho(P), pesoMaximoKg: pesoMaximoDeChegada(perfil.alturaCm, P) },
      };
    })(),
    rascunhoMeta: obterRascunhoMeta(db, usuarioId),
    metaAtiva: obterMetaAtiva(db, usuarioId),
    rotina: {
      util: obterBlocosDoPerfil(db, usuarioId, "util"),
      folga: obterBlocosDoPerfil(db, usuarioId, "folga"),
      dias: obterDiasDaSemana(db, usuarioId),
    },
    perguntasRotina: { ...C.perguntasRotina, respostas: respostasDaRotina(db, usuarioId) },
    treinos: listarTreinosPlanejados(db, usuarioId),
    fichas: fichasDosTreinos(db, usuarioId),
    montadorTreino: {
      niveis: T.niveis.map(({ codigo, nome }) => ({ codigo, nome })),
      locais: T.locais.map(({ codigo, nome }) => ({ codigo, nome })),
      divisoes: T.divisoes.map((d) => ({ codigo: d.codigo, nome: d.nome, descricao: d.descricao, treinos: d.treinos.length })),
      focos: T.focos.map(({ codigo, nome, descricao }) => ({ codigo, nome, descricao })),
      // Decisão 75: exercícios por grupo, para trocar e adicionar ao montar a própria ficha.
      grupos: T.grupos.map((g) => ({ codigo: g.codigo, nome: g.nome, exercicios: g.academia })),
      diasMinimos: T.regras.diasMinimos,
      diasMaximos: T.regras.diasMaximos,
      respostas: obterPreferenciaTreino<RespostasTreino>(db, usuarioId),
    },
    alimentacao: { util: planoComMacros(obterPlanoAlimentar(db, usuarioId, "util"), taco), folga: planoComMacros(obterPlanoAlimentar(db, usuarioId, "folga"), taco) },
    montadorDieta: {
      restricoes: K.restricoes,
      estilos: K.estilos.map(({ codigo, nome }) => ({ codigo, nome })),
      quantidades: Object.keys(K.estruturas).map(Number),
      medidas: medidasComProprias(db, usuarioId, K.medidas),
      fonteMedidas: K.fonteMedidas,
      respostas: obterPreferenciaDieta<RespostasDieta>(db, usuarioId),
    },
    catalogo: {
      fonte: C.fonte,
      rotina: C.rotina,
      grupos,
      categoriaSubstituidaPorTreino: P.categoriaSubstituidaPorTreino,
    },
    limites: {
      minutosDoDia: MINUTOS_DO_DIA,
      intensidadeLeveMaximo: P.intensidadeLeveMaximo,
      intensidadeModeradaMaximo: P.intensidadeModeradaMaximo,
      metodosGorduraConfiaveis: P.metodosGorduraConfiaveis,
    },
  };
}

// ---------- Perfil (decisões 68 e 69) ----------

/** Dados da pessoa e a meta atual, para a página de Perfil. */
export function perfilDoUsuario(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  const perfil = obterPerfil(db, usuarioId);
  const corpo = exigirCorpo(perfil);
  const pesos = listarPesos(db, usuarioId, hoje);
  const tendencia = tendenciaAte(pesos, hoje, P);
  const meta = obterMetaAtiva(db, usuarioId);
  if (!meta) throw new ErroMotor("CADASTRO_INCOMPLETO", "Conclua o cadastro primeiro.", { item: "meta" });
  const gasto = gastoDaSemana(db, usuarioId, hoje, P, C, hoje);
  // Decisão 126: o Perfil mostra o mesmo semáforo e as mesmas calorias do painel e da Dieta (a meta da semana).
  const previa = previaDaSemana(db, usuarioId, hoje, P, C);
  return {
    hoje,
    // Decisão 66: o cardápio salvo se afastou da meta (o Perfil oferece ajustar logo depois de mudar a meta).
    cardapioForaDaMeta: previa.metaCalorica !== null && tiposUsados(db, usuarioId).some((tipo) => {
      const total = obterPlanoAlimentar(db, usuarioId, tipo).reduce((s, r) => s + r.kcal, 0);
      return total > 0 && Math.abs(total - previa.metaCalorica!) / previa.metaCalorica! > P.toleranciaPorcaoAbaixo;
    }),
    corpo: {
      sexo: corpo.sexo, idade: idadeEmAnos(corpo.nascimento, hoje), nascimento: corpo.nascimento, alturaCm: corpo.alturaCm,
      gordura: corpo.gordura,
    },
    peso: { tendencia, ultimo: pesos.at(-1) ?? null, primeiro: pesos[0] ?? null },
    cintura: listarCinturas(db, usuarioId).at(-1) ?? null,
    // Decisão 82: as últimas medidas, para acompanhar a cintura no Perfil.
    cinturas: listarCinturas(db, usuarioId).slice(-8),
    tmb: gasto.tmb,
    composicao: gasto.composicao,
    meta,
    previa,
    destino: destinoDaMeta(db, usuarioId, meta, hoje, P),
    historicoDeMetas: historicoDeMetas(db, usuarioId).map((m) => ({
      objetivo: m.objetivo, modo: m.modo, pesoAlvoKg: m.pesoAlvoKg, criadaEm: m.criadaEm, gordura: "gordura" in m ? m.gordura : null,
    })),
    corpoAtual: tendencia ? {
      pesoKg: tendencia.kg, imc: imc(tendencia.kg, corpo.alturaCm), faixaSaudavel: faixaPesoSaudavel(corpo.alturaCm, P),
      ganho: { opcoes: opcoesDeGanho(P), pesoMaximoKg: pesoMaximoDeChegada(corpo.alturaCm, P) },
    } : null,
    progresso: progressoDoPerfil(db, usuarioId, meta, hoje, P),
  };
}

/**
 * Barra de progresso do Perfil (decisão 92), desde que a meta atual começou.
 * - Definir o corpo com nível: % de gordura do começo até a meta. O % de hoje vem da última cintura medida depois
 *   do começo (quando a meta usou a cintura) ou do peso tendência com a massa magra igual (quando usou uma medida).
 * - Emagrecer: peso do começo até o peso-alvo.
 * - Definir o corpo sem nível: sem barra.
 */
function progressoDoPerfil(db: Banco, usuarioId: number, meta: Meta, hoje: Data, P: Parametros) {
  const inicio = meta.criadaEm.slice(0, 10);
  const pesos = listarPesos(db, usuarioId, hoje);
  const pesoInicio = tendenciaAte(pesos, inicio, P) ?? pesos[0] ?? null;
  const tendencia = tendenciaAte(pesos, hoje, P);
  if (meta.modo === "manter" && !("gordura" in meta)) return null;
  const diasTotais = diasEntre(inicio, "dataAlvo" in meta ? meta.dataAlvo : inicio);
  const diasPassados = diasEntre(inicio, hoje);
  if ("gordura" in meta) {
    const g = meta.gordura;
    const corpo = exigirCorpo(obterPerfil(db, usuarioId));
    let atualPct = g.inicialPct;
    let fonte: { tipo: "inicio" | "cintura" | "peso"; data: string | null } = { tipo: "inicio", data: inicio };
    const rfm = (cm: number) => gorduraPelaCintura({ sexo: corpo.sexo, alturaCm: corpo.alturaCm, cinturaCm: cm }, P);
    const desdeOInicio = listarCinturas(db, usuarioId).filter((x) => x.data >= inicio);
    if (g.metodo === "cintura") {
      const c = desdeOInicio.at(-1);
      if (c) {
        atualPct = rfm(c.cm);
        fonte = { tipo: "cintura", data: c.data };
      }
    } else if (meta.modo === "manter") {
      // Decisão 116: mantendo o peso, só a cintura mostra a troca. O % do começo veio de outro método, então soma-se
      // a ele a variação da estimativa pela cintura entre a primeira e a última medida desde o começo.
      const [primeira, ultima] = [desdeOInicio[0], desdeOInicio.at(-1)];
      if (primeira && ultima && ultima.data > primeira.data) {
        atualPct = g.inicialPct + rfm(ultima.cm) - rfm(primeira.cm);
        fonte = { tipo: "cintura", data: ultima.data };
      }
    } else if (pesoInicio && tendencia) {
      atualPct = gorduraComOPeso({ pesoInicialKg: pesoInicio.kg, gorduraInicialPct: g.inicialPct, pesoAtualKg: tendencia.kg });
      fonte = { tipo: "peso", data: tendencia.data ?? hoje };
    }
    return {
      tipo: "gordura" as const, inicio, dataAlvo: meta.dataAlvo, nivel: g.nivel, inicialPct: g.inicialPct, alvoPct: g.alvoPct,
      atualPct: umaCasa(atualPct), fonte, diasRestantes: Math.max(diasEntre(hoje, meta.dataAlvo), 0),
      ...progressoDaGordura({ inicialPct: g.inicialPct, atualPct, alvoPct: g.alvoPct, diasPassados, diasTotais }),
    };
  }
  if (!pesoInicio || !tendencia) return null;
  const pr = progressoDaMeta({ pesoInicialKg: pesoInicio.kg, pesoAtualKg: tendencia.kg, pesoAlvoKg: meta.pesoAlvoKg, ganhar: meta.objetivo === "ganhar" });
  return {
    tipo: "peso" as const, inicio, dataAlvo: meta.modo === "data" ? meta.dataAlvo : null,
    inicialKg: pesoInicio.kg, atualKg: tendencia.kg, alvoKg: meta.pesoAlvoKg, ...pr,
  };
}

/**
 * Registrar a cintura no acompanhamento (decisão 82): uma medida por dia (a do mesmo dia é substituída). Serve para
 * acompanhar quem define o corpo, em que o peso muda pouco. Devolve as medidas, da mais antiga à mais recente.
 */
export function registrarCinturaDoDia(db: Banco, usuarioId: number, cm: unknown, hoje: Data) {
  registrarCintura(db, usuarioId, hoje, numeroPositivo(cm, "a cintura em cm"));
  return listarCinturas(db, usuarioId);
}

/**
 * Mudar a rotina depois do cadastro (bloco F, decisão 82): as mesmas perguntas do cadastro. Devolve o gasto e a meta
 * de calorias antes e depois, e o semáforo novo. A rotina é a realidade da pessoa, então é salva mesmo que a meta
 * atual fique no vermelho com ela; nesse caso a tela avisa para mudar a meta (meta vermelha continua sem ser salva).
 */
export function mudarRotina(db: Banco, usuarioId: number, e: Record<string, unknown>, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  const resumo = () => {
    const p = planoDaSemana(db, usuarioId, hoje, P, C);
    return { gastoMedio: p.gMedio, metaCalorica: p.metaCalorica, cor: p.semaforo.cor, motivos: p.semaforo.motivos };
  };
  const antes = resumo();
  salvarRotinaPorPerguntas(db, usuarioId, e, hoje, P, C);
  return { antes, depois: resumo() };
}

/**
 * Mudar a meta depois do cadastro (decisão 69): mesma leitura do objetivo do cadastro e o semáforo completo;
 * meta vermelha não é salva (princípio 6) e volta com as datas seguras. A meta anterior fica no histórico.
 */
export function mudarMeta(db: Banco, usuarioId: number, def: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO) {
  if (!obterMetaAtiva(db, usuarioId)) throw new ErroMotor("CADASTRO_INCOMPLETO", "Conclua o cadastro primeiro.", { item: "meta" });
  const definicao = lerDefinicaoMeta(db, usuarioId, def, hoje, P);
  const r = transacao(db, () => {
    const salvo = definirMeta(db, usuarioId, definicao, hoje, P, C);
    // Decisão 126: um rascunho do cadastro que tenha sobrado sai junto.
    db.prepare("DELETE FROM rascunho_meta WHERE usuario_id = ?").run(usuarioId);
    return salvo;
  });
  guardarCinturaDaMeta(db, usuarioId, def, hoje);
  return { ...r, destino: destinoDaMeta(db, usuarioId, definicao, hoje, P) };
}
