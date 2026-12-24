// The questions of the profile, once: the onboarding shows them screen by screen, the boss window all together.
import { PERSONALIDADES, REFERENCIAS, MAX_REFERENCIAS, MAX_PASTAS } from '../lib/perfil.mjs';
import { esc } from './util.js';

const area = (nome, exemplo, max = 600) => `<textarea name="${nome}" rows="4" maxlength="${max}" placeholder="${esc(exemplo)}"></textarea>`;
const linha = (nome, exemplo, tipo = 'text') => `<input type="${tipo}" name="${nome}" maxlength="200" placeholder="${esc(exemplo)}" autocomplete="off" spellcheck="false">`;
const tres = (nome, exemplos) => exemplos.map((e, i) => `<input type="text" name="${nome}" maxlength="200" placeholder="${esc(e)}" aria-label="${i + 1} de 3" autocomplete="off">`).join('');
const opcao = (nome, valor, titulo, texto = '') => `<label class="opcao"><input type="radio" name="${nome}" value="${valor}"><span><b>${esc(titulo)}</b>${texto ? `<small>${esc(texto)}</small>` : ''}</span></label>`;

export const ETAPAS = ['Você', 'Sua história', 'Referências', 'Produtos', 'Pastas'];
// campos: the answers of the screen, with the names of validarPerfil's `campo`.
export const TELAS = [
  { etapa: 0, campos: ['nome', 'email', 'instagram'], titulo: 'Prazer, eu sou o chefe. E você?', dica: 'O seu nome e o seu e-mail ficam só neste computador.',
    html: `<label>Nome${linha('nome', 'Como você se chama')}</label><label>E-mail${linha('email', 'voce@email.com', 'email')}</label><label>Instagram <small>(opcional)</small>${linha('instagram', '@seuperfil')}</label>` },
  { etapa: 1, campos: ['quem'], titulo: 'Quem é você?', dica: 'O que você faz e o que já viveu nessa área.', html: area('quem', 'Ex.: sou nutricionista há 8 anos e já atendi mais de mil mulheres') },
  { etapa: 1, campos: ['empresa'], titulo: 'O que a sua empresa faz?', dica: 'Se é só você, conte o que você oferece.', html: area('empresa', 'Ex.: consultoria de alimentação pra quem trabalha em escritório') },
  { etapa: 1, campos: ['publico'], titulo: 'Quem é o seu público?', dica: 'Quem assiste, o que busca e o que atrapalha.', html: area('publico', 'Ex.: mulheres de 30 a 45 anos sem tempo pra cozinhar') },
  { etapa: 1, campos: ['porque'], titulo: 'Por que você faz o que faz?', dica: 'O motivo de verdade. É ele que deixa o vídeo com a sua cara.', html: area('porque', 'Ex.: vi minha mãe adoecer por comer mal e quis mudar isso') },
  { etapa: 1, campos: ['fortes'], titulo: 'Quais são os seus 3 pontos fortes?', dica: 'O roteiro vai usar isso a seu favor.', html: `<div class="tres">${tres('fortes', ['Ex.: explico fácil', 'Ex.: tenho muita história', 'Ex.: falo com energia'])}</div>` },
  { etapa: 1, campos: ['fracos'], titulo: 'E os seus 3 pontos fracos?', dica: 'As salas evitam pedir o que é difícil pra você.', html: `<div class="tres">${tres('fracos', ['Ex.: tenho vergonha de dançar', 'Ex.: tenho pouco tempo', 'Ex.: falo rápido demais'])}</div>` },
  { etapa: 1, campos: ['personalidade'], titulo: 'Qual é a sua personalidade?', dica: 'É o tom dos roteiros e das legendas.', html: `<div class="opcoes">${Object.entries(PERSONALIDADES).map(([v, p]) => opcao('personalidade', v, p.nome, p.descricao)).join('')}</div>` },
  { etapa: 2, campos: ['referencias'], titulo: 'Quais são as suas referências?', dica: `Até ${MAX_REFERENCIAS} de cada. Pode deixar em branco o que não tiver.`,
    html: Object.entries(REFERENCIAS).map(([c, r]) => `<fieldset class="refs-linha"><legend>${esc(r.nome)}</legend><small>${esc(r.dica)}</small><div>${Array.from({ length: MAX_REFERENCIAS }, (_, i) => `<input type="text" name="ref-${c}" maxlength="200" placeholder="${i ? '' : esc(r.exemplo)}" aria-label="${esc(r.nome)}, ${i + 1} de ${MAX_REFERENCIAS}" autocomplete="off" spellcheck="false">`).join('')}</div></fieldset>`).join('') },
  { etapa: 3, campos: ['negocio'], titulo: 'O que você vende?', dica: 'Assim as ideias também ajudam a vender.',
    html: `<div class="opcoes lado">${opcao('tem', 'sim', 'Já tenho produto')}${opcao('tem', 'nao', 'Ainda não tenho produto')}</div>
      <div class="so-com-produto"><label>Você tem uma esteira de produtos?${linha('esteira', 'Ex.: e-book, curso e mentoria. Ou: não, só um produto')}</label><label>Qual é o ticket médio?${linha('ticket', 'Ex.: R$ 497')}</label><label>Explique os seus produtos${area('produtos', 'O que é cada um, pra quem é e o que resolve', 1500)}</label></div>` },
];

