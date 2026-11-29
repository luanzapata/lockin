/**
 * Produtos de marca (decisão 110): chocolates e energéticos que a TACO e o IBGE não têm (Bis, KitKat, Monster,
 * Red Bull...). Os números vêm do rótulo de cada embalagem, com a página consultada em `config/marcas.json`.
 * Entram na busca junto com a TACO, convertidos para 100 g, e com a unidade do produto como medida caseira
 * ("2 unidades de Bis"). Nada é calculado aqui além da regra de três do rótulo para 100 g.
 */
import MARCAS_JSON from "../config/marcas.json";
import type { MedidaCaseira } from "../engine/config";
import type { AlimentoTaco } from "./taco";

export interface ProdutoDeMarca {
  id: number;
  nome: string;
  apelidos?: string[];
  /** `ml`: bebida (a tela mostra ml; 1 ml conta como 1 g, como na TACO). */
  medida: { singular: string; plural: string; gramas: number; ml?: boolean };
  rotulo: { porcao: string; porcaoG: number; kcal: number; proteinaG: number; carboidratoG: number; gorduraG: number };
  fonte: string;
}

export interface ArquivoMarcas {
  fonte: string;
  status: string;
  itens: ProdutoDeMarca[];
}

export const CATEGORIA_MARCAS = "Produtos de marca (rótulo)";
/** Faixa de ids dos produtos de marca: acima da TACO (1 a 597) e do IBGE (até cerca de 850 milhões). */
export const PRIMEIRO_ID_MARCA = 990_000_000;

const numeroOk = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Confere o arquivo: ids únicos na faixa, fonte em cada item e um rótulo possível (macros cabem na porção). */
export function validarMarcas(a: ArquivoMarcas): ArquivoMarcas {
  if (!a.fonte?.trim()) throw new Error("config/marcas.json: falta a fonte.");
  const ids = new Set<number>();
  for (const p of a.itens) {
    const onde = `config/marcas.json (${p.nome ?? p.id})`;
    if (!Number.isInteger(p.id) || p.id <= PRIMEIRO_ID_MARCA) throw new Error(`${onde}: id fora da faixa dos produtos de marca.`);
    if (ids.has(p.id)) throw new Error(`${onde}: id repetido.`);
    ids.add(p.id);
    if (!p.nome?.trim() || !p.fonte?.trim()) throw new Error(`${onde}: falta o nome ou a fonte.`);
    const r = p.rotulo;
    if (!r || !(r.porcaoG > 0) || ![r.kcal, r.proteinaG, r.carboidratoG, r.gorduraG].every(numeroOk)) {
      throw new Error(`${onde}: rótulo incompleto.`);
    }
    if (r.proteinaG + r.carboidratoG + r.gorduraG > r.porcaoG) throw new Error(`${onde}: os macros passam do peso da porção.`);
    if (!p.medida?.singular || !p.medida.plural || !(p.medida.gramas > 0)) throw new Error(`${onde}: medida caseira incompleta.`);
  }
  return a;
}

export const MARCAS = validarMarcas(MARCAS_JSON as ArquivoMarcas);

/** Os produtos no formato da TACO (valores por 100 g). */
export function alimentosDeMarca(arquivo: ArquivoMarcas = MARCAS): AlimentoTaco[] {
  return arquivo.itens.map((p) => {
    const por100 = (v: number) => (v * 100) / p.rotulo.porcaoG;
    return {
      id: p.id, nome: p.nome, categoria: CATEGORIA_MARCAS, kcal: por100(p.rotulo.kcal), proteinaG: por100(p.rotulo.proteinaG),
      lipidiosG: por100(p.rotulo.gorduraG), carboidratoG: por100(p.rotulo.carboidratoG), fibraG: null, marca: true,
      ...(p.apelidos?.length ? { apelidos: p.apelidos } : {}),
    };
  });
}

/** A unidade de cada produto como medida caseira ("1 unidade = 6,67 g"). */
export function medidasDeMarca(arquivo: ArquivoMarcas = MARCAS): Record<string, MedidaCaseira> {
  return Object.fromEntries(
    arquivo.itens.map((p) => [
      String(p.id),
      { singular: p.medida.singular, plural: p.medida.plural, gramas: p.medida.gramas, passo: 0.5, ...(p.medida.ml ? { ml: true } : {}), referencia: `${p.nome}: rótulo, porção de ${p.rotulo.porcao}` },
    ]),
  );
}
