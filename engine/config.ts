/**
 * Carrega e valida os parâmetros (config/parametros.json) e o catálogo de atividades
 * (config/catalogo.json). Nenhum valor numérico do motor fica escrito no código: todos vêm daqui.
 */
import parametrosJson from "../config/parametros.json";
import catalogoJson from "../config/catalogo.json";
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
  "idadeMinima", "janelaMediaMovelDias", "janelaRitmoRealDias", "intensidadeLeveMaximo",
  "intensidadeModeradaMaximo", "redistribuicaoAumentoMaximoKcal", "deslizesRepetidosQuantidade",
  "deslizesRepetidosJanelaDias", "presumidosSeguidosParaConfirmacao", "prazoDetalhamentoDias",
  "lembretesMaximoPorDiaPendente", "fracaoMaximaMargemConsumo", "plausibilidadeFracaoBasal",
  "avisoPlanoAlimentarFracao",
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
}

export interface Catalogo {
  fonte: string;
  versaoFonte: string;
  rotina: ItemRotina[];
  atividades: Atividade[];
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
  verificar(arquivo.atividades, "atividades");
  for (const a of arquivo.atividades) {
    if (a.intensidade !== undefined && !INTENSIDADES.includes(a.intensidade)) {
      erro(`atividades: intensidade inválida em "${a.codigo}".`);
    }
  }
  return arquivo;
}

export const PARAMETROS: Parametros = carregarParametros();
export const CATALOGO: Catalogo = carregarCatalogo();
