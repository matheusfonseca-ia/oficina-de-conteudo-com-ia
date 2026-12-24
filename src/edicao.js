// The room of Edição: a folder for each video that needs the student, the folders of the saved editing styles and, at the end,
// the cancelled ones. Inside a video that waits for the choices, each card is a style that can be used right there. A new style
// comes from the link (or the file) of a video the student likes, or from one of their own finished videos.
import { api } from './api.js';
import { esperaNaEdicao, estiloSaindo, salaDoVideo } from '../lib/esperando.mjs';
import { ehCarrossel, textoDaEspera } from '../lib/ficha.mjs';
import { agir } from './acoes.js';
import { barra, blocoDeErro, criarSecao, pastaDoVideo, pastas, pularPostagem, seloDoTipo, trabalho, trilha, voltar, leitor, grupo, decisao, campo } from './cartoes.js';
import { botaoDaPrevia } from './previa.js';
import { cliqueNosEstilosDeCarrossel, estiloQuePede, htmlDosEstilosDeCarrossel, iniciarEstilosDeCarrossel, pastaDosEstilosDeCarrossel } from './estilos-de-carrossel.js';
import { aoAbrirItem } from './janela.js';
import { comAviso, esc, urlSegura, avisar, plural, rascunho, esquecer, preencherRascunho } from './util.js';

const TRABALHO = ['bruto-recebido', 'editando', 'exportando', 'montando-carrossel'];
const daEdicao = v => salaDoVideo(v) === 'edicao', cancelado = v => v.etapa === 'cancelado', CANCELADOS = 'cancelados';
const esperandoEscolha = e => e.videos.filter(v => v.etapa === 'escolhas-edicao' && !v.erro && !v.trabalhando);

let banco = { estilos: [], pedidos: [] }, revLida = null, lendo = false, referencias = [];
let escolhendo = null; // the style whose "which video?" list is open
const PASTAS = { 'de-video': { origem: 'video', nome: 'Dos seus vídeos', sobre: 'A edição de vídeos seus que você guardou.' }, 'de-referencia': { origem: 'referencia', nome: 'De referências', sobre: 'Copiados de vídeos que você gosta.' } };
const daPasta = p => banco.estilos.filter(x => x.origem === PASTAS[p].origem);

