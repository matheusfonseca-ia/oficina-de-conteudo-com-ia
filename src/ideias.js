// The room of Pesquisa: the idea bank (lib/banco-de-ideias.mjs), read again only when its `rev` changes, and the videos that still
// have a reference to find or to choose. The new scripts and the models of the bank are drawn here too, for the Roteiro
// (src/roteiro.js) to show. An idea never leaves its folder: approved ones stay marked, refused ones go to "Recusadas".
import { api } from './api.js';
import { esperandoVoce, salaDoVideo } from '../lib/esperando.mjs';
import { textoDaEspera } from '../lib/ficha.mjs';
import { agir } from './acoes.js';
import { ajuste, blocoDeErro, criarSecao, grupo, pastaDoVideo, pastas, pularPostagem, trabalho, trilha, voltar } from './cartoes.js';
import { $, esc, urlSegura, rascunho, esquecer, avisar, dois, plural } from './util.js';
import { abrirLeitura, abrirChefe } from './formularios.js';
import { abrirSala, aoAbrirItem, aoMudarSala, salaAberta } from './janela.js';
import { perguntarCarrossel } from './novo-carrossel.js';

const ESTILO = 'estilo'; // the "folder" of the scripts born from a model (pastaId null)
let banco = null, revLida = null, lendo = false, apifyLigado = false;
let pastaAberta = null;                 // null = the list of folders
const naTela = new Map();               // folder → id of the idea on screen
const modificando = new Set();          // ideas with the "what to change" field open
const vistasAqui = new Set();           // ideas seen for the first time since the room opened: seen is not decided
const novasAqui = new Set();            // unseen ideas of the folder that is open (the server already marked them as seen)
const esperandoRoteiro = new Set();     // scripts the student asked for: a notice when they are ready
let irPraVideo = () => {};              // set by the panel
let s = null, sRoteiro = null;          // the sections of the two rooms (criarSecao)

const chaveDa = i => i.pastaId ?? ESTILO;
const daPasta = chave => banco.ideias.filter(i => chaveDa(i) === chave).sort((a, b) => a.numero - b.numero);
const nomeDa = i => (i.pastaId === null ? 'Roteiro ' : 'Ideia ') + dois(i.numero);
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const trabalhando = chave => banco.trabalhando.includes(chave);

// "170 mil views, 8,5x a média": only what was really measured (without the Apify there are no numbers).
function numeros(r) {
  const partes = [];
  if (Number.isFinite(r.views) && r.views > 0) partes.push(`${compacto.format(r.views)} views`);
  if (Number.isFinite(r.vezesAMedia) && r.vezesAMedia > 0) partes.push(`${r.vezesAMedia.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}x a média`);
  return partes.length ? ` <span class="numeros">(${esc(partes.join(', '))})</span>` : '';
}
const enderecoCurto = u => String(u).replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
const campo = (rotulo, html) => (html ? `<div class="campo"><dt>${rotulo}</dt><dd>${html}</dd></div>` : '');
const link = u => { const s = urlSegura(u); return s ? `<a href="${s}" target="_blank" rel="noopener noreferrer">${esc(enderecoCurto(u))}</a>` : ''; };

// The script to read: once the idea became a video, the video's own script (it may have been adjusted there).
const roteiroDa = i => (i.destinos.video && window.ESC.ultimoEstado?.videos.find(v => v.id === i.destinos.video)?.roteiro) || i.roteiro;

