// The page's dialogs: a new idea, the boss window (profile, strategy of the month, folders, connections), reading a script full screen,
// and asking which video a recording belongs to.
import { api } from './api.js';
import { validarPerfil } from '../lib/perfil.mjs';
import { comoEditarDeNovo } from '../lib/ficha.mjs';
import { ETAPAS, TELAS, preencher, lerRespostas, mostrarProdutos, editorDePastas, lerPastas } from './perfil-form.js';
import { abrirSala, antesDeAbrirSala } from './janela.js';
import { COMECOU_A_ESCREVER } from './angulos.js';
import { iniciarEstrategia, lerEstrategia } from './estrategia.js';
import { coresDaSala } from './layout.js';
import { registrarCamada, aoAbrir, aoFechar, camadaDeCima } from './camadas.js';
import { cliqueNoFundo, cliqueSemQuerer } from './cliques.js';
import { $, comeco, esc, esquecer, avisar, guardarRascunhos, rascunho } from './util.js';

const abrir = (id, quem) => { $(id).classList.add('aberta'); aoAbrir(id.slice(1), quem); };
const fechar = id => { $(id).classList.remove('aberta'); aoFechar(id.slice(1)); };
const camada = (id, ordem, aoEsc, neutro) => registrarCamada({ id, ordem, neutro, el: () => $('#' + id), aberta: () => $('#' + id).classList.contains('aberta'), fechar: aoEsc });
let desistir = null; // the answer "gave up" of the question that is open
// The boss window: what the open part had when it was drawn. A tab reads everything again, and closing too, so what was changed would be lost without a word.
const LER = { perfil: () => lerRespostas($('#cerebro-perguntas')), pastas: () => lerPastas($('#pastas-editor')) }, abaAberta = () => $('#cerebro .aba.ativa').dataset.aba, agora = () => JSON.stringify(LER[abaAberta()]?.() ?? null);
let comoEstava = null;
const podeSair = () => agora() === comoEstava || confirm('Sair sem salvar?\n\nO que você mudou aqui se perde.');
const sairDoChefe = () => { if (podeSair()) fechar('#cerebro'); };

const chefeEspera = () => { const { convite, pronta, erro } = window.ESC.ultimoEstado?.estrategia || {}; return !!(convite || pronta || erro); };

export const textoDoRoteiro = r => r ? [r.gancho, ...r.desenvolvimento, r.cta].filter(Boolean).join('\n\n') : '';

