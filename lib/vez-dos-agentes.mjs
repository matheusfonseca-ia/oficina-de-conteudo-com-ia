// How many agents may run at once on this computer, all rooms together (config.json, `agentesJuntos`): on a small server a handful of them takes all the memory. Without the
// setting nobody waits, and nothing here is in the way.
// The place is held only while the program of the agent runs, never by whoever calls it: a carousel gives it back between two calls, so no work waits for a place while it
// holds another one.
const filas = new Map(); // data folder → its line
const ORDEM = ['frente', 'normal', 'fundo']; // she is stopped in front of the screen; she asked for it; the clock asked for it

function filaDe({ dados, agentesJuntos }) {
  if (!filas.has(dados)) filas.set(dados, { rodando: 0, espera: [] });
  return Object.assign(filas.get(dados), { max: agentesJuntos });
}
function chamar(fila) {
  while (fila.rodando < fila.max && fila.espera.length) {
    const i = ORDEM.map(o => fila.espera.findIndex(x => x.ordem === o)).find(n => n >= 0), [x] = fila.espera.splice(i, 1);
    fila.rodando++; x.entrar();
  }
}
// Runs `fn` when its turn comes. `signal` takes it out of the line; `aoEsperar(true | false)`: it started, or stopped, waiting (never called when there is a place).
export function comVez(config, fn, { signal, ordem = 'normal', aoEsperar = () => {} } = {}) {
  if (!config?.agentesJuntos) return fn();
  if (signal?.aborted) return Promise.reject(signal.reason); const fila = filaDe(config);
  return new Promise((ok, falha) => {
    let esperou = false;
    const x = { ordem, signal, entrar() {
      signal?.removeEventListener('abort', sair); if (esperou) aoEsperar(false);
      Promise.resolve().then(fn).finally(() => { fila.rodando--; chamar(fila); }).then(ok, falha);
    } };
    const sair = () => { fila.espera = fila.espera.filter(y => y !== x); falha(signal.reason); };
    signal?.addEventListener('abort', sair, { once: true }); fila.espera.push(x); chamar(fila); if (fila.espera.includes(x)) { esperou = true; aoEsperar(true); }
  });
}
// Whether the work of this `signal` is in the line now: each job of the rooms has one of its own, and hands it to every agent it calls.
export const esperandoVez = (config, signal) => !!config?.agentesJuntos && !!signal && filaDe(config).espera.some(x => x.signal === signal);
// For the `rev` of who has jobs on the page: it changes when one of them enters or leaves the line. '' without the setting.
export const marcaDaVez = (config, sinais) => (config?.agentesJuntos ? `-${[...sinais].map(s => (esperandoVez(config, s) ? 0 : 1)).join('')}` : '');
