// The room of Pesquisa: the idea bank (lib/banco-de-ideias.mjs), read again only when its `rev` changes, and the videos that still
// have a reference to find or to choose. The new scripts and the models of the bank are drawn here too, for the Roteiro
// (src/roteiro.js) to show. An idea never leaves its folder: approved ones stay marked, refused ones go to "Recusadas".
import { api } from './api.js';
import { esperandoVoce, salaDoVideo } from '../lib/esperando.mjs';
import { textoDaEspera, videoPronto } from '../lib/ficha.mjs';
import { chegouOPedido, porQueFechou, situacaoDaIdeia } from '../lib/ideia.mjs';
import { nomeDoAngulo, QUANTOS_ANGULOS, roteirosDe } from '../lib/angulos.mjs';
import { agir } from './acoes.js';
import { COMECOU_A_ESCREVER } from './angulos.js';
import { ajuste, blocoDeErro, campo, comecarPor, criarSecao, decisao, duas, folha, grupo, inteiro, leitura, nadaAberto, NO_TITULO, pastaDoVideo, pastas, pularPostagem, selo, trabalho, trilha, voltar } from './cartoes.js';
import { $, comeco, compacto, esc, urlSegura, rascunho, esquecer, avisar, dois, plural } from './util.js';
import { abrirLeitura, abrirLeituras, abrirChefe } from './formularios.js';
import { abrirSala, aoAbrirItem, aoMudarSala, salaAberta } from './janela.js';
import { perguntarCarrossel, tempoDoCarrossel } from './novo-carrossel.js';

const ESTILO = 'estilo'; // the "folder" of the scripts born from a model (pastaId null)
let banco = null, falhou = false, revLida = null, lendo = false;
const modificando = new Set();          // ideas with the "what to change" field open
const vistasAqui = new Set();           // ideas seen for the first time since the room opened: seen is not decided
const novasAqui = new Set();            // unseen ideas of the folder that is open (the server already marked them as seen)
let marcada = null;                     // that folder
const esperandoRoteiro = new Map();     // idea → what the student asked of the Roteiro for it ('roteiro' or 'angulos'): a notice when it is ready
let irPraVideo = () => {};              // set by the panel
let s = null, sRoteiro = null;          // the sections of the two rooms (criarSecao)

// What is open in a room (`aberta`), besides the id of a video: a folder in the Pesquisa, a new script or a model in the Roteiro.
const PASTA = 'pasta:', IDEIA = 'ideia:', MODELO = 'modelo:';
const semPrefixo = (prefixo, id) => (id?.startsWith(prefixo) ? id.slice(prefixo.length) : null);
const pastaAberta = () => semPrefixo(PASTA, s.aberta);
const chaveDa = i => i.pastaId ?? ESTILO;
// The newest search first; inside it, in the order of the numbers.
const daPasta = chave => banco.ideias.filter(i => chaveDa(i) === chave).sort((a, b) => b.criadaEm - a.criadaEm || a.numero - b.numero);
const vivas = chave => daPasta(chave).filter(i => i.status !== 'recusada');
const nomeDa = i => (i.pastaId === null ? 'Roteiro ' : 'Ideia ') + dois(i.numero);
const trabalhando = chave => banco.trabalhando.includes(chave);

// "170 mil views, 8,5x a média": only what was really measured, and only ideas from before 0.10.0 have it. The new ones say the signal the search saw.
function numeros(r) {
  const partes = [];
  if (Number.isFinite(r.views) && r.views > 0) partes.push(`${compacto.format(r.views)} views`);
  if (Number.isFinite(r.vezesAMedia) && r.vezesAMedia > 0) partes.push(`${r.vezesAMedia.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}x a média`);
  return partes.length ? ` <span class="numeros">(${esc(partes.join(', '))})</span>` : '';
}
const enderecoCurto = u => String(u).replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
const link = u => { const s = urlSegura(u); return s ? `<a href="${s}" target="_blank" rel="noopener noreferrer">${esc(enderecoCurto(u))}</a>` : ''; };