export function iniciarFormularios() {
  $('#ideia-tema').value = rascunho('ideia-tema'); guardarRascunhos($('#ideia'));
  $('#tenho-ideia').addEventListener('click', () => { abrir('#ideia'); $('#ideia-tema').focus(); });
  $('#ideia-cancelar').addEventListener('click', () => fechar('#ideia'));
  $('#ideia-form').addEventListener('submit', async e => {
    e.preventDefault();
    const tema = $('#ideia-tema').value.trim();
    if (!tema) return alert('Escreva a ideia do vídeo.');
    const btn = $('#ideia-enviar'); btn.disabled = true;
    const pular = $('#ideia-pular').checked;
    // Skipping the research makes the video right away; otherwise the idea goes to the Pesquisa, which brings three.
    try {
      const v = await (pular ? api.post('/api/ideia', { tema, pularPesquisa: true }) : api.post('/api/pesquisas', { texto: tema })); esquecer('ideia-tema'); e.target.reset(); fechar('#ideia');
      if (!pular) return abrirSala('pesquisa', { chave: 'lista' });
      await window.ESC.lerEstado(); abrirSala('roteiro', { item: v.id }); avisar(COMECOU_A_ESCREVER);
    }
    catch (err) { alert(err.message); }
    finally { btn.disabled = false; }
  });

  // Clicking the boss (src/main.js) opens his window, on the strategy when it waits for the person; a room card can ask for the Conexões tab.
  addEventListener('abrir-chefe', e => { if (!$('#cerebro').classList.contains('aberta') || podeSair()) abrirChefe(e.detail?.aba ?? (chefeEspera() ? 'estrategia' : 'perfil'), e.detail?.servico).catch(err => alert(err.message)); });
  $('#cerebro').style.cssText = coresDaSala('cerebro');
  iniciarEstrategia({ sair: () => fechar('#cerebro'), lerTexto: (titulo, texto, quem) => abrirTexto(titulo, texto, { compacto: true, html: true, quem }), irPraPesquisa: () => abrirSala('pesquisa', { chave: 'lista' }) });
  antesDeAbrirSala(() => { if ($('#cerebro').classList.contains('aberta')) sairDoChefe(); return !$('#cerebro').classList.contains('aberta'); });
  for (const b of document.querySelectorAll('#cerebro .aba')) b.addEventListener('click', () => { if (b.dataset.aba !== abaAberta() && podeSair()) abrirChefe(b.dataset.aba).catch(err => alert(err.message)); });
  $('#conexoes-fechar').addEventListener('click', () => fechar('#cerebro'));
  $('#conexoes').addEventListener('click', e => { const b = e.target.closest('[data-con]'); if (b) agirConexao(b); });
  $('#conexoes').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); const b = e.target.closest('.conexao').querySelector('[data-con="conectar"]'); if (!b.disabled) agirConexao(b); } });
  for (const id of ['#cerebro-cancelar', '#pastas-cancelar']) $(id).addEventListener('click', sairDoChefe);
  guardarRascunhos($('#outra-versao'));
  $('#cerebro-blocos').addEventListener('click', e => { const b = e.target.closest('button'); if (b) mostrarBloco(Number(b.dataset.bloco)); });
  $('#cerebro-form').addEventListener('input', () => { mostrarProdutos($('#cerebro-perguntas')); $('#cerebro-erro').textContent = ''; });
  $('#cerebro-form').addEventListener('submit', async e => {
    e.preventDefault();
    const dados = lerRespostas($('#cerebro-perguntas')), btn = $('#cerebro-salvar');
    // What is missing may be in another part: go there.
    try { validarPerfil(dados); } catch (err) { mostrarBloco(TELAS.find(t => t.campos.includes(err.campo))?.etapa ?? 0); $('#cerebro-erro').textContent = err.message; $(`#cerebro-perguntas [name="${err.campo}"]`)?.focus(); return; }
    btn.disabled = true;
    try {
      await api.post('/api/cerebro', dados); fechar('#cerebro'); dispatchEvent(new Event('perfil-salvo'));
      const { atual } = await api.get('/api/estrategia').catch(() => ({})); // the profile is saved already
      avisar(`Perfil salvo. As salas já usam no próximo trabalho.${atual ? ' A estratégia do mês continua valendo mais que ele.' : ''}`);
    }
    catch (err) { $('#cerebro-erro').textContent = err.message; }
    finally { btn.disabled = false; }
  });
  $('#pastas-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#pastas-salvar'); btn.disabled = true; $('#pastas-erro').textContent = '';
    try { await api.post('/api/pastas', { pastas: lerPastas($('#pastas-editor')) }); fechar('#cerebro'); avisar('Pastas salvas.'); }
    catch (err) { $('#pastas-erro').textContent = err.message; }
    finally { btn.disabled = false; }
  });

  $('#leitura-fechar').addEventListener('click', () => fechar('#leitura'));
  $('#leitura-abas').addEventListener('click', e => { const b = e.target.closest('button'); if (b) mostrarLeitura(Number(b.dataset.leitura)); });
  $('#leitura-acao').addEventListener('click', fazerDaLeitura);
  // The arrows change the script from anywhere in the window; the focus follows when it is on the names.
  $('#leitura').addEventListener('keydown', e => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d || leituras.length < 2 || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); const nasAbas = $('#leitura-abas').contains(e.target); mostrarLeitura((naTela + d + leituras.length) % leituras.length);
    if (nasAbas) $('#leitura-abas .ativa').focus();
  });
  // In the order of the page. The question of the destination waits for an answer: only its buttons close it.
  camada('ideia', 60, () => fechar('#ideia'));
  camada('cerebro', 60, sairDoChefe, '[data-painel]:not([hidden])'); // not on a tab, nor on Cancelar
  camada('guardar-estilo', 65, () => desistir?.());
  camada('outra-versao', 65, () => desistir?.());
  camada('leitura', 65, () => fechar('#leitura'), '#leitura-fechar');
  camada('destino', 65, null);
}

// The same questions of the onboarding, all of a part on the screen at once.
async function abrirPerfil() {
  const { perfil } = await api.get('/api/cerebro'), raiz = $('#cerebro-perguntas');
  $('#cerebro-blocos').innerHTML = ETAPAS.slice(0, -1).map((n, i) => `<button type="button" data-bloco="${i}">${esc(n)}</button>`).join('');
  raiz.innerHTML = TELAS.map(t => `<section data-bloco="${t.etapa}"><h2>${esc(t.etapa ? t.titulo : 'Seus dados')}</h2><p class="dica">${esc(t.dica)}</p>${t.html}</section>`).join('');
  preencher(raiz, perfil); $('#cerebro-erro').textContent = '';
  mostrarAba('perfil'); comoEstava = agora(); abrir('#cerebro'); mostrarBloco(0);
}
function mostrarBloco(n) {
  for (const b of document.querySelectorAll('#cerebro-blocos button')) b.classList.toggle('ativa', Number(b.dataset.bloco) === n);
  for (const s of document.querySelectorAll('#cerebro-perguntas section')) s.hidden = Number(s.dataset.bloco) !== n;
  $('#cerebro .caixa').scrollTop = 0;
}
async function abrirPastas() {
  const { pastas } = await api.get('/api/ideias');
  editorDePastas($('#pastas-editor'), pastas); $('#pastas-erro').textContent = '';
  mostrarAba('pastas'); comoEstava = agora(); abrir('#cerebro');
}

