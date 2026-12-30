// The numbers of one post next to the ones of the posts before it. Pure: the page (src/analise.js) bundles it. Only what was read counts, and
// only like with like: the same kind of content and the same mark (48 hours never against 7 days). With fewer than MINIMO posts before, there is
// nothing to compare with, and nothing is said.
import { ehCarrossel } from './ficha.mjs';

export const MINIMO = 3, DESTAQUE = 1.5, NO_GRAFICO = 8;
const numero = n => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null);
const quando = (v, l) => Date.parse(v.publicacao?.publicadoEm ?? l.em ?? '');
// A number that some network still owes would be smaller than it is.
const lido = (l, campo) => (l.naoAchou || Object.values(l.numeros?.aindaNao || {}).some(campos => campos.includes(campo)) ? null : numero(l.numeros?.total?.[campo]));
// → the values of `campo` in the posts before this one, from the oldest to the newest.
export function anteriores(videos, v, l, campo) {
  const ate = quando(v, l); if (!Number.isFinite(ate)) return [];
  return videos.filter(o => o.id !== v.id && ehCarrossel(o) === ehCarrossel(v)).map(o => { const d = o.analise?.leituras?.find(x => x.marco === l.marco); return d && { em: quando(o, d), n: lido(d, campo) }; })
    .filter(o => o && o.n !== null && o.em < ate).sort((a, b) => a.em - b.em).map(o => o.n);
}
// → { linha: [n…] with this one at the end, media, vezes } or null.
export function comparar(videos, v, l, campo) {
  const n = lido(l, campo), antes = anteriores(videos, v, l, campo); if (n === null || antes.length < MINIMO) return null;
  const media = antes.reduce((s, x) => s + x, 0) / antes.length;
  return { linha: [...antes, n].slice(-NO_GRAFICO), quantos: antes.length, media, vezes: media > 0 ? n / media : null };
}
// The strip on top: by the views, and only when it did really better. Rounded down: 1.98 is not "2x".
export function acimaDaMedia(videos, v, l) {
  const c = comparar(videos, v, l, 'visualizacoes'); return c?.vezes >= DESTAQUE ? { ...c, vezes: Math.floor(c.vezes * 10 + 1e-9) / 10 } : null;
}
