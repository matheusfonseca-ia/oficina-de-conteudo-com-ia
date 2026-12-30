// Reads the state every 1.5 s, moves the scene and tells everyone: the column, the open room, Prontos, the preview.
import { api } from './api.js';
import { dataDe, marcadosNaSemana } from '../lib/calendario.mjs';
import { ehCarrossel, nomeDoServico, salaDaEtapa, textoDaEspera } from '../lib/ficha.mjs';
import { contarPorSala, esperamGravacao, fazendoNaEdicao, horaDePostar, loginAcabou, naHora, naoSaiu, salaDoVideo, salasComoEstao, trabalhaAgora } from '../lib/esperando.mjs';
import { campoDeArquivo, quemRecebe } from './arquivo.js';
import { avisarMarcado, mudarData } from './calendario.js';
import { camadaDeCima, cuidarDoFoco } from './camadas.js';
import { criarPacotes } from './pacote.js';
import { calcularMovimentos } from './movimentos.js';
import { iniciarFormularios, escolherDestino } from './formularios.js';
import { abrirSala, aoMudarSala, contarSalas, iniciarJanela, mostrarReparo, salaAberta } from './janela.js';
import { desenharColuna, iniciarColuna, itensDaColuna } from './coluna.js';
import { iniciarIdeias, atualizarIdeias, abrirPesquisa, porDecidir } from './ideias.js';
import { iniciarRoteiro } from './roteiro.js';
import { acompanharAjustes } from './angulos.js';
import { roteirosDe } from '../lib/angulos.mjs';
import { iniciarEdicao, atualizarEdicao, irProEstilo } from './edicao.js';
import { abrirEstilosDeCarrossel, atualizarEstilosDeCarrossel } from './estilos-de-carrossel.js';
import { iniciarPosts } from './posts.js';
import { diaDaGravacao, fecharProgramar } from './programar.js';
import { iniciarAnalise } from './analise.js';
import { iniciarHistorico, atualizarHistorico, abrirHistorico, fecharHistorico } from './historico.js';
import { iniciarDuvidas } from './duvidas.js';
import { abrirGravacoes, atualizarComputador, iniciarComputador, podeSubir } from './computador.js';
import { atualizarConexoes } from './conexoes.js';
import { edicaoNoComputador } from './no-computador.js';
import { atualizarEstrategia, vendoEstrategia } from './estrategia.js';
import { nomeDoMes } from '../lib/mes-da-estrategia.mjs';
import { iniciarSons, tocar } from './sons.js';
import { iniciarTema } from './tema.js';
import { iniciarPrevia, atualizarPrevia, abrirPrevia, fecharPrevia } from './previa.js';
import { atualizarEstilo, fecharEstilo } from './ver-estilo.js';
import { conferirModal, fecharModal, ligarCaminhos } from './acoes.js';
import { comoSaiu, cuidarDasContas } from './publicar.js';
import { atualizarCarrossel } from './carrossel.js';
import { iniciarConferir } from './conferir.js';
import { iniciarNovoCarrossel, perguntarCarrossel, tempoDoCarrossel } from './novo-carrossel.js';
import { iniciarPerfilDoTweet } from './perfil-do-tweet.js';
import { abrirOnboarding, iniciarOnboarding } from './onboarding.js';
import { abrirGuia, iniciarGuia } from './guia.js';
import { iniciarConvite, textoDaPlaca } from './convite.js';
import { abertura } from './abertura.js';
import { criarAcontecimentos } from './acontecimentos.js';
import { enderecoDaCapa } from './cartoes.js';
import { NOMES } from './layout.js';
import { $, avisar, comAviso, comeco, esc, horaTexto, pintar, plural, temTextoDigitado } from './util.js';