function acoesDaIdeia(i) {
  const id = ` data-id="${esc(i.id)}"`, botao = (acao, texto, extra = '') => `<button data-ideia="${acao}"${id}${extra}>${texto}</button>`;
  const ler = roteiroDa(i) ? botao('ler', 'Ver roteiro') : '';
  // Each idea can become both, in any order: what was already made turns into the way to see it.
  const fazer = `<div class="decisao">${i.destinos.video ? botao('video', 'Ver o vídeo') : botao('aprovar', 'Fazer vídeo', ' class="forte"')}${i.destinos.carrossel ? botao('ver-carrossel', 'Ver o carrossel') : botao('carrossel', 'Fazer carrossel', ' class="forte"')}</div>`;
  if (i.status === 'aprovada') return `${ler ? `<div class="acoes">${ler}</div>` : ''}${fazer}`;
  if (i.trabalho === 'modificar') return `<div class="trabalho">${trabalhando('ideia:' + i.id) ? 'Refazendo com o que você pediu…' : 'Na fila pra refazer…'}</div>`;
  if (modificando.has(i.id)) return `<textarea data-rascunho="modificar-${esc(i.id)}" rows="3" maxlength="300" placeholder="O que você quer mudar? Ex.: mais curto, pra quem está começando" aria-label="O que mudar"></textarea>
    <div class="acoes">${botao('cancelar-mudanca', 'Cancelar')}${botao('mandar-mudanca', 'Pedir a mudança', ' class="forte"')}</div>`;
  const roteiro = ler || (i.trabalho === 'roteiro' ? `<button disabled>${trabalhando('ideia:' + i.id) ? 'Escrevendo o roteiro…' : 'Roteiro na fila…'}</button>` : botao('roteiro', 'Ver roteiro'));
  return `<div class="acoes">${roteiro}</div>${fazer}<div class="decisao">${i.trabalho ? '' : botao('modificar', 'Modificar')}${botao('recusar', 'Recusar')}</div>`;
}
const seloDa = i => (i.status === 'recusada' ? '<span class="selo-ideia">Recusada</span>' : i.status !== 'aprovada' ? '' : `<span class="selo-ideia ok">Virou ${[i.destinos.video && 'vídeo', i.destinos.carrossel && 'carrossel'].filter(Boolean).join(' e ') || 'vídeo'}</span>`);
function corpoDaIdeia(i) {
  const r = i.referencia;
  return '<dl>' + campo(i.pastaId === null ? 'Título' : 'Ideia', `<b>${esc(i.titulo)}</b>`) + campo('Abertura', i.abertura ? `“${esc(i.abertura)}”` : '')
    + (r ? campo('Referência', `“${esc(r.titulo)}”${numeros(r)}`) + campo('Ver o post', link(r.url)) + campo('Perfil', link(r.perfil) || (r.criador ? esc(r.criador) : '')) : '')
    + campo('Por que deu certo', esc(i.porQueDeuCerto)) + campo('Por que serve pra você', esc(i.porQueServe)) + '</dl>';
}

// One idea at a time, with the arrows and all the numbers on top, so the others are always one click away.
function leitorDeIdeias(chave) {
  const todas = daPasta(chave), vivas = todas.filter(i => i.status !== 'recusada'), recusadas = todas.filter(i => i.status === 'recusada');
  const lixo = recusadas.length ? `<details data-guardado="recusadas-${esc(chave)}"${abertos.has('recusadas-' + chave) ? ' open' : ''}><summary class="grupo">Recusadas (${recusadas.length})</summary>${recusadas.map(i => `<div class="recusada"><span>${esc(nomeDa(i))} · ${esc(i.titulo)}</span><button data-ideia="recuperar" data-id="${esc(i.id)}">Recuperar</button></div>`).join('')}</details>` : '';
  if (!vivas.length) return lixo;
  const i = vivas.find(x => x.id === naTela.get(chave)) || vivas.find(x => novasAqui.has(x.id) || !x.vista) || vivas.find(x => x.status === 'nova') || vivas[0];
  naTela.set(chave, i.id); novasAqui.delete(i.id);
  const pos = vivas.indexOf(i), seta = (d, texto, rotulo) => { const alvo = vivas[pos + d]; return `<button class="seta" ${alvo ? `data-ideia="abrir" data-id="${esc(alvo.id)}"` : 'disabled'} aria-label="${rotulo}" title="${rotulo}">${texto}</button>`; };
  const numeros = vivas.length > 1 ? `<div class="numeros-ideias">${vivas.map(x => `<button data-ideia="abrir" data-id="${esc(x.id)}" title="${esc(x.titulo)}" aria-label="${esc(nomeDa(x))}: ${esc(x.titulo)}" class="${[x === i ? 'aqui' : '', x.status === 'aprovada' ? 'ok' : '', novasAqui.has(x.id) ? 'novinha' : ''].filter(Boolean).join(' ')}"${x === i ? ' aria-current="true"' : ''}>${dois(x.numero)}</button>`).join('')}</div>` : '';
  const erro = i.erro ? `<div class="erro">${esc(i.erro.mensagem)}</div><div class="acoes"><button data-ideia="de-novo" data-id="${esc(i.id)}">Tentar de novo</button></div>` : '';
  const semRoteiro = chave === ESTILO ? 0 : vivas.filter(x => x.status === 'nova' && !x.roteiro && !x.trabalho).length;
  return numeros + `<article class="ficha ideia" data-id="${esc(i.id)}"><header>${seta(-1, '‹', 'Anterior')}<h3>${esc(nomeDa(i))}</h3>${seloDa(i)}<span class="de">${pos + 1} de ${vivas.length}</span>${seta(1, '›', 'Próxima')}</header>${corpoDaIdeia(i)}${erro}${acoesDaIdeia(i)}</article>`
    + (semRoteiro > 1 ? `<button class="todas" data-ideia="todas" data-id="${esc(chave)}">Escrever o roteiro de todas (${semRoteiro})</button>` : '') + lixo;
}
const abertos = new Set(); // <details> the student opened

