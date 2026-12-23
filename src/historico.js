// The history: every video that was exported, with a player, the caption to copy, the links and the numbers. The player
// lives apart from the rest, so a new reading of the state never stops what is playing.
import { escolhidaDaPostagem, legendaInteira, opcoesDaPostagem } from '../lib/postagem.mjs';
import { SEQUENCIA } from '../lib/ficha.mjs';
import { agir } from './acoes.js';
import { enderecoDaImagem, imagem } from './cartoes.js';
import { linksDosPosts, quandoSai } from './publicar.js';
import { numerosHtml } from './analise.js';
import { $, esc, pintar, diaTexto, plural } from './util.js';

const EXPORTADO = SEQUENCIA.indexOf('exportando');
export const jaExportado = v => !!v.exportadoEm || SEQUENCIA.indexOf(v.etapa) > EXPORTADO;
const quando = v => v.exportadoEm || v.atualizadaEm;
export const prontos = estado => estado.videos.filter(v => jaExportado(v)).sort((a, b) => quando(b) - quando(a));

const SITUACAO = { postagem: 'Escrevendo a legenda', 'aprovacao-pacote': 'Falta aprovar o post', 'pronto-pra-postar': 'Falta postar', publicando: 'Enviando', editando: 'Sendo refeito', exportando: 'Exportando de novo' };
const publicado = v => v.publicacao?.publicadoEm;
export function situacao(v) {
  if (publicado(v)) return `Publicado em ${diaTexto(publicado(v))}`;
  if (v.etapa === 'agendado') return quandoSai(v.publicacao);
  return SITUACAO[v.etapa] || 'Pronto';
}

let aberto = null, tocando = null; // the video on screen; "<id>-<when it was exported>" of the one in the player
function lista(videos) {
  return videos.map(v => `<button class="item${v.id === aberto ? ' aqui' : ''}" data-ver="${esc(v.id)}" data-foco="ver-${esc(v.id)}"${v.id === aberto ? ' aria-current="true"' : ''}><span class="mini">${imagem(v)}</span><span><b>${esc(v.tema || v.id)}</b><small>${esc(diaTexto(quando(v)))}</small><small>${esc(situacao(v))}</small></span></button>`).join('');
}
function dados(v) {
  const o = opcoesDaPostagem(v.postagem)[escolhidaDaPostagem(v.postagem)], leituras = v.analise?.leituras?.length;
  const legenda = o ? `<div class="grupo">Legenda<button class="forte" data-acao="copiar">Copiar legenda</button></div><div class="legenda inteira">${esc(legendaInteira(o))}</div>`
    : `<div class="grupo">Legenda</div><div class="etapa">${v.etapa === 'postagem' ? 'A Postagem está escrevendo. Ela aparece aqui.' : 'Este vídeo não tem legenda guardada.'}</div>`;
  return `<h2>${esc(v.tema || v.id)}</h2><div class="etapa">Exportado em ${esc(diaTexto(quando(v)))} · ${esc(situacao(v))}</div>
    <div class="acoes">${v.exportadoEm ? `<a class="botao" download href="/api/videos/${encodeURIComponent(v.id)}/final.mp4">Baixar vídeo</a>` : ''}<button data-acao="salvar-estilo">${v.estiloSalvo ? 'Atualizar o estilo guardado' : 'Guardar este estilo de edição'}</button><button data-acao="editar-de-novo">Editar de novo</button></div>
    ${legenda}${linksDosPosts(v)}${leituras ? `<div class="grupo">Resultado</div>${numerosHtml(v.analise.leituras.at(-1))}<div class="acoes"><button data-acao="relatorio">Ver o relatório</button></div>` : ''}`;
}
function tocar(v) {
  const chave = `${v.id}-${v.exportadoEm}`; if (chave === tocando) return;
  tocando = chave; const el = $('#hist-video'); el.querySelector('video')?.pause();
  if (!v.exportadoEm) { el.innerHTML = '<div class="sem-video">O arquivo deste vídeo não está mais na pasta da Oficina.</div>'; return; }
  el.innerHTML = `<video controls playsinline preload="metadata" poster="${enderecoDaImagem(v)}" src="/api/videos/${encodeURIComponent(v.id)}/assistir.mp4?v=${v.exportadoEm}"></video>`;
  el.querySelector('video').addEventListener('error', () => { el.innerHTML = '<div class="sem-video">O navegador não conseguiu tocar este vídeo. Baixe pra assistir.</div>'; });
}
export function atualizarHistorico(estado) {
  if (!$('#historico').classList.contains('aberta')) return;
  const videos = prontos(estado), v = videos.find(x => x.id === aberto) || videos[0];
  if (!v) return fecharHistorico();
  aberto = v.id;
  $('#hist-conta').textContent = plural(videos.length, 'vídeo', 'vídeos');
  pintar($('#hist-lista'), lista(videos)); $('#hist-dados').dataset.id = v.id; pintar($('#hist-dados'), dados(v)); tocar(v);
}
export function abrirHistorico(id = null) {
  aberto = id; $('#historico').classList.add('aberta'); atualizarHistorico(window.ESC.ultimoEstado);
  $('#hist-lista .aqui')?.scrollIntoView({ block: 'nearest' }); $('#hist-fechar').focus({ preventScroll: true });
}
export function fecharHistorico() {
  if (!$('#historico').classList.contains('aberta')) return false;
  $('#historico').classList.remove('aberta'); $('#hist-video').querySelector('video')?.pause(); $('#hist-video').innerHTML = ''; tocando = null;
  return true;
}
export function iniciarHistorico() {
  $('#hist-fechar').addEventListener('click', fecharHistorico);
  $('#historico').addEventListener('click', e => {
    if (e.target === e.currentTarget) return void fecharHistorico();
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.ver) { aberto = b.dataset.ver; atualizarHistorico(window.ESC.ultimoEstado); $('#hist-detalhe').scrollTop = 0; }
    else if (b.dataset.acao) agir(b);
  });
  // Before the scene's own Esc (which would also move the camera).
  addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('.janela.aberta:not(#historico)') && fecharHistorico()) e.stopImmediatePropagation(); }, true);
}