const ultimaSala = new Map();
export function aplicarEstado(ESC, estado, pacotes) {
  for (const s of estado.salas) {
    const sala = ESC.salas[s.chave]; if (!sala) continue;
    sala.estado = s.estado; sala.trabalhando = trabalhaAgora(estado, s); // also with something waiting there: the light says one, the robot and the card the other
    // The TV of the Edição says the same as the "Agora" of its window: which video, what is being done and how long is left.
    const daEdicao = s.chave === 'edicao', v = daEdicao ? fazendoNaEdicao(estado.videos)[0] : estado.videos.find(x => x.trabalhando && !x.naFila && salaDaEtapa(x.etapa) === s.chave);
    sala.tela.desenhar({ titulo: daEdicao && v ? comeco(v.tema || v.id) : s.nome, linha: v?.andamento?.mensagem || (daEdicao && v ? textoDaEspera(v) : s.falta ? `${s.falta}: ${s.texto}` : s.texto), progresso: v?.andamento?.progresso ?? null, tempo: v?.tempo?.texto ?? null });
    pacotes.fila(s.chave, Math.max(0, Math.min(4, s.fila - 1)));
  }
  for (const m of calcularMovimentos(ultimaSala, estado.videos, salaDaEtapa, Object.keys(ESC.salas))) { const v = estado.videos.find(x => x.id === m.id); pacotes.aoMudar(m.id, m.de, m.para, { tipo: ehCarrossel(v) ? 'Carrossel' : 'Vídeo', capa: enderecoDaCapa(v) }); }
  const antena = ESC.salas.postagem?.decor?.getObjectByName('antena');
  if (antena) {
    antena.userData.base = estado.videos.some(v => v.etapa === 'pronto-pra-postar') ? 1.6 : 0.2;
    if (!antena.userData.piscando) antena.material.emissiveIntensity = antena.userData.base;
  }
  // A post went out: the Postagem antenna blinks three times.
  const publicados = estado.videos.filter(v => v.publicacao?.publicadoEm).length;
  if (ultimosPublicados !== null && publicados > ultimosPublicados) piscar(antena);
  ultimosPublicados = publicados;
  // A new report: the Análise printer pushes its paper up and the chart screen lights up.
  const leituras = estado.salas.find(s => s.chave === 'analise')?.contador ?? 0;
  if (ultimasLeituras !== null && leituras > ultimasLeituras) {
    imprimir(ESC.salas.analise?.decor?.getObjectByName('papel'));
    brilharTela(ESC.salas.analise?.decor?.getObjectByName('tela'));
  }
  ultimasLeituras = leituras;
}
let ultimasLeituras = null, ultimosPublicados = null;
// The antenna glows three times, then goes back to the glow of the state (aplicarEstado).
function piscar(antena) {
  if (!antena || antena.userData.piscando || window.ESC.efeitos.calmo()) return;
  antena.userData.piscando = true;
  const ini = performance.now();
  const passo = agora => {
    const t = (agora - ini) / 1800;
    if (t >= 1) { antena.userData.piscando = false; antena.material.emissiveIntensity = antena.userData.base ?? 0.2; return; }
    antena.material.emissiveIntensity = (t * 3) % 1 < 0.5 ? 2.4 : 0.2;
    requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}
// The chart screen jumps to 1.6 and settles back to 0.4 in 1.2 s.
function brilharTela(tela) {
  if (!tela || tela.userData.brilhando || window.ESC.efeitos.calmo()) return;
  tela.userData.brilhando = true;
  const ini = performance.now();
  const passo = agora => {
    const t = Math.min(1, (agora - ini) / 1200);
    tela.material.emissiveIntensity = 1.6 - 1.2 * t;
    if (t < 1) requestAnimationFrame(passo); else tela.userData.brilhando = false;
  };
  tela.material.emissiveIntensity = 1.6;
  requestAnimationFrame(passo);
}
function imprimir(papel) {
  if (!papel || papel.userData.imprimindo || window.ESC.efeitos.calmo()) return;
  papel.userData.imprimindo = true;
  const y0 = papel.position.y, ini = performance.now();
  const passo = agora => {
    const t = Math.min(1, (agora - ini) / 800);
    papel.position.y = y0 + 0.6 * Math.sin(Math.PI * t);
    if (t < 1) requestAnimationFrame(passo); else { papel.position.y = y0; papel.userData.imprimindo = false; }
  };
  requestAnimationFrame(passo);
}

const notificados = new Set(); // "id|date"
// "Hora de postar": the notice of the system, once for each post and date (moved to another day, it is told again).
function avisarHora(e) {
  for (const v of e.videos) if (naHora(v) && !notificados.has(`${v.id}|${horaDePostar(v)}`)) {
    notificados.add(`${v.id}|${horaDePostar(v)}`); if (window.Notification?.permission === 'granted') new Notification('Hora de postar', { body: comeco(v.tema || v.id) });
  }
}

// A video whose export just ended: a notice with the way to watch it. The file alone does not say so, because the engine still checks it.
let comMp4 = null, comPrevia = null, comSlides = null, comProblema = null, comEnvioVelho = null, pensava = false;
let olhandoOPost = () => false, olhandoORoteiro = () => false; // set below, with the rooms
let escrevendo = new Set(); // the videos whose scripts were being written at the last reading, and not only changed
function avisarProntos(e) {
  const agora = new Map(e.videos.filter(v => v.exportadoEm && v.etapa !== 'exportando').map(v => [v.exportadoEm + v.tema, v]));
  if (comMp4) for (const [chave, v] of agora) if (!comMp4.has(chave)) avisar(`“${comeco(v.tema || 'O vídeo')}” ficou pronto.`, 'Assistir', () => abrirHistorico(v.id));
  comMp4 = new Set(agora.keys());
  // The preview too: this is when the student is needed.
  const previas = new Map(e.videos.filter(v => v.previaEm).map(v => [v.id + v.previaEm, v]));
  if (comPrevia) for (const [chave, v] of previas) if (!comPrevia.has(chave)) avisar(`“${comeco(v.tema || 'O vídeo')}” está pronto pra você assistir.`, 'Assistir', () => abrirPrevia(v.id));
  comPrevia = new Set(previas.keys());
  // The only stop of a carousel.
  const montados = new Map(e.videos.filter(v => ehCarrossel(v) && v.etapa === 'aprovacao-pacote').map(v => [v.id, v]));
  if (comSlides) for (const [id, v] of montados) if (!comSlides.has(id) && !olhandoOPost(id)) avisar(`“${comeco(v.tema || 'O carrossel')}” está pronto pra você ver.`, 'Ver', () => abrirSala('postagem', { item: id }), id);
  comSlides = new Set(montados.keys());
  // A post that did not go out: the sending failed, or no network took it. Back at the approval by her own click, it is still the same one.
  const parados = new Map(e.videos.filter(v => (v.erro && v.etapa === 'publicando') || naoSaiu(v)).map(v => [v.id, v]));
  if (comProblema) for (const [id, v] of parados) if (!comProblema.has(id) && !olhandoOPost(id)) avisar(`“${comeco(v.tema || id)}” ${naoSaiu(v) ? 'não saiu' : 'deu erro no envio'}.`, 'Ver', () => abrirSala('postagem', { item: id }), id);
  comProblema = new Set(parados.keys());
  // The send that got no answer went out after all.
  const velhos = new Map(e.videos.filter(v => v.envioAnterior?.saiu).map(v => [v.id, v]));
  if (comEnvioVelho) for (const [id, v] of velhos) if (!comEnvioVelho.has(id) && !olhandoOPost(id)) avisar(`“${comeco(v.tema || id)}”: o envio anterior ${comoSaiu(v.envioAnterior.saiu)} em ${horaTexto(v.envioAnterior.saiu.em)}. Veja no ${nomeDoServico(v.envioAnterior.registro ?? v.envioAnterior)}.`, 'Ver', () => verVideo(id), id);
  comEnvioVelho = new Set(velhos.keys());
  // The scripts to choose from.
  for (const v of e.videos) if (escrevendo.has(v.id) && v.etapa === 'aprovacao-roteiro' && v.historico.at(-1).nota === 'concluiu' && !olhandoORoteiro(v.id)) {
    const { length } = roteirosDe(v), nome = `“${comeco(v.tema || v.id)}”`;
    avisar(length > 1 ? `Os ${length > 2 ? 'três' : 'dois'} roteiros de ${nome} estão prontos.` : `O roteiro de ${nome} está pronto.`, length > 1 ? 'Escolher' : 'Ler', () => abrirSala('roteiro', { item: v.id }), v.id);
  }
  escrevendo = new Set(e.videos.filter(v => !ehCarrossel(v) && v.etapa === 'roteiro' && !v.revisao).map(v => v.id));
  // The plan of the month, asked for and left to the boss. Like a room, his window takes what is at the same height out of the way.
  const { pensando, pronta, mes } = e.estrategia;
  if (pensava && pronta && !vendoEstrategia()) avisar(`O plano de ${nomeDoMes(mes)} está pronto pra você ler.`, 'Ler', () => { fecharHistorico(); fecharPrevia(); fecharEstilo(); dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'estrategia' } })); });
  pensava = pensando;
}

