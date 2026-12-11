/**
 * Metabolismo basal (SPEC 4.1) e IMC (SPEC 3.2).
 */
import type { Parametros, Sexo } from "./config";
import { ErroMotor, exigirPositivo, exigirSexo } from "./erros";

export interface DadosCorpo {
  sexo: Sexo;
  pesoKg: number;
  alturaCm: number;
  idade: number;
  /** Percentual de gordura (ex.: 22 para 22%) e método de medição; opcional. */
  gordura?: { percentual: number; metodo: string };
}

export interface ResultadoTmb {
  tmb: number;
  formula: "mifflin-st-jeor" | "katch-mcardle";
  /** Katch-McArdle mostrado só como comparação quando o método de medição não é confiável. */
  katchComparacao?: number;
}

/** Mifflin-St Jeor: 10 × peso + 6,25 × altura − 5 × idade + 5 (homens) ou − 161 (mulheres). */
export function tmbMifflinStJeor(sexo: Sexo, pesoKg: number, alturaCm: number, idade: number): number {
  exigirSexo(sexo);
  exigirPositivo(pesoKg, "peso");
  exigirPositivo(alturaCm, "altura");
  if (!Number.isFinite(idade) || idade < 0) throw new ErroMotor("ENTRADA_INVALIDA", "Idade inválida.", { idade });
  const base = 10 * pesoKg + 6.25 * alturaCm - 5 * idade;
  return sexo === "masculino" ? base + 5 : base - 161;
}

/** Katch-McArdle: 370 + 21,6 × massa magra (kg). */
export function tmbKatchMcArdle(pesoKg: number, percentualGordura: number): number {
  exigirPositivo(pesoKg, "peso");
  if (!(percentualGordura > 0 && percentualGordura < 100)) {
    throw new ErroMotor("ENTRADA_INVALIDA", "Percentual de gordura deve estar entre 0 e 100.", { percentualGordura });
  }
  const massaMagra = pesoKg * (1 - percentualGordura / 100);
  return 370 + 21.6 * massaMagra;
}

/**
 * Basal usado pelo motor. Katch-McArdle só quando o percentual de gordura vem de um método
 * confiável (lista na configuração); senão Mifflin-St Jeor, com Katch apenas como comparação.
 */
export function calcularTmb(dados: DadosCorpo, P: Parametros): ResultadoTmb {
  const mifflin = tmbMifflinStJeor(dados.sexo, dados.pesoKg, dados.alturaCm, dados.idade);
  if (!dados.gordura) return { tmb: mifflin, formula: "mifflin-st-jeor" };
  const katch = tmbKatchMcArdle(dados.pesoKg, dados.gordura.percentual);
  if (P.metodosGorduraConfiaveis.includes(dados.gordura.metodo)) {
    return { tmb: katch, formula: "katch-mcardle" };
  }
  return { tmb: mifflin, formula: "mifflin-st-jeor", katchComparacao: katch };
}

export function imc(pesoKg: number, alturaCm: number): number {
  exigirPositivo(pesoKg, "peso");
  exigirPositivo(alturaCm, "altura");
  const m = alturaCm / 100;
  return pesoKg / (m * m);
}

export interface ValidacaoPesoAlvo {
  aceito: boolean;
  imc: number;
  imcMinimo: number;
}

/** SPEC 3.2: peso-alvo com IMC abaixo do mínimo é bloqueado (princípio 6: meta insegura não é aceita). */
export function validarPesoAlvo(pesoAlvoKg: number, alturaCm: number, P: Parametros): ValidacaoPesoAlvo {
  const valor = imc(pesoAlvoKg, alturaCm);
  return { aceito: valor >= P.imcMinimoPesoAlvo, imc: valor, imcMinimo: P.imcMinimoPesoAlvo };
}
