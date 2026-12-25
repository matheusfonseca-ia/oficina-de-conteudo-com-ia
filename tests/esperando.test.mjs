import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CHAMADAS, contarPorSala, esperamGravacao, esperandoVoce, fazendoNaEdicao, itensEsperando, naHora, salaDoVideo, salasComoEstao, salasSemVideo } from '../lib/esperando.mjs';
import { ETAPAS, criarCarrossel, criarFicha } from '../lib/ficha.mjs';

const video = (etapa, extra = {}) => ({ ...criarFicha({ id: etapa, porta: 'ideia', tema: `Tema ${etapa}`, agora: 1 }), etapa, ...extra });
const carrossel = (etapa, extra = {}) => ({ ...criarCarrossel({ id: `c-${etapa}`, tema: 'Slides', agora: 1 }), etapa, ...extra });
const estado = (videos = [], extra = {}) => ({ videos, resumo: null, ideias: { novas: { pesquisa: 0, roteiro: 0 }, erros: { pesquisa: 0, roteiro: 0 }, ideiasComErro: { pesquisa: 0, roteiro: 0 } }, estilos: { comErro: 0 }, estilosDeCarrossel: { total: 0, desenhando: 0, praVer: 0, comErro: 0 }, ...extra });
const erro = { sala: 'x', mensagem: 'Não deu', em: 1 }, falhou = { contas: { a: { status: 'publicado' }, b: { status: 'falhou' } } };
const licao = (decisao = null) => ({ proxima: null, leituras: [{ marco: '48h', aprendizado: 'Gancho com número', decisao }] });
const linhas = itens => itens.map(i => [i.sala, i.item, i.falta]);

const SALAS = { 'pesquisa': 'pesquisa', 'escolha-referencia': 'pesquisa', 'roteiro': 'roteiro', 'aprovacao-roteiro': 'roteiro', 'aguardando-gravacao': 'roteiro',
  'bruto-recebido': 'edicao', 'escolhas-edicao': 'edicao', 'editando': 'edicao', 'aprovacao-video': 'edicao', 'esperando-estilo': 'edicao', 'montando-carrossel': 'edicao', 'exportando': 'edicao', 'cancelado': 'edicao',
  'postagem': 'postagem', 'aprovacao-pacote': 'postagem', 'pronto-pra-postar': 'postagem', 'publicando': 'postagem', 'agendado': 'postagem', 'aguardando-numeros': 'analise', 'analise': 'analise', 'concluido': null };
const FALTA = { 'escolha-referencia': 'Escolher referência', 'aprovacao-roteiro': 'Aprovar roteiro', 'aguardando-gravacao': 'Mandar gravação', 'escolhas-edicao': 'Escolher estilo', 'aprovacao-video': 'Aprovar vídeo', 'esperando-estilo': 'Criar estilo', 'aprovacao-pacote': 'Escolher legenda', 'pronto-pra-postar': 'Postar' };

test('cada etapa cai na sala dela, e só as que esperam a pessoa entram na lista', () => {
  assert.deepEqual(Object.keys(SALAS).sort(), Object.keys(ETAPAS).sort());
  for (const etapa of Object.keys(ETAPAS)) {
    const v = video(etapa); assert.equal(salaDoVideo(v), SALAS[etapa], etapa);
    assert.deepEqual(linhas(itensEsperando(estado([v]))), FALTA[etapa] ? [[SALAS[etapa], etapa, FALTA[etapa]]] : [], etapa);
    if (FALTA[etapa]) assert.equal(CHAMADAS[etapa], FALTA[etapa]);
  }
});

test('com mais de um roteiro, falta escolher; com um, aprovar', () => {
  const r = gancho => ({ gancho, desenvolvimento: ['b'] }), falta = mais => itensEsperando(estado([video('aprovacao-roteiro', mais)]))[0].falta;
  assert.equal(falta({ roteiro: null, roteiros: [{ angulo: 'historia', roteiro: r('a') }, { angulo: 'erro', roteiro: r('b') }] }), 'Escolher roteiro');
  for (const mais of [{ roteiro: r('a') }, { roteiro: null, roteiros: [{ angulo: 'historia', roteiro: r('a') }] }]) assert.equal(falta(mais), 'Aprovar roteiro');
});

