/**
 * Rotina por perguntas (decisão 50): em vez de a pessoa dividir as 24 horas, o app pergunta o que mais pesa
 * no gasto fora do treino (sono, tipo e horas de trabalho, deslocamento e tarefas de casa) e monta o
 * orçamento de 24 h da seção 3.3. O resto do dia vai para "Sentado, descanso ou TV" (o lado conservador),
 * de onde também saem as horas de treino (decisão 8). Função pura.
 */
import type { Catalogo, Parametros } from "./config";
import { ErroMotor } from "./erros";
import { type BlocoRotina, MINUTOS_DO_DIA } from "./gasto";

export interface RespostasDia {
  sonoHoras: number;
  /** Código do trabalho (de `perguntasRotina.trabalhos`) ou null se não trabalha/estuda nesse dia. */
  trabalho: string | null;
  trabalhoHoras: number;
  /** Código do deslocamento (de `perguntasRotina.deslocamentos`) ou null. */
  deslocamento: string | null;
  /** Ida e volta somadas. */
  deslocamentoMinutos: number;
  tarefasMinutos: number;
}

const invalido = (mensagem: string, detalhes: Record<string, unknown> = {}): never => {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem, detalhes);
};

function minutos(v: unknown, nome: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) invalido(`Informe ${nome} (um número a partir de zero).`, { campo: nome });
  return Math.round(v as number);
}

export function rotinaDasRespostas(r: RespostasDia, C: Catalogo, P: Parametros): BlocoRotina[] {
  const pr = C.perguntasRotina;
  const sono = minutos(r.sonoHoras * 60, "as horas de sono");
  if (sono === 0) invalido("Informe quantas horas você dorme.", { campo: "sonoHoras" });
  const blocos: BlocoRotina[] = [{ codigo: pr.sono, minutos: sono }];

  if (r.trabalho !== null) {
    if (!pr.trabalhos.some((t) => t.codigo === r.trabalho)) invalido("Escolha o tipo de trabalho da lista.", { trabalho: r.trabalho });
    const m = minutos(r.trabalhoHoras * 60, "as horas de trabalho");
    if (m === 0) invalido("Informe quantas horas você trabalha.", { campo: "trabalhoHoras" });
    blocos.push({ codigo: r.trabalho!, minutos: m });
  }
  if (r.deslocamento !== null) {
    if (!pr.deslocamentos.some((t) => t.codigo === r.deslocamento)) invalido("Escolha como você se desloca.", { deslocamento: r.deslocamento });
    const m = minutos(r.deslocamentoMinutos, "o tempo de deslocamento");
    if (m > 0) blocos.push({ codigo: r.deslocamento!, minutos: m });
  }
  const tarefas = minutos(r.tarefasMinutos, "o tempo de tarefas de casa");
  if (tarefas > 0) blocos.push({ codigo: pr.tarefas, minutos: tarefas });

  // O mesmo código pode aparecer duas vezes (ex.: motorista que vai dirigindo): soma.
  const juntos = new Map<string, number>();
  for (const b of blocos) juntos.set(b.codigo, (juntos.get(b.codigo) ?? 0) + b.minutos);
  const usados = [...juntos.values()].reduce((s, m) => s + m, 0);
  const resto = MINUTOS_DO_DIA - usados;
  if (resto < 0) {
    invalido("Somando sono, trabalho, deslocamento e tarefas, passa de 24 horas. Confira os números.", { minutos: usados });
  }
  juntos.set(P.categoriaSubstituidaPorTreino, (juntos.get(P.categoriaSubstituidaPorTreino) ?? 0) + resto);
  return [...juntos].filter(([, m]) => m > 0).map(([codigo, m]) => ({ codigo, minutos: m }));
}
