// The window that asks for a carousel: the look, the theme (or a pasted text), the goal and where the call to action leads. An idea that
// becomes a carousel opens it without the theme, a finished video with its name in place of the theme and a field for the part of it, and the final screen (another goal) without the theme and without the look.
import { CHAMADAS, OBJETIVOS, chamadaPadrao, lerObjetivoEChamada, lerPedidoDeCarrossel, lerVisual, quantoLeva } from '../lib/carrossel.mjs';
import { mudandoSlides } from '../lib/esperando.mjs';
import { api } from './api.js';
import { registrarCamada, aoAbrir, aoFechar } from './camadas.js';
import { imagem, NO_TITULO } from './cartoes.js';
import { cliqueNoFundo } from './cliques.js';
import { miniaturasDoEstilo } from './estilos-de-carrossel.js';
import { aMarca, aoMudarPerfil, arrobaNoTweet, enviandoFoto, lerPerfil, nomeNoTweet, pedirFoto, perfilGuardado, pintarRetratos, receberMarca, recomecarFoto, retrato, temFoto, vezDaMarca } from './perfil-do-tweet.js';
import { $, comeco, esc, pintar, tambemGuarda } from './util.js';

const EXPLICA = { ensinar: 'Uma ideia por slide, do começo ao fim.', vender: 'Mostra o problema e leva pra sua oferta.', contato: 'Faz a pessoa te procurar.' };
// Who answers these calls receives something, so the window asks what it is. The others only show the field when there is already a text in it.
const RECEBE = { comentar: 'Ex.: o PDF com o passo a passo', direct: 'Ex.: um orçamento no mesmo dia', bio: 'Ex.: a aula grátis de 20 minutos' };
const SEM_ENTREGA = 'Sem isso, o último slide convida sem prometer nada.', AINDA_VALE = 'Isto ainda vale com essa chamada? Se não, apague.';
let palavra = ''; // the last word asked for (the server keeps it with the brand)
const guardados = new Map(); // window (`chave`) → what was chosen and written, different from what it opened with, in one that was closed before sending
// The carousel still is where its goal can be changed. Approved or cancelled, what was written for it stays, but does not hold a reload.
const naAprovacao = id => { const v = window.ESC.ultimoEstado?.videos.find(x => x.id === id); return !!v && (['aprovacao-pacote', 'postagem'].includes(v.etapa) || mudandoSlides(v)); };
let desistir = null; // closes the window that is open, as Cancelar does
let atualizar = null; // draws again what depends on the brand, while the window is open
let semFoto = false; // "Seguir sem foto": until the page is loaded again, nobody asks for it twice
const marcado = nome => document.querySelector(`#pedir-carrossel input[name="${nome}"]:checked`)?.value;
const marcar = (nome, valor) => { const el = document.querySelector(`#pedir-carrossel input[name="${nome}"][value="${valor}"]`); if (el) el.checked = true; };
const erro = texto => { $('#nc-erro').textContent = texto; };

const SELO = '<svg class="selo-azul" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15"/><path d="M8.5 16.5 14 22 23.5 10.5"/></svg>';
// The top of a Tweet slide of this very person: photo, name and @, over the lines of a text.
const miniaturaDoTweet = () => `<span class="topo-do-tweet">${retrato()}<span class="quem-tuita"><span><b>${esc(nomeNoTweet() || 'Seu nome')}</b>${SELO}</span><i>${esc(arrobaNoTweet() || '@seuperfil')}</i></span></span><span class="linhas"><i></i><i></i></span>`;

export function iniciarNovoCarrossel() {
  $('#nc-objetivos').innerHTML = Object.entries(OBJETIVOS).map(([k, nome]) => `<label class="opcao"><input type="radio" name="nc-objetivo" value="${k}" data-objetivo="${k}"><span><b>${esc(nome)}</b><small>${esc(EXPLICA[k])}</small></span></label>`).join('');
  $('#nc-chamadas').innerHTML = Object.entries(CHAMADAS).map(([k, nome]) => `<label><input type="radio" name="nc-chamada" value="${k}" data-chamada="${k}">${esc(nome)}</label>`).join('');
  registrarCamada({ id: 'pedir-carrossel', ordem: 65, el: () => $('#pedir-carrossel'), aberta: () => $('#pedir-carrossel').classList.contains('aberta'), fechar: () => desistir?.() });
  aoMudarPerfil(() => atualizar?.()); tambemGuarda(() => [...guardados.values()].some(g => (g.palavra || g.entrega?.trim() || g.assunto?.trim()) && g.vale()));
}
const doTema = () => $(marcado('nc-de') === 'texto' ? '#nc-texto' : '#nc-tema');
// Where the message sends the eyes: the first field that the message is about.
const focar = comTexto => (comTexto && !doTema().value.trim() ? doTema() : $('#nc-da-palavra').hidden ? $('#nc-criar') : $('#nc-palavra')).focus();

