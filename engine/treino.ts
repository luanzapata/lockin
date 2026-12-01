/**
 * Montador de treino (SPEC 3.8, decisões 30 e 46). A partir dos dias disponíveis, de quantos dias a pessoa
 * quer treinar, do tempo por sessão, do local, do nível, do foco (decisão 107) e da divisão preferida (ou "o app escolhe"),
 * propõe a ficha: quais dias, qual treino em cada dia (A, B, C...), exercícios, séries e repetições.
 *
 * Regras (todas em config/treino.json, com fonte):
 * - Divisão recomendada por dias e nível (ACSM 2009). Se a divisão faria o mesmo treino em dias seguidos
 *   (menos de 48 h, ACSM 2011), "o app escolhe" passa para a próxima divisão que funciona; escolhida pela
 *   pessoa, o app explica e não monta.
 * - Os dias de treino são espalhados na semana (maior intervalo possível entre eles).
 * - Séries, repetições e descanso pelo nível. A quantidade de exercícios cabe no tempo da sessão,
 *   estimado por séries × (repetições × segundos por repetição + descanso).
 * - Calorias do treino continuam pelo MET do catálogo (atividade do local); nada aqui muda o gasto.
 * Função pura.
 */
import type { ConfigTreino, DivisaoTreino, LocalTreino, NivelTreino } from "./config";
import { ErroMotor } from "./erros";

export interface EntradaTreino {
  /** Dias em que a pessoa pode treinar (0 = segunda ... 6 = domingo). */
  diasDisponiveis: number[];
  diasPorSemana: number;
  minutos: number;
  local: LocalTreino;
  nivel: string;
  /** Código da divisão ou "auto" (o app escolhe). */
  divisao: string;
  /** Foco (decisão 107): código de config/treino.json; sem ele, o primeiro (o corpo todo). */
  foco?: string;
  /** Exercícios trocados pela pessoa: chave "A-0" (treino e posição) → nome de outro exercício do mesmo grupo. */
  trocas?: Record<string, string>;
}

export interface ExercicioProposto {
  grupo: string;
  nomeGrupo: string;
  nome: string;
  series: number;
  repeticoes: string;
  descanso: string;
  /** Outros exercícios do mesmo grupo, para trocar. */
  alternativas: string[];
}

export interface TreinoProposto {
  letra: string;
  nome: string;
  diasDaSemana: number[];
  exercicios: ExercicioProposto[];
}

export type AvisoTreino =
  | { tipo: "poucas_vezes_por_grupo"; vezes: number; minimo: number; grupos: string[]; todos: boolean }
  | { tipo: "iniciante_muitos_dias"; dias: number; maximo: number }
  | { tipo: "divisao_trocada"; pedida: string; usada: string };

export interface FichaProposta {
  divisao: { codigo: string; nome: string };
  foco: { codigo: string; nome: string };
  local: LocalTreino;
  atividade: string;
  minutos: number;
  nivel: { codigo: string; nome: string };
  treinos: TreinoProposto[];
  avisos: AvisoTreino[];
}

const invalido = (mensagem: string, detalhes: Record<string, unknown> = {}): never => {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem, detalhes);
};

/** Distância entre dois dias da semana, dando a volta (domingo → segunda = 1). */
const distancia = (a: number, b: number) => {
  const d = Math.abs(a - b);
  return Math.min(d, 7 - d);
};

function combinacoes(lista: number[], k: number): number[][] {
  if (k === 0) return [[]];
  if (lista.length < k) return [];
  const [primeiro, ...resto] = lista;
  return [...combinacoes(resto, k - 1).map((c) => [primeiro!, ...c]), ...combinacoes(resto, k)];
}

/** Escolhe `n` dias entre os disponíveis com o maior intervalo mínimo entre eles (empate: os primeiros da semana). */
export function espalharDias(disponiveis: number[], n: number): number[] {
  const dias = [...new Set(disponiveis)].sort((a, b) => a - b);
  let melhor: number[] = [];
  let melhorGap = -1;
  let melhorSoma = -1;
  for (const c of combinacoes(dias, n)) {
    const gaps = c.map((d, i) => distancia(d, c[(i + 1) % c.length]!));
    const gap = c.length > 1 ? Math.min(...gaps) : 7;
    const soma = c.length > 1 ? gaps.reduce((s, g) => s + g, 0) : 0;
    if (gap > melhorGap || (gap === melhorGap && soma > melhorSoma)) [melhor, melhorGap, melhorSoma] = [c, gap, soma];
  }
  return melhor;
}

/**
 * Decisão 120: a pessoa diz só quantas vezes por semana treina. Para guardar a frequência, as sessões são espalhadas
 * pela semana (o mais longe possível umas das outras) e repartidas em rodízio entre os `quantos` treinos (A, B...).
 * Esses dias são internos: não aparecem na tela e não dizem qual treino fazer em cada dia.
 */
