/**
 * Montador de dieta (SPEC 3.8, decisões 29 e 45): a partir da meta calórica do motor, da quantidade de
 * refeições e das restrições do usuário, propõe opções equivalentes para cada refeição do dia.
 *
 * Regras:
 * - A meta do dia é dividida entre as refeições pelos pesos de refeição grande e pequena (configuração).
 * - Cada opção vem do cardápio base (config/cardapio.json); nenhuma opção contém algo que o usuário exclui.
 * - As porções ajustáveis são multiplicadas pelo mesmo fator para a opção chegar à parte da meta da refeição.
 *   Alimento com medida caseira (decisão 51) anda em medidas inteiras ou meias (2 ovos, 1½ pão); os outros,
 *   em passos de gramas. Se o arredondamento deixar abaixo da parte, completa no alimento que passa menos dela,
 *   então nenhuma opção fica abaixo da sua parte (nem o dia abaixo da meta) e o excesso fica pequeno.
 * - As opções de uma refeição têm praticamente as mesmas calorias; o plano conta a maior delas.
 * Função pura: as calorias por 100 g (TACO) chegam como entrada.
 */
import { kcalDaPorcao, type Macros, macrosDaPorcao, somarMacros } from "./alimentos";
import type { Cardapio, LugarRefeicao, Parametros, RefeicaoModelo } from "./config";
import { ErroMotor, exigirPositivo } from "./erros";

export interface EntradaCardapio {
  metaKcal: number;
  refeicoesPorDia: number;
  /** Códigos de restrição que o usuário não come (alergia, gosto ou estilo). */
  excluir: string[];
  /** Por refeição (na ordem do dia): quantas vezes o usuário pediu "outras opções". */
  deslocamentos?: number[];
  /** Piso de calorias do dia (SPEC 5): nenhuma opção fica abaixo da sua parte dele (decisão 65). */
  pisoKcal?: number;
  /** Meta de proteína do dia em gramas (decisão 71): cada refeição busca a sua parte, proporcional às calorias. */
  proteinaG?: number;
}

export interface ItemProposto {
  tacoId: number;
  nome: string;
  gramas: number;
  kcal: number;
  fixo: boolean;
  /** Macronutrientes da porção (decisão 56); null se a TACO não informa ou não foram passados. */
  macros: Macros | null;
  /** Porção em medida caseira (ex.: 2 unidades), quando o alimento tem medida na tabela do IBGE. */
  medida: { quantidade: number; singular: string; plural: string; gramasPorMedida: number; passo: number } | null;
}

export interface OpcaoProposta {
  id: string;
  nome: string;
  itens: ItemProposto[];
  kcal: number;
  /** Soma dos macros dos itens (null se não foram passados). */
  macros: (Macros & { completo: boolean }) | null;
}

export interface RefeicaoProposta {
  nome: string;
  momento: LugarRefeicao["momento"];
  alvoKcal: number;
  opcoes: OpcaoProposta[];
  /** Quantas opções diferentes existem para esta refeição com as restrições dadas. */
  totalDeOpcoes: number;
}

export interface CardapioProposto {
  metaKcal: number;
  refeicoes: RefeicaoProposta[];
  /** Soma da maior opção de cada refeição: é o que o plano conta. */
  totalKcal: number;
}

/** Calorias de cada refeição do dia, pelos pesos de refeição grande e pequena. */
export function dividirMeta(metaKcal: number, lugares: LugarRefeicao[], P: Parametros): number[] {
  exigirPositivo(metaKcal, "meta calórica");
  const pesos = lugares.map((l) => (l.porte === "grande" ? P.pesoRefeicaoGrande : P.pesoRefeicaoPequena));
  const soma = pesos.reduce((s, p) => s + p, 0);
  return pesos.map((p) => (metaKcal * p) / soma);
}

const kcalItem = (kcal100: number, gramas: number) => Math.round(kcalDaPorcao(kcal100, gramas));

