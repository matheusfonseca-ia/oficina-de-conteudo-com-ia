// The pictures of one slide, on the final screen of a carousel. In "Meu estilo" there is one; in a Tweet none, one or two side by side, and what
// is done here is about the place (`lugar`, 0 or 1) that is marked. Another option, a photo of the student, a new file and the address of a page
// change it without the Claude; "Buscar outra" asks the Edição. What was typed and what was refused stay with the slide until it works.
import { api } from './api.js';
import { botaoDeArquivo, campoDeArquivo } from './arquivo.js';
import { segueNoMesmoPonto } from './cliques.js';
import { avisar, comeco, esc, esquecer, preencherRascunho, rascunho } from './util.js';

const ESPERA_DO_PONTO = 400, PASSO = 4; // ms; % of the picture for each arrow key
let casa = null; // the final screen: { dados, slide, receber, fazer, mudar, desenhar, guardar }
let fotos = [], fotosEm = null, enviando = 0; // `enviando`: how many files are going up
let marcada = { slide: null, lugar: 0 }; // the place of a Tweet that is being changed
const abertas = new Map(); // which slide (qualE) → 'fotos' | 'link' | 'buscar', what is open under its buttons
const recusas = new Map(), baixando = new Set(), buscando = new Set(), buscas = new Map(); // by chaveDe(): what went wrong; the addresses and the searches on their way; what was searched last
let ponto = null, relogio = null, guardando = null; // the point that the server does not have yet

export const enviandoImagem = () => enviando > 0;
export const imagemOcupada = () => enviando > 0 || baixando.size > 0 || !!ponto || !!guardando;
const qualE = (slide, id = casa.dados().id) => `${id}/${slide}`; // two carousels have an s1 each
export const lugarDe = x => (x.tipo === 'tweet' && x.temFoto && marcada.slide === qualE(x.id) ? marcada.lugar : 0);
const chaveDe = (qual, slide, lugar) => `${qual}-${casa.dados().id}-${slide}-${qual === 'buscar' ? 0 : lugar}`; // a search is for the whole slide
const noLugar = (x, lugar) => (lugar ? x.segunda?.foto ?? null : x.foto);
// From the collection or, out of it, the copy the carousel keeps: from the internet, or of a photo that was deleted.
const endereco = ref => (fotos.some(f => f.id === ref) ? `/api/fotos/${encodeURIComponent(ref)}?v=1` : `/api/carrosseis/${encodeURIComponent(casa.dados().id)}/imagens/${encodeURIComponent(ref)}?v=1`);
const nomeDa = ref => comeco(fotos.find(f => f.id === ref)?.descricao, 200) || comeco(casa.dados().daWeb?.[ref]?.titulo, 200) || (ref?.startsWith('web-') ? 'Imagem da internet' : 'Foto');

