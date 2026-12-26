// One style of the gallery, over the room: the video it came from playing, how it looks and what to do with it. Nothing is edited by
// clicking on a card: the student watches first and only then uses it. The player lives apart from the rest, so a new reading of the
// state never stops it. `video`: the one that is waiting for the choices; without it (Estilos) the style can also be kept and changed.
import { api } from './api.js';
import { agir } from './acoes.js';
import { registrarCamada, aoAbrir, aoFechar, cuidarDoFoco } from './camadas.js';
import { campo, selo } from './cartoes.js';
import { cliqueSemQuerer, telaQueMuda } from './cliques.js';
import { vaiEsperar } from './no-computador.js';
import { $, avisar, comeco, esc, esquecer, foiEscrito, guardarRascunhos, pintar, plural, preencherRascunho, rascunho, regraNaTela, temRascunho, urlSegura } from './util.js';

// ---- what a card says, in the gallery and here ----
export const comoFica = c => [c.formato?.nome || 'Do zero', comeco(c.visual?.nome)].filter(Boolean).join(' + ');
const falado = c => (c.tipo === 'ultima' ? 'a mesma escolha do último vídeo' : c.tipo === 'video' ? `o estilo do vídeo “${comeco(c.nome)}”` : `o estilo “${comeco(c.nome)}”`);
export const videoDo = c => (c.videoId && window.ESC.ultimoEstado?.videos.find(v => v.id === c.videoId)) || null;
// The colours in the place of a picture that is gone: a frame of a video, with a card and a caption.
export const amostra = c => `<span class="amostra" style="${Object.entries(c).map(([k, v]) => `--${esc(k)}:${esc(v)}`).join(';')}"><i></i><b></b><b></b></span>`;
const NOME_COR = { fundo: 'Fundo', destaque: 'Destaque', texto: 'Texto', card: 'Cards' };
const cores = c => (c ? `<div class="cores">${Object.entries(c).map(([k, v]) => `<span><i style="background:${esc(v)}"></i>${NOME_COR[k] || esc(k)}</span>`).join('')}</div>` : '');
// What the edit receives is the whole rule; after its first sentence come the notes of the engine about that video (sizes, checks). `dele`: the ones he wrote.
const lista = (texto, dele = []) => (texto ? `<ul>${texto.split('\n').filter(Boolean).map(x => `<li>${esc(regraNaTela(x, dele.includes(x)))}</li>`).join('')}</ul>` : '');
const semHttp = l => l.replace(/^https?:\/\/(www\.)?/i, '').replace(/\?.*$/, '');

// Set by the room: `achar(id, video)` → the card as it is now; `guardado(id)` → what the bank knows about a saved style;
// `esperando()` → the videos that wait for the choices; `reler()` after a change; `foi(ids)` when they went on with it.
let sala = null;
// { cartao, video, deitado, … }. Who can get the style never changes place while the window is open. `alvo`: the only one that waited
// (or `video`), the one of "Usar este estilo". `fila`: the ids of the list, when there were more: new ones at the end, and the ones that
// are gone stay. `livres`: the ones on the screen that still wait, which is what "Usar em todos" sends.
let aberto = null;
const tela = telaQueMuda();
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
  const video = el.firstChild; video.addEventListener('error', () => { if (video.isConnected) parado('O navegador não conseguiu tocar este vídeo.'); }); // a late one, of the video before, says nothing about this
  video.play().catch(() => {}); // the browser may ask for one more click: the button is there
}
const largura = e => { const m = e.target, [w, h] = [m.videoWidth || m.naturalWidth, m.videoHeight || m.naturalHeight]; if (w && h && w > h !== $('#ver-estilo').classList.contains('deitado')) { $('#ver-estilo').classList.toggle('deitado'); tela.mudou(); } };

