// What is on top: every window is a layer. One Esc closes only the top one, Tab goes around inside it, and whoever had the
// focus before gets it back. The guide and the onboarding are not layers ("palco" has its own keys).
const camadas = [], anteriores = new Map(); // id -> who had the focus before it opened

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

// Who opened, and how to find the same button again after a repaint.
function lembrar(quem) {
  const de = nome => quem?.getAttribute?.(nome), igual = nome => `[${nome}="${CSS.escape(de(nome))}"]`;
  const dono = quem?.closest?.('[data-id]')?.dataset.id;
  const seletor = de('data-foco') ? igual('data-foco') : de('data-acao') && dono ? `[data-id="${CSS.escape(dono)}"] ${igual('data-acao')}`
    : de('data-acao-lista') ? igual('data-acao-lista') : quem?.id ? `#${CSS.escape(quem.id)}` : null;
  return { quem, seletor, raiz: quem?.parentElement?.closest('[id]')?.id };
}
// The opener, or whatever stands in its place now (the one in the same part of the page first).
function achar({ quem, seletor, raiz }) {
  const fora = c => (raiz && c.closest(`#${CSS.escape(raiz)}`) ? 0 : 1);
  return [quem, ...(seletor ? [...document.querySelectorAll(seletor)].sort((a, b) => fora(a) - fora(b)) : [])].filter(naTela);
}

// Right after the window shows up. A window with a better first field focuses it afterwards. `quem`: the opener, for who
// disables its button before the window shows up (a disabled button loses the focus).
export function aoAbrir(id, quem = document.activeElement) {
  const el = elementoDe(id); if (!el) return;
  for (const v of document.querySelectorAll('video')) if (!el.contains(v)) v.pause(); // what is under it is not being watched
  if (!anteriores.has(id)) anteriores.set(id, lembrar(quem));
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
    const cima = camadaDeCima()?.el(), agora = document.activeElement;
    const solto = !agora || agora === document.body || el.contains(agora) || agora === provisorio;
    if (!solto && (!cima || cima.contains(agora))) return; // something else already took the focus
    if (el.contains(agora)) agora.blur();
    const achados = achar(meu).filter(c => !cima || cima.contains(c)), alvo = achados.find(c => !c.disabled);
    if (alvo) return void alvo.focus({ preventScroll: true });
    if (cima && !cima.contains(document.activeElement)) { provisorio = focaveis(cima)[0]; provisorio?.focus({ preventScroll: true }); }
    if (achados.length && vezes) setTimeout(voltar, 100, vezes - 1); // still disabled: whoever asked enables it soon
  };
  voltar(100);
}

// Before any other key listener: what a layer handles never reaches the scene.
if (typeof window !== 'undefined') addEventListener('keydown', e => {
  if (e.key !== 'Tab' && (e.key !== 'Escape' || e.isComposing)) return;
  const c = camadaDeCima(); if (!c) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); c.fechar?.(); return; }
  const el = c.el(), lista = focaveis(el), agora = document.activeElement;
  if (!el.contains(agora) || agora === (e.shiftKey ? lista[0] : lista.at(-1))) { e.preventDefault(); (e.shiftKey ? lista.at(-1) : lista[0])?.focus(); }
}, true);
