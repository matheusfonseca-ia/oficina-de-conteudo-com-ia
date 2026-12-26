// The slides of a carousel on its final screen, inside the room of Postagem: one slide at a time, the order and what applies to all of
// them on one side; the texts and the picture of that slide on the other, above the captions. A text saves itself shortly after the last key; every change makes the
// picture again. While something is still being saved or drawn, nothing can be approved or downloaded. A Tweet has one text for each slide, up to
// two pictures (src/imagens-do-slide.js), the story behind it and its warnings (src/de-onde-veio.js); what is seldom used is folded (`dobra`).
import { api } from './api.js';
import { botaoDeArquivo } from './arquivo.js';
import { CHAMADAS, limparCampos, MAX_SLIDES, MIN_SLIDES, OBJETIVOS, TIPOS, VISUAIS, letras, tipoDe } from '../lib/carrossel.mjs';
import { mudandoSlides } from '../lib/esperando.mjs';
import { ehCarrossel, podeDesfazer } from '../lib/ficha.mjs';
import { letrasDoTweet, limparTweet } from '../lib/tweet.mjs';
import { enderecoDoSlide } from './cartoes.js';
import { conferir } from './conferir.js';
import { antesDeAprovar, comAviso, daTarefa, deOndeVeio, listaDeAvisos, motivoDe, recadosDeAgora, tarefaDe } from './de-onde-veio.js';
import { estilosAprovados } from './estilos-de-carrossel.js';
import { segueNoMesmoPonto } from './cliques.js';
import { abrirSala } from './janela.js';
import { cliqueNasImagens, enviarNasImagens, enviandoImagem, guardarPonto, imagemDoEstilo, imagemOcupada, imagensDoTweet, iniciarImagens, lerFotos, pintarPonto, tirarImagem } from './imagens-do-slide.js';
import { alternarNegrito, estaEmNegrito } from './negrito.js';
import { perguntarCarrossel } from './novo-carrossel.js';
import { perfilGuardado, temFoto } from './perfil-do-tweet.js';
import { avisar, comeco, copiar, esc, esquecer, plural, rascunho, tambemGuarda, temRascunho } from './util.js';

const ESPERA_DA_DIGITACAO = 600, NOVA_TENTATIVA = 3000;
const cada = id => `/api/carrosseis/${encodeURIComponent(id)}`;
let s = null, dados = null, lidoEm = null, lendo = false, falhou = null; // `dados`: what the server says about the open carousel
let alcance = 'slide';
const dobras = new Set(), lidos = new Set(); // the folded parts that are open; the messages of the Oficina he said he has read (doRecado)
const naTela = new Map(), ultimas = new Map(); // carousel → slide · slide → last picture seen
// Field → { id, slide, campo, lista, valor }, a text that only this page has. `digitados`: on its way to the server. `naoFoi`: the carousel left the approval
// before it got there; it goes back to the way when the carousel is back. Both hold the approval, whatever the slide on the screen is.
const digitados = new Map(), naoFoi = new Map();
const semLugar = new Map(); // carousel → field → the text whose slide (or field) is gone, for her to copy
const porGuardar = () => digitados.size + naoFoi.size + semLugar.size > 0;
tambemGuarda(porGuardar); // an update waits: it never reloads the page with one of these, so it never makes the browser ask
addEventListener('beforeunload', e => { if (porGuardar()) e.preventDefault(); });
let relogio = null, salvando = null;

const soAqui = id => [digitados, naoFoi].some(l => [...l.values()].some(d => d.id === id));
export const travado = v => ehCarrossel(v) && (dados?.id !== v.id || dados.pendente || !!dados.erro || soAqui(v.id) || !!salvando || imagemOcupada());
export const porQueTravado = v => (soAqui(v.id) || salvando ? 'Seu texto ainda não foi guardado' : 'Espere a imagem nova dos slides ficar pronta');
export const imagensFalharam = v => dados?.id === v.id && !!dados.erro; // "Tentar de novo" is what there is to do
const slideAtual = () => dados?.slides.find(x => x.id === naTela.get(dados.id)) || dados?.slides[0];
const ehTweet = () => dados?.visual === 'tweet';
const chaveDo = (slide, campo) => `slide-${dados.id}-${slide}-${campo}`;

