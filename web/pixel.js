// Ícones em pixel (8 x 8) do visual 8-bit (decisão 91): moeda para calorias, coxinha de frango para proteína,
// haltere para treino, bandeira para a meta, balança para o peso, calendário para a semana, prato para refeição, pão para
// carboidrato e abacate para gordura.
// Só enfeite: os números continuam no texto ao lado.
import { html } from "./ui.js";

const CORES = {
  k: "#2b1d12", // contorno
  y: "#f2b233", Y: "#ffe08a", // moeda
  b: "#c9792e", B: "#e9a04f", w: "#f4ede0", // frango e osso
  g: "#9aa3ad", G: "#5f6873", // haltere
  r: "#e5484d", p: "#c9ccd1", // bandeira e mastro
  s: "#dfe3e8", n: "#e5484d", // balança: corpo e ponteiro
  c: "#e5484d", d: "#f4ede0", e: "#7a7f87", // calendário
  o: "#f4ede0", f: "#9aa3ad", // prato e talher
  A: "#e5484d", v: "#5fbf6a", // maçã e folha
  W: "#4aa3df", L: "#bfe3fa", // gota de água
  T: "#b9722f", t: "#f3d9a4", // pão: casca e miolo
  V: "#3f7d3a", u: "#b8d86b", M: "#8a5a2b", // abacate: casca, polpa e caroço
};

const DESENHOS = {
  moeda: ["..kkkk..", ".kyyyyk.", "kyYYyyyk", "kyYyyyyk", "kyYyyyyk", "kyyyyyyk", ".kyyyyk.", "..kkkk.."],
  frango: ["...kkkk.", "..kBBBbk", ".kBBbbbk", ".kBbbbbk", "..kbbbk.", ".wwkkk..", "ww......", ".w......"],
  haltere: ["........", "GG....GG", "gG....Gg", "gGggggGg", "gG....Gg", "GG....GG", "........", "........"],
  bandeira: ["prrrr...", "prrrrrr.", "prrrrrrr", "prrrr...", "p.......", "p.......", "p.......", "pp......"],
  balanca: ["........", ".ssssss.", "ssnssss.", "sssnssss", "ssssssss", "ssssssss", ".ssssss.", "........"],
  calendario: [".c....c.", "cccccccc", "dddddddd", "dededed.", "dddddddd", "dedeeded", "dddddddd", "........"],
  prato: ["f.......", "f.oooo..", "foooooo.", "ooo..ooo", "ooo..ooo", "foooooo.", "f.oooo..", "f......."],
  maca: ["....vv..", "....k...", "..kkkkk.", ".kAAAAAk", "kAAAAAAk", "kAAAAAAk", ".kAAAAk.", "..kkkk.."],
  pao: ["..kkkk..", ".kTTTTk.", "kTttttTk", "kTttttTk", "kTttttTk", "kTttttTk", "kTTTTTTk", ".kkkkkk."],
  abacate: ["...kk...", "..kVVk..", ".kVuuVk.", ".kuuuuk.", "kVuMMuVk", "kVuMMuVk", ".kVuuVk.", "..kkkk.."],
  agua: ["...kk...", "..kWWk..", ".kWWWWk.", "kWLWWWWk", "kWLWWWWk", "kWWWWWWk", ".kWWWWk.", "..kkkk.."],
};

/** Ícone em pixel como HTML (já seguro: não tem texto de quem usa o app). */
export function icone(nome, tamanho = 16) {
  const linhas = DESENHOS[nome];
  if (!linhas) return "";
  let r = "";
  linhas.forEach((l, y) => [...l].forEach((c, x) => {
    if (CORES[c]) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${CORES[c]}"/>`;
  }));
  const svg = `<svg class="icone-pixel" width="${tamanho}" height="${tamanho}" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`;
  return html([svg]);
}
