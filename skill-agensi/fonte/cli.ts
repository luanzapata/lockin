/**
 * Ponto de entrada da skill do lockin (Agensi). O agente chama este script; todos os números vêm do motor.
 *
 *   node scripts/lockin.mjs opcoes
 *   node scripts/lockin.mjs plano '<json>'     (ou o JSON pela entrada padrão)
 *   node scripts/lockin.mjs treino '<json>'
 *
 * Regras que o script garante, mesmo que o agente tente pular (CLAUDE.md, regras 1, 2, 7 e 8):
 * - a triagem é obrigatória: sem ela, ou com algum motivo, não sai número nenhum;
 * - peso-alvo com IMC abaixo do mínimo é recusado;
 * - meta vermelha não é proposta: o script devolve o limite seguro e a data possível no lugar.
 */
import {
  CATALOGO, ErroMotor, PARAMETROS as P, TREINO, avaliarSemaforo, avaliarTriagem, calcularTmb, corDoPesoDeChegada,
  deficitManutencao, deficitMaximoSeguro, deficitModoData, deficitModoRitmo, exigirSexo, gastoMedioDoDia, imc,
  metaCalorica, metasDeMacros, montarTreino, opcoesDeGanho, planoDeGanho, proteinaDiaria,
  rotinaDasRespostas, somarDias, validarData, validarPesoAlvo,
} from "../../engine";
import { metaDeAgua } from "../../engine/agua";
import type { EntradaTreino, PlanoDeficit, RespostasDia, Sexo } from "../../engine";

const AVISO =
  "O lockin organiza números com fontes públicas (Mifflin-St Jeor, Compendium 2024, ACSM, ISSN, OMS, EFSA). " +
  "Não substitui orientação de médico, nutricionista ou profissional de educação física.";

const arred = (n: number) => Math.round(n);
const um = (n: number) => Math.round(n * 10) / 10;

interface EntradaPlano {
  sexo: Sexo;
  idade: number;
  pesoKg: number;
  alturaCm: number;
  gordura?: { percentual: number; metodo: string };
  triagem: { gravidezOuAmamentacao: boolean; historicoTranstornoAlimentar: boolean; condicaoQueExigeAcompanhamento: boolean };
  rotina: RespostasDia;
  treinos?: { codigo: string; minutos: number; vezesPorSemana: number }[];
  objetivo: "emagrecer" | "manter" | "ganhar";
  pesoAlvoKg?: number;
  dataAlvo?: string;
  ritmo?: { unidade: "kg" | "percentual"; valor: number };
  ritmoGanho?: "devagar" | "rapido";
  hoje?: string;
}

function invalido(mensagem: string, detalhes: Record<string, unknown> = {}): never {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem, detalhes);
}

function exigirBooleano(v: unknown, nome: string) {
  if (typeof v !== "boolean") invalido(`Triagem incompleta: responda "${nome}" com true ou false.`, { campo: nome });
}

function hojeLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function plano(e: EntradaPlano) {
  // 1. Triagem antes de qualquer conta (regra 7).
  if (!e.triagem || typeof e.triagem !== "object") invalido("A triagem é obrigatória antes de qualquer plano.", { campo: "triagem" });
  exigirBooleano(e.triagem.gravidezOuAmamentacao, "gravidezOuAmamentacao");
  exigirBooleano(e.triagem.historicoTranstornoAlimentar, "historicoTranstornoAlimentar");
  exigirBooleano(e.triagem.condicaoQueExigeAcompanhamento, "condicaoQueExigeAcompanhamento");
  const triagem = avaliarTriagem({ idade: e.idade, ...e.triagem }, P);
  if (!triagem.liberado) {
    return {
      liberado: false,
      motivos: triagem.motivos,
      mensagem: "Nesses casos o lockin não monta plano de calorias. O caminho é procurar acompanhamento de um profissional de saúde.",
      aviso: AVISO,
    };
  }

  exigirSexo(e.sexo);
  const hoje = validarData(e.hoje ?? hojeLocal());
  if (!["emagrecer", "manter", "ganhar"].includes(e.objetivo)) invalido('Objetivo deve ser "emagrecer", "manter" ou "ganhar".', { objetivo: e.objetivo });

  // 2. Basal e gasto do dia (média da semana com os treinos).
  const basal = calcularTmb({ sexo: e.sexo, pesoKg: e.pesoKg, alturaCm: e.alturaCm, idade: e.idade, gordura: e.gordura }, P);
  const orcamento = rotinaDasRespostas(e.rotina, CATALOGO, P);
  const treinos = e.treinos ?? [];
  const gasto = gastoMedioDoDia({ tmb: basal.tmb, orcamento, treinos }, CATALOGO, P);
  const G = gasto.G;
  const musculacao = treinos.some((t) => TREINO.locais.some((l) => l.atividade === t.codigo) && t.vezesPorSemana > 0);

  // 3. Plano pelo objetivo.
  let pesoAlvo = e.pesoKg;
  let D = 0;
  let detalhe: Record<string, unknown>;
  if (e.objetivo === "manter") {
    const p = deficitManutencao(hoje);
    D = p.D;
    detalhe = { tipo: "manter" };
  } else if (e.objetivo === "ganhar") {
    if (typeof e.pesoAlvoKg !== "number") invalido("Informe o peso de chegada (pesoAlvoKg).", { campo: "pesoAlvoKg" });
    pesoAlvo = e.pesoAlvoKg;
    const cor = corDoPesoDeChegada(pesoAlvo, e.alturaCm, P);
    if (cor.cor === "vermelho") {
      return bloqueado("O peso de chegada fica na faixa de obesidade (IMC 30 ou mais). O lockin não propõe essa meta.", {
        imcDeChegada: um(cor.imc),
      });
    }
    const opcao = opcoesDeGanho(P).find((o) => o.codigo === (e.ritmoGanho ?? "devagar"));
    if (!opcao) invalido('ritmoGanho deve ser "devagar" ou "rapido".', { ritmoGanho: e.ritmoGanho });
    const p = planoDeGanho({ pesoTendencia: e.pesoKg, pesoAlvo, hoje, ritmoPctSemana: opcao.ritmoPctSemana, G }, P);
    D = p.D;
    detalhe = {
      tipo: "ganhar", corDoPesoDeChegada: cor.cor, motivos: cor.motivos, ritmo: opcao.codigo,
      kgPorSemana: um(p.ganho.kgSemana), kgAGanhar: um(p.kgAGanhar), dataPrevista: p.dataAlvo, metaAtingida: p.metaAtingida,
    };
  } else {
    if (typeof e.pesoAlvoKg !== "number") invalido("Informe o peso-alvo (pesoAlvoKg).", { campo: "pesoAlvoKg" });
    pesoAlvo = e.pesoAlvoKg;
    const alvo = validarPesoAlvo(pesoAlvo, e.alturaCm, P);
    if (!alvo.aceito) {
      return bloqueado(`O peso-alvo dá IMC ${um(alvo.imc)}, abaixo do mínimo de ${alvo.imcMinimo}. O lockin não aceita essa meta.`, {
        pesoMinimoKg: um(alvo.imcMinimo * (e.alturaCm / 100) ** 2),
      });
    }
    let p: PlanoDeficit;
    if (e.dataAlvo) p = deficitModoData({ pesoTendencia: e.pesoKg, pesoAlvo, hoje, dataAlvo: e.dataAlvo }, P);
    else if (e.ritmo) p = deficitModoRitmo({ pesoTendencia: e.pesoKg, pesoAlvo, hoje, ritmo: e.ritmo }, P);
    else invalido("Para emagrecer, informe dataAlvo (AAAA-MM-DD) ou ritmo ({ unidade, valor }).");
    D = p.D;
    const sem = avaliarSemaforo({ ritmoPercentualSemana: p.ritmoPercentualSemana, G, D, sexo: e.sexo }, P);
    if (sem.cor === "vermelho") {
      // Regra 1: nada de propor uma meta vermelha. Mostra o limite seguro e a data que ele permite.
      const Dmax = deficitMaximoSeguro({ G, pesoTendencia: e.pesoKg, sexo: e.sexo }, P);
      const dias = Dmax > 0 ? Math.ceil((p.kgAPerder * P.kcalPorKgGordura) / Dmax) : null;
      return bloqueado("Essa meta deixa o semáforo vermelho (rápida demais ou com calorias abaixo do seguro). O lockin não propõe.", {
        motivos: sem.motivos,
        deficitMaximoSeguroKcal: Dmax,
        dataPossivelMaisCedo: dias === null ? null : somarDias(hoje, dias),
        metaComLimiteSeguroKcal: Dmax > 0 ? arred(metaCalorica(G, Dmax, P.tef)) : null,
      });
    }
    detalhe = {
      tipo: "emagrecer", semaforo: sem.cor, motivos: sem.motivos, kgAPerder: um(p.kgAPerder),
      kgPorSemana: um(p.ritmoKgSemana), percentualPorSemana: um(p.ritmoPercentualSemana), dataPrevista: p.dataAlvo,
      metaAtingida: p.metaAtingida, pisoKcal: sem.piso,
    };
  }

  const meta = metaCalorica(G, D, P.tef);
  const objetivoProteina = e.objetivo === "manter" ? "recomposicao" : e.objetivo;
  const proteina = proteinaDiaria({ objetivo: objetivoProteina, pesoAtualKg: e.pesoKg, pesoAlvoKg: pesoAlvo, musculacao }, P);
  const macros = metasDeMacros(meta, proteina.gramas, P);

  return {
    liberado: true,
    hoje,
    imc: um(imc(e.pesoKg, e.alturaCm)),
    basal: { kcal: arred(basal.tmb), formula: basal.formula },
    gastoDoDiaKcal: arred(G),
    deficitDiarioKcal: arred(D),
    metaDiariaKcal: arred(meta),
    plano: detalhe,
    macros: { proteinaG: arred(proteina.gramas), gorduraG: arred(macros.gorduraG), carboidratoG: arred(macros.carboidratoG) },
    aguaMl: metaDeAgua(e.sexo, G, P),
    aviso: AVISO,
  };
}

