// The room of Edição: on top, what is being done now, how long is left and the numbers of the room; under it, the list (what waits,
// the queue, the styles, the carousels and the cancelled ones) and what was chosen on the right. Inside a video that waits for the
// choices, each card is a style that can be used right there. A new style comes from the link (or the file) of a video the student
// likes, or from one of their own finished videos.
import { api } from './api.js';
import { estiloSaindo, fazendoNaEdicao, itensEsperando, salaDoVideo } from '../lib/esperando.mjs';
import { textoDaMedia } from '../lib/estimativa.mjs';
import { ehCarrossel, textoDaEspera } from '../lib/ficha.mjs';
import { PASSOS } from '../lib/passos.mjs';
import { agir } from './acoes.js';
import { barra, blocoDeErro, comBarra, comecarPor, criarSecao, cuidarDosPlayers, duas, leitura, nadaAberto, pastaDoVideo, pastas, pularPostagem, selo, seloDoTipo, trilha, voltar, leitor, grupo, decisao, campo } from './cartoes.js';
import { cliqueNosEstilosDeCarrossel, dosEstilosDeCarrossel, estiloAndando, estiloQuePede, htmlDosEstilosDeCarrossel, iniciarEstilosDeCarrossel, pastaDosEstilosDeCarrossel, PASTA as CARROSSEL } from './estilos-de-carrossel.js';
import { aoAbrirItem } from './janela.js';
import { $, comAviso, esc, urlSegura, avisar, plural, rascunho, esquecer, preencherRascunho } from './util.js';

const TRABALHO = ['bruto-recebido', 'editando', 'exportando', 'montando-carrossel'];
const daEdicao = v => salaDoVideo(v) === 'edicao', cancelado = v => v.etapa === 'cancelado', CANCELADOS = 'cancelados', ESTILOS = 'estilos';
const esperandoEscolha = e => e.videos.filter(v => v.etapa === 'escolhas-edicao' && !v.erro && !v.trabalhando);

let banco = { estilos: [], pedidos: [] }, revLida = null, lendo = false, referencias = [];
let escolhendo = null; // the style whose "which video?" list is open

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
  if (video) acoes = `<div class="acoes"><button class="largo" data-estilo="usar" ${id} data-video="${esc(video.id)}">Usar neste vídeo</button></div>`;
  else if (s.modificando.has(x.id)) acoes = `<div class="mudanca"><label>Nome<input type="text" data-rascunho="nome-${esc(x.id)}" maxlength="60"></label><label>O que ele sempre faz (uma regra por linha)<textarea data-rascunho="regras-${esc(x.id)}" rows="6" maxlength="2000" placeholder="Ex.: legenda grande e amarela"></textarea></label><div class="acoes"><button data-desistir="${esc(x.id)}">Cancelar</button><button class="forte" data-estilo="salvar" ${id}>Salvar</button></div></div>`;
  else if (escolhendo === x.id && livres.length) acoes = `<div class="titulo-bloco">Em qual vídeo?</div>${livres.map(v => `<button class="largo" data-estilo="usar" ${id} data-video="${esc(v.id)}">${esc(v.tema || v.id)}</button>`).join('')}<button class="link" data-estilo="nao-usar">Cancelar</button>`;
  else acoes = `${livres.length ? '' : '<div class="etapa explica">Mande uma gravação e, quando ela pedir o formato, use este estilo.</div>'}${decisao([`<button class="forte" data-estilo="escolher" ${id}${livres.length ? '' : ' disabled'}>Usar</button>`, `<button data-modificar="${esc(x.id)}">Modificar</button>`, `<button data-estilo="excluir" ${id}>Excluir</button>`])}`;
  return { id: x.id, numero: i + 1, nome: 'Estilo ' + String(i + 1).padStart(2, '0'), corpo: corpoDoEstilo(x), acoes };
}

