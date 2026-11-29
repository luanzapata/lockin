import { describe, expect, it } from "vitest";
import { abrirBanco } from "../db/conexao";
import { usuarioPrincipal } from "../db/usuarios";
import { medidasComProprias } from "./alimentosProprios";
import { type ArquivoMarcas, MARCAS, PRIMEIRO_ID_MARCA, alimentosDeMarca, medidasDeMarca, validarMarcas } from "./marcas";
import { juntarBases } from "./pof";
import { type AlimentoTaco, type BaseTaco, buscarAlimentos, porcaoTaco } from "./taco";

const TACO: BaseTaco = {
  fonte: "TACO", arquivoOrigem: "taco.xlsx", sha256Origem: "x",
  alimentos: [
    { id: 1, nome: "Biscoito, doce, maisena", categoria: "Cereais", kcal: 443, proteinaG: 8, lipidiosG: 12, carboidratoG: 75, fibraG: 2 },
    { id: 2, nome: "Bebida energética", categoria: "Bebidas", kcal: 45, proteinaG: 0, lipidiosG: 0, carboidratoG: 11, fibraG: null },
  ] as AlimentoTaco[],
};

describe("produtos de marca (decisão 110)", () => {
  it("todo produto tem fonte, id na faixa própria e rótulo possível", () => {
    expect(MARCAS.itens.length).toBeGreaterThan(10);
    for (const p of MARCAS.itens) {
      expect(p.id).toBeGreaterThan(PRIMEIRO_ID_MARCA);
      expect(p.fonte).toMatch(/^https:\/\//);
    }
  });

  it("a porção do rótulo volta com os mesmos números depois de virar 100 g", () => {
    const base = alimentosDeMarca();
    for (const p of MARCAS.itens) {
      expect(porcaoTaco(base, p.id, p.rotulo.porcaoG).kcal).toBe(Math.round(p.rotulo.kcal));
    }
    const bis = MARCAS.itens.find((p) => p.nome.startsWith("Bis "))!;
    // duas unidades de Bis: 2 × 6,67 g
    expect(porcaoTaco(base, bis.id, 2 * bis.medida.gramas).kcal).toBe(Math.round((151 * 2 * 6.67) / 30));
  });

  it("entram na base junto com a TACO e aparecem antes dos parecidos na busca", () => {
    const base = juntarBases(TACO, null)!.alimentos;
    expect(base.find((a) => a.nome.startsWith("Bis "))?.marca).toBe(true);
    expect(buscarAlimentos(base, "bis")[0]!.nome).toMatch(/^Bis /);
    expect(buscarAlimentos(base, "redbull").map((a) => a.nome)).toContain("Red Bull tradicional");
    expect(buscarAlimentos(base, "kit kat")[0]!.nome).toMatch(/KitKat/);
    expect(buscarAlimentos(base, "energetico").length).toBeGreaterThanOrEqual(4);
    expect(juntarBases(null, null)).toBeNull();
  });

  it("cada produto tem a sua unidade como medida caseira, e as bebidas em ml", () => {
    const db = abrirBanco(":memory:");
    const medidas = medidasComProprias(db, usuarioPrincipal(db), {});
    const red = MARCAS.itens.find((p) => p.nome === "Red Bull tradicional")!;
    expect(medidas[String(red.id)]).toMatchObject({ singular: "lata (250 ml)", gramas: 250, ml: true });
    expect(Object.keys(medidasDeMarca())).toHaveLength(MARCAS.itens.length);
  });

  it("recusa arquivo sem fonte, com id repetido ou com macros acima da porção", () => {
    const um = MARCAS.itens[0]!;
    const com = (itens: ArquivoMarcas["itens"], fonte = "x"): ArquivoMarcas => ({ fonte, status: "x", itens });
    expect(() => validarMarcas(com([um], ""))).toThrow(/fonte/);
    expect(() => validarMarcas(com([um, um]))).toThrow(/repetido/);
    expect(() => validarMarcas(com([{ ...um, rotulo: { ...um.rotulo, carboidratoG: 100 } }]))).toThrow(/macros/);
    expect(() => validarMarcas(com([{ ...um, id: 5 }]))).toThrow(/faixa/);
  });
});
