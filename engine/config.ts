/**
 * Carrega e valida os parâmetros (config/parametros.json) e o catálogo de atividades
 * (config/catalogo.json). Nenhum valor numérico do motor fica escrito no código: todos vêm daqui.
 */
import parametrosJson from "../config/parametros.json";
import catalogoJson from "../config/catalogo.json";
import cardapioJson from "../config/cardapio.json";
import treinoJson from "../config/treino.json";
import { ErroMotor } from "./erros";

export type Sexo = "masculino" | "feminino";
export type Intensidade = "leve" | "moderada" | "vigorosa";

export interface Parametros {
  versao: string;
  tef: number;
  kcalPorKgGordura: number;
  semaforoLimiteVerdeAmarelo: number;
  semaforoLimiteAmareloVermelho: number;
  pisoCaloricoFeminino: number;
  pisoCaloricoMasculino: number;
  deficitMaximoFracaoGastoTotal: number;
  imcMinimoPesoAlvo: number;
  idadeMinima: number;
  janelaMediaMovelDias: number;
  janelaRitmoRealDias: number;
  /** Decisão 130: projeção de chegada além disso conta como peso parado. */
  projecaoMaximaDias: number;
  intensidadeLeveMaximo: number;
  intensidadeModeradaMaximo: number;
  categoriaSubstituidaPorTreino: string;
  redistribuicaoAumentoMaximoKcal: number;
  deslizesRepetidosQuantidade: number;
  deslizesRepetidosJanelaDias: number;
  presumidosSeguidosParaConfirmacao: number;
  prazoDetalhamentoDias: number;
  lembretesMaximoPorDiaPendente: number;
  fracaoMaximaMargemConsumo: number;
  plausibilidadeFracaoBasal: number;
  avisoPlanoAlimentarFracao: number;
  pesoRefeicaoGrande: number;
  pesoRefeicaoPequena: number;
  arredondamentoPorcaoGramas: number;
  opcoesPorRefeicao: number;
  toleranciaPorcaoAbaixo: number;
  avisoRefeicaoForaDoPlanoFracao: number;
  feedbackFolgaFracao: number;
  diaVerdeFracao: number;
  diaAmareloFracao: number;
  aguaMlPorKcal: number;
  aguaMlPorDiaMasculino: number;
  aguaMlPorDiaFeminino: number;
  aguaGarrafaMinMl: number;
  aguaGarrafaMaxMl: number;
  proteinaFolgaAcimaFracao: number;
  imcSobrepeso: number;
  cinturaRiscoMasculino: number;
  cinturaRiscoFeminino: number;
  proteinaEmagrecerGPorKg: number;
  proteinaRecomposicaoGPorKg: number;
  /** Ganho de massa (decisão 111, Iraki 2019): ritmo e superávit dos dois ritmos, proteína e o IMC de obesidade. */
  ganhoRitmoDevagarPctSemana: number;
  ganhoRitmoRapidoPctSemana: number;
  ganhoSuperavitDevagarFracao: number;
  ganhoSuperavitRapidoFracao: number;
  proteinaGanharGPorKg: number;
  /** Decisão 112: proteína de quem faz musculação, em qualquer objetivo (topo da faixa). */
  proteinaComMusculacaoGPorKg: number;
  imcObesidade: number;
  rfmFatorAlturaCintura: number;
  rfmConstanteMasculino: number;
  rfmConstanteFeminino: number;
  /** Decisão 113: % de gordura pelo IMC e pela idade (Deurenberg 1991), quando não há medida nem cintura. */
  deurenbergFatorImc: number;
  deurenbergFatorIdade: number;
  deurenbergMasculino: number;
  deurenbergConstante: number;
  /** Decisão 116: massa magra ganha por semana ao definir o corpo mantendo o peso (Benito 2020, quem já treina). */
  recomposicaoMassaMagraKgSemana: number;
  gorduraDefinidoMasculino: number;
  gorduraEmFormaMasculino: number;
  gorduraMediaMasculino: number;
  gorduraDefinidoFeminino: number;
  gorduraEmFormaFeminino: number;
  gorduraMediaFeminino: number;
  gorduraFracaoEnergia: number;
  kcalPorGramaProteina: number;
  kcalPorGramaCarboidrato: number;
  kcalPorGramaGordura: number;
  metodosGorduraConfiaveis: string[];
}