const campos = (raiz, nome) => [...raiz.querySelectorAll(`[name="${nome}"]`)];
export function mostrarProdutos(raiz) { const b = raiz.querySelector('.so-com-produto'); if (b) b.hidden = !campos(raiz, 'tem').some(r => r.checked && r.value === 'sim'); }
export function preencher(raiz, p) {
  if (p) {
    for (const c of ['nome', 'email', 'instagram', 'quem', 'empresa', 'publico', 'porque']) for (const el of campos(raiz, c)) el.value = p[c] || '';
    for (const c of ['fortes', 'fracos']) campos(raiz, c).forEach((el, i) => { el.value = p[c]?.[i] || ''; });
    for (const c of Object.keys(REFERENCIAS)) campos(raiz, 'ref-' + c).forEach((el, i) => { el.value = p.referencias?.[c]?.[i] || ''; });
    for (const el of campos(raiz, 'personalidade')) el.checked = el.value === p.personalidade;
    for (const el of campos(raiz, 'tem')) el.checked = typeof p.negocio?.tem === 'boolean' && el.value === (p.negocio.tem ? 'sim' : 'nao');
    for (const c of ['esteira', 'ticket', 'produtos']) for (const el of campos(raiz, c)) el.value = p.negocio?.[c] || '';
  }
  mostrarProdutos(raiz);
}
export function lerRespostas(raiz) {
  const um = c => campos(raiz, c)[0]?.value ?? '', varios = c => campos(raiz, c).map(e => e.value), marcado = c => campos(raiz, c).find(e => e.checked)?.value;
  const tem = marcado('tem');
  return { ...Object.fromEntries(['nome', 'email', 'instagram', 'quem', 'empresa', 'publico', 'porque'].map(c => [c, um(c)])), fortes: varios('fortes'), fracos: varios('fracos'), personalidade: marcado('personalidade') || '',
    referencias: Object.fromEntries(Object.keys(REFERENCIAS).map(c => [c, varios('ref-' + c)])),
    negocio: { ...(tem ? { tem: tem === 'sim' } : {}), esteira: um('esteira'), ticket: um('ticket'), produtos: um('produtos') } };
}

// The folder editor: used at the end of the onboarding and in the boss window.
const linhaPasta = p => `<div class="pasta-linha" data-id="${esc(p.id || '')}"><input type="text" class="pasta-nome" maxlength="60" value="${esc(p.nome || '')}" placeholder="Nome da pasta" aria-label="Nome da pasta"><button type="button" data-pasta="tirar" title="Tirar esta pasta" aria-label="Tirar esta pasta">×</button><input type="text" class="pasta-sobre" maxlength="300" value="${esc(p.sobre || '')}" placeholder="O que entra aqui" aria-label="O que entra nesta pasta"></div>`;
export function editorDePastas(el, pastas) {
  el.innerHTML = `<div class="pastas-linhas">${pastas.map(linhaPasta).join('')}</div><button type="button" data-pasta="nova">+ Criar outra pasta</button>`;
  const lista = el.querySelector('.pastas-linhas'), nova = el.querySelector('[data-pasta="nova"]');
  const contar = () => { nova.hidden = lista.children.length >= MAX_PASTAS; };
  el.onclick = e => {
    const b = e.target.closest('[data-pasta]'); if (!b) return;
    let campo;
    if (b.dataset.pasta === 'tirar') { const linha = b.closest('.pasta-linha'); campo = linha.nextElementSibling?.querySelector('input'); linha.remove(); } // never on the × of another: the same key again would take that one too
    else { lista.insertAdjacentHTML('beforeend', linhaPasta({})); campo = lista.lastElementChild.querySelector('input'); }
    contar(); (campo || nova).focus();
  };
  // Enter in a field does nothing, here and in the onboarding: only the button saves.
  el.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault(); };
  contar();
}
export const lerPastas = el => [...el.querySelectorAll('.pasta-linha')].map(l => ({ id: l.dataset.id, nome: l.querySelector('.pasta-nome').value, sobre: l.querySelector('.pasta-sobre').value }));
