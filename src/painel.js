// The panel: reads the state every 1.5 s, moves the scene, draws the Conteúdos section (the key is still "videos") and keeps the other sections up to date.
import { api } from './api.js';
import { ehCarrossel, podeDesfazer, salaDaEtapa, textoDaEspera, podeVoltarPraAprovacao } from '../lib/ficha.mjs';
import { criarPacotes } from './pacote.js';
import { calcularMovimentos } from './movimentos.js';
import { ORDEM } from './layout.js';
import { iniciarFormularios, escolherDestino } from './formularios.js';
import { iniciarSecoes, mostrarSecao, contarSecoes, secaoAtual, aoMudarSecao } from './secoes.js';
import { iniciarIdeias, atualizarIdeias, abrirPesquisa } from './ideias.js';
import { iniciarEdicao, atualizarEdicao, abrirEstilo, esperaNaEdicao, estiloSaindo, pedidosComErro } from './edicao.js';
import { abrirEstilosDeCarrossel, atualizarEstilosDeCarrossel, estilosEsperando } from './estilos-de-carrossel.js';
import { iniciarPosts, esperaNaPostagem, naHora } from './posts.js';
import { iniciarAnalise, abrirResumo, decidirAprendizado, resumoNovo } from './analise.js';
import { iniciarHistorico, atualizarHistorico, abrirHistorico, fecharHistorico, jaExportado, prontos } from './historico.js';
import { iniciarDuvidas } from './duvidas.js';
import { iniciarPrevia, atualizarPrevia, abrirPrevia, fecharPrevia, botaoDaPrevia } from './previa.js';
import { agir, conferirModal, fecharModal, ligarCaminhos } from './acoes.js';
import { agendado, cuidarDasContas, redesDaPublicacao, temFalha } from './publicar.js';
import { atualizarCarrossel } from './carrossel.js';
import { imagem, seloDoTipo } from './cartoes.js';
import { iniciarNovoCarrossel, perguntarCarrossel } from './novo-carrossel.js';
import { opcoesDaPostagem } from '../lib/postagem.mjs';
import { abrirOnboarding } from './onboarding.js';
import { abrirGuia } from './guia.js';
import { $, esc, avisar, pintar, guardarRascunhos } from './util.js';

const ultimaSala = new Map();
export function aplicarEstado(ESC, estado, pacotes) {
  for (const s of estado.salas) {
    const sala = ESC.salas[s.chave]; if (!sala) continue;
    sala.estado = s.estado;
    const emAndamento = estado.videos.find(v => v.trabalhando && !v.naFila && salaDaEtapa(v.etapa) === s.chave);
    sala.tela.desenhar({ titulo: s.nome, linha: emAndamento?.andamento?.mensagem || s.texto, progresso: emAndamento?.andamento ? emAndamento.andamento.progresso : null });
    pacotes.fila(s.chave, Math.max(0, Math.min(4, s.fila - 1)));
  }
  for (const m of calcularMovimentos(ultimaSala, estado.videos, salaDaEtapa, Object.keys(ESC.salas))) pacotes.aoMudar(m.id, m.de, m.para);
  const antena = ESC.salas.postagem?.decor?.getObjectByName('antena');
  if (antena) {
    antena.userData.base = estado.videos.some(v => v.etapa === 'pronto-pra-postar') ? 1.6 : 0.2;
    if (!antena.userData.piscando) antena.material.emissiveIntensity = antena.userData.base;
  }
  // A post went out (Post for Me): the Postagem antenna blinks three times.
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
  if (!antena || antena.userData.piscando) return;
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
  if (!tela || tela.userData.brilhando) return;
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
  if (!papel || papel.userData.imprimindo) return;
  papel.userData.imprimindo = true;
  const y0 = papel.position.y, ini = performance.now();
  const passo = agora => {
    const t = Math.min(1, (agora - ini) / 800);
    papel.position.y = y0 + 0.6 * Math.sin(Math.PI * t);
    if (t < 1) requestAnimationFrame(passo); else { papel.position.y = y0; papel.userData.imprimindo = false; }
  };
  requestAnimationFrame(passo);
}


