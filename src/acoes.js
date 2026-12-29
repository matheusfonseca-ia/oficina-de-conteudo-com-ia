// What the buttons of a video do (data-acao, inside something with data-id), in any room and in Prontos, and the window
// with the engine's panel of choices.
import { api } from './api.js';
import { abrirLeitura, abrirLeituras, nomearEstilo, pedirOutraVersao, rascunhoDaVersao } from './formularios.js';
import { desfazerCarrossel, guardarDigitado, podeAprovar, porQueTravado, travado } from './carrossel.js';
import { abrirSala } from './janela.js';
import { registrarCamada, aoAbrir, aoFechar, cuidarDoFoco, lembrar } from './camadas.js';
import { mudarData } from './calendario.js';
import { cliqueSemQuerer } from './cliques.js';
import { conferir } from './conferir.js';
import { ehCarrossel, envioQueSaiu, jaSaiu, outrosAngulos, podeVoltarPraAprovacao, saiNaHora } from '../lib/ficha.mjs';
import { nomeDoAngulo, roteiroNaFrase, roteirosDe } from '../lib/angulos.mjs';
import { irmaoDe, rascunhoDoAngulo, rascunhosDe } from './angulos.js';
import { perguntarCarrossel, tempoDoCarrossel } from './novo-carrossel.js';
import { vaiEsperar } from './no-computador.js';
import { perfilGuardado } from './perfil-do-tweet.js';
import { ehTikTok } from '../lib/calendario.mjs';
import { comoSaiu, nomesDasRedes, ondeVai, pedidoDePublicacao, tentarContas } from './publicar.js';
import { escolhidaDaPostagem, legendaInteira, opcoesDaPostagem } from '../lib/postagem.mjs';
import { $, avisar, comeco, copiar, esc, esquecer, horaTexto, preencherRascunho, rascunho, tirarAvisoDe } from './util.js';

const ir = {}; // where the other places open: set by the panel, which knows them all
export const ligarCaminhos = caminhos => Object.assign(ir, caminhos);

export async function copiarLegenda(btn, opcao) {
  await copiar(legendaInteira(opcao));
  const texto = btn.textContent; btn.textContent = 'Copiada!'; setTimeout(() => { if (btn.isConnected) btn.textContent = texto; }, 1600);
}

const EVENTOS = { 'ja-saiu': 'ja-saiu', tentar: 'tentar-de-novo', 'voltar-pra-aprovacao': 'voltar-pra-aprovacao', 'voltar-pra-edicao': 'voltar-pra-edicao', 'mais-angulos': 'mais-angulos', 'desistir-dos-angulos': 'desistiu-dos-angulos' };
// Outside the rooms, which hold every second click (criarSecao), only what goes on without asking and has no way back is held (src/cliques.js),
// and the panel, which stands where a style was used a moment ago.
const SEM_VOLTA = ['painel', 'aprovar', 'aprovar-estilo', 'publicar', 'postado', 'ja-saiu', 'postar-na-mao', 'tentar-rede', 'pular-postagem', 'pular-pesquisa',
  'gravar-tambem', 'trocar-angulo', 'mais-angulos', 'desistir-dos-angulos'];
