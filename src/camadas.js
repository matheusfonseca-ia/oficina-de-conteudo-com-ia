// What is on top: every window is a layer. One Esc closes only the top one, Tab goes around inside it, and whoever had the
// focus before gets it back. The guide and the onboarding are not layers ("palco" has its own keys).
import { emOutraParte, oMesmo, quemE } from './util.js';

const camadas = [], anteriores = new Map(); // id -> who had the focus before it opened

// `neutro`: where the keyboard waits when what had it is gone, a selector of the window. An Enter that comes again there may not lose what was
// typed nor do anything else: Fechar, when closing keeps everything; without it, the box of the window, that no key acts on.
// `fechar: null`: the window waits for an answer, Esc does nothing. `ordem` matches the z-index of the page.
export const registrarCamada = camada => camadas.push(camada);
// The highest `ordem`; a tie goes to the last registered (the later one in the page, which paints on top).
export function escolherDeCima(lista) {
  let de = null;
  for (const c of lista) if (c.aberta() && (!de || c.ordem >= de.ordem)) de = c;
  return de;
}
export const camadaDeCima = () => escolherDeCima(camadas);
const elementoDe = id => camadas.find(c => c.id === id)?.el();

const focaveis = el => [...el.querySelectorAll('a[href], button, input, textarea, select, summary, iframe, video[controls], [tabindex]')]
  .filter(c => !c.disabled && c.tabIndex >= 0 && c.checkVisibility({ visibilityProperty: true })
    && !(c.type === 'radio' && !c.checked && el.querySelector(`input[name="${c.name}"]:checked`)));

const naTela = c => !!c?.isConnected && c !== document.body && c.checkVisibility({ visibilityProperty: true });

function neutroDe(c) {
  if (c.id === 'sala') return focaveis(c.el())[0];
  const alvo = c.el().querySelector(c.neutro || '.caixa'); if (alvo.tabIndex < 0) alvo.tabIndex = -1; // on purpose: now it can have the focus, still out of the Tab
  return alvo;
}

// Who opened, and how to find the same button again after a repaint. Whoever asks the server before opening the window takes it first: until
// the answer comes the button may be drawn again.
export const lembrar = quem => ({ quem, como: quemE(quem) });
// The opener, or whatever stands in its place now (in the same part of the page first).
const achar = ({ quem, como }) => [quem, oMesmo(document, como), emOutraParte(como, naTela)].filter(naTela);

// Right after the window shows up. A window with a better first field focuses it afterwards. `quem`: the opener, for who
// disables its button before the window shows up (a disabled button loses the focus), or what lembrar() said about it.
export function aoAbrir(id, quem = document.activeElement) {
  const el = elementoDe(id); if (!el) return;
  for (const v of document.querySelectorAll('video')) if (!el.contains(v)) v.pause(); // what is under it is not being watched
  if (!anteriores.has(id)) anteriores.set(id, quem?.como === undefined ? lembrar(quem) : quem);
  // Under another window, the focus stays up there.
  if (camadaDeCima()?.id === id && !el.contains(document.activeElement)) focaveis(el)[0]?.focus({ preventScroll: true });
}
export function aoFechar(id) {
  const meu = anteriores.get(id); if (!meu) return;
  const el = elementoDe(id), topo = camadaDeCima()?.id; anteriores.delete(id);
  // Another window may have saved something of this one, or the one now on top something that is gone (the button of a
  // notice): both go back to where this one came from.
  for (const [outro, dele] of anteriores) if (el.contains(dele.quem) || (outro === topo && !achar(dele).length)) anteriores.set(outro, meu);
  let provisorio = null;
  const voltar = vezes => {
    if (anteriores.has(id)) return; // open again already: the focus is its own business now
    const cima = camadaDeCima()?.el(), agora = document.activeElement;
    const solto = !agora || agora === document.body || el.contains(agora) || agora === provisorio;
    if (!solto && (!cima || cima.contains(agora))) return; // something else already took the focus
    if (el.contains(agora)) agora.blur();
    const achados = achar(meu).filter(c => !cima || cima.contains(c)), alvo = achados.find(c => !c.disabled);
    if (alvo) return void alvo.focus({ preventScroll: true });
    if (cima && !cima.contains(document.activeElement)) { provisorio = neutroDe(camadaDeCima()); provisorio?.focus({ preventScroll: true }); }
    if (achados.length && vezes) setTimeout(voltar, 100, vezes - 1); // still disabled: whoever asked enables it soon
  };
  voltar(100);
}


// ---- the focus inside the window on top (the rooms have their own rules: acolherFoco in src/cartoes.js) ----
// A repaint, or a button that is turned off, would leave the keyboard nowhere: it goes on from the same button or, when there is none any
// more, from the neutral place of the window (neutroDe). `desligado`: the same one is off for good. Otherwise it is only working, and comes back soon.
let comFoco = null;
export function cuidarDoFoco(desligado = false) {
  const c = camadaDeCima(), agora = document.activeElement; if (!c || c.id === 'sala' || comFoco === null || (agora && agora !== document.body)) return;
  const mesmo = [oMesmo(c.el(), comFoco.quem)].find(naTela);
  if (!mesmo || !mesmo.disabled || desligado) (mesmo && !mesmo.disabled ? mesmo : neutroDe(c))?.focus({ preventScroll: true });
}
// The Esc that leaves the full screen of a player is only for that. It may get here before or after the page is told, and the browser may
// or may not have left by itself.
let cheia = false, saiuDaCheia = -Infinity, vigia = null;
function escDaTelaCheia() {
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return true; }
  return cheia || performance.now() - saiuDaCheia < 500;
}
// The buttons inside a player keep every key to themselves. There, only the browser can tell that Esc was pressed (Chrome and Edge).
function vigiar() {
  vigia = new CloseWatcher();
  vigia.onclose = () => { vigia = null; if (escDaTelaCheia()) vigiar(); else camadaDeCima()?.fechar?.(); };
}
if (typeof window !== 'undefined') {
  addEventListener('pointerdown', () => { comFoco = null; }, true); // a click on nothing takes the focus away on purpose
  addEventListener('focusin', e => {
    comFoco = { quem: quemE(e.target) }; vigia?.destroy(); vigia = null;
    if (e.target.tagName === 'VIDEO' && window.CloseWatcher && camadaDeCima()?.fechar) vigiar();
  }, true);
  document.addEventListener('fullscreenchange', () => { if (cheia && !document.fullscreenElement) saiuDaCheia = performance.now(); cheia = !!document.fullscreenElement; });
}

// Before any other key listener: what a layer handles never reaches the scene.
if (typeof window !== 'undefined') addEventListener('keydown', e => {
  if (e.key !== 'Tab' && (e.key !== 'Escape' || e.isComposing)) return;
  const c = camadaDeCima();
  if (e.key === 'Escape' && escDaTelaCheia()) { e.stopImmediatePropagation(); return; }
  if (c && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); c.fechar?.(); return; }
  const el = c?.el() || document.querySelector('.palco-caixa:not([hidden])'); if (!el || e.key !== 'Tab') return; // the guide and the onboarding hold the Tab too
  const lista = focaveis(el), agora = document.activeElement;
  const naPonta = e.shiftKey ? !lista.some(c => c.compareDocumentPosition(agora) & Node.DOCUMENT_POSITION_FOLLOWING) : agora === lista.at(-1); // going back, from the first or from a neutral place before it
  if (!el.contains(agora) || naPonta) { e.preventDefault(); (e.shiftKey ? lista.at(-1) : lista[0])?.focus(); }
}, true);
