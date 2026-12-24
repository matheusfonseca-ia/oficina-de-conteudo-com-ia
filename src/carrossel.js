// The slides of a carousel on its final screen, inside the room of Postagem: one slide at a time, the order and what applies to all of
// them on one side; the texts and the picture of that slide on the other, above the captions. A text saves itself shortly after the last key; every change makes the
// picture again. While something is still being saved or drawn, nothing can be approved or downloaded.
import { api } from './api.js';
import { botaoDeArquivo, campoDeArquivo } from './arquivo.js';
import { CHAMADAS, MAX_SLIDES, MIN_SLIDES, OBJETIVOS, TIPOS, letras, tipoDe } from '../lib/carrossel.mjs';
import { mudandoSlides } from '../lib/esperando.mjs';
import { ehCarrossel, podeDesfazer } from '../lib/ficha.mjs';
import { enderecoDoSlide } from './cartoes.js';
import { estilosAprovados } from './estilos-de-carrossel.js';
import { perguntarCarrossel } from './novo-carrossel.js';
import { avisar, comeco, esc, esquecer, plural, rascunho } from './util.js';

const ESPERA_DA_DIGITACAO = 600, NOVA_TENTATIVA = 3000;
const cada = id => `/api/carrosseis/${encodeURIComponent(id)}`;
let s = null, dados = null, lidoEm = null, lendo = false, falhou = null; // `dados`: what the server says about the open carousel
let fotos = [], fotosEm = null, escolhendoFoto = false, enviandoFoto = false, alcance = 'slide';
const naTela = new Map(), ultimas = new Map(), digitados = new Map(); // carousel → slide · slide → last picture seen · field → text not saved yet
let relogio = null, salvando = null;

export const travado = v => ehCarrossel(v) && (dados?.id !== v.id || dados.pendente || !!dados.erro || digitados.size > 0 || !!salvando);
export const imagensFalharam = v => dados?.id === v.id && !!dados.erro; // "Tentar de novo" is what there is to do
const slideAtual = () => dados?.slides.find(x => x.id === naTela.get(dados.id)) || dados?.slides[0];
const chaveDo = (slide, campo) => `slide-${dados.id}-${slide}-${campo}`;