// ---- drawing ----
const mini = (ref, aqui) => `<button data-usar-foto="${esc(ref)}" class="mini-foto${aqui ? ' aqui' : ''}" aria-pressed="${aqui}" aria-label="${esc(nomeDa(ref))}" title="${esc(nomeDa(ref))}"><img src="${esc(endereco(ref))}" alt="" loading="lazy"></button>`;
const ferramenta = (x, qual, texto) => `<button data-ferramenta="${qual}" aria-expanded="${abertas.get(qualE(x.id)) === qual}">${texto}</button>`;
function aberta(x, lugar) {
  const qual = abertas.get(qualE(x.id)); if (qual === 'fotos') return `<div class="grade-de-fotos fotos-pra-escolher">${fotos.map(f => mini(f.id, noLugar(x, lugar) === f.id)).join('')}</div>`;
  if (!qual) return '';
  const k = chaveDe(qual, x.id, lugar), erro = recusas.get(k), espera = baixando.has(k), recado = erro ? `<div class="erro" role="alert">${esc(erro)}</div>` : '';
  if (qual === 'link') return `<form class="no-slide" data-no-slide="link" data-lugar="${lugar}"><label>Link da imagem, ou da página em que ela está<input type="text" inputmode="url" data-rascunho="${esc(k)}" placeholder="Ex.: site.com.br/materia" autocomplete="off" spellcheck="false"${espera ? ' readonly' : ''}></label>${recado}
    <div class="acoes"><button type="button" data-fechar-ferramenta${espera ? ' disabled' : ''}>Cancelar</button><button class="usar"${espera ? ' disabled' : ''}>${espera ? 'Baixando…' : 'Usar a imagem'}</button></div></form>`;
  return `<form class="no-slide" data-no-slide="buscar" data-lugar="${lugar}"><label>O que você quer ver na imagem?<textarea rows="2" data-rascunho="${esc(k)}" placeholder="Ex.: a vitrine de uma confeitaria">${esc(buscas.get(k) || '')}</textarea></label>${recado}
    <div class="etapa">Usa o Claude e mexe só neste slide. Dá pra desfazer.</div><div class="acoes"><button type="button" data-fechar-ferramenta>Cancelar</button><button class="usar">Buscar</button></div></form>`;
}
const botoes = (x, minhas, tirar = '') => `<div class="acoes">${fotos.length ? ferramenta(x, 'fotos', abertas.get(qualE(x.id)) === 'fotos' ? 'Fechar as fotos' : minhas) : ''}${botaoDeArquivo('foto-do-slide', enviando ? 'Enviando…' : 'Mandar uma foto', { classe: 'botao', ocupado: enviando > 0 })}${ferramenta(x, 'link', 'Colar um link')}${ferramenta(x, 'buscar', 'Buscar outra')}${tirar}</div>`;
export function imagemDoEstilo(x) {
  const desenhado = x.desenho && !x.temFoto, botao = (acao, texto, marcado) => `<button data-slide-acao="${acao}" class="${marcado ? 'aqui' : ''}" aria-pressed="${marcado}">${texto}</button>`;
  const opcoes = [...new Set([...x.opcoes, ...(x.foto ? [x.foto] : [])])];
  return `<div class="titulo-campo">Imagem</div><div class="imagens-do-slide">${opcoes.map(ref => mini(ref, x.foto === ref)).join('')}${x.desenho || x.desenhoTirado ? botao('desenho', 'Desenho', desenhado) : ''}${botao('sem-imagem', 'Sem imagem', !x.temFoto && !desenhado)}</div>
    ${botoes(x, 'Escolher uma foto minha')}${aberta(x, 0)}`;
}
export function imagensDoTweet(x) {
  const lugar = lugarDe(x), par = !!x.segunda, ref = noLugar(x, lugar), outras = x.opcoes.filter(o => o !== x.foto && o !== x.segunda?.foto);
  const vaga = (i, nome) => { const dela = noLugar(x, i), tem = i ? par : x.temFoto; return `<button class="vaga${lugar === i && (par || lugar) ? ' aqui' : ''}${tem ? '' : ' vazia'}" data-vaga="${i}" aria-pressed="${lugar === i}" aria-label="${nome}">${tem ? (dela ? `<img src="${esc(endereco(dela))}" alt="">` : '') : '+'}</button>`; };
  const titulo = !x.temFoto ? 'Sem imagem' : par ? 'Duas imagens' : 'Imagem', qual = lugar ? 'da direita' : 'da esquerda';
  const vagas = x.temFoto ? `<div class="vagas">${vaga(0, par ? 'Imagem da esquerda' : 'Imagem do slide')}${vaga(1, par ? 'Imagem da direita' : 'Pôr uma segunda imagem')}<span>${par ? `Mexendo na imagem ${qual}.` : lugar ? 'Escolha a segunda imagem. Ela entra do lado desta.' : 'Clique no + pra pôr outra do lado.'}</span></div>` : '';
  const opcoes = outras.length ? `<div class="imagens-do-slide"><span>${ref ? 'Trocar por' : 'Pôr'}</span>${outras.map(o => mini(o, false)).join('')}</div>` : '';
  const tirar = ref || (lugar ? par : x.temFoto) ? '<button data-slide-acao="sem-imagem">Tirar a imagem</button>' : '';
  // In a pair each picture fills a tall frame, so the sides are cut. Alone it always shows up whole.
  const doPonto = par && ref ? `<div class="ponto-da-foto"><div class="foto-do-ponto" data-ponto data-foco="ponto-${lugar}" tabindex="0" role="group" aria-label="O que não pode ser cortado na imagem ${qual}. As setas do teclado mudam o ponto."><img src="${esc(endereco(ref))}" alt="" draggable="false"><i></i></div><small>Lado a lado, as imagens são cortadas. <b>Clique no que não pode sair</b> na imagem ${qual}.</small></div>` : '';
  return `<div class="titulo-campo">${titulo}</div>${vagas}${opcoes}${botoes(x, 'Minhas fotos', tirar)}${aberta(x, lugar)}${doPonto}`;
}
const pontoDe = x => (ponto?.id === casa.dados().id && ponto.slide === x.id && ponto.lugar === lugarDe(x) ? ponto : (lugarDe(x) ? x.segunda?.enquadramento : x.enquadramento) || { x: 50, y: 50 });
// The mark goes with the hand, so it is not in the HTML that the section compares.
export function pintarPonto(el) {
  const c = el.querySelector('[data-ponto]'), x = casa.slide(); if (!c || !x) return;
  const p = pontoDe(x), i = c.querySelector('i'); i.style.left = `${p.x}%`; i.style.top = `${p.y}%`;
}

