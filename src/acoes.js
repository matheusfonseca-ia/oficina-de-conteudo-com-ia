// What the buttons of a video do (data-acao, inside something with data-id), on any section of the panel, and the window
// with the engine's panel of choices.
import { api } from './api.js';
import { abrirLeitura, nomearEstilo, pedirOutraVersao } from './formularios.js';
import { mostrarSecao } from './secoes.js';
import { pedidoDePublicacao } from './publicar.js';
import { escolhidaDaPostagem, legendaInteira, opcoesDaPostagem } from '../lib/postagem.mjs';
import { $, avisar, esquecer } from './util.js';

const ir = {}; // where the other sections open: set by the panel, which knows them all
export const ligarCaminhos = caminhos => Object.assign(ir, caminhos);

// The clipboard only answers while the page has the focus; the old way works for the rest.
async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return; } catch {}
  const t = document.createElement('textarea'); t.value = texto; t.style.cssText = 'position:fixed;opacity:0'; (document.querySelector('.janela.aberta') || document.body).append(t);
  t.select(); const deu = document.execCommand('copy'); t.remove();
  if (!deu) throw new Error('O navegador não deixou copiar. Selecione o texto e copie na mão.');
}
export async function copiarLegenda(btn, opcao) {
  await copiar(legendaInteira(opcao));
  const texto = btn.textContent; btn.textContent = 'Copiada!'; setTimeout(() => { if (btn.isConnected) btn.textContent = texto; }, 1600);
}

// A aba abre já no clique (senão o navegador bloqueia o pop-up, porque reabrir o Studio demora),
// mostra "Abrindo o Studio…" e só depois vai pro endereço. Sem 'noopener' aqui: com ele window.open devolve null.
async function abrirStudio(btn, base) {
  const aba = window.open('about:blank', '_blank');
  if (aba) {
    aba.opener = null;
    try { aba.document.title = 'Abrindo o Studio…'; aba.document.body.innerHTML = '<p style="font:16px system-ui,sans-serif;padding:24px">Abrindo o Studio…</p>'; } catch {}
  }
  const texto = btn.textContent; btn.textContent = 'Abrindo o Studio…';
  try {
    const { url } = await api.post(base + '/studio');
    if (aba && !aba.closed) aba.location = url; else window.open(url, '_blank', 'noopener');
  } catch (e) { aba?.close(); throw e; }
  finally { btn.textContent = texto; }
}

