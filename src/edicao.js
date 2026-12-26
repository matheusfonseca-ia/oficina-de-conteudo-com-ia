// The room of Edição: on top, what is being done now, how long is left and the numbers of the room; under it, the list (what waits,
// the queue, the styles, the carousels and the cancelled ones) and what was chosen on the right. A video that waits for the choices
// opens on the gallery: one card for each style, taken from the finished videos, that opens to be watched (src/ver-estilo.js) before it
// is used. The same gallery is in Estilos, where a new one is learned from the link (or the file) of a video the student likes.
import { api } from './api.js';
import { botaoDeArquivo, campoDeArquivo } from './arquivo.js';
import { estiloSaindo, fazendoNaEdicao, itensEsperando, salaDoVideo } from '../lib/esperando.mjs';
import { textoPorVideo } from '../lib/estimativa.mjs';
import { ehCarrossel, largado, textoDaEspera } from '../lib/ficha.mjs';
import { PASSOS } from '../lib/passos.mjs';
import { agir } from './acoes.js';
import { barra, blocoDeErro, comBarra, comecarPor, criarSecao, cuidarDosPlayers, duas, leitura, nadaAberto, pastaDoVideo, pastas, pularPostagem, selo, seloDoTipo, trilha, voltar, grupo, decisao, campo } from './cartoes.js';
import { telaQueMuda } from './cliques.js';
import { cliqueNosEstilosDeCarrossel, dosEstilosDeCarrossel, estiloAndando, estiloQuePede, htmlDosEstilosDeCarrossel, iniciarEstilosDeCarrossel, pastaDosEstilosDeCarrossel, PASTA as CARROSSEL } from './estilos-de-carrossel.js';
import { podeAbrirSala, aoAbrirItem, salaAberta } from './janela.js';
import { estaNoComputador } from './computador.js';
import { edicaoNoComputador, esperandoOComputador, noOutro, oQueFalta, oQueFaltaFazer, oQueFazer, qualGravacao, reparoDoComputador, vaiEsperar } from './no-computador.js';
import { aoMudarPerfil, pedirFoto, pintarRetratos } from './perfil-do-tweet.js';
import { comAviso, comeco, esc, avisar, plural, rascunho, esquecer, preencherRascunho } from './util.js';
import { abrirEstilo, amostra, atualizarEstilo, comoFica, iniciarVerEstilo, videoDo } from './ver-estilo.js';

const TRABALHO = ['bruto-recebido', 'editando', 'exportando', 'montando-carrossel'];
const daEdicao = v => salaDoVideo(v) === 'edicao', cancelado = v => v.etapa === 'cancelado', CANCELADOS = 'cancelados', ESTILOS = 'estilos';
const esperandoEscolha = e => e.videos.filter(v => v.etapa === 'escolhas-edicao' && !v.erro && !v.trabalhando);

let banco = { estilos: [], pedidos: [] }, revLida = null, lendo = false, referencias = [];

// ---- the gallery ----
// What the server has for each video that asks ('' = nobody does: Estilos): why a style does not fit depends on the video.
const galerias = new Map(), pedindo = new Map(), GERAL = '';
const galeriaDe = id => galerias.get(id) || null;
const usaveis = g => (g?.cartoes || []).filter(c => !c.motivo);
// `rev`: of the state that asks. Once for each: a gallery that changed after that state is not asked for again until the next one.
// Without it, something was just changed here: what is already on its way may be from before.
async function lerGaleria(id, rev = null) {
  if (rev && (pedindo.has(id) || [galeriaDe(id)?.rev, galeriaDe(id)?.pedida].includes(rev))) return false;
  while (pedindo.has(id)) await pedindo.get(id);
  const antes = galeriaDe(id), p = api.get(`/api/galeria${id && `?video=${encodeURIComponent(id)}`}`).then(g => { galerias.set(id, { ...g, pedida: rev }); return true; },
    e => { console.warn('galeria:', e.message); galerias.set(id, { cartoes: antes?.cartoes || [], rev: null, falhou: !antes?.cartoes.length }); return !antes; }).finally(() => pedindo.delete(id));
  pedindo.set(id, p); return p;
}
// A style as a card: a look at the video it came from. Clicking opens it to be watched: nothing starts from here.
function cartaoDaGaleria(c) {
  const id = esc(c.id), figura = c.imagem ? `<img src="${esc(c.imagem)}" alt="" loading="lazy">` : c.cores ? amostra(c.cores) : `<span class="sem-imagem">${c.tipo === 'ultima' ? 'Ainda sem vídeo pronto' : 'Sem imagem'}</span>`;
  const sobre = c.tipo === 'ultima' ? 'A sua última escolha' : c.origem === 'referencia' ? 'Aprendido de um vídeo que você mandou' : comoFica(c);
  return `<button class="estilo${c.motivo ? ' apagado' : ''}" data-ver-estilo="${id}" data-foco="estilo-${id}"><span class="capa${videoDo(c)?.exportadoEm ? ' tocar' : ''}">${figura}${c.ultimo ? '<span class="ultimo">Último</span>' : ''}</span><b>${esc(comeco(c.nome, 45))}</b><small>${esc(sobre)}</small>${c.usos > 1 ? `<small>Usado em ${c.usos} vídeos</small>` : ''}${c.motivo ? `<small class="motivo">${esc(c.motivo)}</small>` : ''}</button>`;
}
const grade = g => `<div class="galeria" data-parte="galeria">${g.cartoes.map(cartaoDaGaleria).join('')}</div>`;