// ---- drawing ----
const avisosDo = x => x.avisos.map(a => `<div class="aviso-do-slide">${esc(motivoDe(dados, a))}</div>`).join('');
function mostrador(v, x, i, avisos = avisosDo(x)) {
  const total = dados.slides.length, src = x.digital && enderecoDoSlide(v.id, x.id, x.digital), chave = `${v.id}/${x.id}`;
  if (x.pronta) ultimas.set(chave, src);
  const vista = x.pronta ? src : ultimas.get(chave), seta = (d, texto, rotulo) => { const alvo = dados.slides[i + d]; return `<button class="seta" data-foco="slide${d}" ${alvo ? `data-slide="${esc(alvo.id)}"` : 'disabled'} aria-label="${rotulo}" title="${rotulo}">${texto}</button>`; };
  return `<div class="slide-atual">${avisos}
    <div class="moldura${x.pronta ? '' : ' saindo'}">${vista ? `<img src="${esc(vista)}" alt="Slide ${i + 1}">` : ''}${x.pronta || dados.erro ? '' : '<span>Refazendo a imagem…</span>'}</div>
    <div class="passar">${seta(-1, '‹', 'Slide anterior')}<span>${ehTweet() ? `Slide ${i + 1} de ${total}` : `${i + 1} de ${total} · ${esc(tipoDe(x.tipo).nome)}`}</span>${seta(1, '›', 'Próximo slide')}</div></div>`;
}
const tira = (v, atual) => `<div class="tira">${dados.slides.map((x, i) => `<button data-slide="${esc(x.id)}" data-foco="tira-${esc(x.id)}" class="${[x.id === atual.id ? 'aqui' : '', x.avisos.length ? 'com-aviso' : ''].filter(Boolean).join(' ')}" aria-label="Slide ${i + 1}${x.avisos.length ? ', com aviso' : ''}">${x.pronta || ultimas.has(`${v.id}/${x.id}`) ? `<img src="${esc(x.pronta ? enderecoDoSlide(v.id, x.id, x.digital) : ultimas.get(`${v.id}/${x.id}`))}" alt="">` : ''}<i>${i + 1}</i></button>`).join('')}</div>`;
function camposDo(x) {
  return Object.entries(tipoDe(x.tipo).campos).map(([k, c]) => {
    const max = x.limites[k], valor = c.lista ? x.campos[k].join('\n') : x.campos[k], comum = `data-campo-slide="${k}" data-do-slide="${esc(x.id)}" data-rascunho="${esc(chaveDo(x.id, k))}"`;
    const dica = c.lista ? `Um por linha, de ${c.de} a ${c.ate}` : c.opcional ? 'Opcional' : '';
    return `<label class="campo-do-slide"><span>${esc(c.nome)}${dica ? ` <small>${dica}</small>` : ''}<i class="conta-letras" data-max="${max}"${c.lista ? ` data-ate="${c.ate}"` : ''}></i></span><textarea ${comum} rows="${c.lista ? Math.min(5, Math.max(3, x.campos[k].length + 1)) : max > 100 ? 3 : max > 40 ? 2 : 1}">${esc(valor)}</textarea></label>`;
  }).join('');
}
const NO_MAC = /Mac|iPhone|iPad/.test(navigator.platform), ATALHO = NO_MAC ? '⌘B' : 'Ctrl+B';
// While the cursor is in the text, the field is drawn with what it had when it came: what the server keeps meanwhile does not make another one, and
// the undo of the keyboard goes on working. For the same reason what changes as she types is in pieces of its own (data-parte).
const noCampo = new Map(); // field → the text it was drawn with
function textoNoCampo(x) { const k = chaveDo(x.id, 'texto'); if (!noCampo.has(k) || document.activeElement?.dataset?.rascunho !== k) noCampo.set(k, x.campos.texto); return noCampo.get(k); }
// What she typed is kept, or is not worth any more: from here on the field shows what the server has.
const soltarCampo = k => { esquecer(k); noCampo.delete(k); naoFoi.delete(k); };
// The HTML of the field may be the same as before with another text in it (typed, saved and then undone), so its text is looked at after every drawing:
// what is on the screen is what is kept, or on its way there. A text that already was kept, and is another there now, was changed somewhere else (a
// second tab, the phone): sending it back would never end between the two pages.
const noTexto = v => (Array.isArray(v) ? v.join('\n') : v), proServidor = (lista, valor) => (lista ? valor.split('\n') : valor);
function conferirCampo(c) {
  const { rascunho: k, campoSlide: campo } = c.dataset, x = dados.slides.find(y => y.id === c.dataset.doSlide); if (!x || k !== chaveDo(x.id, campo) || x.campos[campo] === undefined || digitados.has(k) || naoFoi.has(k) || salvando) return;
  const guardado = noTexto(x.campos[campo]); if (temRascunho(k)) { if (noTexto(limparCampos(x.tipo, { [campo]: proServidor(Array.isArray(x.campos[campo]), c.value) })[campo]) === guardado) return; soltarCampo(k); }
  if (c.value === guardado) return;
  const { selectionStart: a, selectionEnd: b } = c, comFoco = document.activeElement === c; c.value = guardado; if (comFoco) c.setSelectionRange(a, b);
}
// One text, with its paragraphs. The ** stay in it: what is between them is bold on the slide.
const textoDoTweet = x => `<div class="campo-do-slide do-tweet-inteiro"><div class="ferramentas-do-texto"><button data-slide-acao="negrito" aria-pressed="false" title="Negrito (${ATALHO})"><b>Negrito</b></button><i class="conta-letras" data-max="${x.limites.texto}" data-tweet></i></div>
  <textarea data-campo-slide="texto" data-do-slide="${esc(x.id)}" data-rascunho="${esc(chaveDo(x.id, 'texto'))}" rows="5" aria-label="Texto do slide">${esc(textoNoCampo(x))}</textarea><small>O que está entre ** e ** sai em negrito no slide.</small></div>`;