const ESPERAS = new Set(['escolha-referencia', 'aprovacao-roteiro', 'aguardando-gravacao', 'escolhas-edicao', 'aprovacao-video', 'aprovacao-pacote', 'pronto-pra-postar', 'esperando-estilo']);
const notificados = new Set();
const esperandoVoce = v => (ESPERAS.has(v.etapa) && !v.trabalhando && !estiloSaindo(v)) || temFalha(v);

function trilha(v) {
  const sala = salaDaEtapa(v.etapa === 'cancelado' ? v.canceladoDe : v.etapa);
  // Esperando a gravação: o roteiro está feito e a edição ainda não começou.
  const atual = sala === 'gravacao' ? ORDEM.indexOf('roteiro') + 0.5 : ORDEM.indexOf(sala);
  return '<div class="trilha">' + ORDEM.map((s, i) => {
    // A carousel that did not come from an idea never went through the Pesquisa.
    const cls = v.pular.includes(s) || (s === 'pesquisa' && ehCarrossel(v) && !v.ideiaId) ? 'pulada' : v.etapa === 'concluido' || i < atual ? 'feita' : i === atual && v.etapa !== 'cancelado' ? 'aqui' : '';
    return `<i class="${cls}" title="${s}"></i>`;
  }).join('') + '</div>';
}