interface EntradaParametro {
  valor: unknown;
  unidade?: string;
  fonte: string;
  status: string;
}

interface ArquivoParametros {
  versao: string;
  parametros: Record<string, EntradaParametro>;
}

const NUMERICOS = [
  "tef", "kcalPorKgGordura", "semaforoLimiteVerdeAmarelo", "semaforoLimiteAmareloVermelho",
  "pisoCaloricoFeminino", "pisoCaloricoMasculino", "deficitMaximoFracaoGastoTotal", "imcMinimoPesoAlvo",
  "idadeMinima", "janelaMediaMovelDias", "janelaRitmoRealDias", "projecaoMaximaDias", "intensidadeLeveMaximo",
  "intensidadeModeradaMaximo", "redistribuicaoAumentoMaximoKcal", "deslizesRepetidosQuantidade",
  "deslizesRepetidosJanelaDias", "presumidosSeguidosParaConfirmacao", "prazoDetalhamentoDias",
  "lembretesMaximoPorDiaPendente", "fracaoMaximaMargemConsumo", "plausibilidadeFracaoBasal",
  "avisoPlanoAlimentarFracao", "pesoRefeicaoGrande", "pesoRefeicaoPequena", "arredondamentoPorcaoGramas",
  "opcoesPorRefeicao", "toleranciaPorcaoAbaixo", "avisoRefeicaoForaDoPlanoFracao", "feedbackFolgaFracao", "diaVerdeFracao", "diaAmareloFracao", "aguaMlPorKcal", "aguaMlPorDiaMasculino", "aguaMlPorDiaFeminino", "aguaGarrafaMinMl", "aguaGarrafaMaxMl", "proteinaFolgaAcimaFracao", "imcSobrepeso", "cinturaRiscoMasculino", "cinturaRiscoFeminino", "proteinaEmagrecerGPorKg",
  "proteinaRecomposicaoGPorKg", "rfmFatorAlturaCintura", "rfmConstanteMasculino", "rfmConstanteFeminino", "gorduraDefinidoMasculino", "gorduraEmFormaMasculino", "gorduraMediaMasculino", "gorduraDefinidoFeminino", "gorduraEmFormaFeminino", "gorduraMediaFeminino",
  "gorduraFracaoEnergia", "kcalPorGramaProteina", "kcalPorGramaCarboidrato", "kcalPorGramaGordura",
  "ganhoRitmoDevagarPctSemana", "ganhoRitmoRapidoPctSemana", "ganhoSuperavitDevagarFracao", "ganhoSuperavitRapidoFracao",
  "proteinaGanharGPorKg", "imcObesidade", "proteinaComMusculacaoGPorKg",
  "deurenbergFatorImc", "deurenbergFatorIdade", "deurenbergMasculino", "deurenbergConstante", "recomposicaoMassaMagraKgSemana",
] as const;

function erroParametro(nome: string, motivo: string): never {
  throw new ErroMotor("PARAMETRO_INVALIDO", `Parâmetro "${nome}": ${motivo}`, { nome });
}