// "Conferir de novo", on the card and in the window of the Edição: it looks for the programs again, which takes some seconds.
async function conferirProgramas(b) {
  if (b.dataset.conferindo) return;
  b.dataset.conferindo = '1'; b.textContent = 'Conferindo…'; $('#sala-reparo-ainda').textContent = '';
  try {
    const c = await api.post('/api/checagem'); await window.ESC.lerEstado();
    if (!c.ok) { if (salaAberta() === 'edicao') $('#sala-reparo-ainda').textContent = 'Ainda falta.'; else avisar('Ainda falta instalar um programa.', 'Como instalar', () => abrirSala('edicao')); }
    else if (c.aviso) $('#sala-reparo-ainda').textContent = 'Ainda é o motor de antes.';
  } catch (e) { avisar(e.message); }
  finally { delete b.dataset.conferindo; b.textContent = 'Conferir de novo'; }
}

// Room cards: the Oficina's compact department badge (main.js places them, the same way as there).
function criarPlacas(ESC) {
  // `itens`: what waits for the student (lib/esperando.mjs). The text, the mark and the button of a card come from there, never from the step.
  return (e, itens) => {
    for (const s of e.salas) {
      const el = ESC.placas[s.chave]; if (!el) continue;
      el.dataset.estado = s.estado;
      const precisa = s.estado === 'esperando' || s.estado === 'problema', semPrograma = s.chave === 'edicao' && !e.checagem.ok, { texto, cheio } = textoDaPlaca(s.chave, itens, semPrograma);
      const marcados = s.chave === 'postagem' ? marcadosNaSemana(e.videos, Date.now()) : 0; // with nothing else to say, it is what the card says
      const reconectar = ['postagem', 'analise'].includes(s.chave) && loginAcabou(e); // the smallest card has no room for the words: only the mark
      let mudou = pintar(el.querySelector('.b-corpo'), `<div class="b-topo"><span class="b-title"><i></i>${esc(s.nome)}</span>${precisa || reconectar ? `<span class="b-aviso${precisa ? '' : ' so-no-chao'}" title="${[precisa && (s.estado === 'problema' ? 'Precisa de você' : 'Esperando você'), reconectar && RECONECTE].filter(Boolean).join('. ')}">⚠</span>` : ''}</div>`
        + (s.ativa ? `<div class="b-conta"><b>${s.fila}</b> ${s.fila === 1 ? 'conteúdo na sala' : 'conteúdos na sala'}</div>` : '')
        + (marcados && s.estado === 'ocioso' ? '' : `<div class="b-status">${esc(s.texto)}</div>`) + (marcados ? `<div class="b-marcados">${plural(marcados, 'marcado', 'marcados')} nesta semana</div>` : '')
        + (s.ativa ? `<div class="b-feitos">${esc(s.rotuloContador)}<b>${s.contador}</b></div>` : '')
        + (semPrograma ? '<button data-acao="checar" data-foco="placa-checar">Conferir de novo</button>' : '')
        + (s.chave === 'postagem' || s.chave === 'analise' ? placaDaLigacao(e, s.chave) : ''));
      const b = el.querySelector('.b-abrir'), rotulo = cheio ? `${NOMES[s.chave]}: ${texto.slice(0, -2)}, ${s.texto}` : `Abrir ${NOMES[s.chave]}`;
      if (b.textContent !== texto) { b.textContent = texto; mudou = true; }
      b.classList.toggle('cheio', cheio); b.setAttribute('aria-label', rotulo);
      if (mudou) ESC.placaMudou(s.chave);
    }
  };
}

