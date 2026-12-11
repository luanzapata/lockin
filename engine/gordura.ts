/**
 * Percentual de gordura e nível de definição (decisão 92), para o objetivo "definir o corpo".
 *
 * - Gordura de hoje: a medida do cadastro quando o método é confiável (DEXA, bioimpedância clínica, dobras por
 *   profissional); sem ela, a estimativa pela cintura e pela altura (RFM, Woolcott e Bergman, 2018).
 * - Níveis de definição: faixas do American Council on Exercise; a meta de cada nível é o limite de cima da faixa.
 * - Peso de chegada: a conta conservadora supõe que a massa magra (músculo, ossos, água) fica igual e só a gordura
 *   sai. Se a pessoa ganhar músculo, chega ao mesmo % de gordura com um peso um pouco maior.
 *
 * Funções puras; todos os números vêm de `config/parametros.json`.
 */
import { imc } from "./basal";
import type { Parametros, Sexo } from "./config";
import { type Data, diasEntre, somarDias } from "./datas";
import { ErroMotor, exigirPositivo, exigirSexo } from "./erros";

/** Decisão 113: "imc" é a estimativa pelo IMC e pela idade, quando a pessoa não informa a cintura. */
export type MetodoGordura = "medida" | "cintura" | "imc";
export type NivelGordura = "definido" | "em_forma" | "media";
export const NIVEIS_GORDURA: readonly NivelGordura[] = ["definido", "em_forma", "media"];

/** RFM: constante − fator × (altura ÷ cintura). Resultado em % de gordura. */
export function gorduraPelaCintura(e: { sexo: Sexo; alturaCm: number; cinturaCm: number }, P: Parametros): number {
  exigirPositivo(e.alturaCm, "altura");
  exigirPositivo(e.cinturaCm, "cintura");
  exigirSexo(e.sexo);
  const constante = e.sexo === "masculino" ? P.rfmConstanteMasculino : P.rfmConstanteFeminino;
  return constante - P.rfmFatorAlturaCintura * (e.alturaCm / e.cinturaCm);
}

/**
 * Decisão 113: % de gordura pelo IMC e pela idade (Deurenberg et al., 1991), para quando a pessoa não informa a cintura.
 * É menos precisa: em quem tem muito músculo, o IMC alto faz a estimativa passar do real.
 */
export function gorduraPeloImc(e: { sexo: Sexo; pesoKg: number; alturaCm: number; idade: number }, P: Parametros): number {
  exigirPositivo(e.idade, "idade");
  exigirSexo(e.sexo);
  return P.deurenbergFatorImc * imc(e.pesoKg, e.alturaCm) + P.deurenbergFatorIdade * e.idade
    - (e.sexo === "masculino" ? P.deurenbergMasculino : 0) - P.deurenbergConstante;
}

/** Dias de um mês médio do calendário (365,25 ÷ 12), para mostrar o ritmo por mês. */
const DIAS_POR_MES = 365.25 / 12;

/**
 * Decisão 113: quanto de gordura sai em média, em pontos de %, por semana e por mês, para ir do % de hoje à meta
 * até a data. Só a média do caminho: no começo cai um pouco mais rápido, perto do fim um pouco mais devagar.
 */
export function ritmoDeGordura(e: { inicialPct: number; alvoPct: number; hoje: Data; dataAlvo: Data }) {
  const dias = diasEntre(e.hoje, e.dataAlvo);
  const pontos = e.inicialPct - e.alvoPct;
  if (dias <= 0 || pontos <= 0) return null;
  return { dias, dataAlvo: e.dataAlvo, semanas: dias / 7, pctPorSemana: (pontos / dias) * 7, pctPorMes: (pontos / dias) * DIAS_POR_MES };
}

/**
 * Decisão 116: chegar a um % de gordura mantendo o peso (trocar gordura por músculo, comendo o que gasta e com
 * musculação). Com o peso igual, a gordura a sair é peso × (% de hoje − % da meta), e o mesmo tanto de músculo precisa
 * entrar. O prazo sai do ganho de massa magra por semana (parâmetro, conservador), arredondado para cima em dias.
 */