export function diasDaFrequencia(vezes: number, quantos = 1): number[][] {
  if (!Number.isInteger(vezes) || vezes < 1 || vezes > 7) invalido("Escolha de 1 a 7 vezes por semana.", { vezes });
  if (!Number.isInteger(quantos) || quantos < 1 || quantos > vezes) {
    invalido(`Com ${quantos} treinos diferentes, treine pelo menos ${quantos} vezes por semana.`, { vezes, quantos });
  }
  const r = Array.from({ length: quantos }, () => [] as number[]);
  espalharDias([0, 1, 2, 3, 4, 5, 6], vezes).forEach((d, i) => r[i % quantos]!.push(d));
  return r;
}

/** Distribui as letras em rodízio e confere o intervalo mínimo entre sessões do mesmo treino. */
function distribuir(dias: number[], divisao: DivisaoTreino, intervaloMinimo: number): Map<string, number[]> | null {
  const porLetra = new Map<string, number[]>(divisao.treinos.map((t) => [t.letra, []]));
  dias.forEach((d, i) => porLetra.get(divisao.treinos[i % divisao.treinos.length]!.letra)!.push(d));
  for (const lista of porLetra.values()) {
    if (lista.length === 0) return null;
    for (let i = 0; i < lista.length; i++) {
      for (let j = i + 1; j < lista.length; j++) if (distancia(lista[i]!, lista[j]!) < intervaloMinimo) return null;
    }
  }
  return porLetra;
}

/** Quantos exercícios cabem na sessão: séries × (repetições × segundos por repetição + descanso). */
export function exerciciosQueCabem(minutos: number, nivel: NivelTreino, T: ConfigTreino): number {
  const porExercicio = (nivel.series * (nivel.repeticoesMax * T.regras.segundosPorRepeticao + T.regras.descansoMaximoSegundos)) / 60;
  return Math.max(1, Math.floor(minutos / porExercicio));
}

