// The history: every video that was exported and every approved carousel, with a player (or the slides), the caption to copy, the links and the numbers. The player
// lives apart from the rest, so a new reading of the state never stops what is playing.
import { escolhidaDaPostagem, legendaInteira, opcoesDaPostagem } from '../lib/postagem.mjs';
import { CHAMADAS } from '../lib/esperando.mjs';
import { SEQUENCIA_CARROSSEL, ehCarrossel, envioQueSaiu, outrosAngulos, podeDizerQueNaoPostou, porQueNaoVira, semAcompanhar, videoPronto } from '../lib/ficha.mjs';
import { api } from './api.js';
import { agir } from './acoes.js';
import { registrarCamada, aoAbrir, aoFechar, cuidarDoFoco } from './camadas.js';
import { enderecoDaImagem, enderecoDoSlide, imagem, inteiro, NO_TITULO, seloDoTipo } from './cartoes.js';
import { linksDosPosts, naoPostei, notaDoPost, quandoFoi, quandoSai } from './publicar.js';
import { numerosHtml } from './analise.js';
import { $, comeco, esc, pintar, diaTexto, plural } from './util.js';

const APROVADO = SEQUENCIA_CARROSSEL.indexOf('aprovacao-pacote');
// A carousel is only ready after its single approval: until then the slides can still change.
const jaExportado = v => (ehCarrossel(v) ? SEQUENCIA_CARROSSEL.indexOf(v.etapa) > APROVADO : videoPronto(v, v.exportadoEm));
const quando = v => v.exportadoEm || v.atualizadaEm;
export const prontos = estado => estado.videos.filter(v => jaExportado(v)).sort((a, b) => quando(b) - quando(a));

const SITUACAO = { postagem: 'Escrevendo a legenda', 'aprovacao-pacote': 'Falta aprovar o post', 'pronto-pra-postar': 'Falta postar', publicando: 'Enviando', editando: 'Sendo refeito', exportando: 'Exportando de novo' };
const publicado = v => v.publicacao?.publicadoEm;
export function situacao(v) {
  if (publicado(v) || semAcompanhar(v)) return quandoFoi(v);
  if (podeDizerQueNaoPostou(v)) return 'Postado na mão';
  if (v.etapa === 'agendado') return quandoSai(v);
  return envioQueSaiu(v) ? CHAMADAS['envio-anterior'] : SITUACAO[v.etapa] || 'Pronto';
}

