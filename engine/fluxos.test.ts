import { describe, expect, it } from "vitest";
import { PARAMETROS as P, carregarCatalogo, carregarParametros } from "./config";
import { contarDeslizesRecentes, opcoesDeslize } from "./deslize";
import { diasMaisPertoAposConsumo, opcoesSaldoPositivo } from "./saldoPositivo";
import { avaliarTriagem } from "./triagem";

const HOJE = "2026-01-05";
const base = { G: 2400, pesoTendencia: 90, sexo: "masculino" as const, hoje: HOJE, datasDeslizes: [HOJE] };

describe("SPEC 6.4: deslize", () => {
  it("dívida pequena, tudo verde: recomenda redistribuir", () => {
    const r = opcoesDeslize({ ...base, divida: 1000, D: 500, dataAlvo: "2026-06-08" }, P);
    expect(r.recomendada).toBe("redistribuir");
    expect(r.redistribuir.D).toBeCloseTo(500 + 1000 / 154, 9);
    expect(r.estender.diasExtras).toBe(2);
    expect(r.estender.dataAlvo).toBe("2026-06-10");
  });
  it("deslizes repetidos (2 em 14 dias): recomenda estender", () => {
    const r = opcoesDeslize({ ...base, divida: 1000, D: 500, dataAlvo: "2026-06-08", datasDeslizes: ["2026-01-01", HOJE] }, P);
    expect(r).toMatchObject({ recomendada: "estender", motivo: "deslizes_repetidos" });
  });
  it("deslize anterior fora da janela de 14 dias não conta", () => {
    expect(contarDeslizesRecentes(["2025-12-20", HOJE], HOJE, P)).toBe(1);
    expect(contarDeslizesRecentes(["2025-12-23", HOJE], HOJE, P)).toBe(2);
  });
  it("aumento acima de 150 kcal/dia: recomenda estender", () => {
    const r = opcoesDeslize({ ...base, G: 3000, divida: 10000, D: 500, dataAlvo: "2026-02-24" }, P);
    expect(r.redistribuir.aumentoDiarioKcal).toBeCloseTo(200, 9);
    expect(r.redistribuir.semaforo.cor).toBe("verde");
    expect(r).toMatchObject({ recomendada: "estender", motivo: "aumento_acima_do_limite" });
  });
  it("redistribuir levaria ao amarelo: recomenda estender", () => {
    const r = opcoesDeslize({ ...base, G: 3000, divida: 15000, D: 500, dataAlvo: "2026-02-24" }, P);
    expect(r.redistribuir.semaforo.cor).toBe("amarelo");
    expect(r).toMatchObject({ recomendada: "estender", motivo: "redistribuir_levaria_ao_amarelo" });
  });
  it("redistribuir levaria ao vermelho: opção B bloqueada", () => {
    const r = opcoesDeslize({ ...base, G: 3000, divida: 30000, D: 500, dataAlvo: "2026-02-24" }, P);
    expect(r.redistribuir).toMatchObject({ bloqueada: true, motivoBloqueio: "levaria_ao_vermelho" });
    expect(r).toMatchObject({ recomendada: "estender", motivo: "redistribuir_bloqueado" });
  });
  it("já no amarelo: recomenda estender", () => {
    const r = opcoesDeslize({ ...base, pesoTendencia: 60, divida: 500, D: 500, dataAlvo: "2026-06-08" }, P);
    expect(r.estender.semaforo.cor).toBe("amarelo");
    expect(r).toMatchObject({ recomendada: "estender", motivo: "ja_no_amarelo" });
  });
  it("meta atual já no vermelho: nenhuma recomendação automática", () => {
    const r = opcoesDeslize({ ...base, divida: 500, D: 900, dataAlvo: "2026-06-08" }, P);
    expect(r).toMatchObject({ recomendada: null, motivo: "meta_atual_no_vermelho" });
  });
  it("sem dias restantes: B bloqueada", () => {
    const r = opcoesDeslize({ ...base, divida: 500, D: 500, dataAlvo: HOJE }, P);
    expect(r.redistribuir).toMatchObject({ bloqueada: true, motivoBloqueio: "sem_dias_restantes" });
    expect(r.recomendada).toBe("estender");
  });
});

