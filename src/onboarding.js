// The first conversation with the boss: mandatory, one screen at a time, over the scene (the camera is on him).
// No way out before the end; closing the browser in the middle keeps the answers (this browser's storage).
import { api } from './api.js';
import { validarPerfil } from '../lib/perfil.mjs';
import { segurarSegundoClique } from './cliques.js';
import { ETAPAS, TELAS, preencher, lerRespostas, mostrarProdutos, editorDePastas, lerPastas } from './perfil-form.js';
import { $, esc } from './util.js';

const CHAVE = 'ofc-onboarding';
const guardado = () => { try { return JSON.parse(localStorage.getItem(CHAVE)); } catch { return null; } };
const guardar = v => { try { if (v) localStorage.setItem(CHAVE, JSON.stringify(v)); else localStorage.removeItem(CHAVE); } catch { /* storage blocked: only the "continue later" is lost */ } };

// A second click never answers the screen that has just arrived (`data-passo`, as in src/guia.js).
export const iniciarOnboarding = () => segurarSegundoClique($('#onboarding'));
// Resolves when the profile and the folders are saved. soPastas: the questions were already answered in another visit.
export async function abrirOnboarding(ESC, { soPastas = false } = {}) {
  const { perfil } = await api.get('/api/cerebro');
  const antes = soPastas ? null : guardado();
  document.body.classList.add('palco'); ESC.travar(true);
  const caixa = $('#onboarding'), form = $('#onb-form'), telas = $('#onb-telas'), erro = $('#onb-erro'), btn = $('#onb-seguir'), voltar = $('#onb-voltar');
  caixa.hidden = false;
  telas.innerHTML = TELAS.map(t => `<section class="tela"><h2>${esc(t.titulo)}</h2><p class="dica">${esc(t.dica)}</p>${t.html}</section>`).join('')
    + '<section class="tela"><h2>Suas pastas de conteúdo</h2><p class="dica" id="onb-pastas-dica"></p><div id="onb-pastas"></div></section>';
  preencher(telas, antes?.dados || perfil);
  ESC.apresentar('cerebro');
  const secoes = [...telas.children], ULTIMA = TELAS.length;
  let atual = 0, ocupado = false;

  const mostrar = i => {
    atual = Math.max(0, Math.min(ULTIMA, i));
    secoes.forEach((s, j) => s.classList.toggle('atual', j === atual));
    const etapa = atual === ULTIMA ? ETAPAS.length - 1 : TELAS[atual].etapa;
    $('#onb-etapas').innerHTML = ETAPAS.map((n, j) => `<li class="${j < etapa ? 'feita' : j === etapa ? 'aqui' : ''}"${j === etapa ? ' aria-current="step"' : ''}>${esc(n)}</li>`).join('');
    $('#onb-barra').style.width = Math.round((atual / ULTIMA) * 100) + '%';
    voltar.style.visibility = atual && !(soPastas && atual === ULTIMA) ? 'visible' : 'hidden';
    btn.textContent = atual === ULTIMA ? 'Conhecer a Oficina' : 'Continuar'; btn.dataset.passo = voltar.dataset.passo = atual;
    erro.textContent = ''; telas.scrollTop = 0;
    (secoes[atual].querySelector('input[type=radio]:checked') || secoes[atual].querySelector('textarea, input'))?.focus({ preventScroll: true });
  };
  const travar = (sim, texto) => { ocupado = sim; btn.disabled = voltar.disabled = sim; if (sim) btn.textContent = texto; };

  // The boss thinks of the folders (up to a minute and a half; without the AI three default ones come).
  async function pedirPastas() {
    const dica = $('#onb-pastas-dica'), el = $('#onb-pastas');
    mostrar(ULTIMA); el.innerHTML = '<div class="pensando"><i></i><i></i><i></i></div>';
    dica.textContent = 'Estou lendo o que você me contou pra sugerir as pastas. Leva alguns segundos.';
    travar(true, 'Pensando…');
    try {
      const r = await api.post('/api/pastas/sugerir');
      dica.textContent = r.aviso || 'Cada ideia da Pesquisa cai numa destas. Mude, tire ou crie: dá pra mexer depois.';
      editorDePastas(el, r.pastas);
    } catch (e) { erro.textContent = e.message; el.innerHTML = '<button type="button" id="onb-de-novo">Tentar de novo</button>'; $('#onb-de-novo').onclick = () => pedirPastas(); travar(false); btn.disabled = true; btn.textContent = 'Conhecer a Oficina'; return; }
    travar(false); btn.textContent = 'Conhecer a Oficina';
  }

  const fim = new Promise(pronto => {
    async function seguir() {
      if (ocupado) return;
      erro.textContent = '';
      if (atual === ULTIMA) {
        travar(true, 'Salvando…');
        try { await api.post('/api/pastas', { pastas: lerPastas($('#onb-pastas')) }); guardar(null); travar(false); pronto(); }
        catch (e) { travar(false); btn.textContent = 'Conhecer a Oficina'; erro.textContent = e.message; }
        return;
      }
      const dados = lerRespostas(telas);
      let falta = null; try { validarPerfil(dados); } catch (e) { falta = e; }
      // The rules run in the order of the screens: an error of a later screen means this one is fine.
      if (falta && TELAS[atual].campos.includes(falta.campo)) { erro.textContent = falta.message; const c = telas.querySelector(`[name="${falta.campo}"]`); (c || secoes[atual].querySelector('input, textarea'))?.focus(); return; }
      if (atual < ULTIMA - 1) { mostrar(atual + 1); guardar({ dados, tela: atual }); return; }
      if (falta) return mostrar(TELAS.findIndex(t => t.campos.includes(falta.campo)));
      travar(true, 'Salvando…');
      try { await api.post('/api/cerebro', dados); } catch (e) { travar(false); btn.textContent = 'Continuar'; erro.textContent = e.message; return; }
      dispatchEvent(new Event('perfil-salvo')); travar(false); await pedirPastas();
    }
    form.onsubmit = e => { e.preventDefault(); seguir(); };
    voltar.onclick = () => { if (!ocupado) mostrar(atual - 1); };
    // Enter goes on (Shift+Enter still breaks a line in the bigger answers). In the folders it does nothing: only the button ends the talk.
    form.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('textarea, input')) { e.preventDefault(); if (!e.target.closest('#onb-pastas')) seguir(); } };
    form.oninput = form.onchange = () => { mostrarProdutos(telas); erro.textContent = ''; if (atual < ULTIMA) guardar({ dados: lerRespostas(telas), tela: atual }); };
  });

  if (soPastas) await pedirPastas(); else mostrar(Math.min(antes?.tela || 0, ULTIMA - 1));
  await fim;
  caixa.hidden = true;
}