/**
 * Ajusta as porções de uma refeição modelo para chegar perto de `alvo` kcal (decisão 65): a opção mira o alvo,
 * podendo ficar abaixo até `minimo` (sem `minimo`, nunca abaixo do alvo, como na decisão 45).
 * Decisão 71: com `proteinaAlvo` (gramas), dentro da faixa de calorias a opção busca alcançar essa proteína,
 * aumentando os alimentos com mais proteína e diminuindo os outros; as calorias continuam na faixa.
 * Decisão 88: e sem passar muito dela. A ordem é: alcançar a proteína sem passar da folga (`proteinaFolgaAcimaFracao`),
 * com o menor custo; se não der, alcançar passando o mínimo; se nem isso, a de mais proteína.
 */
export function ajustarPorcoes(
  modelo: RefeicaoModelo,
  alvo: number,
  kcalPor100g: ReadonlyMap<number, number>,
  P: Parametros,
  C: Cardapio,
  macrosPor100g: ReadonlyMap<number, Macros> | null = null,
  minimo: number = alvo,
  proteinaAlvo: number | null = null,
): OpcaoProposta {
  const medida = (id: number) => C.medidas[String(id)] ?? null;
  // Passo da porção em gramas: meia ou uma medida caseira, ou o arredondamento em gramas.
  const passoDe = (id: number) => {
    const m = medida(id);
    return m ? m.gramas * m.passo : P.arredondamentoPorcaoGramas;
  };
  const comMedida = (i: Omit<ItemProposto, "medida" | "macros">): ItemProposto => {
    const m = medida(i.tacoId);
    const por100 = macrosPor100g?.get(i.tacoId);
    return { ...i, macros: por100 ? macrosDaPorcao(por100, i.gramas) : null, medida: m ? { quantidade: i.gramas / m.gramas, singular: m.singular, plural: m.plural, gramasPorMedida: m.gramas, passo: m.passo } : null };
  };
  const k = (id: number) => {
    const v = kcalPor100g.get(id);
    if (v === undefined) throw new ErroMotor("CODIGO_DESCONHECIDO", `Alimento ${id} não encontrado na TACO.`, { tacoId: id });
    return v;
  };
  const fixos = modelo.itens.filter((i) => i.fixo).reduce((s, i) => s + kcalDaPorcao(k(i.tacoId), i.gramas), 0);
  const ajustaveis = modelo.itens.filter((i) => !i.fixo).reduce((s, i) => s + kcalDaPorcao(k(i.tacoId), i.gramas), 0);
  const fator = Math.max(alvo - fixos, 0) / ajustaveis;
  const alvoInteiro = Math.ceil(Math.min(minimo, alvo));

  // Para cada alimento ajustável, porções candidatas em volta da proporcional (um passo abaixo até dois acima).
  // Entre as combinações que alcançam o mínimo, fica a de menor custo: quanto cada alimento se afasta, em
  // calorias, da sua porção proporcional (fidelidade à receita) mais a distância do total até o alvo, para
  // cima ou para baixo. No empate, a de menos calorias.
  const ajust = modelo.itens.map((i, n) => ({ i, n })).filter(({ i }) => !i.fixo);
  const buscaProteina = proteinaAlvo !== null && macrosPor100g !== null;
  const proteina = (id: number, gramas: number) => ((macrosPor100g?.get(id)?.proteinaG ?? 0) * gramas) / 100;
  const opcoes = ajust.map(({ i }) => {
    const passo = passoDe(i.tacoId);
    const ideal = (i.gramas * fator) / passo;
    const base = Math.floor(ideal);
    // Buscando proteína, a faixa de porções é mais larga, para dar espaço a trocar carboidrato por proteína.
    const faixa = buscaProteina ? [base - 4, base - 3, base - 2, base - 1, base, base + 1, base + 2, base + 3, base + 4] : [base - 1, base, base + 1, base + 2];
    return [...new Set(faixa.filter((q) => q >= 1))].map((q) => ({
      gramas: q * passo, kcal: kcalItem(k(i.tacoId), q * passo), desvio: Math.abs(q - ideal) * kcalDaPorcao(k(i.tacoId), passo),
      proteina: proteina(i.tacoId, q * passo),
    }));
  });
  const kcalFixos = modelo.itens.filter((i) => i.fixo).reduce((s, i) => s + kcalItem(k(i.tacoId), i.gramas), 0);
  const protFixos = modelo.itens.filter((i) => i.fixo).reduce((s, i) => s + proteina(i.tacoId, i.gramas), 0);
  const maximo = alvo * (1 + P.toleranciaPorcaoAbaixo);
  type Achado = { escolha: number[]; total: number; custo: number; prot: number };
  let melhor: Achado | null = null; // menor custo, alcançando o mínimo (sem olhar a proteína)
  let naFaixa: Achado | null = null; // proteína entre a parte da meta e a folga acima: menor custo
  let comProteina: Achado | null = null; // proteína alcançada, passando o mínimo possível da parte da meta
  let maisProteina: Achado | null = null; // na faixa de calorias: a de mais proteína
  let maior: { escolha: number[]; total: number } = { escolha: opcoes.map((o) => o.length - 1), total: -1 };
  const escolha: number[] = [];
  const menorCusto = (a: Achado | null, b: Achado) => !a || b.custo < a.custo - 1e-9 || (Math.abs(b.custo - a.custo) <= 1e-9 && b.total < a.total);
  const percorrer = (j: number, total: number, desvio: number, prot: number) => {
    if (j === opcoes.length) {
      if (total > maior.total) maior = { escolha: [...escolha], total };
      const achado: Achado = { escolha: [...escolha], total, custo: desvio + Math.abs(total - alvo), prot };
      if (total >= alvoInteiro && menorCusto(melhor, achado)) melhor = achado;
      if (buscaProteina && total >= alvoInteiro && total <= maximo) {
        if (prot >= proteinaAlvo! && prot <= proteinaAlvo! * (1 + P.proteinaFolgaAcimaFracao) && menorCusto(naFaixa, achado)) naFaixa = achado;
        if (prot >= proteinaAlvo! && (!comProteina || prot < comProteina.prot - 1e-9 || (Math.abs(prot - comProteina.prot) <= 1e-9 && menorCusto(comProteina, achado)))) comProteina = achado;
        if (!maisProteina || prot > maisProteina.prot + 1e-9 || (Math.abs(prot - maisProteina.prot) <= 1e-9 && menorCusto(maisProteina, achado))) maisProteina = achado;
      }
      return;
    }
    opcoes[j]!.forEach((o, x) => {
      escolha[j] = x;
      percorrer(j + 1, total + o.kcal, desvio + o.desvio, prot + o.proteina);
    });
  };
  percorrer(0, kcalFixos, 0, protFixos);
  const final = ((naFaixa ?? comProteina ?? maisProteina ?? melhor) as Achado | null)?.escolha ?? maior.escolha;
  const gramasDe = new Map(ajust.map(({ n }, j) => [n, opcoes[j]![final[j]!]!.gramas]));
  const itens = modelo.itens.map((i, n) => {
    const gramas = i.fixo ? i.gramas : gramasDe.get(n)!;
    return { tacoId: i.tacoId, nome: i.nome, gramas, kcal: kcalItem(k(i.tacoId), gramas), fixo: Boolean(i.fixo) };
  });
  // Segurança: se nenhuma combinação alcançou (porções muito pequenas), completa no alimento cujo passo soma menos.
  const porPasso = (id: number) => (k(id) * passoDe(id)) / 100;
  const menorPasso = itens.filter((i) => !i.fixo).reduce((a2, b2) => (porPasso(b2.tacoId) < porPasso(a2.tacoId) ? b2 : a2));
  while (itens.reduce((s, i) => s + i.kcal, 0) < alvoInteiro) {
    menorPasso.gramas += passoDe(menorPasso.tacoId);
    menorPasso.kcal = kcalItem(k(menorPasso.tacoId), menorPasso.gramas);
  }
  const finais = itens.map(comMedida);
  return {
    id: modelo.id, nome: modelo.nome, itens: finais, kcal: itens.reduce((s, i) => s + i.kcal, 0),
    macros: macrosPor100g ? somarMacros(finais.map((i) => i.macros ?? { proteinaG: null, carboidratoG: null, lipidiosG: null })) : null,
  };
}

