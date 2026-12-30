// What a robot does while there is nothing to do: the poses of src/builders.js, one after the other. Pure: the same time gives the same pose.
// Each one goes through them in its own order and at its own pace, so the five never move together.
const FOLGA = [['read', 9000], ['sip', 6500], ['glance', 3200], ['phone', 9500], ['read', 6000], ['stretch', 4200], ['sip', 7000], ['spin', 3400]];
const PASSO = 3; // how far each one starts from the one before: no two of the five on the same line
export function poseDeFolga(i, agora) {
  const lista = FOLGA.map((_, j) => FOLGA[(j + i * PASSO) % FOLGA.length]), ritmo = 1 + i * 0.11, volta = lista.reduce((s, [, d]) => s + d, 0) * ritmo;
  let t = agora % volta;
  for (const [pose, d] of lista) { const dura = d * ritmo; if (t < dura) return { pose, parte: t / dura }; t -= dura; }
  return { pose: 'read', parte: 0 };
}
// The turn of the chair, from 0 to a whole one, slow at the two ends.
export const giroDaCadeira = parte => { const t = Math.max(0, Math.min(1, parte)); return t * t * (3 - 2 * t) * Math.PI * 2; };
