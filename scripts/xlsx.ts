/**
 * Leitor mínimo de planilhas .xlsx, sem pacotes extras: abre o zip com o zlib do Node e lê as células.
 * Suficiente para a tabela TACO (texto e números); ignora fórmulas, estilos e datas.
 */
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

/** Arquivos de dentro de um .zip (formato do .xlsx). */
export function lerZip(dados: Buffer): Map<string, Buffer> {
  // Fim do diretório central: assinatura 0x06054b50, procurada de trás para frente.
  let fim = -1;
  for (let i = dados.length - 22; i >= Math.max(0, dados.length - 22 - 65535); i--) {
    if (dados.readUInt32LE(i) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new Error("Arquivo não parece um .xlsx (zip inválido).");
  const total = dados.readUInt16LE(fim + 10);
  let p = dados.readUInt32LE(fim + 16);
  const arquivos = new Map<string, Buffer>();
  for (let n = 0; n < total; n++) {
    if (dados.readUInt32LE(p) !== 0x02014b50) throw new Error("Zip corrompido.");
    const metodo = dados.readUInt16LE(p + 10);
    const tamanhoComprimido = dados.readUInt32LE(p + 20);
    const tamNome = dados.readUInt16LE(p + 28);
    const tamExtra = dados.readUInt16LE(p + 30);
    const tamComentario = dados.readUInt16LE(p + 32);
    const local = dados.readUInt32LE(p + 42);
    const nome = dados.toString("utf8", p + 46, p + 46 + tamNome);
    const inicio = local + 30 + dados.readUInt16LE(local + 26) + dados.readUInt16LE(local + 28);
    const bruto = dados.subarray(inicio, inicio + tamanhoComprimido);
    if (metodo === 0) arquivos.set(nome, Buffer.from(bruto));
    else if (metodo === 8) arquivos.set(nome, inflateRawSync(bruto));
    else throw new Error(`Compressão não suportada no zip: ${metodo}.`);
    p += 46 + tamNome + tamExtra + tamComentario;
  }
  return arquivos;
}

function decodificarXml(t: string): string {
  return t
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

function textos(xml: string): string {
  return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decodificarXml(m[1]!)).join("");
}

function coluna(ref: string): number {
  let n = 0;
  for (const c of ref.match(/^[A-Z]+/)![0]) n = n * 26 + c.charCodeAt(0) - 64;
  return n - 1;
}

export interface Aba {
  nome: string;
  /** Linhas não vazias; cada célula é texto ("" quando vazia). */
  linhas: string[][];
}

export function lerXlsx(caminho: string): Aba[] {
  const z = lerZip(readFileSync(caminho));
  const ler = (n: string) => {
    const b = z.get(n);
    if (!b) throw new Error(`Parte ausente no .xlsx: ${n}`);
    return b.toString("utf8");
  };
  const compartilhados = z.has("xl/sharedStrings.xml")
    ? [...ler("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1]!))
    : [];
  const rels = new Map([...ler("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
    const id = /\bId="([^"]+)"/.exec(m[0])![1]!;
    const alvo = /\bTarget="([^"]+)"/.exec(m[0])![1]!;
    return [id, alvo.startsWith("/") ? alvo.slice(1) : `xl/${alvo}`];
  }));
  return [...ler("xl/workbook.xml").matchAll(/<sheet\b[^>]*>/g)].map((m) => {
    const nome = decodificarXml(/\bname="([^"]*)"/.exec(m[0])![1]!);
    const rid = /\br:id="([^"]+)"/.exec(m[0])![1]!;
    const xml = ler(rels.get(rid)!);
    const linhas: string[][] = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const celulas: string[] = [];
      for (const c of r[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1]!;
        const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
        if (!ref || c[2] === undefined) continue;
        const tipo = /\bt="([^"]+)"/.exec(attrs)?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2])?.[1];
        let texto: string;
        if (tipo === "inlineStr") texto = textos(c[2]);
        else if (v === undefined) continue;
        else if (tipo === "s") texto = compartilhados[Number(v)] ?? "";
        else texto = decodificarXml(v);
        celulas[coluna(ref)] = texto;
      }
      if (celulas.length) linhas.push(Array.from(celulas, (x) => x ?? ""));
    }
    return { nome, linhas };
  });
}