// ---- reading ----
export async function lerFotos(rev) { if (fotosEm === rev) return false; try { fotos = await api.get('/api/fotos'); fotosEm = rev; return true; } catch (e) { console.warn('fotos:', e.message); return false; } }

// ---- the point that cannot be cut ----
const cortar = n => Math.min(100, Math.max(0, Math.round(n)));
function mudarPonto(x, y) {
  const s = casa.slide(); ponto = { id: casa.dados().id, slide: s.id, lugar: lugarDe(s), x: cortar(x), y: cortar(y) }; casa.travar(); pintarPonto(casa.el());
  clearTimeout(relogio); relogio = setTimeout(() => guardarPonto().catch(e => avisar(e.message)), ESPERA_DO_PONTO);
}
export function guardarPonto() {
  clearTimeout(relogio);
  return (guardando ||= (async () => { while (ponto) { const este = ponto, { id, ...corpo } = este; try { receberDe(id, await api.post(`/api/carrosseis/${encodeURIComponent(id)}/mudar`, { tipo: 'enquadrar', ...corpo })); } finally { if (ponto === este) ponto = null; } } })().finally(() => { guardando = null; casa.desenhar(); }));
}

// ---- clicks ----
const fechar = (slide, id) => { abertas.delete(qualE(slide, id)); };
const receberDe = (id, d) => { if (casa.dados()?.id === id) casa.receber(d); }; // another carousel may have been opened meanwhile
const falha = e => (e instanceof TypeError ? 'Não consegui falar com a Oficina. Tente de novo.' : e.message); // TypeError: the connection itself fell, in the browser's English
function mostrarRecusa(k, slide, mensagem, id) {
  recusas.set(k, mensagem); const d = casa.dados(), n = d.id === id ? d.slides.findIndex(x => x.id === slide) + 1 : 0;
  if (!n || casa.slide().id !== slide || abertas.get(qualE(slide)) !== 'link') avisar(n ? `Slide ${n}: ${mensagem}` : mensagem); // nobody is looking at the place of it
}
async function usarLink(x, lugar) {
  const { id } = casa.dados(), k = chaveDe('link', x.id, lugar), link = rascunho(k).trim(); if (baixando.has(k)) return;
  recusas.delete(k); if (!link) { recusas.set(k, 'Cole o link da imagem, ou da página em que ela está.'); return casa.desenhar(); }
  baixando.add(k); casa.desenhar(); casa.travar();
  try {
    await casa.guardar(id); const r = await api.post(`/api/carrosseis/${encodeURIComponent(id)}/link`, { slide: x.id, lugar, endereco: link }); receberDe(id, r);
    if (rascunho(k).trim() === link) esquecer(k); if (abertas.get(qualE(x.id, id)) === 'link' && (marcada.slide === qualE(x.id, id) ? marcada.lugar : 0) === lugar) fechar(x.id, id); // at the other place, the field that is open is of another link
    const s = r.slides.find(y => y.id === x.id); if (s && noLugar(s, lugar) && noLugar(s, lugar) === noLugar(x, lugar)) avisar('Essa imagem já estava no slide.');
  } catch (e) { mostrarRecusa(k, x.id, falha(e), id); } finally { baixando.delete(k); await window.ESC.lerEstado().catch(() => {}); casa.desenhar(); }
}
async function buscar(x, lugar, campo) {
  const { id } = casa.dados(), k = chaveDe('buscar', x.id, lugar), texto = campo.value.trim(); if (buscando.has(k)) return; recusas.delete(k);
  if (!texto) { recusas.set(k, 'Escreva o que você quer ver na imagem.'); casa.desenhar(); return casa.el().querySelector('[data-no-slide] textarea')?.focus(); }
  preencherRascunho(k, campo.value); // whatever happens, it is there
  buscando.add(k); await casa.fazer(async () => { try { casa.receber(await api.post(`/api/carrosseis/${encodeURIComponent(id)}/buscar`, { slide: x.id, texto })); buscas.set(k, texto); esquecer(k); fechar(x.id); } catch (e) { recusas.set(k, falha(e)); } }); buscando.delete(k);
  casa.desenhar();
}
const focar = seletor => casa.el().querySelector(seletor)?.focus();
// true: the click was from here.
export function cliqueNasImagens(d, b) {
  const x = casa.slide(); if (!x) return false;
  if (d.vaga !== undefined) { marcada = { slide: qualE(x.id), lugar: Number(d.vaga) }; casa.guardar(casa.dados().id).catch(e => avisar(e.message)); casa.desenhar(); }
  else if (d.usarFoto) { if (abertas.get(qualE(x.id)) === 'fotos') fechar(x.id); casa.mudar({ tipo: 'imagem', slide: x.id, lugar: lugarDe(x), foto: d.usarFoto }, b); }
  else if (d.ferramenta) { const era = abertas.get(qualE(x.id)) === d.ferramenta; if (era) fechar(x.id); else abertas.set(qualE(x.id), d.ferramenta); casa.desenhar(); if (!era) focar('[data-no-slide] :is(input, textarea)'); }
  else if (d.fecharFerramenta !== undefined) { const qual = abertas.get(qualE(x.id)); recusas.delete(chaveDe(qual, x.id, lugarDe(x))); fechar(x.id); casa.desenhar(); focar(`[data-ferramenta="${qual}"]`); }
  else return false;
  return true;
}
export function enviarNasImagens(form) {
  const x = casa.slide(), lugar = Number(form.dataset.lugar); if (!form.dataset.noSlide || !x) return false;
  if (form.dataset.noSlide === 'link') usarLink(x, lugar); else buscar(x, lugar, form.querySelector('textarea')); return true;
}
// Of a pair, the other one takes the place of the one that left, under the same button: a double click takes only one.
export function tirarImagem(x, b) { if (segueNoMesmoPonto()) return; const lugar = lugarDe(x); marcada = { slide: null, lugar: 0 }; casa.mudar({ tipo: 'imagem', slide: x.id, lugar, foto: null }, b); }