// The scripts to read: once the idea became a video, the video's own (they may have been adjusted there). The reader opens on the chosen one.
const videoDa = i => (i.destinos.video && window.ESC.ultimoEstado?.videos.find(v => v.id === i.destinos.video)) || null;
const roteirosDa = i => { const doVideo = roteirosDe(videoDa(i)); return doVideo.length ? doVideo : roteirosDe(i); };
const situacaoDa = i => { const v = videoDa(i); return v?.etapa === 'cancelado' ? 'Em Cancelados' : situacaoDaIdeia(i, !!v && videoPronto(v, v.exportadoEm)); };
const roteiroDa = i => videoDa(i)?.roteiro || roteirosDa(i)[0]?.roteiro;
function lerDaIdeia(i, qual = null) {
  const lista = roteirosDa(i), v = videoDa(i); if (lista.length < 2) return abrirLeitura(lista[0]?.roteiro);
  abrirLeituras(i.titulo, lista.map(r => ({ nome: nomeDoAngulo(r.angulo), roteiro: r.roteiro })), qual ?? Math.max(0, v?.roteiro ? lista.findIndex(r => r.angulo === v.angulo) : 0));
}

function acoesDaIdeia(i) {
  const id = ` data-id="${esc(i.id)}"`, botao = (acao, texto, extra = '') => `<button data-ideia="${acao}"${id}${extra}>${texto}</button>`;
  const quantos = roteirosDa(i).length, ler = quantos ? botao('ler', i.pastaId === null ? 'Ler em tela cheia' : quantos > 1 ? `Ver os ${quantos} roteiros` : 'Ver roteiro') : '';
  // Each idea can become both, in any order: what was already made turns into the way to see it.
  const fazer = decisao([i.destinos.video ? botao('video', 'Ver o vídeo') : botao('aprovar', 'Fazer vídeo', ' class="forte"'), i.destinos.carrossel ? botao('ver-carrossel', 'Ver o carrossel') : botao('carrossel', 'Fazer carrossel')]);
  if (i.status === 'aprovada') return `${fazer}${ler ? decisao([ler]) : ''}`;
  if (i.trabalho === 'modificar') return `<div class="trabalho">${trabalhando('ideia:' + i.id) ? 'Refazendo com o que você pediu…' : 'Na fila pra refazer…'}</div>`;
  if (modificando.has(i.id)) return `<textarea data-rascunho="modificar-${esc(i.id)}" rows="3" placeholder="O que você quer mudar? Ex.: mais curto, pra quem está começando" aria-label="O que mudar"></textarea>
    ${decisao([botao('cancelar-mudanca', 'Cancelar'), botao('mandar-mudanca', 'Pedir a mudança', ' class="forte"')])}`;
  const outras = [...(i.trabalho ? [] : [botao('modificar', 'Modificar')]), botao('recusar', 'Recusar')];
  // With a script there may be two more to ask for: a line of their own.
  if (ler && i.pastaId !== null) {
    const outros = i.trabalho === 'angulos' ? `<button disabled>${trabalhando('ideia:' + i.id) ? 'Escrevendo outros ângulos…' : 'Outros ângulos na fila…'}</button>` : quantos < QUANTOS_ANGULOS && !i.trabalho ? botao('angulos', 'Ver outros ângulos') : '';
    return fazer + decisao([ler, outros].filter(Boolean)) + decisao(outras);
  }
  const roteiro = ler || (i.trabalho === 'roteiro' ? `<button disabled>${trabalhando('ideia:' + i.id) ? 'Escrevendo…' : 'Roteiro na fila…'}</button>` : botao('roteiro', 'Ver roteiro'));
  return fazer + decisao([roteiro, ...outras]);
}
const selosDa = i => (i.status === 'aprovada' ? selo(situacaoDa(i), true) : '') + (novasAqui.has(i.id) ? '<span class="conta">nova</span>' : '');
const porQues = i => campo('Por que deu certo', esc(i.porQueDeuCerto)) + campo('Por que serve pra você', esc(i.porQueServe));
function corpoDaIdeia(i) {
  const r = i.referencia, links = r ? [urlSegura(r.url) ? `<a href="${urlSegura(r.url)}" target="_blank" rel="noopener noreferrer">Ver o post</a>` : '', link(r.perfil) || (r.criador ? esc(r.criador) : '')].filter(Boolean).join(' · ') : '';
  return `<h3>${esc(i.titulo)}</h3>${i.abertura ? `<p class="abertura">“${esc(i.abertura)}”</p>` : ''}<dl>`
    + (r ? campo('Referência', `“${esc(r.titulo)}”${numeros(r)}${i.sinal ? `<br>Sinal: ${esc(i.sinal)}` : ''}${links ? `<br>${links}` : ''}`) : '') + porQues(i) + '</dl>';
}
// Trying again is only for who can still be asked something: the server refuses the others.
const erroDa = i => (i.erro && !porQueFechou(i) ? `<div class="erro">${esc(i.erro.mensagem)}</div><div class="acoes"><button data-ideia="de-novo" data-id="${esc(i.id)}">Tentar de novo</button></div>` : '');
const cartaoDaIdeia = i => `<article class="ficha ideia" data-id="${esc(i.id)}"><header><span class="de">${esc(nomeDa(i))}</span>${selosDa(i)}</header>${corpoDaIdeia(i)}<div class="pe">${erroDa(i)}${acoesDaIdeia(i)}</div></article>`;
function recusadasDe(chave) {
  const lista = daPasta(chave).filter(i => i.status === 'recusada'); if (!lista.length) return '';
  return `<details data-guardado="recusadas-${esc(chave)}"${abertos.has('recusadas-' + chave) ? ' open' : ''}><summary class="grupo">Recusadas (${lista.length})</summary>${lista.map(i => `<div class="recusada"><span>${esc(nomeDa(i))} · ${esc(i.titulo)}</span><button data-ideia="recuperar" data-id="${esc(i.id)}">Recuperar</button></div>`).join('')}</details>`;
}
const abertos = new Set(); // <details> the student opened
export const estaAberto = chave => abertos.has(chave);