test('o item diz o nome, o tipo e o que falta; carrossel aprova o carrossel', () => {
  const [v, c, s] = itensEsperando(estado([video('aprovacao-video'), carrossel('aprovacao-pacote', { criadaEm: 2 }), video('escolhas-edicao', { tema: null, criadaEm: 3 })]));
  assert.deepEqual(v, { chave: 'video:aprovacao-video', sala: 'edicao', item: 'aprovacao-video', nome: 'Tema aprovacao-video', tipo: 'Vídeo', falta: 'Aprovar vídeo', erro: false, quantos: 1 });
  assert.deepEqual([c.sala, c.item, c.tipo, c.falta], ['postagem', 'c-aprovacao-pacote', 'Carrossel', 'Aprovar carrossel']);
  assert.equal(s.nome, 'escolhas-edicao'); // still without a name: the id, as on the cards
});

test('trabalhando ou na fila não chama a pessoa', () => {
  for (const etapa of Object.keys(FALTA)) assert.deepEqual(itensEsperando(estado([video(etapa, { trabalhando: true }), video(etapa, { trabalhando: true, naFila: true })])), [], etapa);
});

test('erro entra uma vez só, na sala onde o conteúdo parou', () => {
  for (const [etapa, { tipo }] of Object.entries(ETAPAS)) if (tipo === 'trabalho') {
    const [i, ...resto] = itensEsperando(estado([video(etapa, { erro })]));
    assert.deepEqual([i.sala, i.item, i.falta, i.erro, resto.length], [SALAS[etapa], etapa, 'Resolver', true, 0], etapa);
  }
  assert.equal(itensEsperando(estado([video('concluido', { erro })])).length, 0); // no room to open
});

test('carrossel mudando os slides continua na Postagem, onde a tela dele ficou aberta', () => {
  for (const etapa of ['roteiro', 'montando-carrossel']) for (const extra of [{ postagem: { legenda: 'x' } }, { carrossel: { desfazer: true } }]) {
    assert.equal(salaDoVideo(carrossel(etapa, extra)), 'postagem');
    assert.deepEqual(linhas(itensEsperando(estado([carrossel(etapa, { ...extra, erro })]))), [['postagem', `c-${etapa}`, 'Resolver']]);
  }
  assert.equal(salaDoVideo(carrossel('roteiro')), 'roteiro'); assert.equal(salaDoVideo(carrossel('montando-carrossel')), 'edicao');
});

test('rede que falhou espera na Postagem; aprendizado por decidir, na Análise', () => {
  for (const etapa of ['agendado', 'aguardando-numeros']) {
    const v = video(etapa, { publicacao: falhou }); assert.equal(salaDoVideo(v), 'postagem');
    const itens = itensEsperando(estado([v])); assert.deepEqual(linhas(itens), [['postagem', etapa, 'Resolver']]); assert.equal(itens[0].erro, true);
  }
  assert.deepEqual(itensEsperando(estado([video('concluido', { publicacao: falhou })])), []);
  const v = video('concluido', { analise: licao() }); assert.equal(salaDoVideo(v), 'analise');
  assert.deepEqual(linhas(itensEsperando(estado([v]))), [['analise', 'concluido', 'Aprovar aprendizado']]);
  for (const d of ['aprovado', 'recusado', undefined]) assert.deepEqual(itensEsperando(estado([video('concluido', { analise: { leituras: [{ aprendizado: 'x', decisao: d }] } })])), []);
  // Two things of the same video: each one in its room, or with its own key when the room is the same.
  const dois = itensEsperando(estado([video('aguardando-numeros', { publicacao: falhou, analise: licao() })])); assert.deepEqual(dois.map(i => i.sala), ['postagem', 'analise']);
  const juntos = itensEsperando(estado([video('analise', { erro, analise: licao() })])); assert.deepEqual(juntos.map(i => i.sala), ['analise', 'analise']); assert.equal(new Set(juntos.map(i => i.chave)).size, 2);
  assert.equal(salaDoVideo(video('publicando', { analise: licao() })), 'postagem'); // one more network being sent: the lesson does not take it out of there
});

