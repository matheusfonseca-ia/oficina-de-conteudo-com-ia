// The tab Conexões of the boss: signing in to Zernio with a button, the networks connected there, and the key of Post for Me for who already uses it. The page
// never sees a key: only whether each service is on, the name of the account and its networks.
import { api } from './api.js';
import { loginAcabou } from '../lib/esperando.mjs';
import { camadaDeCima, cuidarDoFoco, lembrar } from './camadas.js';
import { segurarSegundoClique } from './cliques.js';
import { conferir } from './conferir.js';
import { linkDoZernio, rotuloConta } from './publicar.js';
import { $, avisar, esc, pintar, plural } from './util.js';

// ---- the card of Zernio ----
const GRATIS = 'No Zernio, duas redes são grátis. A terceira pede cartão.', botao = (con, texto, classe = '') => `<button type="button"${classe && ` class="${classe}"`} data-con="${con}">${texto}</button>`;
const agendadosEm = (n, onde) => `${n === 1 ? '1 post agendado está' : `${n} posts agendados estão`} ${onde}`, saem = n => (n === 1 ? 'Ele sai na hora marcada' : 'Eles saem na hora marcada');
const semInstagram = redes => !!redes?.contas && !redes.contas.some(c => c.plataforma === 'instagram');
function dasRedes(redes) {
  if (!redes) return '<div class="etapa">Carregando suas redes…</div>';
  if (redes.erro) return `<div class="erro">${esc(redes.erro)}</div><div class="acoes">${botao('reler-redes', 'Tentar de novo')}</div>`;
  const lista = redes.contas.map(c => `<li>${esc(rotuloConta(c))}${c.precisaReligar ? '<div class="aviso-rede">Precisa ser ligada de novo no Zernio. Até lá, nenhum post sai nela.</div>' : ''}</li>`).join('');
  return `${lista && `<div class="titulo-bloco">Suas redes</div><ul class="redes-ligadas">${lista}</ul>`}${semInstagram(redes) ? `<div class="falta-rede"><b>Ligue o seu Instagram no Zernio</b><p>A conta do Instagram precisa ser do tipo Criador ou Empresa. ${GRATIS}</p><p>Quando terminar por lá, volte aqui: a rede aparece sozinha.</p><div class="acoes">${linkDoZernio('Abrir o Zernio', 'botao')}</div></div>`
    : `<p class="etapa">${GRATIS} Pra ligar outra ou ligar de novo, abra o ${linkDoZernio('zernio.com')}.</p>`}`;
}
// `indo`: she clicked and has not come back: { endereco, abriu } (`abriu` false: the browser held the new tab). `acabou`: the login is over. `agendados`: posts scheduled in
// this account; `deOutra`, in another one. `saiuDe`: the account she left, to sign in to another. `pfm`: Post for Me is on too.
export function cartaoDoZernio({ ligado, acabou, conta, pfm, indo, redes, agendados, deOutra, saiuDe }) {
  const quem = conta ? `<b>${esc(conta)}</b>` : 'a sua conta';
  if (indo) return `<div class="trabalho">Esperando você entrar no Zernio…</div><p class="etapa">${indo.abriu ? 'A página dele abriu em outra aba. Entre na sua conta por lá e autorize a Oficina. Depois volte pra cá: esta tela muda sozinha.' : 'O navegador não deixou abrir a página do Zernio. Abra pelo botão aqui embaixo, entre na sua conta e autorize a Oficina.'}</p>
    <details${indo.abriu ? '' : ' open'}><summary>A página não abriu?</summary><div class="acoes"><a class="botao" href="${esc(indo.endereco)}" target="_blank" rel="noopener">Abrir a página do Zernio</a></div>
    <p class="etapa">Já autorizou e esta tela não mudou? Copie o endereço inteiro da página que apareceu no fim, mesmo que ela diga que não abriu, e cole aqui.</p><input type="text" placeholder="Cole o endereço aqui" aria-label="Endereço da página que apareceu no fim" autocomplete="off" spellcheck="false"><div class="acoes">${botao('colar', 'Continuar')}</div></details>${botao('cancelar-login', 'Cancelar', 'link')}`;
  if (ligado && acabou) return `<div class="falta-rede"><b>Entre de novo no Zernio</b><p>O seu login acabou. Isso acontece quando a Oficina passa 30 dias sem abrir, ou quando você tira a permissão dela por lá. Entre com a mesma conta: ${quem}.</p>${agendados ? `<p>${agendadosEm(agendados, 'nessa conta')}. ${saem(agendados)}, mas a Oficina não consegue mexer ${agendados === 1 ? 'nele' : 'neles'} até você entrar.</p>` : ''}</div>
    <div class="acoes">${botao('entrar', 'Entrar de novo no Zernio', 'forte')}${botao('sair', 'Sair do Zernio')}</div>`;
  if (ligado) return `<div class="ok">Conectado</div><div class="quem-entrou">${conta ? `<span>Conta: ${quem}</span>` : ''}${botao('trocar', 'Não é esta conta?', 'link')}</div>${deOutra ? `<div class="aviso-sala">${agendadosEm(deOutra, 'em outra conta do Zernio')}. ${saem(deOutra)}, mas pra cancelar ou mudar a data você precisa entrar nela.</div>` : ''}
    <div data-parte="redes">${dasRedes(redes)}</div>${pfm ? '<p class="etapa">Os posts novos saem por aqui. O Post for Me cuida só dos que já foram por ele.</p>' : ''}<div class="acoes">${botao('sair', 'Sair do Zernio')}</div>`;
  return `<p class="etapa">Publica ou agenda o post nas suas redes e deixa a Análise ler os números.</p><p class="etapa">As duas primeiras redes são grátis. A terceira pede cartão.</p>${pfm ? '<p class="etapa">Se você entrar, os posts novos passam a sair pelo Zernio. Os que você já agendou pelo Post for Me continuam lá.</p>' : ''}
    ${saiuDe ? `<p class="aviso-sala">Você saiu da conta ${esc(saiuDe)}. Se o Zernio abrir direto nela, saia por lá também, em zernio.com, e entre com a outra.</p>` : ''}<div class="acoes">${botao('entrar', 'Entrar com o Zernio', 'forte')}</div><p class="etapa">Ainda não tem conta? Crie a sua em ${linkDoZernio('zernio.com')} e volte aqui.</p>`;
}

