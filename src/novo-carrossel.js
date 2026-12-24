// The window that asks for a carousel: the theme (or a pasted text), the goal and where the call to action leads. An idea
// that becomes a carousel and the final screen (another goal) open the same window without the theme.
import { api } from './api.js';
import { CHAMADAS, OBJETIVOS, chamadaPadrao, lerObjetivoEChamada, lerPedidoDeCarrossel } from '../lib/carrossel.mjs';
import { registrarCamada, aoAbrir, aoFechar } from './camadas.js';
import { $, esc } from './util.js';

const EXPLICA = { ensinar: 'Uma ideia por slide, do começo ao fim.', vender: 'Mostra o problema e leva pra sua oferta.', contato: 'Faz a pessoa te procurar.' };
let palavra = ''; // the last word asked for (the server keeps it with the brand)
let guardado = null; // what was chosen in a new carousel that was closed before sending
let desistir = null; // closes the window that is open, as Cancelar does
const marcado = nome => document.querySelector(`#pedir-carrossel input[name="${nome}"]:checked`)?.value;
const marcar = (nome, valor) => { const el = document.querySelector(`#pedir-carrossel input[name="${nome}"][value="${valor}"]`); if (el) el.checked = true; };
const erro = texto => { $('#nc-erro').textContent = texto; };

export function iniciarNovoCarrossel() {
  $('#nc-objetivos').innerHTML = Object.entries(OBJETIVOS).map(([k, nome]) => `<label class="opcao"><input type="radio" name="nc-objetivo" value="${k}" data-objetivo="${k}"><span><b>${esc(nome)}</b><small>${esc(EXPLICA[k])}</small></span></label>`).join('');
  $('#nc-chamadas').innerHTML = Object.entries(CHAMADAS).map(([k, nome]) => `<label><input type="radio" name="nc-chamada" value="${k}" data-chamada="${k}">${esc(nome)}</label>`).join('');
  registrarCamada({ id: 'pedir-carrossel', ordem: 65, el: () => $('#pedir-carrossel'), aberta: () => $('#pedir-carrossel').classList.contains('aberta'), fechar: () => desistir?.() });
}
function mostrar(comTexto) {
  const colar = comTexto && marcado('nc-de') === 'texto';
  $('#nc-origem').hidden = !comTexto; $('#nc-tema').hidden = colar; $('#nc-texto').hidden = !colar; $('#nc-da-palavra').hidden = marcado('nc-chamada') !== 'comentar';
}
// Where the message sends the eyes: the first field that the message is about.
const focar = comTexto => (comTexto && !$(marcado('nc-de') === 'texto' ? '#nc-texto' : '#nc-tema').value.trim() ? $(marcado('nc-de') === 'texto' ? '#nc-texto' : '#nc-tema') : $('#nc-da-palavra').hidden ? $('#nc-criar') : $('#nc-palavra')).focus();

// → { de, texto, objetivo, chamada } (without `comTexto`, only the last two), or null when the student gives up.
// `enviar(pedido)`: the window only closes after it works, so nothing that was typed is lost when the sending fails.
export function perguntarCarrossel({ titulo = 'Novo carrossel', sobre = '', objetivo = 'ensinar', chamada = null, comTexto = false, botao = 'Criar carrossel', enviar = null } = {}) {
  return new Promise(resolve => {
    const el = $('#pedir-carrossel'), criar = $('#nc-criar'); const antes = comTexto ? guardado : null; let escolheu = antes?.escolheu ?? !!chamada, enviando = false;
    $('#nc-titulo').textContent = titulo; $('#nc-sobre').textContent = sobre; $('#nc-sobre').hidden = !sobre; criar.textContent = botao; erro('');
    if (!marcado('nc-de')) marcar('nc-de', 'tema');
    marcar('nc-objetivo', antes?.objetivo || (OBJETIVOS[objetivo] ? objetivo : 'ensinar')); marcar('nc-chamada', antes?.para || chamada?.para || chamadaPadrao(marcado('nc-objetivo'))); $('#nc-palavra').value = antes?.palavra || chamada?.palavra || palavra; mostrar(comTexto);
    api.get('/api/marca').then(m => { if (m.palavra && !$('#nc-palavra').value) $('#nc-palavra').value = palavra = m.palavra; }).catch(() => {}); // only a shortcut
    const fim = valor => { el.onsubmit = el.onclick = el.onchange = el.oninput = desistir = null; el.classList.remove('aberta'); aoFechar('pedir-carrossel'); resolve(valor); };
    const sair = () => { if (enviando) return; if (comTexto) guardado = { objetivo: marcado('nc-objetivo'), para: marcado('nc-chamada'), palavra: $('#nc-palavra').value, escolheu }; fim(null); };
    desistir = sair;
    el.onclick = e => { if (e.target === el || e.target.closest('[data-cancelar]')) sair(); };
    el.oninput = () => erro('');
    el.onchange = e => {
      if (e.target.name === 'nc-chamada') escolheu = true;
      else if (e.target.name === 'nc-objetivo' && !escolheu) marcar('nc-chamada', chamadaPadrao(e.target.value));
      mostrar(comTexto);
    };
    el.onsubmit = async e => {
      e.preventDefault(); if (enviando) return;
      const corpo = { objetivo: marcado('nc-objetivo'), chamada: { para: marcado('nc-chamada'), palavra: $('#nc-palavra').value } }, de = marcado('nc-de');
      let pedido; try { pedido = comTexto ? lerPedidoDeCarrossel({ ...corpo, de, texto: $(de === 'texto' ? '#nc-texto' : '#nc-tema').value }) : lerObjetivoEChamada(corpo); } catch (err) { erro(err.message); return focar(comTexto); }
      enviando = criar.disabled = true; erro('');
      try { await enviar?.(pedido); } catch (err) { return erro(err.message); } finally { enviando = criar.disabled = false; }
      if (pedido.chamada.palavra) palavra = pedido.chamada.palavra;
      if (comTexto) { guardado = null; $('#nc-tema').value = $('#nc-texto').value = ''; marcar('nc-de', 'tema'); }
      fim(pedido);
    };
    el.classList.add('aberta'); aoAbrir('pedir-carrossel');
    (comTexto ? $(marcado('nc-de') === 'texto' ? '#nc-texto' : '#nc-tema') : criar).focus();
  });
}