// ---- what the room is doing now, and its numbers ----
// Drawn apart from the two columns: the bar goes on without touching what is open. A whole edit is the only one with steps, and the
// only one that says it is being measured for the first time.
const SEIS = `<ol class="passos seis" aria-hidden="true">${PASSOS.map(p => `<li><i></i>${p.nome}</li>`).join('')}</ol>`; // only seen by caber(): the steps take a moment to come
function umTrabalho({ ir, nome, tipo, fazendo, andamento = null, tempo = null, primeira = false, aqui = false, completa = false, comTempo = false }) {
  const passos = andamento?.passos ? `<ol class="passos">${andamento.passos.map(p => `<li class="${p.situacao}"${p.situacao === 'agora' ? ' aria-current="step"' : ''}><i${p.situacao === 'feito' ? ' role="img" aria-label="Feito:">✓' : '>'}</i>${esc(p.nome)}</li>`).join('')}</ol>` : '';
  // Only when there is little height (caber): where it is, in words.
  const n = andamento?.passos?.findIndex(p => p.situacao === 'agora') ?? -1, mensagem = `${esc(fazendo.replace(/[.…]+$/, ''))}…`, curto = n < 0 ? mensagem : `${esc(andamento.passos[n].nome)}, ${n + 1} de ${andamento.passos.length}`;
  return `<section class="fazendo${aqui ? ' aqui' : ''}${comTempo ? ' com-tempo' : ''}"><div class="quem" data-parte="quem"><span class="rotulo">Agora</span>${tipo ? selo(tipo) : ''}<button class="nome" ${ir}>${esc(comeco(nome))}</button></div><div class="quanto-falta" data-parte="falta">${tempo ? `<span title="${esc(tempo.texto)}">${esc(tempo.texto)}</span>` : ''}</div>
    <div class="como" data-parte="como"><div class="mensagem" title="${mensagem}">${mensagem}</div><div class="andamento">${barra({ andamento: { progresso: andamento?.progresso ?? null } })}<div class="curto" title="${curto}">${curto}</div></div>${passos}${completa ? SEIS : ''}${primeira ? '<div class="primeira">Sua primeira edição medida: depois dela eu consigo estimar</div>' : ''}</div></section>`;
}
const edicaoCompleta = v => v.etapa === 'editando' && !v.revisao;
const irPara = id => `data-pasta="${esc(id)}" data-foco="agora-${esc(id)}"`;
const oQueFaz = (v, s) => umTrabalho({ nome: v.tema || v.id, tipo: ehCarrossel(v) ? 'Carrossel' : '', fazendo: v.andamento?.mensagem || textoDaEspera(v), andamento: v.andamento, tempo: v.tempo, aqui: v.id === s.aberta,
  ir: daEdicao(v) ? irPara(v.id) : `data-abrir="${salaDoVideo(v)}" data-item="${esc(v.id)}" data-foco="agora-${esc(v.id)}"`, primeira: v.primeiraMedida, completa: edicaoCompleta(v), comTempo: !ehCarrossel(v) });