/** Refeições do cardápio base que servem para o momento e não contêm nada excluído. */
export function refeicoesPermitidas(C: Cardapio, momento: LugarRefeicao["momento"], excluir: string[], kcalPor100g: ReadonlyMap<number, number>): RefeicaoModelo[] {
  const fora = new Set(excluir);
  return C.refeicoes.filter(
    (r) => r.momento === momento && !r.contem.some((c) => fora.has(c)) && r.itens.every((i) => kcalPor100g.has(i.tacoId)),
  );
}

export function montarCardapio(
  e: EntradaCardapio, C: Cardapio, kcalPor100g: ReadonlyMap<number, number>, P: Parametros, macrosPor100g: ReadonlyMap<number, Macros> | null = null,
): CardapioProposto {
  const lugares = C.estruturas[String(e.refeicoesPorDia)];
  if (!lugares) {
    throw new ErroMotor("ENTRADA_INVALIDA", "Escolha quantas refeições por dia.", { opcoes: Object.keys(C.estruturas) });
  }
  const conhecidas = new Set(C.restricoes.map((r) => r.codigo));
  for (const x of e.excluir) if (!conhecidas.has(x)) throw new ErroMotor("ENTRADA_INVALIDA", "Restrição desconhecida.", { restricao: x });
  const alvos = dividirMeta(e.metaKcal, lugares, P);
  const porPagina = P.opcoesPorRefeicao;

  const refeicoes = lugares.map((lugar, i): RefeicaoProposta => {
    const candidatas = refeicoesPermitidas(C, lugar.momento, e.excluir, kcalPor100g);
    if (candidatas.length === 0) {
      throw new ErroMotor("ENTRADA_INVALIDA", `Com essas restrições não há opções para "${lugar.nome}". Revise as restrições ou informe sua dieta à mão.`, { refeicao: lugar.nome });
    }
    // Decisão 65: ficam as opções que caem perto da parte da meta (até a tolerância, para cima ou para baixo).
    // Se não houver suficientes, entram as mais perto. O plano conta a maior opção de cada refeição, então uma
    // opção que passa muito levaria o dia inteiro para cima.
    // Mínimo de cada opção: até a tolerância abaixo da sua parte, e nunca abaixo da sua parte do piso.
    const minimo = Math.max(alvos[i]! * (1 - P.toleranciaPorcaoAbaixo), e.pisoKcal ? (alvos[i]! * e.pisoKcal) / e.metaKcal : 0);
    const proteinaAlvo = e.proteinaG ? (e.proteinaG * alvos[i]!) / e.metaKcal : null;
    const ajustadas = candidatas.map((m) => ajustarPorcoes(m, alvos[i]!, kcalPor100g, P, C, macrosPor100g, minimo, proteinaAlvo));
    const excesso = (o: OpcaoProposta) => (o.kcal - alvos[i]!) / alvos[i]!;
    let lista = ajustadas.filter((o) => Math.abs(excesso(o)) <= P.toleranciaPorcaoAbaixo);
    let equilibradas = 0; // quantas opções no começo da lista ficam na faixa da proteína (decisão 88)
    // Decisões 71 e 88: entre as que cabem nas calorias, primeiro as que alcançam a sua parte da proteína sem passar
    // da folga; depois as que alcançam passando menos; por fim as que não alcançam (as de mais proteína antes).
    if (proteinaAlvo !== null) {
      const prot = (o: OpcaoProposta) => o.macros?.proteinaG ?? 0;
      const alcanca = (o: OpcaoProposta) => prot(o) >= proteinaAlvo - 1e-9;
      const naFaixa = (o: OpcaoProposta) => alcanca(o) && prot(o) <= proteinaAlvo * (1 + P.proteinaFolgaAcimaFracao) + 1e-9;
      const dentro = lista.filter(naFaixa);
      const acima = lista.filter((o) => alcanca(o) && !naFaixa(o)).sort((a, b) => prot(a) - prot(b));
      const abaixo = lista.filter((o) => !alcanca(o)).sort((a, b) => prot(b) - prot(a));
      lista = [...dentro, ...acima, ...abaixo];
      equilibradas = dentro.length;
    }
    if (lista.length < Math.min(porPagina, ajustadas.length)) {
      const sobras = ajustadas.filter((o) => !lista.includes(o)).sort((a, b) => Math.abs(excesso(a)) - Math.abs(excesso(b)));
      lista = [...lista, ...sobras.slice(0, Math.min(porPagina, ajustadas.length) - lista.length)];
    }
    // Refeições do mesmo momento (almoço e jantar, os dois lanches) começam em páginas diferentes.
    // Decisão 88: com opções equilibradas suficientes, almoço e jantar começam nelas (podem repetir); as outras
    // continuam acessíveis em "outras opções".
    const ordem = equilibradas >= porPagina ? 0 : lugares.slice(0, i).filter((l) => l.momento === lugar.momento).length;
    const pagina = ordem + Math.max(0, Math.trunc(e.deslocamentos?.[i] ?? 0));
    const quantas = Math.min(porPagina, lista.length);
    const inicio = (pagina * porPagina) % lista.length;
    return {
      nome: lugar.nome,
      momento: lugar.momento,
      alvoKcal: Math.round(alvos[i]!),
      opcoes: Array.from({ length: quantas }, (_, j) => lista[(inicio + j) % lista.length]!),
      totalDeOpcoes: lista.length,
    };
  });
  return {
    metaKcal: e.metaKcal,
    refeicoes,
    totalKcal: refeicoes.reduce((s, r) => s + Math.max(...r.opcoes.map((o) => o.kcal)), 0),
  };
}