test('o post que nenhuma rede aceitou diz "Não saiu", e é um problema da Postagem', () => {
  for (const v of [video('aprovacao-pacote', { publicacao: { erro: 'O Post for Me não conseguiu postar: x', contas: { a: { status: 'falhou' } } } }), carrossel('aprovacao-pacote', { publicacao: { erro: 'A hora marcada já passou. Escolha outra.', contas: {} } })]) { const [i] = itensEsperando(estado([v])); assert.deepEqual([i.sala, i.falta, i.erro], ['postagem', 'Não saiu', true]); }
  assert.equal(itensEsperando(estado([video('aprovacao-pacote', { publicacao: { erro: null, contas: {} } })]))[0].falta, 'Escolher legenda');
});

test('agendado sem confirmação espera na Postagem; com menos de uma hora, não', () => {
  const v = min => itensEsperando(estado([video('agendado', { publicacao: { pedido: { contas: [], quando: new Date(Date.now() - min * 60_000).toISOString() }, contas: { a: { status: 'esperando', postId: 'p' } }, postIds: ['p'] } })]));
  assert.deepEqual(linhas(v(61)), [['postagem', 'agendado', 'Sem confirmação']]); assert.deepEqual(v(50), []);
});

test('estilo de carrossel: sendo desenhado não chama; pronto pra ver ou com erro, chama', () => {
  const com = estilosDeCarrossel => itensEsperando(estado([carrossel('esperando-estilo')], { estilosDeCarrossel })), c = 'c-esperando-estilo';
  assert.deepEqual(linhas(com({ total: 0, desenhando: 0, praVer: 0, comErro: 0 })), [['edicao', c, 'Criar estilo']]);
  assert.deepEqual(com({ total: 1, desenhando: 1, praVer: 0, comErro: 0 }), []);
  assert.deepEqual(linhas(com({ total: 1, desenhando: 0, praVer: 1, comErro: 0 })), [['edicao', c, 'Ver estilo'], ['edicao', null, 'Aprovar estilo']]);
  assert.deepEqual(linhas(com({ total: 1, desenhando: 0, praVer: 0, comErro: 1 })), [['edicao', c, 'Ver estilo'], ['edicao', null, 'Resolver']]);
});

test('o que espera sem ser um vídeo entra sem item, cada um com a sua chave', () => {
  const tudo = estado([], { resumo: '2026-12-21', ideias: { novas: { pesquisa: 3, roteiro: 1 }, erros: { pesquisa: 2, roteiro: 1 }, ideiasComErro: { pesquisa: 1, roteiro: 2 } }, estilos: { comErro: 1 }, estilosDeCarrossel: { total: 3, desenhando: 0, praVer: 2, comErro: 1 } });
  const itens = itensEsperando(tudo);
  assert.deepEqual(itens.map(i => [i.sala, i.nome, i.falta, i.erro, i.quantos]), [
    ['pesquisa', '2 pesquisas de ideias', 'Resolver', true, 2], ['pesquisa', '1 ideia que deu errado', 'Resolver', true, 1], ['pesquisa', '3 ideias novas', 'Ver ideias', false, 3],
    ['roteiro', 'Pedido de roteiros', 'Resolver', true, 1], ['roteiro', '2 roteiros que deram errado', 'Resolver', true, 2], ['roteiro', '1 roteiro novo', 'Ver roteiros', false, 1],
    ['edicao', 'Estilo de vídeo', 'Resolver', true, 1], ['edicao', 'Estilo de carrossel', 'Resolver', true, 1], ['edicao', '2 estilos de carrossel', 'Aprovar estilo', false, 2],
    ['analise', 'Resumo da semana', 'Ler resumo', false, 1]]);
  for (const i of itens) assert.deepEqual([i.item, i.tipo], [null, null]);
  assert.equal(new Set(itens.map(i => i.chave)).size, itens.length);
  const semResumo = itensEsperando(tudo, { resumoVisto: '2026-12-21' }); assert.equal(semResumo.length, itens.length - 1); assert.equal(itensEsperando(tudo, { resumoVisto: '2026-12-14' }).length, itens.length);
  assert.deepEqual(itensEsperando({ videos: [] }), []);
});

