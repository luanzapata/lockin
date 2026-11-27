import { describe, expect, it } from "vitest";
import { ErroMotor } from "../engine/erros";
import { abrirBanco } from "../db/conexao";
import { usuarioPrincipal } from "../db/usuarios";
import {
  baseComProprios, idNaBase, listarAlimentosProprios, medidasComProprias, removerAlimentoProprio, salvarAlimentoProprio,
} from "./alimentosProprios";
import { type AlimentoTaco, buscarAlimentos, porcaoTaco } from "./taco";

const codigo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : String(e);
  }
  return undefined;
};
const WHEY = { nome: "Whey da marca X", medida: "scoop", porcaoG: 30, kcal: 120, proteinaG: 24, carboidratoG: 3, gorduraG: 1.5 };
const TACO: AlimentoTaco[] = [
  { id: 1, nome: "Leite de vaca, integral", categoria: "Leite", kcal: 61, proteinaG: 3, lipidiosG: 3, carboidratoG: 5, fibraG: null },
];

describe("alimentos da própria pessoa (decisão 97)", () => {
  it("guarda o rótulo e entra na base por 100 g, com id negativo", () => {
    const db = abrirBanco(":memory:");
    const u = usuarioPrincipal(db);
    const w = salvarAlimentoProprio(db, u, WHEY);
    const base = baseComProprios(db, u, TACO)!;
    const a = base.find((x) => x.id === idNaBase(w.id))!;
    expect(a.id).toBeLessThan(0);
    expect(a).toMatchObject({ nome: "Whey da marca X", proprio: true, ativo: true });
    expect(a.kcal).toBeCloseTo(400, 6);
    expect(a.proteinaG).toBeCloseTo(80, 6);
    // 1 scoop (30 g) volta a dar os valores do rótulo
    expect(porcaoTaco(base, a.id, 30).kcal).toBe(120);
  });

  it("aparece primeiro na busca e tem a porção como medida caseira", () => {
    const db = abrirBanco(":memory:");
    const u = usuarioPrincipal(db);
    const w = salvarAlimentoProprio(db, u, { ...WHEY, nome: "Leite proteico" });
    const base = baseComProprios(db, u, TACO)!;
    expect(buscarAlimentos(base, "leite").map((x) => x.id)).toEqual([idNaBase(w.id), 1]);
    expect(medidasComProprias(db, u, {})[String(idNaBase(w.id))]).toMatchObject({ singular: "scoop", plural: "scoops", gramas: 30 });
  });

  it("funciona sem a TACO instalada", () => {
    const db = abrirBanco(":memory:");
    const u = usuarioPrincipal(db);
    expect(baseComProprios(db, u, null)).toBeNull();
    salvarAlimentoProprio(db, u, WHEY);
    expect(baseComProprios(db, u, null)).toHaveLength(1);
  });

  it("recusa rótulos impossíveis e campos vazios", () => {
    const db = abrirBanco(":memory:");
    const u = usuarioPrincipal(db);
    expect(codigo(() => salvarAlimentoProprio(db, u, { ...WHEY, nome: " " }))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarAlimentoProprio(db, u, { ...WHEY, porcaoG: 0 }))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarAlimentoProprio(db, u, { ...WHEY, kcal: null }))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarAlimentoProprio(db, u, { ...WHEY, proteinaG: 28, carboidratoG: 3 }))).toBe("ENTRADA_INVALIDA");
  });

  it("editar cria uma versão nova; apagar tira da busca, mas os dias já registrados continuam com a conta", () => {
    const db = abrirBanco(":memory:");
    const u = usuarioPrincipal(db);
    const v1 = salvarAlimentoProprio(db, u, WHEY);
    const v2 = salvarAlimentoProprio(db, u, { ...WHEY, id: v1.id, kcal: 110 });
    expect(listarAlimentosProprios(db, u).map((a) => a.id)).toEqual([v2.id]);
    let base = baseComProprios(db, u, TACO)!;
    expect(porcaoTaco(base, idNaBase(v1.id), 30).kcal).toBe(120);
    expect(porcaoTaco(base, idNaBase(v2.id), 30).kcal).toBe(110);
    removerAlimentoProprio(db, u, v2.id);
    base = baseComProprios(db, u, TACO)!;
    expect(buscarAlimentos(base, "whey")).toEqual([]);
    expect(porcaoTaco(base, idNaBase(v2.id), 30).kcal).toBe(110);
    expect(codigo(() => removerAlimentoProprio(db, u, 999))).toBe("CODIGO_DESCONHECIDO");
  });
});