// `servico`: the connection a room card asked for (its key field gets the focus).
export async function abrirChefe(aba = 'perfil', servico = null) {
  if (aba === 'perfil') return abrirPerfil();
  if (aba === 'pastas') return abrirPastas();
  // The keyboard begins on the name of the tab: a second Enter there answers nothing.
  if (aba === 'estrategia') { await lerEstrategia(); const ja = $('#cerebro').classList.contains('aberta'); mostrarAba('estrategia'); comoEstava = agora(); abrir('#cerebro'); if (!ja && camadaDeCima().id === 'cerebro') $('#cerebro .aba.ativa').focus({ preventScroll: true }); return; }
  mostrarAba('conexoes'); comoEstava = agora(); abrir('#cerebro');
  pintarConexoes((await api.estado()).conexoes || {});
  const campos = [...document.querySelectorAll('#conexoes .desligada:not([hidden]) input')];
  (campos.find(i => i.closest('.conexao').dataset.servico === servico) || campos[0])?.focus();
}

function mostrarAba(aba) {
  for (const b of document.querySelectorAll('#cerebro .aba')) b.classList.toggle('ativa', b.dataset.aba === aba);
  for (const p of document.querySelectorAll('#cerebro [data-painel]')) p.hidden = p.dataset.painel !== aba;
  $('#conexoes-erro').textContent = '';
}

function pintarConexoes(conexoes) {
  for (const c of document.querySelectorAll('#conexoes .conexao')) {
    const ligada = !!conexoes[c.dataset.servico];
    c.querySelector('.ligada').hidden = !ligada; c.querySelector('.desligada').hidden = ligada;
    if (ligada) c.querySelector('input').value = '';
  }
}

async function agirConexao(btn) {
  const c = btn.closest('.conexao'), servico = c.dataset.servico;
  btn.disabled = true; $('#conexoes-erro').textContent = '';
  try {
    const r = btn.dataset.con === 'conectar'
      ? await api.post('/api/conexoes', { servico, chave: c.querySelector('input').value })
      : await api.del(`/api/conexoes/${encodeURIComponent(servico)}`);
    pintarConexoes(r.conexoes);
  } catch (e) { $('#conexoes-erro').textContent = e.message; }
  finally { btn.disabled = false; }
}

// A small window that ends with an answer: `resposta()` reads the fields, Cancelar and Esc answer undefined.
function perguntar(id, resposta, quem) {
  return new Promise(resolve => {
    const el = $(id), fim = valor => { el.onsubmit = el.onclick = desistir = null; fechar(id); resolve(valor); };
    desistir = () => fim(undefined);
    el.onsubmit = e => { e.preventDefault(); const r = resposta(e.submitter); if (r !== undefined) fim(r); };
    el.onclick = e => { if (cliqueNoFundo(e, el) || e.target.closest('[data-cancelar]')) fim(undefined); };
    abrir(id, quem);
  });
}
// The name of the style that is being kept. '' = the Oficina gives one; undefined = gave up.
export function nomearEstilo(v, quem) {
  $('#estilo-nome').value = ''; $('#estilo-titulo').textContent = v.estiloSalvo ? 'Atualizar o estilo guardado' : 'Guardar este estilo de edição';
  $('#estilo-explica').textContent = v.estiloSalvo ? 'O estilo que saiu deste vídeo passa a ser como ele está agora. Deixe o nome em branco pra manter o que já tem.' : 'O formato, o visual, a música e os ajustes deste vídeo ficam guardados na sala Edição, pra usar nos próximos.';
  const r = perguntar('#guardar-estilo', () => $('#estilo-nome').value.trim(), quem); $('#estilo-nome').focus(); return r;
}
// "Editar de novo": one change on what exists, or another way from the recording. → { modo, texto } | undefined
// What was written stays with the video (`rascunhoDaVersao`) until it is sent, whatever closes the window.
export const rascunhoDaVersao = id => `versao-${id}`;
export function pedirOutraVersao(v, quem) {
  const como = comoEditarDeNovo(v), texto = $('#versao-texto'), aviso = $('#versao-aviso'); texto.dataset.rascunho = rascunhoDaVersao(v.id); texto.value = como.ajuste ? '' : rascunho(rascunhoDaVersao(v.id)); aviso.textContent = como.ajuste || '';
  $('#versao-ajuste').hidden = v.etapa === 'aprovacao-video'; texto.disabled = $('#versao-pedir').disabled = !!como.ajuste; $('#versao-refazer').disabled = !!como.refazer;
  $('#versao-fica').textContent = v.etapa === 'aprovacao-video' ? 'A tentativa de agora vai pra Cancelados.' : 'O vídeo de agora, a legenda e os números dele continuam em Prontos.';
  const r = perguntar('#outra-versao', botao => {
    if (botao?.id === 'versao-refazer') return { modo: 'refazer' };
    if (texto.value.trim()) return { modo: 'ajuste', texto: texto.value.trim() };
    aviso.textContent = 'Escreva o que mudar.'; texto.focus();
  }, quem);
  (como.ajuste ? $('#versao-refazer') : texto).focus(); return r;
}
export function abrirLeitura(roteiro) { abrirTexto(roteiro?.titulo || 'Roteiro', textoDoRoteiro(roteiro)); }