// `aoLado`: with something else open, the message keeps to one line.
function doAgora(s, e, fazendo, { espera, livre, aoLado, parados }) {
  const la = !!e.computador; // the recordings are on her computer
  const estilo = banco.pedidos.find(p => p.estado !== 'erro' && p.passo), slides = estiloAndando();
  const lista = [...fazendo.map(v => oQueFaz(v, s)), ...(estilo ? [umTrabalho({ ir: irPara(ESTILOS), nome: nomeDoPedido(estilo), tipo: 'Estilo de vídeo', fazendo: estilo.passo, aqui: s.aberta === ESTILOS })] : []), ...(slides ? [umTrabalho({ ir: irPara(slides.id), nome: slides.nome, tipo: 'Estilo de carrossel', fazendo: slides.passo, aqui: s.aberta === slides.id })] : [])];
  const mandar = `<button${livre ? ' class="forte"' : ''} data-arquivo="video" data-foco="mandar-gravacao">${la ? 'Escolher gravação' : 'Mandar gravação'}</button>`;
  const parado = `<div class="parado"><div><b>${espera || parados ? 'Nada em edição agora' : la ? 'Escolha uma gravação' : 'Mande uma gravação'}</b><span>${espera ? 'O próximo passo é seu: veja o que está esperando você.' : parados ? `${plural(parados, 'vídeo espera', 'vídeos esperam')} o seu computador.` : 'Você escolhe o estilo e aprova no fim. O resto é com a Edição.'}</span></div>${mandar}</div>`;
  const { noMes, naFila, porVideoMs } = e.edicao, porVideo = textoPorVideo(porVideoMs), numero = (n, texto) => `<p><b>${n || '–'}</b> ${texto}</p>`;
  return `<div class="agora-na-sala${lista.length ? '' : ' sem-nada'}${aoLado ? ' ao-lado' : ''}" data-parte="agora"><div class="trabalhos" data-parte="trabalhos">${lista.join('') || parado}</div><div class="tres-numeros" data-parte="numeros">${numero(noMes, noMes === 1 ? 'editado no mês' : 'editados no mês')}${numero(naFila, 'na fila')}${numero(porVideo, porVideo ? 'por vídeo' : 'min por vídeo')}</div></div>`;
}

// ---- a carousel ----
const cancelarEdicao = texto => `<button class="link" data-acao="cancelar-edicao">${texto}</button>`;
const daBarra = (recado, botoes, guardada = false) => `<div${guardada ? ' class="guardada"' : ''}>${recado ? `<span>${recado}</span>` : ''}${botoes}</div>`;
// Nothing to do about it now: what comes next, without anyone asking.
const semFazerNada = (v, depois, mais = '') => `<div class="ficha"><h3>${v.naFila ? 'Esperando a vez' : 'Você não precisa fazer nada agora'}</h3><div class="etapa explica">${v.naFila ? `Começa sozinho quando ${v.brutoNoComputador ? 'o seu computador' : 'a sala'} terminar o que está fazendo.` : depois}</div>${mais}</div>`;
function doCarrossel(v, e) {
  const cancelar = cancelarEdicao('Cancelar este carrossel'), topo = sobre => voltar(v.tema || v.id, sobre);
  if (v.erro) return `<div data-id="${esc(v.id)}">${topo('Precisa de você')}<div class="ficha">${blocoDeErro(v)}</div>${cancelar}</div>`;
  if (v.etapa !== 'esperando-estilo' || v.trabalhando) return `<div data-id="${esc(v.id)}">${topo(v.andamento ? `${v.andamento.mensagem}…` : textoDaEspera(v))}${semFazerNada(v, 'Quando os slides ficarem prontos, o carrossel aparece na Postagem pra você ver e aprovar.')}${cancelar}</div>`;
  const saindo = estiloSaindo(v, e), botao = forte => `<button${forte ? ' class="forte"' : ''} data-acao="estilo-de-carrossel">${e.estilosDeCarrossel?.total ? 'Ver o meu estilo' : 'Criar meu estilo'}</button>`;
  return comBarra(v.id, `${topo(saindo ? 'A Edição está desenhando o seu estilo' : textoDaEspera(v))}<div class="ficha"><div class="etapa explica">O texto dos slides já está escrito. Quando você aprovar o seu estilo, ele é montado sozinho.</div>${saindo ? `<div class="acoes">${botao(false)}</div>` : ''}</div>
    <div class="ficha"><h3>Não quer esperar o estilo?</h3><div class="etapa explica">O Roteiro escreve de novo, como uma história contada em tweets, com a sua foto e o seu nome.</div>${pedirFoto()}<div class="acoes"><button data-acao="virar-tweet">Fazer no visual Tweet</button></div></div>${cancelar}`, saindo ? '' : daBarra('Falta só o estilo.', botao(true)));
}
// ---- cancelled: while the room is still stopping there is nothing to click ----
const cartaoCancelado = v => `<div class="ficha" data-id="${esc(v.id)}"><div class="topo-cartao"><h3>${esc(comeco(v.tema || v.id))}</h3>${seloDoTipo(v)}</div>${trilha(v)}<div class="etapa">${v.trabalhando ? 'Parando…' : v.canceladoDe !== 'aprovacao-pacote' && ehCarrossel(v) ? 'Carrossel cancelado' : esc(textoDaEspera(v))}</div>`
  + `${v.trabalhando ? '' : `<div class="acoes"><button data-acao="voltar-pra-edicao">${ehCarrossel(v) ? 'Voltar pro carrossel' : largado(v) ? 'Voltar pro roteiro' : 'Voltar pra edição'}</button></div>`}</div>`;