test('vídeos primeiro, do mais antigo pro mais novo, sem mexer na ordem do estado', () => {
  const e = estado([video('aprovacao-video', { id: 'novo', criadaEm: 30 }), video('pronto-pra-postar', { id: 'meio', criadaEm: 20 }), video('aprovacao-roteiro', { id: 'velho', criadaEm: 10 })], { ideias: { novas: { pesquisa: 1, roteiro: 0 } } });
  assert.deepEqual(itensEsperando(e).map(i => i.item), ['velho', 'meio', 'novo', null]); assert.deepEqual(e.videos.map(v => v.id), ['novo', 'meio', 'velho']);
});

test('a soma por sala bate com as contas que as abas mostravam', () => {
  const e = estado([video('aprovacao-roteiro'), video('editando', { trabalhando: true }), video('editando', { id: 'e1', erro }), video('escolhas-edicao'), video('aprovacao-video'), carrossel('esperando-estilo'), video('postagem', { erro }), video('publicando', { erro }),
    video('aprovacao-pacote'), carrossel('aprovacao-pacote'), video('pronto-pra-postar'), video('agendado', { publicacao: falhou }), video('aguardando-numeros', { analise: licao() }), video('concluido', { analise: licao('aprovado') }), video('cancelado')],
  { resumo: '2026-12-21', ideias: { novas: { pesquisa: 3, roteiro: 2 } }, estilos: { comErro: 2 }, estilosDeCarrossel: { total: 2, desenhando: 0, praVer: 1, comErro: 1 } });
  // Ideias 3; Roteiros 2 (+ the script to approve, which only Conteúdos counted); Edição 4 + 2 + 2; Postagem 6; Análise 1 + the summary.
  assert.deepEqual(contarPorSala(itensEsperando(e)), { pesquisa: 3, roteiro: 2 + 1, edicao: 4 + 2 + 2, postagem: 6, analise: 2 });
  assert.deepEqual(contarPorSala([]), { pesquisa: 0, roteiro: 0, edicao: 0, postagem: 0, analise: 0 });
});

test('o que a Edição faz agora: só o que está mesmo andando nela, a edição do vídeo primeiro', () => {
  const andando = { trabalhando: true }, ids = videos => fazendoNaEdicao(videos).map(v => v.id);
  assert.deepEqual(ids([carrossel('montando-carrossel', andando), video('aprovacao-video', andando), video('editando', andando), video('bruto-recebido', { ...andando, naFila: true }), video('escolhas-edicao'), video('postagem', andando), video('exportando', { erro })]),
    ['editando', 'aprovacao-video', 'c-montando-carrossel']);
  assert.deepEqual(ids([]), []);
});

test('texto curto novo em CHAMADAS não faz uma etapa esperar', t => {
  t.after(() => { delete CHAMADAS.editando; }); CHAMADAS.editando = 'Acompanhar';
  assert.deepEqual(itensEsperando(estado([video('editando')])), []); assert.equal(esperandoVoce(video('editando'), estado()), false);
});

