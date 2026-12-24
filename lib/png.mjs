// Reads the PNG of a slide (8 bits, not interlaced: what the browser writes) and says how readable a colour is on it.
import zlib from 'node:zlib';

const ASSINATURA = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CANAIS = { 0: 1, 2: 3, 4: 2, 6: 4 };

export function lerPNG(buffer) {
  if (!buffer?.subarray(0, 8).equals(ASSINATURA)) throw new Error('Esse arquivo não é um PNG.');
  let largura = 0, altura = 0, canais = 0; const idat = [];
  for (let i = 8; i + 8 <= buffer.length;) {
    const n = buffer.readUInt32BE(i), tipo = buffer.toString('latin1', i + 4, i + 8), dados = buffer.subarray(i + 8, i + 8 + n);
    if (tipo === 'IHDR') {
      largura = dados.readUInt32BE(0); altura = dados.readUInt32BE(4); canais = CANAIS[dados[9]];
      if (dados[8] !== 8 || !canais || dados[12]) throw new Error('Esse PNG está num formato que a Oficina não lê.');
    } else if (tipo === 'IDAT') idat.push(dados); else if (tipo === 'IEND') break;
    i += 12 + n;
  }
  const cru = zlib.inflateSync(Buffer.concat(idat)), linha = largura * canais, dados = Buffer.allocUnsafe(linha * altura);
  if (cru.length < (linha + 1) * altura) throw new Error('Esse PNG está incompleto.');
  for (let y = 0; y < altura; y++) {
    const filtro = cru[y * (linha + 1)], de = y * (linha + 1) + 1, para = y * linha;
    for (let i = 0; i < linha; i++) {
      const a = i >= canais ? dados[para + i - canais] : 0, b = y ? dados[para + i - linha] : 0;
      let soma = 0;
      if (filtro === 1) soma = a; else if (filtro === 2) soma = b; else if (filtro === 3) soma = (a + b) >> 1;
      else if (filtro === 4) {
        const c = y && i >= canais ? dados[para + i - linha - canais] : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        soma = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      dados[para + i] = cru[de + i] + soma;
    }
  }
  return { largura, altura, canais, dados };
}

const LINEAR = Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const luz = (r, g, b) => 0.2126 * LINEAR[r] + 0.7152 * LINEAR[g] + 0.0722 * LINEAR[b];
const PASSO = 2, PIOR = 0.05;
export function* pontosDe(png, [x, y, w, h], passo = PASSO) {
  const { largura, altura, canais } = png;
  for (let j = Math.max(0, Math.round(y)); j < Math.min(altura, y + h); j += passo) for (let i = Math.max(0, Math.round(x)); i < Math.min(largura, x + w); i += passo) yield (j * largura + i) * canais;
}
// `cor` = [r, g, b, opacity 0..1]. The 5th worst percentile: a bad patch of the background counts, a loose dot does not.
// null: nothing of that box is inside the picture.
export function contrasteEm(png, caixa, [r, g, b, a = 1]) {
  const { dados, canais } = png, cinza = canais < 3, razoes = [];
  const mistura = (c, f) => Math.round(c * a + f * (1 - a));
  for (const p of pontosDe(png, caixa)) {
    const [fr, fg, fb] = cinza ? [dados[p], dados[p], dados[p]] : [dados[p], dados[p + 1], dados[p + 2]];
    const l1 = luz(mistura(r, fr), mistura(g, fg), mistura(b, fb)), l2 = luz(fr, fg, fb);
    razoes.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
  }
  return razoes.length ? razoes.sort((m, n) => m - n)[Math.floor(razoes.length * PIOR)] : null;
}
// Did anything show up there, from one picture to the other?
export function mudouEm(antes, depois, caixa) {
  if (antes.largura !== depois.largura || antes.canais !== depois.canais) return true;
  for (const p of pontosDe(antes, caixa, 1)) for (let k = 0; k < antes.canais; k++) if (Math.abs(antes.dados[p + k] - depois.dados[p + k]) > 12) return true;
  return false;
}

// A plain picture made here: `cor(x, y)` → [r, g, b].
export function escreverPNG(largura, altura, cor) {
  const linha = largura * 3 + 1, cru = Buffer.alloc(linha * altura);
  for (let y = 0; y < altura; y++) for (let x = 0; x < largura; x++) cru.set(cor(x, y), y * linha + 1 + x * 3);
  const pedaco = (tipo, dados) => { const t = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(dados.length); c.writeUInt32BE(zlib.crc32(t)); return Buffer.concat([n, t, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(largura, 0); ihdr.writeUInt32BE(altura, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([ASSINATURA, pedaco('IHDR', ihdr), pedaco('IDAT', zlib.deflateSync(cru, { level: 1 })), pedaco('IEND', Buffer.alloc(0))]);
}