const EVENTOS = { postado: 'postado', tentar: 'tentar-de-novo', 'voltar-pra-aprovacao': 'voltar-pra-aprovacao', 'voltar-pra-edicao': 'voltar-pra-edicao' };
const LIMPAM = ['revisar', 'aprovar', 'aprovar-estilo', 'publicar', 'referencia', 'sem-referencia']; // what was being typed there is done
export async function agir(btn) {
  const el = btn.parentElement.closest('[data-id]'), id = el.dataset.id, base = `/api/videos/${encodeURIComponent(id)}`;
  const v = window.ESC.ultimoEstado.videos.find(x => x.id === id), acao = btn.dataset.acao;
  const evento = ev => api.post(base + '/evento', ev), opcao = el.dataset.opcao === undefined ? {} : { opcao: Number(el.dataset.opcao) };
  // What only opens something never waits for the server.
  if (acao === 'assistir') return ir.historico(id);
  if (acao === 'legendas') return ir.postagem(id);
  if (acao === 'estilos') return ir.edicao(id);
  if (acao === 'relatorio') return ir.analise(id);
  if (acao === 'ler') return abrirLeitura(v.roteiro);
  btn.disabled = true;
  try {
    if (EVENTOS[acao]) await evento({ tipo: EVENTOS[acao] });
    else if (acao === 'painel') { const { url } = await api.post(base + '/painel'); abrirModal(url, id); }
    else if (acao === 'studio') await abrirStudio(btn, base);
    else if (acao === 'mesmas') await api.post(base + '/mesmas-escolhas');
    else if (acao === 'revisar') { const texto = el.querySelector('[data-campo="revisao"]').value.trim(); if (!texto) throw new Error('Escreva o que mudar.'); await evento({ tipo: 'revisar', texto }); }
    else if (acao === 'aprovar') await evento({ tipo: 'aprovou', ...opcao });
    else if (acao === 'aprovar-estilo') { await evento({ tipo: 'aprovou', comoEstilo: true }); avisar('Roteiro aprovado. Ele virou modelo, na aba Roteiros.', 'Ver', () => mostrarSecao('roteiros')); }
    else if (acao === 'publicar') await evento({ tipo: 'aprovou', ...opcao, publicar: pedidoDePublicacao(el, id) });
    else if (acao === 'cancelar-agendamento') { if (confirm('Cancelar este agendamento?')) await api.post(base + '/cancelar'); }
    else if (acao === 'cancelar-edicao') {
      if (!confirm('Cancelar a edição deste vídeo?\n\nA sala para na hora. O vídeo fica guardado em Cancelados e você pode voltar quando quiser.')) return;
      await evento({ tipo: 'cancelou-edicao' });
      avisar('Edição cancelada. O vídeo está em Cancelados.');
    }
    else if (acao === 'tentar-rede') await evento({ tipo: 'republicar', conta: btn.dataset.conta });
    else if (acao === 'postar-na-mao') await evento({ tipo: 'postar-na-mao', conta: btn.dataset.conta });
    else if (acao === 'conectar-pfm') dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes', servico: 'postForMe' } }));
    else if (acao === 'pular-postagem') await evento({ tipo: 'pular', sala: 'postagem' });
    else if (acao === 'referencia') await evento({ tipo: 'escolheu-referencia', indice: Number(btn.dataset.indice) });
    else if (acao === 'sem-referencia') await evento({ tipo: 'escolheu-referencia', indice: null });
    else if (acao === 'pular-pesquisa') await evento({ tipo: 'pular', sala: 'pesquisa' });
    else if (acao === 'copiar') await copiarLegenda(btn, opcoesDaPostagem(v.postagem)[opcao.opcao ?? escolhidaDaPostagem(v.postagem)]);
    else if (acao === 'salvar-estilo') {
      const nome = await nomearEstilo(v); if (nome === undefined) return;
      const e = await api.post(base + '/salvar-estilo', { nome });
      avisar(`Estilo “${e.nome}” guardado. Dá pra usar nos próximos vídeos.`, 'Ver', () => ir.estilo(e.id));
    }
    else if (acao === 'editar-de-novo') {
      const pedido = await pedirOutraVersao(v); if (!pedido) return;
      const nova = await api.post(base + '/editar-de-novo', pedido);
      await window.ESC.lerEstado(); ir.edicao(nova.id);
      avisar(pedido.modo === 'ajuste' ? 'A Edição já está mudando. A versão atual continua em Vídeos prontos.' : 'Preparando a gravação de novo. Já já dá pra escolher outro formato e estilo.');
    }
    if (LIMPAM.includes(acao)) esquecer('revisao-' + id);
    if (acao === 'aprovar' && window.Notification?.permission === 'default') Notification.requestPermission();
    if (acao !== 'copiar' && acao !== 'studio') { document.activeElement?.blur(); await window.ESC.lerEstado(); }
  } catch (e) { avisar(e.message); }
  finally { btn.disabled = false; }
}

let modalId = null;
export function abrirModal(url, id) { modalId = id; $('#modal iframe').src = url; $('#modal-aba').href = url; $('#modal').classList.add('aberto'); }
export function fecharModal() {
  if (modalId) api.post(`/api/videos/${encodeURIComponent(modalId)}/fechar-painel`).catch(() => {}); // painel que não salvou é encerrado, o vídeo fica livre
  modalId = null; $('#modal').classList.remove('aberto'); $('#modal iframe').src = 'about:blank';
}
// The choices arrived (or the video left that step): the window closes by itself.
export function conferirModal(estado) { if (modalId && estado.videos.find(v => v.id === modalId)?.etapa !== 'escolhas-edicao') fecharModal(); }
