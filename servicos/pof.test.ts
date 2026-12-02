import { describe, expect, it } from "vitest";
import { CARDAPIO } from "../engine/config";
import { existsSync } from "node:fs";
import { misturaPor100g } from "../engine/alimentos";
import { CAMINHO_POF, CATEGORIA_POF, carregarBasePof, comMisturas, converterPof, idPof, juntarBases, SELECAO_POF, selecionarPof } from "./pof";
import { alimentosDeMarca } from "./marcas";
import { alimentosDaTbca } from "./tbca";
import NOMES_TACO from "../config/nomes-taco.json";
import { type AlimentoTaco, type BaseTaco, buscarAlimentos, CAMINHO_TACO, carregarBaseTaco, comNomesClaros, normalizar, porcaoTaco } from "./taco";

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
    // Decisão 110: os produtos de marca entram junto.
    const marcas = alimentosDeMarca().length + alimentosDaTbca().length;
    expect(juntas.alimentos).toHaveLength(1 + pof.length + marcas);
    expect(juntarBases(null, base)!.alimentos).toHaveLength(pof.length + marcas);
    expect(juntarBases(taco, null)!.alimentos).toHaveLength(1 + marcas);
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

describe("só o que a TACO não tem (decisão 84)", () => {
  it("a seleção filtra e dá nomes mais claros; o que não está nela (como queijo e ovo cru) fica de fora", () => {
    const lista: AlimentoTaco[] = [
      { id: idPof(8500914, 99), nome: "Pizza calabreza", categoria: CATEGORIA_POF, kcal: 284.72, proteinaG: 13.74, lipidiosG: 12.21, carboidratoG: 29.51, fibraG: 1.75 },
      { id: idPof(7905101, 99), nome: "Queijo muçarela", categoria: CATEGORIA_POF, kcal: 330, proteinaG: 22, lipidiosG: 25, carboidratoG: 3, fibraG: null },
      { id: idPof(8506501, 99), nome: "Omelete", categoria: CATEGORIA_POF, kcal: 241.62, proteinaG: 11.04, lipidiosG: 18, carboidratoG: 2, fibraG: null },
    ];
    expect(selecionarPof(lista).map((a) => a.nome)).toEqual(["Pizza de calabresa", "Ovo mexido ou omelete simples"]);
    expect(buscarAlimentos(selecionarPof(lista), "ovo mexido").map((a) => a.nome)).toEqual(["Ovo mexido ou omelete simples"]);
  });

  it("a seleção não repete códigos, e toda medida caseira do IBGE é de um item selecionado", () => {
    const ids = SELECAO_POF.itens.map((i) => idPof(i.codigo, i.preparacao ?? 99));
    expect(new Set(ids).size).toBe(ids.length);
    const misturas = (SELECAO_POF.misturas ?? []).map((m) => m.id);
    for (const id of Object.keys(CARDAPIO.medidas).map(Number).filter((x) => x > 100000)) expect([...ids, ...misturas]).toContain(id);
    expect(CARDAPIO.medidas[String(idPof(8506501, 99))]?.singular).toBe("ovo");
    // Peito de peru fatiado (frios): o IBGE registra como blanquet de peru; fatia de 17 g.
    expect(CARDAPIO.medidas[String(idPof(8102801, 99))]).toMatchObject({ singular: "fatia", gramas: 17 });
  });

  it.skipIf(!existsSync(CAMINHO_TACO) || !existsSync(CAMINHO_POF))("com as tabelas instaladas, nenhum nome do IBGE repete um da TACO", () => {
    const taco = new Set(carregarBaseTaco()!.alimentos.map((a) => normalizar(a.nome)));
    const pof = carregarBasePof()!.alimentos;
    expect(pof.length).toBe(SELECAO_POF.itens.length);
    expect(pof.filter((a) => taco.has(normalizar(a.nome))).map((a) => a.nome)).toEqual([]);
  });
});