// For the notice of who has just asked for one.
export const tempoDoCarrossel = pedido => quantoLeva(pedido, !!window.ESC.ultimoEstado?.estilosDeCarrossel?.aprovados);

// → { de, texto, objetivo, chamada, visual } (with `doVideo`, a finished video: { de, videoId, assunto, ... }; without the two, only the rest; without `comVisual`, not the last), or null when the student gives up.
// `chave`: which window this is, so that what was written in it is there when it opens again.
// `vale()`: whose window this is still can become a carousel, or change.
// `enviar(pedido)`: the window only closes after it works, so nothing that was typed is lost when the sending fails.
export function perguntarCarrossel({ chave = 'novo', titulo = 'Novo carrossel', sobre = '', objetivo = 'ensinar', chamada = null, comTexto = false, doVideo = null, comVisual = true, botao = 'Criar carrossel', vale = () => comVisual || naAprovacao(chave), enviar = null } = {}) {
  return new Promise(resolve => {
    const el = $('#pedir-carrossel'), criar = $('#nc-criar'), daPalavra = $('#nc-palavra'), daEntrega = $('#nc-entrega'), daParte = $('#nc-assunto'), antes = guardados.get(chave), doObjetivo = OBJETIVOS[objetivo] ? objetivo : 'ensinar', daChamada = chamada?.para || chamadaPadrao(doObjetivo); // the last two: what it opens with
    let escolheu = antes?.escolheu ?? !!chamada, visual = antes?.visual || null, enviando = false, quisCriar = false;
    $('#nc-titulo').textContent = titulo; $('#nc-sobre').textContent = sobre; $('#nc-sobre').hidden = !sobre; criar.textContent = botao; erro(''); recomecarFoto();
    if (!marcado('nc-de')) marcar('nc-de', 'tema');
    marcar('nc-objetivo', antes?.objetivo || doObjetivo); marcar('nc-chamada', antes?.para || daChamada);
    // `defaultValue`: what was not typed now does not hold a reload of the page (temTextoDigitado).
    daPalavra.defaultValue = chamada?.palavra || palavra; daPalavra.value = antes?.palavra || daPalavra.defaultValue; daEntrega.defaultValue = chamada?.entrega || ''; daEntrega.value = antes?.entrega ?? daEntrega.defaultValue; daParte.value = antes?.assunto || '';
    $('#nc-do-video').hidden = !doVideo; if (doVideo) $('#nc-video').innerHTML = `<span class="mini">${imagem(doVideo)}</span><b>${esc(comeco(doVideo.tema || doVideo.id, NO_TITULO))}</b>`;
    // Written down at every change: whatever closes the window, it is all there. Only what differs from what it opened with: who just looked
    // keeps nothing, and sees what is true when it opens again. What was typed also holds a reload.
    const lembrar = () => {
      const [para, qual, palavraDela, entrega] = [marcado('nc-chamada'), marcado('nc-objetivo'), daPalavra.value, daEntrega.value];
      const difere = { ...(qual !== doObjetivo && { objetivo: qual }), ...(para !== daChamada && { para }), ...(palavraDela.trim() && palavraDela !== daPalavra.defaultValue && { palavra: palavraDela }), ...(entrega !== daEntrega.defaultValue && { entrega }), ...(doVideo && daParte.value && { assunto: daParte.value }), ...(visual && { visual }), ...(escolheu !== !!chamada && { escolheu }) };
      if (Object.keys(difere).length) guardados.set(chave, { ...difere, vale }); else guardados.delete(chave);
    };
    // Which fields the call asks for. Only when the call changes: a field does not go away while it is being used.
    const mostrarChamada = () => { const para = marcado('nc-chamada'), pede = Object.hasOwn(RECEBE, para);
      $('#nc-da-palavra').hidden = para !== 'comentar'; $('#nc-da-entrega').hidden = !pede && !daEntrega.value.trim(); daEntrega.placeholder = RECEBE[para] || ''; $('#nc-sem-entrega').textContent = pede ? SEM_ENTREGA : AINDA_VALE; };
    const faltaAFoto = () => comVisual && marcado('nc-visual') === 'tweet' && !!aMarca() && !temFoto() && !semFoto && !enviandoFoto();
    const mostrar = () => {
      const colar = comTexto && marcado('nc-de') === 'texto';
      $('#nc-origem').hidden = !comTexto; $('#nc-tema').hidden = colar; $('#nc-texto').hidden = !colar; $('#nc-do-visual').hidden = !comVisual; if (!comVisual) return;
      marcar('nc-visual', visual || aMarca()?.ultimoVisual || 'tweet'); $('#nc-sem-estilo').hidden = !!window.ESC.ultimoEstado?.estilosDeCarrossel?.aprovados;
      pintar($('#nc-mini-tweet'), miniaturaDoTweet()); pintar($('#nc-mini-estilo'), miniaturasDoEstilo());
      const pedir = marcado('nc-visual') === 'tweet' ? pedirFoto(semFoto ? {} : { titulo: 'Falta a sua foto de perfil', texto: 'Ela aparece em todos os slides.', mais: '<button type="button" data-sem-foto data-foco="sem-foto">Seguir sem foto</button>' }) : '';
      $('#nc-foto').hidden = !pedir; pintar($('#nc-foto'), pedir); pintarRetratos(el); if (!faltaAFoto() && quisCriar) { quisCriar = false; erro(''); }
    };
    const fim = valor => { el.onsubmit = el.onclick = el.onchange = el.oninput = desistir = atualizar = null; el.classList.remove('aberta'); aoFechar('pedir-carrossel'); resolve(valor); };
    const sair = () => { if (enviando) return; lembrar(); fim(null); };
    async function mandar() {
      if (enviando) return;
      const corpo = { objetivo: marcado('nc-objetivo'), chamada: { para: marcado('nc-chamada'), palavra: daPalavra.value, entrega: $('#nc-da-entrega').hidden ? '' : daEntrega.value } }, comO = comVisual ? { visual: lerVisual(marcado('nc-visual')) } : {};
      let pedido; try { pedido = comTexto ? lerPedidoDeCarrossel({ ...corpo, ...comO, de: marcado('nc-de'), texto: doTema().value }) : doVideo ? lerPedidoDeCarrossel({ ...corpo, ...comO, de: 'video', videoId: doVideo.id, assunto: daParte.value }) : { ...lerObjetivoEChamada(corpo), ...comO }; } catch (err) { erro(err.message); return focar(comTexto); }
      if (faltaAFoto()) { quisCriar = true; erro('Mande a sua foto de perfil ou clique em Seguir sem foto.'); return $('#nc-foto [data-arquivo]').focus(); }
      enviando = criar.disabled = true; erro('');
      // The carousel keeps a copy of the photo: the one on the screen, with this crop, has to be there before it.
      try { if (pedido.visual === 'tweet') await perfilGuardado(); await enviar?.(pedido); } catch (err) { return erro(err.message); } finally { enviando = criar.disabled = false; }
      if (pedido.chamada.palavra) palavra = pedido.chamada.palavra;
      if (comVisual && aMarca()) receberMarca({ ...aMarca(), ultimoVisual: pedido.visual });
      if (comTexto) { $('#nc-tema').value = $('#nc-texto').value = ''; marcar('nc-de', 'tema'); }
      guardados.delete(chave); fim(pedido);
    }
    desistir = sair; atualizar = mostrar;
    el.onclick = e => {
      if (cliqueNoFundo(e, el) || e.target.closest('[data-cancelar]')) return sair();
      if (e.target.name === 'nc-visual') { visual = e.target.value; lembrar(); } // the one already marked is a choice too, and says nothing in `onchange`
      if (!e.target.closest('[data-sem-foto]')) return;
      const seguir = quisCriar; semFoto = true; recomecarFoto(); mostrar(); criar.focus(); if (seguir) mandar(); // he had already asked to create it
    };
    el.oninput = () => { quisCriar = false; erro(''); lembrar(); }; // still writing: "Seguir sem foto" does not create it any more
    el.onchange = e => {
      if (e.target.name === 'nc-chamada') escolheu = true;
      else if (e.target.name === 'nc-visual') { visual = e.target.value; quisCriar = false; erro(''); }
      else if (e.target.name === 'nc-objetivo' && !escolheu) marcar('nc-chamada', chamadaPadrao(e.target.value));
      mostrar(); if (['nc-chamada', 'nc-objetivo'].includes(e.target.name)) { mostrarChamada(); if (e.target.name === 'nc-chamada') $('#nc-convite').scrollIntoView({ block: 'nearest' }); } lembrar(); // the fields that a call asks for may show up under the buttons
    };
    el.onsubmit = e => { e.preventDefault(); mandar(); };
    mostrarChamada(); mostrar(); el.classList.add('aberta'); aoAbrir('pedir-carrossel'); (comTexto ? doTema() : doVideo ? daParte : criar).focus(); pintarRetratos(el);
    const vez = vezDaMarca(); api.get('/api/marca').then(m => { if (m.palavra && !daPalavra.value) daPalavra.value = daPalavra.defaultValue = palavra = m.palavra; /* `defaultValue` alone does not show in a field that was already written by the page */ receberMarca(m, vez); }).catch(() => {}); if (comVisual) lerPerfil(); // both are read already: only what changed since
  });
}
