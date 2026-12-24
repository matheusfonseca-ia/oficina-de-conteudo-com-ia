// The text of a finished video, for a carousel: what is said in the final cut, or the next best thing. An AI or an older version wrote these
// files, so any of them may be missing, empty, broken or absurd: then the next one is tried, and nothing here throws.
import fs from 'node:fs';
import path from 'node:path';
import { roteiroEmTexto } from './runner-roteiro.mjs';

const MAIOR = 20 * 1024 * 1024; // hours of speech, word by word, are far below this
const limpo = t => t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
// A title alone is not a text; a \0 is a file in another encoding.
const comFala = t => (/\p{L}/u.test(t.replace(/^\s*#.*$/gm, '')) && !t.includes('\0') ? t : null);
const daLista = bruto => { const l = JSON.parse(limpo(bruto)); return Array.isArray(l) ? comFala(l.map(x => (typeof x?.text === 'string' ? x.text : '')).join(' ').replace(/\s+/g, ' ').trim()) : null; };
const emTexto = bruto => comFala(limpo(bruto));
// From the best one to the worst. Without files: the script is in the ficha.
const FONTES = [
  { de: 'transcricao', arquivos: ['transcricao.md'], ler: emTexto },
  { de: 'bruto', arquivos: ['work/transcript.json', 'work/wh/transcript.json'], ler: daLista },
  { de: 'roteiro' },
  { de: 'resumo', arquivos: ['resumo.md'], ler: emTexto, minimo: 4 },
];
function doRoteiro(r) { return r?.gancho && Array.isArray(r.desenvolvimento) && r.desenvolvimento.length ? roteiroEmTexto(r).trim() : null; }

function dentroDe(pasta, arquivo) {
  const real = fs.realpathSync(arquivo), rel = path.relative(fs.realpathSync(pasta), real);
  return rel && rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel) ? real : null; // a link may lead out of the folder of the video
}
const olhar = arquivo => { try { const s = fs.statSync(arquivo); return s.isFile() && s.size > 0 && s.size <= MAIOR ? s : null; } catch { return null; } };
const vistos = new Map(); // file → { quando, tamanho, vale }: whether it had a text, for as long as it does not change
function ler(pasta, arquivo, comoLer) {
  const s = olhar(arquivo); if (!s) return null;
  let bruto; try { const real = dentroDe(pasta, arquivo); bruto = real && fs.readFileSync(real, 'utf8'); } catch { return null; } // held by another program: not remembered, so it is tried again
  let texto = null; try { texto = bruto && comoLer(bruto); } catch {}
  vistos.set(arquivo, { quando: s.mtimeMs, tamanho: s.size, vale: !!texto }); return texto;
}
function temTexto(pasta, arquivo, comoLer) {
  const s = olhar(arquivo), v = s && vistos.get(arquivo); if (!s) return false;
  return v && v.quando === s.mtimeMs && v.tamanho === s.size ? v.vale : !!ler(pasta, arquivo, comoLer);
}
const caminhos = (pastaVideo, arquivos) => arquivos.map(a => path.join(pastaVideo, 'edit', a));

// → { de, texto, minimo } or null. `minimo`: how few slides it can fill.
export function materialDoVideo({ pastaVideo, ficha }) {
  for (const { de, arquivos, ler: comoLer, minimo = 6 } of FONTES) {
    let texto = arquivos ? null : doRoteiro(ficha.roteiro);
    for (const a of caminhos(pastaVideo, arquivos || [])) texto ||= ler(pastaVideo, a, comoLer);
    if (texto) return { de, texto, minimo };
  }
  return null;
}
// The same question without the text, cheap enough for every lap of the page: a file is only read again after it changes.
export const temMaterial = ({ pastaVideo, ficha }) => FONTES.some(({ arquivos, ler: comoLer }) => (arquivos ? caminhos(pastaVideo, arquivos).some(a => temTexto(pastaVideo, a, comoLer)) : !!doRoteiro(ficha.roteiro)));
