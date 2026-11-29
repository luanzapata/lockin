import { describe, expect, it } from "vitest";
import { abrirBanco } from "../db/conexao";
import { obterMetaAtiva } from "../db/metas";
import { ErroMotor } from "../engine/erros";
import { metaCalorica } from "../engine/metaCalorica";
import { PARAMETROS as P } from "../engine/config";
import { cadastroCompleto } from "./apoioTestes";
import { definirMeta, previaDaMeta } from "./cadastro";
import { planoDaSemana } from "./semana";

const INICIO = "2026-12-07"; // segunda-feira

describe("meta de ganhar massa (decisão 111)", () => {
  it("salva o objetivo e a semana passa a ter superávit de 10% sobre a manutenção", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO); // 178 cm, 90 kg
    definirMeta(db, u, { objetivo: "ganhar", pesoAlvoKg: 93, modo: "ritmo", ritmo: { unidade: "percentual", valor: 0.25 } }, INICIO);
    expect(obterMetaAtiva(db, u)).toMatchObject({ objetivo: "ganhar", pesoAlvoKg: 93, ritmo: { unidade: "percentual", valor: 0.25 } });
    const s = planoDaSemana(db, u, INICIO);
    expect(s.deficit.D).toBeLessThan(0);
    expect(s.metaCalorica).toBeCloseTo(metaCalorica(s.gMedio, 0, P.tef) * 1.1, 6);
    // 93 kg em 1,78 m: IMC 29,4 (sobrepeso, abaixo da obesidade) → amarelo, aceito
    expect(s.semaforo).toMatchObject({ cor: "amarelo" });
    expect(s.semaforo.motivos).toContain("alvo_sobrepeso");
  });

  it("não salva um peso de chegada na obesidade (IMC 30 ou mais)", () => {
    const db = abrirBanco(":memory:");
    const { u } = cadastroCompleto(db, INICIO);
    const def = { objetivo: "ganhar" as const, pesoAlvoKg: 96, modo: "ritmo" as const, ritmo: { unidade: "percentual" as const, valor: 0.5 } };
    expect(previaDaMeta(db, u, def, INICIO)).toMatchObject({ cor: "vermelho", sugestao: null });
    expect(() => definirMeta(db, u, def, INICIO)).toThrow(ErroMotor);
    expect(() => definirMeta(db, u, def, INICIO)).toThrow(/obesidade/);
    expect(obterMetaAtiva(db, u)?.objetivo).toBe("emagrecer");
  });
});
