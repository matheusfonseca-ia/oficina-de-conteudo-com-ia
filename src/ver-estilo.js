// One style of the gallery, over the room: the video it came from playing, how it looks and what to do with it. Nothing is edited by
// clicking on a card: the student watches first and only then uses it. The player lives apart from the rest, so a new reading of the
// state never stops it. `video`: the one that is waiting for the choices; without it (Estilos) the style can also be kept and changed.
import { api } from './api.js';
import { agir, cliqueSemQuerer } from './acoes.js';
import { registrarCamada, aoAbrir, aoFechar } from './camadas.js';
import { campo, selo } from './cartoes.js';
import { $, avisar, esc, guardarRascunhos, pintar, plural, preencherRascunho, rascunho, urlSegura } from './util.js';

// ---- what a card says, in the gallery and here ----
export const nomeDoEstilo = c => (c.tipo === 'video' ? c.nome.replace(/^o de "(.*)"$/, '$1') : c.nome);
export const comoFica = c => [c.formato?.nome || 'Do zero', c.visual?.nome].filter(Boolean).join(' + ');
const falado = c => (c.tipo === 'ultima' ? 'a mesma escolha do último vídeo' : c.tipo === 'video' ? `o estilo do vídeo “${nomeDoEstilo(c)}”` : `o estilo “${c.nome}”`);
export const videoDo = c => (c.videoId && window.ESC.ultimoEstado?.videos.find(v => v.id === c.videoId)) || null;
// The colours in the place of a picture that is gone: a frame of a video, with a card and a caption.
export const amostra = c => `<span class="amostra" style="${Object.entries(c).map(([k, v]) => `--${esc(k)}:${esc(v)}`).join(';')}"><i></i><b></b><b></b></span>`;
const NOME_COR = { fundo: 'Fundo', destaque: 'Destaque', texto: 'Texto', card: 'Cards' };
const cores = c => (c ? `<div class="cores">${Object.entries(c).map(([k, v]) => `<span><i style="background:${esc(v)}"></i>${NOME_COR[k] || esc(k)}</span>`).join('')}</div>` : '');
const lista = texto => (texto ? `<ul>${texto.split('\n').filter(Boolean).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
const semHttp = l => l.replace(/^https?:\/\/(www\.)?/i, '').replace(/\?.*$/, '');

// Set by the room: `achar(id, video)` → the card as it is now; `guardado(id)` → what the bank knows about a saved style;
// `esperando()` → the videos that wait for the choices; `reler()` after a change; `foi(ids)` when they went on with it.
let sala = null;
let aberto = null; // { cartao, video, deitado }
let tocando = null, fazendo = false, erro = '', resultado = null; // what is in the player; a request on its way; what went wrong; who did not take it
const mudando = new Set(); // the styles whose name and rules are being written: still open when the window comes back

// ---- the video ----
function mostrar({ cartao: c, deitado }) {
  const v = videoDo(c), toca = v?.exportadoEm, chave = toca ? `${v.id} ${toca}` : `${c.id} ${c.imagem}`; if (chave === tocando) return;
  tocando = chave; const el = $('#ver-estilo-video'); el.querySelector('video')?.pause();
  const parado = texto => { el.classList.add('sem-tocar'); el.innerHTML = `${c.imagem ? `<img src="${esc(c.imagem)}" alt="">` : c.cores ? amostra(c.cores) : ''}<p${c.imagem || c.cores ? '' : ' class="so-texto"'}>${texto}</p>`; };
  $('#ver-estilo').classList.toggle('deitado', !!deitado); el.classList.remove('sem-tocar');
  if (!toca) return parado(c.tipo === 'ultima' ? 'Ainda não tem vídeo pronto com esta escolha pra você assistir.' : c.origem === 'referencia' ? 'Esta é a capa do vídeo de onde o estilo saiu. Ele não fica guardado aqui.' : 'O arquivo deste vídeo não está mais na pasta da Oficina.');
  el.innerHTML = `<video controls playsinline preload="auto"${c.imagem ? ` poster="${esc(c.imagem)}"` : ''} src="/api/videos/${encodeURIComponent(v.id)}/assistir.mp4?v=${toca}"></video>`;
  const video = el.firstChild; video.addEventListener('error', () => parado('O navegador não conseguiu tocar este vídeo.'));
  video.play().catch(() => {}); // the browser may ask for one more click: the button is there
}
const largura = e => { const m = e.target, [w, h] = [m.videoWidth || m.naturalWidth, m.videoHeight || m.naturalHeight]; if (w && h) $('#ver-estilo').classList.toggle('deitado', w > h); };

// ---- the rest ----
const botao = (faz, texto, { forte = false, video = '', classe = '' } = {}) => `<button${forte || classe ? ` class="${forte ? 'forte' : classe}"` : ''} data-ve="${faz}"${video ? ` data-video="${esc(video)}"` : ''} data-foco="ve-${faz}-${esc(video)}"${fazendo ? ' disabled' : ''}>${texto}</button>`;
const nomeDele = v => `“${esc(v.tema || v.id)}”`;
function dados({ cartao: c, video }, livres) {
  const g = c.tipo === 'guardado' ? sala.guardado(c.id.slice(9)) : null, id = c.id;
  if (g && !video && mudando.has(id)) return `<div class="mudanca"><label>Nome<input type="text" data-rascunho="nome-${esc(g.id)}" maxlength="60"></label><label>O que ele sempre faz (uma regra por linha)<textarea data-rascunho="regras-${esc(g.id)}" rows="7" maxlength="2000" placeholder="Ex.: legenda grande e amarela"></textarea></label></div>`;
  const naoServe = c.motivo ? `<div class="nao-serve"><b>${video ? 'Não serve neste vídeo' : 'Não dá pra usar este estilo'}</b>${esc(c.motivo)}</div>` : '';
  const escolher = !video && !c.motivo && livres.length > 1 ? `<div class="em-qual"><h3>Usar em qual vídeo?</h3>${livres.map(v => botao('usar', esc(v.tema || v.id), { video: v.id, classe: 'largo' })).join('')}</div>` : '';
  const veio = g?.link ? `<a href="${urlSegura(g.link) || '#'}" target="_blank" rel="noopener noreferrer">${esc(semHttp(g.link))}</a>` : g?.origem === 'referencia' ? 'Um arquivo que você mandou' : g && videoDo(c) ? `O seu vídeo ${nomeDele(videoDo(c))}` : '';
  const mexer = video ? '' : g ? botao('mudar', 'Mudar nome e regras') + botao('excluir', 'Excluir') : c.tipo === 'video' ? `<button data-ve="guardar" data-acao="salvar-estilo" data-foco="ve-guardar">Guardar com um nome</button>` : '';
  return `${naoServe}${escolher}<dl>${campo('Formato', esc(c.formato?.nome || 'Do zero, sem formato pronto'))}${campo('Visual', esc(c.visual?.nome || ''))}${campo('Como fica', g?.origem === 'referencia' ? esc(g.resumo || '') : '')}${campo('Cores', cores(c.cores))}${campo('O que ele sempre faz', lista(c.regras))}${campo('De onde veio', veio)}${campo('Usado em', c.usos ? plural(c.usos, 'vídeo', 'vídeos') : '')}</dl>
    ${c.tipo === 'ultima' ? '<div class="etapa explica">É a escolha que você fez no último vídeo: o mesmo formato, visual, música e efeitos.</div>' : ''}${(g?.avisos || []).map(a => `<div class="aviso-sala">${esc(a)}</div>`).join('')}
    ${mexer ? `<div class="acoes">${mexer}</div>` : ''}${c.tipo === 'video' && !c.ultimo ? botao('esconder', 'Não mostrar este', { classe: 'link' }) : ''}`;
}
function pe({ cartao: c, video }, livres) {
  const todos = livres.length > 1 ? botao('todos', `Usar em todos (${livres.length})`) : '';
  if (mudando.has(c.id) && !video) return `<div><button data-ve="desistir" data-foco="ve-desistir">Cancelar</button>${botao('salvar', 'Salvar', { forte: true })}</div>`;
  if (c.motivo) return '';
  if (video || livres.length === 1) { const v = livres.find(x => x.id === video) || livres[0]; return v ? `<div><span>Pra usar em <b>${nomeDele(v)}</b></span>${todos}${botao('usar', 'Usar este estilo', { forte: true, video: v.id })}</div>` : ''; }
  return `<div><span>${livres.length ? 'Escolha um dos vídeos da lista ou use em todos de uma vez.' : 'Pra usar, mande uma gravação. Quando ela pedir o estilo, este vai estar na lista.'}</span>${todos}</div>`;
}
// "Usar em todos" that some did not take: they go on waiting, and here is why.
const oQueDeu = ({ aplicados, pulados }) => `<div class="o-que-deu" role="status"><h3>${aplicados.length ? `A Edição começou em ${plural(aplicados.length, 'vídeo', 'vídeos')}` : 'Nenhum vídeo aceitou este estilo'}</h3><p>${pulados.length === 1 ? 'Este continua esperando você escolher:' : 'Estes continuam esperando você escolher:'}</p><ul>${pulados.map(p => `<li><b>${esc(p.tema || 'Vídeo')}</b>${esc(p.motivo)}</li>`).join('')}</ul></div>`;

function desenhar() {
  if (!aberto) return;
  const livres = sala.esperando(), c = aberto.cartao;
  $('#ver-estilo-titulo').textContent = c.tipo === 'video' ? `Estilo do vídeo “${nomeDoEstilo(c)}”` : nomeDoEstilo(c); pintar($('#ver-estilo-selo'), `${c.ultimo ? selo('Último') : ''}${c.tipo === 'guardado' ? selo('Guardado') : ''}`); $('#ver-estilo-dados').dataset.id = c.videoId || '';
  mostrar(aberto);
  pintar($('#ver-estilo-dados'), resultado ? oQueDeu(resultado) : dados(aberto, livres));
  pintar($('#ver-estilo-pe'), `${erro ? `<p class="erro" role="alert">${esc(erro)}</p>` : ''}${resultado ? `<div>${botao('entendi', 'Entendi', { forte: true })}</div>` : pe(aberto, livres)}`);
}
// At every reading: the card may have changed, and the video may have got its choices somewhere else.
export function atualizarEstilo() {
  if (!aberto) return;
  if (aberto.video && !resultado && !fazendo && !sala.esperando().some(v => v.id === aberto.video)) return void fecharEstilo();
  aberto.cartao = sala.achar(aberto.cartao.id, aberto.video) || aberto.cartao; desenhar();
}
// `deitado`: the picture on the card is wider than tall, so the window already opens in the right shape. `quem`: the card.
export function abrirEstilo(cartao, { video = null, deitado = false, quem } = {}) {
  aberto = { cartao, video, deitado }; erro = ''; resultado = null; tocando = null;
  $('#ver-estilo').classList.add('aberta'); desenhar(); $('#ver-estilo-dados').scrollTop = 0; aoAbrir('ver-estilo', quem);
}
export function fecharEstilo() {
  if (!aberto) return false;
  aberto = null; tocando = null; resultado = null; $('#ver-estilo').classList.remove('aberta'); $('#ver-estilo-video').querySelector('video')?.pause(); $('#ver-estilo-video').innerHTML = '';
  for (const p of ['#ver-estilo-dados', '#ver-estilo-pe']) pintar($(p), '');
  aoFechar('ver-estilo');
  return true;
}

// One request at a time, whatever is clicked meanwhile: every use starts an edit, and an edit spends the student's plan. `fn` answers
// with 'fica' to keep the window, or with what comes after it closes.
async function fazer(fn) {
  if (fazendo) return;
  const meu = aberto; fazendo = true; erro = ''; desenhar();
  try { const depois = await fn(meu); await sala.reler(); fazendo = false; if (aberto === meu) { if (depois === 'fica') desenhar(); else { fecharEstilo(); depois?.(); } } }
  catch (e) { fazendo = false; if (aberto === meu) { erro = e.message; desenhar(); } else avisar(e.message); }
}
const usar = videos => fazer(async meu => {
  const c = meu.cartao, r = await api.post('/api/galeria/usar', { cartao: c.id, videos }), n = r.aplicados.length;
  if (videos.length === 1 && r.pulados.length) throw new Error(r.pulados[0].motivo);
  if (r.pulados.length && aberto === meu) { resultado = r; return 'fica'; }
  const nao = r.pulados.length ? `${plural(r.pulados.length, 'vídeo não aceitou', 'vídeos não aceitaram')} este estilo e continua${r.pulados.length > 1 ? 'm' : ''} esperando você.` : ''; // the window was closed meanwhile
  avisar([n === 1 ? `A Edição começou com ${falado(c)}.` : n ? `A Edição vai fazer os ${n} vídeos com ${falado(c)}.` : '', nao].filter(Boolean).join(' '));
  return () => sala.foi(r.aplicados);
});
function clicar(b) {
  const { cartao: c } = aberto, faz = b.dataset.ve, id = c.id.slice(9), cada = `/api/estilos/${encodeURIComponent(id)}`;
  if (faz === 'usar') usar([b.dataset.video]);
  else if (faz === 'todos') usar(sala.esperando().map(v => v.id)); // the ones the button counted
  else if (faz === 'entendi') fecharEstilo();
  else if (faz === 'esconder') fazer(async () => { await api.post('/api/galeria/esconder', { cartao: c.id }); avisar('Esse estilo não aparece mais aqui. O vídeo continua em Prontos.'); });
  else if (faz === 'guardar') agir(b).then(sala.reler);
  else if (faz === 'mudar') { const g = sala.guardado(id); preencherRascunho('nome-' + id, g.nome); preencherRascunho('regras-' + id, g.regras || ''); mudando.add(c.id); desenhar(); $('#ver-estilo-dados input').focus(); }
  else if (faz === 'desistir') { mudando.delete(c.id); desenhar(); $('#ver-estilo-dados [data-ve="mudar"]')?.focus(); }
  else if (faz === 'salvar') fazer(async () => { await api.post(`${cada}/modificar`, { nome: rascunho('nome-' + id), regras: rascunho('regras-' + id) }); mudando.delete(c.id); return 'fica'; });
  else if (faz === 'excluir' && confirm(`Excluir o estilo “${c.nome}”?\n\nOs vídeos feitos com ele continuam aqui. O estilo não volta.`)) fazer(() => api.del(cada));
}
export function iniciarVerEstilo(daSala) {
  sala = daSala; const el = $('#ver-estilo'); let noFundo = false; // a text selection that ends outside does not close it
  guardarRascunhos(el);
  // Two clicks on a card: the second one lands in here, on whatever showed up under the mouse. It decides nothing.
  el.addEventListener('click', e => { if (cliqueSemQuerer(e.target.closest('button'))) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  el.addEventListener('keydown', e => { if (e.repeat && e.key === 'Enter' && e.target.matches('button')) e.preventDefault(); });
  el.addEventListener('pointerdown', e => { noFundo = e.target === el; });
  el.addEventListener('click', e => {
    if (e.target === el) { if (noFundo) fecharEstilo(); return; }
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.id === 'ver-estilo-fechar') fecharEstilo(); else if (b.dataset.ve) clicar(b);
  });
  for (const ev of ['loadedmetadata', 'load']) $('#ver-estilo-video').addEventListener(ev, largura, true);
  $('#ver-estilo-video').addEventListener('error', e => { if (e.target.matches('img')) e.target.remove(); }, true);
  registrarCamada({ id: 'ver-estilo', ordem: 60, el: () => el, aberta: () => !!aberto, fechar: fecharEstilo });
}