// Postagem and Análise cards: without Zernio there is no publishing and no numbers; a refused login asks for another.
const RECONECTE = 'Entre de novo no Zernio';
function placaDaLigacao(e, sala) {
  if (!e.conexoes) return '';
  const botao = texto => `<button data-acao="conectar" data-foco="placa-${sala}">${texto}</button>`;
  if (!e.conexoes.zernio) return (sala === 'analise' ? '<div class="aviso-sala extra">Ligue as suas redes pra Análise ler os números dos seus posts</div>' : '') + botao('Ligar as suas redes');
  return loginAcabou(e) ? `<div class="aviso-sala">${RECONECTE}</div>${botao('Entrar de novo')}` : '';
}

// Um arquivo e roteiros esperando gravação: pergunta de qual vídeo é. Vários arquivos viram vídeos novos.
// `em`: the day it was asked for, on the calendar.
async function enviarArquivos(arquivos, em = null) {
  const lista = [...arquivos];
  const esperando = esperamGravacao(window.ESC.ultimoEstado?.videos || []);
  let destino = null;
  if (lista.length === 1 && esperando.length) { destino = await escolherDestino(lista[0], esperando); if (destino === undefined) return; }
  for (const [i, f] of lista.entries()) {
    try {
      let antes; const foi = await comAviso(f.name, async () => { if (!await podeSubir(lista.slice(i), { em, para: destino })) return false; antes = new Set(window.ESC.ultimoEstado?.videos.map(v => v.id)); await (destino ? api.uploadBruto(destino, f) : api.upload(f, em)); return true; }); if (!foi) return;
      if (em && destino) { const erro = await mudarData(destino, em); if (erro) avisar(erro); } else if (em) { await window.ESC.lerEstado(); const v = window.ESC.ultimoEstado.videos.find(x => !antes.has(x.id) && x.porta === 'bruto'); if (v) avisarMarcado('A gravação chegou, marcada pra', dataDe(v)?.em); else avisar('A gravação chegou. Ela já vai aparecer no calendário.'); } // what the ficha has, and not what was asked
    } catch (err) { alert(err.message); }
  }
}
// The first visit: the talk with the boss and then the guide, both mandatory. What is already done is skipped.
let visitando = false, visitou = false, novidadeVista = false;
async function primeiraVisita(ESC, e) {
  if (visitando || visitou || !e.inicio) return;
  visitando = true;
  try {
    await abertura(ESC, e);
    if (!e.inicio.onboarding) await abrirOnboarding(ESC, { soPastas: e.cerebro.completo });
    if (!e.inicio.guia) depoisDoGuia(await abrirGuia(ESC, { obrigatorio: true }));
    else if (document.body.classList.contains('palco')) { document.body.classList.remove('palco'); ESC.travar(false); ESC.apresentar(null); }
    visitou = true;
  } catch (err) { console.warn('primeira visita:', err.message); } // no answer from the server: the next reading tries again
  finally { visitando = false; }
}
const depoisDoGuia = destino => { if (destino === 'carrossel') $('#novo-carrossel').click(); else if (destino === 'ideias') convite.semContar(abrirPesquisa); else if (destino === 'videos') $('#ja-gravei').focus(); };
// A video, wherever it is now: its room or, finished, Prontos. One that was just made may not be in the last reading.
async function verVideo(id) {
  const achar = () => window.ESC.ultimoEstado?.videos.find(v => v.id === id); if (!achar()) await window.ESC.lerEstado();
  const v = achar(), sala = v && salaDoVideo(v);
  if (sala) abrirSala(sala, { item: id }); else if (v) abrirHistorico(id);
}