// ---- what the room is doing now, and its numbers ----
// Drawn apart from the two columns: the bar goes on without touching what is open. A whole edit is the only one with steps, and the
// only one that says it is being measured for the first time.
const SEIS = `<ol class="passos seis" aria-hidden="true">${PASSOS.map(p => `<li><i></i>${p.nome}</li>`).join('')}</ol>`; // only seen by caber(): the steps take a moment to come
function umTrabalho({ ir, nome, tipo, fazendo, andamento = null, tempo = null, primeira = false, aqui = false, completa = false, comTempo = false }) {
  const passos = andamento?.passos ? `<ol class="passos">${andamento.passos.map(p => `<li class="${p.situacao}"${p.situacao === 'agora' ? ' aria-current="step"' : ''}><i${p.situacao === 'feito' ? ' role="img" aria-label="Feito:">✓' : '>'}</i>${esc(p.nome)}</li>`).join('')}</ol>` : '';
  // Only when there is little height (caber): where it is, in words.
  const n = andamento?.passos?.findIndex(p => p.situacao === 'agora') ?? -1, mensagem = `${esc(fazendo.replace(/[.…]+$/, ''))}…`, curto = n < 0 ? mensagem : `${esc(andamento.passos[n].nome)}, ${n + 1} de ${andamento.passos.length}`;
  return `<section class="fazendo${aqui ? ' aqui' : ''}${comTempo ? ' com-tempo' : ''}"><div class="quem" data-parte="quem"><span class="rotulo">Agora</span>${tipo ? selo(tipo) : ''}<button class="nome" ${ir}>${esc(nome)}</button></div><div class="quanto-falta" data-parte="falta">${tempo ? `<span title="${esc(tempo.texto)}">${esc(tempo.texto)}</span>` : ''}</div>
    <div class="como" data-parte="como"><div class="mensagem" title="${mensagem}">${mensagem}</div><div class="andamento">${barra({ andamento: { progresso: andamento?.progresso ?? null } })}<div class="curto" title="${curto}">${curto}</div></div>${passos}${completa ? SEIS : ''}${primeira ? '<div class="primeira">Sua primeira edição medida: depois dela eu consigo estimar</div>' : ''}</div></section>`;
}
const edicaoCompleta = v => v.etapa === 'editando' && !v.revisao;
const irPara = id => `data-pasta="${esc(id)}" data-foco="agora-${esc(id)}"`;
const oQueFaz = (v, s) => umTrabalho({ nome: v.tema || v.id, tipo: ehCarrossel(v) ? 'Carrossel' : '', fazendo: v.andamento?.mensagem || textoDaEspera(v), andamento: v.andamento, tempo: v.tempo, aqui: v.id === s.aberta,
  ir: daEdicao(v) ? irPara(v.id) : `data-abrir="${salaDoVideo(v)}" data-item="${esc(v.id)}" data-foco="agora-${esc(v.id)}"`, primeira: v.primeiraMedida, completa: edicaoCompleta(v), comTempo: !ehCarrossel(v) });
// `aoLado`: with something else open, the message keeps to one line.
function doAgora(s, e, fazendo, { espera, livre, aoLado }) {
  const estilo = banco.pedidos.find(p => p.estado !== 'erro' && p.passo), slides = estiloAndando();
  const lista = [...fazendo.map(v => oQueFaz(v, s)), ...(estilo ? [umTrabalho({ ir: irPara(ESTILOS), nome: nomeDoPedido(estilo), tipo: 'Estilo de vídeo', fazendo: estilo.passo, aqui: s.aberta === ESTILOS })] : []), ...(slides ? [umTrabalho({ ir: irPara(slides.id), nome: slides.nome, tipo: 'Estilo de carrossel', fazendo: slides.passo, aqui: s.aberta === slides.id })] : [])];
  const mandar = `<button${livre ? ' class="forte"' : ''} data-acao-lista="mandar-gravacao" data-foco="mandar-gravacao">Mandar gravação</button>`;
  const parado = `<div class="parado"><div><b>${espera ? 'Nada em edição agora' : 'Mande uma gravação'}</b><span>${espera ? 'O próximo passo é seu: veja o que está esperando você.' : 'Você escolhe o estilo e aprova no fim. O resto é com a Edição.'}</span></div>${mandar}</div>`;
  const { noMes, naFila, mediaMs } = e.edicao, media = textoDaMedia(mediaMs), numero = (n, texto) => `<p><b>${n || '–'}</b> ${texto}</p>`;
  return `<div class="agora-na-sala${lista.length ? '' : ' sem-nada'}${aoLado ? ' ao-lado' : ''}" data-parte="agora"><div class="trabalhos" data-parte="trabalhos">${lista.join('') || parado}</div><div class="tres-numeros" data-parte="numeros">${numero(noMes, noMes === 1 ? 'editado no mês' : 'editados no mês')}${numero(naFila, 'na fila')}${numero(media, media ? 'por vídeo' : 'min por vídeo')}</div></div>`;
}