// ---- the rest ----
const botao = (faz, texto, { forte = false, video = '', classe = '' } = {}) => `<button${forte || classe ? ` class="${[forte && 'forte', classe].filter(Boolean).join(' ')}"` : ''} data-ve="${faz}"${video ? ` data-video="${esc(video)}"` : ''} data-foco="ve-${faz}-${esc(video)}"${fazendo ? ' disabled' : ''}>${texto}</button>`;
const nomeDele = v => `“${esc(comeco(v.tema || v.id))}”`;
const oVideo = id => window.ESC.ultimoEstado.videos.find(v => v.id === id) || { id };
const esperam = ids => ids.map(oVideo).filter(v => v.etapa && vaiEsperar(v, window.ESC.ultimoEstado)); // the edit of these only starts when her computer is on
const saiu = v => (!v.etapa ? 'Não está mais aqui' : v.etapa === 'cancelado' ? 'Cancelado' : v.erro ? 'Deu erro' : 'Já começou');
function acompanhar(livres) {
  const a = aberto, ids = a.livres = livres.map(v => v.id); if (a.video) return;
  if (!a.fila && !a.alvo) { if (ids.length === 1) a.alvo = ids[0]; else if (ids.length) a.fila = []; }
  else if (a.alvo && ids.length && !ids.includes(a.alvo)) { a.fila = [a.alvo]; a.alvo = null; } // it is gone and there are others
  a.fila?.push(...ids.filter(id => !a.fila.includes(id)));
}
// One of the list. The place of the reason is always there: showing it does not move the others.
const daFila = id => { const v = oVideo(id), sim = aberto.livres.includes(id); return `<button class="largo" data-ve="usar" data-video="${esc(id)}" data-foco="ve-usar-${esc(id)}"${sim && !fazendo ? '' : ' disabled'}><b>${esc(comeco(v.tema || id))}</b><small>${sim ? '' : saiu(v)}</small></button>`; };
function dados({ cartao: c, video, fila }) {
  const g = c.tipo === 'guardado' ? sala.guardado(c.id.slice(9)) : null, id = c.id;
  if (g && !video && mudando.has(id)) return `<div class="mudanca"><label>Nome<input type="text" data-rascunho="nome-${esc(g.id)}"></label><label>O que ele sempre faz (uma regra por linha)<textarea data-rascunho="regras-${esc(g.id)}" rows="7" placeholder="Ex.: legenda grande e amarela"></textarea></label></div>`;
  const naoServe = c.motivo ? `<div class="nao-serve"><b>${video ? 'Não serve neste vídeo' : 'Não dá pra usar este estilo'}</b>${esc(c.motivo)}</div>` : '';
  const escolher = fila && !c.motivo ? `<div class="em-qual"><h3>Usar em qual vídeo?</h3>${fila.map(daFila).join('')}</div>` : '';
  const veio = g?.link ? `<a href="${urlSegura(g.link) || '#'}" target="_blank" rel="noopener noreferrer">${esc(semHttp(g.link))}</a>` : g?.origem === 'referencia' ? 'Um arquivo que você mandou' : g && videoDo(c) ? `O seu vídeo ${nomeDele(videoDo(c))}` : '';
  const mexer = video ? '' : g ? botao('mudar', 'Mudar nome e regras') + botao('excluir', 'Excluir') : c.tipo === 'video' ? `<button data-ve="guardar" data-acao="salvar-estilo" data-foco="ve-guardar">Guardar com um nome</button>` : '';
  return `${naoServe}${escolher}<dl>${campo('Formato', esc(c.formato?.nome || 'Do zero, sem formato pronto'))}${campo('Visual', esc(comeco(c.visual?.nome)))}${campo('Como fica', g?.origem === 'referencia' ? esc(g.resumo || '') : '')}${campo('Cores', cores(c.cores))}${campo('O que ele sempre faz', lista(c.regras, g?.regrasDele))}${campo('De onde veio', veio)}${campo('Usado em', c.usos ? plural(c.usos, 'vídeo', 'vídeos') : '')}</dl>
    ${c.tipo === 'ultima' ? '<div class="etapa explica">É a escolha que você fez no último vídeo: o mesmo formato, visual, música e efeitos.</div>' : ''}${(g?.avisos || []).map(a => `<div class="aviso-sala">${esc(a)}</div>`).join('')}
    ${mexer ? `<div class="acoes">${mexer}</div>` : ''}${c.tipo === 'video' && !c.ultimo ? botao('esconder', 'Não mostrar este', { classe: 'link' }) : ''}`;
}
// Each button has its own place: "Usar em todos" on the left, the one of a single video on the right. Neither shows up where the other was.
function pe({ cartao: c, video, alvo, fila, livres }) {
  const todos = livres.length > 1 ? botao('todos', `Usar em todos (${livres.length})`) : '', linha = (texto, fim = '', com = todos) => `<div>${com}<span${fim ? ' class="do-fim"' : ''}>${texto}</span>${fim}</div>`, id = video || alvo;
  if (mudando.has(c.id) && !video) return linha('<button data-ve="desistir" data-foco="ve-desistir">Cancelar</button>', botao('salvar', 'Salvar', { forte: true, classe: 'fim' }), '');
  if (c.motivo) return '';
  if (id) return livres.includes(id) ? linha(`Pra usar em <b>${nomeDele(oVideo(id))}</b>${esperam([id]).length ? `. ${vaiEsperar(oVideo(id), window.ESC.ultimoEstado, 'Ela começa sozinha depois.')}` : ''}`, botao('usar', 'Usar este estilo', { forte: true, video: id, classe: 'fim' })) : linha(`${nomeDele(oVideo(id))} não espera mais o estilo: ${saiu(oVideo(id)).toLowerCase()}.`);
  return linha(!fila ? 'Pra usar, mande uma gravação. Quando ela pedir o estilo, este vai estar na lista.' : livres.length > 1 ? 'Ou escolha um dos vídeos da lista.' : livres.length ? 'Escolha o vídeo na lista.' : 'Nenhum vídeo está esperando agora.');
}
// "Usar em todos" that some did not take: they go on waiting, and here is why.
const oQueDeu = ({ aplicados, pulados }) => `<div class="o-que-deu" role="status"><h3>${aplicados.length ? esperam(aplicados).length ? `${plural(aplicados.length, 'vídeo vai', 'vídeos vão')} usar este estilo` : `A Edição começou em ${plural(aplicados.length, 'vídeo', 'vídeos')}` : 'Nenhum vídeo aceitou este estilo'}</h3><p>${pulados.length === 1 ? 'Este continua esperando você escolher:' : 'Estes continuam esperando você escolher:'}</p><ul>${pulados.map(p => `<li><b>${esc(comeco(p.tema || 'Vídeo'))}</b>${esc(p.motivo)}</li>`).join('')}</ul></div>`;