export function montarTreino(e: EntradaTreino, T: ConfigTreino): FichaProposta {
  const R = T.regras;
  const disponiveis = [...new Set(e.diasDisponiveis)];
  if (disponiveis.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) invalido("Dias da semana inválidos.");
  if (!Number.isInteger(e.diasPorSemana) || e.diasPorSemana < R.diasMinimos || e.diasPorSemana > R.diasMaximos) {
    invalido(`Escolha de ${R.diasMinimos} a ${R.diasMaximos} dias de treino por semana.`, { diasPorSemana: e.diasPorSemana });
  }
  if (disponiveis.length < e.diasPorSemana) {
    invalido("Marque pelo menos tantos dias livres quantos dias você quer treinar.", { disponiveis: disponiveis.length, diasPorSemana: e.diasPorSemana });
  }
  if (!Number.isInteger(e.minutos) || e.minutos <= 0) invalido("Informe quanto tempo você tem por treino.");
  const local = T.locais.find((l) => l.codigo === e.local) ?? invalido("Escolha onde você treina.");
  const nivel = T.niveis.find((n) => n.codigo === e.nivel) ?? invalido("Escolha há quanto tempo você treina.");
  const foco = e.foco === undefined ? T.focos[0]! : (T.focos.find((f) => f.codigo === e.foco) ?? invalido("Escolha o foco do treino."));

  const dias = espalharDias(disponiveis, e.diasPorSemana);
  const cabe = (d: DivisaoTreino) => d.treinos.length <= e.diasPorSemana;
  let divisao: DivisaoTreino;
  let distribuicao: Map<string, number[]> | null;
  const avisos: AvisoTreino[] = [];
  if (e.divisao === "auto") {
    const recomendada = T.recomendacao[String(e.diasPorSemana)]![nivel.codigo]!;
    const ordem = [T.divisoes.find((d) => d.codigo === recomendada)!, ...T.divisoes.filter((d) => d.codigo !== recomendada)];
    const achada = ordem.filter(cabe).map((d) => [d, distribuir(dias, d, R.intervaloMinimoMesmoTreinoDias)] as const).find(([, m]) => m !== null);
    if (!achada) invalido("Com esses dias não dá para descansar 48 h entre treinos iguais. Marque outros dias livres.");
    [divisao, distribuicao] = achada!;
    if (divisao.codigo !== recomendada) avisos.push({ tipo: "divisao_trocada", pedida: recomendada, usada: divisao.codigo });
  } else {
    divisao = T.divisoes.find((d) => d.codigo === e.divisao) ?? invalido("Divisão de treino desconhecida.", { divisao: e.divisao });
    if (!cabe(divisao)) invalido(`A divisão ${divisao.nome} precisa de pelo menos ${divisao.treinos.length} dias de treino.`, { divisao: divisao.codigo });
    distribuicao = distribuir(dias, divisao, R.intervaloMinimoMesmoTreinoDias);
    if (!distribuicao) {
      invalido(`Com esses dias, a divisão ${divisao.nome} repetiria o mesmo treino sem 48 h de descanso. Marque outros dias ou deixe o app escolher.`, { divisao: divisao.codigo });
    }
  }

  const quantos = exerciciosQueCabem(e.minutos, nivel, T);
  // Com foco, os mesmos treinos (letras e dias) recebem outros grupos, o prioritário primeiro (ACSM 2009).
  const treinos = (foco.divisoes?.[divisao.codigo] ?? divisao.treinos).map((t): TreinoProposto => {
    const exercicios: ExercicioProposto[] = [];
    for (const [codigo, qtd] of t.grupos) {
      const grupo = T.grupos.find((g) => g.codigo === codigo)!;
      const lista = grupo[local.codigo];
      for (let i = 0; i < Math.min(qtd, lista.length); i++) {
        exercicios.push({
          grupo: codigo, nomeGrupo: grupo.nome, nome: lista[i]!, series: nivel.series,
          repeticoes: `${nivel.repeticoesMin} a ${nivel.repeticoesMax}`, descanso: nivel.descanso, alternativas: lista,
        });
      }
    }
    const cortados = exercicios.slice(0, quantos);
    cortados.forEach((x, i) => {
      const troca = e.trocas?.[`${t.letra}-${i}`];
      if (troca === undefined) return;
      if (!x.alternativas.includes(troca)) invalido(`"${troca}" não é um exercício de ${x.nomeGrupo.toLowerCase()}.`, { troca });
      x.nome = troca;
    });
    return { letra: t.letra, nome: t.nome, diasDaSemana: distribuicao!.get(t.letra)!, exercicios: cortados };
  });

  // Quantas vezes por semana cada grupo é treinado; avisa quais ficam abaixo do mínimo recomendado.
  const vezes = new Map<string, number>();
  for (const t of treinos) for (const g of new Set(t.exercicios.map((x) => x.grupo))) vezes.set(g, (vezes.get(g) ?? 0) + t.diasDaSemana.length);
  const poucos = [...vezes].filter(([, n]) => n < R.vezesPorGrupoMinimo);
  if (poucos.length > 0) {
    avisos.push({
      tipo: "poucas_vezes_por_grupo",
      vezes: Math.min(...poucos.map(([, n]) => n)),
      minimo: R.vezesPorGrupoMinimo,
      grupos: poucos.map(([g]) => T.grupos.find((x) => x.codigo === g)!.nome),
      todos: poucos.length === vezes.size,
    });
  }
  // O primeiro nível da configuração é o de iniciante.
  if (nivel.codigo === T.niveis[0]!.codigo && e.diasPorSemana > R.diasMaximosIniciante) {
    avisos.push({ tipo: "iniciante_muitos_dias", dias: e.diasPorSemana, maximo: R.diasMaximosIniciante });
  }

  return {
    divisao: { codigo: divisao.codigo, nome: divisao.nome },
    foco: { codigo: foco.codigo, nome: foco.nome },
    local: local.codigo,
    atividade: local.atividade,
    minutos: e.minutos,
    nivel: { codigo: nivel.codigo, nome: nivel.nome },
    treinos,
    avisos,
  };
}

/**
 * Modelo de ficha de uma divisão (decisão 75), para a pessoa partir dele e montar a própria ficha: os treinos
 * (A, B...), os exercícios do local com séries e repetições do nível. Sem dias: a pessoa escolhe, e é a ficha dela.
 */
export function modeloDeFicha(divisao: string, local: LocalTreino, nivelCodigo: string, T: ConfigTreino) {
  const d = T.divisoes.find((x) => x.codigo === divisao) ?? invalido("Divisão de treino desconhecida.", { divisao });
  const nivel = T.niveis.find((n) => n.codigo === nivelCodigo) ?? invalido("Nível desconhecido.", { nivel: nivelCodigo });
  return d.treinos.map((t) => ({
    letra: t.letra,
    nome: t.nome,
    exercicios: t.grupos.flatMap(([codigo, qtd]) => {
      const grupo = T.grupos.find((g) => g.codigo === codigo)!;
      return grupo[local].slice(0, qtd).map((nome) => ({
        grupo: codigo, nomeGrupo: grupo.nome, nome, series: nivel.series,
        repeticoes: `${nivel.repeticoesMin} a ${nivel.repeticoesMax}`, descanso: nivel.descanso,
      }));
    }),
  }));
}
