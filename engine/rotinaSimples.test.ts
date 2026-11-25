import { describe, expect, it } from "vitest";
import { CATALOGO as C, PARAMETROS as P } from "./config";
import { ErroMotor } from "./erros";
import { MINUTOS_DO_DIA, situacaoOrcamento } from "./gasto";
import { type RespostasDia, rotinaDasRespostas } from "./rotinaSimples";

const ESCRITORIO: RespostasDia = { sonoHoras: 8, trabalho: "11582", trabalhoHoras: 8, deslocamento: "16015", deslocamentoMinutos: 60, tarefasMinutos: 30 };

const codigoErro = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : "outro";
  }
  return undefined;
};

describe("rotina por perguntas (decisão 50)", () => {
  it("monta as 24 h: sono, trabalho, deslocamento, tarefas e o resto em 'Sentado, descanso ou TV'", () => {
    const b = rotinaDasRespostas(ESCRITORIO, C, P);
    expect(b).toEqual([
      { codigo: "07030", minutos: 480 },
      { codigo: "11582", minutos: 480 },
      { codigo: "16015", minutos: 60 },
      { codigo: "05030", minutos: 30 },
      { codigo: P.categoriaSubstituidaPorTreino, minutos: 390 },
    ]);
    expect(situacaoOrcamento(b, C).fecha).toBe(true);
  });

  it("trabalho pesado gasta mais que escritório nas mesmas horas", () => {
    const met = (b: { codigo: string; minutos: number }[]) => b.reduce((s, x) => s + x.minutos * C.rotina.find((r) => r.codigo === x.codigo)!.met, 0);
    expect(met(rotinaDasRespostas({ ...ESCRITORIO, trabalho: "11477" }, C, P))).toBeGreaterThan(met(rotinaDasRespostas(ESCRITORIO, C, P)));
  });

  it("dia de folga: só sono e tarefas; motorista que vai dirigindo soma os dois tempos", () => {
    const folga = rotinaDasRespostas({ sonoHoras: 9, trabalho: null, trabalhoHoras: 0, deslocamento: null, deslocamentoMinutos: 0, tarefasMinutos: 120 }, C, P);
    expect(folga.reduce((s, x) => s + x.minutos, 0)).toBe(MINUTOS_DO_DIA);
    const motorista = rotinaDasRespostas({ ...ESCRITORIO, trabalho: "16010", deslocamento: "16010" }, C, P);
    expect(motorista.find((x) => x.codigo === "16010")?.minutos).toBe(480 + 60);
  });

  it("recusa respostas que passam de 24 h ou códigos fora da lista", () => {
    expect(codigoErro(() => rotinaDasRespostas({ ...ESCRITORIO, trabalhoHoras: 16 }, C, P))).toBe("ENTRADA_INVALIDA");
    expect(codigoErro(() => rotinaDasRespostas({ ...ESCRITORIO, trabalho: "02054" }, C, P))).toBe("ENTRADA_INVALIDA");
    expect(codigoErro(() => rotinaDasRespostas({ ...ESCRITORIO, sonoHoras: 0 }, C, P))).toBe("ENTRADA_INVALIDA");
    expect(codigoErro(() => rotinaDasRespostas({ ...ESCRITORIO, tarefasMinutos: -5 }, C, P))).toBe("ENTRADA_INVALIDA");
  });
});
