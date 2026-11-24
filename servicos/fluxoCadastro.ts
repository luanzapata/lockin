/**
 * Fluxo do cadastro em etapas, usado pelas telas (SPEC 3 e decisões 23, 25 e 32):
 * corpo → triagem → meta (prévia) → rotina → treinos → alimentação → preferências → revisão.
 * Cada etapa só é concluída quando o que ela exige está salvo. A meta fica como rascunho até a revisão
 * final, quando o semáforo completo (com rotina e treinos) decide se ela pode ser salva.
 */
import { CARDAPIO, type Cardapio, CATALOGO, type Catalogo, PARAMETROS, type Parametros, type Sexo } from "../engine/config";
import { type CardapioProposto, montarCardapio } from "../engine/cardapio";
import { type Data, idadeEmAnos, validarData } from "../engine/datas";
import { ErroMotor } from "../engine/erros";
import { type BlocoRotina, MINUTOS_DO_DIA, selecionarVariante } from "../engine/gasto";
import { verificarPlanoAlimentar } from "../engine/metaCalorica";
import { avaliarTriagem } from "../engine/triagem";
import {
  type ItemAlimento, obterPlanoAlimentar, obterPreferenciaDieta, type RefeicaoParaSalvar, salvarPlanoAlimentar, salvarPreferenciaDieta,
} from "../db/alimentacao";
import { type Banco, agoraIso, transacao } from "../db/conexao";
import { type DefinicaoMeta, obterMetaAtiva } from "../db/metas";
import { listarPesos, registrarPeso } from "../db/pesos";
import { type TipoDia, desativarTreinoPlanejado, listarTreinosPlanejados, obterBlocosDoPerfil, obterDiasDaSemana } from "../db/rotina";
import {
  ETAPAS_CADASTRO, type EtapaCadastro, obterPerfil, salvarDadosCorpo, salvarEtapaCadastro, salvarPreferencias, salvarTriagem,
} from "../db/usuarios";
import { adicionarTreino, definirMeta, previaDaMeta, type PreviaMeta, salvarRotina, salvarTiposDaSemana } from "./cadastro";
import { type AlimentoTaco, porcaoTaco } from "./taco";
import { exigirCorpo, exigirTriagemLiberada, gastoDaSemana, tendenciaAte } from "./semana";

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
  const proxima = ETAPAS_CADASTRO[indice(etapa) + 1]!;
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

function lerDefinicaoMeta(d: unknown): DefinicaoMeta {
  const e = (d ?? {}) as Record<string, unknown>;
  const pesoAlvoKg = numeroPositivo(e.pesoAlvoKg, "o peso-alvo em kg");
  if (e.modo === "data") return { pesoAlvoKg, modo: "data", dataAlvo: validarData(texto(e.dataAlvo, "a data-alvo")) };
  if (e.modo === "ritmo") {
    const r = (e.ritmo ?? {}) as Record<string, unknown>;
    if (r.unidade !== "kg" && r.unidade !== "percentual") invalido("Escolha o ritmo em kg ou em % por semana.", { campo: "ritmo" });
    return { pesoAlvoKg, modo: "ritmo", ritmo: { unidade: r.unidade, valor: numeroPositivo(r.valor, "o ritmo semanal") } };
  }
  invalido("Escolha definir a meta por data ou por ritmo.", { campo: "modo" });
}

export function previaMeta(db: Banco, usuarioId: number, def: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): PreviaMeta {
  exigirEtapaLiberada(db, usuarioId, "meta");
  return previaDaMeta(db, usuarioId, lerDefinicaoMeta(def), hoje, P, C);
}

export function obterRascunhoMeta(db: Banco, usuarioId: number): DefinicaoMeta | null {
  const l = db.prepare("SELECT definicao_json FROM rascunho_meta WHERE usuario_id = ?").get(usuarioId) as { definicao_json: string } | undefined;
  return l ? (JSON.parse(l.definicao_json) as DefinicaoMeta) : null;
}

