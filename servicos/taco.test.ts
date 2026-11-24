import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { kcalDaPorcao } from "../engine/alimentos";
import { ErroMotor } from "../engine/erros";
import { lerXlsx } from "../scripts/xlsx";
import { type AlimentoTaco, buscarAlimentos, converterTaco, normalizar, porcaoTaco } from "./taco";

// Trecho no mesmo formato da aba "CMVCol taco3" da planilha oficial.
const LINHAS = [
  ["", "", "", "", "", "", "", "", "Carbo-", "Fibra"],
  ["Número do", "", "Umidade", "Energia", "", "Proteína", "Lipídeos", "Colesterol", "idrato", "Alimentar"],
  ["Alimento", "Descrição dos alimentos", "(%)", "(kcal)", "(kJ)", "(g)", "(g)", "(mg)", "(g)", "(g)"],
  ["Cereais e derivados"],
  ["3", "Arroz, tipo 1, cozido", "69.1", "128.25848", "536.6", "2.52081", "0.227", "NA", "28.05985", "1.561"],
  ["4", "Arroz, tipo 1, cru", "13.2", "357.78927", "1496.9", "7.15853", "0.335", "NA", "78.75954", "1.639"],
  ["Leite e derivados"],
  ["450", "Iogurte, sabor abacaxi", "*", "*", "*", "*", "*", "5.63", "*", "*"],
  ["Produtos açucarados"],
  ["469", "Açúcar, cristal", "0.1", "386.8", "1618.4", "0.3", "Tr", "NA", "99.6", "NA"],
];

const BASE: AlimentoTaco[] = converterTaco(LINHAS);

describe("TACO: conversão da planilha (decisão 28)", () => {
  it("lê número, nome, categoria e valores por 100 g", () => {
    expect(BASE.find((a) => a.id === 3)).toEqual({
      id: 3, nome: "Arroz, tipo 1, cozido", categoria: "Cereais e derivados",
      kcal: 128.3, proteinaG: 2.5, lipidiosG: 0.2, carboidratoG: 28.1, fibraG: 1.6,
    });
  });

  it("não inventa valores: alimento sem calorias na TACO fica de fora; NA vira null; traços viram 0", () => {
    expect(BASE.map((a) => a.id)).toEqual([3, 4, 469]);
    const acucar = BASE.find((a) => a.id === 469)!;
    expect(acucar.lipidiosG).toBe(0);
    expect(acucar.fibraG).toBeNull();
    expect(acucar.categoria).toBe("Produtos açucarados");
  });
});

describe("TACO: busca", () => {
  it("ignora acentos e maiúsculas", () => {
    expect(normalizar("Açúcar")).toBe("acucar");
    expect(buscarAlimentos(BASE, "acucar").map((a) => a.id)).toEqual([469]);
  });

  it("exige todas as palavras, em qualquer ordem", () => {
    expect(buscarAlimentos(BASE, "cozido arroz").map((a) => a.id)).toEqual([3]);
    expect(buscarAlimentos(BASE, "arroz").map((a) => a.id)).toEqual([4, 3]); // nomes mais curtos primeiro
    expect(buscarAlimentos(BASE, "arroz feijao")).toEqual([]);
    expect(buscarAlimentos(BASE, "   ")).toEqual([]);
  });

  it("respeita o limite de resultados", () => {
    expect(buscarAlimentos(BASE, "a", 2)).toHaveLength(2);
  });
});

describe("calorias da porção", () => {
  it("proporção pelo valor por 100 g", () => {
    expect(kcalDaPorcao(128.3, 150)).toBeCloseTo(192.45, 6);
    expect(porcaoTaco(BASE, 3, 150).kcal).toBe(192);
  });

  it("recusa quantidade inválida e alimento inexistente", () => {
    expect(() => kcalDaPorcao(128.3, 0)).toThrow(ErroMotor);
    expect(() => porcaoTaco(BASE, 3, -10)).toThrow(ErroMotor);
    expect(() => porcaoTaco(BASE, 999, 100)).toThrow(/não encontrado/);
  });
});

// Confere a planilha oficial, quando ela já foi baixada neste computador (fica fora do git).
const PLANILHA = resolve(import.meta.dirname, "..", "dados", "taco-original", "Taco-4a-Edicao.xlsx");
describe.skipIf(!existsSync(PLANILHA))("planilha oficial da TACO", () => {
  it("converte os alimentos com calorias e confere valores conhecidos", () => {
    const aba = lerXlsx(PLANILHA).find((a) => /^CMVCol/i.test(a.nome))!;
    const alimentos = converterTaco(aba.linhas);
    expect(alimentos.length).toBeGreaterThan(580);
    expect(alimentos.find((a) => a.id === 3)).toMatchObject({ nome: "Arroz, tipo 1, cozido", kcal: 128.3 });
    expect(alimentos.find((a) => a.id === 1)).toMatchObject({ nome: "Arroz, integral, cozido", kcal: 123.5 });
    expect(new Set(alimentos.map((a) => a.id)).size).toBe(alimentos.length);
  });
});