const fotoSua = x => (x.fotoSua ? `<div class="foto-sua"><span>Aqui cabe uma foto sua: <b>${esc(x.fotoSua)}</b></span><div class="acoes">${botaoDeArquivo('foto-sua', enviandoImagem() ? 'Enviando…' : 'Mandar a foto', { ocupado: enviandoImagem() })}<button data-slide-acao="dispensar-foto">Não precisa</button></div></div>` : '');
function ordemDo(x, i) {
  const n = dados.slides.length, capa = i === 0 && !ehTweet(), cheio = n >= MAX_SLIDES, maximo = `Já tem ${MAX_SLIDES} slides, o máximo`;
  const novo = ehTweet() ? `<div class="acoes"><button data-slide-acao="novo"${cheio ? ' disabled' : ''}>${cheio ? maximo : 'Pôr um slide novo depois deste'}</button></div>`
    : `<select data-novo-slide aria-label="Pôr um slide novo depois deste"${cheio ? ' disabled' : ''}><option value="">${cheio ? maximo : 'Pôr um slide novo depois deste…'}</option>${Object.entries(TIPOS).filter(([t]) => t !== 'capa').map(([t, { nome }]) => `<option value="${t}">${esc(nome)}</option>`).join('')}</select>`;
  return `<div class="acoes"><button data-slide-acao="antes" data-foco="antes"${capa || i === (ehTweet() ? 0 : 1) ? ' disabled' : ''}>← Pra antes</button><button data-slide-acao="depois" data-foco="depois"${capa || i === n - 1 ? ' disabled' : ''}>Pra depois →</button><button data-slide-acao="tirar"${capa || n <= MIN_SLIDES ? ' disabled' : ''}>Tirar este slide</button></div>
    ${novo}${capa ? '<div class="etapa">A capa é sempre o primeiro slide.</div>' : ''}`;
}
// ---- the whole carousel ----
const DESFAZ = { pedido: 'a mudança pedida', imagem: 'a busca de imagem', objetivo: 'a troca de objetivo', visual: 'a troca de visual', historia: 'a troca de história', estilo: 'a troca de estilo' };
const nomeDoDesfazer = v => { const m = v.carrossel?.desfaz; return DESFAZ[m] && (ehTweet() || ['imagem', 'visual', 'historia'].includes(m)) ? `Desfazer ${DESFAZ[m]}` : 'Desfazer'; };
const doObjetivo = () => `${esc(OBJETIVOS[dados.objetivo])} · ${esc(CHAMADAS[dados.chamada.para])}${dados.chamada.palavra ? `: <b>${esc(comeco(dados.chamada.palavra))}</b>` : ''}<br>${dados.chamada.entrega ? `A pessoa recebe: ${esc(comeco(dados.chamada.entrega))}<br>` : ''}<button class="link" data-slide-acao="objetivo">Trocar o objetivo ou a chamada</button>`;
const semEstilo = () => ehTweet() && !window.ESC.ultimoEstado?.estilosDeCarrossel?.aprovados;
const outroVisual = () => (ehTweet() ? 'estilo' : 'tweet');
const linhaDoVisual = () => `${VISUAIS[dados.visual]}<br><button class="link" data-slide-acao="trocar-visual"${semEstilo() ? ' disabled' : ''}>Trocar o visual</button>${semEstilo() ? '<div class="etapa">Crie o seu estilo primeiro. <button class="link" data-acao="estilo-de-carrossel" data-estilo="">Ir pros estilos</button></div>' : ''}`;
const linha = (nome, html) => `<div class="linha-do-conjunto"><span>${nome}</span><div>${html}</div></div>`;
const refazer = () => `<details class="dobra" data-dobra="refazer"${dobras.has('refazer') ? ' open' : ''}><summary><b>Refazer de outro jeito</b> <span>${dados.podeContarOutra ? 'história, ' : ''}visual, objetivo</span></summary>
  ${dados.podeContarOutra ? linha('História', `${dados.historia ? `${esc(dados.historia)}<br>` : ''}<button class="link" data-slide-acao="outra-historia">Contar outra história</button>`) : ''}${linha('Visual', linhaDoVisual())}${linha('Objetivo', doObjetivo())}</details>`;
