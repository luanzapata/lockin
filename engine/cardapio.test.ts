import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ajustarPorcoes, dividirMeta, montarCardapio, refeicoesPermitidas } from "./cardapio";
import { CARDAPIO, carregarCardapio, PARAMETROS, type Cardapio } from "./config";
import { ErroMotor } from "./erros";

const P = PARAMETROS;
const C = CARDAPIO;

// Calorias por 100 g de mentira, para os testes não dependerem da TACO instalada (ela fica fora do git).
const FALSA = new Map<number, number>(C.refeicoes.flatMap((r) => r.itens.map((i) => [i.tacoId, 50 + (i.tacoId % 7) * 40] as [number, number])));

const CAMINHO_TACO = resolve(import.meta.dirname, "..", "dados", "taco.json");
const TACO = existsSync(CAMINHO_TACO)
  ? new Map<number, number>((JSON.parse(readFileSync(CAMINHO_TACO, "utf8")).alimentos as { id: number; kcal: number }[]).map((a) => [a.id, a.kcal]))
  : null;

const codigoErro = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : "outro";
  }
  return undefined;
};

describe("divisão da meta entre as refeições (decisão 45, pesos do PAT)", () => {
  it("4 refeições: 2 grandes (35) e 2 pequenas (17,5) somam a meta", () => {
    const partes = dividirMeta(2100, C.estruturas["4"]!, P);
    expect(partes.reduce((s, x) => s + x, 0)).toBeCloseTo(2100, 6);
    expect(partes[0]).toBeCloseTo(350, 6); // café
    expect(partes[1]).toBeCloseTo(700, 6); // almoço
  });

  it("3 refeições: café 20%, almoço e jantar 40%", () => {
    const partes = dividirMeta(2000, C.estruturas["3"]!, P);
    expect(partes.map((x) => Math.round(x))).toEqual([400, 800, 800]);
  });
});

describe("ajuste das porções", () => {
  const modelo = C.refeicoes.find((r) => r.id === "principal-frango-arroz-feijao")!;

  it("não fica abaixo do alvo e passa dele no máximo um passo de arredondamento por item", () => {
    const o = ajustarPorcoes(modelo, 700, FALSA, P);
    expect(o.kcal).toBeGreaterThanOrEqual(700);
    const folga = modelo.itens.filter((i) => !i.fixo).reduce((s, i) => s + (FALSA.get(i.tacoId)! * P.arredondamentoPorcaoGramas) / 100 + 1, 0);
    expect(o.kcal).toBeLessThanOrEqual(700 + folga);
  });

  it("itens fixos (salada, azeite) mantêm a quantidade; os outros ficam em múltiplos do passo", () => {
    const o = ajustarPorcoes(modelo, 1000, FALSA, P);
    for (const [i, item] of o.itens.entries()) {
      if (modelo.itens[i]!.fixo) expect(item.gramas).toBe(modelo.itens[i]!.gramas);
      else expect(item.gramas % P.arredondamentoPorcaoGramas).toBe(0);
    }
  });
});