// Answers whether what can be clicked is not the same any more.
function desenhar() {
  if (!aberto) return false;
  const c = aberto.cartao; acompanhar(sala.esperando());
  $('#ver-estilo-titulo').textContent = c.tipo === 'video' ? `Estilo do vídeo “${comeco(c.nome)}”` : comeco(c.nome); pintar($('#ver-estilo-selo'), `${c.ultimo ? selo('Último') : ''}${c.tipo === 'guardado' ? selo('Guardado') : ''}`);
  mostrar(aberto);
  const mudou = pintar($('#ver-estilo-dados'), `<div data-id="${esc(c.videoId || '')}">${resultado ? oQueDeu(resultado) : dados(aberto)}</div>`);
  const outroPe = pintar($('#ver-estilo-pe'), `${erro ? `<p class="erro" role="alert">${esc(erro)}</p>` : ''}${resultado ? `<div>${botao('entendi', 'Entendi', { forte: true, classe: 'fim' })}</div>` : pe(aberto)}`);
  if (!fazendo) cuidarDoFoco(true); // the video that had it may be off the list
  return outroPe || mudou;
}
// At every reading: the card may have changed, and the video may have got its choices somewhere else.
export function atualizarEstilo() {
  if (!aberto) return;
  if (aberto.video && !resultado && !fazendo && !sala.esperando().some(v => v.id === aberto.video)) { if (erro) avisar(erro); return void fecharEstilo(); } // refused: the reason stays after the window
  aberto.cartao = sala.achar(aberto.cartao.id, aberto.video) || aberto.cartao; if (desenhar()) tela.mudou();
}
// `deitado`: the picture on the card is wider than tall, so the window already opens in the right shape. `quem`: the card.
export function abrirEstilo(cartao, { video = null, deitado = false, quem } = {}) {
  aberto = { cartao, video, deitado, alvo: null, fila: null, livres: [] }; erro = ''; resultado = null; tocando = null;
  $('#ver-estilo').classList.add('aberta'); desenhar(); $('#ver-estilo-dados').scrollTop = 0; aoAbrir('ver-estilo', quem);
}
// The fields of a style, by their drafts. Saved, given up or closed as they were, they are filled again from what is saved.
const camposDe = c => ['nome-', 'regras-'].map(k => k + c.id.slice(9));
function largarMudanca(c) { mudando.delete(c.id); camposDe(c).forEach(esquecer); }
export function fecharEstilo() {
  if (!aberto) return false;
  if (mudando.has(aberto.cartao.id) && !camposDe(aberto.cartao).some(foiEscrito)) largarMudanca(aberto.cartao);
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
  const parados = esperam(r.aplicados).length, depois = parados && `${parados === n ? (n === 1 ? 'A edição começa sozinha' : 'As edições começam sozinhas') : `${plural(parados, 'deles começa sozinho', 'deles começam sozinhos')}`} quando o seu computador puder trabalhar.`;
  avisar([parados ? `${n === 1 ? 'Estilo escolhido' : `Estilo escolhido pra ${n} vídeos`}: ${falado(c)}. ${depois}` : n === 1 ? `A Edição começou com ${falado(c)}.` : n ? `A Edição vai fazer os ${n} vídeos com ${falado(c)}.` : '', nao].filter(Boolean).join(' '));
  return () => sala.foi(r.aplicados);
});
function clicar(b) {
  if (tela.cedo()) return;
  const { cartao: c } = aberto, faz = b.dataset.ve, id = c.id.slice(9), cada = `/api/estilos/${encodeURIComponent(id)}`;
  if (faz === 'usar') usar([b.dataset.video]);
  else if (faz === 'todos') usar([...aberto.livres]); // the ones the button counted
  else if (faz === 'entendi') fecharEstilo();
  else if (faz === 'esconder') fazer(async () => { await api.post('/api/galeria/esconder', { cartao: c.id }); avisar('Esse estilo não aparece mais aqui. O vídeo continua em Prontos.'); });
  else if (faz === 'guardar') agir(b).then(sala.reler);
  else if (faz === 'mudar') { const g = sala.guardado(id); for (const [chave, valor] of [['nome-' + id, g.nome], ['regras-' + id, g.regras || '']]) if (!temRascunho(chave)) preencherRascunho(chave, valor, { daPagina: true }); mudando.add(c.id); desenhar(); $('#ver-estilo-dados input').focus(); }
  else if (faz === 'desistir') { largarMudanca(c); desenhar(); $('#ver-estilo-dados [data-ve="mudar"]')?.focus(); }
  else if (faz === 'salvar') fazer(async () => { await api.post(`${cada}/modificar`, { nome: rascunho('nome-' + id), regras: rascunho('regras-' + id) }); largarMudanca(c); return 'fica'; });
  else if (faz === 'excluir' && confirm(`Excluir o estilo “${comeco(c.nome)}”?\n\nOs vídeos feitos com ele continuam aqui. O estilo não volta.`)) fazer(() => api.del(cada));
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
  registrarCamada({ id: 'ver-estilo', ordem: 60, neutro: '#ver-estilo-fechar', el: () => el, aberta: () => !!aberto, fechar: fecharEstilo });
}