// ---- a carousel ----
const cancelarEdicao = texto => `<button class="link" data-acao="cancelar-edicao">${texto}</button>`;
const daBarra = (recado, botoes, guardada = false) => `<div${guardada ? ' class="guardada"' : ''}>${recado ? `<span>${recado}</span>` : ''}${botoes}</div>`;
// Nothing to do about it now: what comes next, without anyone asking.
const semFazerNada = (v, depois, mais = '') => `<div class="ficha"><h3>${v.naFila ? 'Esperando a vez' : 'Você não precisa fazer nada agora'}</h3><div class="etapa explica">${v.naFila ? 'Começa sozinho quando a sala terminar o que está fazendo.' : depois}</div>${mais}</div>`;
function doCarrossel(v, e) {
  const cancelar = cancelarEdicao('Cancelar este carrossel'), topo = sobre => voltar(v.tema || v.id, sobre);
  if (v.erro) return `<div data-id="${esc(v.id)}">${topo('Precisa de você')}<div class="ficha">${blocoDeErro(v)}</div>${cancelar}</div>`;
  if (v.etapa !== 'esperando-estilo' || v.trabalhando) return `<div data-id="${esc(v.id)}">${topo(v.andamento ? `${v.andamento.mensagem}…` : textoDaEspera(v))}${semFazerNada(v, 'Quando os slides ficarem prontos, o carrossel aparece na Postagem pra você ver e aprovar.')}${cancelar}</div>`;
  const saindo = estiloSaindo(v, e), botao = forte => `<button${forte ? ' class="forte"' : ''} data-acao="estilo-de-carrossel">${e.estilosDeCarrossel?.total ? 'Ver o meu estilo' : 'Criar o meu estilo'}</button>`;
  return comBarra(v.id, `${topo(saindo ? 'A Edição está desenhando o seu estilo' : textoDaEspera(v))}<div class="ficha"><div class="etapa explica">O texto dos slides já está escrito. Quando você aprovar o seu estilo, ele é montado sozinho.</div>${saindo ? `<div class="acoes">${botao(false)}</div>` : ''}</div>${cancelar}`, saindo ? '' : daBarra('Falta só o estilo.', botao(true)));
}
// ---- cancelled: while the room is still stopping there is nothing to click ----
const cartaoCancelado = v => `<div class="ficha" data-id="${esc(v.id)}"><div class="topo-cartao"><h3>${esc(v.tema || v.id)}</h3>${seloDoTipo(v)}</div>${trilha(v)}<div class="etapa">${v.trabalhando ? 'Parando…' : v.canceladoDe !== 'aprovacao-pacote' && ehCarrossel(v) ? 'Carrossel cancelado' : esc(textoDaEspera(v))}</div>`
  + `${v.trabalhando ? '' : `<div class="acoes"><button data-acao="voltar-pra-edicao">${ehCarrossel(v) ? 'Voltar pro carrossel' : 'Voltar pra edição'}</button></div>`}</div>`;