describe("montarCardapio", () => {
  it("dá 3 opções diferentes para cada refeição, com os nomes da estrutura escolhida", () => {
    const c = montarCardapio({ metaKcal: 2000, refeicoesPorDia: 5, excluir: [] }, C, FALSA, P);
    expect(c.refeicoes.map((r) => r.nome)).toEqual(C.estruturas["5"]!.map((l) => l.nome));
    for (const r of c.refeicoes) {
      expect(r.opcoes).toHaveLength(P.opcoesPorRefeicao);
      expect(new Set(r.opcoes.map((o) => o.id)).size).toBe(r.opcoes.length);
    }
  });

  it("almoço e jantar (e os dois lanches) não repetem as mesmas opções quando há variedade", () => {
    const c = montarCardapio({ metaKcal: 2000, refeicoesPorDia: 5, excluir: [] }, C, FALSA, P);
    const ids = (nome: string) => c.refeicoes.find((r) => r.nome === nome)!.opcoes.map((o) => o.id);
    expect(ids("Almoço").some((id) => ids("Jantar").includes(id))).toBe(false);
    expect(ids("Lanche da manhã").some((id) => ids("Lanche da tarde").includes(id))).toBe(false);
  });

  it("'outras opções' troca as opções só da refeição pedida", () => {
    const base = montarCardapio({ metaKcal: 2000, refeicoesPorDia: 4, excluir: [] }, C, FALSA, P);
    const outra = montarCardapio({ metaKcal: 2000, refeicoesPorDia: 4, excluir: [], deslocamentos: [1, 0, 0, 0] }, C, FALSA, P);
    expect(outra.refeicoes[0]!.opcoes.map((o) => o.id)).not.toEqual(base.refeicoes[0]!.opcoes.map((o) => o.id));
    expect(outra.refeicoes.slice(1)).toEqual(base.refeicoes.slice(1));
  });

  it("vegano: nenhuma opção tem ingrediente de origem animal", () => {
    const vegano = C.estilos.find((e) => e.codigo === "vegano")!.exclui;
    const c = montarCardapio({ metaKcal: 1800, refeicoesPorDia: 4, excluir: vegano }, C, FALSA, P);
    for (const r of c.refeicoes) for (const o of r.opcoes) {
      expect(C.refeicoes.find((m) => m.id === o.id)!.contem.some((x) => vegano.includes(x))).toBe(false);
    }
  });

  it("sem opção possível para uma refeição: erro com explicação, sem inventar refeição", () => {
    const tudo = C.restricoes.map((r) => r.codigo);
    expect(codigoErro(() => montarCardapio({ metaKcal: 2000, refeicoesPorDia: 3, excluir: tudo }, C, FALSA, P))).toBe("ENTRADA_INVALIDA");
  });

  it("recusa quantidade de refeições fora das estruturas e restrição desconhecida", () => {
    expect(codigoErro(() => montarCardapio({ metaKcal: 2000, refeicoesPorDia: 7, excluir: [] }, C, FALSA, P))).toBe("ENTRADA_INVALIDA");
    expect(codigoErro(() => montarCardapio({ metaKcal: 2000, refeicoesPorDia: 3, excluir: ["chocolate"] }, C, FALSA, P))).toBe("ENTRADA_INVALIDA");
  });

  it("propriedade: o dia nunca fica abaixo da meta, nenhuma opção fica abaixo da sua parte e nada excluído aparece", () => {
    const codigos = C.restricoes.map((r) => r.codigo);
    fc.assert(
      fc.property(
        fc.integer({ min: 1200, max: 4000 }),
        fc.constantFrom(3, 4, 5),
        fc.subarray(codigos),
        fc.array(fc.nat(6), { minLength: 5, maxLength: 5 }),
        (meta, n, excluir, deslocamentos) => {
          let c;
          try {
            c = montarCardapio({ metaKcal: meta, refeicoesPorDia: n, excluir, deslocamentos }, C, FALSA, P);
          } catch (e) {
            return e instanceof ErroMotor && e.codigo === "ENTRADA_INVALIDA";
          }
          expect(c.totalKcal).toBeGreaterThanOrEqual(meta);
          for (const r of c.refeicoes) for (const o of r.opcoes) {
            expect(o.kcal).toBeGreaterThanOrEqual(r.alvoKcal);
            expect(C.refeicoes.find((m) => m.id === o.id)!.contem.some((x) => excluir.includes(x))).toBe(false);
          }
          return true;
        },
      ),
    );
  });
});

describe("cardápio base (config/cardapio.json)", () => {
  it("é válido e tem opções suficientes para cada momento, inclusive para veganos", () => {
    expect(() => carregarCardapio()).not.toThrow();
    for (const estilo of C.estilos) for (const momento of ["cafe", "lanche", "principal"] as const) {
      expect(refeicoesPermitidas(C, momento, estilo.exclui, FALSA).length).toBeGreaterThanOrEqual(P.opcoesPorRefeicao);
    }
  });

  it("recusa refeição com restrição desconhecida", () => {
    const ruim: Cardapio = structuredClone(C);
    ruim.refeicoes[0]!.contem.push("chocolate");
    expect(codigoErro(() => carregarCardapio(ruim))).toBe("CATALOGO_INVALIDO");
  });

  it.skipIf(!TACO)("todo alimento do cardápio existe na TACO instalada (sem inventar valores)", () => {
    for (const r of C.refeicoes) for (const i of r.itens) expect(TACO!.has(i.tacoId), `${r.id}: ${i.nome}`).toBe(true);
    const c = montarCardapio({ metaKcal: 1800, refeicoesPorDia: 4, excluir: [] }, C, TACO!, P);
    expect(c.totalKcal).toBeGreaterThanOrEqual(1800);
  });
});