// ---- a style, as a card ----
const NOME_COR = { fundo: 'Fundo', destaque: 'Destaque', texto: 'Texto', card: 'Cards' };
const cores = c => (c ? `<div class="cores">${Object.entries(c).map(([k, v]) => `<span><i style="background:${esc(v)}"></i>${NOME_COR[k] || esc(k)}</span>`).join('')}</div>` : '');
const regras = r => (r ? `<ul>${r.split('\n').filter(Boolean).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
function corpoDoEstilo(x) {
  const origem = x.link ? `<a href="${urlSegura(x.link) || '#'}" target="_blank" rel="noopener noreferrer">${esc(x.link.replace(/^https?:\/\/(www\.)?/i, '').replace(/\?.*$/, ''))}</a>` : x.origem === 'video' ? esc(window.ESC.ultimoEstado?.videos.find(v => v.id === x.videoId)?.tema || 'Um vídeo seu') : 'Um arquivo que você mandou';
  return `${x.imagem ? `<img class="capa-estilo" src="/api/estilos/${encodeURIComponent(x.id)}/miniatura.jpg?v=${x.imagem}" alt="">` : ''}<dl>${campo('Nome', `<b>${esc(x.nome)}</b>`)}${campo('Como fica', esc(x.resumo))}${campo('De onde veio', origem)}${campo('Formato', esc(x.formato?.nome || ''))}${campo('Cores', cores(x.cores))}${campo('O que ele sempre faz', regras(x.regras))}${(x.avisos || []).map(a => `<div class="aviso-sala">${esc(a)}</div>`).join('')}${campo('Usado em', x.usos ? plural(x.usos, 'vídeo', 'vídeos') : '')}</dl>`;
}
function cartaoDoEstilo(s, x, i, e, video = null) {
  const id = `data-estilo-id="${esc(x.id)}"`, livres = esperandoEscolha(e);
  let acoes;
  if (video) acoes = `<div class="acoes"><button class="forte largo" data-estilo="usar" ${id} data-video="${esc(video.id)}">Usar neste vídeo</button></div>`;
  else if (s.modificando.has(x.id)) acoes = `<div class="mudanca"><label>Nome<input type="text" data-rascunho="nome-${esc(x.id)}" maxlength="60"></label><label>O que ele sempre faz (uma regra por linha)<textarea data-rascunho="regras-${esc(x.id)}" rows="6" maxlength="2000" placeholder="Ex.: legenda grande e amarela"></textarea></label><div class="acoes"><button data-desistir="${esc(x.id)}">Cancelar</button><button class="forte" data-estilo="salvar" ${id}>Salvar</button></div></div>`;
  else if (escolhendo === x.id && livres.length) acoes = `<div class="titulo-bloco">Em qual vídeo?</div>${livres.map(v => `<button class="largo" data-estilo="usar" ${id} data-video="${esc(v.id)}">${esc(v.tema || v.id)}</button>`).join('')}<button class="link" data-estilo="nao-usar">Cancelar</button>`;
  else acoes = `${livres.length ? '' : '<div class="etapa explica">Mande uma gravação e, quando ela pedir o formato, use este estilo.</div>'}${decisao([`<button class="forte" data-estilo="escolher" ${id}${livres.length ? '' : ' disabled'}>Usar</button>`, `<button data-modificar="${esc(x.id)}">Modificar</button>`, `<button data-estilo="excluir" ${id}>Excluir</button>`])}`;
  return { id: x.id, numero: i + 1, nome: 'Estilo ' + String(i + 1).padStart(2, '0'), corpo: corpoDoEstilo(x), acoes };
}

// ---- a carousel ----
function doCarrossel(v, e) {
  const passo = estiloSaindo(v, e) ? 'A Edição está desenhando o seu estilo' : v.andamento?.mensagem || textoDaEspera(v);
  const corpo = v.erro ? blocoDeErro(v)
    : v.etapa === 'esperando-estilo' && !v.trabalhando ? `<div class="etapa">O texto dos slides já está escrito. Quando você aprovar o seu estilo, ele é montado sozinho.</div><div class="acoes"><button class="forte" data-acao="estilo-de-carrossel">${e.estilosDeCarrossel?.total ? 'Ver o meu estilo' : 'Criar o meu estilo'}</button></div>`
    : `<div class="trabalho">${esc(passo)}…</div>${barra(v)}`;
  return `<div data-id="${esc(v.id)}">${voltar(v.tema || v.id, passo)}<div class="ficha">${corpo}</div><button class="link" data-acao="cancelar-edicao">Cancelar este carrossel</button></div>`;
}
// ---- cancelled: while the room is still stopping there is nothing to click ----
const cartaoCancelado = v => `<div class="ficha" data-id="${esc(v.id)}"><div class="topo-cartao"><h3>${esc(v.tema || v.id)}</h3>${seloDoTipo(v)}</div>${trilha(v)}<div class="etapa">${v.trabalhando ? 'Parando…' : v.canceladoDe !== 'aprovacao-pacote' && ehCarrossel(v) ? 'Carrossel cancelado' : esc(textoDaEspera(v))}</div>`
  + `${v.trabalhando ? '' : `<div class="acoes"><button data-acao="voltar-pra-edicao">${ehCarrossel(v) ? 'Voltar pro carrossel' : 'Voltar pra edição'}</button></div>`}</div>`;

// ---- a video ----
function doVideo(s, v, e) {
  const topo = voltar(v.tema || v.id, v.andamento?.mensagem || textoDaEspera(v)), cancelar = '<button class="link" data-acao="cancelar-edicao">Cancelar a edição</button>';
  let corpo = '';
  if (v.erro) corpo = `<div class="ficha">${blocoDeErro(v)}</div>${cancelar}`;
  else if (v.trabalhando || TRABALHO.includes(v.etapa)) corpo = `<div class="ficha">${trabalho(v)}${v.estiloUsado ? `<div class="etapa">Estilo: ${esc(v.estiloUsado.nome)}</div>` : ''}</div>${cancelar}`;
  else if (v.etapa === 'escolhas-edicao') {
    const lista = banco.estilos.map((x, i) => cartaoDoEstilo(s, x, i, e, v));
    corpo = `<div class="ficha"><h3>Escolher na hora</h3><div class="etapa">Formato, estilo visual, música e efeitos.</div><div class="acoes"><button class="${lista.length ? '' : 'forte'}" data-acao="painel">Escolher formato e estilo</button>${lista.length ? '<button data-acao="estilos">Usar um estilo guardado</button>' : ''}${e.ultimasEscolhas?.resumo ? `<button data-acao="mesmas">Repetir o último vídeo (${esc(e.ultimasEscolhas.resumo)})</button>` : ''}</div></div>`
      + (lista.length ? `<div id="estilos-guardados">${grupo('Ou use um estilo guardado', leitor(lista, s.naTela.get(v.id)))}</div>` : '<div class="etapa explica">Você ainda não tem estilos guardados. Volte e cole o link de um vídeo com a edição que você gosta, ou guarde a edição de um vídeo seu depois de pronto.</div>') + cancelar;
  } else if (v.etapa === 'aprovacao-video') {
    const mudando = s.modificando.has(v.id);
    corpo = `<article class="ficha ideia"><header><h3>Vídeo editado</h3></header><dl>${campo('Recado da Edição', esc(v.notaEdicao || ''))}${campo('Estilo', esc(v.estiloUsado?.nome || ''))}</dl><div class="acoes">${botaoDaPrevia(v, 'largo')}</div>`
      + (mudando ? `<div class="mudanca"><textarea data-campo="revisao" data-rascunho="revisao-${esc(v.id)}" rows="4" placeholder="O que mudar? Ex.: legenda maior, tira a música" aria-label="O que mudar no vídeo"></textarea><div class="acoes"><button data-desistir="${esc(v.id)}">Cancelar</button><button class="forte" data-acao="revisar">Pedir a mudança</button></div></div>`
        : decisao(['<button class="forte" data-acao="aprovar">Aprovar</button>', `<button data-modificar="${esc(v.id)}">Modificar</button>`, '<button data-acao="cancelar-edicao">Recusar</button>'])) + '</article>'
      + '<div class="etapa explica">Aprovar exporta o vídeo e manda pra Postagem. Recusar para a edição e guarda o vídeo em Cancelados.</div><button class="link" data-acao="editar-de-novo">Começar de novo com outro formato ou estilo</button>';
  }
  return `<div data-id="${esc(v.id)}">${topo}${corpo}${pularPostagem(v)}</div>`;
}

function pedidos() {
  return banco.pedidos.map(p => {
    const id = `data-pedido-id="${esc(p.id)}"`, nome = p.nome || (p.link ? p.link.replace(/^https?:\/\/(www\.)?/i, '').replace(/\?.*$/, '') : 'Vídeo que você mandou');
    return p.estado === 'erro' ? `<div class="ficha pedido"><div class="etapa">${esc(nome)}</div><div class="erro">${esc(p.erro)}</div><div class="acoes"><button data-pedido="tentar" ${id}>Tentar de novo</button><button data-pedido="dispensar" ${id}>Deixar pra lá</button></div></div>`
      : `<div class="ficha pedido andando"><div class="etapa">${esc(nome)}</div><div class="trabalho">${esc(p.passo || 'Na fila da Edição')}…</div><button class="link" data-pedido="dispensar" ${id}>Cancelar</button></div>`;
  }).join('');
}
function html(s, e, foi) {
  if (foi) return foi;
  const v = e.videos.find(x => x.id === s.aberta), cancelados = e.videos.filter(cancelado);
  if (v && cancelado(v)) return `${voltar('Cancelados', '', CANCELADOS)}${cartaoCancelado(v)}`;
  if (v) return ehCarrossel(v) ? doCarrossel(v, e) : doVideo(s, v, e);
  const deCarrossel = htmlDosEstilosDeCarrossel(); if (deCarrossel) return deCarrossel;
  if (PASTAS[s.aberta] && daPasta(s.aberta).length) return voltar(PASTAS[s.aberta].nome, PASTAS[s.aberta].sobre) + leitor(daPasta(s.aberta).map((x, i) => cartaoDoEstilo(s, x, i, e)), s.naTela.get(s.aberta));
  if (s.aberta === CANCELADOS && cancelados.length) return voltar('Cancelados', 'Nada foi apagado. Dá pra voltar de onde parou.') + cancelados.map(cartaoCancelado).join('');
  s.aberta = null;
  const videos = e.videos.filter(x => daEdicao(x) && !cancelado(x)), espera = videos.filter(x => esperaNaEdicao(x, e)), andando = videos.filter(x => !espera.includes(x));
  const cartao = (x, sim = false) => ({ ...pastaDoVideo(x, sim), ...(estiloSaindo(x, e) && !x.erro ? { etapa: 'A Edição está desenhando o seu estilo' } : {}) });
  const nMesmas = e.ultimasEscolhas ? esperandoEscolha(e).length : 0;
  const mesmas = nMesmas >= 2 ? `<button data-acao-lista="mesmas-todos"${mesmasTodosRodando ? ' disabled' : ''}>Usar as mesmas em todos (${nMesmas})</button>` : '';
  const usadas = new Set([...banco.estilos, ...banco.pedidos].map(x => x.link).filter(Boolean)), sugestoes = referencias.filter(l => !usadas.has(l)).slice(0, 3);
  const guardados = Object.entries(PASTAS).map(([id, p]) => ({ id, nome: p.nome, n: daPasta(id).length, etapa: plural(daPasta(id).length, 'estilo', 'estilos') })).filter(p => p.n);
  return grupo(`Esperando você${mesmas}`, pastas(espera.map(x => cartao(x, true)))) + grupo('Trabalhando', pastas(andando.map(x => cartao(x))))
    + grupo('Carrosséis', pastaDosEstilosDeCarrossel()) + grupo('Vídeos', ' ')
    + `<form class="ficha" data-novo-estilo><h3>Estilo de vídeo novo</h3><div class="etapa">Gostou da edição de um vídeo? Cole o link que a Edição aprende o estilo.</div>
      <input type="text" inputmode="url" data-rascunho="estilo-link" placeholder="Link do Reels, TikTok ou YouTube" aria-label="Link do vídeo de referência" autocomplete="off" spellcheck="false">
      ${sugestoes.length ? `<div class="sugestoes"><small>Das referências do seu perfil:</small>${sugestoes.map(l => `<button type="button" data-sugestao="${esc(l)}">${esc(l.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 34))}</button>`).join('')}</div>` : ''}
      <div class="acoes"><button class="forte">Aprender este estilo</button><label class="botao">Mandar o arquivo<input type="file" accept="video/*" data-arquivo-estilo hidden></label></div></form>`
    + pedidos() + grupo('Estilos de vídeo guardados', guardados.length ? pastas(guardados) : '<div class="etapa explica">Nenhum ainda. Você também pode guardar a edição de um vídeo seu: abra ele em <b>Prontos</b> e clique em <b>Guardar este estilo de edição</b>.</div>')
    + (cancelados.length ? grupo('Cancelados', pastas([{ id: CANCELADOS, nome: plural(cancelados.length, 'conteúdo cancelado', 'conteúdos cancelados'), etapa: 'Dá pra voltar de onde parou' }])) : '');
}

let mesmasTodosRodando = false;
async function mesmasEmTodos(btn) {
  if (mesmasTodosRodando) return;
  mesmasTodosRodando = true; btn.disabled = true;
  try {
    const r = await api.post('/api/edicao/mesmas-escolhas');
    if (r?.pulados?.length) alert(r.pulados.map(p => `${p.tema}: ${p.motivo}`).join('\n'));
  } catch (e) { avisar(e.message); }
  finally { mesmasTodosRodando = false; window.ESC.lerEstado(); }
}

async function ler() {
  if (lendo) return;
  lendo = true;
  try {
    const antes = revLida === null ? null : new Set(banco.estilos.map(x => x.id));
    banco = await api.get('/api/estilos'); revLida = banco.rev;
    const novo = antes && banco.estilos.find(x => !antes.has(x.id) && x.origem === 'referencia');
    if (novo) avisar(`Estilo “${novo.nome}” pronto pra usar.`, 'Ver', () => abrirEstilo(novo.id));
  } finally { lendo = false; }
}
let secao;
export async function atualizarEdicao(estado) { if (estado.estilos && estado.estilos.rev !== revLida) { await ler(); secao.desenhar(); } }
export async function abrirEstilo(id) {
  const achar = () => banco.estilos.find(y => y.id === id);
  if (!achar()) try { banco = await api.get('/api/estilos'); } catch (e) { console.warn('estilos:', e.message); } // just kept: the next reading has not brought it yet
  const x = achar(); secao.abrir(x ? (x.origem === 'video' ? 'de-video' : 'de-referencia') : null, id);
}

export function iniciarEdicao() {
  const cada = id => `/api/estilos/${encodeURIComponent(id)}`;
  const fazer = (fn, b) => s.fazer(async () => { await fn(); await ler(); }, b);
  // The student's own references of the profile: only what is a link to one video can be studied.
  const lerReferencias = () => api.get('/api/cerebro').then(r => { referencias = [r.perfil?.referencias?.edicao].flat().filter(l => typeof l === 'string' && /^https?:\/\/\S+$/.test(l) && /\/(reel|reels|p|video|shorts|watch)\b|youtu\.be\/|vm\.tiktok/.test(l)); }).catch(() => {});
  const s = secao = criarSecao('edicao', { html, tem: daEdicao,
    clique(d, b) {
      if (cliqueNosEstilosDeCarrossel(d, b)) return;
      if (d.acaoLista === 'mesmas-todos') return void mesmasEmTodos(b);
      if (d.acao === 'estilos') return s.el.querySelector('#estilos-guardados').scrollIntoView({ block: 'start' });
      if (d.acao) return void (async () => {
        const v = b.closest('[data-id]').dataset.id; await agir(b); if (d.acao === 'revisar') s.modificando.delete(v);
        // Back from Cancelados: on to the video, which may belong to another room.
        if (d.acao === 'voltar-pra-edicao' && !cancelado(window.ESC.ultimoEstado.videos.find(x => x.id === v))) s.aberta = v;
        s.desenhar();
      })();
      if (d.abrirMudanca) { const x = banco.estilos.find(y => y.id === d.abrirMudanca); if (x) { preencherRascunho('nome-' + x.id, x.nome); preencherRascunho('regras-' + x.id, x.regras || ''); } return; }
      if (d.sugestao) { preencherRascunho('estilo-link', d.sugestao); const c = s.el.querySelector('[data-rascunho="estilo-link"]'); c.value = d.sugestao; c.focus(); return; }
      if (d.pedido) return void fazer(() => api.post(`/api/estilos/pedidos/${encodeURIComponent(d.pedidoId)}/${d.pedido}`), b);
      const x = banco.estilos.find(y => y.id === d.estiloId), livres = esperandoEscolha(window.ESC.ultimoEstado);
      const usar = video => fazer(async () => { await api.post(`/api/videos/${encodeURIComponent(video)}/usar-estilo`, { estiloId: x.id }); escolhendo = null; s.aberta = video; avisar(`A Edição começou com o estilo “${x.nome}”.`); }, b);
      if (d.estilo === 'nao-usar') { escolhendo = null; s.desenhar(); }
      else if (!x) return;
      else if (d.estilo === 'usar') usar(d.video);
      else if (d.estilo === 'escolher') { if (livres.length === 1) usar(livres[0].id); else { escolhendo = x.id; s.desenhar(); } }
      else if (d.estilo === 'salvar') fazer(async () => { await api.post(cada(x.id) + '/modificar', { nome: rascunho('nome-' + x.id), regras: rascunho('regras-' + x.id) }); s.modificando.delete(x.id); }, b);
      else if (d.estilo === 'excluir') { if (confirm(`Excluir o estilo “${x.nome}”?\n\nOs vídeos feitos com ele continuam aqui. O estilo não volta.`)) fazer(() => api.del(cada(x.id)), b); }
    },
    enviar(form) {
      if (form.dataset.novoEstilo === undefined) return;
      const link = rascunho('estilo-link').trim(); if (!link) return avisar('Cole o link do vídeo.');
      fazer(async () => { await api.post('/api/estilos/link', { link }); esquecer('estilo-link'); form.querySelector('input').value = ''; avisar('A Edição vai estudar esse vídeo. Eu aviso quando o estilo estiver pronto.'); }, form.querySelector('button.forte'));
    } });
  s.el.addEventListener('change', e => {
    const c = e.target.closest('[data-arquivo-estilo]'), f = c?.files[0]; if (!f) return; c.value = '';
    comAviso(f.name, () => fazer(() => api.uploadEstilo(f)));
  });
  iniciarEstilosDeCarrossel(s);
  aoAbrirItem('edicao', ({ item, chave }) => {
    s.aberta = item || (chave === CANCELADOS ? CANCELADOS : ['estilo-de-carrossel', 'erro-estilo-de-carrossel'].includes(chave) ? estiloQuePede(chave === 'estilo-de-carrossel' ? 'pra-ver' : 'erro') : null);
    return chave === 'erro-estilo' ? '.pedido:has(.erro)' : null;
  });
  lerReferencias(); addEventListener('perfil-salvo', () => lerReferencias().then(s.desenhar));
  return s;
}
