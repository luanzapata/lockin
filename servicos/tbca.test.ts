import { describe, expect, it } from "vitest";
import { abrirBanco } from "../db/conexao";
import { usuarioPrincipal } from "../db/usuarios";
import { medidasComProprias } from "./alimentosProprios";
import { juntarBases } from "./pof";
import { type ArquivoTbca, TBCA, alimentosDaTbca, validarTbca } from "./tbca";
import { type BaseTaco, buscarAlimentos, porcaoTaco } from "./taco";

const TACO: BaseTaco = {
  fonte: "TACO", arquivoOrigem: "t.xlsx", sha256Origem: "x",
  alimentos: [{ id: 316, nome: "Salmão cru, sem pele (sashimi)", categoria: "Pescados", kcal: 170, proteinaG: 19.3, lipidiosG: 9.7, carboidratoG: 0, fibraG: null }],
};

describe("alimentos da TBCA (decisão 117)", () => {
  it("cada item tem o código da TBCA e valores possíveis", () => {
    expect(TBCA.itens.length).toBeGreaterThanOrEqual(20);
    for (const i of TBCA.itens) expect(i.codigo).toMatch(/^BRC\d{4}[A-Z]$/);
  });

  it("tilápia, sushi e temaki aparecem na busca", () => {
    const base = juntarBases(TACO, null)!.alimentos;
    expect(buscarAlimentos(base, "tilapia").map((a) => a.nome)).toContain("Tilápia, filé grelhado (sem óleo)");
    const sushi = buscarAlimentos(base, "sushi").map((a) => a.nome);
    for (const n of ["Hot roll (hot filadélfia)", "Uramaki de salmão e pepino", "Sushi Califórnia", "Temaki (sem shoyu)"]) expect(sushi).toContain(n);
    expect(buscarAlimentos(base, "sashimi").map((a) => a.nome)).toContain("Salmão cru, sem pele (sashimi)");
  });

  it("peça de sushi de 30 g e filé de peixe de 120 g (IBGE)", () => {
    const base = alimentosDaTbca();
    const db = abrirBanco(":memory:");
    const medidas = medidasComProprias(db, usuarioPrincipal(db), {});
    const hot = TBCA.itens.find((i) => i.codigo === "BRC0304E")!;
    expect(medidas[String(hot.id)]).toMatchObject({ singular: "peça", gramas: 30, passo: 1 });
    // 10 peças de hot roll = 300 g × 282 kcal/100 g
    expect(porcaoTaco(base, hot.id, 300).kcal).toBe(846);
    const tilapia = TBCA.itens.find((i) => i.codigo === "BRC0486E")!;
    expect(medidas[String(tilapia.id)]).toMatchObject({ singular: "filé médio", gramas: 120 });
  });

  it("requeijão light e cream cheese aparecem na busca, com colher de sopa cheia de 30 g (decisão 124)", () => {
    const base = juntarBases(TACO, null)!.alimentos;
    expect(buscarAlimentos(base, "requeijao light").map((a) => a.nome)).toContain("Requeijão light");
    const cream = buscarAlimentos(base, "cream cheese").map((a) => a.nome);
    expect(cream).toEqual(expect.arrayContaining(["Cream cheese (tradicional)", "Cream cheese light"]));
    const db = abrirBanco(":memory:");
    const medidas = medidasComProprias(db, usuarioPrincipal(db), {});
    for (const c of ["BRC0040N", "BRC0009G", "BRC0035N"]) {
      const i = TBCA.itens.find((x) => x.codigo === c)!;
      expect(medidas[String(i.id)]).toMatchObject({ singular: "colher de sopa cheia", gramas: 30 });
    }
    // 1 colher (30 g) de requeijão light = 30 × 182 / 100
    expect(porcaoTaco(alimentosDaTbca(), 980000025, 30).kcal).toBe(55);
  });

  it("grão-de-bico pronto na busca e peixes crus avisam que são antes de cozinhar (decisão 125)", () => {
    const base = juntarBases(TACO, null)!.alimentos;
    expect(buscarAlimentos(base, "grao de bico").map((a) => a.nome)).toContain("Grão-de-bico, cozido (em lata, escorrido)");
    for (const i of TBCA.itens.filter((x) => /\bcru\b/i.test(x.nome) && !/pepino/i.test(x.nome))) {
      expect(i.nome).toContain("(antes de cozinhar)");
    }
    // o pronto tem bem menos calorias que o cru (água do cozimento)
    const pronto = TBCA.itens.find((x) => x.codigo === "BRC0031T")!;
    expect(pronto.kcal).toBeLessThan(355 / 2);
  });

  it("linguiça calabresa frita, acebolada e assada na busca (decisão 127)", () => {
    const base = juntarBases(TACO, null)!.alimentos;
    const nomes = buscarAlimentos(base, "calabresa").map((a) => a.nome);
    for (const n of ["Linguiça calabresa, frita", "Linguiça calabresa acebolada (refogada)", "Linguiça calabresa, assada ou grelhada (sem óleo)"]) expect(nomes).toContain(n);
    // 2 pedaços médios de calabresa frita = 80 g × 325 kcal/100 g
    expect(porcaoTaco(alimentosDaTbca(), 980000029, 80).kcal).toBe(260);
  });

  it("geleias de fruta e a sem açúcar na busca, em colher de sopa rasa (decisão 128)", () => {
    const base = juntarBases(TACO, null)!.alimentos;
    const nomes = buscarAlimentos(base, "geleia").map((a) => a.nome);
    for (const n of ["Geleia de morango", "Geleia de uva", "Geleia sem açúcar (diet, média dos sabores)"]) expect(nomes).toContain(n);
    const morango = TBCA.itens.find((i) => i.codigo === "BRC0021K")!;
    // 1 colher de sopa rasa (22 g) × 249 kcal/100 g
    expect(porcaoTaco(alimentosDaTbca(), morango.id, 22).kcal).toBe(55);
  });

  it("recusa arquivo sem fonte, sem código ou com id fora da faixa", () => {
    const um = TBCA.itens[0]!;
    const com = (itens: ArquivoTbca["itens"], fonte = "x"): ArquivoTbca => ({ fonte, criterio: "x", itens });
    expect(() => validarTbca(com([um], ""))).toThrow(/fonte/);
    expect(() => validarTbca(com([{ ...um, codigo: "" }]))).toThrow(/código/);
    expect(() => validarTbca(com([{ ...um, id: 7 }]))).toThrow(/faixa/);
    expect(() => validarTbca(com([um, um]))).toThrow(/repetido/);
  });
});
