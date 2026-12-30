// Two short sounds, off until the person turns them on: something got ready, and something started to wait for them. They are made here, note
// by note: no file, nothing from the internet. The choice is kept on the computer (`som`, lib/inicio.mjs) and comes with the page.
import { api } from './api.js';
import { $, avisar } from './util.js';

// [Hz, when it starts, how long it lasts] in seconds
export const NOTAS = { pronto: [[523.25, 0, 0.22], [659.25, 0.09, 0.22], [783.99, 0.18, 0.24], [1046.5, 0.27, 0.55]], espera: [[783.99, 0, 0.18], [1174.66, 0.13, 0.4]] };
const VOLUME = 0.13, DESCANSO = 1200; // ms: two things at the same time are one sound
let contexto = null, ultimo = -Infinity;
const ligado = () => document.body.classList.contains('com-som');
// The browser only lets a page make a sound after a click or a key in it. Before that nothing is kept for later.
const acordar = () => { if (!ligado() || !window.AudioContext) return; contexto ||= new AudioContext(); if (contexto.state === 'suspended') contexto.resume().catch(() => {}); };
export function tocar(qual) {
  if (!ligado() || contexto?.state !== 'running' || performance.now() - ultimo < DESCANSO) return false;
  ultimo = performance.now(); const agora = contexto.currentTime + 0.01;
  for (const [hz, quando, dura] of NOTAS[qual]) {
    const nota = contexto.createOscillator(), volume = contexto.createGain(), de = agora + quando; nota.type = 'triangle'; nota.frequency.value = hz;
    volume.gain.setValueAtTime(0, de); volume.gain.linearRampToValueAtTime(VOLUME, de + 0.012); volume.gain.exponentialRampToValueAtTime(0.0008, de + dura);
    nota.connect(volume).connect(contexto.destination); nota.onended = () => { nota.disconnect(); volume.disconnect(); }; nota.start(de); nota.stop(de + dura + 0.02);
  }
  return true;
}
export function iniciarSons() {
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, acordar, true);
  let guardando = Promise.resolve(); // one at a time: the last click is the one that stays
  $('#ver-som').addEventListener('click', async () => {
    const liga = !ligado(); document.body.classList.toggle('com-som', liga);
    guardando = guardando.then(() => api.post('/api/som', { som: liga })).catch(() => avisar('Não consegui guardar a escolha dos sons. Ela volta como estava quando você abrir de novo.'));
    if (!liga) return; acordar(); await contexto?.resume().catch(() => {}); ultimo = -Infinity; tocar('pronto'); // so she hears what she turned on
  });
}