// ---- a video ----
const proximaSala = v => (v.pular.includes('postagem') ? 'guarda em Prontos' : 'manda pra Postagem');
function doVideo(s, v, e) {
  const topo = sobre => `<div data-parte="topo">${voltar(v.tema || v.id, sobre)}</div>`, cancelar = cancelarEdicao('Cancelar a edição'), pular = pularPostagem(v);
  if (v.erro) return `<div data-id="${esc(v.id)}">${topo('Precisa de você')}<div class="ficha">${blocoDeErro(v)}</div>${cancelar}${pular}</div>`;
  if (v.trabalhando || TRABALHO.includes(v.etapa)) {
    const depois = v.etapa === 'bruto-recebido' ? 'Já já eu peço pra você escolher o formato e o estilo.' : v.etapa === 'exportando' ? `Quando o vídeo final ficar pronto, a Edição ${proximaSala(v)}.` : 'Eu aviso quando der pra assistir.';
    return `<div data-id="${esc(v.id)}">${topo(v.trabalhando ? '' : textoDaEspera(v))}${semFazerNada(v, depois, v.estiloUsado ? `<div class="etapa">Estilo: <b>${esc(v.estiloUsado.nome)}</b></div>` : '')}${cancelar}${pular}</div>`;
  }
  if (v.etapa === 'escolhas-edicao') {
    const lista = banco.estilos.map((x, i) => cartaoDoEstilo(s, x, i, e, v)), ultimo = e.ultimasEscolhas?.resumo;
    const curtos = `${ultimo ? `<button data-acao="mesmas">Repetir o último vídeo (${esc(ultimo)})</button>` : ''}${lista.length ? '<button data-acao="estilos">Usar um estilo guardado</button>' : ''}`;
    return comBarra(v.id, `${topo(textoDaEspera(v))}<div class="ficha"><h3>Como você quer este vídeo?</h3><div class="etapa explica">Você escolhe o formato, o estilo visual, a música e os efeitos. Depois disso, a Edição trabalha sozinha.</div>${curtos ? `<div class="titulo-bloco">Mais rápido</div><div class="acoes">${curtos}</div>` : ''}</div>`
      + (lista.length ? `<div id="estilos-guardados">${grupo('Ou use um estilo guardado', leitor(lista, s.naTela.get(v.id)))}</div>` : '<div class="etapa explica">Você ainda não tem estilos guardados. Em <b>Estilos de vídeo</b> dá pra colar o link de um vídeo com a edição que você gosta, ou guarde a edição de um vídeo seu depois de pronto.</div>') + cancelar + pular,
    daBarra('A edição começa assim que você escolher.', '<button class="forte" data-acao="painel">Escolher formato e estilo</button>'));
  }
  // To watch and approve. The player is a piece of its own: neither the field of the change nor a new reading touches it.
  const mudando = s.modificando.has(v.id);
  const midia = v.previaEm ? `<video controls playsinline preload="metadata" src="/api/videos/${encodeURIComponent(v.id)}/previa.mp4?v=${v.previaEm}"></video><div class="acoes"><button data-acao="previa">Ver maior</button></div>` : '<div class="sem-video">Não consegui montar a prévia pra você assistir.</div>';
  const mexer = mudando ? `<div class="mudanca"><textarea data-campo="revisao" data-rascunho="revisao-${esc(v.id)}" rows="4" placeholder="O que mudar? Ex.: legenda maior, tira a música" aria-label="O que mudar no vídeo"></textarea><div class="acoes"><button data-desistir="${esc(v.id)}">Cancelar</button><button class="forte" data-acao="revisar">Pedir a mudança</button></div></div>`
    : decisao([`<button data-modificar="${esc(v.id)}">Modificar</button>`, '<button data-acao="cancelar-edicao">Recusar</button>']);
  return comBarra(v.id, `${topo(textoDaEspera(v))}<div class="post-lados"><div class="post-midia" data-parte="midia">${midia}</div><div data-parte="texto"><article class="ficha ideia"><header><h3>Vídeo editado</h3></header><dl>${campo('Recado da Edição', esc(v.notaEdicao || ''))}${campo('Estilo', esc(v.estiloUsado?.nome || ''))}</dl>${mexer}</article>
    <div class="etapa explica">Aprovar gera o vídeo final e ${proximaSala(v)}. Recusar para a edição e guarda o vídeo em Cancelados.</div><button class="link" data-acao="editar-de-novo">Começar de novo com outro formato ou estilo</button>${pular}</div></div>`,
  // Out of the way while a change is being written, but still there for caber() to count with.
  v.previaEm ? daBarra('Assistiu e gostou?', '<button class="forte" data-acao="aprovar">Aprovar e exportar</button>', mudando) : daBarra('', '<button data-acao="aprovar">Aprovar sem assistir</button><button class="forte" data-acao="montar-previa">Tentar montar de novo</button>', mudando));
}