export function carregarParametros(arquivo: ArquivoParametros = parametrosJson as ArquivoParametros): Parametros {
  const p = arquivo.parametros;
  for (const [nome, entrada] of Object.entries(p)) {
    if (!entrada.fonte || entrada.fonte.trim() === "") erroParametro(nome, "sem fonte indicada.");
    if (entrada.valor === null || entrada.valor === undefined) erroParametro(nome, `valor pendente (${entrada.status}).`);
  }
  const saida: Record<string, unknown> = { versao: arquivo.versao };
  for (const nome of NUMERICOS) {
    const entrada = p[nome];
    if (!entrada) erroParametro(nome, "ausente no arquivo de configuração.");
    if (typeof entrada.valor !== "number" || !Number.isFinite(entrada.valor)) erroParametro(nome, "deve ser numérico.");
    saida[nome] = entrada.valor;
  }
  const categoria = p["categoriaSubstituidaPorTreino"];
  if (!categoria || typeof categoria.valor !== "string") erroParametro("categoriaSubstituidaPorTreino", "deve ser um código.");
  saida["categoriaSubstituidaPorTreino"] = categoria.valor;
  const metodos = p["metodosGorduraConfiaveis"];
  if (!metodos || !Array.isArray(metodos.valor)) erroParametro("metodosGorduraConfiaveis", "deve ser uma lista.");
  saida["metodosGorduraConfiaveis"] = metodos.valor;

  const r = saida as unknown as Parametros;
  if (!(r.tef >= 0 && r.tef < 1)) erroParametro("tef", "deve estar entre 0 e 1.");
  if (!(r.semaforoLimiteVerdeAmarelo < r.semaforoLimiteAmareloVermelho)) {
    erroParametro("semaforoLimiteVerdeAmarelo", "deve ser menor que o limite amarelo/vermelho.");
  }
  if (!(r.intensidadeLeveMaximo < r.intensidadeModeradaMaximo)) {
    erroParametro("intensidadeLeveMaximo", "deve ser menor que o limite da intensidade moderada.");
  }
  for (const nome of ["pesoRefeicaoGrande", "pesoRefeicaoPequena", "arredondamentoPorcaoGramas", "opcoesPorRefeicao"] as const) {
    if (!(r[nome] > 0)) erroParametro(nome, "deve ser maior que zero.");
  }
  return r;
}

// ---------- Catálogo ----------

export interface ItemRotina {
  codigo: string;
  nome: string;
  met: number;
}

export interface Atividade {
  grupo: string;
  codigo: string;
  nome: string;
  met: number;
  intensidade?: Intensidade;
  /** Opção comum do grupo, já escolhida na tela (as outras ficam em "meu treino é diferente"). */
  padrao?: boolean;
  /** Descrição em português simples para a tela. */
  explicacao?: string;
}

/** Decisão 50: perguntas simples da rotina; cada resposta aponta para um item de `rotina`. */
export interface PerguntasRotina {
  sono: string;
  tarefas: string;
  trabalhos: { codigo: string; nome: string }[];
  deslocamentos: { codigo: string; nome: string }[];
}

export interface Catalogo {
  fonte: string;
  versaoFonte: string;
  rotina: ItemRotina[];
  atividades: Atividade[];
  perguntasRotina: PerguntasRotina;
  /** Decisão 122: tipos de cardio do painel, cada um com as opções (atividades acima) e um rótulo simples. */
  cardio: { origem: string; tipos: TipoCardio[] };
}

export interface TipoCardio {
  nome: string;
  /** Pergunta da escolha ("Qual a velocidade?"); sem ela, o tipo tem uma opção só. */
  pergunta?: string;
  opcoes: { codigo: string; rotulo: string }[];
}

const INTENSIDADES: readonly string[] = ["leve", "moderada", "vigorosa"];

export function carregarCatalogo(arquivo: Catalogo = catalogoJson as Catalogo): Catalogo {
  const erro = (m: string): never => {
    throw new ErroMotor("CATALOGO_INVALIDO", m);
  };
  if (!arquivo.fonte || !arquivo.versaoFonte) erro("Catálogo sem fonte ou versão da fonte.");
  const verificar = (lista: { codigo: string; met: number }[], nome: string) => {
    const vistos = new Set<string>();
    for (const item of lista) {
      if (!/^\d{5}$/.test(item.codigo)) erro(`${nome}: código inválido "${item.codigo}".`);
      if (vistos.has(item.codigo)) erro(`${nome}: código repetido "${item.codigo}".`);
      vistos.add(item.codigo);
      if (!(typeof item.met === "number" && item.met > 0)) erro(`${nome}: MET inválido em "${item.codigo}".`);
    }
  };
  verificar(arquivo.rotina, "rotina");
  const pr = arquivo.perguntasRotina;
  if (!pr) erro("Catálogo sem as perguntas da rotina.");
  for (const codigo of [pr.sono, pr.tarefas, ...pr.trabalhos.map((t) => t.codigo), ...pr.deslocamentos.map((t) => t.codigo)]) {
    if (!arquivo.rotina.some((r) => r.codigo === codigo)) erro(`perguntasRotina: código fora da rotina "${codigo}".`);
  }
  verificar(arquivo.atividades, "atividades");
  for (const a of arquivo.atividades) {
    if (a.intensidade !== undefined && !INTENSIDADES.includes(a.intensidade)) {
      erro(`atividades: intensidade inválida em "${a.codigo}".`);
    }
  }
  if (!arquivo.cardio?.tipos?.length) erro("Catálogo sem os tipos de cardio.");
  for (const t of arquivo.cardio.tipos) {
    if (!t.opcoes.length || (t.opcoes.length > 1 && !t.pergunta)) erro(`cardio: "${t.nome}" sem opções ou sem pergunta.`);
    for (const o of t.opcoes) {
      if (!arquivo.atividades.some((a) => a.codigo === o.codigo)) erro(`cardio: código fora das atividades "${o.codigo}".`);
    }
  }
  return arquivo;
}

