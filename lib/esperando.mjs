// What is waiting for the student, and in which room: the one answer the column, the rooms and the scene share.
// Pure — no node:* imports, because the page (src/) bundles it too. `v` is a video (or carousel) as /api/estado sends it.
import { comeco } from './comeco.mjs';
import { ehCarrossel, envioQueSaiu, salaDaEtapa, semConfirmacao } from './ficha.mjs';
import { roteirosDe } from './angulos.mjs';
import { nomeDoMes } from './mes-da-estrategia.mjs';

const SALAS = ['pesquisa', 'roteiro', 'edicao', 'postagem', 'analise'];
// The steps that wait for the student (`agendado` and `aguardando-numeros` wait for the networks and for the clock, until something goes wrong with them).
const ESPERAS = ['escolha-referencia', 'aprovacao-roteiro', 'aguardando-gravacao', 'escolhas-edicao', 'aprovacao-video', 'esperando-estilo', 'aprovacao-pacote', 'pronto-pra-postar'];
// Only text: the short call of the column and of the room's badge.
export const CHAMADAS = {
  'escolha-referencia': 'Escolher referência', 'aprovacao-roteiro': 'Aprovar roteiro', 'aguardando-gravacao': 'Mandar gravação',
  'escolhas-edicao': 'Escolher estilo', 'aprovacao-video': 'Aprovar vídeo', 'esperando-estilo': 'Criar estilo',
  'aprovacao-pacote': 'Escolher legenda', 'pronto-pra-postar': 'Postar',
  // Not steps: a video with more than one script, the time to post that came, a carousel's only approval, what went wrong and what waits without being a video.
  'escolher-roteiro': 'Escolher roteiro', 'hora-de-postar': 'Hora de postar', 'aprovar-carrossel': 'Aprovar carrossel', 'ver-estilo': 'Ver estilo', 'aprovar-estilo': 'Aprovar estilo', 'aprendizado': 'Aprovar aprendizado',
  'rede-parada': 'Ligar a rede de novo',
  'ideias': 'Ver ideias', 'roteiros': 'Ver roteiros', 'resumo': 'Ler resumo', 'estrategia': 'Escolher do que falar', 'estrategia-pronta': 'Aprovar plano', 'erro': 'Resolver', 'nao-saiu': 'Não saiu', 'envio-anterior': 'No ar (envio anterior)', 'sem-confirmacao': 'Sem confirmação',
};

// ---- one video ----
// While the style is being drawn, the carousel that waits for it does not need the student.
export const estiloSaindo = (v, estado) => v.etapa === 'esperando-estilo' && !!estado?.estilosDeCarrossel?.desenhando && !estado.estilosDeCarrossel.praVer;
// Out of the approval for a while because of something asked on the final screen: it stays open there, with the slides as they are.
export const mudandoSlides = v => ehCarrossel(v) && ['roteiro', 'montando-carrossel'].includes(v.etapa) && !!(v.postagem || v.carrossel?.desfazer);
// Also of one that is not looked after from here anymore (`por`): she still has to post it there by hand.
export const temFalha = v => (['agendado', 'aguardando-numeros'].includes(v.etapa) || (v.etapa === 'concluido' && !!v.publicacao?.por)) && Object.values(v.publicacao?.contas || {}).some(c => c.status === 'falhou');
// Scheduled, with a network that Zernio holds because it was disconnected over there: that part only goes out after she connects it again. Not a failure.
export const redeParada = v => v.etapa === 'agendado' && Object.values(v.publicacao?.contas || {}).some(c => c.status === 'esperando' && c.parada);
// Back at the approval because nothing of it went out (no network took it, the sending failed): it still says so there, until it is approved again.
// The send that failed may be the very one that went out after all: then the last word is of `envioQueSaiu`, also after she said that she wants another.
export const naoSaiu = v => v.etapa === 'aprovacao-pacote' && !(v.envioAnterior?.saiu && !v.envioAnterior.nome && !v.envioAnterior.registro?.antes) && (!!v.publicacao?.erro || Object.values(v.publicacao?.contas || {}).some(c => c.status === 'falhou'));
// The day the student chose or, without one, the suggestion of the Postagem.
export const horaDePostar = v => v.dataPlanejada ?? v.postagem?.horario ?? null;
export const naHora = (v, agora = Date.now()) => v.etapa === 'pronto-pra-postar' && !envioQueSaiu(v) && !!horaDePostar(v) && Date.parse(horaDePostar(v)) <= agora;
export const decidirAprendizado = v => { const l = v.analise?.leituras?.at(-1); return !!l?.aprendizado && l.decisao === null; };
const paradoNaEspera = (v, estado) => ESPERAS.includes(v.etapa) && !v.trabalhando && !estiloSaindo(v, estado);
export const esperandoVoce = (v, estado) => paradoNaEspera(v, estado) || temFalha(v) || redeParada(v) || semConfirmacao(v);
export const esperaNaPostagem = v => !!(v.erro && (['postagem', 'publicando'].includes(v.etapa) || mudandoSlides(v))) || temFalha(v) || redeParada(v) || semConfirmacao(v)
  || (!v.erro && !v.trabalhando && ['aprovacao-pacote', 'pronto-pra-postar'].includes(v.etapa));

