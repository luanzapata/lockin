// Gera os ícones PNG do app para o celular (decisão 105), desenhando o mesmo logo de web/icone.svg:
// fundo vermelho, cabeça (círculo) e corpo (trapézio) brancos. Sem pacotes: o PNG é montado com node:zlib.
// Uso: node scripts/gerar-icones.mjs
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const VERMELHO = [0xa3, 0x2d, 0x2d];
const BRANCO = [0xff, 0xff, 0xff];

/** O logo no espaço 52 × 52 do SVG. `cantos`: raio do fundo (0 = quadrado inteiro, para iOS e "maskable"). */
function cor(x, y, cantos) {
  if (cantos > 0) {
    const cx = Math.min(Math.max(x, cantos), 52 - cantos);
    const cy = Math.min(Math.max(y, cantos), 52 - cantos);
    if ((x - cx) ** 2 + (y - cy) ** 2 > cantos ** 2) return null; // fora do fundo arredondado: transparente
  }
  if ((x - 26) ** 2 + (y - 19) ** 2 <= 7.5 ** 2) return BRANCO;
  if (y >= 25 && y <= 41) {
    const t = (y - 25) / 16; // o trapézio abre de 21,5–30,5 (em cima) para 18–34 (embaixo)
    if (x >= 21.5 - 3.5 * t && x <= 30.5 + 3.5 * t) return BRANCO;
  }
  return VERMELHO;
}

/** Desenha com 4 × 4 amostras por pixel (bordas suaves). `escala` < 1 encolhe o logo para a zona segura. */
function desenhar(tamanho, cantos, escala = 1) {
  const px = Buffer.alloc(tamanho * tamanho * 4);
  const N = 4;
  for (let py = 0; py < tamanho; py++) {
    for (let pxx = 0; pxx < tamanho; pxx++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < N; sy++) for (let sx = 0; sx < N; sx++) {
        const u = ((pxx + (sx + 0.5) / N) / tamanho) * 52;
        const v = ((py + (sy + 0.5) / N) / tamanho) * 52;
        // O fundo ocupa tudo; só o desenho branco encolhe para o centro.
        const fundo = cor(u, v, cantos);
        if (!fundo) continue;
        const lu = 26 + (u - 26) / escala, lv = 26 + (v - 26) / escala;
        const c = cor(lu, lv, 0) === BRANCO ? BRANCO : VERMELHO;
        r += c[0]; g += c[1]; b += c[2]; a += 255;
      }
      const amostras = N * N, i = (py * tamanho + pxx) * 4;
      const cobertura = a / 255;
      px[i] = cobertura ? Math.round(r / cobertura) : 0;
      px[i + 1] = cobertura ? Math.round(g / cobertura) : 0;
      px[i + 2] = cobertura ? Math.round(b / cobertura) : 0;
      px[i + 3] = Math.round(a / amostras);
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
writeFileSync(new URL("icone-192.png", pasta), desenhar(192, 14));
writeFileSync(new URL("icone-512.png", pasta), desenhar(512, 14));
// "maskable" (Android recorta em círculo ou gota) e iOS (arredonda sozinho): fundo inteiro, logo na zona segura.
writeFileSync(new URL("icone-maskable-512.png", pasta), desenhar(512, 0, 0.8));
writeFileSync(new URL("icone-apple-180.png", pasta), desenhar(180, 0, 0.9));
console.log("Ícones gerados em web/.");
