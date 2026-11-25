/**
 * Converte a Tabela 1 do IBGE (POF 2008-2009, composição nutricional) em dados/pof.json (decisão 80).
 * Uso: npm run pof
 * Entrada: dados/pof-original/tabela1.txt, o texto do PDF oficial (liv50002.pdf, biblioteca.ibge.gov.br)
 * extraído com `pdftotext -enc UTF-8 -raw liv50002.pdf tabela1.txt`.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CAMINHO_POF, converterPof, FONTE_POF, SELECAO_POF, selecionarPof, idPof } from "../servicos/pof";
import type { BaseTaco } from "../servicos/taco";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const origem = process.argv[2] ?? resolve(raiz, "dados", "pof-original", "tabela1.txt");

if (!existsSync(origem)) {
  console.error(`Texto da tabela não encontrado: ${origem}`);
  console.error("Baixe https://biblioteca.ibge.gov.br/visualizacao/livros/liv50002.pdf e rode: pdftotext -enc UTF-8 -raw liv50002.pdf tabela1.txt");
  process.exit(1);
}

const texto = readFileSync(origem, "utf8");
const base: BaseTaco = {
  fonte: FONTE_POF,
  arquivoOrigem: basename(origem),
  sha256Origem: createHash("sha256").update(texto).digest("hex"),
  // Decisão 84: só os alimentos da seleção (os que a TACO não tem).
  alimentos: selecionarPof(converterPof(texto)),
};
const faltam = SELECAO_POF.itens.filter((i) => !base.alimentos.some((a) => a.id === idPof(i.codigo, i.preparacao ?? 99)));
if (faltam.length) console.warn(`Itens da seleção que não estão na tabela: ${faltam.map((i) => i.codigo).join(", ")}`);
writeFileSync(CAMINHO_POF, JSON.stringify(base));
console.log(`Tabela do IBGE importada: ${base.alimentos.length} alimentos e pratos que a TACO não tem → ${CAMINHO_POF}`);