// ---------- Cardápio base do montador de dieta (SPEC 3.8, decisões 29 e 45) ----------

export type MomentoRefeicao = "cafe" | "lanche" | "principal";
export type PorteRefeicao = "grande" | "pequena";

export interface ItemModelo {
  /** Número do alimento na TACO. */
  tacoId: number;
  /** Nome curto mostrado ao usuário. */
  nome: string;
  /** Porção de partida, ajustada pelo motor (exceto itens fixos). */
  gramas: number;
  /** Salada, legumes e azeite: a quantidade não muda. */
  fixo?: boolean;
}

export interface RefeicaoModelo {
  id: string;
  momento: MomentoRefeicao;
  nome: string;
  /** Restrições que esta refeição contém (códigos de `restricoes`). */
  contem: string[];
  itens: ItemModelo[];
}

export interface LugarRefeicao {
  nome: string;
  momento: MomentoRefeicao;
  porte: PorteRefeicao;
}

/** Medida caseira de um alimento (IBGE 2011, decisão 51): a porção anda em `passo` medidas (1 ou meia). */
export interface MedidaCaseira {
  singular: string;
  plural: string;
  gramas: number;
  passo: number;
  /** Bebida: mostra "ml" em vez de "g" (decisão 86); 1 ml conta como 1 g. */
  ml?: boolean;
  referencia: string;
}

export interface Cardapio {
  fonte: string;
  fonteMedidas: string;
  /** Medida caseira por número do alimento na TACO. */
  medidas: Record<string, MedidaCaseira>;
  restricoes: { codigo: string; nome: string }[];
  estilos: { codigo: string; nome: string; exclui: string[] }[];
  /** Refeições do dia por quantidade de refeições ("3", "4", "5"). */
  estruturas: Record<string, LugarRefeicao[]>;
  refeicoes: RefeicaoModelo[];
}

const MOMENTOS: readonly string[] = ["cafe", "lanche", "principal"];
const PORTES: readonly string[] = ["grande", "pequena"];

export function carregarCardapio(arquivo: Cardapio = cardapioJson as Cardapio): Cardapio {
  const erro = (m: string): never => {
    throw new ErroMotor("CATALOGO_INVALIDO", `Cardápio: ${m}`);
  };
  if (!arquivo.fonte) erro("sem fonte.");
  if (!arquivo.fonteMedidas) erro("medidas caseiras sem fonte.");
  for (const [id, m] of Object.entries(arquivo.medidas)) {
    if (!(m.gramas > 0) || !(m.passo === 1 || m.passo === 0.5) || !m.referencia) erro(`medida inválida para o alimento ${id}.`);
  }
  const codigos = new Set(arquivo.restricoes.map((r) => r.codigo));
  if (codigos.size !== arquivo.restricoes.length) erro("restrição repetida.");
  for (const e of arquivo.estilos) for (const c of e.exclui) if (!codigos.has(c)) erro(`estilo "${e.codigo}" exclui restrição desconhecida "${c}".`);
  for (const [qtd, lugares] of Object.entries(arquivo.estruturas)) {
    if (lugares.length !== Number(qtd)) erro(`a estrutura de ${qtd} refeições tem ${lugares.length}.`);
    for (const l of lugares) {
      if (!MOMENTOS.includes(l.momento)) erro(`momento inválido "${l.momento}".`);
      if (!PORTES.includes(l.porte)) erro(`porte inválido "${l.porte}".`);
    }
  }
  const ids = new Set<string>();
  for (const r of arquivo.refeicoes) {
    if (ids.has(r.id)) erro(`refeição repetida "${r.id}".`);
    ids.add(r.id);
    if (!MOMENTOS.includes(r.momento)) erro(`momento inválido em "${r.id}".`);
    for (const c of r.contem) if (!codigos.has(c)) erro(`"${r.id}" usa restrição desconhecida "${c}".`);
    if (r.itens.length === 0) erro(`"${r.id}" sem alimentos.`);
    if (!r.itens.some((i) => !i.fixo)) erro(`"${r.id}" precisa de pelo menos um alimento ajustável.`);
    for (const i of r.itens) {
      if (!Number.isInteger(i.tacoId) || i.tacoId <= 0) erro(`"${r.id}": número da TACO inválido.`);
      if (!(i.gramas > 0)) erro(`"${r.id}": gramas inválidas em "${i.nome}".`);
      const m = arquivo.medidas[String(i.tacoId)];
      // Itens fixos não são ajustados: precisam cair numa medida inteira (ou meia), para a tela mostrar certo.
      if (i.fixo && m) {
        const medidas = i.gramas / (m.gramas * m.passo);
        if (Math.abs(medidas - Math.round(medidas)) > 1e-9) erro(`"${r.id}": "${i.nome}" fixo precisa ser múltiplo de ${m.gramas * m.passo} g.`);
      }
    }
  }
  return arquivo;
}