const roteiroCurto = r => `${r.titulo}\n\nGancho: ${r.gancho}\n\n${r.desenvolvimento.map((b, i) => `${i + 1}. ${b}`).join('\n')}${r.cta ? `\n\nChamada: ${r.cta}` : ''}`;
const ajuste = (v, dica) => `<textarea data-campo="revisao" data-rascunho="revisao-${esc(v.id)}" placeholder="${dica}" aria-label="O que mudar"></textarea>`;
function referencias(v) {
  const itens = (v.pesquisa?.referencias || []).map((r, i) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.titulo)}</a>${r.criador ? ` <span class="etapa">${esc(r.criador)}</span>` : ''}
    <div class="etapa">${esc(r.porQueFuncionou)}</div><button data-acao="referencia" data-indice="${i}">Usar esta</button></li>`).join('');
  return `<ol class="refs">${itens}</ol>${ajuste(v, 'Quer outras? Ex.: mais vídeos de humor, só em português')}
    <div class="acoes"><button data-acao="revisar">Buscar outras</button><button data-acao="sem-referencia">Seguir sem referência</button></div>`;
}

// A cancelled video: while the room is still stopping there is nothing to click.
const topoDo = v => `<div class="topo-cartao"><h3>${esc(v.tema || v.id)}</h3>${seloDoTipo(v)}</div>`;
const cartaoCancelado = v => `<div class="ficha" data-id="${esc(v.id)}">${topoDo(v)}${trilha(v)}<div class="etapa">${v.trabalhando ? 'Parando…' : v.canceladoDe !== 'aprovacao-pacote' && ehCarrossel(v) ? 'Carrossel cancelado' : esc(textoDaEspera(v))}</div>`
  + `${v.trabalhando ? '' : `<div class="acoes"><button data-acao="voltar-pra-edicao">${ehCarrossel(v) ? 'Voltar pro carrossel' : 'Voltar pra edição'}</button></div>`}</div>`;

// The Conteúdos section says where each video and carousel is and what it needs. Choosing a caption, a saved style or a lesson happens in the
// section of that room: the card takes the student there.
function cartao(v, estado) {
  if (v.etapa === 'cancelado') return cartaoCancelado(v);
  const livre = !v.erro && !v.trabalhando, mp4 = !!v.exportadoEm, carrossel = ehCarrossel(v), baixar = carrossel && jaExportado(v);
  let corpo = `${topoDo(v)}${trilha(v)}<div class="etapa">${esc(estiloSaindo(v, estado) ? 'A Edição está desenhando o seu estilo' : v.andamento?.mensagem || textoDaEspera(v))}</div>`;
  if (v.andamento) corpo += `<div class="barra"><b style="width:${Math.round(v.andamento.progresso * 100)}%"></b></div>`;
  if (v.erro) corpo += `<div class="erro">${esc(v.erro.mensagem)}</div><div class="acoes"><button data-acao="tentar">Tentar de novo</button>${podeDesfazer(v) ? '<button data-acao="desfazer-carrossel">Desfazer</button>' : ''}${v.etapa === 'publicando' && podeVoltarPraAprovacao(v.publicacao) ? '<button data-acao="voltar-pra-aprovacao">Voltar pra aprovação</button>' : ''}${v.erro.sala === 'pesquisa' ? '<button data-acao="pular-pesquisa">Seguir sem pesquisa</button>' : ''}</div>`;
  if (mp4) corpo += `<div class="video-do-post"><button class="mini tocar" data-acao="assistir" aria-label="Assistir ${esc(v.tema || 'o vídeo')}">${imagem(v)}</button><div class="acoes"><button data-acao="assistir">Assistir</button><a class="botao" download href="/api/videos/${encodeURIComponent(v.id)}/final.mp4">Baixar vídeo</a>${v.postagem?.legenda && v.etapa !== 'aprovacao-pacote' ? '<button data-acao="copiar">Copiar legenda</button>' : ''}</div></div>`;
  if (carrossel && v.capaEm && !v.erro) corpo += `<div class="video-do-post"><button class="mini slide" data-acao="${baixar ? 'assistir' : 'legendas'}" aria-label="Ver os slides">${imagem(v)}</button><div class="acoes">${baixar ? `<button data-acao="assistir">Ver os slides</button><a class="botao" download href="/api/carrosseis/${encodeURIComponent(v.id)}/baixar.zip">Baixar</a><button data-acao="copiar">Copiar legenda</button>` : v.etapa === 'aprovacao-pacote' ? '<button class="forte" data-acao="legendas">Ver os slides e aprovar</button>' : ''}</div></div>`;
  if (livre) {
    if (v.etapa === 'esperando-estilo') corpo += `<div class="etapa">O texto dos slides já está escrito. Quando você aprovar o seu estilo, ele é montado sozinho.</div><div class="acoes"><button class="forte" data-acao="estilo-de-carrossel">${estado.estilosDeCarrossel?.total ? 'Ver o meu estilo' : 'Criar o meu estilo'}</button></div>`;
    if (v.etapa === 'escolha-referencia') corpo += referencias(v);
    if (v.etapa === 'aprovacao-roteiro' && v.roteiro) corpo += `<div class="legenda">${esc(roteiroCurto(v.roteiro))}</div>${v.referencia ? `<div class="etapa">Inspirado em: ${esc(v.referencia.titulo)}</div>` : ''}
      ${ajuste(v, 'O que mudar no roteiro? Ex.: gancho mais forte, mais curto')}
      <div class="acoes"><button data-acao="ler">Ler em tela cheia</button><button data-acao="revisar">Pedir ajuste</button></div>
      <div class="acoes"><button class="forte" data-acao="aprovar">Aprovar roteiro</button><button data-acao="aprovar-estilo" title="O Roteiro passa a escrever seguindo o jeito deste">Aprovar e usar como estilo</button></div>`;
    if (v.etapa === 'aguardando-gravacao') corpo += `<div class="etapa">Grave o vídeo e mande o arquivo aqui.</div>
      <div class="acoes">${v.roteiro ? '<button data-acao="ler">Ler pra gravar</button>' : ''}<label class="botao forte">Enviar gravação<input type="file" accept="video/*" data-acao="enviar-bruto" hidden></label></div>`;
    if (v.etapa === 'escolhas-edicao') corpo += `<div class="acoes"><button class="forte" data-acao="painel">Escolher formato e estilo</button>${estado.estilos?.total ? '<button data-acao="estilos">Usar um estilo guardado</button>' : ''}${estado.ultimasEscolhas?.resumo ? `<button data-acao="mesmas">Usar as mesmas do último vídeo (${esc(estado.ultimasEscolhas.resumo)})</button>` : ''}</div>`;
    if (v.etapa === 'aprovacao-video') corpo += `${v.notaEdicao ? `<div class="etapa">${esc(v.notaEdicao)}</div>` : ''}${ajuste(v, 'O que mudar? Ex.: legenda maior, tira a música')}
      <div class="acoes">${botaoDaPrevia(v)}<button data-acao="revisar">Pedir ajuste</button><button${v.previaEm ? '' : ' class="forte"'} data-acao="aprovar">Aprovar e exportar</button></div>`;
    if (v.etapa === 'aprovacao-pacote' && !carrossel) { const n = opcoesDaPostagem(v.postagem).filter(o => !o.recusada).length; corpo += `${v.postagem?.legenda ? `<div class="legenda">${esc(v.postagem.legenda)}</div>` : ''}<div class="acoes"><button class="forte" data-acao="legendas">${n > 1 ? `Ver as ${n} legendas e aprovar` : 'Ver a legenda e aprovar'}</button></div>`; }
    if (v.etapa === 'agendado') corpo += agendado(v);
    if (v.etapa === 'aguardando-numeros') corpo += redesDaPublicacao(v);
    if (v.etapa === 'pronto-pra-postar') corpo += `${naHora(v) ? '<div class="hora">Hora de postar!</div>' : ''}<div class="acoes"><button class="forte" data-acao="postado">Já postei</button>${carrossel ? '<button data-acao="voltar-pra-aprovacao">Voltar e mudar</button>' : ''}</div>`;
  }
  if (!carrossel && ORDEM.indexOf(salaDaEtapa(v.etapa)) < ORDEM.indexOf('postagem') && !v.pular.includes('postagem'))
    corpo += '<div class="acoes"><button data-acao="pular-postagem">Pular postagem (eu mesmo posto)</button></div>';
  if (salaDaEtapa(v.etapa) === 'edicao') corpo += '<button class="link" data-acao="cancelar-edicao">' + (carrossel ? 'Cancelar este carrossel' : 'Cancelar a edição') + '</button>';
  return `<div class="ficha${esperandoVoce(v) ? ' espera' : ''}" data-id="${esc(v.id)}">${corpo}</div>`;
}

// The finished ones: pictures that open the history at that video.
const VITRINE = 6;
function vitrine(estado) {
  const lista = prontos(estado); if (!lista.length) return '';
  return `<div class="grupo">Prontos (${lista.length})<button data-acao-lista="historico">Ver todos</button></div><div class="vitrine">${lista.slice(0, VITRINE).map(v => `<button data-assistir="${esc(v.id)}" data-foco="assistir-${esc(v.id)}" aria-label="Abrir ${esc(v.tema || v.id)}"><span class="mini${ehCarrossel(v) ? '' : ' tocar'}">${imagem(v)}</span><small>${esc(v.tema || v.id)}</small></button>`).join('')}</div>`;
}

const gruposAbertos = new Set(); // the folded groups the student opened
let mesmasTodosRodando = false;
function renderLista(e) {
  for (const v of e.videos) if (naHora(v) && !notificados.has(v.id)) {
    notificados.add(v.id); if (window.Notification?.permission === 'granted') new Notification('Hora de postar', { body: v.tema || v.id });
  }
  if (secaoAtual() !== 'videos') return;
  const espera = e.videos.filter(v => esperandoVoce(v) || v.erro);
  const acompanhando = e.videos.filter(v => !espera.includes(v) && ['agendado', 'aguardando-numeros'].includes(v.etapa));
  const cancelados = e.videos.filter(v => v.etapa === 'cancelado');
  const resto = e.videos.filter(v => !espera.includes(v) && v.etapa !== 'concluido' && !cancelados.includes(v) && !acompanhando.includes(v));
  const cartoes = lista => lista.map(v => cartao(v, e)).join('');
  const nMesmas = e.ultimasEscolhas ? espera.filter(v => v.etapa === 'escolhas-edicao' && !v.erro && !v.trabalhando).length : 0;
  const botaoTodos = nMesmas >= 2 ? `<button data-acao-lista="mesmas-todos"${mesmasTodosRodando ? ' disabled' : ''}>Usar as mesmas em todos (${nMesmas})</button>` : '';
  pintar($('#lista'), (resumoNovo(e) ? '<div class="ficha"><h3>Resumo da semana</h3><div class="etapa">A Análise contou o que os posts da semana ensinaram.</div><div class="acoes"><button class="forte" data-acao-lista="abrir-resumo">Abrir</button></div></div>' : '')
    + (espera.length ? `<div class="grupo">Esperando você${botaoTodos}</div>${cartoes(espera)}` : '')
    + (resto.length ? `<div class="grupo">Trabalhando</div>${cartoes(resto)}` : '')
    + vitrine(e)
    + (acompanhando.length ? `<div class="grupo">Acompanhando</div>${cartoes(acompanhando)}` : '')
    + (cancelados.length ? `<details data-grupo="cancelado"${gruposAbertos.has('cancelado') ? ' open' : ''}><summary class="grupo">Cancelados (${cancelados.length})</summary>${cartoes(cancelados)}</details>` : '')
    + (!e.videos.length ? '<p class="etapa">Nada por aqui ainda. Clique em <b>Já gravei</b>, solte uma gravação em qualquer lugar da tela ou comece um <b>Novo carrossel</b>.</p>' : ''));
}

async function mesmasEmTodos(btn) {
  if (mesmasTodosRodando) return;
  mesmasTodosRodando = true; btn.disabled = true;
  try {
    const r = await api.post('/api/edicao/mesmas-escolhas');
    if (r?.pulados?.length) alert(r.pulados.map(p => `${p.tema}: ${p.motivo}`).join('\n'));
  } catch (e) { avisar(e.message); }
  finally { mesmasTodosRodando = false; window.ESC.lerEstado(); }
}

// A video that just got its MP4: a notice with the way to watch it.
let comMp4 = null, comPrevia = null, comSlides = null;
let irPraPostagem = () => {}, olhandoOPost = () => false; // set below, with the sections
function avisarProntos(e) {
  const agora = new Map(e.videos.filter(v => v.exportadoEm).map(v => [v.exportadoEm + v.tema, v]));
  if (comMp4) for (const [chave, v] of agora) if (!comMp4.has(chave)) avisar(`“${v.tema || 'O vídeo'}” ficou pronto.`, 'Assistir', () => abrirHistorico(v.id));
  comMp4 = new Set(agora.keys());
  // The preview too: this is when the student is needed.
  const previas = new Map(e.videos.filter(v => v.previaEm).map(v => [v.id + v.previaEm, v]));
  if (comPrevia) for (const [chave, v] of previas) if (!comPrevia.has(chave)) avisar(`“${v.tema || 'O vídeo'}” está pronto pra você assistir.`, 'Assistir', () => abrirPrevia(v.id));
  comPrevia = new Set(previas.keys());
  // The only stop of a carousel.
  const montados = new Map(e.videos.filter(v => ehCarrossel(v) && v.etapa === 'aprovacao-pacote').map(v => [v.id, v]));
  if (comSlides) for (const [id, v] of montados) if (!comSlides.has(id) && !olhandoOPost(id)) avisar(`“${v.tema || 'O carrossel'}” está pronto pra você ver.`, 'Ver', () => irPraPostagem(id), id);
  comSlides = new Set(montados.keys());
}

// Room cards: the Oficina's compact department badge (main.js places them, the same way as there).
function criarPlacas(ESC) {
  for (const el of Object.values(ESC.placas))
    el.addEventListener('click', ev => {
      if (ev.target.dataset.acao === 'checar') api.post('/api/checagem').catch(e => alert(e.message));
      if (ev.target.dataset.acao === 'conectar') { ev.stopPropagation(); dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes', servico: ev.target.dataset.servico } })); }
    });
  return e => {
    for (const s of e.salas) {
      const el = ESC.placas[s.chave]; if (!el) continue;
      el.dataset.estado = s.estado;
      const esperando = s.estado === 'esperando' || s.estado === 'problema';
      el.innerHTML = `<div class="b-heading"><div class="b-name"><span class="dot" style="background:${esc(el.style.getPropertyValue('--sw'))}"></span><span class="b-title">${esc(s.nome)}</span></div>`
        + (esperando ? `<span class="b-appr" title="${s.estado === 'problema' ? 'Precisa de você' : 'Esperando você'}">⚠</span>` : '') + '</div>'
        + (s.ativa ? `<div class="b-count"><span class="b-num">${s.fila}</span><span class="b-lab">${s.fila === 1 ? 'conteúdo na sala' : 'conteúdos na sala'}</span></div>` : '')
        + `<div class="b-metrics"><div class="m-row"><span class="m-lab b-status">${esc(s.texto)}</span></div>`
        + (s.ativa ? `<div class="m-row"><span class="m-lab">${esc(s.rotuloContador)}</span><span class="m-val">${s.contador}</span></div>` : '') + '</div>'
        + (s.chave === 'edicao' && !e.checagem.ok ? '<button data-acao="checar">Conferir de novo</button>' : '')
        + (s.chave === 'postagem' || s.chave === 'analise' ? placaDoPostForMe(e, s.chave) : '');
    }
  };
}

// Postagem and Análise cards: without Post for Me there is no publishing and no numbers; a refused key asks to reconnect.
function placaDoPostForMe(e, sala) {
  if (!e.conexoes) return '';
  const botao = '<button data-acao="conectar" data-servico="postForMe">Conectar Post for Me</button>';
  if (!e.conexoes.postForMe) return (sala === 'analise' ? '<div class="aviso-sala">Conecte o Post for Me pra Análise ler os números dos seus posts</div>' : '') + botao;
  return e.avisos?.postForMe === 'reconectar' ? '<div class="aviso-sala">Reconecte o Post for Me</div>' + botao : '';
}

async function comAviso(nome, fn) {
  const el = $('#envio'); el.textContent = `Enviando ${nome}…`; el.hidden = false;
  try { return await fn(); } finally { el.hidden = true; }
}
// Um arquivo e roteiros esperando gravação: pergunta de qual vídeo é. Vários arquivos viram vídeos novos.
async function enviarArquivos(arquivos) {
  const lista = [...arquivos];
  const esperando = (window.ESC.ultimoEstado?.videos || []).filter(v => v.etapa === 'aguardando-gravacao' && !v.trabalhando && !v.erro);
  let destino = null;
  if (lista.length === 1 && esperando.length) { destino = await escolherDestino(lista[0], esperando); if (destino === undefined) return; }
  for (const f of lista) {
    try { await comAviso(f.name, () => destino ? api.uploadBruto(destino, f) : api.upload(f)); } catch (err) { alert(err.message); }
  }
}
// The first visit: the talk with the boss and then the guide, both mandatory. What is already done is skipped.
let visitando = false, visitou = false, novidadeVista = false;
async function primeiraVisita(ESC, e) {
  if (visitando || visitou || !e.inicio) return;
  visitando = true;
  try {
    if (!e.inicio.onboarding) await abrirOnboarding(ESC, { soPastas: e.cerebro.completo });
    if (!e.inicio.guia) depoisDoGuia(await abrirGuia(ESC, { obrigatorio: true }));
    else if (document.body.classList.contains('palco')) { document.body.classList.remove('palco'); ESC.travar(false); ESC.apresentar(null); }
    visitou = true;
  } catch (err) { console.warn('primeira visita:', err.message); } // no answer from the server: the next reading tries again
  finally { visitando = false; }
}
const depoisDoGuia = destino => { if (destino === 'carrossel') $('#novo-carrossel').click(); else if (destino === 'ideias') abrirPesquisa(); else if (destino === 'videos') mostrarSecao('videos'); };
// A video on the panel, from the other sections or from the scene.
function verVideo(id) {
  mostrarSecao('videos');
  const el = document.querySelector(`#lista .ficha[data-id="${CSS.escape(id ?? '')}"]`);
  if (!el) { if (window.ESC.ultimoEstado?.videos.some(v => v.id === id && jaExportado(v))) abrirHistorico(id); return; }
  const fechado = el.closest('details:not([open])'); if (fechado) fechado.open = true;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

