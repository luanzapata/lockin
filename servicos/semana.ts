/**
 * Plano da semana: junta os dados salvos e o motor de cálculo.
 * Recalculado a partir da segunda-feira (decisões 10 e 13): peso tendência, basal, gasto previsto
 * de cada dia, déficit, meta calórica fixa da semana e semáforo.
 */
import { calcularTmb, type ResultadoTmb } from "../engine/basal";
import { CATALOGO, type Catalogo, PARAMETROS, type Parametros } from "../engine/config";
import { type Data, idadeEmAnos, inicioDaSemana } from "../engine/datas";
import { deficitManutencao, deficitModoData, deficitModoRitmo, type PlanoDeficit } from "../engine/deficit";
import { ErroMotor } from "../engine/erros";
import { gastoMedioDoDia } from "../engine/gasto";
import { metaDaSemana, verificarPlanoAlimentar } from "../engine/metaCalorica";
import { type RegistroPeso, pesoTendencia } from "../engine/peso";
import { avaliarSemaforo, corMaisGrave, type ResultadoSemaforo } from "../engine/semaforo";
import { corDoPesoDeChegada, planoDeGanho } from "../engine/ganho";
import { avaliarTriagem } from "../engine/triagem";
import { totalDoPlano } from "../db/alimentacao";
import type { DefinicaoMeta } from "../db/metas";
import type { Banco } from "../db/conexao";
import { obterMetaAtiva } from "../db/metas";
import { listarPesos } from "../db/pesos";
import { type TipoDia, listarTreinosPlanejados, obterBlocosDoPerfil, obterDiasDaSemana } from "../db/rotina";
import { type Perfil, obterPerfil } from "../db/usuarios";

export type ItemFaltante = "corpo" | "triagem" | "peso" | "meta" | "rotina";

function incompleto(item: ItemFaltante, mensagem: string): never {
  throw new ErroMotor("CADASTRO_INCOMPLETO", mensagem, { item });
}

export interface CorpoCompleto {
  sexo: NonNullable<Perfil["sexo"]>;
  nascimento: string;
  alturaCm: number;
  gordura: Perfil["gordura"];
}

export function exigirCorpo(perfil: Perfil): CorpoCompleto {
  if (!perfil.sexo || !perfil.nascimento || !perfil.alturaCm) incompleto("corpo", "Preencha sexo, data de nascimento e altura.");
  return { sexo: perfil.sexo, nascimento: perfil.nascimento, alturaCm: perfil.alturaCm, gordura: perfil.gordura };
}

/** SPEC 3.6: sem triagem respondida e liberada, nenhum plano de déficit é gerado. */
export function exigirTriagemLiberada(perfil: Perfil, nascimento: string, hoje: Data, P: Parametros): void {
  if (!perfil.triagem) incompleto("triagem", "Responda a triagem de saúde antes de gerar o plano.");
  const r = avaliarTriagem({ idade: idadeEmAnos(nascimento, hoje), ...perfil.triagem }, P);
  if (!r.liberado) {
    throw new ErroMotor("TRIAGEM_BLOQUEIA", "Nestes casos o plano não é gerado automaticamente: procure acompanhamento profissional.", {
      motivos: r.motivos,
    });
  }
}

/**
 * Peso tendência na data. Se não houver registro nos últimos dias da janela, usa a tendência
 * do registro mais recente anterior à data. Sem nenhum registro, retorna null.
 */
export function tendenciaAte(registros: RegistroPeso[], data: Data, P: Parametros): { kg: number; data: Data } | null {
  const ate = registros.filter((r) => r.data <= data);
  if (ate.length === 0) return null;
  const naData = pesoTendencia(ate, data, P);
  if (naData !== null) return { kg: naData, data };
  const ultima = ate[ate.length - 1]!.data;
  return { kg: pesoTendencia(ate, ultima, P)!, data: ultima };
}