// ---------- Regras do montador de treino (SPEC 3.8, decisões 30 e 46) ----------

export type LocalTreino = "academia" | "casa";

export interface NivelTreino {
  codigo: string;
  nome: string;
  series: number;
  repeticoesMin: number;
  repeticoesMax: number;
  descanso: string;
  fonte: string;
}

export interface DivisaoTreino {
  codigo: string;
  nome: string;
  descricao: string;
  /** Cada treino (A, B, C...) com os grupos e quantos exercícios de cada, em ordem de prioridade. */
  treinos: { letra: string; nome: string; grupos: [string, number][] }[];
}

/** Foco do treino (decisão 107): troca o que entra em cada treino de uma divisão, mantendo as letras. */
export interface FocoTreino {
  codigo: string;
  nome: string;
  descricao: string;
  /** Treinos por divisão; a divisão que não aparece fica como está. */
  divisoes?: Record<string, DivisaoTreino["treinos"]>;
}

export interface GrupoMuscular {
  codigo: string;
  nome: string;
  academia: string[];
  casa: string[];
}

export interface ConfigTreino {
  fonte: string;
  regras: {
    segundosPorRepeticao: number;
    descansoMaximoSegundos: number;
    diasMinimos: number;
    diasMaximos: number;
    vezesPorGrupoMinimo: number;
    diasMaximosIniciante: number;
    intervaloMinimoMesmoTreinoDias: number;
  };
  niveis: NivelTreino[];
  locais: { codigo: LocalTreino; nome: string; atividade: string; fonte: string }[];
  divisoes: DivisaoTreino[];
  /** O primeiro é o padrão (sem prioridade). */
  focos: FocoTreino[];
  /** Divisão recomendada por dias de treino ("1" a "6") e nível. */
  recomendacao: Record<string, Record<string, string>>;
  grupos: GrupoMuscular[];
}

const REGRAS_TREINO = [
  "segundosPorRepeticao", "descansoMaximoSegundos", "diasMinimos", "diasMaximos", "vezesPorGrupoMinimo",
  "diasMaximosIniciante", "intervaloMinimoMesmoTreinoDias",
] as const;

// O arquivo guarda cada regra com valor, fonte e status; o motor usa só os valores.
export interface ArquivoTreino extends Omit<ConfigTreino, "regras" | "recomendacao" | "focos"> {
  focos: { fonte: string; lista: FocoTreino[] };
  regras: Record<string, EntradaParametro>;
  recomendacao: { fonte: string; porDias: Record<string, Record<string, string>> };
}