describe("SPEC 6.5: saldo positivo", () => {
  it("exemplo da spec: 1.000 kcal com D 500 → 2 dias; usar 300 kcal → 1,4 dia", () => {
    const r = opcoesSaldoPositivo({ saldo: 1000, D: 500 }, P);
    expect(r.padrao).toBe("manter");
    expect(r.manter.diasMaisPerto).toBeCloseTo(2, 9);
    expect(r.usarMargem.maximoConsumoKcal).toBeCloseTo(500, 9);
    expect(diasMaisPertoAposConsumo({ saldo: 1000, D: 500, consumoKcal: 300 }, P)).toBeCloseTo(1.4, 9);
  });
  it("não deixa consumir mais que 50% do saldo", () => {
    expect(() => diasMaisPertoAposConsumo({ saldo: 1000, D: 500, consumoKcal: 501 }, P)).toThrow(
      expect.objectContaining({ codigo: "CONSUMO_ACIMA_DO_LIMITE" }),
    );
  });
});

describe("SPEC 3.6: triagem de saúde", () => {
  const ok = { idade: 30, gravidezOuAmamentacao: false, historicoTranstornoAlimentar: false, condicaoQueExigeAcompanhamento: false };
  it("adulto sem restrições: liberado", () => expect(avaliarTriagem(ok, P)).toEqual({ liberado: true, motivos: [] }));
  it("menor de 18 anos: bloqueado", () => expect(avaliarTriagem({ ...ok, idade: 17 }, P).motivos).toEqual(["menor_de_idade"]));
  it("gravidez, transtorno alimentar e condição de saúde: bloqueado", () => {
    const r = avaliarTriagem({ idade: 30, gravidezOuAmamentacao: true, historicoTranstornoAlimentar: true, condicaoQueExigeAcompanhamento: true }, P);
    expect(r.liberado).toBe(false);
    expect(r.motivos).toHaveLength(3);
  });
});

describe("SPEC 0.6: configuração", () => {
  it("todos os parâmetros têm valor e fonte", () => {
    expect(() => carregarParametros()).not.toThrow();
  });
  it("parâmetro sem valor (pendente) impede o motor de iniciar", () => {
    expect(() =>
      carregarParametros({ versao: "x", parametros: { tef: { valor: null, fonte: "SPEC", status: "pendente" } } }),
    ).toThrow(expect.objectContaining({ codigo: "PARAMETRO_INVALIDO" }));
  });
  it("parâmetro sem fonte é recusado", () => {
    expect(() =>
      carregarParametros({ versao: "x", parametros: { tef: { valor: 0.1, fonte: "", status: "x" } } }),
    ).toThrow(expect.objectContaining({ codigo: "PARAMETRO_INVALIDO" }));
  });
  it("catálogo com código repetido é recusado", () => {
    const item = { codigo: "07030", nome: "a", met: 1 };
    expect(() => carregarCatalogo({ fonte: "f", versaoFonte: "v", rotina: [item, item], atividades: [], perguntasRotina: { sono: "07030", tarefas: "07030", trabalhos: [], deslocamentos: [] }, cardio: { origem: "", tipos: [] } })).toThrow(
      expect.objectContaining({ codigo: "CATALOGO_INVALIDO" }),
    );
  });
  it("decisão 122: cardio com código fora das atividades é recusado", () => {
    const C = carregarCatalogo();
    expect(() => carregarCatalogo({ ...C, cardio: { origem: "", tipos: [{ nome: "x", opcoes: [{ codigo: "99999", rotulo: "x" }] }] } })).toThrow(
      expect.objectContaining({ codigo: "CATALOGO_INVALIDO" }),
    );
    expect(C.cardio.tipos.length).toBeGreaterThan(5);
    // Escada (pedido de 01/12/2026): máquina e escada comum, códigos do Compendium 2024.
    expect(C.cardio.tipos.find((t) => t.nome.startsWith("Escada"))?.opcoes.map((o) => o.codigo)).toEqual(["02065", "17133", "17131", "17134"]);
  });
});