// ---- drawing ----
function mostrador(v, x, i) {
  const total = dados.slides.length, src = x.digital && enderecoDoSlide(v.id, x.id, x.digital), chave = `${v.id}/${x.id}`;
  if (x.pronta) ultimas.set(chave, src);
  const vista = x.pronta ? src : ultimas.get(chave), seta = (d, texto, rotulo) => { const alvo = dados.slides[i + d]; return `<button class="seta" data-foco="slide${d}" ${alvo ? `data-slide="${esc(alvo.id)}"` : 'disabled'} aria-label="${rotulo}" title="${rotulo}">${texto}</button>`; };
  return `<div class="slide-atual">${x.avisos.map(a => `<div class="aviso-do-slide">${esc(a.motivo)}</div>`).join('')}
    <div class="moldura${x.pronta ? '' : ' saindo'}">${vista ? `<img src="${esc(vista)}" alt="Slide ${i + 1}">` : ''}${x.pronta || dados.erro ? '' : '<span>Refazendo a imagem…</span>'}</div>
    <div class="passar">${seta(-1, '‹', 'Slide anterior')}<span>${i + 1} de ${total} · ${esc(tipoDe(x.tipo).nome)}</span>${seta(1, '›', 'Próximo slide')}</div></div>`;
}
const tira = (v, atual) => `<div class="tira">${dados.slides.map((x, i) => `<button data-slide="${esc(x.id)}" data-foco="tira-${esc(x.id)}" class="${[x.id === atual.id ? 'aqui' : '', x.avisos.length ? 'com-aviso' : ''].filter(Boolean).join(' ')}" aria-label="Slide ${i + 1}${x.avisos.length ? ', com aviso' : ''}">${x.pronta || ultimas.has(`${v.id}/${x.id}`) ? `<img src="${esc(x.pronta ? enderecoDoSlide(v.id, x.id, x.digital) : ultimas.get(`${v.id}/${x.id}`))}" alt="">` : ''}<i>${i + 1}</i></button>`).join('')}</div>`;
function camposDo(x) {
  return Object.entries(tipoDe(x.tipo).campos).map(([k, c]) => {
    const max = x.limites[k], valor = c.lista ? x.campos[k].join('\n') : x.campos[k], comum = `data-campo-slide="${k}" data-do-slide="${esc(x.id)}" data-rascunho="${esc(chaveDo(x.id, k))}"`;
    const dica = c.lista ? `Um por linha, de ${c.de} a ${c.ate}` : c.opcional ? 'Opcional' : '';
    return `<label class="campo-do-slide"><span>${esc(c.nome)}${dica ? ` <small>${dica}</small>` : ''}<i class="conta-letras" data-max="${max}"${c.lista ? ` data-ate="${c.ate}"` : ''}></i></span><textarea ${comum} rows="${c.lista ? Math.min(5, Math.max(3, x.campos[k].length + 1)) : max > 100 ? 3 : max > 40 ? 2 : 1}">${esc(valor)}</textarea></label>`;
  }).join('');
}
function imagemDo(x) {
  const desenhado = x.desenho && !x.temFoto, botao = (acao, texto, marcado) => `<button data-slide-acao="${acao}" class="${marcado ? 'aqui' : ''}" aria-pressed="${marcado}">${texto}</button>`;
  const opcoes = [...new Set([...x.opcoes, ...(x.foto ? [x.foto] : [])])].filter(id => fotos.some(f => f.id === id));
  const mini = id => `<button data-usar-foto="${esc(id)}" class="mini-foto${x.foto === id ? ' aqui' : ''}" aria-pressed="${x.foto === id}" aria-label="${esc(comeco(fotos.find(f => f.id === id)?.descricao, 200) || 'Foto')}"><img src="/api/fotos/${encodeURIComponent(id)}?v=1" alt="" loading="lazy"></button>`;
  return `<div class="titulo-campo">Imagem</div><div class="imagens-do-slide">${opcoes.map(mini).join('')}${x.desenho || x.desenhoTirado ? botao('desenho', 'Desenho', desenhado) : ''}${botao('sem-imagem', 'Sem imagem', !x.temFoto && !desenhado)}</div>
    <div class="acoes">${fotos.length ? `<button data-slide-acao="ver-fotos">${escolhendoFoto ? 'Fechar as fotos' : 'Escolher uma foto minha'}</button>` : ''}${botaoDeArquivo('foto-do-slide', enviandoFoto ? 'Enviando…' : 'Mandar uma foto', { classe: 'botao', ocupado: enviandoFoto })}</div>
    ${escolhendoFoto ? `<div class="grade-de-fotos fotos-pra-escolher">${fotos.map(f => mini(f.id)).join('')}</div>` : ''}`;
}
function ordemDo(x, i) {
  const n = dados.slides.length, capa = i === 0, cheio = n >= MAX_SLIDES;
  return `<div class="acoes"><button data-slide-acao="antes" data-foco="antes"${capa || i === 1 ? ' disabled' : ''}>← Pra antes</button><button data-slide-acao="depois" data-foco="depois"${capa || i === n - 1 ? ' disabled' : ''}>Pra depois →</button><button data-slide-acao="tirar"${capa || n <= MIN_SLIDES ? ' disabled' : ''}>Tirar este slide</button></div>
    <select data-novo-slide aria-label="Pôr um slide novo depois deste"${cheio ? ' disabled' : ''}><option value="">${cheio ? `Já tem ${MAX_SLIDES} slides, o máximo` : 'Pôr um slide novo depois deste…'}</option>${Object.entries(TIPOS).filter(([t]) => t !== 'capa').map(([t, { nome }]) => `<option value="${t}">${esc(nome)}</option>`).join('')}</select>${capa ? '<div class="etapa">A capa é sempre o primeiro slide.</div>' : ''}`;
}
function doConjunto(v) {
  const id = `slides-${v.id}`, chave = `pedido-${v.id}`, usado = dados.estilo;
  if (s.modificando.has(id)) return `<div class="ficha mudanca"><h3>O que mudar nos slides?</h3><textarea data-rascunho="${esc(chave)}" rows="3" placeholder="Ex.: mais direto, troca o exemplo, junta os dois últimos" aria-label="O que mudar nos slides"></textarea>
      <div class="pilulas perguntas"><label><input type="radio" name="alcance" data-alcance="slide"${alcance === 'slide' ? ' checked' : ''}>Só no slide da tela</label><label><input type="radio" name="alcance" data-alcance="todos"${alcance === 'todos' ? ' checked' : ''}>No carrossel inteiro</label></div>
      <div class="acoes"><button data-desistir="${esc(id)}">Cancelar</button><button class="forte" data-slide-acao="pedir">Pedir a mudança</button></div><div class="etapa">Usa o Claude. As legendas ficam como estão, e dá pra desfazer.</div></div>`;
  // The version in use may be older than the approved one, or its style may be gone: the carousel keeps its own copy.
  const outros = estilosAprovados().filter(e => !(e.id === usado?.id && e.versao === usado?.versao));
  return `<div class="ficha"><h3>O carrossel inteiro</h3><div class="acoes"><button data-modificar="${esc(id)}">Modificar os slides</button>${podeDesfazer(v) ? '<button data-acao="desfazer-carrossel" title="Volta os slides e as legendas de antes da última mudança grande">Desfazer</button>' : ''}<button data-acao="baixar-slides" data-trava>Baixar</button></div>
    ${dados.visual === 'tweet' ? '' : `<div class="linha-do-conjunto"><span>Estilo</span><select data-trocar-estilo aria-label="Estilo do carrossel"><option value="">${esc(comeco(usado?.nome))}</option>${outros.map(e => `<option value="${esc(e.id)}">${esc(comeco(e.nome))}${e.id === usado?.id ? ' (versão nova)' : ''}</option>`).join('')}</select></div>`}
    <div class="linha-do-conjunto"><span>Objetivo</span><div>${esc(OBJETIVOS[dados.objetivo])} · ${esc(CHAMADAS[dados.chamada.para])}${dados.chamada.palavra ? `: <b>${esc(comeco(dados.chamada.palavra))}</b>` : ''}<br>${dados.chamada.entrega ? `A pessoa recebe: ${esc(comeco(dados.chamada.entrega))}<br>` : ''}<button class="link" data-slide-acao="objetivo">Trocar o objetivo ou a chamada</button></div></div></div>`;
}
// → { slides, textos }: the two sides. `mexer`: the carousel waits for the approval. Without it the slides are only to be seen.
export function doCarrossel(secao, v, mexer) {
  s = secao; const so = slides => ({ slides, textos: '' });
  if (dados?.id !== v.id) return so(falhou === v.id ? '<div class="ficha"><div class="erro">Não consegui abrir os slides.</div><div class="acoes"><button data-slide-acao="abrir-de-novo">Tentar de novo</button></div></div>' : '<div class="ficha"><div class="trabalho">Abrindo os slides…</div></div>');
  if (!dados.slides.length) return so('');
  const x = slideAtual(), i = dados.slides.indexOf(x);
  const recado = dados.recado && mexer ? `<div class="aviso-sala">${esc(dados.recado)}${dados.recadoDoEstilo ? `<div class="acoes"><button data-acao="estilo-de-carrossel" data-estilo="${esc(dados.estilo?.id || '')}">Mudar o estilo</button></div>` : ''}</div>` : '';
  const erro = dados.erro && mexer ? `<div class="ficha"><div class="erro">${esc(dados.erro)}</div><div class="acoes"><button class="forte" data-acao="refazer-imagens">Tentar de novo</button></div></div>` : '';
  if (!mexer) return so(`<div class="slides-do-post">${mostrador(v, x, i)}${tira(v, x)}${v.etapa === 'aprovacao-pacote' || mudandoSlides(v) || v.etapa === 'postagem' ? '' : '<div class="acoes"><button data-acao="baixar-slides">Baixar os slides</button></div>'}</div>`);
  return { slides: `<div class="slides-do-post">${mostrador(v, x, i)}${tira(v, x)}</div><div class="ficha"><h3>Este slide</h3>${ordemDo(x, i)}</div>${doConjunto(v)}`,
    textos: `${recado}${erro}<div class="ficha"><h3>${i ? `Textos do slide ${i + 1}` : 'Textos da capa'}</h3>${camposDo(x)}${imagemDo(x)}</div>` };
}
export function avisosDosSlides() { const n = (dados?.slides || []).filter(x => x.avisos.length).length; return n ? `<div class="etapa explica">${plural(n, 'slide tem um aviso', 'slides têm aviso')} em amarelo. Dá pra aprovar assim mesmo.</div>` : ''; }
// After every drawing: what is locked and the count of letters do not go into the HTML that the section compares.
export function pintarCarrossel(el, v) {
  if (!v || !ehCarrossel(v)) return;
  const t = travado(v); for (const b of el.querySelectorAll('[data-trava]')) { b.disabled = t; b.title = t ? 'Espere a imagem nova dos slides ficar pronta' : ''; }
  for (const c of el.querySelectorAll('[data-campo-slide]')) contar(c);
}
function contar(c) {
  const conta = c.closest('label').querySelector('.conta-letras'), max = Number(conta.dataset.max), itens = conta.dataset.ate ? c.value.split('\n').filter(t => t.trim()) : null, maior = itens ? Math.max(0, ...itens.map(letras)) : letras(c.value);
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
  if (fotosEm !== estado.fotos?.rev) { try { fotos = await api.get('/api/fotos'); fotosEm = estado.fotos?.rev; mudou = true; } catch (e) { console.warn('fotos:', e.message); } }
  if (dados?.id !== id || chave !== lidoEm || dados.pendente) { await ler(id); lidoEm = chave; mudou = true; }
  if (mudou) s?.desenhar();
}

