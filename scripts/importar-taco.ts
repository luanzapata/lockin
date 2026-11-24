/**
 * Converte a planilha oficial da TACO (dados/taco-original/Taco-4a-Edicao.xlsx) em dados/taco.json.
 * Uso: npm run taco
 * A planilha vem de https://nepa.unicamp.br/publicacoes/tabela-taco-excel/ (baixada uma vez, à mão ou pelo Claude).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CAMINHO_TACO, converterTaco, FONTE_TACO, type BaseTaco } from "../servicos/taco";
import { lerXlsx } from "./xlsx";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const origem = process.argv[2] ?? resolve(raiz, "dados", "taco-original", "Taco-4a-Edicao.xlsx");

if (!existsSync(origem)) {
  console.error(`Planilha não encontrada: ${origem}`);
  console.error("Baixe em https://nepa.unicamp.br/publicacoes/tabela-taco-excel/ e salve nessa pasta.");
  process.exit(1);
}

const aba = lerXlsx(origem).find((a) => /^CMVCol/i.test(a.nome));
if (!aba) throw new Error('Aba principal da TACO ("CMVCol taco3") não encontrada.');

const base: BaseTaco = {
  fonte: FONTE_TACO,
  arquivoOrigem: basename(origem),
  sha256Origem: createHash("sha256").update(readFileSync(origem)).digest("hex"),
  alimentos: converterTaco(aba.linhas),
};
writeFileSync(CAMINHO_TACO, JSON.stringify(base));
const categorias = new Set(base.alimentos.map((a) => a.categoria)).size;
console.log(`TACO importada: ${base.alimentos.length} alimentos em ${categorias} categorias → ${CAMINHO_TACO}`);
