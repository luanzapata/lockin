/**
 * Erro do motor com um código estável, para a interface mostrar a mensagem certa.
 */
export type CodigoErro =
  | "DATA_INVALIDA"
  | "ENTRADA_INVALIDA"
  | "PARAMETRO_INVALIDO"
  | "CATALOGO_INVALIDO"
  | "CODIGO_DESCONHECIDO"
  | "ORCAMENTO_NAO_FECHA"
  | "TREINO_NAO_CABE"
  | "DATA_ALVO_PASSADA"
  | "CONSUMO_ACIMA_DO_LIMITE"
  | "CADASTRO_INCOMPLETO"
  | "TRIAGEM_BLOQUEIA"
  | "META_INSEGURA";

export class ErroMotor extends Error {
  readonly codigo: CodigoErro;
  readonly detalhes: Record<string, unknown>;

  constructor(codigo: CodigoErro, mensagem: string, detalhes: Record<string, unknown> = {}) {
    super(mensagem);
    this.name = "ErroMotor";
    this.codigo = codigo;
    this.detalhes = detalhes;
  }
}

export function exigirNumeroFinito(valor: number, nome: string): void {
  if (typeof valor !== "number" || !Number.isFinite(valor)) {
    throw new ErroMotor("ENTRADA_INVALIDA", `${nome} deve ser um número finito (recebido: ${valor}).`, { nome, valor });
  }
}

/**
 * Sexo só "masculino" ou "feminino". Sem esta checagem, qualquer outro texto ("male", "M", "Masculino") caía no
 * cálculo feminino sem aviso: basal menor e o piso de calorias errado no semáforo.
 */
export function exigirSexo(valor: unknown): void {
  if (valor !== "masculino" && valor !== "feminino") {
    throw new ErroMotor("ENTRADA_INVALIDA", `Sexo deve ser "masculino" ou "feminino" (recebido: ${String(valor)}).`, { sexo: valor });
  }
}

export function exigirPositivo(valor: number, nome: string): void {
  exigirNumeroFinito(valor, nome);
  if (valor <= 0) {
    throw new ErroMotor("ENTRADA_INVALIDA", `${nome} deve ser maior que zero (recebido: ${valor}).`, { nome, valor });
  }
}