function pedidosHtml(tipo, filtro = () => true) {
  return banco.pedidos.filter(p => p.tipo === tipo && filtro(p)).map(p => {
    const assunto = p.texto ? `“${esc(comeco(p.texto))}”` : tipo === 'estilo' ? 'Três roteiros no mesmo estilo' : 'Ideias novas pra esta pasta', id = `data-id="${esc(p.id)}"`;
    if (p.estado === 'erro') return `<div class="ficha pedido"><div class="etapa">${assunto}</div><div class="erro">${esc(p.erro)}</div><div class="acoes"><button data-pedido="tentar" ${id}>Tentar de novo</button><button data-pedido="dispensar" ${id}>Deixar pra lá</button></div></div>`;
    if (p.estado === 'pronto') return `<div class="ficha pedido"><div class="etapa">${assunto}</div><div class="aviso-sala">${esc(p.aviso)}</div><div class="acoes"><button data-pedido="dispensar" ${id}>Entendi</button></div></div>`;
    const texto = !trabalhando('pedido:' + p.id) ? 'Na fila' : tipo === 'estilo' ? 'Escrevendo os roteiros…' : 'Procurando vídeos que deram certo…';
    return `<div class="ficha pedido andando"><div class="etapa">${assunto}</div><div class="trabalho">${texto}</div><button class="link" data-pedido="dispensar" ${id}>Cancelar</button></div>`;
  }).join('');
}