// The same reading screen for any text (the weekly summary is smaller, so a long text fits).
// `html`: `texto` is a piece of page, already escaped (a card).
export function abrirTexto(titulo, texto, { compacto = false, html = false, quem } = {}) {
  leituras = []; $('#leitura-abas').hidden = $('#leitura-acao').hidden = true; for (const a of ['role', 'aria-labelledby']) $('#leitura-texto').removeAttribute(a);
  $('#leitura-titulo').textContent = titulo;
  $('#leitura-texto')[html ? 'innerHTML' : 'textContent'] = texto;
  $('#leitura-texto').classList.toggle('compacto', compacto);
  abrir('#leitura', quem);
}

// The same screen with several scripts, a tab for each: [{ nome, roteiro, acao }]. `aberta`: the place of the one to begin with. `acao`: { texto, fazer }, a
// button about that script, which closes the window when it is done.
let leituras = [], naTela = 0;
export function abrirLeituras(titulo, lista, aberta = 0) {
  abrirTexto(comeco(titulo), ''); leituras = lista;
  $('#leitura-abas').hidden = false; $('#leitura-abas').innerHTML = lista.map((l, i) => `<button type="button" class="aba" role="tab" id="leitura-aba-${i}" data-leitura="${i}" aria-controls="leitura-texto">${esc(l.nome)}</button>`).join('');
  $('#leitura-texto').setAttribute('role', 'tabpanel'); mostrarLeitura(aberta);
}
function mostrarLeitura(n) {
  naTela = n; const { roteiro, acao } = leituras[n], texto = $('#leitura-texto');
  for (const [i, b] of [...$('#leitura-abas').children].entries()) { b.classList.toggle('ativa', i === n); b.setAttribute('aria-selected', i === n); b.tabIndex = i === n ? 0 : -1; }
  texto.setAttribute('aria-labelledby', `leitura-aba-${n}`); texto.textContent = textoDoRoteiro(roteiro); texto.scrollTop = 0;
  $('#leitura-acao').hidden = !acao; $('#leitura-acao').textContent = acao?.texto ?? '';
}
async function fazerDaLeitura(e) {
  const b = e.currentTarget; if (cliqueSemQuerer(b)) return; // the second click of who opened the window
  b.disabled = true;
  try { await leituras[naTela].acao.fazer(); fechar('#leitura'); } catch (err) { avisar(err.message); } finally { b.disabled = false; }
}

// Resolve com o id do vídeo escolhido, null (vídeo novo) ou undefined (cancelou). `esperando`: esperamGravacao, em lib/esperando.mjs.
export function escolherDestino(arquivo, esperando) {
  return new Promise(resolve => {
    $('#destino-arquivo').textContent = arquivo.name;
    const lista = $('#destino-lista'); lista.innerHTML = '';
    const opcao = (texto, valor, { sobre = '', forte = false, espera = false } = {}) => {
      const b = document.createElement('button'); b.type = 'button'; b.innerHTML = sobre ? `<b>${esc(texto)}</b><small>${esc(sobre)}</small>` : esc(texto); b.disabled = espera; if (forte) b.className = 'forte';
      b.addEventListener('click', () => { fechar('#destino'); resolve(valor); }); lista.append(b);
    };
    for (const v of esperando) opcao(comeco(v.tema || v.id), v.id, v.escrevendo ? { sobre: v.erro ? 'Abra ele na sala Roteiro pra resolver.' : 'Espere os outros roteiros ficarem prontos', espera: true } : { sobre: v.roteiro ? `Roteiro: ${comeco(v.roteiro.titulo)}` : '', forte: true });
    opcao('É um vídeo novo', null);
    opcao('Cancelar', undefined);
    abrir('#destino');
  });
}
