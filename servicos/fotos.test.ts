import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ErroMotor } from "../engine/erros";
import { abrirBanco, type Banco } from "../db/conexao";
import { usuarioPrincipal } from "../db/usuarios";
import { caminhoDaFoto, listarFotos, removerFoto, salvarFoto } from "./fotos";

const pasta = mkdtempSync(join(tmpdir(), "lockin-fotos-teste-"));
afterAll(() => rmSync(pasta, { recursive: true, force: true }));

// Começo de um arquivo JPEG (FF D8 FF) seguido de alguns bytes: basta para a conferência do tipo.
const JPEG = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString("base64");
const PNG = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");

let db: Banco;
let u: number;
beforeEach(() => {
  db = abrirBanco(":memory:");
  u = usuarioPrincipal(db);
});

const codigo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErroMotor ? e.codigo : "outro";
  }
  return undefined;
};

describe("fotos de referência do objetivo (decisão 47)", () => {
  it("guarda a foto só na pasta local e lista por tipo", () => {
    const f = salvarFoto(db, u, pasta, "atual", JPEG, "2026-11-24");
    expect(listarFotos(db, u)).toEqual([{ id: f.id, tipo: "atual", data: "2026-11-24" }]);
    const caminho = caminhoDaFoto(db, u, pasta, f.id)!;
    expect(caminho.startsWith(pasta)).toBe(true);
    expect(existsSync(caminho)).toBe(true);
  });

  it("a foto do objetivo é uma só: a nova substitui a anterior (e apaga o arquivo)", () => {
    const a = salvarFoto(db, u, pasta, "objetivo", JPEG, "2026-11-24");
    const caminhoA = caminhoDaFoto(db, u, pasta, a.id)!;
    const b = salvarFoto(db, u, pasta, "objetivo", JPEG, "2026-11-25");
    expect(listarFotos(db, u).filter((x) => x.tipo === "objetivo").map((x) => x.id)).toEqual([b.id]);
    expect(existsSync(caminhoA)).toBe(false);
  });

  it("remover apaga o registro e o arquivo", () => {
    const f = salvarFoto(db, u, pasta, "atual", JPEG, "2026-11-24");
    const caminho = caminhoDaFoto(db, u, pasta, f.id)!;
    removerFoto(db, u, pasta, f.id);
    expect(listarFotos(db, u)).toEqual([]);
    expect(existsSync(caminho)).toBe(false);
  });

  it("aceita só JPEG de verdade e tipos conhecidos", () => {
    const antes = readdirSync(pasta).length;
    expect(codigo(() => salvarFoto(db, u, pasta, "atual", PNG, "2026-11-24"))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarFoto(db, u, pasta, "atual", "data:image/jpeg;base64,AAAA", "2026-11-24"))).toBe("ENTRADA_INVALIDA");
    expect(codigo(() => salvarFoto(db, u, pasta, "perfil", JPEG, "2026-11-24"))).toBe("ENTRADA_INVALIDA");
    expect(readdirSync(pasta).length).toBe(antes);
  });
});