const semQuerer = b => SEM_VOLTA.includes(b.dataset.acao) && cliqueSemQuerer(b);
// A finished video, in the same window of a new carousel. What was written for it stays there while the video exists.
async function carrosselDoVideo(v) {
  let novo; const pedido = await perguntarCarrossel({ chave: `video:${v.id}`, titulo: 'Fazer carrossel', sobre: 'O Roteiro escreve a partir do que você fala no vídeo, a Edição monta e você aprova tudo no fim.', doVideo: v,
    vale: () => window.ESC.ultimoEstado.videos.some(x => x.id === v.id), enviar: async pedido => { novo = await api.post('/api/carrosseis', pedido); } }); if (!pedido) return;
  avisar(`O carrossel do vídeo já está com o Roteiro. ${tempoDoCarrossel(pedido)}`, 'Ver o carrossel', () => ir.video(novo.id)); await window.ESC.lerEstado();
}
// "Gravar também": another video with that script, or the one that was already made with it.
async function gravarTambem(v, angulo) {
  const antes = window.ESC.ultimoEstado.videos, novo = await api.post(`/api/videos/${encodeURIComponent(v.id)}/gravar-tambem`, { angulo }), jaEra = antes.some(x => x.id === novo.id);
  avisar(jaEra ? 'Esse roteiro já é outro vídeo.' : `${roteiroNaFrase(angulo).replace('o', 'O')} virou outro vídeo.`, 'Ver o vídeo', () => ir.video(novo.id));
}
// The reading window with several scripts of a video, on the one that was asked for. `gravar`: from Prontos, where there is no other place to record one.
function lerVarios(v, lista, angulo, gravar = false) {
  const acao = a => { const irmao = gravar && irmaoDe(v, a); return !gravar ? null : irmao ? { texto: 'Ver o vídeo', fazer: () => ir.video(irmao.id) } : { texto: 'Gravar também', fazer: async () => { await gravarTambem(v, a); await window.ESC.lerEstado(); } }; };
  abrirLeituras(v.tema || 'Roteiros', lista.map(r => ({ nome: nomeDoAngulo(r.angulo), roteiro: r.roteiro, acao: acao(r.angulo) })), Math.max(0, lista.findIndex(r => r.angulo === angulo)));
}
// "Já postei" is one click away from "Baixar vídeo": the notice takes it back.
async function jaPostei(v, evento) {
  await evento({ tipo: 'postado' }); await window.ESC.lerEstado();
  avisar(`Anotado: você postou “${comeco(v.tema || v.id)}”.`, 'Desfazer', () => evento({ tipo: 'desfazer-postado' }).then(() => window.ESC.lerEstado()).then(() => abrirSala('postagem', { item: v.id })).catch(e => avisar(e.message)));
}
// Nobody is asked without reading the risk: what the server says, with `risco` after it when it does not say it by itself.
const comORisco = (e, risco) => `<p>${esc(e.message)}</p>${/duas vezes/.test(e.message) ? '' : `<p>${risco}</p>`}`;
// Nobody knows if it went out, and she says it did not: the service has the last word, and it may take a while. A day later, still held there or with nobody to ask, it is up to her, and
// why is what the server says.
async function naoSaiu(v, base, btn, quem) {
  const era = btn.textContent, contas = Object.entries(v.publicacao.contas), faltavam = contas.filter(([, c]) => c.status === 'esperando').map(([id]) => id), noAr = contas.some(([, c]) => c.status === 'publicado'); btn.textContent = 'Conferindo…'; let f = null;
  try { f = await api.post(base + '/nao-saiu'); } catch (e) {
    if (e.codigo !== 'ainda-guarda') throw e;
    await conferir({ titulo: noAr ? 'Dizer que não saiu?' : 'Voltar pra aprovação?', quem, corpo: `${comORisco(e, 'Se ele sair depois, pode sair duas vezes.')}<p>${noAr ? 'Tentar de novo' : 'Voltar'} mesmo assim?</p>`, botao: noAr ? 'Não saiu' : 'Voltar mesmo assim', indo: 'Conferindo…', desiste: 'Deixar como está', descansa: true, async enviar() { f = await api.post(base + '/nao-saiu', { mesmoAssim: true }); } });
  } finally { if (btn.isConnected) btn.textContent = era; }
  if (!f || f.etapa === 'aprovacao-pacote') return; // back there, the post says why
  const agora = faltavam.map(id => f.publicacao.contas[id]).filter(Boolean), nao = agora.filter(c => c.status === 'falhou'), sim = agora.filter(c => c.status !== 'falhou'), dizer = l => nomesDasRedes(l, 'no ');
  avisar(!nao.length && faltavam.length === contas.length ? 'Esse post saiu.' : [sim.length && `Saiu ${dizer(sim)}.`, nao.length && `Não saiu ${dizer(nao)}. Dá pra tentar de novo só ${nao.length > 1 ? 'nessas redes' : 'nessa rede'}.`].filter(Boolean).join(' '));
}
// Another one, knowing that the first is out. Nothing is published here: it opens the choice of where and when.
const publicarMesmoAssim = (v, evento, quem) => { const saiu = envioQueSaiu(v); if (!saiu) return evento({ tipo: 'publicar-mesmo-assim' }); /* the clock heard meanwhile that it was refused */ return conferir({ titulo: 'Publicar mesmo assim?', quem, botao: 'Publicar mesmo assim', desiste: 'Voltar', enviar: () => evento({ tipo: 'publicar-mesmo-assim' }),
  corpo: `<p>O envio anterior já ${esc(comoSaiu(saiu))} em ${esc(horaTexto(saiu.em))}. Se você publicar de novo, o post pode aparecer duas vezes.</p><p>Continuando, você escolhe onde e quando.</p>` }); };