// ---- a video ----
const proximaSala = v => (v.pular.includes('postagem') ? 'guarda em Prontos' : 'manda pra Postagem');
function doVideo(s, v, e) {
  const topo = sobre => `<div data-parte="topo">${voltar(v.tema || v.id, sobre)}</div>`, cancelar = cancelarEdicao('Cancelar a edição'), pular = pularPostagem(v);
  if (v.erro) return `<div data-id="${esc(v.id)}">${topo('Precisa de você')}<div class="ficha">${blocoDeErro(v)}</div>${qualGravacao(v)}${cancelar}</div>`;
  if ((v.esperandoComputador || (v.naFila && noOutro(v, e))) && !v.previaParada) return `<div data-id="${esc(v.id)}">${topo(oQueFalta(v))}${esperandoOComputador(v, e)}${qualGravacao(v)}${cancelar}</div>`;
  if ((v.trabalhando && !v.previaParada) || TRABALHO.includes(v.etapa)) {
    const depois = v.etapa === 'bruto-recebido' ? 'Já já eu peço pra você escolher o formato e o estilo.' : v.etapa === 'exportando' ? `Quando o vídeo final ficar pronto, a Edição ${proximaSala(v)}.` : 'Eu aviso quando der pra assistir.';
    return `<div data-id="${esc(v.id)}">${topo(v.trabalhando ? '' : textoDaEspera(v))}${semFazerNada(v, depois, v.estiloUsado ? `<div class="etapa">Estilo: <b>${esc(comeco(v.estiloUsado.nome))}</b></div>` : '')}${qualGravacao(v)}${cancelar}</div>`;
  }
  if (v.etapa === 'escolhas-edicao') {
    const g = galeriaDe(v.id), n = usaveis(g).length, livres = esperandoEscolha(e).length, espera = vaiEsperar(v, e, 'Você pode escolher: ela começa sozinha depois.'), aviso = espera && `<p class="aviso-sala">${espera}</p>`, vazia = g && !g.cartoes.length;
    const sobre = n ? `Cada cartão é um jeito de editar, tirado de um vídeo. Clique num deles pra assistir antes de usar.${livres > 1 ? ` Dá pra usar o mesmo nos ${livres} vídeos que estão esperando.` : ''}` : 'Nenhum destes serve neste vídeo: o motivo está embaixo de cada um. Escolha do zero.';
    const meio = !g ? '<div class="etapa explica">Abrindo os estilos dos seus vídeos…</div>'
      : vazia ? `<div class="ficha"><h3>Como você quer este vídeo?</h3><div class="etapa explica">${g.falhou ? 'Não consegui abrir os estilos dos seus vídeos agora. ' : ''}Você escolhe o formato, o visual, a música e os efeitos. Depois disso, a Edição trabalha sozinha. Nos próximos vídeos, dá pra usar o mesmo estilo com um clique.</div></div>${pedidos()}${novoEstilo('Ou copie a edição de um vídeo que você gosta', 'Cole o link: a Edição estuda o vídeo e o estilo aparece aqui, pronto pra usar.')}`
      : `<h3 class="titulo-da-galeria">Usar o estilo de um vídeo anterior</h3><div class="etapa explica">${sobre}</div>${grade(g)}`;
    return comBarra(v.id, `${topo(vazia ? textoDaEspera(v) : '')}${aviso}${meio}<div class="depois-da-galeria">${qualGravacao(v)}${cancelar}${pular}</div>`,
      n ? daBarra('Quer um jeito diferente destes?', '<button data-acao="painel">Escolher do zero</button>') : daBarra(espera ? 'Depois de escolher, a edição espera o seu computador.' : 'A edição começa assim que você escolher.', `<button${g ? ' class="forte"' : ''} data-acao="painel">Escolher do zero</button>`));
  }
  // To watch and approve. The player is a piece of its own: neither the field of the change nor a new reading touches it.
  const mudando = s.modificando.has(v.id), espera = oQueFazer(e), depois = vaiEsperar(v, e);
  const midia = v.previaEm ? `<video controls playsinline preload="metadata" src="/api/videos/${encodeURIComponent(v.id)}/previa.mp4?v=${v.previaEm}"></video><div class="acoes"><button data-acao="previa">Ver maior</button></div>` : v.previaParada ? `<div class="sem-video"><div>${v.esperandoComputador ? `A prévia espera o seu computador. ${espera.texto}` : 'A prévia está na fila do seu computador. Ela aparece aqui sozinha.'}</div></div>${v.esperandoComputador && espera.botao ? `<div class="acoes">${espera.botao}</div>` : ''}` : '<div class="sem-video">Não consegui montar a prévia pra você assistir.</div>';
  const mexer = mudando ? `<div class="mudanca"><textarea data-campo="revisao" data-rascunho="revisao-${esc(v.id)}" rows="4" placeholder="O que mudar? Ex.: legenda maior, tira a música" aria-label="O que mudar no vídeo"></textarea><div class="acoes"><button data-desistir="${esc(v.id)}">Cancelar</button><button class="forte" data-acao="revisar">Pedir a mudança</button></div></div>`
    : decisao([`<button data-modificar="${esc(v.id)}">Modificar</button>`, '<button data-acao="cancelar-edicao">Recusar</button>']);
  return comBarra(v.id, `${topo(textoDaEspera(v))}<div class="post-lados"><div class="post-midia" data-parte="midia">${midia}</div><div data-parte="texto"><article class="ficha ideia"><header><h3>Vídeo editado</h3></header><dl>${campo('Recado da Edição', esc(v.notaEdicao || ''))}${campo('Estilo', esc(comeco(v.estiloUsado?.nome)))}</dl>${mexer}</article>
    <div class="etapa explica">Aprovar gera o vídeo final e ${proximaSala(v)}. Recusar para a edição e guarda o vídeo em Cancelados.</div>${depois && `<p class="aviso-sala">${depois}</p>`}<button class="link" data-acao="editar-de-novo">Começar de novo com outro formato ou estilo</button>${pular}</div></div>`,
  // Out of the way while a change is being written, but still there for caber() to count with.
  v.previaEm ? daBarra('Assistiu e gostou?', '<button class="forte" data-acao="aprovar">Aprovar e exportar</button>', mudando) : v.previaParada ? daBarra('Dá pra decidir sem esperar a prévia.', '<button data-acao="aprovar">Aprovar sem assistir</button>', mudando) : daBarra('', '<button data-acao="aprovar">Aprovar sem assistir</button><button class="forte" data-acao="montar-previa">Tentar montar de novo</button>', mudando));
}

