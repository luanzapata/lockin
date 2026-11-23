/**
 * SPEC 10: testes de propriedade. Cada teste gera centenas de situações aleatórias e confere
 * que a regra vale em todas.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PARAMETROS as P } from "./config";
import { somarDias } from "./datas";
import { deficitModoData } from "./deficit";
import { opcoesDeslize } from "./deslize";
import { saldoDoDia } from "./dia";

const HOJE = "2026-01-05";
const execucoes = { numRuns: 2000 };

describe("SPEC 10: propriedades", () => {
  it("estender a data nunca aumenta o déficit diário", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 45, max: 250, noNaN: true }),
        fc.double({ min: 0.1, max: 80, noNaN: true }),
        fc.integer({ min: 1, max: 1000 }),
        fc.integer({ min: 1, max: 1000 }),
        (peso, kg, dias, extra) => {
          const e = { pesoTendencia: peso, pesoAlvo: Math.max(peso - kg, 1), hoje: HOJE };
          const antes = deficitModoData({ ...e, dataAlvo: somarDias(HOJE, dias) }, P);
          const depois = deficitModoData({ ...e, dataAlvo: somarDias(HOJE, dias + extra) }, P);
          expect(depois.D).toBeLessThanOrEqual(antes.D);
        },
      ),
      execucoes,
    );
  });

  it("no deslize, a opção 'estender' nunca tem déficit maior que o atual", () => {
    fc.assert(
      fc.property(fc.double({ min: 1, max: 50000, noNaN: true }), fc.double({ min: 50, max: 2000, noNaN: true }), (divida, D) => {
        const r = opcoesDeslize(
          { divida, D, G: 2500, pesoTendencia: 80, sexo: "feminino", hoje: HOJE, dataAlvo: somarDias(HOJE, 100), datasDeslizes: [] },
          P,
        );
        expect(r.estender.D).toBeLessThanOrEqual(D);
        expect(r.estender.D).toBeLessThanOrEqual(r.redistribuir.D);
      }),
      execucoes,
    );
  });

  it("nenhuma recomendação automática resulta em vermelho (regra inviolável)", () => {
    fc.assert(
      fc.property(
        fc.record({
          divida: fc.double({ min: 1, max: 50000, noNaN: true }),
          D: fc.double({ min: 50, max: 2000, noNaN: true }),
          G: fc.double({ min: 1200, max: 5000, noNaN: true }),
          pesoTendencia: fc.double({ min: 40, max: 250, noNaN: true }),
          sexo: fc.constantFrom("masculino" as const, "feminino" as const),
          dias: fc.integer({ min: 0, max: 400 }),
          deslizes: fc.array(fc.integer({ min: 0, max: 30 }), { maxLength: 5 }),
        }),
        (x) => {
          const r = opcoesDeslize(
            {
              divida: x.divida, D: x.D, G: x.G, pesoTendencia: x.pesoTendencia, sexo: x.sexo, hoje: HOJE,
              dataAlvo: somarDias(HOJE, x.dias), datasDeslizes: x.deslizes.map((d) => somarDias(HOJE, -d)),
            },
            P,
          );
          if (r.recomendada !== null) {
            const escolhida = r[r.recomendada];
            expect(escolhida.bloqueada).toBe(false);
            expect(escolhida.semaforo.cor).not.toBe("vermelho");
          }
          if (r.redistribuir.semaforo.cor === "vermelho") expect(r.redistribuir.bloqueada).toBe(true);
        },
      ),
      execucoes,
    );
  });

  it("dia presumido nunca gera saldo positivo", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 800, max: 6000, noNaN: true }),
        fc.double({ min: 0, max: 8000, noNaN: true }),
        fc.double({ min: 0, max: 2000, noNaN: true }),
        (gReal, ingestao, D) => {
          const r = saldoDoDia({ status: "presumido", gReal, ingestao, D }, P);
          expect(r.contabilizado).toBe(true);
          if (r.contabilizado) expect(r.saldo).toBeLessThanOrEqual(0);
        },
      ),
      execucoes,
    );
  });
});