// ---- texts ----
function digitou(c) {
  digitados.set(c.dataset.rascunho, { id: dados.id, slide: c.dataset.doSlide, campo: c.dataset.campoSlide, valor: c.value }); contar(c);
  for (const b of s.el.querySelectorAll('[data-trava]')) b.disabled = true;
  clearTimeout(relogio); relogio = setTimeout(salvarTextos, ESPERA_DA_DIGITACAO);
}
// Saves what was typed. One sending at a time; what is typed meanwhile goes in the next one.
export function salvarTextos() {
  clearTimeout(relogio);
  return (salvando ||= (async () => {
    while (digitados.size) {
      const lote = [...digitados.entries()], porSlide = new Map();
      for (const [, d] of lote) { const k = `${d.id}/${d.slide}`; if (!porSlide.has(k)) porSlide.set(k, { ...d, campos: {} }); const { tipo } = dados.slides.find(x => x.id === d.slide) || {}; porSlide.get(k).campos[d.campo] = tipoDe(tipo)?.campos[d.campo]?.lista ? d.valor.split('\n') : d.valor; }
      for (const d of porSlide.values()) receber(await api.post(`${cada(d.id)}/mudar`, { tipo: 'texto', slide: d.slide, campos: d.campos }));
      for (const [k, d] of lote) if (digitados.get(k) === d) { digitados.delete(k); if (document.activeElement?.dataset?.rascunho !== k) esquecer(k); } // in the field, what was typed rules (a space at the end)
    }
  })().catch(e => {
    avisar(e.message); const v = window.ESC.ultimoEstado?.videos.find(x => x.id === dados?.id);
    if (v?.etapa === 'aprovacao-pacote') relogio = setTimeout(salvarTextos, NOVA_TENTATIVA); else digitados.clear();
  }).finally(() => { salvando = null; s?.desenhar(); }));
}
function esquecerTextos() { digitados.clear(); for (const x of dados?.slides || []) for (const k of Object.keys(tipoDe(x.tipo).campos)) esquecer(chaveDo(x.id, k)); }

