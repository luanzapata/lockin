/**
 * Alimentos da TBCA (decisão 117): Tabela Brasileira de Composição de Alimentos, da USP (FoRC). Entra só o que a TACO
 * e o IBGE não têm: tilápia, peixes regionais (tambaqui, pirarucu, linguado, abadejo) e pratos japoneses (hot roll,
 * uramaki, Califórnia, temaki, guioza, yakisoba). Os valores por 100 g e o código de cada item ficam em
 * `config/tbca.json`, para conferir no site. As medidas caseiras (peça de sushi, filé de peixe) são as do IBGE.
 */
import TBCA_JSON from "../config/tbca.json";
import type { MedidaCaseira } from "../engine/config";
import type { AlimentoTaco } from "./taco";

interface MedidaTbca { singular: string; plural: string; gramas: number; ref: string }

export interface ItemTbca {
  id: number;
  codigo: string;
  nome: string;
  kcal: number;
  proteinaG: number;
  lipidiosG: number;
  carboidratoG: number;
  fibraG: number;
  medida?: MedidaTbca;
  apelidos?: string[];
}

export interface ArquivoTbca { fonte: string; criterio: string; itens: ItemTbca[] }

export const CATEGORIA_TBCA = "TBCA (USP)";
/** Faixa de ids da TBCA: acima da TACO (1 a 597) e do IBGE (até cerca de 850 milhões), abaixo das marcas (990 milhões). */
export const PRIMEIRO_ID_TBCA = 980_000_000;

const ok = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Confere o arquivo: fonte, ids únicos na faixa, código da TBCA e valores possíveis por 100 g. */
export function validarTbca(a: ArquivoTbca): ArquivoTbca {
  if (!a.fonte?.trim()) throw new Error("config/tbca.json: falta a fonte.");
  const ids = new Set<number>();
  for (const i of a.itens) {
    const onde = `config/tbca.json (${i.nome ?? i.id})`;
    if (!Number.isInteger(i.id) || i.id <= PRIMEIRO_ID_TBCA || i.id >= 990_000_000) throw new Error(`${onde}: id fora da faixa da TBCA.`);
    if (ids.has(i.id)) throw new Error(`${onde}: id repetido.`);
    ids.add(i.id);
    if (!/^BRC\d{4}[A-Z]$/.test(i.codigo ?? "")) throw new Error(`${onde}: falta o código da TBCA.`);
    if (![i.kcal, i.proteinaG, i.lipidiosG, i.carboidratoG, i.fibraG].every(ok)) throw new Error(`${onde}: valores incompletos.`);
    if (i.proteinaG + i.lipidiosG + i.carboidratoG > 100) throw new Error(`${onde}: os macros passam de 100 g.`);
    if (i.medida && !(i.medida.gramas > 0 && i.medida.ref)) throw new Error(`${onde}: medida caseira sem gramas ou sem fonte.`);
  }
  return a;
}

export const TBCA = validarTbca(TBCA_JSON as ArquivoTbca);

/** Os itens no formato da TACO (já estão por 100 g). */
export function alimentosDaTbca(a: ArquivoTbca = TBCA): AlimentoTaco[] {
  return a.itens.map((i) => ({
    id: i.id, nome: i.nome, categoria: CATEGORIA_TBCA, kcal: i.kcal, proteinaG: i.proteinaG, lipidiosG: i.lipidiosG,
    carboidratoG: i.carboidratoG, fibraG: i.fibraG, ...(i.apelidos?.length ? { apelidos: i.apelidos } : {}),
  }));
}

/** Peça de sushi e filé de peixe como medida caseira (IBGE). */
export function medidasDaTbca(a: ArquivoTbca = TBCA): Record<string, MedidaCaseira> {
  return Object.fromEntries(
    a.itens.filter((i) => i.medida).map((i) => [
      String(i.id),
      { singular: i.medida!.singular, plural: i.medida!.plural, gramas: i.medida!.gramas, passo: i.medida!.singular === "peça" ? 1 : 0.5, referencia: i.medida!.ref },
    ]),
  );
}