describe("bebidas: nomes claros, leite líquido e medidas em ml (decisão 86)", () => {
  const item = (id: number, nome: string, extra: Partial<AlimentoTaco> = {}): AlimentoTaco =>
    ({ id, nome, categoria: "t", kcal: 10, proteinaG: 1, lipidiosG: 0, carboidratoG: 1, fibraG: null, ...extra });

  it("troca só o nome mostrado da TACO e marca os básicos", () => {
    const [cafe, arroz] = comNomesClaros([item(471, "Café, infusão 10%"), item(3, "Arroz, tipo 1, cozido")]);
    expect(cafe).toMatchObject({ id: 471, nome: "Café coado (sem açúcar)", kcal: 10, basico: true });
    expect(arroz).toEqual(item(3, "Arroz branco, cozido", { basico: true }));
  });

  it("decisão 121: o que não é do dia a dia sai da busca, mas segue na base", () => {
    const base = comNomesClaros([item(3, "Arroz, tipo 1, cozido"), item(5, "Arroz, tipo 2, cozido"), item(257, "Uva, Rubi, crua")]);
    expect(base).toHaveLength(3);
    expect(base[1]).toMatchObject({ id: 5, nome: "Arroz, tipo 2, cozido", foraDaBusca: true });
    expect(buscarAlimentos(base, "arroz").map((a) => a.nome)).toEqual(["Arroz branco, cozido"]);
    expect(buscarAlimentos(base, "uva").map((a) => a.nome)).toEqual(["Uva roxa"]);
    expect(porcaoTaco(base, 5, 100).kcal).toBe(10);
  });

  it("decisão 121: todo alimento do cardápio base aparece na busca", () => {
    const ids = [...JSON.stringify(CARDAPIO.refeicoes).matchAll(/"tacoId":(\d+)/g)].map((m) => m[1]!);
    expect(ids.length).toBeGreaterThan(20);
    const naBusca = Object.keys(NOMES_TACO.naBusca);
    expect(ids.filter((id) => Number(id) < 1000 && !naBusca.includes(id))).toEqual([]);
  });

  it("na busca, os básicos vêm primeiro, depois a TACO e por fim os pratos do IBGE", () => {
    const lista = [
      item(459, "Leite integral em pó"),
      item(idPof(7900101, 99), "Leite integral (líquido)", { basico: true }),
      item(idPof(6907501, 99), "Leite batido de lanchonete"),
    ];
    expect(buscarAlimentos(lista, "leite").map((a) => a.nome)).toEqual(["Leite integral (líquido)", "Leite integral em pó", "Leite batido de lanchonete"]);
  });

  it("café, leite e refrigerantes têm medida em xícara, copo ou lata, mostrada em ml", () => {
    expect(CARDAPIO.medidas["471"]).toMatchObject({ singular: "xícara de café (50 ml)", gramas: 50, ml: true });
    expect(CARDAPIO.medidas[String(idPof(7900101, 99))]).toMatchObject({ singular: "copo americano (150 ml)", gramas: 150, ml: true });
    expect(CARDAPIO.medidas["480"]).toMatchObject({ gramas: 350, ml: true });
  });
});

describe("café com leite com açúcar ou com adoçante (decisão 87)", () => {
  const cafeComLeite: AlimentoTaco = { id: idPof(8501303, 99), nome: "Café com leite (sem açúcar)", categoria: CATEGORIA_POF, kcal: 31.44, proteinaG: 1.72, lipidiosG: 1.69, carboidratoG: 2.57, fibraG: 0.24 };
  const acucar: AlimentoTaco = { id: 494, nome: "Açúcar, refinado", categoria: "t", kcal: 386.6, proteinaG: 0.3, lipidiosG: 0, carboidratoG: 99.5, fibraG: null };

  it("a mistura é a média ponderada das partes", () => {
    const v = misturaPor100g([{ por100g: cafeComLeite, gramas: 200 }, { por100g: acucar, gramas: 5 }]);
    expect(v.kcal).toBeCloseTo((31.44 * 200 + 386.6 * 5) / 205, 6);
    expect(v.carboidratoG).toBeCloseTo((2.57 * 200 + 99.5 * 5) / 205, 6);
  });

  it("com açúcar soma 1 colher de chá por xícara; com adoçante fica igual ao sem açúcar; sem as partes, fica de fora", () => {
    const lista = comMisturas([cafeComLeite, acucar]);
    const comAcucar = lista.find((a) => a.id === 850130390)!;
    const comAdocante = lista.find((a) => a.id === 850130391)!;
    expect(comAcucar.kcal * 2.05).toBeCloseTo(31.44 * 2 + 386.6 * 0.05, 6); // 1 xícara (205 g)
    expect(comAdocante.kcal).toBeCloseTo(31.44, 6);
    expect(comAcucar.basico).toBe(true);
    expect(comMisturas([acucar]).some((a) => a.id === 850130390)).toBe(false);
    expect(CARDAPIO.medidas["850130390"]).toMatchObject({ singular: "xícara de chá (200 ml)", gramas: 205 });
    expect(CARDAPIO.medidas["494"]).toMatchObject({ singular: "colher de chá", gramas: 5 });
  });
});