// ---- the videos in this room: the ones that still have a reference to find, or to choose (fichas from before the idea bank) ----
function referencias(v) {
  const itens = (v.pesquisa?.referencias || []).map((r, i) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.titulo)}</a>${r.criador ? ` <span class="etapa">${esc(r.criador)}</span>` : ''}
    <div class="etapa">${esc(r.porQueFuncionou)}</div><button data-acao="referencia" data-indice="${i}">Usar esta</button></li>`).join('');
  return `<ol class="refs">${itens}</ol>${ajuste(v, 'Quer outras? Ex.: mais vídeos de humor, só em português')}
    <div class="acoes"><button data-acao="revisar">Buscar outras</button><button data-acao="sem-referencia">Seguir sem referência</button></div>`;
}
const doVideo = v => `<div data-id="${esc(v.id)}">${voltar(v.tema || v.id, textoDaEspera(v))}${trilha(v)}<div class="ficha">${v.erro ? blocoDeErro(v) : v.etapa === 'escolha-referencia' && !v.trabalhando ? referencias(v) : trabalho(v)}</div>${pularPostagem(v)}</div>`;

// `forte`: nothing else in the window asks for the click.
const buscaNova = forte => `<form class="busca nova-pesquisa" data-parte="busca" data-pesquisa=""><label for="busca-nova">Pesquisa nova</label><textarea id="busca-nova" data-rascunho="pesquisa" rows="1" placeholder="O que você quer pesquisar? Ex.: como vender mais no WhatsApp"></textarea><button${forte ? ' class="forte"' : ''}>Pesquisar</button></form>`;
function pastaDeIdeias(p) {
  const todas = vivas(p.id), semRoteiro = todas.filter(i => i.status === 'nova' && !i.roteiro && !i.trabalho).length, vazia = !daPasta(p.id).length;
  return `<div class="topo-da-pasta"><div>${voltar(p.nome, comeco(p.sobre, NO_TITULO))}${inteiro(p.sobre)}</div>${semRoteiro > 1 ? `<button data-ideia="todas" data-id="${esc(p.id)}">Escrever o roteiro de todas (${semRoteiro})</button>` : ''}</div>`
    + pedidosHtml('ideias', x => x.pastaId === p.id) + (todas.length ? `<div class="ideias">${todas.map(cartaoDaIdeia).join('')}</div>` : '') + recusadasDe(p.id)
    + `<form class="ficha nova-pesquisa" data-pesquisa="${esc(p.id)}"><h3>${vazia ? 'Buscar ideias pra esta pasta' : 'Buscar mais ideias pra esta pasta'}</h3><textarea data-rascunho="pesquisa-${esc(p.id)}" rows="2" placeholder="Quer um assunto específico? Pode deixar em branco" aria-label="Assunto (opcional)"></textarea><div class="acoes"><button>Buscar ideias</button></div></form>`;
}
// Nothing of the bank yet, or it could not be read: the videos of the room do not depend on it.
const SEM_BANCO = 'A Oficina tenta de novo sozinha em alguns segundos. Se continuar assim, feche e abra a Oficina.';
const semBanco = oQue => (falhou ? `<div class="ficha"><div class="erro">Não consegui abrir ${oQue}.</div><div class="etapa">${SEM_BANCO}</div></div>` : '<div class="trabalho">Abrindo…</div>');
function htmlDasIdeias(_, e, foi) {
  const daqui = e.videos.filter(v => salaDoVideo(v) === 'pesquisa'), espera = daqui.filter(v => v.erro || esperandoVoce(v, e));
  const asPastas = banco?.pastas || [];
  if (!foi) s.escolher([...daqui.map(v => v.id), ...asPastas.map(p => PASTA + p.id)]);
  const v = daqui.find(x => x.id === s.aberta), aberta = asPastas.find(p => p.id === pastaAberta());
  if (aberta && s.vendo(s.aberta)) marcarVistas(aberta.id);
  const nasPastas = asPastas.map(p => {
    const lista = vivas(p.id), novas = lista.filter(i => !i.vista || (p === aberta && novasAqui.has(i.id))).length;
    return { id: PASTA + p.id, nome: p.nome, sobre: p.sobre, conta: novas ? plural(novas, 'nova', 'novas') : '', etapa: lista.length ? plural(lista.length, 'ideia', 'ideias') : 'Nenhuma ideia ainda', aqui: p === aberta };
  });
  const cartao = (x, sim = false) => ({ ...pastaDoVideo(x, sim), aqui: x.id === s.aberta }), comNovas = nasPastas.find(p => p.conta);
  const procurando = banco?.pedidos.some(p => p.tipo === 'ideias' && p.estado === 'fila');
  const nada = () => (espera.length ? nadaAberto(espera.length === 1 ? 'Um vídeo espera você' : `${espera.length} vídeos esperam você`, 'Escolha a referência e o Roteiro começa a escrever.', comecarPor(espera))
    : !banco ? (falhou ? nadaAberto('Não consegui abrir as suas pastas', SEM_BANCO) : '')
    : procurando ? nadaAberto('Procurando…', 'Costuma levar cerca de um minuto.', comNovas ? comecarPor([comNovas], 'Ver as ideias novas') : '')
    : nadaAberto('Escolha uma pasta', 'Cada ideia que a Pesquisa traz fica guardada numa das suas pastas. Abra uma na lista, ou escreva um assunto novo lá em cima.', comNovas ? comecarPor([comNovas], 'Ver as ideias novas') : ''));
  // A request of the folder on the right shows up there.
  return buscaNova(!foi && !v && !espera.length && !comNovas && !(aberta && vivas(aberta.id).some(emAberto))) + duas({ aberto: !s.naLista && !!s.aberta, detalhe: foi || (v ? doVideo(v) : aberta ? pastaDeIdeias(aberta) : nada()),
    lista: (banco ? pedidosHtml('ideias', x => !aberta || x.pastaId !== aberta.id || s.naLista) : '') + grupo('Esperando você', pastas(espera.map(x => cartao(x, true)))) + grupo('Trabalhando', pastas(daqui.filter(x => !espera.includes(x)).map(x => cartao(x))))
      + `<div class="grupo">Suas pastas${banco ? '<button data-editar-pastas>Mudar pastas</button>' : ''}</div>${banco ? pastas(nasPastas) : semBanco('as suas pastas')}` });
}

// ---- the new scripts and the models, for the Roteiro ----
export const idsDosRoteiros = () => (banco ? [...vivas(ESTILO).map(i => IDEIA + i.id), ...banco.modelos.map(m => MODELO + m.id)] : []);
// Something of the list that is not an item: with nothing else in the room, it still has to be reached.
export const soNaLista = () => !banco || banco.pedidos.some(p => p.tipo === 'estilo') || daPasta(ESTILO).some(i => i.status === 'recusada');
export function listaDosRoteiros() {
  if (!banco) return `<div class="grupo">Roteiros novos e modelos</div>${semBanco('os roteiros novos e os modelos')}`;
  // Seen once one of them is open, or nothing is. While reading something else, they go on waiting in the column.
  if (!sRoteiro.aberta || sRoteiro.naLista || semPrefixo(IDEIA, sRoteiro.aberta)) marcarVistas(ESTILO);
  const aqui = id => sRoteiro.aberta === id, novos = vivas(ESTILO), pedidos = pedidosHtml('estilo');
  const daIdeia = i => ({ id: IDEIA + i.id, nome: i.titulo, aqui: aqui(IDEIA + i.id), conta: novasAqui.has(i.id) || !i.vista ? 'novo' : '', espera: i.status === 'nova', etapa: i.erro && !porQueFechou(i) ? 'Precisa de você' : i.status === 'aprovada' ? situacaoDa(i) : i.trabalho ? 'Sendo refeito…' : nomeDa(i) });
  return grupo('Roteiros novos', pedidos + pastas(novos.map(daIdeia)) + recusadasDe(ESTILO)) + '<div class="grupo">Seus roteiros-modelo</div>'
    + (banco.modelos.length ? pastas(banco.modelos.map(m => ({ id: MODELO + m.id, nome: m.roteiro.titulo, etapa: 'Modelo', aqui: aqui(MODELO + m.id) })))
      : '<div class="etapa explica">Ainda não tem nenhum. Quando um roteiro ficar com a sua cara, clique em <b>Usar como estilo</b>. Ele aparece aqui, e o Roteiro passa a escrever parecido.</div>');
}
function doModelo(m) {
  const ocupado = banco.pedidos.some(p => p.tipo === 'estilo' && p.modeloId === m.id && p.estado === 'fila'), id = `data-id="${esc(m.id)}"`;
  return voltar('Roteiro-modelo', 'O Roteiro escreve tudo seguindo o jeito dos seus modelos.') + leitura(folha(m.roteiro),
    `<form class="modelo" data-modelo-form="${esc(m.id)}"><div class="titulo-bloco">Quer mais três assim?</div><input type="text" data-rascunho="estilo-${esc(m.id)}" placeholder="Sobre o quê? (opcional)" aria-label="Assunto dos roteiros novos (opcional)">
      <button class="forte largo"${ocupado ? ' disabled' : ''}>${ocupado ? 'Escrevendo…' : 'Gerar mais nesse estilo'}</button></form><hr><button class="largo" data-modelo="ler" ${id}>Ler em tela cheia</button><button class="largo" data-modelo="tirar" ${id}>Tirar dos modelos</button>`);
}
export function detalheDosRoteiros(aberta) {
  const m = banco?.modelos.find(x => MODELO + x.id === aberta), i = banco?.ideias.find(x => IDEIA + x.id === aberta), r = i && roteiroDa(i);
  if (m) return doModelo(m); if (!i) return '';
  return `<div class="ideia" data-id="${esc(i.id)}"><div class="topo-da-pasta"><div>${voltar(r?.titulo === i.titulo ? nomeDa(i) : i.titulo, 'Escrito no estilo de um modelo seu.')}</div>${selosDa(i)}</div>${leitura(r ? folha(r) + (porQues(i) ? `<dl class="depois-da-folha">${porQues(i)}</dl>` : '') : corpoDaIdeia(i), erroDa(i) + acoesDaIdeia(i))}</div>`;
}

const desenhar = () => { s.desenhar(); sRoteiro.desenhar(); }; // only the room on the screen draws
// What is being drawn counts as seen. The mark stays until the student leaves the folder.
function marcarVistas(chave) {
  if (!chave || document.body.classList.contains('palco')) return;
  if (chave !== marcada) { novasAqui.clear(); marcada = chave; }
  const novas = daPasta(chave).filter(i => !i.vista && !novasAqui.has(i.id));
  if (novas.length) { novas.forEach(i => { novasAqui.add(i.id); vistasAqui.add(i.id); i.vista = true; }); api.post(`/api/pastas/${encodeURIComponent(chave)}/vistas`).catch(e => console.warn('vistas:', e.message)); }
}
export const porDecidir = sala => (banco?.ideias || []).filter(i => vistasAqui.has(i.id) && i.status === 'nova' && (i.pastaId === null ? 'roteiro' : 'pesquisa') === sala).length;

function avisarNovidades(antes) {
  const conhecidas = new Map(antes.ideias.map(i => [i.id, i])), chegaram = banco.ideias.filter(i => !conhecidas.has(i.id));
  for (const [id, trabalho] of [...esperandoRoteiro]) {
    const i = banco.ideias.find(x => x.id === id);
    if (['roteiro', 'angulos'].includes(i?.trabalho)) continue;
    esperandoRoteiro.delete(id);
    if (!chegouOPedido(i, trabalho)) continue;
    const varios = trabalho === 'angulos', abrir = () => lerDaIdeia(i, varios ? 1 : null); // the first one was there already
    // Still on that idea, doing nothing else: the script opens by itself. Otherwise, a notice with the way there.
    const parado = !document.querySelector('.janela.aberta') && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName);
    if (parado && esperandoRoteiro.size === 0 && s.vendo(PASTA + i.pastaId)) abrir();
    else avisar(varios ? `Os outros roteiros da ${nomeDa(i)} estão prontos.` : `O roteiro da ${nomeDa(i)} está pronto.`, 'Ler', abrir);
  }
  if (!chegaram.length) return;
  const primeira = chegaram[0], estilo = primeira.pastaId === null;
  // Already looking at that folder: they come first in it. In the Roteiro with nothing open, the first one opens. Anywhere else, a
  // notice with the way there.
  if (!estilo && s.vendo(PASTA + primeira.pastaId)) return;
  if (estilo && salaAberta() === 'roteiro' && !sRoteiro.aberta) { sRoteiro.aberta = IDEIA + primeira.id; return; }
  avisar(estilo ? plural(chegaram.length, 'roteiro novo chegou.', 'roteiros novos chegaram.') : plural(chegaram.length, 'ideia nova chegou.', 'ideias novas chegaram.'), 'Ver', () => abrirIdeia(primeira));
}
const abrirIdeia = i => abrirSala(i.pastaId === null ? 'roteiro' : 'pesquisa', { chave: `ideia:${i.id}` });

// The column (or a notice) may be clicked a moment before the bank with what it is about is read: once it is, the room goes there.
let pedida = null;
const pedirDeNovo = (sala, chave) => { pedida = { sala, chave, ate: Date.now() + 3000 }; };
function chegouAgora() {
  const p = pedida, secao = p?.sala === 'roteiro' ? sRoteiro : s; pedida = null;
  if (!p || Date.now() > p.ate || salaAberta() !== p.sala || (secao.aberta && !(p.chave === 'modelos' && semPrefixo(MODELO, secao.aberta)))) return;
  abrirSala(p.sala, { chave: p.chave }); pedida = null;
}
async function ler() {
  if (lendo) return;
  lendo = true;
  try { const antes = banco; banco = await api.get('/api/ideias'); falhou = false; revLida = banco.rev; if (antes) avisarNovidades(antes); desenhar(); chegouAgora(); }
  catch (e) { if (!banco && !falhou) { falhou = true; desenhar(); } throw e; } // the next reading of the state tries again
  finally { lendo = false; }
}
// Every reading of the state (1.5 s): the bank is asked again only when it changed.
export async function atualizarIdeias(estado) {
  if (estado.ideias && estado.ideias.rev !== revLida) await ler();
}

// What the person does next with an idea that already had its script.
const PROXIMO_PASSO = { 'aprovacao-roteiro': v => (roteirosDe(v).length > 1 ? 'Escolha qual roteiro gravar.' : 'Veja o roteiro e aprove.'), 'aguardando-gravacao': () => 'Agora é só gravar e mandar o arquivo.' };
const cada = id => `/api/ideias/${encodeURIComponent(id)}`;
const ACOES = {
  ler: i => lerDaIdeia(i),
  video: i => irPraVideo(i.destinos.video),
  'ver-carrossel': i => irPraVideo(i.destinos.carrossel),
  roteiro: async i => { await api.post(cada(i.id) + '/roteiro'); esperandoRoteiro.set(i.id, 'roteiro'); },
  angulos: async i => { await api.post(cada(i.id) + '/angulos'); esperandoRoteiro.set(i.id, 'angulos'); },
  aprovar: async i => { const v = await api.post(cada(i.id) + '/aprovar'); avisar(PROXIMO_PASSO[v.etapa]?.(v) ?? COMECOU_A_ESCREVER, 'Ver', () => irPraVideo(v.id)); },
  carrossel: async i => {
    let v; const pedido = await perguntarCarrossel({ chave: i.id, titulo: 'Fazer carrossel', sobre: i.titulo, objetivo: i.objetivo || 'ensinar', vale: () => { const x = banco?.ideias.find(y => y.id === i.id); return !!x && x.status !== 'recusada' && !x.destinos.carrossel; }, enviar: async pedido => { v = await api.post(cada(i.id) + '/aprovar', { tipo: 'carrossel', ...pedido }); } }); if (!pedido) return;
    avisar(`A ${nomeDa(i)} virou carrossel. ${tempoDoCarrossel(pedido)} As outras continuam aqui.`, 'Ver o carrossel', () => irPraVideo(v.id));
  },
  modificar: i => { modificando.add(i.id); },
  'cancelar-mudanca': i => { modificando.delete(i.id); esquecer('modificar-' + i.id); },
  'mandar-mudanca': async i => { await api.post(cada(i.id) + '/modificar', { texto: rascunho('modificar-' + i.id) }); modificando.delete(i.id); esquecer('modificar-' + i.id); },
  recusar: async i => {
    const lista = vivas(chaveDa(i)), pos = lista.findIndex(x => x.id === i.id), vizinha = lista[pos + 1] || lista[pos - 1];
    await api.post(cada(i.id) + '/recusar'); if (i.pastaId === null) sRoteiro.aberta = vizinha ? IDEIA + vizinha.id : null;
    avisar(`${nomeDa(i)} foi pra Recusadas.`, 'Desfazer', () => fazer(() => ACOES.recuperar(i)));
  },
  recuperar: async i => { await api.post(cada(i.id) + '/recuperar'); if (i.pastaId === null) { sRoteiro.aberta = IDEIA + i.id; sRoteiro.naLista = false; } },
  'de-novo': i => (i.erro?.trabalho === 'modificar' ? api.post(cada(i.id) + '/modificar', { texto: i.pedido }) : i.erro?.trabalho === 'angulos' ? ACOES.angulos(i) : ACOES.roteiro(i)),
};
// Runs what a click asked for and shows the result right away, without waiting for the next reading.
async function fazer(fn, btn = null) {
  if (btn) btn.disabled = true;
  try { const antes = revLida; await fn(); if ((await api.estado()).ideias?.rev !== antes) await ler(); else desenhar(); }
  catch (e) { avisar(e.message); }
  finally { if (btn) btn.disabled = false; }
}

async function pesquisar(form) {
  const pastaId = form.dataset.pesquisa || null, chave = pastaId ? 'pesquisa-' + pastaId : 'pesquisa';
  await api.post('/api/pesquisas', { texto: rascunho(chave), pastaId });
  esquecer(chave); form.querySelector('textarea').value = '';
}

// The clicks of the bank, in the two rooms. What is not from here (data-acao) belongs to a video.
function cliqueNasIdeias(d, b) {
  if (d.acao) return void agir(b);
  if (d.fecharMudanca) return void esquecer(d.fecharMudanca); // the change of a script (src/angulos.js), whose field is called by its draft: given up, Gravar este does not ask about it
  if (d.editarPastas !== undefined) abrirChefe('pastas').catch(err => avisar(err.message));
  else if (d.pedido) fazer(() => api.post(`/api/pesquisas/${encodeURIComponent(d.id)}/${d.pedido}`), b);
  else if (d.modelo === 'ler') abrirLeitura(banco.modelos.find(m => m.id === d.id)?.roteiro);
  else if (d.modelo === 'tirar') { if (confirm('Tirar este modelo? O Roteiro para de seguir o jeito dele. O vídeo dele continua na Oficina.')) fazer(() => api.del(`/api/modelos/${encodeURIComponent(d.id)}`), b); }
  else if (d.ideia === 'todas') fazer(async () => { const alvo = daPasta(d.id).filter(i => i.status === 'nova' && !i.roteiro && !i.trabalho); await api.post(`/api/pastas/${encodeURIComponent(d.id)}/roteiros`); avisar(`O Roteiro vai escrever ${plural(alvo.length, 'roteiro', 'roteiros')}, um de cada vez.`); }, b);
  else if (d.ideia) {
    const i = banco.ideias.find(x => x.id === d.id); if (!i) return;
    const r = ['ler', 'video', 'ver-carrossel', 'modificar', 'cancelar-mudanca'].includes(d.ideia);
    if (r) { ACOES[d.ideia](i); desenhar(); if (d.ideia === 'modificar') $(`[data-rascunho="modificar-${CSS.escape(i.id)}"]`)?.focus(); }
    else fazer(() => ACOES[d.ideia](i), b);
  }
}
const enviarNasIdeias = f => {
  const btn = f.querySelector('button.forte, button');
  if (f.dataset.pesquisa !== undefined) fazer(() => pesquisar(f), btn);
  else if (f.dataset.modeloForm) { const c = 'estilo-' + f.dataset.modeloForm; fazer(async () => { await api.post(`/api/modelos/${encodeURIComponent(f.dataset.modeloForm)}/gerar`, { texto: rascunho(c) }); esquecer(c); f.querySelector('input').value = ''; }, btn); }
};
// The section of a room that shows the bank: Pesquisa and Roteiro.
export function criarSalaComIdeias(sala, opcoes) {
  const secao = criarSecao(sala, { clique: cliqueNasIdeias, enviar: enviarNasIdeias, tem: v => salaDoVideo(v) === sala, ...opcoes });
  secao.el.addEventListener('toggle', e => { const n = e.target.dataset?.guardado; if (n) abertos[e.target.open ? 'add' : 'delete'](n); }, true);
  // Enter sends the search (Shift+Enter breaks a line).
  secao.el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('.nova-pesquisa textarea')) { e.preventDefault(); e.target.form.requestSubmit(); } });
  return secao;
}

// Where what waits without being a video is solved: opens it and → the selector of what to bring into view.
const COM_PROBLEMA = '.pedido:has(.erro)', emAberto = i => i.status === 'nova', oCartao = i => `.ideia[data-id="${CSS.escape(i.id)}"]`;
function ideiaDa(chave, daSala, comErro) {
  const lista = (banco?.ideias || []).filter(i => emAberto(i) && daSala(i)), id = semPrefixo(IDEIA, chave);
  return id ? lista.find(x => x.id === id) : chave === comErro ? lista.find(x => x.erro) : null;
}
export function mostrarNosRoteiros({ item, chave }) {
  const i = ideiaDa(chave, x => x.pastaId === null, 'erro-roteiros') || (chave === 'roteiros' && banco && daPasta(ESTILO).find(x => emAberto(x) && !x.vista));
  sRoteiro.chegar(item || (i ? IDEIA + i.id : chave === 'modelos' && banco?.modelos[0] ? MODELO + banco.modelos[0].id : null), chave);
  if (!item && chave && (chave === 'modelos' || (!i && chave !== 'lista'))) pedirDeNovo('roteiro', chave); // the model that was just approved is always the first
  return chave === 'erro-pedidos-de-roteiro' ? COM_PROBLEMA : null;
}

export function iniciarIdeias({ verVideo }) {
  irPraVideo = verVideo;
  let sala = null; // before the sections draw: leaving a room forgets which ideas were "new"
  aoMudarSala(agora => { if (agora !== sala) { novasAqui.clear(); vistasAqui.clear(); marcada = null; } sala = agora; });
  s = criarSalaComIdeias('pesquisa', { html: htmlDasIdeias, colunas: true });
  aoAbrirItem('pesquisa', ({ item, chave }) => {
    const i = ideiaDa(chave, x => x.pastaId !== null, 'erro-ideias');
    if (item || i) { s.chegar(item || PASTA + i.pastaId); return i ? oCartao(i) : null; }
    // New ideas of a single folder: straight to it. Of several, the list says which ones.
    const comNovas = chave === 'ideias' ? [...new Set((banco?.ideias || []).filter(x => emAberto(x) && x.pastaId !== null && !x.vista).map(x => x.pastaId))] : [];
    s.chegar(comNovas.length === 1 ? PASTA + comNovas[0] : null, chave); if (!comNovas.length && chave && chave !== 'lista') pedirDeNovo('pesquisa', chave);
    return chave === 'erro-pesquisa' ? COM_PROBLEMA : null;
  });
  return s;
}
export const ligarRoteiro = secao => { sRoteiro = secao; };
// The room of Pesquisa on the scene, and the end of the guide: ready to type, when nothing in there waits.
export function abrirPesquisa() {
  abrirSala('pesquisa'); if (s.el.querySelector('.espera, .conta, .pedido .erro')) return;
  s.naLista = true; s.desenhar(); $('#busca-nova')?.focus({ preventScroll: true });
}