export interface GastoSemana {
  segunda: Data;
  corpo: CorpoCompleto;
  pesoTendencia: { kg: number; data: Data };
  tmb: ResultadoTmb;
  tipos: TipoDia[];
  /** Gasto previsto (sem TEF) de segunda a domingo. */
  gPorDia: number[];
  gMedio: number;
  /** Média por dia: basal + rotina + treinos = gMedio (decisão 55). */
  composicao: { basal: number; rotina: number; treinos: number };
}

export interface PlanoSemana extends GastoSemana {
  deficit: PlanoDeficit;
  metaCalorica: number;
  semaforo: ResultadoSemaforo;
  avisosPlanoAlimentar: Partial<Record<TipoDia, { total: number; diferenca: number; fracao: number; aviso: boolean }>>;
}

/**
 * Gasto previsto da semana que contém `data`, sem depender da meta.
 * `referencia` é a data usada para o peso tendência, a idade e a triagem (padrão: a segunda-feira).
 */
export function gastoDaSemana(
  db: Banco, usuarioId: number, data: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO, referencia?: Data,
): GastoSemana {
  const segunda = inicioDaSemana(data);
  const ref = referencia ?? segunda;
  const perfil = obterPerfil(db, usuarioId);
  const corpo = exigirCorpo(perfil);
  exigirTriagemLiberada(perfil, corpo.nascimento, ref, P);

  // Decisão 38: na primeira semana de uso (começou depois da segunda-feira), ainda não há peso
  // antes da referência; usa o primeiro registro.
  let pt = tendenciaAte(listarPesos(db, usuarioId, ref), ref, P);
  if (!pt) {
    const todos = listarPesos(db, usuarioId);
    if (todos.length > 0) pt = tendenciaAte(todos, todos[0]!.data, P);
  }
  if (!pt) incompleto("peso", "Registre seu peso para gerar o plano.");

  const tiposOuNulos = obterDiasDaSemana(db, usuarioId);
  if (tiposOuNulos.some((t) => t === null)) incompleto("rotina", "Defina o tipo de cada dia da semana (útil ou folga).");
  const tipos = tiposOuNulos as TipoDia[];
  const blocos = { util: obterBlocosDoPerfil(db, usuarioId, "util"), folga: obterBlocosDoPerfil(db, usuarioId, "folga") };
  for (const t of new Set(tipos)) if (blocos[t].length === 0) incompleto("rotina", `Preencha a rotina de 24 h do dia de ${t === "util" ? "trabalho" : "folga"}.`);

  const tmb = calcularTmb(
    { sexo: corpo.sexo, pesoKg: pt.kg, alturaCm: corpo.alturaCm, idade: idadeEmAnos(corpo.nascimento, ref), ...(corpo.gordura ? { gordura: corpo.gordura } : {}) },
    P,
  );

  // Decisão 120: sem dia fixo de treino, cada dia leva a média dos treinos da semana (vezes por semana ÷ 7).
  const treinos = treinosDaSemana(db, usuarioId);
  const dias = tipos.map((tipo) => gastoMedioDoDia({ tmb: tmb.tmb, orcamento: blocos[tipo], treinos }, C, P));
  const gPorDia = dias.map((x) => x.G);
  const gMedio = gPorDia.reduce((s, g) => s + g, 0) / 7;
  // Decisão 55: de onde vem o gasto, em média por dia. Basal (o corpo em repouso), o que a rotina soma ao
  // basal (trabalho, deslocamento, tarefas) e o que os treinos somam acima de ficar sentado no mesmo tempo.
  const treinosMedio = dias.reduce((s, x) => s + x.kcalTreinoLiquido, 0) / 7;
  const composicao = { basal: tmb.tmb, rotina: gMedio - tmb.tmb - treinosMedio, treinos: treinosMedio };
  return { segunda, corpo, pesoTendencia: pt, tmb, tipos, gPorDia, gMedio, composicao };
}