function doConjunto(v) {
  const id = `slides-${v.id}`, chave = `pedido-${v.id}`, usado = dados.estilo; if (rascunho(chave).trim()) s.modificando.add(id);
  if (s.modificando.has(id)) return `<div class="ficha mudanca"><h3>O que mudar nos slides?</h3><textarea data-rascunho="${esc(chave)}" rows="3" placeholder="Ex.: mais direto, troca o exemplo, junta os dois últimos" aria-label="O que mudar nos slides"></textarea>
      <div class="pilulas perguntas"><label><input type="radio" name="alcance" data-alcance="slide"${alcance === 'slide' ? ' checked' : ''}>Só no slide da tela</label><label><input type="radio" name="alcance" data-alcance="todos"${alcance === 'todos' ? ' checked' : ''}>No carrossel inteiro</label></div>
      <div class="acoes"><button data-desistir="${esc(id)}">Cancelar</button><button class="forte" data-slide-acao="pedir">Pedir a mudança</button></div><div class="etapa">Usa o Claude. As legendas ficam como estão, e dá pra desfazer.</div></div>`;
  // The version in use may be older than the approved one, or its style may be gone: the carousel keeps its own copy.
  const cabeca = `<h3>O carrossel inteiro</h3><div class="acoes"><button data-modificar="${esc(id)}">Modificar os slides</button>${podeDesfazer(v) ? `<button data-acao="desfazer-carrossel" title="Volta os slides e as legendas de antes da última mudança grande">${nomeDoDesfazer(v)}</button>` : ''}<button data-acao="baixar-slides" data-trava>Baixar</button></div>`;
  if (ehTweet()) return `<div class="ficha">${cabeca}${refazer()}</div>`;
  const outros = estilosAprovados().filter(e => !(e.id === usado?.id && e.versao === usado?.versao));
  return `<div class="ficha">${cabeca}
    <div class="linha-do-conjunto"><span>Estilo</span><select data-trocar-estilo aria-label="Estilo do carrossel"><option value="">${esc(comeco(usado?.nome))}</option>${outros.map(e => `<option value="${esc(e.id)}">${esc(comeco(e.nome))}${e.id === usado?.id ? ' (versão nova)' : ''}</option>`).join('')}</select></div>
    ${linha('Visual', linhaDoVisual())}${linha('Objetivo', doObjetivo())}</div>`;
}
// What the server has to say about the whole Tweet, with the way to what it talks about.
// The same words, said again, are news (`ditos`: when each one was last said). The ones he has read do not come back because another one came.
const doRecado = t => `${dados.id}/${dados.ditos?.[t] ?? 0}/${t}`, recadosAbertos = () => recadosDeAgora(dados).filter(t => !lidos.has(doRecado(t)));
function botoesDoRecado(t, i) {
  const n = Number(/ponha no slide (\d+)/.exec(t)?.[1]), alvo = n && dados.slides[n - 1];
  return [dados.podeContarOutra && /Contar outra história|qual história você quer|pesquisa de outra história/.test(t) && `<button data-slide-acao="outra-historia" data-foco="recado-historia-${i}">Contar outra história</button>`,
    /Trocar o visual/.test(t) && !semEstilo() && `<button data-slide-acao="trocar-visual" data-foco="recado-visual-${i}">Trocar o visual</button>`, /De onde veio/.test(t) && `<button data-slide-acao="ver-veio" data-foco="recado-veio-${i}">Ver De onde veio</button>`, alvo && `<button data-slide="${esc(alvo.id)}" data-foco="recado-slide-${i}">Ir pro slide ${n}</button>`].filter(Boolean).join('');
}
// One is a line with its button. Several are one line that opens, so that the slide is still what she sees first; whoever does not open it reads them before approving.
const LI = '<button data-slide-acao="li-o-recado">Entendi</button>';
function recadoDoTweet() {
  const l = recadosAbertos(), um = (t, i, mais = '') => { const b = botoesDoRecado(t, i) + mais; return `<span>${esc(t)}</span>${b ? `<div class="acoes">${b}</div>` : ''}`; };
  return `${!l.length ? '' : l.length === 1 ? `<div class="recado-geral">${um(l[0], 0, LI)}</div>` : `<details class="recado-geral dobra varios" data-dobra="recados-${esc(dados.id)}"${dobras.has(`recados-${dados.id}`) ? ' open' : ''}><summary><b>A Oficina deixou ${l.length} recados</b> <span>sobre este carrossel</span></summary><ul class="recados">${l.map((t, i) => `<li>${um(t, i)}</li>`).join('')}</ul><div class="acoes">${LI}</div></details>`}${listaDeAvisos(dados)}`;
}
// What the room is doing with the slides that are still on the screen, and how long it may take.
export function oQueAnda(v) {
  if (!dados || dados.id !== v.id) return ''; const n = dados.slides.findIndex(x => x.id === v.buscaDeImagem?.slide) + 1;
  const t = v.buscaDeImagem ? `${n ? `Só no slide ${n}: ` : ''}“${comeco(v.buscaDeImagem.texto)}”` : v.outraHistoria ? 'Contando outra história. Costuma levar uns 10 minutos, e até lá os slides daqui ficam como estão.'
    : v.trocaDeVisual ? `Passando pro visual ${VISUAIS[v.trocaDeVisual]}. Costuma levar de 5 a 8 minutos, e até lá os slides daqui ficam como estão.` : '';
  return t ? `<div class="etapa andando">${esc(t)}</div>` : '';
}
// The slide she was writing in is gone, taken out in another page: what she wrote has nowhere to go, and it is said once, with the text.
function textoSemLugar() {
  const l = [...(semLugar.get(dados?.id)?.values() || [])]; if (!l.length) return '';
  return `<div class="recado-geral sem-lugar" role="alert"><span>${l.length > 1 ? 'Os slides em que você escreveu foram tirados ou mudaram em outra página, e estes textos não foram guardados.' : 'O slide em que você escreveu foi tirado ou mudou em outra página, e este texto não foi guardado.'} Copie, se ainda precisar.</span><blockquote>${l.map(t => esc(t)).join('\n\n')}</blockquote><div class="acoes"><button data-slide-acao="copiar-sem-lugar">Copiar o texto</button><button data-slide-acao="fechar-sem-lugar">Fechar</button></div></div>`;
}
// → { geral, slides, textos }: what is about all of it, over the two sides. `mexer`: the carousel waits for the approval. Without it the slides are only to be seen.
export function doCarrossel(secao, v, mexer) {
  s = secao; const so = slides => ({ geral: dados?.id === v.id ? textoSemLugar() : '', slides, textos: '' });
  if (dados?.id !== v.id) return so(falhou === v.id ? '<div class="ficha"><div class="erro">Não consegui abrir os slides.</div><div class="acoes"><button data-slide-acao="abrir-de-novo">Tentar de novo</button></div></div>' : '<div class="ficha"><div class="trabalho">Abrindo os slides…</div></div>');
  if (!dados.slides.length) return so('');
  const x = slideAtual(), i = dados.slides.indexOf(x);
  const recado = dados.recado && mexer && !ehTweet() ? `<div class="aviso-sala">${esc(dados.recado)}${dados.recadoDoEstilo ? `<div class="acoes"><button data-acao="estilo-de-carrossel" data-estilo="${esc(dados.estilo?.id || '')}">Mudar o estilo</button></div>` : ''}</div>` : '';
  const erro = dados.erro && mexer ? `<div class="ficha"><div class="erro">${esc(dados.erro)}</div><div class="acoes"><button class="forte" data-acao="refazer-imagens">Tentar de novo</button></div></div>` : '';
  if (!mexer) return so(`<div class="slides-do-post${ehTweet() ? ' de-tweet' : ''}">${mostrador(v, x, i)}${tira(v, x)}${v.etapa === 'aprovacao-pacote' || mudandoSlides(v) || v.etapa === 'postagem' ? '' : '<div class="acoes"><button data-acao="baixar-slides">Baixar os slides</button></div>'}</div>`);
  const slides = `<div class="slides-do-post${ehTweet() ? ' de-tweet' : ''}">${mostrador(v, x, i, ehTweet() ? '' : undefined)}${tira(v, x)}</div><div class="ficha"><h3>Este slide</h3>${ordemDo(x, i)}</div>${doConjunto(v)}`, veio = deOndeVeio(dados, dobras.has('veio'));
  // In a Tweet the warnings are next to the text they are about: over the picture they would move the arrows from under the mouse of who goes through the slides.
  if (ehTweet()) return { geral: textoSemLugar() + recadoDoTweet(), slides, textos: `${erro}<div class="ficha do-texto"><div data-parte="avisos">${avisosDo(x)}</div><h3>Texto do slide ${i + 1}</h3><div data-parte="campo">${textoDoTweet(x)}</div><div data-parte="tarefa">${tarefaDe(dados)?.slide === x.id ? daTarefa(dados) : ''}${fotoSua(x)}</div><div data-parte="imagens">${imagensDoTweet(x)}</div></div><div data-parte="veio">${veio}</div>` };
  return { geral: textoSemLugar(), slides, textos: `${recado}${erro}<div class="ficha"><h3>${i ? `Textos do slide ${i + 1}` : 'Textos da capa'}</h3>${camposDo(x)}${imagemDoEstilo(x)}</div>${veio}` };
}
export function avisosDosSlides() { const n = (dados?.slides || []).filter(x => x.avisos.length).length; return n ? `<div class="etapa explica">${plural(n, 'slide tem um aviso', 'slides têm aviso')} em amarelo. Dá pra aprovar assim mesmo.</div>` : ''; }
// After every drawing: what is locked and the count of letters do not go into the HTML that the section compares.
export function pintarCarrossel(el, v) {
  if (!v || !ehCarrossel(v)) return;
  if (dados?.id === v.id) { if (voltarPraFila()) salvarTextos(); for (const c of el.querySelectorAll('[data-campo-slide]')) conferirCampo(c); }
  const t = travado(v); for (const b of el.querySelectorAll('[data-trava]')) { b.disabled = t; b.title = t ? porQueTravado(v) : ''; }
  for (const c of el.querySelectorAll('[data-campo-slide]')) contar(c);
  pintarPonto(el); pintarNegrito();
}
function contar(c) {
  const conta = c.closest('.campo-do-slide').querySelector('.conta-letras'), max = Number(conta.dataset.max);
  if (conta.dataset.tweet !== undefined) { const n = letrasDoTweet(limparTweet(c.value)); conta.textContent = `${n} de ${max}`; conta.classList.toggle('passou', n > max); return; }
  const itens = conta.dataset.ate ? c.value.split('\n').filter(t => t.trim()) : null, maior = itens ? Math.max(0, ...itens.map(letras)) : letras(c.value);
  conta.textContent = itens ? `${maior} de ${max} no maior` : `${maior} de ${max}`; conta.classList.toggle('passou', maior > max || (itens && itens.length > Number(conta.dataset.ate)));
}