// What the Edição is really doing now, the edit of a video before its preview and before a carousel (they have queues of their own).
export const fazendoNaEdicao = videos => { const ordem = v => (ehCarrossel(v) ? 2 : v.etapa === 'aprovacao-video' ? 1 : 0);
  return videos.filter(v => salaDaEtapa(v.etapa) === 'edicao' && v.trabalhando && !v.naFila && !v.esperandoComputador && !v.erro).sort((a, b) => ordem(a) - ordem(b)); };

// Is the room at work now? Also while something else waits for the person there, or went wrong. `sala`: one of salasComoEstao.
export const trabalhaAgora = ({ videos }, sala) => !!sala.trabalhando
  || videos.some(v => v.trabalhando && !v.naFila && !v.esperandoComputador && !v.erro && salaDaEtapa(v.etapa) === sala.chave);

// The rooms at work with nothing of their own among `videos` (what the column already shows as being worked on): a search, new scripts, a style.
export const salasSemVideo = (salas, videos) => salas.filter(s => s.estado === 'trabalhando' && !videos.some(v => [salaDaEtapa(v.etapa), salaDoVideo(v)].includes(s.chave)));

// Whose may a recording left on the page be? The ones that wait for it and, `escrevendo`, the ones that will as soon as their other scripts are there.
export const esperamGravacao = videos => videos.filter(v => (v.etapa === 'aguardando-gravacao' && !v.trabalhando && !v.erro) || (v.etapa === 'roteiro' && v.angulosDe === 'aguardando-gravacao')).map(v => ({ ...v, escrevendo: v.etapa === 'roteiro' })).sort((a, b) => a.escrevendo - b.escrevendo);

// The room that opens for this video; null when it is finished and nothing about it waits.
export function salaDoVideo(v) {
  if (v.etapa === 'cancelado') return 'edicao';
  if (v.etapa === 'aguardando-gravacao') return 'roteiro';
  if (mudandoSlides(v) || temFalha(v)) return 'postagem';
  const sala = salaDaEtapa(v.etapa);
  return SALAS.includes(sala) ? sala : decidirAprendizado(v) ? 'analise' : null;
}
// What the student has to do with this video; null when it does not wait for them.
export function chamadaDo(v, estado) {
  if (!v.erro && !esperandoVoce(v, estado)) return null;
  if (v.erro || temFalha(v)) return CHAMADAS.erro;
  if (envioQueSaiu(v)) return CHAMADAS['envio-anterior']; if (naoSaiu(v)) return CHAMADAS['nao-saiu']; if (redeParada(v)) return CHAMADAS['rede-parada']; if (semConfirmacao(v)) return CHAMADAS['sem-confirmacao'];
  if (v.etapa === 'aprovacao-pacote' && ehCarrossel(v)) return CHAMADAS['aprovar-carrossel'];
  if (v.etapa === 'aprovacao-roteiro' && roteirosDe(v).length > 1) return CHAMADAS['escolher-roteiro'];
  if (naHora(v)) return CHAMADAS['hora-de-postar'];
  if (v.etapa === 'esperando-estilo' && estado?.estilosDeCarrossel?.total) return CHAMADAS['ver-estilo']; // it was drawn already
  return CHAMADAS[v.etapa];
}
function itensDoVideo(v, estado) {
  const item = (chave, sala, falta, erro = false) => ({ chave: `${chave}:${v.id}`, sala, item: v.id, nome: v.tema || v.id, tipo: ehCarrossel(v) ? 'Carrossel' : 'Vídeo', falta, erro, quantos: 1 });
  const sala = salaDoVideo(v), itens = [];
  const falta = sala && chamadaDo(v, estado); if (falta) itens.push(item('video', sala, falta, !!v.erro || temFalha(v) || naoSaiu(v)));
  // The lesson is apart: the same video may also wait for something else, in another room.
  if (decidirAprendizado(v)) itens.push(item('aprendizado', 'analise', CHAMADAS.aprendizado));
  return itens;
}

