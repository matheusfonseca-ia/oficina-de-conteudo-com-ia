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

// Right after the window shows up. A window with a better first field focuses it afterwards.
export function aoAbrir(id) {
  const el = elementoDe(id); if (!el) return;
  if (!anteriores.has(id)) anteriores.set(id, document.activeElement);
  if (!el.contains(document.activeElement)) focaveis(el)[0]?.focus({ preventScroll: true });
}
export function aoFechar(id) {
  if (!anteriores.has(id)) return;
  const antes = anteriores.get(id), el = elementoDe(id); anteriores.delete(id);
  const voltar = () => {
    const agora = document.activeElement;
    if (agora && agora !== document.body && !el.contains(agora)) return; // something else already took the focus
    if (el.contains(agora)) agora.blur();
    if (antes?.isConnected) antes.focus({ preventScroll: true });
  };
  if (antes?.disabled) setTimeout(voltar); else voltar(); // the button that asked is enabled again right after the answer
}

// Before any other key listener: what a layer handles never reaches the scene.
if (typeof window !== 'undefined') addEventListener('keydown', e => {
  if (e.key !== 'Tab' && (e.key !== 'Escape' || e.isComposing)) return;
  const c = camadaDeCima(); if (!c) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); c.fechar?.(); return; }
  const el = c.el(), lista = focaveis(el), agora = document.activeElement;
  if (!el.contains(agora) || agora === (e.shiftKey ? lista[0] : lista.at(-1))) { e.preventDefault(); (e.shiftKey ? lista.at(-1) : lista[0])?.focus(); }
}, true);
