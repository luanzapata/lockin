/**
 * Alimentos da própria pessoa (decisão 97): produtos que não estão na TACO nem no IBGE, como o whey. A pessoa copia
 * do rótulo o tamanho da porção e os valores dela (calorias, proteína, carboidrato e gordura). Os números são da
 * pessoa, não do app: o app só converte para 100 g, igual à TACO, e usa nas mesmas contas.
 *
 * Cada alimento entra na base com id negativo (os da TACO e do IBGE são positivos) e com a porção como medida caseira
 * ("1 scoop = 30 g"). Editar cria uma versão nova e desliga a antiga; apagar só desliga. Assim os dias já registrados
 * continuam com os valores de quando foram registrados.
 */
import { ErroMotor } from "../engine/erros";
import type { MedidaCaseira } from "../engine/config";
import { type Banco, agoraIso, transacao } from "../db/conexao";
import type { AlimentoTaco } from "./taco";
import { medidasDeMarca } from "./marcas";
import { medidasDaTbca } from "./tbca";

export const CATEGORIA_PROPRIA = "Seus alimentos";
const NOME_MAXIMO = 60;
const MEDIDA_MAXIMA = 20;

export interface AlimentoProprio {
  id: number;
  nome: string;
  medida: string;
  porcaoG: number;
  kcal: number;
  proteinaG: number;
  carboidratoG: number;
  gorduraG: number;
  ativo: boolean;
}

interface Linha {
  id: number; nome: string; medida: string; porcao_g: number; kcal: number; proteina_g: number; carboidrato_g: number;
  gordura_g: number; ativo: number;
}

const paraAlimento = (l: Linha): AlimentoProprio => ({
  id: l.id, nome: l.nome, medida: l.medida, porcaoG: l.porcao_g, kcal: l.kcal, proteinaG: l.proteina_g,
  carboidratoG: l.carboidrato_g, gorduraG: l.gordura_g, ativo: l.ativo === 1,
});

function invalido(mensagem: string, campo: string): never {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem, { campo });
}

function numero(v: unknown, nome: string, campo: string, positivo = false): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v.replace(",", ".")) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || (positivo && n === 0)) {
    invalido(`Informe ${nome}${positivo ? " (maior que zero)" : " (zero ou mais)"}.`, campo);
  }
  return n;
}

/** Os alimentos da pessoa: só os ativos (para a lista e a busca) ou todos (para as contas dos dias já registrados). */
export function listarAlimentosProprios(db: Banco, usuarioId: number, incluirDesligados = false): AlimentoProprio[] {
  const sql = `SELECT * FROM alimento_proprio WHERE usuario_id = ?${incluirDesligados ? "" : " AND ativo = 1"} ORDER BY nome COLLATE NOCASE, id`;
  return (db.prepare(sql).all(usuarioId) as unknown as Linha[]).map(paraAlimento);
}

/**
 * Cadastra (ou edita, com `id`) um alimento. Confere só o que é impossível no rótulo: proteína, carboidrato e
 * gordura juntos não passam do peso da porção.
 */