export function iniciarPainel(ESC) {
  const pacotes = criarPacotes(ESC); ESC.aoTick(pacotes.tick);
  const placas = criarPlacas(ESC);
  // The windows register their layers in the order of the page (src/camadas.js): keep this order.
  iniciarNovoCarrossel(); iniciarFormularios(); iniciarSecoes(); iniciarIdeias({ verVideo }); iniciarDuvidas(); iniciarPrevia(); iniciarHistorico();
  const edicao = iniciarEdicao(), posts = iniciarPosts(), analise = iniciarAnalise(), dasSalas = [edicao, posts, analise];
  // Going to a section takes the history out of the way.
  const semHistorico = abrir => (...a) => { fecharHistorico(); fecharPrevia(); abrir(...a); };
  irPraPostagem = semHistorico(posts.abrir); olhandoOPost = id => posts.aberta === id && secaoAtual() === 'postagem';
  ligarCaminhos({ estiloDeCarrossel: semHistorico(abrirEstilosDeCarrossel), historico: abrirHistorico, previa: abrirPrevia, edicao: semHistorico(edicao.abrir), postagem: semHistorico(posts.abrir), analise: semHistorico(analise.abrir), estilo: semHistorico(abrirEstilo) });
  aoMudarSecao(() => { if (ESC.ultimoEstado) renderLista(ESC.ultimoEstado); });
  $('#novidade').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    novidadeVista = true; $('#novidade').hidden = true; api.post('/api/novidade').catch(err => console.warn('novidade:', err.message));
    if (b.dataset.novidade === 'carrossel') $('#novo-carrossel').click();
  });
  $('#ver-guia').addEventListener('click', () => abrirGuia(ESC).then(depoisDoGuia));
  guardarRascunhos($('#lista'));
  $('#lista').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.assistir) abrirHistorico(b.dataset.assistir);
    else if (b.dataset.acaoLista === 'historico') abrirHistorico();
    else if (b.dataset.acaoLista === 'abrir-resumo') abrirResumo(ESC.ultimoEstado.resumo);
    else if (b.dataset.acaoLista === 'mesmas-todos') mesmasEmTodos(b);
    else if (b.dataset.acao) agir(b);
  });
  $('#novo-carrossel').addEventListener('click', async () => {
    if (!await perguntarCarrossel({ comTexto: true, sobre: 'O Roteiro escreve, a Edição monta com o seu estilo e você aprova tudo no fim.', enviar: pedido => api.post('/api/carrosseis', pedido) })) return;
    mostrarSecao('videos'); await ESC.lerEstado();
  });
  $('#ja-gravei').addEventListener('click', () => $('#arquivo').click());
  $('#arquivo').addEventListener('change', async e => { const arqs = [...e.target.files]; e.target.value = ''; if (arqs.length) await enviarArquivos(arqs); });
  $('#lista').addEventListener('change', async e => {
    const input = e.target.closest('input[data-acao="enviar-bruto"]'); if (!input) return;
    const f = input.files[0], id = input.closest('.ficha').dataset.id; input.value = '';
    if (f) try { await comAviso(f.name, () => api.uploadBruto(id, f)); } catch (err) { alert(err.message); }
  });
  const arquivos = e => [...(e.dataTransfer?.types || [])].includes('Files');
  const noPalco = () => document.body.classList.contains('palco'); // first visit: a dropped file is ignored (and never opened by the browser)
  $('#lista').addEventListener('toggle', e => { if (e.target.tagName !== 'DETAILS') return; if (e.target.open) gruposAbertos.add(e.target.dataset.grupo); else gruposAbertos.delete(e.target.dataset.grupo); }, true);
  addEventListener('dragover', e => { if (!arquivos(e)) return; e.preventDefault(); if (!noPalco()) document.body.classList.add('soltando'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('soltando'); });
  addEventListener('drop', async e => { if (!arquivos(e)) return; e.preventDefault(); document.body.classList.remove('soltando'); if (!noPalco()) await enviarArquivos(e.dataTransfer.files); });
  $('#modal-fechar').addEventListener('click', fecharModal);
  addEventListener('keydown', e => { if (e.key.toLowerCase() === 'l' && !noPalco() && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) { document.body.classList.toggle('limpo'); ESC.enquadrar(); } });
  // A room on the scene opens its own section; the Roteiro, the video that is there (or its new scripts and models).
  ESC.aoClicarSala(k => {
    if (k === 'pesquisa') return abrirPesquisa();
    if (k !== 'roteiro') return mostrarSecao(k);
    const v = ESC.ultimoEstado?.videos.find(x => salaDaEtapa(x.etapa) === k);
    if (v) verVideo(v.id); else mostrarSecao('roteiros');
  });
  // Duas leituras seguidas sem resposta: o servidor caiu (quase sempre porque o Claude Code foi fechado).
  let falhas = 0;
  const receber = e => {
    ESC.ultimoEstado = e;
    aplicarEstado(ESC, e, pacotes); ESC.aoEstado?.(e); placas(e);
    $('#novidade').hidden = novidadeVista || !e.inicio?.novidade;
    cuidarDasContas(e); avisarProntos(e);
    renderLista(e); for (const s of dasSalas) s.desenhar(); atualizarHistorico(e); atualizarPrevia(e);
    document.body.classList.remove('carregando');
    primeiraVisita(ESC, e);
    contarSecoes({ videos: e.videos.filter(v => esperandoVoce(v) || v.erro).length, ideias: e.ideias?.novas.pesquisa, roteiros: e.ideias?.novas.roteiro,
      edicao: e.videos.filter(esperaNaEdicao).length + pedidosComErro() + estilosEsperando(), postagem: e.videos.filter(esperaNaPostagem).length, analise: e.videos.filter(decidirAprendizado).length + (resumoNovo(e) ? 1 : 0) });
    atualizarIdeias(e).catch(err => console.warn('ideias:', err.message));
    if (posts.aberta) atualizarCarrossel(e, posts.aberta).catch(err => console.warn('carrossel:', err.message));
    atualizarEdicao(e).catch(err => console.warn('estilos:', err.message));
    atualizarEstilosDeCarrossel(e).catch(err => console.warn('estilos de carrossel:', err.message));
    conferirModal(e);
  };
  // Right after a click: the panel shows the result without waiting for the next turn.
  ESC.lerEstado = async () => { try { receber(await api.estado()); } catch (err) { console.warn('estado:', err.message); } };
  const ciclo = async () => {
    let e = null;
    try { e = await api.estado(); falhas = 0; } catch (err) { falhas++; console.warn('estado:', err.message); }
    $('#fechado').hidden = falhas < 2;
    if (e) try { receber(e); } catch (err) { console.warn('estado:', err.message); }
    setTimeout(ciclo, 1500);
  };
  ciclo();
}