// "Publicar agora" has no way back, and the button is where the others are: she reads what goes and where before it does. Scheduling does not ask.
const publicarAgora = (v, contas, quem) => conferir({ titulo: 'Publicar agora?', quem, botao: 'Publicar agora', desiste: 'Voltar', descansa: true,
  corpo: `<p>“${esc(comeco(v.tema || v.id))}”</p><p>Vai sair agora ${esc(ondeVai(contas))}.</p>${contas.some(ehTikTok) ? '<p>No TikTok, ele chega como rascunho: falta você publicar no aplicativo.</p>' : ''}` });
// The approval. A send that was lost in the account she used before may still go out there, and nobody here can tell: she is asked, and then it is her choice.
// Her yes goes with the approval, and says which send it is about: there may be more than one, each with its question. If the approval fails, she is asked again.
async function aprovarPraPublicar(aprovou, evento, quem, id) {
  const sabe = []; let duvida = null, jaFoi = '';
  const mandar = () => { duvida = null; return evento({ ...aprovou, publicar: { ...aprovou.publicar, sabe } }).catch(e => { if (e.codigo === 'outra-conta') tentarContas(id); if (e.codigo === 'ja-foi') { jaFoi = e.message; return; } if (e.codigo !== 'pode-haver-outro') throw e; duvida = e; }); };
  await mandar();
  while (duvida) {
    const { envio } = duvida, mais = sabe.length > 0; // it stands where the question before it was, with the same button
    if (!await conferir({ titulo: mais ? 'Tem mais um que pode sair' : 'Pode sair duas vezes', quem, botao: 'Publicar mesmo assim', indo: 'Enviando…', desiste: 'Voltar', descansa: true, enviar: () => { if (!sabe.includes(envio)) sabe.push(envio); return mandar(); },
      corpo: `${mais ? '<p>Este post tem mais um envio sem resposta, além do que você já viu.</p>' : ''}${comORisco(duvida, 'Se você publicar agora e o envio antigo também sair, o post aparece duas vezes.')}` })) return false;
  }
  if (jaFoi) { avisar(`${jaFoi} Ele foi aprovado em outra página.`); await window.ESC.lerEstado(); }
  return !jaFoi;
}
// `tentou`: a cancelling was asked for, and nobody may have confirmed it. Then "Deixar como está" is a request too: it forgets the cancelling and asks if the
// post is still there. The clock may finish it with this window open, so what is said is what the ficha has.
const CANCELADO = 'Ele não sai mais sozinho: o dia marcado é só o plano.';
const cancelarAgendamento = (v, base, quem, tentou = !!v.publicacao.cancelando) => conferir({ titulo: 'Cancelar este agendamento?', quem, botao: 'Cancelar agendamento', indo: 'Cancelando…', desiste: 'Deixar como está',
  corpo: `<p><b>${esc(comeco(v.tema || v.id))}</b> está agendado pra ${esc(horaTexto(v.publicacao.pedido.quando))}.</p><p>Cancelado, ele não sai mais nesse dia e volta pra aprovação.</p>`,
  async aoDesistir() {
    if (!tentou) return null; const f = await api.post(base + '/deixar-agendado'); await window.ESC.lerEstado();
    if (f.etapa !== 'agendado') return void avisar(jaSaiu(f) ? 'Esse post saiu.' : `O agendamento já tinha sido cancelado. ${CANCELADO}`);
    if (f.publicacao.desistiu && !f.publicacao.desistiu.visto) return { titulo: 'Não deu pra confirmar agora', texto: 'A Oficina vai conferir de novo sozinha.' }; avisar('O agendamento continua.'); return null;
  },
  async enviar() {
    const jaFoi = tentou && window.ESC.ultimoEstado.videos.find(x => x.id === v.id)?.etapa === 'aprovacao-pacote'; tentou = true;
    try { if (!jaFoi && (await api.post(base + '/cancelar')).etapa === 'agendado') throw new Error('O agendamento continua.'); } finally { await window.ESC.lerEstado(); } // it may be waiting for the answer of the service, and the post says so
    avisar(`Agendamento cancelado. ${CANCELADO}`, 'Tirar a data', () => mudarData(v.id, null).then(e => { if (e) avisar(e); }));
  } });