export function salvarAlimentoProprio(db: Banco, usuarioId: number, e: Record<string, unknown>): AlimentoProprio {
  const nome = typeof e?.nome === "string" ? e.nome.trim() : "";
  if (!nome) invalido("Dê um nome ao alimento (ex.: Whey da marca X).", "nome");
  if (nome.length > NOME_MAXIMO) invalido(`O nome pode ter até ${NOME_MAXIMO} letras.`, "nome");
  const medida = (typeof e.medida === "string" && e.medida.trim()) || "porção";
  if (medida.length > MEDIDA_MAXIMA) invalido(`O nome da porção pode ter até ${MEDIDA_MAXIMA} letras.`, "medida");
  const porcaoG = numero(e.porcaoG, "o peso da porção em gramas", "porcaoG", true);
  const kcal = numero(e.kcal, "as calorias da porção", "kcal");
  const proteinaG = numero(e.proteinaG, "a proteína da porção em gramas", "proteinaG");
  const carboidratoG = numero(e.carboidratoG, "o carboidrato da porção em gramas", "carboidratoG");
  const gorduraG = numero(e.gorduraG, "a gordura da porção em gramas", "gorduraG");
  if (proteinaG + carboidratoG + gorduraG > porcaoG) {
    invalido("Proteína, carboidrato e gordura juntos não podem passar do peso da porção. Confira o rótulo.", "porcaoG");
  }
  return transacao(db, () => {
    if (e.id !== undefined && e.id !== null) removerAlimentoProprio(db, usuarioId, e.id);
    const r = db.prepare(
      `INSERT INTO alimento_proprio (usuario_id, nome, medida, porcao_g, kcal, proteina_g, carboidrato_g, gordura_g, ativo, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    ).run(usuarioId, nome, medida, porcaoG, kcal, proteinaG, carboidratoG, gorduraG, agoraIso());
    return paraAlimento(db.prepare("SELECT * FROM alimento_proprio WHERE id = ?").get(Number(r.lastInsertRowid)) as unknown as Linha);
  });
}

/** Tira o alimento da lista e da busca (os dias já registrados continuam com ele). */
export function removerAlimentoProprio(db: Banco, usuarioId: number, id: unknown): void {
  const r = db.prepare("UPDATE alimento_proprio SET ativo = 0 WHERE id = ? AND usuario_id = ?").run(id as number, usuarioId);
  if (r.changes === 0) throw new ErroMotor("CODIGO_DESCONHECIDO", "Alimento não encontrado.", { id });
}

/** Id do alimento na base (negativo, para não bater com a TACO nem com o IBGE). */
export const idNaBase = (id: number) => -id;

/** O alimento convertido para 100 g, no mesmo formato da TACO. */
export function comoAlimentoDaBase(a: AlimentoProprio): AlimentoTaco {
  const por100 = (v: number) => (v * 100) / a.porcaoG;
  return {
    id: idNaBase(a.id), nome: a.nome, categoria: CATEGORIA_PROPRIA, kcal: por100(a.kcal), proteinaG: por100(a.proteinaG),
    lipidiosG: por100(a.gorduraG), carboidratoG: por100(a.carboidratoG), fibraG: null, proprio: true, ativo: a.ativo,
  };
}

/**
 * A base de alimentos da pessoa: TACO e IBGE (se instalados) e os alimentos dela, inclusive os desligados (que não
 * aparecem na busca, mas mantêm as contas dos dias em que foram registrados). Null se não houver nada.
 */
export function baseComProprios(db: Banco, usuarioId: number, base: AlimentoTaco[] | null): AlimentoTaco[] | null {
  const proprios = listarAlimentosProprios(db, usuarioId, true).map(comoAlimentoDaBase);
  if (!base) return proprios.length ? proprios : null;
  return proprios.length ? [...base, ...proprios] : base;
}

/** "porção" → "porções", "scoop" → "scoops". */
function plural(medida: string): string {
  if (/ão$/.test(medida)) return medida.replace(/ão$/, "ões");
  if (/[rsz]$/.test(medida)) return `${medida}es`;
  if (/l$/.test(medida)) return medida.replace(/l$/, "is");
  return `${medida}s`;
}

/**
 * As medidas caseiras com a porção de cada alimento da pessoa ("1 scoop = 30 g") e a unidade dos produtos de marca
 * ("1 unidade de Bis = 6,67 g", decisão 110).
 */
export function medidasComProprias(db: Banco, usuarioId: number, medidas: Record<string, MedidaCaseira>): Record<string, MedidaCaseira> {
  const proprios = listarAlimentosProprios(db, usuarioId, true);
  const r = { ...medidas, ...medidasDaTbca(), ...medidasDeMarca() };
  for (const a of proprios) {
    r[String(idNaBase(a.id))] = { singular: a.medida, plural: plural(a.medida), gramas: a.porcaoG, passo: 0.5, referencia: `${a.nome}: rótulo informado por você` };
  }
  return r;
}