// ---- clicks ----
// What was typed goes first; then the change, and the screen shows it right away.
// What was typed in this carousel is kept before anything takes it out of the approval.
export async function guardarDigitado(id) { if (dados?.id !== id) return; await salvarTextos(); if (digitados.size) throw new Error('O último texto ainda não foi guardado. Tente de novo.'); }
const fazer = (fn, b = null) => s.fazer(async () => { await guardarDigitado(dados?.id); await fn(); }, b);
const mudar = (corpo, b) => fazer(async () => { receber(await api.post(`${cada(dados.id)}/mudar`, corpo)); }, b);
const CLIQUES = {
  antes: (b, x, i) => mudar({ tipo: 'mover', slide: x.id, para: i - 1 }, b), depois: (b, x, i) => mudar({ tipo: 'mover', slide: x.id, para: i + 1 }, b),
  tirar: (b, x, i) => { if (Object.values(x.campos).flat().some(Boolean) && !confirm('Tirar este slide?\n\nO texto dele se perde.')) return; const vizinho = (dados.slides[i + 1] || dados.slides[i - 1]).id; mudar({ tipo: 'tirar', slide: x.id }, b).then(ok => { if (ok) { naTela.set(dados.id, vizinho); s.desenhar(); } }); },
  desenho: (b, x) => mudar({ tipo: 'imagem', slide: x.id, foto: 'desenho' }, b), 'sem-imagem': (b, x) => mudar({ tipo: 'imagem', slide: x.id, foto: null }, b),
  'ver-fotos': () => { escolhendoFoto = !escolhendoFoto; s.desenhar(); },
  'abrir-de-novo': b => { falhou = null; s.fazer(() => ler(s.aberta), b); },
  pedir: (b, x) => { const chave = `pedido-${dados.id}`, texto = rascunho(chave).trim(); if (!texto) return avisar('Escreva o que mudar nos slides.');
    fazer(async () => { receber(await api.post(`${cada(dados.id)}/pedir`, { texto, ...(alcance === 'slide' ? { slides: [x.id] } : {}) })); esquecerTextos(); esquecer(chave); s.modificando.delete(`slides-${dados.id}`); }, b); },
  objetivo: async () => { const { id, objetivo, chamada } = dados;
    await perguntarCarrossel({ chave: id, comVisual: false, titulo: 'Trocar o objetivo ou a chamada', sobre: 'Usa o Claude: refaz os textos, as imagens e as legendas. Dá pra desfazer.', objetivo, chamada, botao: 'Refazer o carrossel', enviar: async pedido => { await salvarTextos(); receber(await api.post(`${cada(id)}/objetivo`, pedido)); esquecerTextos(); } }); await window.ESC.lerEstado(); },
};
// true: the click was from here.
export function cliqueNoCarrossel(d, b) {
  if (d.slide) { naTela.set(dados.id, d.slide); escolhendoFoto = false; salvarTextos(); s.desenhar(); }
  else if (d.usarFoto) { escolhendoFoto = false; mudar({ tipo: 'imagem', slide: slideAtual().id, foto: d.usarFoto }, b); }
  else if (d.slideAcao) { const x = slideAtual(); CLIQUES[d.slideAcao](b, x, dados?.slides.indexOf(x)); }
  else return false;
  return true;
}
export async function desfazerCarrossel(id) { clearTimeout(relogio); if (dados?.id === id) esquecerTextos(); const d = await api.post(`${cada(id)}/desfazer`); if (dados?.id === id) { receber(d); esquecerTextos(); } }
export function iniciarCarrossel(secao) {
  s = secao;
  s.el.addEventListener('input', e => { if (e.target.dataset?.campoSlide) digitou(e.target); });
  // Out of the field, what the server kept is what appears. A repaint also takes the focus out for an instant: only after it is known who has it.
  s.el.addEventListener('focusout', e => { const k = e.target.dataset?.campoSlide && e.target.dataset.rascunho; if (k) setTimeout(() => { if (!digitados.has(k) && document.activeElement?.dataset?.rascunho !== k) esquecer(k); }); });
  s.el.addEventListener('change', async e => {
    const c = e.target, d = c.dataset;
    if (d.alcance) alcance = d.alcance;
    else if (d.trocarEstilo !== undefined && c.value) { const estilo = c.value; c.blur(); if (!await mudar({ tipo: 'estilo', estilo })) c.value = ''; }
    else if (d.novoSlide !== undefined && c.value) { const modelo = c.value, tinha = new Set(dados.slides.map(x => x.id)), depois = slideAtual().id; c.value = ''; c.blur(); if (await mudar({ tipo: 'novo', modelo, depois })) { const novo = dados.slides.find(x => !tinha.has(x.id)); if (novo) naTela.set(dados.id, novo.id); s.desenhar(); } }
  });
  // The slide that was clicked: another one, or another carousel, may be on the screen when the photo arrives.
  campoDeArquivo('foto-do-slide', { aceita: 'image/*', alvo: () => ({ id: dados.id, slide: slideAtual().id }),
    sumiu({ id, slide }) { const v = window.ESC.ultimoEstado.videos.find(x => x.id === id);
      return v?.etapa !== 'aprovacao-pacote' ? 'Esse carrossel não está mais esperando você.' : dados.id === id && !dados.slides.some(x => x.id === slide) ? 'Esse slide não está mais no carrossel.' : null; },
    async enviar([f], { id, slide }) {
      enviandoFoto = true; s.desenhar();
      await fazer(async () => { const foto = await api.uploadFoto(f), d = await api.post(`${cada(id)}/mudar`, { tipo: 'imagem', slide, foto: foto.id }); if (dados.id === id) receber(d); }); enviandoFoto = false; s.desenhar();
    } });
}
