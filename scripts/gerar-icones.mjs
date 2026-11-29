// Gera o ícone do app (decisões 105 e 109): a fechadura-pessoa desenhada em pixel, 16 × 16 quadradinhos,
// no fundo azul das janelas do app, com uma sombra escura para baixo e para a direita (jeito de 16-bit).
// Sai daqui o web/icone.svg e os PNG do celular. Sem pacotes: o PNG é montado com node:zlib.
// Uso: node scripts/gerar-icones.mjs
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

// "." fundo, "W" branco, "S" sombra clara (lado direito), "D" sombra escura no fundo.
const DESENHO = [
  "................",
  "................",
  "......WWWW......",
  ".....WWWWWSD....",
  ".....WWWWWSD....",
  ".....WWWWWSD....",
  "......WWWSDD....",
  ".......WSDD.....",
  "......WWWSD.....",
  "......WWWSD.....",
  ".....WWWWWSD....",
  ".....WWWWWSD....",
  "....WWWWWWWSD...",
  "....WWWWWWWSD...",
  ".....DDDDDDDD...",
  "................",
];
const CORES = { ".": "#22339a", W: "#ffffff", S: "#b3bde9", D: "#0b1250" };

/**
 * A grade de quadradinhos. `margem`: quadradinhos de fundo em volta (para o iPhone e o Android, que recortam o
 * ícone). `cantos`: tira os cantos em degrau (o ícone fica "arredondado" em pixel); null = quadradinho sem cor.
 */
function grade(margem, cantos) {
  const lado = 16 + 2 * margem;
  const g = Array.from({ length: lado }, (_, y) =>
    Array.from({ length: lado }, (_, x) => DESENHO[y - margem]?.[x - margem] ?? "."),
  );
  if (cantos) {
    for (const [x, y] of [[0, 0], [1, 0], [0, 1]]) {
      g[y][x] = g[y][lado - 1 - x] = g[lado - 1 - y][x] = g[lado - 1 - y][lado - 1 - x] = null;
    }
  }
  return g;
}

function svg(g) {
  const lado = g.length;
  const rects = [];
  g.forEach((linha, y) =>
    linha.forEach((c, x) => {
      if (c) rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${CORES[c]}"/>`);
    }),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges">\n  <title>lockin</title>\n  ${rects.join("\n  ")}\n</svg>\n`;
}

/** Desenha cada quadradinho como um bloco de pixels, sem suavizar (o pixel fica nítido). */
function desenhar(tamanho, g) {
  const lado = g.length;
  const px = Buffer.alloc(tamanho * tamanho * 4);
  for (let y = 0; y < tamanho; y++) {
    for (let x = 0; x < tamanho; x++) {
      const c = g[Math.floor((y * lado) / tamanho)][Math.floor((x * lado) / tamanho)];
      if (!c) continue;
      const hex = CORES[c];
      const i = (y * tamanho + x) * 4;
      px[i] = parseInt(hex.slice(1, 3), 16);
      px[i + 1] = parseInt(hex.slice(3, 5), 16);
      px[i + 2] = parseInt(hex.slice(5, 7), 16);
      px[i + 3] = 255;
    }
  }
  return png(tamanho, px);
}

const TABELA = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = TABELA[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function bloco(tipo, dados) {
  const t = Buffer.from(tipo, "ascii");
  const tam = Buffer.alloc(4); tam.writeUInt32BE(dados.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, dados])));
  return Buffer.concat([tam, t, dados, crc]);
}
function png(tamanho, rgba) {
  const linhas = Buffer.alloc(tamanho * (tamanho * 4 + 1));
  for (let y = 0; y < tamanho; y++) rgba.copy(linhas, y * (tamanho * 4 + 1) + 1, y * tamanho * 4, (y + 1) * tamanho * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0); ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco("IHDR", ihdr), bloco("IDAT", deflateSync(linhas)), bloco("IEND", Buffer.alloc(0))]);
}

const pasta = new URL("../web/", import.meta.url);
writeFileSync(new URL("icone.svg", pasta), svg(grade(0, true)));
writeFileSync(new URL("icone-192.png", pasta), desenhar(192, grade(0, true)));
writeFileSync(new URL("icone-512.png", pasta), desenhar(512, grade(0, true)));
// "maskable" (Android recorta em círculo ou gota) e iOS (arredonda sozinho): fundo inteiro, desenho na zona segura.
writeFileSync(new URL("icone-maskable-512.png", pasta), desenhar(512, grade(2, false)));
writeFileSync(new URL("icone-apple-180.png", pasta), desenhar(180, grade(1, false)));
console.log("Ícones gerados em web/.");