// ---- the styles of video ----
const nomeDoPedido = p => p.nome || (p.link ? p.link.replace(/^https?:\/\/(www\.)?/i, '').replace(/\?.*$/, '') : 'Vídeo que você mandou');
function pedidos() {
  return banco.pedidos.map(p => {
    const id = `data-pedido-id="${esc(p.id)}"`, nome = nomeDoPedido(p);
    return p.estado === 'erro' ? `<div class="ficha pedido"><div class="etapa">${esc(nome)}</div><div class="erro">${esc(p.erro)}</div><div class="acoes"><button data-pedido="tentar" ${id}>Tentar de novo</button><button data-pedido="dispensar" ${id}>Deixar pra lá</button></div></div>`
      : `<div class="ficha pedido andando"><div class="etapa">${esc(nome)}</div><div class="trabalho">${esc(p.passo || 'Na fila da Edição')}…</div><button class="link" data-pedido="dispensar" ${id}>Cancelar</button></div>`;
  }).join('');
}
// Learning a new one on the side; the kept ones, one at a time, on the other.
function osEstilos(s, e) {
  const usadas = new Set([...banco.estilos, ...banco.pedidos].map(x => x.link).filter(Boolean)), sugestoes = referencias.filter(l => !usadas.has(l)).slice(0, 3), n = banco.estilos.length;
  const ocupado = n && (esperandoEscolha(e).length || banco.estilos.some(x => s.modificando.has(x.id))); // the strong button is in the card
  const novo = `<form class="ficha" data-novo-estilo><h3>Aprender um estilo novo</h3><div class="etapa">Gostou da edição de um vídeo? Cole o link que a Edição aprende o estilo.</div>
      <input type="text" inputmode="url" data-rascunho="estilo-link" placeholder="Link do vídeo" aria-label="Link do vídeo de referência (Reels, TikTok ou YouTube)" autocomplete="off" spellcheck="false">
      ${sugestoes.length ? `<div class="sugestoes"><small>Das referências do seu perfil:</small>${sugestoes.map(l => `<button type="button" data-sugestao="${esc(l)}">${esc(l.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 34))}</button>`).join('')}</div>` : ''}
      <div class="acoes"><button class="${ocupado ? '' : 'forte'}">Aprender este estilo</button><label class="botao">Mandar o arquivo<input type="file" accept="video/*" data-arquivo-estilo hidden></label></div></form>`;
  const guardar = 'Você também pode guardar a edição de um vídeo seu: abra ele em <b>Prontos</b> e clique em <b>Guardar este estilo de edição</b>.';
  return `<div class="estilos-de-video">${voltar('Estilos de vídeo', n ? 'Clique em Usar quando uma gravação pedir o formato e o estilo.' : 'Um estilo guarda o jeito de uma edição, pra usar de novo com um clique.')}${n ? leitura(leitor(banco.estilos.map((x, i) => cartaoDoEstilo(s, x, i, e)), s.naTela.get(ESTILOS)), `${pedidos()}${novo}<div class="etapa">${guardar}</div>`)
    : `${pedidos()}${novo}<div class="etapa explica">${guardar}</div>`}</div>`;
}
function pastaDosEstilos(s) {
  const n = banco.estilos.length, erro = banco.pedidos.some(p => p.estado === 'erro'), andando = banco.pedidos.some(p => p.estado !== 'erro');
  return pastas([{ id: ESTILOS, nome: 'Estilos de vídeo', espera: erro, aqui: s.aberta === ESTILOS, etapa: erro ? 'Precisa de você' : andando ? 'Aprendendo um estilo' : n ? plural(n, 'guardado', 'guardados') : 'Aprenda um com o link de um vídeo' }]);
}

// Where what waits without being a video is solved (`chave` of lib/esperando.mjs).
const lugarDe = chave => (chave === 'erro-estilo' ? ESTILOS : chave === 'estilo-de-carrossel' ? estiloQuePede('pra-ver') : chave === 'erro-estilo-de-carrossel' ? estiloQuePede('erro') : null);

