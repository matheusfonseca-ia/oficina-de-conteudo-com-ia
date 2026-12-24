// A small PNG made by hand: `cor(x, y)` → [r, g, b].
import zlib from 'node:zlib';
export function fazerPNG(largura, altura, cor, { filtro = 0 } = {}) {
  const linhas = [];
  let antes = Buffer.alloc(largura * 3);
  for (let y = 0; y < altura; y++) {
    const crua = Buffer.alloc(largura * 3); for (let x = 0; x < largura; x++) crua.set(cor(x, y), x * 3);
    const sai = Buffer.alloc(largura * 3 + 1); sai[0] = filtro;
    for (let i = 0; i < crua.length; i++) {
      const a = i >= 3 ? crua[i - 3] : 0, b = antes[i], c = i >= 3 ? antes[i - 3] : 0, p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      sai[i + 1] = crua[i] - [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filtro];
    }
    linhas.push(sai); antes = crua;
  }
  const pedaco = (tipo, dados) => { const t = Buffer.concat([Buffer.from(tipo), dados]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(dados.length); c.writeUInt32BE(zlib.crc32(t)); return Buffer.concat([n, t, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(largura, 0); ihdr.writeUInt32BE(altura, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pedaco('IHDR', ihdr), pedaco('IDAT', zlib.deflateSync(Buffer.concat(linhas))), pedaco('IEND', Buffer.alloc(0))]);
}
