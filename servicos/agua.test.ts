import { beforeEach, describe, expect, it } from "vitest";
import { abrirBanco, type Banco } from "../db/conexao";
import { ErroMotor } from "../engine/erros";
import { aguaDoDia, marcarAgua, salvarGarrafa } from "./agua";
import { cadastroCompleto } from "./apoioTestes";

const HOJE = "2026-11-23";
let db: Banco;
let u: number;
beforeEach(() => {
  db = abrirBanco(":memory:");
  ({ u } = cadastroCompleto(db, HOJE));
});

describe("água do dia (decisão 102)", () => {
  it("sem garrafa informada, mostra só a meta", () => {
    expect(aguaDoDia(db, u, HOJE)).toMatchObject({ garrafaMl: null, garrafas: null, bebidas: 0, porRefeicao: null });
  });
  it("com a garrafa, calcula as garrafas e espalha entre as refeições; marcar guarda o número do dia", () => {
    const a = salvarGarrafa(db, u, 500, HOJE);
    expect(a.garrafas).toBe(Math.ceil(a.metaMl / 500));
    expect(a.porRefeicao!.reduce((s, x) => s + x, 0)).toBe(a.garrafas);
    expect(marcarAgua(db, u, HOJE, 2, HOJE).bebidas).toBe(2);
    expect(aguaDoDia(db, u, "2026-11-24").bebidas).toBe(0);
  });
  it("recusa garrafa fora dos limites, número inválido e dia futuro", () => {
    const codigo = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof ErroMotor ? e.codigo : "outro"; } return undefined; };
    expect(codigo(() => salvarGarrafa(db, u, 10, HOJE))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarGarrafa(db, u, "500", HOJE))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => marcarAgua(db, u, HOJE, -1, HOJE))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => marcarAgua(db, u, "2026-11-24", 1, HOJE))).toBe("ENTRADA_INVALIDA");
  });
});