// Two versions of the room: whole or, when what is open would be left with too little height, short on top (.pouca-altura, in
// src/shell.html). Chosen only when `situacao` or the window changes, never by a reading of the state: whoever is watching or scrolling
// does not see it move. And always the same for the same case: while it is measured (.medindo), texts that come and go count with a fixed size.
const PLAYER = 190, RESTO = 160; // the least that a player, and anything else, is left with
let situacao = '', decidida = null; // what is open and the jobs (html); for which case the version was chosen
function caber(el) {
  const caso = `${el.clientWidth}x${el.clientHeight} ${situacao}`; if (caso === decidida || !el.clientHeight) return;
  const lado = ['.lado-detalhe', '.lado-lista'].map(c => el.querySelector(c)).find(c => c?.checkVisibility()); if (!lado) return;
  const rola = lado.querySelector('.rolagem') || lado, lados = rola.querySelector('.post-lados'), rolagens = [rola, el.querySelector('.lado-lista')].map(c => [c, c.scrollTop]);
  const medir = () => { // the top of .post-lados and not of the player, which is sticky: it goes along with the scroll
    if (!lados) return rola.clientHeight >= RESTO;
    const { paddingTop, paddingBottom } = getComputedStyle(rola), acima = Math.ceil(lados.getBoundingClientRect().top - rola.getBoundingClientRect().top + rola.scrollTop + (lados.querySelector('.post-midia .acoes')?.offsetHeight || 0) + 16);
    el.style.setProperty('--acima', `${acima - parseFloat(paddingTop) - parseFloat(paddingBottom)}px`); return rola.clientHeight - acima >= PLAYER;
  };
  el.classList.remove('pouca-altura'); el.classList.add('medindo');
  if (!medir()) { el.classList.add('pouca-altura'); medir(); }
  el.classList.remove('medindo'); for (const [c, topo] of rolagens) c.scrollTop = topo;
  decidida = caso;
}

function html(s, e, foi) {
  const daqui = e.videos.filter(x => daEdicao(x) && !cancelado(x)), cancelados = e.videos.filter(cancelado), fazendo = fazendoNaEdicao(e.videos);
  // Everything that waits here, the same that the column and the count of the room say. The styles have their own place on the list.
  const faltam = itensEsperando(e).filter(i => i.sala === 'edicao'), total = faltam.reduce((n, i) => n + i.quantos, 0), espera = daqui.filter(x => faltam.some(i => i.item === x.id)), lugares = [...espera.map(x => x.id), ...faltam.filter(i => !i.item).map(i => lugarDe(i.chave))].filter(Boolean);
  const resto = daqui.filter(x => !espera.includes(x) && !fazendo.includes(x)), slides = resto.filter(ehCarrossel), fila = resto.filter(x => x.naFila && !ehCarrossel(x));
  const existe = s.aberta === ESTILOS || (s.aberta === CANCELADOS && cancelados.length) || dosEstilosDeCarrossel(s.aberta) || [...daqui, ...cancelados].some(x => x.id === s.aberta);
  // Alone, it opens by itself. Two styles of carousel are two things; the styles of video that failed are all on the same screen.
  const soUm = faltam.length === 1 && (faltam[0].quantos === 1 || faltam[0].chave === 'erro-estilo');
  if (!foi) s.escolher(existe ? [s.aberta] : soUm ? lugares : []);
  const v = [...daqui, ...cancelados].find(x => x.id === s.aberta), lista = (l, sim = false) => pastas(l.map(x => ({ ...pastaDoVideo(x, sim), aqui: x === v, ...(x.naFila ? { etapa: ehCarrossel(x) ? 'Na fila' : '' } : estiloSaindo(x, e) && !x.erro ? { etapa: 'A Edição está desenhando o seu estilo' } : {}) })));
  const nMesmas = e.ultimasEscolhas ? esperandoEscolha(e).length : 0;
  const mesmas = nMesmas >= 2 ? `<button class="largo" data-acao-lista="mesmas-todos"${mesmasTodosRodando ? ' disabled' : ''}>Usar as mesmas em todos (${nMesmas})</button>` : '';
  const nada = () => (total ? nadaAberto(total === 1 ? 'Um estilo espera você' : `${total} esperam você`, 'Abra um por vez: o que falta em cada um aparece aqui.', lugares.length ? comecarPor(lugares.map(id => ({ id })), total === 1 ? 'Abrir' : 'Começar pelo primeiro') : '')
    : fazendo.length || fila.length ? nadaAberto('Você não precisa fazer nada agora', 'A Edição está cuidando de tudo. Quando precisar de você, aparece aqui e eu aviso na tela.')
    : nadaAberto('Como funciona', '<ol><li><b>Mande a gravação</b>, do jeito que saiu da câmera.</li><li><b>Escolha o estilo</b> da edição.</li><li><b>Assista e aprove.</b> Se quiser mudar algo, é só pedir.</li></ol>'));
  const detalhe = foi || (v ? (cancelado(v) ? `${voltar('Cancelados', '', CANCELADOS)}${cartaoCancelado(v)}` : ehCarrossel(v) ? doCarrossel(v, e) : doVideo(s, v, e))
    : s.aberta === ESTILOS ? osEstilos(s, e) : s.aberta === CANCELADOS ? voltar('Cancelados', 'Nada foi apagado. Dá pra voltar de onde parou.') + cancelados.map(cartaoCancelado).join('') : htmlDosEstilosDeCarrossel() || nada());
  const aoLado = !!s.aberta && !fazendo.some(x => x.id === s.aberta), estilos = [banco.pedidos.find(p => p.estado !== 'erro' && p.passo)?.id, estiloAndando()?.id];
  situacao = JSON.stringify([s.aberta, s.naLista, !!foi, v?.etapa, !!v?.previaEm, !!v?.erro, !!v?.trabalhando, total > 0, estilos, fazendo.map(x => [x.id, x.etapa, edicaoCompleta(x), !!x.primeiraMedida])]);
  return doAgora(s, e, fazendo, { espera: total, livre: !foi && !s.aberta && !total, aoLado }) + duas({ aberto: !s.naLista && !!s.aberta, detalhe,
    lista: grupo('Esperando você', (l => l && l + mesmas)(lista(espera, true))) + grupo('Na fila', lista(fila)) + grupo('Parados', lista(resto.filter(x => !slides.includes(x) && !fila.includes(x)))) + grupo('Estilos', pastaDosEstilos(s)) + grupo('Carrosséis', lista(slides) + pastaDosEstilosDeCarrossel())
      + (cancelados.length ? grupo('Cancelados', pastas([{ id: CANCELADOS, nome: plural(cancelados.length, 'conteúdo cancelado', 'conteúdos cancelados'), etapa: 'Dá pra voltar de onde parou', aqui: s.aberta === CANCELADOS || (!!v && cancelado(v)) }])) : '') });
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
  secao.abrir(ESTILOS, achar() ? id : null);
}