// The page was left open during an update: the server is another one now, and this page may ask for what is not there any more. It is loaded
// again by itself; with something typed, choices open in the panel of the engine or a file going up, it asks first. → is it leaving?
let versaoDoServidor = null; // when the page opened
function mudouDeVersao({ versao }) {
  if (!versao || versao === (versaoDoServidor ??= versao)) return false;
  if (!temTextoDigitado() && camadaDeCima()?.id !== 'modal' && $('#envio').hidden) { location.reload(); return true; }
  if ($('#aviso').hidden) avisar('A Oficina foi atualizada. Termine o que está escrevendo e recarregue a página.', 'Recarregar', () => location.reload());
  return false;
}

// The other way around: updated with the Oficina open, the old server goes on, and gives out the page of the new version, which it reads from the
// disk. It does not know what this page asks for (a Tweet would come out as something else), so nothing is drawn until it is opened again.
const VERSAO_DA_PAGINA = $('meta[name="versao"]').content;
function servidorAntigo({ versao }) {
  const antigo = !!versao && VERSAO_DA_PAGINA.localeCompare(versao, 'en', { numeric: true }) > 0;
  if (antigo) { document.body.classList.add('palco'); window.ESC.travar(true); } $('#desatualizada').hidden = !antigo; return antigo;
}