// ---- what is on the screen ----
const LOGIN_VALE_MS = 10 * 60_000, RELER_MS = 10_000; // the first is the time the server waits for her (lib/zernio-login.mjs)
let indo = null, redes = null, saiuDe = null, deQuem = null, lidas = 0, lendo = false;
const estado = () => window.ESC.ultimoEstado, aVista = () => $('#conexoes').checkVisibility(), ler = () => window.ESC.lerEstado();
function desenhar() {
  const e = estado(); if (!e?.conexoes) return; const { videos, conexoes } = e;
  pintar($('#con-zernio'), cartaoDoZernio({ ligado: conexoes.zernio, acabou: loginAcabou(e), conta: e.contaDoZernio, pfm: conexoes.postForMe, indo, redes, saiuDe, deOutra: videos.filter(v => v.deOutraConta).length,
    agendados: videos.filter(v => ['publicando', 'agendado'].includes(v.etapa) && v.publicacao?.servico === 'zernio').length }));
}
// The networks are connected on their site: with none, or without Instagram, they are asked for again now and then, and when she comes back to this page.
async function lerRedes() {
  if (lendo) return; lendo = true; const de = deQuem; let novas;
  try { novas = await api.get('/api/redes'); } catch (e) { novas = redes?.contas ? redes : { erro: e.message }; } finally { lendo = false; lidas = Date.now(); }
  if (de === deQuem && (novas.erro || novas.servico === 'zernio')) { redes = novas; desenhar(); cuidarDoFoco(); }
}
// Every reading of the state.
export function atualizarConexoes(e) {
  const dentro = e.conexoes?.zernio && !loginAcabou(e), quem = dentro ? e.contaDoZernio ?? '' : null;
  if (quem !== deQuem) { deQuem = quem; redes = null; lidas = 0; }
  if (indo && dentro) chegou(e); else if (indo && Date.now() - indo.desde > LOGIN_VALE_MS) indo = null;
  if (dentro && aVista() && (!lidas || ((redes?.erro || semInstagram(redes)) && Date.now() - lidas > RELER_MS))) lerRedes();
  desenhar();
}
// The login worked. With posts scheduled in the account of before, she says which of the two she wants.
function chegou(e) {
  indo = saiuDe = null; $('#con-zernio-erro').textContent = ''; const n = e.videos.filter(v => v.deOutraConta).length, conta = e.contaDoZernio || 'outra conta';
  if (!aVista() || camadaDeCima()?.id !== 'cerebro') return avisar(n ? `Você entrou em outra conta do Zernio. ${agendadosEm(n, 'na de antes')}.` : 'Pronto, você entrou no Zernio.', 'Ver', () => dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes' } })));
  if (n) conferir({ titulo: 'Ficar nesta conta?', botao: 'Ficar nesta conta', desiste: 'Entrar na outra', async aoDesistir() { await entrar({ saindo: true }); return null; },
    corpo: `<p>Você entrou em outra conta do Zernio: <b>${esc(conta)}</b>.</p><p>${agendadosEm(n, 'na conta de antes')}. ${saem(n)} do mesmo jeito. Mas, daqui, a Oficina não consegue cancelar, mudar a data nem ler os números ${n === 1 ? 'dele' : 'deles'}.</p>` });
}

// ---- the buttons ----
// The new tab opens inside the click, still empty, or the browser would hold it. It knows nothing of this page.
async function entrar({ saindo = false } = {}) {
  const aba = window.open('about:blank', '_blank'); if (aba) { aba.opener = null; aba.document.title = aba.document.body.textContent = 'Abrindo o Zernio…'; }
  let endereco; try { if (saindo) await api.post('/api/zernio/sair', { mesmoAssim: true }); ({ endereco } = await api.post('/api/zernio/entrar')); } catch (e) { aba?.close(); throw e; }
  const abriu = !!aba && !aba.closed; if (abriu) aba.location.replace(endereco);
  await ler(); indo = { endereco, abriu, desde: Date.now() }; desenhar(); // read first: one from before leaving would look like she is back
}
async function sair(btn, trocar) {
  const quem = lembrar(btn), conta = estado().contaDoZernio;
  try { await api.post('/api/zernio/sair'); }
  catch (e) {
    if (e.codigo !== 'AGENDADOS') throw e;
    if (!await conferir({ titulo: 'Sair do Zernio?', corpo: `<p>${esc(e.message)}</p>`, botao: 'Sair mesmo assim', indo: 'Saindo…', desiste: 'Continuar no Zernio', quem, enviar: () => api.post('/api/zernio/sair', { mesmoAssim: true }) })) return;
  }
  saiuDe = trocar ? conta : null; await ler();
}
const DO_ZERNIO = {
  entrar: () => entrar(), sair: b => sair(b, false), trocar: b => sair(b, true),
  'cancelar-login': () => { indo = null; }, 'reler-redes': () => { redes = null; desenhar(); return lerRedes(); },
  async colar(b) { const url = b.closest('details').querySelector('input').value.trim(); if (!url) throw new Error('Cole o endereço da página que apareceu no fim.'); await api.post('/api/zernio/colar-volta', { url }); await ler(); },
};
async function agirNoZernio(b) {
  const erro = $('#con-zernio-erro'), era = b.textContent; erro.textContent = ''; b.disabled = true; if (['sair', 'trocar'].includes(b.dataset.con)) b.textContent = 'Saindo…';
  try { await DO_ZERNIO[b.dataset.con](b); } catch (e) { erro.textContent = e.message; }
  finally { b.disabled = false; if (b.isConnected) b.textContent = era; desenhar(); cuidarDoFoco(); }
}

// ---- Post for Me: a pasted key ----
let vez = 0; // a reading asked for before a click has nothing to say about it
const doPostForMe = () => $('#conexoes [data-servico="postForMe"]');
function pintarPostForMe({ postForMe: ligada }) {
  const c = doPostForMe(); c.querySelector('.ligada').hidden = !ligada; c.querySelector('.desligada').hidden = !!ligada; if (ligada) c.querySelector('input').value = '';
}
async function agirNoPostForMe(btn) {
  vez++; btn.disabled = true; $('#conexoes-erro').textContent = '';
  try { pintarPostForMe((btn.dataset.con === 'conectar' ? await api.post('/api/conexoes', { servico: 'postForMe', chave: doPostForMe().querySelector('input').value }) : await api.del('/api/conexoes/postForMe')).conexoes); }
  catch (e) { $('#conexoes-erro').textContent = e.message; }
  finally { btn.disabled = false; ler(); } // the card of Zernio says what changes for who uses both
}

// `servico`: the one that was asked for. The keyboard begins on the name of the tab, because a second Enter there opens nothing, or in the field of the key.
export async function abrirConexoes(servico) {
  const aba = $('#cerebro .aba.ativa'), n = vez; $('#conexoes-erro').textContent = $('#con-zernio-erro').textContent = ''; lidas = 0; pintarPostForMe(estado()?.conexoes || {}); aba.focus({ preventScroll: true });
  await ler(); if (n === vez) pintarPostForMe(estado()?.conexoes || {});
  const campo = doPostForMe().querySelector('.desligada:not([hidden]) input'); if (servico === 'postForMe' && campo && document.activeElement === aba) campo.focus(); // unless she is already somewhere else
}
export function iniciarConexoes() {
  const el = $('#conexoes'); segurarSegundoClique(el);
  el.addEventListener('click', e => { const b = e.target.closest('[data-con]'); if (b) (b.closest('[data-servico="zernio"]') ? agirNoZernio : agirNoPostForMe)(b); });
  el.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.matches('input')) return; e.preventDefault(); const b = e.target.closest('.conexao').querySelector('[data-con="conectar"], [data-con="colar"]'); if (!b.disabled) b.click(); });
  const voltou = () => { if (deQuem !== null && document.visibilityState === 'visible' && aVista() && Date.now() - lidas > 2000) lerRedes(); };
  addEventListener('focus', voltou); document.addEventListener('visibilitychange', voltou);
}