// ---- reading ----
const receber = d => { if (dados?.id !== d.id || d.revisao >= dados.revisao) { dados = d; lidoEm = null; } }; // an answer that arrives late does not bring the old slides back
async function ler(id) {
  if (lendo) return; lendo = true;
  try { receber(await api.get(cada(id))); falhou = null; } catch (e) { if (dados?.id !== id) falhou = id; throw e; } finally { lendo = false; }
}
export async function atualizarCarrossel(estado, id) {
  const v = estado.videos.find(x => x.id === id); if (!v || !ehCarrossel(v)) return;
  if (dados && dados.id !== id) { await salvarTextos(); }
  const chave = JSON.stringify([id, v.etapa, v.trabalhando, v.carrossel, v.imagens, v.capaEm]);
  let mudou = false;
  if (await lerFotos(estado.fotos?.rev)) mudou = true;
  if (dados?.id !== id || chave !== lidoEm || dados.pendente) { await ler(id); lidoEm = chave; mudou = true; }
  if (mudou) s?.desenhar();
}

// ---- texts ----
const travar = () => { for (const b of s.el.querySelectorAll('[data-trava]')) b.disabled = true; };
function digitou(c) {
  naoFoi.delete(c.dataset.rascunho); digitados.set(c.dataset.rascunho, { id: dados.id, slide: c.dataset.doSlide, campo: c.dataset.campoSlide, lista: !!tipoDe(dados.slides.find(x => x.id === c.dataset.doSlide)?.tipo)?.campos[c.dataset.campoSlide]?.lista, valor: c.value }); contar(c); travar();
  clearTimeout(relogio); relogio = setTimeout(salvarTextos, ESPERA_DA_DIGITACAO);
}
const naAprovacao = id => window.ESC.ultimoEstado?.videos.find(x => x.id === id)?.etapa === 'aprovacao-pacote';
// What could not be kept goes to the server again as soon as its carousel is back, whatever the slide on the screen is. → was there any?
function voltarPraFila() { const l = [...naoFoi].filter(([, d]) => naAprovacao(d.id)); for (const [k, d] of l) { naoFoi.delete(k); if (!digitados.has(k)) digitados.set(k, d); } return l.length > 0; }
// The text is in a box at the top of its carousel: she is taken there, or told where it is.
function dizerQueNaoFoi(id) {
  if (!s.vendo(id)) return avisar('Um texto seu não foi guardado. Ele está no alto do carrossel em que você escreveu, pra copiar.', 'Ver', () => abrirSala('postagem', { item: id }));
  avisar('Um texto seu não foi guardado. Ele está no alto da tela, pra copiar.'); s.desenhar(); const r = s.el.querySelector('.rolagem'); if (r) r.scrollTop = 0;
}
// Saves what was typed. One sending at a time; what is typed meanwhile goes in the next one.
export function salvarTextos() {
  clearTimeout(relogio); voltarPraFila();
  return (salvando ||= (async () => {
    const falhou = new Map(); let proximo, perdeu = null; // `perdeu`: the carousel of a text that has nowhere to go. `falhou`: of this time, text → why. The others still go
    while ((proximo = [...digitados].find(([, d]) => !falhou.has(d)))) {
      const [k, d] = proximo;
      try {
        const r = await api.post(`${cada(d.id)}/mudar`, { tipo: 'texto', slide: d.slide, campos: { [d.campo]: proServidor(d.lista, d.valor) } }); if (dados?.id === d.id) receber(r);
        if (digitados.get(k) === d) { digitados.delete(k); if (document.activeElement?.dataset?.rascunho !== k) soltarCampo(k); } // in the field, what was typed rules (a space at the end)
      } catch (e) {
        // The slide, or the field, is not there any more: trying again would never work.
        if (e.status === 404) { const { id, valor } = digitados.get(k) || d; perdeu = { id: perdeu?.id, ...(valor.trim() && { id }) }; digitados.delete(k); soltarCampo(k); if (valor.trim()) semLugar.set(id, new Map(semLugar.get(id)).set(k, valor)); }
        else if (naAprovacao(d.id)) falhou.set(d, e instanceof TypeError ? 'Não consegui falar com a Oficina. Seu texto está aqui, e vai sozinho quando ela voltar.' : e.message);
        else if (digitados.get(k) === d) { digitados.delete(k); naoFoi.set(k, d); avisar('Seu último texto ainda não foi guardado, porque o carrossel saiu da aprovação. Se ele voltar pra lá, a Oficina guarda.'); }
      }
    }
    if (perdeu) await ler(dados.id).catch(() => {}); // the slides of now
    if (falhou.size) { avisar([...falhou.values()][0]); relogio = setTimeout(salvarTextos, NOVA_TENTATIVA); }
    if (perdeu?.id) dizerQueNaoFoi(perdeu.id);
  })().finally(() => { salvando = null; s?.desenhar(); }));
}
// ---- bold ----
const campoDoTweet = () => s?.el.querySelector('.do-tweet-inteiro textarea');
function pintarNegrito() { const c = campoDoTweet(), b = s?.el.querySelector('[data-slide-acao="negrito"]'); if (c && b) { const sim = String(document.activeElement === c && estaEmNegrito(c.value, c.selectionStart, c.selectionEnd)); if (b.ariaPressed !== sim) b.ariaPressed = sim; } }
function negritar() {
  const c = campoDoTweet(); if (!c) return; const r = alternarNegrito(c.value, c.selectionStart, c.selectionEnd); c.focus({ preventScroll: true });
  if (!r) return avisar('Selecione as palavras que vão ficar em negrito.');
  // Only the stretch that changed, as if it had been typed: the undo of the keyboard goes on working.
  const era = c.value; let a = 0, b = 0; while (a < era.length && era[a] === r.texto[a]) a++; while (b < Math.min(era.length, r.texto.length) - a && era.at(-1 - b) === r.texto.at(-1 - b)) b++;
  const novo = r.texto.slice(a, r.texto.length - b); c.setSelectionRange(a, era.length - b);
  if (!document.execCommand(novo ? 'insertText' : 'delete', false, novo) || c.value !== r.texto) { c.value = r.texto; c.dispatchEvent(new Event('input', { bubbles: true })); }
  c.setSelectionRange(r.de, r.ate); pintarNegrito();
}
function esquecerTextos() { for (const l of [digitados, naoFoi]) for (const [k, d] of l) if (d.id === dados?.id) { l.delete(k); soltarCampo(k); } for (const x of dados?.slides || []) for (const k of Object.keys(tipoDe(x.tipo).campos)) soltarCampo(chaveDo(x.id, k)); }