/**
 * Déficit diário de uma meta: por data, por ritmo, zero (objetivos de manter o peso, decisão 47) ou negativo
 * (ganhar massa, decisão 111: o superávit sai do gasto previsto `G`; sem G, fica 0 até a rotina ser preenchida).
 */
export function deficitDaMeta(meta: DefinicaoMeta, pesoTendencia: number, hoje: Data, P: Parametros, G: number | null = null): PlanoDeficit {
  if (meta.modo === "manter") return deficitManutencao(hoje);
  if (meta.objetivo === "ganhar") return planoDeGanho({ pesoTendencia, pesoAlvo: meta.pesoAlvoKg, hoje, ritmoPctSemana: meta.ritmo.valor, G }, P);
  return meta.modo === "data"
    ? deficitModoData({ pesoTendencia, pesoAlvo: meta.pesoAlvoKg, hoje, dataAlvo: meta.dataAlvo }, P)
    : deficitModoRitmo({ pesoTendencia, pesoAlvo: meta.pesoAlvoKg, hoje, ritmo: meta.ritmo }, P);
}

/** Decisão 120: os treinos ativos com a frequência de cada um (quantas vezes por semana). */
export function treinosDaSemana(db: Banco, usuarioId: number) {
  return listarTreinosPlanejados(db, usuarioId).map((t) => ({ id: t.id, codigo: t.codigo, minutos: t.minutos, vezesPorSemana: t.diasDaSemana.length }));
}

/** Decisão 112: a pessoa tem musculação nos treinos da semana (grupo "Musculação" do catálogo)? */
export function fazMusculacao(db: Banco, usuarioId: number, C: Catalogo = CATALOGO): boolean {
  const musculacao = new Set(C.atividades.filter((a) => a.grupo === "Musculação").map((a) => a.codigo));
  return listarTreinosPlanejados(db, usuarioId).some((t) => musculacao.has(t.codigo) && t.diasDaSemana.length > 0);
}

/** Ganhar massa (decisão 111): o peso de chegada também colore o semáforo (sobrepeso amarelo, obesidade vermelho). */
export function comPesoDeChegada<T extends { cor: ResultadoSemaforo["cor"]; motivos: ResultadoSemaforo["motivos"] }>(
  s: T, meta: DefinicaoMeta, alturaCm: number, P: Parametros,
): T {
  if (meta.objetivo !== "ganhar") return s;
  const c = corDoPesoDeChegada(meta.pesoAlvoKg, alturaCm, P);
  return { ...s, cor: corMaisGrave(s.cor, c.cor), motivos: [...s.motivos, ...c.motivos] };
}

export function planoDaSemana(db: Banco, usuarioId: number, data: Data, P: Parametros = PARAMETROS, C: Catalogo = CATALOGO): PlanoSemana {
  const g = gastoDaSemana(db, usuarioId, data, P, C);
  const meta = obterMetaAtiva(db, usuarioId);
  if (!meta) incompleto("meta", "Defina uma meta para gerar o plano.");
  const { segunda, corpo, tipos, gPorDia } = g;
  const pt = g.pesoTendencia;

  const deficit = deficitDaMeta(meta, pt.kg, segunda, P, g.gMedio);

  const semana = metaDaSemana(gPorDia, deficit.D, P);
  const semaforo = comPesoDeChegada(
    avaliarSemaforo({ ritmoPercentualSemana: deficit.ritmoPercentualSemana, G: semana.gMedio, D: deficit.D, sexo: corpo.sexo }, P),
    meta, corpo.alturaCm, P,
  );

  const avisosPlanoAlimentar: PlanoSemana["avisosPlanoAlimentar"] = {};
  for (const t of new Set(tipos)) {
    const total = totalDoPlano(db, usuarioId, t);
    if (total > 0) avisosPlanoAlimentar[t] = { total, ...verificarPlanoAlimentar(total, semana.meta, P) };
  }

  return { ...g, deficit, metaCalorica: semana.meta, semaforo, avisosPlanoAlimentar };
}