// ---- the styles of video ----
const nomeDoPedido = p => comeco(p.nome || (p.link ? p.link.replace(/^https?:\/\/(www\.)?/i, '').replace(/\?.*$/, '') : 'Vídeo que você mandou'));
// Studying a video that is not hers is not something the computer does yet: said before the click, and not after.
const SEM_APRENDER = 'Com a edição no seu computador, isso ainda não funciona. Pra repetir um jeito de editar, use o estilo de um vídeo seu que já ficou pronto.';
function pedidos() {
  const la = edicaoNoComputador();
  return banco.pedidos.map(p => {
    const id = `data-pedido-id="${esc(p.id)}"`, nome = nomeDoPedido(p);
    return p.estado === 'erro' ? `<div class="ficha pedido"><div class="etapa">${esc(nome)}</div><div class="erro">${esc(p.erro)}</div>${la ? `<div class="etapa" id="sem-tentar">${SEM_APRENDER}</div>` : ''}<div class="acoes"><button data-pedido="tentar" ${id}${la ? ' disabled aria-describedby="sem-tentar"' : ''}>Tentar de novo</button><button data-pedido="dispensar" ${id}>Deixar pra lá</button></div></div>`
      : `<div class="ficha pedido andando"><div class="etapa">${esc(nome)}</div><div class="trabalho">${esc(p.passo || 'Na fila da Edição')}…</div><button class="link" data-pedido="dispensar" ${id}>Cancelar</button></div>`;
  }).join('');
}
function novoEstilo(titulo, sobre, forte = false) {
  if (edicaoNoComputador()) return `<div class="ficha"><h3>${titulo}</h3><div class="etapa explica" id="sem-aprender">${SEM_APRENDER}</div><div class="acoes"><button type="button" disabled aria-describedby="sem-aprender">Aprender este estilo</button></div></div>`;
  const usadas = new Set([...banco.estilos, ...banco.pedidos].map(x => x.link).filter(Boolean)), sugestoes = referencias.filter(l => !usadas.has(l)).slice(0, 3);
  return `<form class="ficha" data-novo-estilo><h3>${titulo}</h3><div class="etapa">${sobre}</div>
      <input type="text" inputmode="url" data-rascunho="estilo-link" placeholder="Link do vídeo" aria-label="Link do vídeo de referência (Reels, TikTok ou YouTube)" autocomplete="off" spellcheck="false">
      ${sugestoes.length ? `<div class="sugestoes"><small>Das referências do seu perfil:</small>${sugestoes.map(l => `<button type="button" data-sugestao="${esc(l)}">${esc(l.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 34))}</button>`).join('')}</div>` : ''}
      <div class="acoes"><button data-aprender${forte ? ' class="forte"' : ''}>Aprender este estilo</button>${botaoDeArquivo('estilo', 'Mandar o arquivo')}</div></form>`;
}
// Learning a new one on the side; the gallery on the other.
function osEstilos() {
  const g = galeriaDe(GERAL), novo = novoEstilo('Aprender um estilo novo', 'Gostou da edição de um vídeo? Cole o link que a Edição aprende o estilo.', true);
  const sozinho = '<div class="etapa explica">Todo vídeo que você exporta entra aqui sozinho, com o estilo dele.</div>';
  return `<div class="estilos-de-video">${voltar('Estilos de vídeo', g?.cartoes.length ? 'Cada cartão é um jeito de editar, tirado de um vídeo. Clique num deles pra assistir.' : 'Um estilo guarda o jeito de uma edição, pra usar de novo com um clique.')}${g?.cartoes.length ? leitura(grade(g), `${pedidos()}${novo}${sozinho}`) : `${pedidos()}${novo}${sozinho}`}</div>`;
}
function pastaDosEstilos(s) {
  const g = galeriaDe(GERAL), n = g?.cartoes.length, erro = banco.pedidos.some(p => p.estado === 'erro'), andando = banco.pedidos.some(p => p.estado !== 'erro');
  return pastas([{ id: ESTILOS, nome: 'Estilos de vídeo', espera: erro, aqui: s.aberta === ESTILOS, etapa: erro ? 'Precisa de você' : andando ? 'Aprendendo um estilo' : n ? plural(n, 'estilo', 'estilos') : g ? (edicaoNoComputador() ? 'Cada vídeo exportado vira um' : 'Aprenda um com o link de um vídeo') : '' }]);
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
  const resto = daqui.filter(x => !espera.includes(x) && !fazendo.includes(x)), slides = resto.filter(ehCarrossel), fila = resto.filter(x => x.naFila && !ehCarrossel(x)), parados = resto.filter(x => x.esperandoComputador), reparo = reparoDoComputador(e);
  const existe = s.aberta === ESTILOS || (s.aberta === CANCELADOS && cancelados.length) || dosEstilosDeCarrossel(s.aberta) || [...daqui, ...cancelados].some(x => x.id === s.aberta);
  // Alone, it opens by itself. Two styles of carousel are two things; the styles of video that failed are all on the same screen.
  const soUm = faltam.length === 1 && (faltam[0].quantos === 1 || faltam[0].chave === 'erro-estilo');
  if (!foi) s.escolher(existe ? [s.aberta] : soUm ? lugares : []);
  const v = [...daqui, ...cancelados].find(x => x.id === s.aberta), lista = (l, sim = false) => pastas(l.map(x => ({ ...pastaDoVideo(x, sim), aqui: x === v, ...(x.naFila ? { etapa: ehCarrossel(x) ? 'Na fila' : '' } : estiloSaindo(x, e) && !x.erro ? { etapa: 'A Edição está desenhando o seu estilo' } : {}) })));
  const livres = esperandoEscolha(e).length, emTodos = livres > 1 && usaveis(galeriaDe(GERAL)).length ? `<button class="largo" data-acao-lista="estilo-pra-todos">Usar um estilo em todos (${livres})</button>` : '';
  const nada = () => (total ? nadaAberto(total === 1 ? 'Um estilo espera você' : `${total} esperam você`, 'Abra um por vez: o que falta em cada um aparece aqui.', lugares.length ? comecarPor(lugares.map(id => ({ id })), total === 1 ? 'Abrir' : 'Começar pelo primeiro') : '')
    : reparo && (fazendo.length || fila.length || parados.length) ? nadaAberto(reparo.titulo, 'Veja o aviso no topo desta janela. Depois disso, a edição continua sozinha.')
    : fazendo.length || fila.length ? nadaAberto('Você não precisa fazer nada agora', 'A Edição está cuidando de tudo. Quando precisar de você, aparece aqui e eu aviso na tela.')
    : parados.length ? nadaAberto(e.computador ? 'Esperando o seu computador' : 'A edição no seu computador está desligada', e.computador ? oQueFazer(e).texto : 'Os vídeos que têm a gravação nele esperam ela ser ligada de novo. Nada se perde.', e.computador ? oQueFazer(e).botao : '')
    : nadaAberto('Como funciona', `<ol><li>${e.computador ? '<b>Ponha a gravação</b> na pasta do seu computador e escolha ela aqui.' : '<b>Mande a gravação</b>, do jeito que saiu da câmera.'}</li><li><b>Escolha o estilo</b> da edição.</li><li><b>Assista e aprove.</b> Se quiser mudar algo, é só pedir.</li></ol>`));
  const detalhe = foi || (v ? (cancelado(v) ? `${voltar('Cancelados', '', CANCELADOS)}${cartaoCancelado(v)}` : ehCarrossel(v) ? doCarrossel(v, e) : doVideo(s, v, e))
    : s.aberta === ESTILOS ? osEstilos() : s.aberta === CANCELADOS ? voltar('Cancelados', 'Nada foi apagado. Dá pra voltar de onde parou.') + cancelados.map(cartaoCancelado).join('') : htmlDosEstilosDeCarrossel() || nada());
  const aoLado = !!s.aberta && !fazendo.some(x => x.id === s.aberta), estilos = [banco.pedidos.find(p => p.estado !== 'erro' && p.passo)?.id, estiloAndando()?.id];
  situacao = JSON.stringify([s.aberta, s.naLista, !!foi, v?.etapa, !!v?.previaEm, !!v?.erro, !!v?.trabalhando, !!v?.esperandoComputador, !!v?.previaParada, total > 0, parados.length > 0, estilos, fazendo.map(x => [x.id, x.etapa, edicaoCompleta(x), !!x.primeiraMedida])]);
  return doAgora(s, e, fazendo, { espera: total, livre: !foi && !s.aberta && !total && !parados.length && !reparo, aoLado, parados: parados.length }) + duas({ aberto: !s.naLista && !!s.aberta, detalhe,
    lista: grupo('Esperando você', (l => l && l + emTodos)(lista(espera, true))) + grupo('Na fila', lista(fila)) + grupo('Esperando o seu computador', pastas(parados.map(x => ({ ...pastaDoVideo(x), etapa: oQueFaltaFazer(x), aqui: x === v })))) + grupo('Parados', lista(resto.filter(x => !slides.includes(x) && !fila.includes(x) && !parados.includes(x)))) + grupo('Estilos', pastaDosEstilos(s)) + grupo('Carrosséis', lista(slides) + pastaDosEstilosDeCarrossel())
      + (cancelados.length ? grupo('Cancelados', pastas([{ id: CANCELADOS, nome: plural(cancelados.length, 'conteúdo cancelado', 'conteúdos cancelados'), etapa: 'Dá pra voltar de onde parou', aqui: s.aberta === CANCELADOS || (!!v && cancelado(v)) }])) : '') });
}