export function iniciarEdicao() {
  const cada = id => `/api/estilos/${encodeURIComponent(id)}`;
  const fazer = (fn, b) => s.fazer(async () => { await fn(); await ler(); }, b);
  // The student's own references of the profile: only what is a link to one video can be studied.
  const lerReferencias = () => api.get('/api/cerebro').then(r => { referencias = [r.perfil?.referencias?.edicao].flat().filter(l => typeof l === 'string' && /^https?:\/\/\S+$/.test(l) && /\/(reel|reels|p|video|shorts|watch)\b|youtu\.be\/|vm\.tiktok/.test(l)); }).catch(() => {});
  const s = secao = criarSecao('edicao', { html, tem: daEdicao, colunas: true, depois: caber,
    clique(d, b) {
      if (cliqueNosEstilosDeCarrossel(d, b)) return;
      if (d.acaoLista === 'mandar-gravacao') return $('#arquivo').click();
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
  iniciarEstilosDeCarrossel(s); cuidarDosPlayers(s); new ResizeObserver(() => caber(s.el)).observe(s.el); document.fonts.ready.then(() => { decidida = null; caber(s.el); });
  aoAbrirItem('edicao', ({ item, chave }) => {
    // Several of them: the room says how many, and the first is one click away.
    if (/estilo-de-carrossel$/.test(chave || '') && itensEsperando(window.ESC.ultimoEstado).find(i => i.chave === chave)?.quantos > 1) return void s.chegar(null, chave);
    s.chegar(item || (chave === CANCELADOS ? CANCELADOS : lugarDe(chave) || (/estilo-de-carrossel$/.test(chave || '') ? CARROSSEL : null)), chave);
    return chave === 'erro-estilo' ? '.pedido:has(.erro)' : null;
  });
  lerReferencias(); addEventListener('perfil-salvo', () => lerReferencias().then(s.desenhar));
  return s;
}