export function iniciarImagens(daTela) {
  casa = daTela; const el = casa.el();
  const alvoDe = lugar => () => { const x = casa.slide(); return { id: casa.dados().id, slide: x.id, lugar: lugar(x) }; };
  // The slide that was clicked: another one, or another carousel, may be on the screen when the photo arrives.
  const campo = { aceita: 'image/*',
    sumiu({ id, slide }) { const v = window.ESC.ultimoEstado.videos.find(x => x.id === id), d = casa.dados();
      return v?.etapa !== 'aprovacao-pacote' ? 'Esse carrossel não está mais esperando você.' : d.id === id && !d.slides.some(x => x.id === slide) ? 'Esse slide não está mais no carrossel.' : null; },
    async enviar([f], { id, slide, lugar }) {
      enviando++; casa.desenhar(); casa.travar();
      await casa.fazer(async () => { const foto = await api.uploadFoto(f), r = await api.post(`/api/carrosseis/${encodeURIComponent(id)}/mudar`, { tipo: 'imagem', slide, lugar, foto: foto.id }); if (casa.dados().id === id) casa.receber(r); }); enviando--; casa.desenhar();
    } };
  campoDeArquivo('foto-do-slide', { ...campo, alvo: alvoDe(lugarDe) });
  campoDeArquivo('foto-sua', { ...campo, alvo: alvoDe(x => (x.temFoto && !x.segunda ? 1 : 0)) }); // next to the one that is there, if any
  // A photo deleted from the collection may have left no copy to look at: the slide still has it.
  el.addEventListener('error', e => { if (e.target.matches?.('.mini-foto img, .vaga img, [data-ponto] img')) e.target.closest('button, .ponto-da-foto').classList.add('sem-ver'); }, true);
  let mao = false;
  const irPro = e => { const b = el.querySelector('[data-ponto] img').getBoundingClientRect(); mudarPonto((e.clientX - b.left) / b.width * 100, (e.clientY - b.top) / b.height * 100); };
  el.addEventListener('pointerdown', e => { const c = e.target.closest('[data-ponto]'); if (!c || e.button) return; c.setPointerCapture(e.pointerId); mao = true; irPro(e); });
  el.addEventListener('pointermove', e => { if (mao && el.querySelector('[data-ponto]')) irPro(e); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => { mao = false; });
  el.addEventListener('keydown', e => {
    const seta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!seta || !e.target.matches('[data-ponto]')) return;
    e.preventDefault(); e.stopPropagation(); const p = pontoDe(casa.slide()); mudarPonto(p.x + seta[0] * PASSO, p.y + seta[1] * PASSO);
  });
}