// The two red strips speak of closing and opening the Oficina, which is what is done when it is on her own computer.
const DA_FAIXA = { fechado: 'Não consigo falar com a Oficina. Confira a sua internet. Se ela estiver boa, a Oficina pode estar reiniciando no servidor: espere um minuto.', desatualizada: 'A Oficina foi atualizada no servidor e precisa ser reiniciada lá pra terminar.' }, daqui = {};
function dizerNasFaixas(la) { for (const [id, texto] of Object.entries(DA_FAIXA)) { const el = $(`#${id}`); daqui[id] ??= el.textContent; if (el.textContent !== (la ? texto : daqui[id])) el.textContent = la ? texto : daqui[id]; } }

let convite = null;
export function iniciarPainel(ESC) {
  const pacotes = ESC.pacotes = criarPacotes(ESC), aconteceu = criarAcontecimentos(); ESC.aoTick(pacotes.tick);
  const placas = criarPlacas(ESC); 
  // The repairs, on the cards and in the windows of the rooms.
  addEventListener('click', e => {
    const b = e.target.closest?.('[data-acao="checar"], [data-acao="conectar"]'); if (!b) return;
    if (b.dataset.acao === 'checar') conferirProgramas(b); else dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes', servico: b.dataset.servico } }));
  });
  // The windows register their layers in the order of the page (src/camadas.js): keep this order.
  iniciarJanela(ESC, { esperando: () => (ESC.ultimoEstado ? itensDaColuna(ESC.ultimoEstado) : []), vistas: porDecidir });
  // Going to a room takes Prontos, the preview and a style out of the way.
  aoMudarSala(sala => { if (sala) { fecharHistorico(); fecharPrevia(); fecharEstilo(); } });
  iniciarPerfilDoTweet(); iniciarNovoCarrossel(); iniciarConferir(); iniciarFormularios(); const pesquisa = iniciarIdeias({ verVideo }), roteiro = iniciarRoteiro(); iniciarDuvidas(); iniciarTema(ESC); iniciarSons(); iniciarPrevia(); iniciarHistorico();
  const posts = iniciarPosts(), dasSalas = [pesquisa, roteiro, iniciarEdicao(), posts, iniciarAnalise()];
  iniciarComputador({ escolherDestino, verVideo }); iniciarOnboarding(); iniciarGuia(); iniciarColuna(); convite = iniciarConvite(ESC);
  olhandoOPost = posts.vendo; olhandoORoteiro = roteiro.vendo;
  ligarCaminhos({ estiloDeCarrossel: abrirEstilosDeCarrossel, historico: abrirHistorico, video: verVideo, previa: abrirPrevia, estilo: irProEstilo });
  $('#novidade').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    // The keyboard goes on from what stays there. After "Entendi", from the column itself: no key acts on it, so the same one again opens nothing.
    const segue = $(b.dataset.novidade === 'guia' ? '#ver-guia' : '#painel'); if (segue.tabIndex < 0) segue.tabIndex = -1; segue.focus({ preventScroll: true });
    novidadeVista = true; $('#novidade').hidden = true; api.post('/api/novidade').catch(err => console.warn('novidade:', err.message));
    if (b.dataset.novidade === 'guia') $('#ver-guia').click();
  });
  $('#ver-guia').addEventListener('click', () => abrirGuia(ESC).then(depoisDoGuia));
  $('#novo-carrossel').addEventListener('click', async () => {
    const pedido = await perguntarCarrossel({ comTexto: true, sobre: 'O Roteiro escreve, a Edição monta e você aprova tudo no fim.', enviar: pedido => api.post('/api/carrosseis', pedido) }); if (!pedido) return;
    avisar(`${tempoDoCarrossel(pedido)} Eu aviso quando ficar pronto.`);
    await ESC.lerEstado(); // the column shows it
  });
  const noComputador = edicaoNoComputador, vem = f => (alvo, b) => noComputador() && (abrirGravacoes(f(alvo, b)), true); // the recording is there, and not in a file that goes up
  campoDeArquivo('video', { aceita: 'video/*', emVez: vem((_, quem) => ({ quem })), enviar: arquivos => enviarArquivos(arquivos) }); // "Já gravei" and, in the Edição, "Mandar gravação"
  campoDeArquivo('gravacao-do-dia', { aceita: 'video/*', alvo: diaDaGravacao, emVez: vem((em, quem) => ({ em, quem, usou: fecharProgramar })), enviar(arquivos, em) { fecharProgramar(); return enviarArquivos(arquivos, em); } });
  const arquivos = e => [...(e.dataTransfer?.types || [])].includes('Files');
  const noPalco = () => document.body.classList.contains('palco'); // first visit: a dropped file is ignored (and never opened by the browser)
  addEventListener('dragover', e => { if (!arquivos(e)) return; e.preventDefault(); if (noPalco() || document.body.classList.contains('soltando')) return; $('#soltar').textContent = quemRecebe()?.texto || (noComputador() ? 'A gravação fica no seu computador. Solte pra ver onde pôr.' : 'Solte o vídeo bruto aqui'); document.body.classList.add('soltando'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('soltando'); });
  addEventListener('drop', async e => { if (!arquivos(e)) return; e.preventDefault(); document.body.classList.remove('soltando'); if (noPalco()) return; const soltos = [...e.dataTransfer.files], outro = quemRecebe(), gravacoes = outro ? outro.enviar(soltos) : soltos; if (gravacoes?.length) { if (noComputador()) abrirGravacoes({ soltou: gravacoes }); else await enviarArquivos(gravacoes); } });
  $('#modal-fechar').addEventListener('click', fecharModal);
  addEventListener('keydown', e => { if (e.key.toLowerCase() === 'l' && !noPalco() && !camadaDeCima() && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) { document.body.classList.toggle('limpo'); ESC.enquadrar(); } });
  // A room on the scene opens its window (the centre is the boss's: src/main.js opens it).
  ESC.aoClicarSala((k, daPlaca) => {
    const i = daPlaca && ESC.ultimoEstado && itensDaColuna(ESC.ultimoEstado).find(x => x.sala === k);
    if (i) abrirSala(k, i); else if (k === 'pesquisa') abrirPesquisa(); else abrirSala(k);
  });
  // Duas leituras seguidas sem resposta: o servidor caiu (quase sempre porque o Claude Code foi fechado).
  let falhas = 0;
  const receber = e => {
    dizerNasFaixas(!!e.computador); if (mudouDeVersao(e) || servidorAntigo(e)) return;
    const itens = itensDaColuna(e); e.salas = salasComoEstao(e, itens);
    ESC.ultimoEstado = e; acompanharAjustes(e.videos);
    aplicarEstado(ESC, e, pacotes); ESC.aoEstado?.(e); placas(e, itens); convite.desenhar(e, itens);
    $('#novidade').hidden = novidadeVista || !e.inicio?.novidade;
    const { festas, som } = aconteceu(e, itens); for (const f of festas) ESC.efeitos.festejar(f); if (som) tocar(som);
    cuidarDasContas(e); avisarProntos(e); avisarHora(e);
    mostrarReparo(); desenharColuna(e); for (const s of dasSalas) s.desenhar(); atualizarHistorico(e); atualizarPrevia(e); atualizarEstilo(); atualizarEstrategia(e); atualizarConexoes(e); atualizarComputador(e); cuidarDoFoco();
    document.body.classList.remove('carregando');
    primeiraVisita(ESC, e);
    contarSalas(contarPorSala(itensDaColuna(e)));
    atualizarIdeias(e).catch(err => console.warn('ideias:', err.message));
    if (posts.aberta) atualizarCarrossel(e, posts.aberta).catch(err => console.warn('carrossel:', err.message));
    atualizarEdicao(e).catch(err => console.warn('estilos:', err.message));
    atualizarEstilosDeCarrossel(e).catch(err => console.warn('estilos de carrossel:', err.message));
    conferirModal(e);
  };
  // One asked for before the last one that arrived is old news (null): it would bring back what a click just changed.
  let pedidas = 0, ultima = 0;
  const ler = async () => { const n = ++pedidas, e = await api.estado(); if (n < ultima) return null; ultima = n; return e; };
  // Right after a click: the panel shows the result without waiting for the next turn.
  ESC.lerEstado = async () => { try { const e = await ler(); if (e) receber(e); } catch (err) { console.warn('estado:', err.message); } };
  const ciclo = async () => {
    let e = null;
    try { e = await ler(); falhas = 0; } catch (err) { falhas++; console.warn('estado:', err.message); }
    $('#fechado').hidden = falhas < 2; if (falhas > 1) $('#desatualizada').hidden = true;
    if (e) try { receber(e); } catch (err) { console.warn('estado:', err.message); }
    setTimeout(ciclo, 1500);
  };
  ciclo();
}
