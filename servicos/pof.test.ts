import { describe, expect, it } from "vitest";
import { CARDAPIO } from "../engine/config";
import { CATEGORIA_POF, converterPof, idPof, juntarBases } from "./pof";
import { type AlimentoTaco, type BaseTaco, buscarAlimentos, porcaoTaco } from "./taco";

// Linhas como saem do PDF oficial com `pdftotext -raw` (Tabela 1 do IBGE, POF 2008-2009).
const TEXTO = [
  "Tabela 1 - Energia, macronutrientes e fibra na composição de alimentos por 100 gramas de parte comestível",
  "Código e descrição do alimento Código e descrição da preparação Energia Proteína Lipídios Carboi- Fibra",
  "6400101 Batata-inglesa 5 Frito(a) 263,50 2,87 13,64 33,60 3,44",
  "6902601 Pudim de qualquer sabor 99 Não se aplica 131,15 5,58 5,07 15,44 -",
  "8500914 Pizza calabreza 99 Não se aplica 284,72 13,74 12,21 29,51 1,75",
  "8500914 Pizza calabreza 99 Não se aplica 284,72 13,74 12,21 29,51 1,75",
  "8500222 Esfirra 99 Não se aplica 359,42 9,76 15,40 44,51 1,98",
  "6300101 a 6304901). Esta coluna apresenta a denominação do alimento",
  "Tabela 2 - Gorduras e açúcar na composição de alimentos por 100 gramas de parte comestível",
  "8504201 Sushi 99 Não se aplica 23,71 3,29 3,54 1,41 1,20",
].join("\n");

describe("tabela do IBGE, POF 2008-2009 (decisão 80)", () => {
  const pof = converterPof(TEXTO);

  it("lê a Tabela 1: valores por 100 g, preparação no nome, traço vira 'sem informação', sem repetidos", () => {
    expect(pof.map((a) => a.nome)).toEqual(["Batata-inglesa, frito(a)", "Pudim de qualquer sabor", "Pizza calabreza", "Esfirra"]);
    expect(pof[1]).toEqual({ id: 690260199, nome: "Pudim de qualquer sabor", categoria: CATEGORIA_POF, kcal: 131.15, proteinaG: 5.58, lipidiosG: 5.07, carboidratoG: 15.44, fibraG: null });
    expect(pof[0]!.id).toBe(idPof(6400101, 5));
  });

  it("para na Tabela 2 (os números de lá são outros nutrientes)", () => {
    expect(pof.some((a) => a.nome === "Sushi")).toBe(false);
  });

  it("os ids do IBGE não colidem com os da TACO e as duas bases se juntam", () => {
    expect(Math.min(...pof.map((a) => a.id))).toBeGreaterThan(1000);
    const taco: BaseTaco = { fonte: "TACO", arquivoOrigem: "t.xlsx", sha256Origem: "x", alimentos: [{ id: 488, nome: "Ovo, de galinha, inteiro, cozido", categoria: "Ovos", kcal: 146, proteinaG: 13.3, lipidiosG: 9.5, carboidratoG: 0.6, fibraG: null }] };
    const base: BaseTaco = { fonte: "IBGE", arquivoOrigem: "tabela1.txt", sha256Origem: "y", alimentos: pof };
    const juntas = juntarBases(taco, base)!;
    expect(juntas.alimentos).toHaveLength(1 + pof.length);
    expect(juntarBases(null, base)).toBe(base);
    expect(juntarBases(taco, null)).toBe(taco);
    expect(juntarBases(null, null)).toBeNull();
    // 2 fatias de pizza de calabresa (90 g cada, medida do IBGE) = 180 g.
    expect(porcaoTaco(juntas.alimentos, idPof(8500914, 99), 180).kcal).toBe(Math.round(284.72 * 1.8));
  });

  it("a busca acha pelas grafias comuns: calabresa, esfiha", () => {
    const lista: AlimentoTaco[] = pof;
    expect(buscarAlimentos(lista, "pizza calabresa").map((a) => a.nome)).toEqual(["Pizza calabreza"]);
    expect(buscarAlimentos(lista, "esfiha").map((a) => a.nome)).toEqual(["Esfirra"]);
    expect(buscarAlimentos(lista, "pudim").map((a) => a.nome)).toEqual(["Pudim de qualquer sabor"]);
  });

  it("os pratos mais comuns fora do plano têm medida caseira do IBGE (fatia, peça, unidade)", () => {
    for (const [codigo, singular] of [[8500914, "fatia"], [8504201, "peça"], [6902601, "fatia média"], [8500303, "unidade"]] as const) {
      expect(CARDAPIO.medidas[String(idPof(codigo, 99))]?.singular).toBe(singular);
    }
  });
});