let aberto = null, tocando = null; // the video on screen; "<id>-<when it was exported>" of the one in the player
function lista(videos) {
  return videos.map(v => `<button class="item${v.id === aberto ? ' aqui' : ''}" data-ver="${esc(v.id)}" data-foco="ver-${esc(v.id)}"${v.id === aberto ? ' aria-current="true"' : ''}><span class="mini">${imagem(v)}</span><span><b>${esc(comeco(v.tema || v.id))}</b><small>${ehCarrossel(v) ? 'Carrossel' : 'Vídeo'} · ${esc(diaTexto(quando(v)))}</small><small>${esc(situacao(v))}</small></span></button>`).join('');
}
// The same video can become more than one. When it cannot, the button says why, right next to it.
function fazerCarrossel(v) {
  const motivo = v.podeVirarCarrossel ? '' : porQueNaoVira(v, v.exportadoEm) || 'Não achei a fala deste vídeo.';
  return `<div class="acoes sem-carrossel"><button data-acao="fazer-carrossel"${motivo ? ' disabled aria-describedby="hist-sem-carrossel"' : ''}>Fazer carrossel</button>${motivo ? `<span class="etapa" id="hist-sem-carrossel">${motivo}</span>` : ''}</div>`;
}
function dados(v) {
  const o = opcoesDaPostagem(v.postagem)[escolhidaDaPostagem(v.postagem)], leituras = v.analise?.leituras?.length;
  const legenda = o ? `<div class="grupo">Legenda<button class="forte" data-acao="copiar">Copiar legenda</button></div><div class="legenda inteira">${esc(legendaInteira(o))}</div>`
    : `<div class="grupo">Legenda</div><div class="etapa">${v.etapa === 'postagem' ? 'A Postagem está escrevendo. Ela aparece aqui.' : `Este ${ehCarrossel(v) ? 'carrossel' : 'vídeo'} não tem legenda guardada.`}</div>`;
  const topo = ehCarrossel(v) ? `<div class="etapa">${plural(v.carrossel?.slides || 0, 'slide', 'slides')} · ${esc(diaTexto(quando(v)))} · ${esc(situacao(v))}</div>
    <div class="acoes"><a class="botao" download href="/api/carrosseis/${encodeURIComponent(v.id)}/baixar.zip">Baixar os slides</a></div>` : `<div class="etapa">Exportado em ${esc(diaTexto(quando(v)))} · ${esc(situacao(v))}</div>
    <div class="acoes">${v.exportadoEm ? `<a class="botao" download href="/api/videos/${encodeURIComponent(v.id)}/final.mp4">Baixar vídeo</a>` : ''}<button data-acao="salvar-estilo">${v.estiloSalvo ? 'Atualizar o estilo guardado' : 'Guardar este estilo de edição'}</button><button data-acao="editar-de-novo">Editar de novo</button>${outrosAngulos(v).length ? '<button data-acao="outros-angulos">Outros ângulos</button>' : ''}</div>${fazerCarrossel(v)}`;
  return `<div class="topo-cartao"><h2>${esc(comeco(v.tema || v.id, NO_TITULO))}</h2>${seloDoTipo(v)}</div>${inteiro(v.tema || v.id)}${topo}${notaDoPost(v)}${naoPostei(v)}${legenda}${linksDosPosts(v, { copiar: false })}${leituras ? `<div class="grupo">Resultado</div>${numerosHtml(v.analise.leituras.at(-1))}<div class="acoes"><button data-acao="relatorio">Ver o relatório</button></div>` : ''}`;
}
// The slides, one at a time. `naTela` stays where the student left it while nothing changes.
let slides = [], naTela = 0;
function mostrarSlide(v) {
  const s = slides[naTela], seta = (d, texto, rotulo) => `<button class="seta" data-passar="${d}"${slides[naTela + d] ? '' : ' disabled'} aria-label="${rotulo}" title="${rotulo}">${texto}</button>`;
  $('#hist-video').innerHTML = !s ? '' : `<div class="slides-prontos">${s.pronta ? `<img src="${esc(enderecoDoSlide(v.id, s.id, s.digital))}" alt="Slide ${naTela + 1}">` : '<div class="falta"><span>A imagem deste slide não está mais na pasta da Oficina.<br><br><button data-acao="refazer-imagens">Refazer as imagens</button></span></div>'}<div class="passar">${seta(-1, '‹', 'Slide anterior')}<span>${naTela + 1} de ${slides.length}</span>${seta(1, '›', 'Próximo slide')}</div></div>`;
}
async function passarSlides(v) {
  const chave = `${v.id}-${v.carrossel?.revisao}-${v.capaEm}`; if (chave === tocando) return;
  tocando = chave; slides = []; naTela = 0; $('#hist-video').querySelector('video')?.pause(); $('#hist-video').innerHTML = '';
  try { const c = await api.get(`/api/carrosseis/${encodeURIComponent(v.id)}`); if (tocando !== chave) return; slides = c.slides; mostrarSlide(v); }
  catch (e) { if (tocando === chave) { tocando = null; $('#hist-video').innerHTML = `<div class="sem-video">${esc(e.message)}</div>`; } }
}
function tocar(v) {
  if (ehCarrossel(v)) return void passarSlides(v);
  const chave = `${v.id}-${v.exportadoEm}`; if (chave === tocando) return;
  tocando = chave; const el = $('#hist-video'); el.querySelector('video')?.pause();
  if (!v.exportadoEm) { el.innerHTML = '<div class="sem-video">O arquivo deste vídeo não está mais na pasta da Oficina.</div>'; return; }
  el.innerHTML = `<video controls playsinline preload="metadata" poster="${enderecoDaImagem(v)}" src="/api/videos/${encodeURIComponent(v.id)}/assistir.mp4?v=${v.exportadoEm}"></video>`;
  const video = el.querySelector('video'); video.addEventListener('error', () => { if (video.isConnected) el.innerHTML = '<div class="sem-video">O navegador não conseguiu tocar este vídeo. Baixe pra assistir.</div>'; });
}
export function atualizarHistorico(estado) {
  if (!$('#historico').classList.contains('aberta')) return;
  const videos = prontos(estado), v = videos.find(x => x.id === aberto) || videos[0];
  if (!v) return fecharHistorico();
  aberto = v.id;
  $('#hist-conta').textContent = plural(videos.length, 'conteúdo', 'conteúdos');
  pintar($('#hist-lista'), lista(videos)); pintar($('#hist-dados'), `<div data-id="${esc(v.id)}">${dados(v)}</div>`); $('#hist-video').dataset.id = v.id; tocar(v); cuidarDoFoco();
}
export function abrirHistorico(id = null) {
  aberto = id; $('#historico').classList.add('aberta'); aoAbrir('historico'); atualizarHistorico(window.ESC.ultimoEstado);
  $('#hist-lista .aqui')?.scrollIntoView({ block: 'nearest' });
}
export function fecharHistorico() {
  if (!$('#historico').classList.contains('aberta')) return false;
  $('#historico').classList.remove('aberta'); $('#hist-video').querySelector('video')?.pause(); $('#hist-video').innerHTML = ''; tocando = null;
  aoFechar('historico');
  return true;
}
export function iniciarHistorico() {
  $('#hist-fechar').addEventListener('click', fecharHistorico);
  $('#historico').addEventListener('click', e => {
    if (e.target === e.currentTarget) return void fecharHistorico();
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.ver) { aberto = b.dataset.ver; atualizarHistorico(window.ESC.ultimoEstado); $('#hist-detalhe').scrollTop = 0; }
    else if (b.dataset.passar) { naTela += Number(b.dataset.passar); mostrarSlide(window.ESC.ultimoEstado.videos.find(x => x.id === aberto)); $(`#hist-video [data-passar="${b.dataset.passar}"]:not(:disabled)`)?.focus({ preventScroll: true }); }
    else if (b.dataset.acao) agir(b);
  });
  registrarCamada({ id: 'historico', ordem: 60, neutro: '#hist-fechar', el: () => $('#historico'), aberta: () => $('#historico').classList.contains('aberta'), fechar: fecharHistorico });
}
