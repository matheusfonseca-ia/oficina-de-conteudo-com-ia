// The sections of the panel: Conteúdos (key: videos), Ideias, Roteiros, Edição, Postagem and Análise. One at a time; the counts say where something waits.
import { $ } from './util.js';

const SECOES = ['videos', 'ideias', 'roteiros', 'edicao', 'postagem', 'analise'];
let atual = 'videos';
const ouvintes = [];
export const secaoAtual = () => atual;
export const aoMudarSecao = f => ouvintes.push(f);
export function mostrarSecao(secao) {
  if (!SECOES.includes(secao)) return;
  atual = secao;
  for (const b of document.querySelectorAll('#secoes button')) { const sim = b.dataset.secao === secao; b.classList.toggle('ativa', sim); b.setAttribute('aria-selected', String(sim)); }
  for (const s of SECOES) $(`#sec-${s}`).hidden = s !== secao;
  $('#painel').scrollTop = 0;
  ouvintes.forEach(f => f(secao));
}
export function contarSecoes(contas) {
  for (const s of SECOES) { const el = $(`#secoes [data-secao="${s}"] .conta`), n = contas[s] || 0; el.textContent = n; el.hidden = !n; }
}
export function iniciarSecoes() {
  $('#secoes').addEventListener('click', e => { const b = e.target.closest('button[data-secao]'); if (b) mostrarSecao(b.dataset.secao); });
}