test('o chefe espera por último, sem ser uma sala: não entra em conta nenhuma nem quebra as placas', () => {
  const com = (estrategia, videos = []) => ({ ...estado(videos, { estrategia: { rev: 'x', mes: '2027-01', convite: null, pronta: false, erro: false, pensando: false, ...estrategia } }), salas: [{ chave: 'roteiro', fazendo: { estado: 'ocioso', texto: 'Nada' } }] });
  const chefe = e => itensEsperando(e).filter(i => i.sala === 'chefe').map(({ chave, item, nome, tipo, falta, erro, quantos }) => [chave, item, nome, tipo, falta, erro, quantos]);
  assert.deepEqual(chefe(com({ convite: '2027-01' })), [['estrategia', null, 'Vamos alinhar janeiro?', null, 'Escolher do que falar', false, 1]]); assert.deepEqual(chefe(com({ pronta: true })), [['estrategia-pronta', null, 'Plano de janeiro', null, 'Aprovar plano', false, 1]]);
  assert.deepEqual(chefe(com({ erro: true })), [['erro-estrategia', null, 'Plano do mês', null, 'Resolver', true, 1]]); assert.deepEqual(chefe(com({ pensando: true })), []); assert.deepEqual(chefe(com({})), []); assert.deepEqual(chefe(estado()), []);
  const e = com({ convite: '2027-01' }, [video('aprovacao-roteiro')]), itens = itensEsperando(e); assert.deepEqual(itens.map(i => i.sala), ['roteiro', 'chefe']); assert.deepEqual(contarPorSala(itens), { pesquisa: 0, roteiro: 1, edicao: 0, postagem: 0, analise: 0 });
  assert.deepEqual(salasComoEstao(e, itens).map(s => [s.estado, s.texto]), [['esperando', 'Tema aprovacao-roteiro']]); assert.deepEqual(salasComoEstao({ ...e, videos: [] }, itens.slice(1)).map(s => s.estado), ['ocioso']);
});

test('a página pode importar: nada de node:* nem de tela', () => {
  const codigo = fs.readFileSync(new URL('../lib/esperando.mjs', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''); assert.doesNotMatch(codigo, /node:|window|document|localStorage/);
});

test('uma sala trabalhando sem nenhum vídeo dela na lista tem a própria linha', () => {
  const sala = (chave, estado = 'trabalhando') => ({ chave, estado }), quais = (salas, ...videos) => salasSemVideo(salas, videos).map(s => s.chave).join();
  assert.equal(quais([sala('pesquisa'), sala('roteiro'), sala('edicao', 'ocioso'), sala('postagem', 'esperando')]), 'pesquisa,roteiro');
  assert.equal(quais([sala('pesquisa'), sala('edicao')], video('editando')), 'pesquisa');
  // A carousel whose slides are being changed opens in the Postagem, and it is still what the other room is doing.
  assert.equal(quais([sala('roteiro'), sala('edicao')], carrossel('montando-carrossel', { postagem: { legenda: 'x' } })), 'roteiro');
});

test('Hora de postar: vale o dia que a pessoa marcou e, sem ele, o da sugestão', () => {
  const daqui = h => new Date(Date.now() + h * 3600e3).toISOString(), v = (dataPlanejada, horario, etapa = 'pronto-pra-postar') => naHora(video(etapa, { dataPlanejada, postagem: horario && { horario } }));
  assert.equal(v(daqui(-1), daqui(5)), true); assert.equal(v(daqui(5), daqui(-1)), false, 'remarcado pra depois, não chama antes'); assert.equal(v(null, daqui(-1)), true); assert.equal(v(undefined, daqui(-1)), true, 'ficha de antes');
  assert.equal(v(daqui(-1), null), true); assert.equal(v(null, null), false); assert.equal(v(daqui(-1), daqui(-1), 'aprovacao-pacote'), false);
  assert.equal(itensEsperando(estado([video('pronto-pra-postar', { dataPlanejada: daqui(-1), postagem: { horario: daqui(5) } })]))[0].falta, 'Hora de postar');
});

test('uma gravação solta também pode ser de quem está escrevendo outros ângulos, que ainda não recebe', () => {
  const v = (id, etapa, mais = {}) => ({ ...criarFicha({ id, porta: 'ideia', tema: id, agora: 1 }), etapa, trabalhando: false, ...mais }), erro = { sala: 'roteiro', mensagem: 'x', em: 1 };
  const videos = [v('grava', 'aguardando-gravacao'), v('outros', 'roteiro', { angulosDe: 'aguardando-gravacao', trabalhando: true }), v('parou', 'roteiro', { angulosDe: 'aguardando-gravacao', erro }), v('escolhia', 'roteiro', { angulosDe: 'aprovacao-roteiro' }), v('primeira', 'roteiro'), v('aprova', 'aprovacao-roteiro')];
  assert.deepEqual(esperamGravacao(videos).map(x => [x.id, x.escrevendo]), [['grava', false], ['outros', true], ['parou', true]]);
});