function bloqueado(mensagem: string, detalhes: Record<string, unknown>) {
  return { liberado: true, bloqueado: true, mensagem, ...detalhes, aviso: AVISO };
}

function opcoes() {
  const pr = CATALOGO.perguntasRotina;
  return {
    rotina: {
      trabalhos: pr.trabalhos.map((t) => ({ codigo: t.codigo, nome: t.nome })),
      deslocamentos: pr.deslocamentos.map((t) => ({ codigo: t.codigo, nome: t.nome })),
    },
    atividades: CATALOGO.atividades.map((a) => ({ codigo: a.codigo, grupo: a.grupo, nome: a.nome })),
    treino: {
      niveis: TREINO.niveis.map((n) => ({ codigo: n.codigo, nome: n.nome })),
      locais: TREINO.locais.map((l) => ({ codigo: l.codigo, nome: l.nome, atividade: l.atividade })),
      divisoes: ["auto", ...TREINO.divisoes.map((d) => d.codigo)],
      focos: TREINO.focos.map((f) => ({ codigo: f.codigo, nome: f.nome })),
    },
    metodosGorduraConfiaveis: P.metodosGorduraConfiaveis,
    ritmosDeGanho: opcoesDeGanho(P).map((o) => ({ codigo: o.codigo, percentualPorSemana: o.ritmoPctSemana })),
  };
}

async function lerEntrada(arg: string | undefined): Promise<unknown> {
  let texto = arg;
  if (!texto) {
    const partes: Buffer[] = [];
    for await (const p of process.stdin) partes.push(p as Buffer);
    texto = Buffer.concat(partes).toString("utf8");
  }
  try {
    return JSON.parse(texto);
  } catch {
    return invalido("A entrada precisa ser um JSON válido.");
  }
}

async function principal() {
  const [comando, arg] = process.argv.slice(2);
  try {
    let saida: unknown;
    if (comando === "opcoes") saida = opcoes();
    else if (comando === "plano") saida = plano((await lerEntrada(arg)) as EntradaPlano);
    else if (comando === "treino") saida = { ficha: montarTreino((await lerEntrada(arg)) as EntradaTreino, TREINO), aviso: AVISO };
    else invalido('Comando desconhecido. Use "opcoes", "plano" ou "treino".', { comando });
    process.stdout.write(JSON.stringify(saida, null, 2) + "\n");
  } catch (erro) {
    const e = erro instanceof ErroMotor ? { codigo: erro.codigo, mensagem: erro.message, detalhes: erro.detalhes } : { codigo: "ERRO", mensagem: String(erro) };
    process.stdout.write(JSON.stringify({ erro: e }, null, 2) + "\n");
    process.exitCode = 1;
  }
}

await principal();