// ---- the student's computer, when the editing runs there (`computador` of the state: lib/computador.mjs) ----
// 'pronto' (it is on and may work), or why it is not: 'ligar' (none is linked), 'atualizar' (it has an older version), 'oficina' (the Oficina has) or 'abrir' (it is off).
export const comoEstaOComputador = c => (!c.ligado ? 'ligar' : c.atualizar ? (c.atualizar === 'oficina' ? 'oficina' : 'atualizar') : c.online ? 'pronto' : 'abrir');
// What only the student can put right there, or null. Off with nothing to do is how a computer spends most of the day.
export function faltaNoComputador({ computador: c, videos }) {
  if (!c) return null; const como = comoEstaOComputador(c); if (como !== 'pronto' && como !== 'abrir') return como;
  return c.semEspaco ? 'espaco' : como === 'abrir' && videos.some(v => v.esperandoComputador) ? 'abrir' : null;
}
const NO_COMPUTADOR = { ligar: 'Ligar o seu computador', atualizar: 'Atualizar o seu computador', oficina: 'Atualizar a Oficina', espaco: 'Liberar espaço na Oficina', abrir: 'Abrir a edição' };

// ---- everything ----
// The login of Zernio is over: nothing is lost, but nothing goes on there until she signs in again.
export const loginAcabou = estado => !!estado?.conexoes?.zernio && estado.avisos?.zernio === 'reconectar';
export const resumoNovo = (estado, resumoVisto = null) => !!estado.resumo && estado.resumo !== resumoVisto;
const quantos = (n, um, varios) => (n === 1 ? um : `${n} ${varios}`);
// What waits without being a video: one item for each kind of thing, and `quantos` says how many there are.
function itensSemVideo(estado, resumoVisto) {
  const { ideias, estilos, estilosDeCarrossel: slides } = estado, itens = [];
  const por = (n, chave, sala, nome, falta, erro = false) => { if (n) itens.push({ chave, sala, item: null, nome, tipo: null, falta, erro, quantos: n }); };
  const ideiasNovas = ideias?.novas?.pesquisa, roteirosNovos = ideias?.novas?.roteiro, pedidos = ideias?.erros, quebradas = ideias?.ideiasComErro;
  por(pedidos?.pesquisa, 'erro-pesquisa', 'pesquisa', quantos(pedidos?.pesquisa, 'Pesquisa de ideias', 'pesquisas de ideias'), CHAMADAS.erro, true);
  por(quebradas?.pesquisa, 'erro-ideias', 'pesquisa', quantos(quebradas?.pesquisa, '1 ideia que deu errado', 'ideias que deram errado'), CHAMADAS.erro, true);
  por(ideiasNovas, 'ideias', 'pesquisa', quantos(ideiasNovas, '1 ideia nova', 'ideias novas'), CHAMADAS.ideias);
  por(pedidos?.roteiro, 'erro-pedidos-de-roteiro', 'roteiro', quantos(pedidos?.roteiro, 'Pedido de roteiros', 'pedidos de roteiros'), CHAMADAS.erro, true);
  por(quebradas?.roteiro, 'erro-roteiros', 'roteiro', quantos(quebradas?.roteiro, '1 roteiro que deu errado', 'roteiros que deram errado'), CHAMADAS.erro, true);
  por(roteirosNovos, 'roteiros', 'roteiro', quantos(roteirosNovos, '1 roteiro novo', 'roteiros novos'), CHAMADAS.roteiros);
  por(estilos?.comErro, 'erro-estilo', 'edicao', quantos(estilos?.comErro, 'Estilo de vídeo', 'estilos de vídeo'), CHAMADAS.erro, true);
  por(slides?.comErro, 'erro-estilo-de-carrossel', 'edicao', quantos(slides?.comErro, 'Estilo de carrossel', 'estilos de carrossel'), CHAMADAS.erro, true);
  por(slides?.praVer, 'estilo-de-carrossel', 'edicao', quantos(slides?.praVer, 'Estilo de carrossel', 'estilos de carrossel'), CHAMADAS['aprovar-estilo']);
  por(resumoNovo(estado, resumoVisto) ? 1 : 0, 'resumo', 'analise', 'Resumo da semana', CHAMADAS.resumo);
  // The boss is not a room ('chefe'): these come last and are in no room's count.
  const { convite, pronta, erro, mes } = estado.estrategia || {}, noComputador = faltaNoComputador(estado);
  if (noComputador) por(1, 'computador', 'chefe', 'Edição no seu computador', NO_COMPUTADOR[noComputador]);
  if (loginAcabou(estado)) por(1, 'login-do-zernio', 'chefe', 'Publicar e ler números', 'Entre de novo no Zernio', true);
  if (convite) por(1, 'estrategia', 'chefe', `Vamos alinhar ${nomeDoMes(convite)}?`, CHAMADAS.estrategia);
  if (pronta) por(1, 'estrategia-pronta', 'chefe', `Plano de ${nomeDoMes(mes)}`, CHAMADAS['estrategia-pronta']);
  if (erro) por(1, 'erro-estrategia', 'chefe', 'Plano do mês', CHAMADAS.erro, true);
  return itens;
}
// Videos first, from the oldest to the newest. `resumoVisto`: the week of the summary already opened on this computer.
export function itensEsperando(estado, { resumoVisto = null } = {}) {
  const videos = [...estado.videos].sort((a, b) => a.criadaEm - b.criadaEm);
  return [...videos.flatMap(v => itensDoVideo(v, estado)), ...itensSemVideo(estado, resumoVisto)];
}
// Three new ideas are one line in the column and count as three in the room.
export function contarPorSala(itens) {
  const contas = Object.fromEntries(SALAS.map(s => [s, 0]));
  for (const i of itens) if (SALAS.includes(i.sala)) contas[i.sala] += i.quantos;
  return contas;
}
// The rooms the way the scene, the badges and the window show them. What waits for the student comes from the list above and, with nothing
// of it in the room, stays what the room does by itself (`fazendo`, lib/resumo.mjs). The first of the list gives the state and the name.
export function salasComoEstao(estado, itens) {
  const onde = v => (v.etapa === 'cancelado' ? null : v.trabalhando && SALAS.includes(salaDaEtapa(v.etapa)) ? salaDaEtapa(v.etapa) : salaDoVideo(v));
  return estado.salas.map(({ fazendo, ...s }) => {
    if (!fazendo) return s; // a room that is not open yet
    const [i] = itens.filter(x => x.sala === s.chave), fila = estado.videos.filter(v => onde(v) === s.chave).length;
    const trabalhando = fazendo.estado === 'trabalhando';
    if (!i || fazendo.estado === 'problema') return { ...s, ...fazendo, trabalhando, fila };
    const mais = contarPorSala(itens)[s.chave] - i.quantos;
    return { ...s, trabalhando, estado: i.erro ? 'problema' : 'esperando', falta: i.falta, texto: comeco(i.nome) + (mais ? ` e mais ${mais}` : ''), fila };
  });
}