/** Guarda a meta escolhida até a revisão. Meta vermelha não é aceita nem como rascunho (princípio 6). */
export function guardarRascunhoMeta(db: Banco, usuarioId: number, def: unknown, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): PreviaMeta {
  const definicao = lerDefinicaoMeta(def);
  const previa = previaMeta(db, usuarioId, definicao, hoje, P, C);
  if (previa.cor === "vermelho") {
    throw new ErroMotor("META_INSEGURA", "Esta meta está no vermelho. Escolha uma data mais distante ou um ritmo menor.", {
      motivos: previa.motivos, sugestao: previa.sugestao,
    });
  }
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

/** `tipos[0]` = segunda ... `tipos[6]` = domingo. */
export function salvarDiasDoCadastro(db: Banco, usuarioId: number, tipos: unknown, P: Parametros = PARAMETROS): void {
  exigirEtapaLiberada(db, usuarioId, "rotina");
  if (!Array.isArray(tipos) || tipos.length !== 7) invalido("Escolha o tipo dos 7 dias da semana.");
  salvarTiposDaSemana(db, usuarioId, tipos.map(tipoDia), P);
}

// ---------- Etapa 5: treinos (SPEC 3.4) ----------

export function adicionarTreinoDoCadastro(db: Banco, usuarioId: number, t: Record<string, unknown>, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): number {
  exigirEtapaLiberada(db, usuarioId, "treinos");
  const dias = t.diasDaSemana;
  if (!Array.isArray(dias)) invalido("Escolha os dias da semana do treino.");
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
  const definicao = obterRascunhoMeta(db, usuarioId) ?? obterMetaAtiva(db, usuarioId);
  if (!definicao) throw new ErroMotor("CADASTRO_INCOMPLETO", "Defina sua meta antes de montar a dieta.", { item: "meta" });
  const meta = previaDaMeta(db, usuarioId, definicao, hoje, P, C).metaCalorica;
  if (meta === null) throw new ErroMotor("CADASTRO_INCOMPLETO", "Preencha sua rotina antes de montar a dieta.", { item: "rotina" });
  return meta;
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
  const proposta = montarCardapio({ metaKcal, refeicoesPorDia: respostas.refeicoesPorDia, excluir: excluidosDaDieta(respostas, K), deslocamentos }, K, kcal, P);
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
    planos,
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

export function estadoDoCadastro(db: Banco, usuarioId: number, hoje: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, K: Cardapio = CARDAPIO) {
  const perfil = obterPerfil(db, usuarioId);
  const pesos = listarPesos(db, usuarioId, hoje);
  const grupos: { grupo: string; atividades: { codigo: string; nome: string; met: number; intensidade: string | null }[] }[] = [];
  for (const a of C.atividades) {
    let g = grupos.find((x) => x.grupo === a.grupo);
    if (!g) grupos.push((g = { grupo: a.grupo, atividades: [] }));
    g.atividades.push({ codigo: a.codigo, nome: a.nome, met: a.met, intensidade: a.intensidade ?? null });
  }
  return {
    hoje,
    etapa: perfil.etapaCadastro,
    etapas: ETAPAS_CADASTRO,
    perfil,
    pesoHoje: pesos.find((p) => p.data === hoje)?.kg ?? null,
    pesoTendencia: tendenciaAte(pesos, hoje, P),
    rascunhoMeta: obterRascunhoMeta(db, usuarioId),
    metaAtiva: obterMetaAtiva(db, usuarioId),
    rotina: {
      util: obterBlocosDoPerfil(db, usuarioId, "util"),
      folga: obterBlocosDoPerfil(db, usuarioId, "folga"),
      dias: obterDiasDaSemana(db, usuarioId),
    },
    treinos: listarTreinosPlanejados(db, usuarioId),
    alimentacao: { util: obterPlanoAlimentar(db, usuarioId, "util"), folga: obterPlanoAlimentar(db, usuarioId, "folga") },
    montadorDieta: {
      restricoes: K.restricoes,
      estilos: K.estilos.map(({ codigo, nome }) => ({ codigo, nome })),
      quantidades: Object.keys(K.estruturas).map(Number),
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