export function carregarConfigTreino(arquivo: ArquivoTreino = treinoJson as unknown as ArquivoTreino, C: Catalogo = carregarCatalogo()): ConfigTreino {
  const erro = (m: string): never => {
    throw new ErroMotor("CATALOGO_INVALIDO", `Treino: ${m}`);
  };
  if (!arquivo.fonte || !arquivo.recomendacao?.fonte) erro("sem fonte.");
  const regras: Record<string, number> = {};
  for (const nome of REGRAS_TREINO) {
    const r = arquivo.regras[nome];
    if (!r || !r.fonte) erro(`regra "${nome}" sem fonte.`);
    if (typeof r!.valor !== "number" || !(r!.valor > 0)) erro(`regra "${nome}" deve ser um número maior que zero.`);
    regras[nome] = r!.valor as number;
  }
  if (regras.diasMinimos! > regras.diasMaximos!) erro("dias mínimos maiores que os máximos.");
  for (const n of arquivo.niveis) {
    if (!n.fonte) erro(`nível "${n.codigo}" sem fonte.`);
    if (!(n.series > 0 && n.repeticoesMin > 0 && n.repeticoesMin <= n.repeticoesMax)) erro(`nível "${n.codigo}" com séries ou repetições inválidas.`);
  }
  for (const l of arquivo.locais) {
    if (!C.atividades.some((a) => a.codigo === l.atividade)) erro(`local "${l.codigo}" usa atividade fora do catálogo.`);
  }
  const grupos = new Set(arquivo.grupos.map((g) => g.codigo));
  for (const g of arquivo.grupos) {
    for (const l of arquivo.locais) if (!(g[l.codigo]?.length > 0)) erro(`grupo "${g.codigo}" sem exercícios para "${l.codigo}".`);
  }
  const divisoes = new Set(arquivo.divisoes.map((d) => d.codigo));
  for (const d of arquivo.divisoes) {
    const letras = new Set(d.treinos.map((t) => t.letra));
    if (letras.size !== d.treinos.length || d.treinos.length === 0) erro(`divisão "${d.codigo}" com treinos repetidos ou vazia.`);
    for (const t of d.treinos) for (const [g, q] of t.grupos) {
      if (!grupos.has(g)) erro(`divisão "${d.codigo}" usa grupo desconhecido "${g}".`);
      if (!(Number.isInteger(q) && q > 0)) erro(`divisão "${d.codigo}": quantidade inválida em "${g}".`);
    }
  }
  if (!arquivo.focos?.fonte || !(arquivo.focos.lista?.length > 0)) erro("focos sem fonte ou vazios.");
  for (const f of arquivo.focos.lista) {
    for (const [cod, treinos] of Object.entries(f.divisoes ?? {})) {
      const d = arquivo.divisoes.find((x) => x.codigo === cod) ?? erro(`foco "${f.codigo}" usa divisão desconhecida "${cod}".`);
      const letras = (l: { letra: string }[]) => l.map((t) => t.letra).join();
      if (letras(treinos) !== letras(d.treinos)) erro(`foco "${f.codigo}" muda os treinos da divisão "${cod}".`);
      for (const t of treinos) for (const [g, q] of t.grupos) {
        if (!grupos.has(g)) erro(`foco "${f.codigo}" usa grupo desconhecido "${g}".`);
        if (!(Number.isInteger(q) && q > 0)) erro(`foco "${f.codigo}": quantidade inválida em "${g}".`);
      }
    }
  }
  for (let dias = regras.diasMinimos!; dias <= regras.diasMaximos!; dias++) {
    const linha = arquivo.recomendacao.porDias[String(dias)];
    if (!linha) erro(`falta a recomendação para ${dias} dia(s).`);
    for (const n of arquivo.niveis) {
      const cod = linha![n.codigo];
      if (!cod || !divisoes.has(cod)) erro(`recomendação inválida para ${dias} dia(s), nível "${n.codigo}".`);
      if (arquivo.divisoes.find((d) => d.codigo === cod)!.treinos.length > dias) erro(`recomendação com mais treinos que dias (${dias}).`);
    }
  }
  return { ...arquivo, regras: regras as ConfigTreino["regras"], recomendacao: arquivo.recomendacao.porDias, focos: arquivo.focos.lista };
}

export const PARAMETROS: Parametros = carregarParametros();
export const CATALOGO: Catalogo = carregarCatalogo();
export const CARDAPIO: Cardapio = carregarCardapio();
export const TREINO: ConfigTreino = carregarConfigTreino(treinoJson as unknown as ArquivoTreino, CATALOGO);