export function recomposicaoMantendoOPeso(e: { pesoKg: number; inicialPct: number; alvoPct: number; hoje: Data }, P: Parametros) {
  exigirPositivo(e.pesoKg, "peso");
  exigirPercentual(e.inicialPct, "percentual de gordura de hoje");
  exigirPercentual(e.alvoPct, "percentual de gordura da meta");
  const kgATrocar = (e.pesoKg * (e.inicialPct - e.alvoPct)) / 100;
  if (kgATrocar <= 0) return null;
  const dias = Math.ceil((kgATrocar / P.recomposicaoMassaMagraKgSemana) * 7);
  const dataAlvo = somarDias(e.hoje, dias);
  return { kgATrocar, dias, dataAlvo, ritmo: ritmoDeGordura({ inicialPct: e.inicialPct, alvoPct: e.alvoPct, hoje: e.hoje, dataAlvo })! };
}

/** Meta de % de gordura de cada nível, para o sexo. */
export function alvoDoNivel(nivel: NivelGordura, sexo: Sexo, P: Parametros): number {
  exigirSexo(sexo);
  const m = sexo === "masculino";
  if (nivel === "definido") return m ? P.gorduraDefinidoMasculino : P.gorduraDefinidoFeminino;
  if (nivel === "em_forma") return m ? P.gorduraEmFormaMasculino : P.gorduraEmFormaFeminino;
  if (nivel === "media") return m ? P.gorduraMediaMasculino : P.gorduraMediaFeminino;
  throw new ErroMotor("ENTRADA_INVALIDA", "Nível de definição desconhecido.", { nivel });
}

function exigirPercentual(v: number, nome: string) {
  if (!(v > 0 && v < 100)) throw new ErroMotor("ENTRADA_INVALIDA", `O ${nome} precisa estar entre 0 e 100%.`, { [nome]: v });
}

/** Peso com o % de gordura desejado, mantendo a massa magra de hoje. */
export function pesoParaGordura(e: { pesoKg: number; gorduraAtualPct: number; gorduraAlvoPct: number }): number {
  exigirPositivo(e.pesoKg, "peso");
  exigirPercentual(e.gorduraAtualPct, "percentual de gordura atual");
  exigirPercentual(e.gorduraAlvoPct, "percentual de gordura desejado");
  const massaMagra = e.pesoKg * (1 - e.gorduraAtualPct / 100);
  return massaMagra / (1 - e.gorduraAlvoPct / 100);
}

/** % de gordura com outro peso, mantendo a massa magra de quando a meta começou. */
export function gorduraComOPeso(e: { pesoInicialKg: number; gorduraInicialPct: number; pesoAtualKg: number }): number {
  exigirPositivo(e.pesoInicialKg, "peso inicial");
  exigirPositivo(e.pesoAtualKg, "peso atual");
  exigirPercentual(e.gorduraInicialPct, "percentual de gordura inicial");
  const massaMagra = e.pesoInicialKg * (1 - e.gorduraInicialPct / 100);
  return Math.max((1 - massaMagra / e.pesoAtualKg) * 100, 0);
}

/**
 * Os níveis para escolher: cada um com a meta de % e o peso de chegada. Um nível só fica disponível se a meta
 * estiver abaixo do % de hoje (senão a pessoa já está nele e o objetivo é só manter).
 */
export function niveisDeDefinicao(e: { sexo: Sexo; pesoKg: number; gorduraAtualPct: number }, P: Parametros) {
  exigirPercentual(e.gorduraAtualPct, "percentual de gordura atual");
  return NIVEIS_GORDURA.map((nivel) => {
    const alvoPct = alvoDoNivel(nivel, e.sexo, P);
    const disponivel = alvoPct < e.gorduraAtualPct;
    return {
      nivel,
      alvoPct,
      disponivel,
      pesoAlvoKg: disponivel ? pesoParaGordura({ pesoKg: e.pesoKg, gorduraAtualPct: e.gorduraAtualPct, gorduraAlvoPct: alvoPct }) : null,
    };
  });
}

/**
 * Barra de progresso da definição: do % do começo até a meta. A fração fica entre 0 e 1 (gordura subindo conta
 * como zero; passar da meta, como 1). `fracaoTempo` é quanto do prazo já passou, para comparar.
 */
export function progressoDaGordura(e: {
  inicialPct: number; atualPct: number; alvoPct: number; diasPassados: number; diasTotais: number;
}) {
  const total = e.inicialPct - e.alvoPct;
  const feito = e.inicialPct - e.atualPct;
  const fracao = total <= 0 ? 1 : Math.min(Math.max(feito / total, 0), 1);
  const fracaoTempo = e.diasTotais <= 0 ? 1 : Math.min(Math.max(e.diasPassados / e.diasTotais, 0), 1);
  return { fracao, fracaoTempo, faltaPct: Math.max(e.atualPct - e.alvoPct, 0) };
}