async function ler() {
  if (lendo) return;
  lendo = true;
  try {
    const antes = revLida === null ? null : new Set(banco.estilos.map(x => x.id));
    banco = await api.get('/api/estilos'); revLida = banco.rev;
    const novo = antes && banco.estilos.find(x => !antes.has(x.id) && x.origem === 'referencia');
    if (novo) avisar(`Estilo “${comeco(novo.nome)}” pronto pra usar.`, 'Ver', () => irProEstilo(novo.id));
  } finally { lendo = false; }
}
let secao;
export async function atualizarEdicao(estado) { if (estado.estilos && estado.estilos.rev !== revLida) { await ler(); secao.desenhar(); } }
// To Estilos, with that one open over it.
export async function irProEstilo(id) {
  if (!podeAbrirSala()) return;
  secao.abrir(ESTILOS); await Promise.all([ler().catch(e => console.warn('estilos:', e.message)), lerGaleria(GERAL)]); secao.desenhar(); // just kept: the last reading may not have it
  const c = galeriaDe(GERAL).cartoes.find(x => x.id === `guardado:${id}`); if (c && salaAberta() === 'edicao') abrirEstilo(c);
}

export function iniciarEdicao() {
  const fazer = (fn, b) => s.fazer(async () => { await fn(); await ler(); }, b);
  // The student's own references of the profile: only what is a link to one video can be studied.
  const lerReferencias = () => api.get('/api/cerebro').then(r => { referencias = [r.perfil?.referencias?.edicao].flat().filter(l => typeof l === 'string' && /^https?:\/\/\S+$/.test(l) && /\/(reel|reels|p|video|shorts|watch)\b|youtu\.be\/|vm\.tiktok/.test(l)); }).catch(() => {});
  const queEscolhe = () => esperandoEscolha(window.ESC.ultimoEstado).find(v => v.id === s.aberta)?.id || null, naTela = () => [GERAL, queEscolhe()].filter(x => x !== null);
  const tela = telaQueMuda(); let antes = [];
  const s = secao = criarSecao('edicao', { html, tem: daEdicao, colunas: true,
    // The galleries on the screen are read again when something changed in one of them.
    depois(el, e) {
      caber(el); pintarRetratos(el); const lista = galeriaDe(queEscolhe() || GERAL)?.cartoes, agora = [s.aberta, !!lista, JSON.stringify([lista?.map(c => [c.id, c.motivo]), esperandoEscolha(e).map(v => v.id)])];
      if (agora[0] === antes[0] && agora[1] && antes[1] && agora[2] !== antes[2]) tela.mudou(); antes = agora; // the same place, with other cards or another count
      const rev = e.galeria?.rev; if (rev) Promise.all(naTela().map(id => lerGaleria(id, rev))).then(l => { if (l.some(Boolean)) { s.desenhar(); atualizarEstilo(); } });
    },
    clique(d, b) {
      if (cliqueNosEstilosDeCarrossel(d, b)) return;
      if (d.acaoLista === 'estilo-pra-todos') return void (tela.cedo() || s.abrir(ESTILOS));
      if (d.verEstilo) {
        const video = queEscolhe(), c = galeriaDe(video || GERAL)?.cartoes.find(x => x.id === d.verEstilo);
        if (c && !tela.cedo()) abrirEstilo(c, { video, deitado: !!b.querySelector('.deitada'), quem: b }); return;
      }
      if (d.acao) return void (async () => {
        const v = b.closest('[data-id]').dataset.id; await agir(b); if (d.acao === 'revisar') s.modificando.delete(v);
        // Back from Cancelados: on to the video, which may belong to another room.
        if (d.acao === 'voltar-pra-edicao' && !cancelado(window.ESC.ultimoEstado.videos.find(x => x.id === v))) s.aberta = v;
        s.desenhar();
      })();
      if (d.sugestao) { preencherRascunho('estilo-link', d.sugestao); const c = s.el.querySelector('[data-rascunho="estilo-link"]'); c.value = d.sugestao; c.focus(); return; }
      if (d.pedido) fazer(() => api.post(`/api/estilos/pedidos/${encodeURIComponent(d.pedidoId)}/${d.pedido}`), b);
    },
    enviar(form) {
      if (form.dataset.novoEstilo === undefined) return;
      const link = rascunho('estilo-link').trim(); if (!link) return avisar('Cole o link do vídeo.');
      fazer(async () => { await api.post('/api/estilos/link', { link }); esquecer('estilo-link'); form.querySelector('input').value = ''; avisar('A Edição vai estudar esse vídeo. Eu aviso quando o estilo estiver pronto.'); }, form.querySelector('[data-aprender]'));
    } });
  campoDeArquivo('estilo', { aceita: 'video/*', enviar: ([f]) => comAviso(f.name, () => fazer(async () => { if (await estaNoComputador()) throw new Error(SEM_APRENDER); await api.uploadEstilo(f); })) }); // the mode may have changed with the window of the system open
  // A picture wider than tall is shown whole; one that is gone leaves the box.
  s.el.addEventListener('load', e => { if (e.target.matches?.('.capa img')) e.target.classList.toggle('deitada', e.target.naturalWidth > e.target.naturalHeight); }, true);
  s.el.addEventListener('error', e => { if (e.target.matches?.('.capa img')) e.target.remove(); }, true);
  iniciarVerEstilo({ esperando: () => esperandoEscolha(window.ESC.ultimoEstado), guardado: id => banco.estilos.find(x => x.id === id) || null,
    // A video that was saved in between goes on as the saved style.
    achar(id, video) { const l = galeriaDe(video || GERAL)?.cartoes || []; return l.find(c => c.id === id) || (id.startsWith('video:') && l.find(c => c.tipo === 'guardado' && c.videoId === id.slice(6))) || null; },
    async reler() { await window.ESC.lerEstado(); await Promise.all([ler().catch(e => console.warn('estilos:', e.message)), ...naTela().map(id => lerGaleria(id))]); s.desenhar(); atualizarEstilo(); },
    foi(ids) { if (ids.length === 1 && salaAberta() === 'edicao') s.abrir(ids[0]); } });
  iniciarEstilosDeCarrossel(s); aoMudarPerfil(s.desenhar); cuidarDosPlayers(s); new ResizeObserver(() => caber(s.el)).observe(s.el); document.fonts.ready.then(() => { decidida = null; caber(s.el); });
  aoAbrirItem('edicao', ({ item, chave }) => {
    // Several of them: the room says how many, and the first is one click away.
    if (/estilo-de-carrossel$/.test(chave || '') && itensEsperando(window.ESC.ultimoEstado).find(i => i.chave === chave)?.quantos > 1) return void s.chegar(null, chave);
    s.chegar(item || (chave === CANCELADOS ? CANCELADOS : lugarDe(chave) || (/estilo-de-carrossel$/.test(chave || '') ? CARROSSEL : null)), chave);
    return chave === 'erro-estilo' ? '.pedido:has(.erro)' : null;
  });
  lerReferencias(); addEventListener('perfil-salvo', () => lerReferencias().then(s.desenhar));
  return s;
}
