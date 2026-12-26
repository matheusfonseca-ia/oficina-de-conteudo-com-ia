// One click, one decision: the screen changes by itself under the mouse, and the second click of a double click lands on whatever showed up
// there. The time is the one of the click, not of when a busy page got to it.
const PRESSA = 600;
// Which button is this one, for who is clicking: the same after it is drawn again, and another one when it does something else or belongs to
// something else (the next network, another idea). An arrow stays the same one, wherever it leads now: that is its `data-foco`.
function oQueDecide(b) {
  if (!b) return null;
  const { foco, ...faz } = b.dataset;
  return JSON.stringify([foco ?? faz, foco || Object.keys(faz).length ? '' : b.id || b.textContent, b.closest('[data-id]')?.dataset.id]);
}
let ultimoClique = 0; // when
let rajada = null; // clicks in a row on the same point: what the first one decided, if it was on something to press, and the window it was in
// What is pressed, and not read or written in. The scene is one: a click on it opens a room.
const CAMPOS = 'input, textarea, select, [contenteditable]', CONTROLES = 'button, a, summary, label, canvas';
export const noControle = alvo => !alvo.closest?.(CAMPOS) && !!alvo.closest?.(CONTROLES);
// The rest of a burst whose first click closed a window: it was meant for what was there, and not for the scene, the column or the window under it.
export const sobraDaRajada = (r, { timeStamp, clientX, clientY }) => !!r?.janela && timeStamp - r.quando < PRESSA && Math.hypot(clientX - r.x, clientY - r.y) < 12 && !r.janela.checkVisibility();
// For who does not wait for the click (the scene opens a room when the button of the mouse goes up).
export const sobrouDaJanela = e => sobraDaRajada(rajada, e);
const JANELAS = '.janela, #sala, #modal, .palco-caixa';
if (typeof document !== 'undefined') document.addEventListener('click', e => {
  const sobrou = !!e.detail && sobrouDaJanela(e), quando = ultimoClique = e.timeStamp, segue = rajada && quando - rajada.quando < PRESSA && Math.hypot(e.clientX - rajada.x, e.clientY - rajada.y) < 12;
  if (e.detail) rajada = { quando, desde: segue ? rajada.desde : quando, x: e.clientX, y: e.clientY, em: segue ? rajada.em : oQueDecide(e.target.closest?.('button')), controle: segue ? rajada.controle : noControle(e.target), janela: segue ? rajada.janela : e.target.closest?.(JANELAS), segue }; else rajada = null; // the keyboard
  if (sobrou) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
// The second click of a burst that began on a button, or that finds one now, takes neither the cursor nor what is selected: the first one may have opened
// a field, and what is being typed there goes on there instead of on whatever is under the mouse now. What is there to read is chosen as in any page.
export function perdeOLugar({ detail, target }, ativo, r = rajada) {
  if (detail < 2) return false;
  const campo = target.closest?.(CAMPOS); // a field that has just opened under the mouse keeps the cursor where it is
  return campo ? !!r?.controle && campo === ativo : !!r?.controle || noControle(target);
}
if (typeof document !== 'undefined') document.addEventListener('mousedown', e => { if (perdeOLugar(e, document.activeElement)) e.preventDefault(); }, true);
// The wheel in between brought the other button there on purpose.
if (typeof document !== 'undefined') document.addEventListener('wheel', () => { rajada = null; }, { capture: true, passive: true });
// The click being handled comes right after another one on the same point.
export const segueNoMesmoPonto = () => !!rajada?.segue;
// `b`: the button under the second click, or null.
export const cliqueSemQuerer = b => segueNoMesmoPonto() && rajada.em !== oQueDecide(b);
// A click on the back of a window that also began there: a selection of text that ends out of the box does not close what she is writing in.
let apertou = null; if (typeof document !== 'undefined') document.addEventListener('pointerdown', e => { apertou = e.target; }, true);
export const cliqueNoFundo = (e, el) => e.target === el && apertou === el;
// A window that opened, or that asks something else now: the clicks that began before it were not an answer to it, not even on the button that stands in the same place.
const abriu = new WeakMap(); export const acabouDeAbrir = el => abriu.set(el, performance.now());
const deAntes = el => segueNoMesmoPonto() && rajada.desde < (abriu.get(el) ?? 0);
// Holds, in all of `el`, the second click that got to another button. The arrows, the numbers and any button clicked fast go on answering.
export const segurarSegundoClique = el => el.addEventListener('click', e => { const b = e.target.closest('button'); if (b && (cliqueSemQuerer(b) || deAntes(el))) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
// A reading of the state may change what is under the mouse right before the click gets there: for a moment after that, what was
// clicked is not what the person saw. `mudou()`: something was redrawn by itself. `cedo()`: the click being handled came too soon.
export function telaQueMuda() { let em = -Infinity; return { mudou() { em = performance.now(); }, cedo: () => ultimoClique - em < PRESSA }; }