function pedidosHtml(tipo, filtro = () => true) {
  return banco.pedidos.filter(p => p.tipo === tipo && filtro(p)).map(p => {
    const assunto = p.texto ? `“${esc(p.texto)}”` : tipo === 'estilo' ? 'Três roteiros no mesmo estilo' : 'Ideias novas pra esta pasta', id = `data-id="${esc(p.id)}"`;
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
function videosNaSala(e) {
  const daqui = e.videos.filter(v => salaDoVideo(v) === 'pesquisa'), espera = daqui.filter(v => v.erro || esperandoVoce(v, e));
  return grupo('Esperando você', pastas(espera.map(v => pastaDoVideo(v, true)))) + grupo('Trabalhando', pastas(daqui.filter(v => !espera.includes(v)).map(v => pastaDoVideo(v))));
}

function htmlDasIdeias(_, e) {
  const v = e.videos.find(x => x.id === s.aberta); if (v) return doVideo(v);
  s.aberta = null; if (!banco) return '';
  const pasta = banco.pastas.find(p => p.id === pastaAberta);
  marcarVistas(pasta?.id);
  if (!pasta) {
    pastaAberta = null;
    const pastas = banco.pastas.map(p => {
      const lista = daPasta(p.id).filter(i => i.status !== 'recusada'), novas = lista.filter(i => !i.vista).length;
      return `<button class="pasta" data-pasta-abrir="${esc(p.id)}"><span class="pasta-topo"><b>${esc(p.nome)}</b>${novas ? `<span class="conta">${plural(novas, 'nova', 'novas')}</span>` : ''}</span>${p.sobre ? `<small>${esc(p.sobre)}</small>` : ''}<span class="etapa">${lista.length ? plural(lista.length, 'ideia', 'ideias') : 'Nenhuma ideia ainda'}</span></button>`;
    }).join('');
    return `<form class="ficha nova-pesquisa" data-pesquisa=""><h3>Pesquisa nova</h3><textarea data-rascunho="pesquisa" rows="3" maxlength="300" placeholder="O que você quer pesquisar? Ex.: como vender mais no WhatsApp" aria-label="O que você quer pesquisar"></textarea>
      <div class="acoes"><button class="forte">Pesquisar</button></div>${apifyLigado ? '' : '<button type="button" class="link" data-ligar="apify">Quer ver as views de cada vídeo? Ligue o Apify (opcional)</button>'}</form>`
      + videosNaSala(e) + pedidosHtml('ideias') + `<div class="grupo">Suas pastas<button data-editar-pastas>Mudar pastas</button></div><div class="pastas">${pastas}</div>`;
  }
  const vazia = !daPasta(pasta.id).length;
  return `<button class="link voltar" data-pasta-abrir="">‹ Todas as pastas</button><h2 class="nome-pasta">${esc(pasta.nome)}</h2>${pasta.sobre ? `<div class="etapa">${esc(pasta.sobre)}</div>` : ''}`
    + pedidosHtml('ideias', p => p.pastaId === pasta.id) + leitorDeIdeias(pasta.id)
    + `<form class="ficha nova-pesquisa" data-pesquisa="${esc(pasta.id)}"><h3>${vazia ? 'Buscar ideias pra esta pasta' : 'Buscar mais ideias pra esta pasta'}</h3><textarea data-rascunho="pesquisa-${esc(pasta.id)}" rows="2" maxlength="300" placeholder="Quer um assunto específico? Pode deixar em branco" aria-label="Assunto (opcional)"></textarea><div class="acoes"><button${vazia ? ' class="forte"' : ''}>Pesquisar</button></div></form>`;
}

// The new scripts and the models, on the list of the Roteiro.
export function htmlDosRoteiros() {
  if (!banco) return '';
  marcarVistas(ESTILO);
  const modelos = banco.modelos.map(m => {
    const ocupado = banco.pedidos.some(p => p.tipo === 'estilo' && p.modeloId === m.id && p.estado === 'fila'), id = `data-id="${esc(m.id)}"`;
    return `<form class="ficha modelo" data-modelo-form="${esc(m.id)}"><h3>${esc(m.roteiro.titulo)}</h3><div class="etapa">“${esc(m.roteiro.gancho)}”</div>
      <input type="text" data-rascunho="estilo-${esc(m.id)}" maxlength="300" placeholder="Sobre o quê? Pode deixar em branco" aria-label="Assunto dos roteiros novos (opcional)">
      <div class="acoes"><button class="forte"${ocupado ? ' disabled' : ''}>Gerar mais nesse estilo</button><button type="button" data-modelo="ler" ${id}>Ler</button><button type="button" data-modelo="tirar" ${id}>Tirar</button></div></form>`;
  }).join('');
  const novos = leitorDeIdeias(ESTILO), pedidos = pedidosHtml('estilo');
  return (pedidos || novos ? `<div class="grupo">Roteiros novos</div>${pedidos}${novos}` : '')
    + '<div class="grupo">Seus roteiros-modelo</div>'
    + (modelos ? '<div class="etapa explica">O Roteiro escreve tudo seguindo o jeito destes. De cada um dá pra pedir mais três.</div>' + modelos
      : '<div class="etapa explica">Ainda não tem nenhum. Quando um roteiro ficar com a sua cara, clique em <b>Aprovar e usar como estilo</b>. Ele aparece aqui, e o Roteiro passa a escrever parecido.</div>');
}

const desenhar = () => { s.desenhar(); sRoteiro.desenhar(); }; // only the room on the screen draws
// What is being drawn counts as seen. The mark stays until the student leaves the folder.
function marcarVistas(chave) {
  if (!chave || document.body.classList.contains('palco')) return;
  const novas = daPasta(chave).filter(i => !i.vista && !novasAqui.has(i.id));
  if (novas.length) { novas.forEach(i => { novasAqui.add(i.id); vistasAqui.add(i.id); i.vista = true; }); api.post(`/api/pastas/${encodeURIComponent(chave)}/vistas`).catch(e => console.warn('vistas:', e.message)); }
}
export const porDecidir = sala => (banco?.ideias || []).filter(i => vistasAqui.has(i.id) && i.status === 'nova' && (i.pastaId === null ? 'roteiro' : 'pesquisa') === sala).length;
// The list of a room, with nothing open over it.
const naLista = sala => salaAberta() === sala && !(sala === 'pesquisa' ? s : sRoteiro).aberta;

function avisarNovidades(antes) {
  const conhecidas = new Map(antes.ideias.map(i => [i.id, i])), chegaram = banco.ideias.filter(i => !conhecidas.has(i.id));
  for (const id of [...esperandoRoteiro]) {
    const i = banco.ideias.find(x => x.id === id);
    if (i?.trabalho === 'roteiro') continue;
    esperandoRoteiro.delete(id);
    if (!i?.roteiro) continue;
    // Still on that idea, doing nothing else: the script opens by itself. Otherwise, a notice with the way there.
    const parado = !document.querySelector('.janela.aberta') && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName);
    if (parado && esperandoRoteiro.size === 0 && naLista('pesquisa') && pastaAberta === i.pastaId && naTela.get(chaveDa(i)) === i.id) abrirLeitura(roteiroDa(i));
    else avisar(`O roteiro da ${nomeDa(i)} está pronto.`, 'Ler', () => abrirLeitura(roteiroDa(i)));
  }
  if (!chegaram.length) return;
  const primeira = chegaram[0], estilo = primeira.pastaId === null;
  // On another folder (or room): a notice with the way there. Already looking at it: just jump to the first new one.
  if (estilo ? naLista('roteiro') : naLista('pesquisa') && pastaAberta === primeira.pastaId) { if (!modificando.size) naTela.set(chaveDa(primeira), primeira.id); return; }
  avisar(estilo ? plural(chegaram.length, 'roteiro novo chegou.', 'roteiros novos chegaram.') : plural(chegaram.length, 'ideia nova chegou.', 'ideias novas chegaram.'), 'Ver', () => abrirIdeia(primeira));
}
const abrirIdeia = i => abrirSala(i.pastaId === null ? 'roteiro' : 'pesquisa', { chave: `ideia:${i.id}` });
function abrirPasta(id) {
  pastaAberta = id || null; novasAqui.clear();
  const nova = pastaAberta && daPasta(pastaAberta).find(i => !i.vista && i.status === 'nova');
  if (nova) naTela.set(pastaAberta, nova.id);
}

async function ler() {
  if (lendo) return;
  lendo = true;
  try { const antes = banco; banco = await api.get('/api/ideias'); revLida = banco.rev; if (antes) avisarNovidades(antes); desenhar(); }
  finally { lendo = false; }
}
// Every reading of the state (1.5 s): the bank is asked again only when it changed.
export async function atualizarIdeias(estado) {
  const apify = !!estado.conexoes?.apify, mudouApify = apify !== apifyLigado; apifyLigado = apify;
  if (estado.ideias && estado.ideias.rev !== revLida) await ler(); else if (mudouApify) desenhar();
}

const cada = id => `/api/ideias/${encodeURIComponent(id)}`;
const ACOES = {
  abrir: i => { naTela.set(chaveDa(i), i.id); },
  ler: i => abrirLeitura(roteiroDa(i)),
  video: i => irPraVideo(i.destinos.video),
  'ver-carrossel': i => irPraVideo(i.destinos.carrossel),
  roteiro: async i => { await api.post(cada(i.id) + '/roteiro'); esperandoRoteiro.add(i.id); },
  aprovar: async i => { const v = await api.post(cada(i.id) + '/aprovar'); avisar(`A ${nomeDa(i)} virou vídeo. As outras continuam aqui.`, 'Ver o vídeo', () => irPraVideo(v.id)); },
  carrossel: async i => {
    let v; if (!await perguntarCarrossel({ titulo: 'Fazer carrossel', sobre: i.titulo, objetivo: i.objetivo || 'ensinar', enviar: async pedido => { v = await api.post(cada(i.id) + '/aprovar', { tipo: 'carrossel', ...pedido }); } })) return;
    avisar(`A ${nomeDa(i)} virou carrossel. As outras continuam aqui.`, 'Ver o carrossel', () => irPraVideo(v.id));
  },
  modificar: i => { modificando.add(i.id); },
  'cancelar-mudanca': i => { modificando.delete(i.id); esquecer('modificar-' + i.id); },
  'mandar-mudanca': async i => { await api.post(cada(i.id) + '/modificar', { texto: rascunho('modificar-' + i.id) }); modificando.delete(i.id); esquecer('modificar-' + i.id); },
  recusar: async i => {
    const vivas = daPasta(chaveDa(i)).filter(x => x.status !== 'recusada'), pos = vivas.findIndex(x => x.id === i.id), vizinha = vivas[pos + 1] || vivas[pos - 1];
    await api.post(cada(i.id) + '/recusar'); if (vizinha) naTela.set(chaveDa(i), vizinha.id);
    avisar(`${nomeDa(i)} foi pra Recusadas.`, 'Desfazer', () => fazer(() => ACOES.recuperar(i)));
  },
  recuperar: async i => { await api.post(cada(i.id) + '/recuperar'); naTela.set(chaveDa(i), i.id); },
  'de-novo': i => (i.erro?.trabalho === 'modificar' ? api.post(cada(i.id) + '/modificar', { texto: i.pedido }) : ACOES.roteiro(i)),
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
  if (d.pastaAbrir !== undefined) { abrirPasta(d.pastaAbrir); desenhar(); $('#sala-corpo').scrollTop = 0; }
  else if (d.editarPastas !== undefined) abrirChefe('pastas').catch(err => avisar(err.message));
  else if (d.ligar) abrirChefe('conexoes', d.ligar).catch(err => avisar(err.message));
  else if (d.pedido) fazer(() => api.post(`/api/pesquisas/${encodeURIComponent(d.id)}/${d.pedido}`), b);
  else if (d.modelo === 'ler') abrirLeitura(banco.modelos.find(m => m.id === d.id)?.roteiro);
  else if (d.modelo === 'tirar') { if (confirm('Tirar este modelo? O Roteiro para de seguir o jeito dele. O vídeo dele continua na Oficina.')) fazer(() => api.del(`/api/modelos/${encodeURIComponent(d.id)}`), b); }
  else if (d.ideia === 'todas') fazer(async () => { const alvo = daPasta(d.id).filter(i => i.status === 'nova' && !i.roteiro && !i.trabalho); await api.post(`/api/pastas/${encodeURIComponent(d.id)}/roteiros`); avisar(`O Roteiro vai escrever ${plural(alvo.length, 'roteiro', 'roteiros')}, um de cada vez.`); }, b);
  else if (d.ideia) {
    const i = banco.ideias.find(x => x.id === d.id); if (!i) return;
    const r = ['abrir', 'ler', 'video', 'ver-carrossel', 'modificar', 'cancelar-mudanca'].includes(d.ideia);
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

// Where what waits without being a video is solved. → the selector of what to bring into view.
const COM_PROBLEMA = '.pedido:has(.erro)', aberta = i => i.status === 'nova';
function mostrarIdeia({ chave }, daSala) {
  const lista = (banco?.ideias || []).filter(i => aberta(i) && daSala(i)), id = chave?.startsWith('ideia:') && chave.slice(6);
  const i = id ? lista.find(x => x.id === id) : ['erro-ideias', 'erro-roteiros'].includes(chave) ? lista.find(x => x.erro) : null; if (!i) return null;
  if (i.pastaId !== null) abrirPasta(i.pastaId);
  naTela.set(chaveDa(i), i.id); return '.ideia';
}
export function mostrarNosRoteiros(pedido) {
  const { chave } = pedido, nova = chave === 'roteiros' && banco && daPasta(ESTILO).find(i => aberta(i) && !i.vista); if (nova) naTela.set(ESTILO, nova.id);
  return mostrarIdeia(pedido, i => i.pastaId === null) || { roteiros: '.ideia', 'erro-pedidos-de-roteiro': COM_PROBLEMA, modelos: '.modelo' }[chave];
}

export function iniciarIdeias({ verVideo }) {
  irPraVideo = verVideo;
  let sala = null; // before the sections draw: leaving a room forgets which ideas were "new"
  aoMudarSala(agora => { if (agora !== sala) { novasAqui.clear(); vistasAqui.clear(); } sala = agora; });
  s = criarSalaComIdeias('pesquisa', { html: htmlDasIdeias });
  aoAbrirItem('pesquisa', ({ item, chave }) => {
    s.aberta = item; abrirPasta(null); if (item) return null;
    // New ideas of a single folder: straight to it. Of several, the list says which ones.
    const comNovas = chave === 'ideias' ? [...new Set((banco?.ideias || []).filter(i => aberta(i) && i.pastaId !== null && !i.vista).map(i => i.pastaId))] : [];
    if (comNovas.length === 1) { abrirPasta(comNovas[0]); return null; }
    return mostrarIdeia({ chave }, i => i.pastaId !== null) || (chave === 'erro-pesquisa' ? COM_PROBLEMA : null);
  });
  return s;
}
export const ligarRoteiro = secao => { sRoteiro = secao; };
// The room of Pesquisa on the scene, and the end of the guide: ready to type, when nothing in there waits.
export function abrirPesquisa() { abrirSala('pesquisa'); if (naLista('pesquisa') && !pastaAberta) $('#sec-pesquisa [data-rascunho="pesquisa"]')?.focus({ preventScroll: true }); }
