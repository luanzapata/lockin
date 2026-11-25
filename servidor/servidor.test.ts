import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBanco, type Banco } from "../db/conexao";
import { salvarEtapaCadastro, usuarioPrincipal } from "../db/usuarios";
import { criarServidor } from "./app";

let db: Banco;
let usuarioId: number;
let porta: number;
const servidor = { fechar: () => {} };

/** Faz um pedido cru (sem normalizar o caminho), para testar caminhos maliciosos. */
function pedir(caminho: string, opcoes: { metodo?: string; host?: string } = {}) {
  return new Promise<{ status: number; tipo: string; corpo: string }>((ok, falha) => {
    const req = request(
      { host: "127.0.0.1", port: porta, path: caminho, method: opcoes.metodo ?? "GET", headers: { Host: opcoes.host ?? `localhost:${porta}` } },
      (res) => {
        let corpo = "";
        res.setEncoding("utf8");
        res.on("data", (p) => (corpo += p));
        res.on("end", () => ok({ status: res.statusCode ?? 0, tipo: String(res.headers["content-type"] ?? ""), corpo }));
      },
    );
    req.on("error", falha);
    req.end();
  });
}

beforeAll(async () => {
  db = abrirBanco(":memory:");
  usuarioId = usuarioPrincipal(db);
  const s = criarServidor({ db, usuarioId });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  porta = (s.address() as AddressInfo).port;
  servidor.fechar = () => s.close();
});

afterAll(() => {
  servidor.fechar();
  db.close();
});

describe("servidor local (decisão 33)", () => {
  it("entrega a página inicial", async () => {
    const r = await pedir("/");
    expect(r.status).toBe(200);
    expect(r.tipo).toContain("text/html");
    expect(r.corpo).toContain("<title>lockin</title>");
    expect(r.corpo).toContain("não substitui a orientação");
  });

  it("entrega os arquivos da tela com o tipo certo", async () => {
    expect((await pedir("/app.js")).tipo).toContain("text/javascript");
    expect((await pedir("/estilo.css")).tipo).toContain("text/css");
  });

  it("informa o estado do cadastro", async () => {
    const antes = JSON.parse((await pedir("/api/estado")).corpo);
    expect(antes).toEqual({ etapaCadastro: "corpo", cadastroConcluido: false });

    salvarEtapaCadastro(db, usuarioId, "concluido");
    const depois = JSON.parse((await pedir("/api/estado")).corpo);
    expect(depois).toEqual({ etapaCadastro: "concluido", cadastroConcluido: true });
    salvarEtapaCadastro(db, usuarioId, "corpo");
  });

  it("não entrega arquivos fora da pasta das telas", async () => {
    for (const caminho of ["/../package.json", "/..%2fpackage.json", "/..%2f..%2fdados%2flockin.sqlite", "/%2e%2e/SPEC.md"]) {
      const r = await pedir(caminho);
      expect(r.status, caminho).toBe(404);
      expect(r.corpo, caminho).not.toContain("lock-in@");
    }
  });

  it("responde 404 com mensagem para página ou operação inexistente", async () => {
    expect((await pedir("/nao-existe.html")).status).toBe(404);
    const r = await pedir("/api/nao-existe");
    expect(r.status).toBe(404);
    expect(JSON.parse(r.corpo).erro).toBeTruthy();
  });

  it("recusa pedidos que não vêm do próprio computador", async () => {
    const r = await pedir("/api/estado", { host: "site-externo.com" });
    expect(r.status).toBe(403);
  });

  it("aceita localhost, 127.0.0.1 e [::1] como endereço", async () => {
    for (const host of [`localhost:${porta}`, `127.0.0.1:${porta}`, `[::1]:${porta}`]) {
      expect((await pedir("/api/estado", { host })).status, host).toBe(200);
    }
  });

  it("recusa métodos de escrita em arquivos da tela", async () => {
    expect((await pedir("/index.html", { metodo: "POST" })).status).toBe(405);
  });
});

describe("operações do cadastro pela API", () => {
  const enviar = (caminho: string, corpo: unknown, tipo = "application/json") =>
    fetch(`http://127.0.0.1:${porta}${caminho}`, { method: "POST", headers: { "Content-Type": tipo }, body: JSON.stringify(corpo) });

  it("salva o corpo e avança para a triagem", async () => {
    const r = await enviar("/api/cadastro/corpo", { sexo: "feminino", nascimento: "1990-03-15", alturaCm: 165, pesoKg: 70 });
    expect(r.status).toBe(200);
    const estado = await (await fetch(`http://127.0.0.1:${porta}/api/cadastro`)).json();
    expect(estado.etapa).toBe("triagem");
    expect(estado.pesoHoje).toBe(70);
    expect(estado.catalogo.rotina.length).toBeGreaterThan(0);
  });

  it("devolve erro do motor com código e mensagem em português", async () => {
    const r = await enviar("/api/cadastro/corpo", { sexo: "feminino", nascimento: "1990-03-15", alturaCm: -1, pesoKg: 70 });
    expect(r.status).toBe(400);
    const corpo = await r.json();
    expect(corpo.codigo).toBe("ENTRADA_INVALIDA");
    expect(corpo.erro).toMatch(/altura/);
  });

  it("recusa dados que não são JSON", async () => {
    expect((await enviar("/api/cadastro/corpo", {}, "text/plain")).status).toBe(415);
    const r = await fetch(`http://127.0.0.1:${porta}/api/cadastro/corpo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{quebrado" });
    expect(r.status).toBe(400);
  });
});

describe("busca de alimentos na TACO pela API", () => {
  it("sem a tabela instalada, avisa e não quebra", async () => {
    const r = await (await fetch(`http://127.0.0.1:${porta}/api/alimentos?q=arroz`)).json();
    expect(r).toEqual({ instalada: false, fonte: null, alimentos: [] });
    const p = await fetch(`http://127.0.0.1:${porta}/api/alimentos/porcao`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: 3, quantidade: 100 }),
    });
    expect(p.status).toBe(404);
  });

  it("com a tabela, busca e calcula a porção", async () => {
    const s = criarServidor({
      db, usuarioId,
      taco: { fonte: "TACO", arquivoOrigem: "x.xlsx", sha256Origem: "0", alimentos: [
        { id: 3, nome: "Arroz, tipo 1, cozido", categoria: "Cereais", kcal: 128.3, proteinaG: 2.5, lipidiosG: 0.2, carboidratoG: 28.1, fibraG: 1.6 },
      ] },
    });
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    const p2 = (s.address() as AddressInfo).port;
    try {
      const busca = await (await fetch(`http://127.0.0.1:${p2}/api/alimentos?q=arroz%20cozido`)).json();
      expect(busca.instalada).toBe(true);
      expect(busca.alimentos.map((a: { id: number }) => a.id)).toEqual([3]);
      const porcao = await (await fetch(`http://127.0.0.1:${p2}/api/alimentos/porcao`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: 3, quantidade: 150 }),
      })).json();
      expect(porcao).toMatchObject({ id: 3, nome: "Arroz, tipo 1, cozido", quantidade: 150, unidade: "g", kcal: 192 });
      expect(porcao.macros.proteinaG).toBeCloseTo(2.5 * 1.5, 6); // decisão 56: macros da porção
    } finally {
      s.close();
    }
  });
});

describe("dia a dia pela API", () => {
  it("antes de concluir o cadastro, o painel pede o cadastro", async () => {
    const r = await fetch(`http://127.0.0.1:${porta}/api/painel`);
    expect(r.status).toBe(400);
    expect((await r.json()).codigo).toBe("CADASTRO_INCOMPLETO");
  });
});