const LIMPAM = ['revisar', 'aprovar', 'aprovar-estilo', 'publicar', 'referencia', 'sem-referencia']; // what was being typed there is done
export async function agir(btn) {
  if (semQuerer(btn)) return;
  const el = btn.parentElement.closest('[data-id]'), id = el.dataset.id, base = `/api/videos/${encodeURIComponent(id)}`;
  const v = window.ESC.ultimoEstado.videos.find(x => x.id === id), acao = btn.dataset.acao, quem = lembrar(btn);
  const evento = ev => api.post(base + '/evento', ev), daTela = btn.closest('[data-opcao]')?.dataset.opcao, opcao = daTela === undefined ? {} : { opcao: Number(daTela) }; // the caption on screen
  // What only opens something never waits for the server.
  if (acao === 'assistir') return ir.historico(id);
  if (acao === 'previa') return ir.previa(id);
  if (acao === 'estilo-de-carrossel') return ir.estiloDeCarrossel(btn.dataset.estilo || null);
  if (acao === 'fazer-carrossel') return carrosselDoVideo(v);
  if (acao === 'tentar-contas') return tentarContas(id);
  if (acao === 'relatorio') return abrirSala('analise', { item: id });
  if (acao === 'ver-video') return ir.video(btn.dataset.video);
  // Which script the button is about: null is the one from before the angles, and the server wants to hear that too.
  const lista = roteirosDe(v), varios = v?.etapa === 'aprovacao-roteiro' && lista.length > 1, angulo = btn.dataset.angulo === undefined ? lista[0]?.angulo ?? null : btn.dataset.angulo || null, doRoteiro = v?.etapa === 'aprovacao-roteiro' ? { angulo } : {};
  // While the room works on them, or after it failed, the ones there are can be read too.
  if (acao === 'ler') return varios || (v?.etapa === 'roteiro' && lista.length > 1) ? lerVarios(v, lista, angulo) : btn.dataset.angulo !== undefined ? lerVarios(v, outrosAngulos(v), angulo) : abrirLeitura(v.roteiro || lista[0]?.roteiro);
  if (acao === 'outros-angulos') return lerVarios(v, outrosAngulos(v), null, true);
  if (btn.dataset.trava !== undefined && travado(v)) return avisar(`${porQueTravado(v)}.`);
  // On the final screen there may be changes made by hand after that; anywhere else (an error halfway) there is nothing more to lose.
  if (acao === 'desfazer-carrossel' && v.etapa === 'aprovacao-pacote' && !confirm('Voltar os slides e as legendas pra como estavam antes da última mudança pedida?\n\nO que você mudou à mão depois dela também se perde.')) return;
  // The change she wrote and did not ask for would go away with the choice.
  if (['aprovar', 'aprovar-estilo'].includes(acao) && v?.etapa === 'aprovacao-roteiro' && rascunho(rascunhoDoAngulo(v, angulo)).trim() && !confirm('Gravar sem o ajuste que você escreveu?')) return;
  if (acao === 'pular-postagem' && !confirm(`Pular a postagem deste vídeo?\n\nA Oficina não vai escrever as legendas. ${v.dataPlanejada ? `O vídeo continua marcado pra ${horaTexto(v.dataPlanejada)}, e ela lembra você de postar. ` : ''}Isso não tem volta.`)) return;
  // Its recording went to another video meanwhile (not to a version of this one): two edits of the same thing, if that is not what she wants.
  const gemeo = acao === 'voltar-pra-edicao' && v.brutoNoComputador && window.ESC.ultimoEstado.videos.find(x => x.id !== id && x.etapa !== 'cancelado' && x.brutoNoComputador?.id === v.brutoNoComputador.id && x.versaoDe !== id && v.versaoDe !== x.id);
  if (gemeo && !confirm(`Voltar com este vídeo?\n\nO vídeo “${comeco(gemeo.tema || gemeo.id)}” usa a mesma gravação. Os dois vão ser editados.`)) return;
  // With `publicarSemPerguntar` (config.json) the click is the yes. What warns that a post may go out twice goes on asking.
  const direto = window.ESC.ultimoEstado.publicarSemPerguntar === true;
  // One network of a post that is already out in others: there is no approval to choose another hour in.
  const naHora = (acao === 'tentar-rede' || (acao === 'tentar' && v.etapa === 'publicando' && !podeVoltarPraAprovacao(v.publicacao))) && saiNaHora(v.publicacao);
  if (naHora && !direto && !confirm('Tentar de novo nesta rede?\n\nVai publicar agora.')) return;
  btn.disabled = true;
  try {
    if (acao !== 'desfazer-carrossel') await guardarDigitado(id);
    const publicar = acao === 'publicar' ? pedidoDePublicacao(el, id) : null; // as it was chosen when he clicked
    if (['aprovar', 'publicar'].includes(acao) && ehCarrossel(v) && !direto && !await podeAprovar(v, btn.textContent, quem)) return;
    // The change that failed is hers: back in the field of its script, before the script itself is back, unless something newer is there.
    if (acao === 'desistir-dos-angulos' && v.revisao) { const chave = rascunhoDoAngulo(v, v.refazerAngulo); if (!rascunho(chave).trim()) preencherRascunho(chave, v.revisao); }
    if (EVENTOS[acao]) await evento({ tipo: EVENTOS[acao], ...(naHora && { agora: true }) });
    else if (acao === 'painel') { const { url } = await api.post(base + '/painel'); abrirModal(url, id, quem); }
    else if (acao === 'refazer-imagens') await api.post(`/api/carrosseis/${encodeURIComponent(id)}/imagens`);
    else if (acao === 'desfazer-carrossel') await desfazerCarrossel(id);
    else if (acao === 'refazer-legendas') await api.post(`/api/carrosseis/${encodeURIComponent(id)}/legendas`);
    else if (acao === 'virar-tweet') { await perfilGuardado(); await api.post(`/api/carrosseis/${encodeURIComponent(id)}/visual`, { visual: 'tweet' }); }
    else if (acao === 'baixar-video') { const a = document.createElement('a'); a.href = `${base}/final.mp4`; a.download = ''; a.click(); return; }
    else if (acao === 'baixar-slides') { const a = document.createElement('a'); a.href = `/api/carrosseis/${encodeURIComponent(id)}/baixar.zip`; a.download = ''; a.click(); return; }
    else if (acao === 'recusar-carrossel') { await evento({ tipo: 'recusou-carrossel' }); avisar('Carrossel recusado. Ele está em Cancelados.', 'Desfazer', () => evento({ tipo: 'voltar-pra-edicao' }).then(() => window.ESC.lerEstado()).then(() => abrirSala('postagem', { item: id })).catch(e => avisar(e.message))); }
    else if (acao === 'descartar-carrossel') {
      if (!confirm('Descartar este carrossel?\n\nEle fica guardado em Cancelados e você pode voltar quando quiser.')) return;
      await evento({ tipo: 'recusou-carrossel' }); avisar('Carrossel descartado. Ele está em Cancelados.', 'Desfazer', () => evento({ tipo: 'voltar-pra-edicao' }).then(() => window.ESC.lerEstado()).then(() => ir.video(id)).catch(e => avisar(e.message)));
    }
    else if (acao === 'tirar-gravacao') { await api.post(base + '/tirar-gravacao', { gravacao: v.brutoNoComputador.id }); await window.ESC.lerEstado(); avisar(`“${comeco(v.tema || v.id)}” voltou a esperar a gravação.`, 'Ver', () => ir.video(id)); }
    else if (acao === 'montar-previa') await api.post(base + '/previa');
    else if (acao === 'revisar') {
      const campo = (btn.closest('.mudanca') || el).querySelector('[data-campo="revisao"]'), texto = campo.value.trim(); if (!texto) { campo.focus(); return avisar('Escreva o que mudar.', null, null, 'falta-escrever'); }
      await evento({ tipo: 'revisar', texto, ...doRoteiro }); tirarAvisoDe('falta-escrever');
    }
    else if (acao === 'aprovar') await evento({ tipo: 'aprovou', ...opcao, ...doRoteiro });
    else if (acao === 'aprovar-estilo') { await evento({ tipo: 'aprovou', comoEstilo: true, ...doRoteiro }); avisar('Roteiro aprovado. Ele virou modelo, na sala Roteiro.', 'Ver', () => abrirSala('roteiro', { chave: 'modelos' })); }
    else if (acao === 'trocar-angulo') { await evento({ tipo: 'trocou-angulo', angulo }); avisar(`Agora este vídeo usa ${roteiroNaFrase(angulo)}.`); }
    else if (acao === 'gravar-tambem') await gravarTambem(v, angulo);
    else if (acao === 'publicar') { if (!publicar.quando && !direto && !await publicarAgora(v, publicar.contas, quem)) return; if (!await aprovarPraPublicar({ tipo: 'aprovou', ...opcao, publicar }, evento, quem, id)) return; }
    else if (acao === 'postado') await jaPostei(v, evento);
    else if (acao === 'nao-postei') { const { etapa } = await evento({ tipo: 'nao-postei' }); await window.ESC.lerEstado(); abrirSala('postagem', { item: id }); avisar(etapa === 'aprovacao-pacote' ? 'O post voltou pra aprovação.' : 'O post voltou: falta você postar.'); }
    else if (acao === 'publiquei-no-tiktok') {
      const { conta } = btn.dataset; await evento({ tipo: 'publicou-no-tiktok', conta });
      avisar('Anotado: você publicou no TikTok.', 'Desfazer', () => evento({ tipo: 'publicou-no-tiktok', conta, nao: true }).then(() => window.ESC.lerEstado()).catch(e => avisar(e.message)));
    }
    else if (acao === 'nao-saiu') await naoSaiu(v, base, btn, quem);
    else if (acao === 'publicar-mesmo-assim') { if (!await publicarMesmoAssim(v, evento, quem)) return; }
    else if (acao === 'cancelar-agendamento') { if (!await cancelarAgendamento(v, base, quem)) return; }
    else if (acao === 'cancelar-edicao') {
      const c = ehCarrossel(v);
      if (!confirm(`${c ? 'Cancelar este carrossel?' : 'Cancelar a edição deste vídeo?'}\n\nA sala para na hora. O ${c ? 'carrossel' : 'vídeo'} fica guardado em Cancelados e você pode voltar quando quiser.`)) return;
      await evento({ tipo: 'cancelou-edicao' });
      avisar(c ? 'Carrossel cancelado. Ele está em Cancelados.' : 'Edição cancelada. O vídeo está em Cancelados.');
    }
    else if (acao === 'nao-quero-mais') {
      if (!confirm('Não quer mais este vídeo?\n\nEle fica guardado em Cancelados e você pode voltar quando quiser.')) return;
      await evento({ tipo: 'cancelou-edicao' }); avisar('Combinado. O vídeo está em Cancelados.', 'Desfazer', () => evento({ tipo: 'voltar-pra-edicao' }).then(() => window.ESC.lerEstado()).then(() => ir.video(id)).catch(e => avisar(e.message)));
    }
    else if (acao === 'tentar-rede') await evento({ tipo: 'republicar', conta: btn.dataset.conta, ...(naHora && { agora: true }) });
    else if (acao === 'postar-na-mao') await evento({ tipo: 'postar-na-mao', conta: btn.dataset.conta });
    else if (acao === 'abrir-conexoes') dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes', servico: btn.dataset.servico } }));
    else if (acao === 'pular-postagem') await evento({ tipo: 'pular', sala: 'postagem' });
    else if (acao === 'referencia') await evento({ tipo: 'escolheu-referencia', indice: Number(btn.dataset.indice) });
    else if (acao === 'sem-referencia') await evento({ tipo: 'escolheu-referencia', indice: null });
    else if (acao === 'pular-pesquisa') await evento({ tipo: 'pular', sala: 'pesquisa' });
    else if (acao === 'copiar') await copiarLegenda(btn, opcoesDaPostagem(v.postagem)[opcao.opcao ?? escolhidaDaPostagem(v.postagem)]);
    else if (acao === 'salvar-estilo') {
      const nome = await nomearEstilo(v, quem); if (nome === undefined) return;
      const e = await api.post(base + '/salvar-estilo', { nome });
      avisar(`Estilo “${comeco(e.nome)}” guardado. Dá pra usar nos próximos vídeos.`, 'Ver', () => ir.estilo(e.id));
    }
    else if (acao === 'editar-de-novo') {
      const pedido = await pedirOutraVersao(v, quem); if (!pedido) return;
      const nova = await api.post(base + '/editar-de-novo', pedido); esquecer(rascunhoDaVersao(id));
      await window.ESC.lerEstado(); abrirSala('edicao', { item: nova.id });
      avisar(vaiEsperar(nova, window.ESC.ultimoEstado) ? `Pedido guardado. Ele começa sozinho quando o seu computador puder trabalhar.${v.etapa === 'aprovacao-video' ? '' : ' A versão atual continua em Prontos.'}` : pedido.modo === 'ajuste' ? 'A Edição já está mudando. A versão atual continua em Prontos.' : 'Preparando a gravação de novo. Já já dá pra escolher outro formato e estilo.');
    }
    // Of several scripts, a request ends only its own draft; the choice of one ends them all.
    if (LIMPAM.includes(acao)) for (const chave of !varios ? ['revisao-' + id] : acao === 'revisar' ? [rascunhoDoAngulo(v, angulo)] : rascunhosDe(v)) esquecer(chave);
    if (acao === 'aprovar' && window.Notification?.permission === 'default') Notification.requestPermission();
    if (acao !== 'copiar') await window.ESC.lerEstado();
  } catch (e) { avisar(e.message); }
  finally { btn.disabled = false; cuidarDoFoco(); }
}

let modalId = null;
export function abrirModal(url, id, quem) { modalId = id; $('#modal iframe').src = url; $('#modal-aba').href = url; $('#modal').classList.add('aberto'); aoAbrir('modal', quem); }
export function fecharModal() {
  if (modalId) api.post(`/api/videos/${encodeURIComponent(modalId)}/fechar-painel`).catch(() => {}); // painel que não salvou é encerrado, o vídeo fica livre
  modalId = null; $('#modal').classList.remove('aberto'); $('#modal iframe').src = 'about:blank';
  aoFechar('modal');
}
// Esc does nothing here: the choices being made in the engine's panel would be lost. Only Fechar closes it.
registrarCamada({ id: 'modal', ordem: 50, el: () => $('#modal'), aberta: () => !!modalId, fechar: null });
// The choices arrived (or the video left that step): the window closes by itself.
export function conferirModal(estado) { if (modalId && estado.videos.find(v => v.id === modalId)?.etapa !== 'escolhas-edicao') fecharModal(); }