/** Alimentos que o cardápio base sempre usa em quantidade fixa (salada, legumes, azeite). */
export function alimentosFixos(C: Cardapio): Set<number> {
  const fixos = new Set<number>();
  const ajustaveis = new Set<number>();
  for (const r of C.refeicoes) for (const i of r.itens) (i.fixo ? fixos : ajustaveis).add(i.tacoId);
  return new Set([...fixos].filter((id) => !ajustaveis.has(id)));
}

/**
 * Reajusta as porções de uma opção já salva para um novo alvo (decisão 66): os alimentos da TACO são ajustados como
 * no montador (medidas caseiras, fidelidade à receita, perto do alvo); itens digitados à mão ficam como estão e
 * suas calorias são descontadas do alvo. Devolve null quando não há o que ajustar.
 */
export function reescalarOpcao(
  itens: { alimento: string; quantidade: number; kcal: number; tacoId: number | null }[],
  alvo: number, minimo: number, kcalPor100g: ReadonlyMap<number, number>, P: Parametros, C: Cardapio,
  macrosPor100g: ReadonlyMap<number, Macros> | null = null, proteinaAlvo: number | null = null,
): OpcaoProposta | null {
  const fixosBase = alimentosFixos(C);
  const daTaco = itens.filter((i) => i.tacoId !== null && kcalPor100g.has(i.tacoId) && i.quantidade > 0);
  const manuais = itens.filter((i) => !daTaco.includes(i)).reduce((s, i) => s + i.kcal, 0);
  if (daTaco.length === 0 || daTaco.every((i) => fixosBase.has(i.tacoId!))) return null;
  const modelo: RefeicaoModelo = {
    id: "salva", momento: "principal", nome: "", contem: [],
    itens: daTaco.map((i) => ({ tacoId: i.tacoId!, nome: i.alimento, gramas: i.quantidade, fixo: fixosBase.has(i.tacoId!) })),
  };
  return ajustarPorcoes(modelo, Math.max(alvo - manuais, 1), kcalPor100g, P, C, macrosPor100g, Math.max(minimo - manuais, 1), proteinaAlvo);
}