// ---- clicks ----
// What was typed goes first; then the change, and the screen shows it right away.
// What was typed in this carousel is kept before anything takes it out of the approval.
export async function guardarDigitado(id) { if (dados?.id !== id) return; await salvarTextos(); await guardarPonto(); if ([...digitados.values()].some(d => d.id === id)) throw new Error('O último texto ainda não foi guardado. Tente de novo.'); }
const fazer = (fn, b = null) => s.fazer(async () => { await guardarDigitado(dados?.id); await fn(); }, b);
const mudar = (corpo, b) => fazer(async () => { receber(await api.post(`${cada(dados.id)}/mudar`, corpo)); }, b);
const irProSlide = id => { naTela.set(dados.id, id); s.desenhar(); s.el.querySelector('.rolagem').scrollTop = 0; };
let criando = false; // a new slide on its way
const CLIQUES = {
  negrito: negritar, 'dispensar-foto': (b, x) => mudar({ tipo: 'dispensar-foto', slide: x.id }, b),
  // The new slide opens with the same button under the mouse: the second click of a double one is not another slide.
  novo: async (b, x) => { if (criando || segueNoMesmoPonto()) return; criando = true; const tinha = new Set(dados.slides.map(y => y.id)); try { if (!await mudar({ tipo: 'novo', depois: x.id }, b)) return; } finally { criando = false; } const novo = dados.slides.find(y => !tinha.has(y.id)); if (novo) irProSlide(novo.id); campoDoTweet()?.focus(); },
  'li-o-recado': () => { for (const t of recadosAbertos()) lidos.add(doRecado(t)); s.desenhar(); },
  'copiar-sem-lugar': async b => { try { await copiar([...semLugar.get(dados.id).values()].join('\n\n')); avisar('Texto copiado.'); } catch (e) { avisar(e.message); } }, 'fechar-sem-lugar': () => { semLugar.delete(dados.id); s.desenhar(); },
  'ver-veio': () => { dobras.add('veio'); s.desenhar(); const d = s.el.querySelector('[data-dobra="veio"]'); d?.scrollIntoView({ block: 'start' }); d?.querySelector('summary').focus({ preventScroll: true }); },
  'outra-historia': async b => { const { id } = dados, chave = `dica-${id}`;
    await conferir({ quem: b, titulo: 'Contar outra história', corpo: '<p>A Oficina procura outro caso real, sem repetir o de agora, e refaz o texto, as imagens e as legendas.</p><p><b>Usa o Claude e costuma levar uns 10 minutos.</b> Dá pra desfazer.</p>', botao: 'Contar outra história', desiste: 'Deixar como está',
      campo: { chave, rotulo: 'Tem alguma em mente? (opcional)', exemplo: 'Ex.: a do fundador do Nubank' }, enviar: async dica => { await guardarDigitado(id); receber(await api.post(`${cada(id)}/historia`, { dica })); esquecerTextos(); } }); await window.ESC.lerEstado(); s.desenhar(); },
  'trocar-visual': async b => { const { id } = dados, visual = outroVisual(), semRetrato = visual === 'tweet' && !temFoto() ? '<p>Você ainda não mandou a sua foto de perfil, então vai a primeira letra do seu nome. Dá pra mandar na sala Edição, em Sua marca.</p>' : '';
    await conferir({ quem: b, titulo: `Trocar pro visual ${VISUAIS[visual]}`, corpo: `<p>O texto, as imagens e as legendas são refeitos no outro visual, a partir do que está na tela agora.</p><p><b>Usa o Claude e costuma levar de 5 a 8 minutos.</b> Dá pra desfazer.</p>${semRetrato}`, botao: 'Trocar o visual', desiste: 'Deixar como está',
      enviar: async () => { await guardarDigitado(id); if (visual === 'tweet') await perfilGuardado(); receber(await api.post(`${cada(id)}/visual`, { visual })); esquecerTextos(); } }); await window.ESC.lerEstado(); s.desenhar(); },
  antes: (b, x, i) => mudar({ tipo: 'mover', slide: x.id, para: i - 1 }, b), depois: (b, x, i) => mudar({ tipo: 'mover', slide: x.id, para: i + 1 }, b),
  tirar: (b, x, i) => { if (Object.values(x.campos).flat().some(Boolean) && !confirm('Tirar este slide?\n\nO texto dele se perde.')) return; const vizinho = (dados.slides[i + 1] || dados.slides[i - 1]).id; mudar({ tipo: 'tirar', slide: x.id }, b).then(ok => { if (ok) { naTela.set(dados.id, vizinho); s.desenhar(); } }); },
  desenho: (b, x) => mudar({ tipo: 'imagem', slide: x.id, foto: 'desenho' }, b), 'sem-imagem': (b, x) => tirarImagem(x, b),
  'abrir-de-novo': b => { falhou = null; s.fazer(() => ler(s.aberta), b); },
  pedir: (b, x) => { const chave = `pedido-${dados.id}`, texto = rascunho(chave).trim(); if (!texto) return avisar('Escreva o que mudar nos slides.');
    fazer(async () => { receber(await api.post(`${cada(dados.id)}/pedir`, { texto, ...(alcance === 'slide' ? { slides: [x.id] } : {}) })); esquecerTextos(); esquecer(chave); s.modificando.delete(`slides-${dados.id}`); }, b); },
  objetivo: async () => { const { id, objetivo, chamada } = dados;
    await perguntarCarrossel({ chave: id, comVisual: false, titulo: 'Trocar o objetivo ou a chamada', sobre: 'Usa o Claude: refaz os textos, as imagens e as legendas. Dá pra desfazer.', objetivo, chamada, botao: 'Refazer o carrossel', enviar: async pedido => { await guardarDigitado(id); receber(await api.post(`${cada(id)}/objetivo`, pedido)); esquecerTextos(); } }); await window.ESC.lerEstado(); },
};
// true: the click was from here.
export function cliqueNoCarrossel(d, b) {
  if (d.slide) { naTela.set(dados.id, d.slide); salvarTextos(); guardarPonto().catch(e => avisar(e.message)); s.desenhar(); }
  else if (d.slideAcao) { const x = slideAtual(); CLIQUES[d.slideAcao](b, x, dados?.slides.indexOf(x)); }
  else return cliqueNasImagens(d, b);
  return true;
}
export const enviarNoCarrossel = enviarNasImagens;
// Before a Tweet goes out: what is still open in it and what it tells people to do. → may it go on? `fazer`: what the button that was clicked says.
export async function podeAprovar(v, fazer, quem) {
  if (dados?.id !== v.id || !ehTweet()) return true; const recados = recadosAbertos(), corpo = antesDeAprovar(dados, recados); if (!corpo) return true;
  const r = await conferir({ quem, titulo: `Antes de ${fazer.toLowerCase()}`, corpo, botao: comAviso(dados).length || recados.length ? `${fazer} assim mesmo` : `Já conferi, ${fazer.toLowerCase()}` });
  if (r?.slide) irProSlide(r.slide); return !!r?.ok;
}
export async function desfazerCarrossel(id) { clearTimeout(relogio); if (dados?.id === id) esquecerTextos(); const d = await api.post(`${cada(id)}/desfazer`); if (dados?.id === id) { receber(d); esquecerTextos(); } }
export function iniciarCarrossel(secao) {
  s = secao;
  s.el.addEventListener('input', e => { if (e.target.dataset?.campoSlide) digitou(e.target); });
  // Out of the field, what the server kept is what appears. A repaint also takes the focus out for an instant: only after it is known who has it.
  s.el.addEventListener('focusout', e => { const k = e.target.dataset?.campoSlide && e.target.dataset.rascunho; if (k) setTimeout(() => { if (!digitados.has(k) && !naoFoi.has(k) && document.activeElement?.dataset?.rascunho !== k) soltarCampo(k); }); });
  s.el.addEventListener('change', async e => {
    const c = e.target, d = c.dataset;
    if (d.alcance) alcance = d.alcance;
    else if (d.trocarEstilo !== undefined && c.value) { const estilo = c.value; c.blur(); if (!await mudar({ tipo: 'estilo', estilo })) c.value = ''; }
    else if (d.novoSlide !== undefined && c.value) { const modelo = c.value, tinha = new Set(dados.slides.map(x => x.id)), depois = slideAtual().id; c.value = ''; c.blur(); if (await mudar({ tipo: 'novo', modelo, depois })) { const novo = dados.slides.find(x => !tinha.has(x.id)); if (novo) naTela.set(dados.id, novo.id); s.desenhar(); } }
  });
  s.el.addEventListener('toggle', e => { const n = e.target.dataset?.dobra; if (n) dobras[e.target.open ? 'add' : 'delete'](n); }, true);
  // The focus, and with it the selection, stays in the text.
  s.el.addEventListener('mousedown', e => { if (e.target.closest('[data-slide-acao="negrito"]')) e.preventDefault(); });
  s.el.addEventListener('keydown', e => { if (e.key.toLowerCase() === 'b' && (NO_MAC ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey && e.target === campoDoTweet()) { e.preventDefault(); if (!e.repeat) negritar(); } });
  document.addEventListener('selectionchange', pintarNegrito);
  iniciarImagens({ el: () => s.el, dados: () => dados, slide: slideAtual, receber, fazer, mudar, travar, guardar: guardarDigitado, desenhar: () => s.desenhar() });
}
