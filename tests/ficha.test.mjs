import test from 'node:test';
import assert from 'node:assert/strict';
import { criarCarrossel, criarFicha, aplicar, ETAPAS, largado, podeLargar, textoDaEtapa, SEQUENCIA, ETAPAS_POR_EVENTO, textoDaEspera, salaDaEtapa, emTrabalho, atualizarFicha, MARGEM_CANCELAR_MS, podeCancelar, podeVoltarPraAprovacao, fichaDaIdeia, fichaIrma, fichaRefeita, outrosAngulos, separarVersao, lerData } from '../lib/ficha.mjs';

const ETAPA1 = ['pesquisa', 'roteiro', 'analise'];
const novo = (extra = {}) => criarFicha({ id: 'v1', porta: 'bruto', bruto: 'bruto.mp4', pular: ETAPA1, agora: 1, ...extra });

test('every etapa in SEQUENCIA has metadata and a sala', () => {
  for (const e of SEQUENCIA) { assert.ok(ETAPAS[e], e); assert.ok(salaDaEtapa(e)); }
});

test('porta bruto starts at bruto-recebido (trabalho da edição)', () => {
  const f = novo();
  assert.equal(f.etapa, 'bruto-recebido');
  assert.equal(salaDaEtapa(f.etapa), 'edicao');
  assert.ok(emTrabalho(f));
});

test('porta ideia with pesquisa and roteiro skipped waits for the recording', () => {
  const f = criarFicha({ id: 'v2', porta: 'ideia', tema: 'IA no varejo', pular: ETAPA1, agora: 1 });
  assert.equal(f.etapa, 'aguardando-gravacao');
  assert.equal(aplicar(f, { tipo: 'bruto', arquivo: 'bruto.mov' }).etapa, 'bruto-recebido');
});

test('porta ideia with everything active starts at pesquisa', () => {
  assert.equal(criarFicha({ id: 'v3', porta: 'ideia', tema: 't', agora: 1 }).etapa, 'pesquisa');
});

test('full etapa-1 path: bruto → … → pronto-pra-postar → publicado → concluido', () => {
  let f = novo();
  f = aplicar(f, { tipo: 'concluiu' });                       assert.equal(f.etapa, 'escolhas-edicao');
  f = aplicar(f, { tipo: 'escolhas-prontas' });               assert.equal(f.etapa, 'editando');
  f = aplicar(f, { tipo: 'concluiu', dados: { sessao: 'S9' } });
  assert.equal(f.etapa, 'aprovacao-video'); assert.equal(f.edicao.sessao, 'S9');
  f = aplicar(f, { tipo: 'aprovou' });                        assert.equal(f.etapa, 'exportando');
  f = aplicar(f, { tipo: 'concluiu' });                       assert.equal(f.etapa, 'postagem');
  const post = { legenda: 'oi', hashtags: ['#a'], horario: '2026-11-06T18:00:00-03:00' };
  f = aplicar(f, { tipo: 'concluiu', dados: { postagem: post } });
  assert.equal(f.etapa, 'aprovacao-pacote'); assert.deepEqual(f.postagem, post);
  f = aplicar(f, { tipo: 'aprovou' });                        assert.equal(f.etapa, 'pronto-pra-postar');
  f = aplicar(f, { tipo: 'postado' });                        assert.equal(f.etapa, 'concluido'); // análise pulada
  assert.equal(ETAPAS[f.etapa].tipo, 'fim');
});

test('revisar on aprovacao-video goes back to editando and keeps the text', () => {
  let f = { ...novo(), etapa: 'aprovacao-video' };
  f = aplicar(f, { tipo: 'revisar', texto: 'legenda maior' });
  assert.equal(f.etapa, 'editando'); assert.equal(f.revisao, 'legenda maior');
  f = aplicar(f, { tipo: 'concluiu', dados: {} });
  assert.equal(f.revisao, null);
});

test('revisar on aprovacao-pacote goes back to postagem', () => {
  const f = aplicar({ ...novo(), etapa: 'aprovacao-pacote' }, { tipo: 'revisar', texto: 'legenda mais curta' });
  assert.equal(f.etapa, 'postagem'); assert.equal(f.revisao, 'legenda mais curta');
});

test('falhou keeps the etapa and records the error; tentar-de-novo clears it', () => {
  let f = aplicar(novo(), { tipo: 'falhou', mensagem: 'Falta o FFmpeg' }, 5);
  assert.equal(f.etapa, 'bruto-recebido');
  assert.deepEqual(f.erro, { sala: 'edicao', mensagem: 'Falta o FFmpeg', em: 5 });
  assert.equal(emTrabalho(f), false); // a ficha com erro não volta pra fila sozinha
  f = aplicar(f, { tipo: 'tentar-de-novo' });
  assert.equal(f.erro, null); assert.ok(emTrabalho(f));
});

test('pular postagem after export ends the ficha', () => {
  let f = { ...novo(), etapa: 'exportando' };
  f = aplicar(f, { tipo: 'pular', sala: 'postagem' });
  f = aplicar(f, { tipo: 'concluiu' });
  assert.equal(f.etapa, 'concluido');
});

test('pular the sala of the current etapa advances immediately', () => {
  const f = aplicar({ ...novo(), etapa: 'postagem' }, { tipo: 'pular', sala: 'postagem' });
  assert.equal(f.etapa, 'concluido');
});

test('edição cannot be skipped and wrong events are refused in pt-BR', () => {
  assert.throws(() => aplicar(novo(), { tipo: 'pular', sala: 'edicao' }), /não pode ser pulada/);
  assert.throws(() => aplicar(novo(), { tipo: 'aprovou' }), /não está esperando aprovação/);
  assert.throws(() => aplicar(novo(), { tipo: 'postado' }), /ainda não está pronto pra postar/);
});

test('aplicar never mutates the input and appends to historico', () => {
  const f = novo(); const copia = JSON.stringify(f);
  const g = aplicar(f, { tipo: 'concluiu' }, 9);
  assert.equal(JSON.stringify(f), copia);
  assert.deepEqual(g.historico.at(-1), { em: 9, etapa: 'escolhas-edicao', nota: 'concluiu' });
  assert.equal(g.atualizadaEm, 9);
});

const REFS = { referencias: [{ titulo: 'A', url: 'https://a', porQueFuncionou: 'x' }, { titulo: 'B', url: 'https://b', porQueFuncionou: 'y' }] };
const ROT = { titulo: 'T', gancho: 'G', desenvolvimento: ['d1'], cta: 'C', duracaoSegundos: 40 };
const ideia = (extra = {}) => criarFicha({ id: 'i1', porta: 'ideia', tema: 'IA no varejo', pular: ['analise'], agora: 1, ...extra });

test('porta bruto skips pesquisa and roteiro on its own and starts with empty fields', () => {
  const f = criarFicha({ id: 'b1', porta: 'bruto', bruto: 'bruto.mp4', agora: 1 });
  assert.ok(f.pular.includes('pesquisa') && f.pular.includes('roteiro'));
  assert.equal(f.pesquisa, null); assert.equal(f.referencia, null); assert.equal(f.roteiro, null);
});

test('ideia path: pesquisa → escolha → roteiro → revisar → aprovação → gravação → bruto', () => {
  let f = ideia();
  assert.equal(f.etapa, 'pesquisa');
  f = aplicar(f, { tipo: 'concluiu', dados: { pesquisa: REFS } });
  assert.equal(f.etapa, 'escolha-referencia'); assert.deepEqual(f.pesquisa, REFS);
  f = aplicar(f, { tipo: 'escolheu-referencia', indice: 1 });
  assert.equal(f.etapa, 'roteiro'); assert.equal(f.referencia.titulo, 'B');
  f = aplicar(f, { tipo: 'concluiu', dados: { roteiros: [{ angulo: null, roteiro: ROT }], roteiro: ROT } });
  assert.equal(f.etapa, 'aprovacao-roteiro'); assert.deepEqual(f.roteiro, ROT);
  f = aplicar(f, { tipo: 'revisar', texto: 'mais curto' });
  assert.equal(f.etapa, 'roteiro'); assert.equal(f.revisao, 'mais curto');
  f = aplicar(f, { tipo: 'concluiu', dados: { roteiros: [{ angulo: null, roteiro: ROT }], roteiro: ROT } });
  assert.equal(f.revisao, null);
  f = aplicar(f, { tipo: 'aprovou' }); assert.equal(f.etapa, 'aguardando-gravacao');
  f = aplicar(f, { tipo: 'bruto', arquivo: 'bruto.mp4' });
  assert.equal(f.etapa, 'bruto-recebido'); assert.equal(f.bruto, 'bruto.mp4');
});

test('escolheu-referencia: null means no reference; a missing or bad index is refused in pt-BR', () => {
  const f = aplicar(ideia(), { tipo: 'concluiu', dados: { pesquisa: REFS } });
  const sem = aplicar(f, { tipo: 'escolheu-referencia', indice: null });
  assert.equal(sem.referencia, null); assert.equal(sem.etapa, 'roteiro');
  for (const indice of [undefined, 2, -1, '0', 1.5]) assert.throws(() => aplicar(f, { tipo: 'escolheu-referencia', indice }), /Essa referência não existe/);
});

test('revisar on escolha-referencia searches again with the text; aprovar there is refused', () => {
  const f = aplicar(ideia(), { tipo: 'concluiu', dados: { pesquisa: REFS } });
  const r = aplicar(f, { tipo: 'revisar', texto: 'só em português' });
  assert.equal(r.etapa, 'pesquisa'); assert.equal(r.revisao, 'só em português'); assert.deepEqual(r.pesquisa, REFS);
  assert.throws(() => aplicar(f, { tipo: 'aprovou' }), /não está esperando aprovação/);
});

test('pular pesquisa while it failed goes straight to roteiro without a reference', () => {
  let f = aplicar(ideia(), { tipo: 'falhou', mensagem: 'sem referências' });
  f = aplicar(f, { tipo: 'pular', sala: 'pesquisa' });
  assert.equal(f.etapa, 'roteiro'); assert.equal(f.erro, null); assert.equal(f.referencia, null);
});

// ---------- 0.6.0: the Capa room is gone ----------
const POST = { legenda: 'L', hashtags: ['#a'], horario: '2099-01-01T21:00:00.000Z', motivoHorario: 'x' };

test('a exportação vai direto pra Postagem, e pedir ajuste na aprovação refaz a legenda', () => {
  let f = { ...criarFicha({ id: 'c1', porta: 'bruto', bruto: 'bruto.mp4', agora: 1 }), etapa: 'exportando' };
  f = aplicar(f, { tipo: 'concluiu' }); assert.equal(f.etapa, 'postagem');
  f = aplicar(f, { tipo: 'concluiu', dados: { postagem: POST } }); assert.equal(f.etapa, 'aprovacao-pacote');
  assert.equal(aplicar(f, { tipo: 'revisar', texto: 'mais curta' }).etapa, 'postagem');
});

test('atualizarFicha: um vídeo que ficou parado na sala de Capa segue o caminho, sem erro e sem perder nada', () => {
  const velha = { ...criarFicha({ id: 'c2', porta: 'bruto', bruto: 'bruto.mp4', agora: 1 }), etapa: 'capa', capa: { opcoes: [], escolhida: null }, erro: { sala: 'capa', mensagem: 'x', em: 1 }, revisao: 'y' };
  const nova = atualizarFicha(velha);
  assert.equal(nova.etapa, 'postagem'); assert.equal(nova.erro, null); assert.equal(nova.revisao, null); assert.equal(nova.historico.at(-1).nota, 'sala de capa removida');
  assert.equal(velha.etapa, 'capa', 'a entrada não é alterada');
  assert.equal(atualizarFicha({ ...velha, pular: ['postagem', 'analise'] }).etapa, 'concluido', 'sem postagem, termina');
  const refazendo = atualizarFicha({ ...velha, postagem: POST, capa: { refazendo: true } });
  assert.equal(refazendo.etapa, 'aprovacao-pacote'); assert.deepEqual(refazendo.postagem, POST);
  const outra = { ...velha, etapa: 'postagem' }; assert.equal(atualizarFicha(outra), outra);
});

// ---------- Etapa 4: publicação pelo Post for Me, espera dos números e leituras ----------
const AGORA = Date.parse('2026-11-20T12:00:00Z');
const CONTAS = [{ id: 'spc_tt', plataforma: 'tiktok', usuario: '@a' }, { id: 'spc_yt', plataforma: 'youtube', usuario: 'A' }];
const FUTURO = '2026-11-21T18:00:00Z';

// Uma ficha em aprovacao-pacote, montada só com `aplicar`.
function noPacote(pular = []) {
  let f = criarFicha({ id: 'p1', porta: 'bruto', bruto: 'bruto.mp4', pular, agora: AGORA });
  f = aplicar(f, { tipo: 'concluiu' }, AGORA);           // escolhas-edicao
  f = aplicar(f, { tipo: 'escolhas-prontas' }, AGORA);   // editando
  f = aplicar(f, { tipo: 'concluiu' }, AGORA);           // aprovacao-video
  f = aplicar(f, { tipo: 'aprovou' }, AGORA);            // exportando
  f = aplicar(f, { tipo: 'concluiu' }, AGORA);           // postagem
  f = aplicar(f, { tipo: 'concluiu', dados: { postagem: POST } }, AGORA);
  assert.equal(f.etapa, 'aprovacao-pacote');
  return f;
}
const conta = (c, status, extra = {}) => ({ plataforma: c.plataforma, usuario: c.usuario, status, postId: 'pst_1', idNaRede: null, link: null, erro: null, ...extra });
// Publicação como o runner a devolve: cada conta no status dado.
const publicacao = (status, base) => ({ ...base, contas: Object.fromEntries(CONTAS.map(c => [c.id, conta(c, status[c.id])])) });
function emAgendado(status, pular = []) {
  let f = aplicar(noPacote(pular), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA);
  const pub = publicacao(status, { ...f.publicacao, postIds: ['pst_1'] });
  f = aplicar(f, { tipo: 'concluiu', dados: { publicacao: pub } }, AGORA);
  assert.equal(f.etapa, 'agendado');
  return f;
}
const TT_OK = { conta: 'spc_tt', ok: true, idNaRede: 'v1', link: 'https://tiktok.com/v1', erro: null };
const YT_OK = { conta: 'spc_yt', ok: true, idNaRede: 'y1', link: 'https://youtu.be/y1', erro: null };
const TT_ERRO = { conta: 'spc_tt', ok: false, idNaRede: null, link: null, erro: 'TikTok recusou' };
const YT_ERRO = { conta: 'spc_yt', ok: false, idNaRede: null, link: null, erro: 'YouTube recusou' };

test('as etapas novas existem e ficam fora do caminho normal', () => {
  assert.deepEqual(ETAPAS.publicando, { sala: 'postagem', tipo: 'trabalho', texto: 'Enviando pro Post for Me' });
  assert.deepEqual(ETAPAS['aguardando-numeros'], { sala: 'analise', tipo: 'espera', texto: 'Esperando os números' });
  assert.equal(ETAPAS.agendado.texto, 'Agendado no Post for Me');
  assert.deepEqual(ETAPAS_POR_EVENTO, ['publicando', 'agendado', 'aguardando-numeros', 'analise']);
  assert.deepEqual(SEQUENCIA.slice(-7), ['aprovacao-pacote', 'pronto-pra-postar', 'publicando', 'agendado', 'aguardando-numeros', 'analise', 'concluido']);
});

test('criarFicha começa com publicacao e analise nulas', () => {
  const f = novo(); assert.equal(f.publicacao, null); assert.equal(f.analise, null);
});

test('aprovar com publicar vai pra publicando', () => {
  const f = aplicar(noPacote(), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA);
  assert.equal(f.etapa, 'publicando');
  assert.deepEqual(f.publicacao.pendentes, ['spc_tt', 'spc_yt']);
  assert.equal(f.publicacao.contas.spc_tt.status, 'enviando'); assert.equal(f.publicacao.contas.spc_yt.status, 'enviando');
  assert.equal(f.publicacao.contas.spc_yt.plataforma, 'youtube'); assert.equal(f.publicacao.contas.spc_yt.usuario, 'A');
  assert.equal(f.publicacao.tentativas, 0); assert.deepEqual(f.publicacao.postIds, []);
  assert.equal(f.publicacao.pedido.quando, null); assert.deepEqual(f.publicacao.pedido.contas, CONTAS);
  assert.equal(f.publicacao.publicadoEm, null); assert.equal(f.publicacao.erro, null);
  const g = aplicar(noPacote(), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: FUTURO } }, AGORA);
  assert.equal(g.publicacao.pedido.quando, new Date(FUTURO).toISOString());
});

test('aprovar com publicar recusa sem rede ou horário no passado', () => {
  const f = noPacote();
  assert.throws(() => aplicar(f, { tipo: 'aprovou', publicar: { contas: [], quando: null } }, AGORA), /Marque pelo menos uma rede/);
  assert.throws(() => aplicar(f, { tipo: 'aprovou', publicar: { contas: CONTAS, quando: '2026-11-20T11:00:00Z' } }, AGORA), /daqui pra frente/);
  assert.throws(() => aplicar(f, { tipo: 'aprovou', publicar: { contas: CONTAS, quando: '2026-11-20T12:00:30Z' } }, AGORA), /daqui pra frente/);
  assert.throws(() => aplicar(f, { tipo: 'aprovou', publicar: { contas: CONTAS, quando: 'amanhã' } }, AGORA), /daqui pra frente/);
});

test('aprovar sem publicar continua indo pra pronto-pra-postar', () => {
  const f = aplicar(noPacote(), { tipo: 'aprovou' }, AGORA);
  assert.equal(f.etapa, 'pronto-pra-postar'); assert.equal(f.publicacao, null);
});

test('concluiu na publicando vai pra agendado com a publicacao dos dados', () => {
  let f = aplicar(noPacote(), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA);
  const pub = publicacao({ spc_tt: 'esperando', spc_yt: 'esperando' }, { ...f.publicacao, postIds: ['pst_1'] });
  f = aplicar(f, { tipo: 'concluiu', dados: { publicacao: pub } }, AGORA);
  assert.equal(f.etapa, 'agendado'); assert.deepEqual(f.publicacao, pub);
});

test('publicou com uma conta ainda esperando fica em agendado', () => {
  const f = aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), { tipo: 'publicou', resultados: [TT_OK] }, AGORA);
  assert.equal(f.etapa, 'agendado');
  assert.equal(f.publicacao.contas.spc_tt.status, 'publicado'); assert.equal(f.publicacao.contas.spc_tt.link, 'https://tiktok.com/v1');
  assert.equal(f.publicacao.contas.spc_tt.idNaRede, 'v1'); assert.equal(f.publicacao.contas.spc_yt.status, 'esperando');
  assert.equal(f.publicacao.publicadoEm, null);
});

test('publicou com as duas ok vai pra aguardando-numeros', () => {
  let f = aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), { tipo: 'publicou', resultados: [TT_OK, YT_OK] }, AGORA);
  assert.equal(f.etapa, 'aguardando-numeros');
  assert.equal(f.publicacao.publicadoEm, new Date(AGORA).toISOString());
  assert.deepEqual(f.analise, { proxima: null, leituras: [] });
  // com a Análise pulada, conclui direto
  f = aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }, ['analise']), { tipo: 'publicou', resultados: [TT_OK, YT_OK] }, AGORA);
  assert.equal(f.etapa, 'concluido');
});

test('publicou com tudo falhando volta pra aprovacao-pacote com o erro', () => {
  const f = aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), { tipo: 'publicou', resultados: [TT_ERRO, YT_ERRO] }, AGORA);
  assert.equal(f.etapa, 'aprovacao-pacote');
  assert.match(f.publicacao.erro, /^O Post for Me não conseguiu postar: /);
  assert.match(f.publicacao.erro, /TikTok recusou/); assert.match(f.publicacao.erro, /YouTube recusou/);
});

test('publicou fora do agendado é recusado', () => {
  assert.throws(() => aplicar(noPacote(), { tipo: 'publicou', resultados: [TT_OK] }, AGORA), /não está agendado/);
});

test('republicar só a conta que falhou', () => {
  const f = aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), { tipo: 'publicou', resultados: [TT_OK, YT_ERRO] }, AGORA);
  assert.equal(f.etapa, 'aguardando-numeros');
  const r = aplicar(f, { tipo: 'republicar', conta: 'spc_yt' }, AGORA);
  assert.equal(r.etapa, 'publicando'); assert.deepEqual(r.publicacao.pendentes, ['spc_yt']);
  assert.equal(r.publicacao.contas.spc_yt.status, 'enviando'); assert.equal(r.publicacao.contas.spc_tt.status, 'publicado');
  assert.throws(() => aplicar(f, { tipo: 'republicar', conta: 'spc_tt' }, AGORA), /não falhou/);
  assert.throws(() => aplicar(f, { tipo: 'republicar', conta: 'spc_xx' }, AGORA), /não falhou/);
});

test('republicar também vale em agendado', () => {
  const f = emAgendado({ spc_tt: 'esperando', spc_yt: 'falhou' });
  assert.equal(aplicar(f, { tipo: 'republicar', conta: 'spc_yt' }, AGORA).etapa, 'publicando');
});

test('postar-na-mao marca manual', () => {
  const f = emAgendado({ spc_tt: 'publicado', spc_yt: 'falhou' });
  const g = aplicar(f, { tipo: 'postar-na-mao', conta: 'spc_yt' }, AGORA);
  assert.equal(g.publicacao.contas.spc_yt.status, 'manual');
  assert.equal(g.etapa, 'aguardando-numeros');
  assert.throws(() => aplicar(f, { tipo: 'postar-na-mao', conta: 'spc_tt' }, AGORA), /não falhou/);
});

test('postar-na-mao com outra conta ainda esperando fica em agendado', () => {
  const f = aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'falhou' }), { tipo: 'postar-na-mao', conta: 'spc_yt' }, AGORA);
  assert.equal(f.etapa, 'agendado');
});

test('cancelou-agendamento volta pra aprovação e apaga a publicacao', () => {
  const f = aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), { tipo: 'cancelou-agendamento' }, AGORA);
  assert.equal(f.etapa, 'aprovacao-pacote'); assert.equal(f.publicacao, null);
  assert.throws(() => aplicar(emAgendado({ spc_tt: 'publicado', spc_yt: 'esperando' }), { tipo: 'cancelou-agendamento' }, AGORA), /já saiu/);
});

function emAguardando() {
  return aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), { tipo: 'publicou', resultados: [TT_OK, YT_OK] }, AGORA);
}
const LEITURA = (marco, extra = {}) => ({ marco, em: '2026-11-22T12:00:00.000Z', numeros: { tiktok: { views: 10 } }, resumo: 'ok', funcionou: ['a'], melhorar: ['b'], nota: 4, naoAchou: false, ...extra });

test('ler-numeros e leituras: 48h, depois 7d, depois concluído', () => {
  let f = emAguardando();
  assert.equal(textoDaEspera(f, AGORA), 'Esperando 48 horas');
  f = aplicar(f, { tipo: 'ler-numeros', marco: '48h' }, AGORA);
  assert.equal(f.etapa, 'analise'); assert.equal(f.analise.proxima, '48h'); assert.ok(emTrabalho(f));
  f = aplicar(f, { tipo: 'concluiu', dados: { leitura: LEITURA('48h') } }, AGORA);
  assert.equal(f.etapa, 'aguardando-numeros'); assert.equal(f.analise.proxima, null); assert.equal(f.analise.leituras.length, 1);
  assert.equal(textoDaEspera(f, AGORA), 'Esperando 7 dias');
  f = aplicar(f, { tipo: 'ler-numeros', marco: '7d' }, AGORA);
  f = aplicar(f, { tipo: 'concluiu', dados: { leitura: LEITURA('7d') } }, AGORA);
  assert.equal(f.etapa, 'concluido'); assert.equal(f.analise.leituras.length, 2);
});

test('textoDaEspera fora da espera usa o texto da etapa', () => {
  assert.equal(textoDaEspera(noPacote(), AGORA), 'Aprove o post');
  assert.equal(textoDaEspera(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), AGORA), 'Agendado no Post for Me');
});

test('ler-numeros só vale na espera dos números', () => {
  assert.throws(() => aplicar(noPacote(), { tipo: 'ler-numeros', marco: '48h' }, AGORA), /não está esperando os números/);
});

test('leitura que não achou o post conclui já na de 48h', () => {
  let f = aplicar(emAguardando(), { tipo: 'ler-numeros', marco: '48h' }, AGORA);
  f = aplicar(f, { tipo: 'concluiu', dados: { leitura: LEITURA('48h', { naoAchou: true, nota: null }) } }, AGORA);
  assert.equal(f.etapa, 'concluido'); assert.equal(f.analise.leituras.length, 1);
});

test('adiar volta pra aguardando-numeros sem leitura', () => {
  let f = aplicar(emAguardando(), { tipo: 'ler-numeros', marco: '48h' }, AGORA);
  f = aplicar(f, { tipo: 'concluiu', dados: { adiar: true } }, AGORA);
  assert.equal(f.etapa, 'aguardando-numeros'); assert.equal(f.analise.leituras.length, 0); assert.equal(f.erro, null);
});

test('postado vai pra concluido; em agendado é recusado', () => {
  const f = aplicar(noPacote(), { tipo: 'aprovou' }, AGORA);
  assert.equal(f.etapa, 'pronto-pra-postar');
  assert.equal(aplicar(f, { tipo: 'postado' }, AGORA).etapa, 'concluido');
  assert.throws(() => aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), { tipo: 'postado' }, AGORA), /ainda não está pronto pra postar/);
});

test('pular a postagem não cai na Análise', () => {
  const f = { ...novo({ pular: ['pesquisa', 'roteiro', 'postagem'] }), etapa: 'exportando' };
  assert.equal(aplicar(f, { tipo: 'concluiu' }, AGORA).etapa, 'concluido');
});

// ---------- Fix round 1: tentativas, resultados atrasados, clique duplo, horário normalizado ----------
function comTentativas(n) {
  let f = aplicar(noPacote(), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA);
  const pub = publicacao({ spc_tt: 'esperando', spc_yt: 'esperando' }, { ...f.publicacao, postIds: ['pst_1'], tentativas: n });
  return aplicar(f, { tipo: 'concluiu', dados: { publicacao: pub } }, AGORA);
}

test('tentativas sobrevivem a uma falha total e a nova aprovação', () => {
  let f = aplicar(comTentativas(1), { tipo: 'publicou', resultados: [TT_ERRO, YT_ERRO] }, AGORA);
  assert.equal(f.etapa, 'aprovacao-pacote'); assert.equal(f.publicacao.tentativas, 1);
  f = aplicar(f, { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA);
  assert.equal(f.etapa, 'publicando'); assert.equal(f.publicacao.tentativas, 1);
  assert.equal(f.publicacao.erro, null); assert.deepEqual(f.publicacao.postIds, []);
});

test('tentativas sobrevivem a cancelou-agendamento e a nova aprovação', () => {
  let f = aplicar(comTentativas(2), { tipo: 'cancelou-agendamento' }, AGORA);
  assert.equal(f.publicacao, null); assert.equal(f.tentativasPublicacao, 2);
  f = aplicar(f, { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA);
  assert.equal(f.publicacao.tentativas, 2);
  // sem nenhuma publicação anterior, começa do zero
  assert.equal(aplicar(noPacote(), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA).publicacao.tentativas, 0);
});

test('publicou repetido ou atrasado não desfaz conta já publicada ou manual', () => {
  let f = aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), { tipo: 'publicou', resultados: [TT_OK] }, AGORA);
  f = aplicar(f, { tipo: 'publicou', resultados: [{ ...TT_ERRO }] }, AGORA);
  assert.equal(f.publicacao.contas.spc_tt.status, 'publicado'); assert.equal(f.publicacao.contas.spc_tt.link, 'https://tiktok.com/v1');
  let g = emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' });
  g.publicacao.contas.spc_yt.status = 'manual';
  g = aplicar(g, { tipo: 'publicou', resultados: [YT_OK, TT_OK] }, AGORA);
  assert.equal(g.publicacao.contas.spc_yt.status, 'manual'); assert.equal(g.etapa, 'aguardando-numeros');
});

test('segundo aprovou em publicando ou agendado é recusado (clique duplo)', () => {
  const ev = { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } };
  const pub = aplicar(noPacote(), ev, AGORA);
  assert.throws(() => aplicar(pub, ev, AGORA), /não está esperando aprovação/);
  assert.throws(() => aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), ev, AGORA), /não está esperando aprovação/);
});

// ---------- Revisão final: saída do envio com erro, cancelar só antes da hora ----------
test('voltar-pra-aprovacao: envio com erro volta pra aprovação do post com o erro e as mesmas tentativas', () => {
  let f = aplicar(comTentativas(1), { tipo: 'publicou', resultados: [TT_ERRO, YT_ERRO] }, AGORA);
  f = aplicar(f, { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA);
  f = aplicar(f, { tipo: 'falhou', mensagem: 'O Post for Me recusou o pedido.' }, AGORA);
  assert.equal(f.etapa, 'publicando'); assert.ok(f.erro);
  const g = aplicar(f, { tipo: 'voltar-pra-aprovacao' }, AGORA);
  assert.equal(g.etapa, 'aprovacao-pacote'); assert.equal(g.erro, null);
  assert.equal(g.publicacao.tentativas, 1); assert.equal(g.publicacao.erro, 'O Post for Me recusou o pedido.');
  assert.equal(g.historico.at(-1).nota, 'voltou pra aprovação');
  // aprovar de novo repete o mesmo número de tentativa (o mesmo external_id: nunca um segundo post)
  const h = aplicar(g, { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA);
  assert.equal(h.etapa, 'publicando'); assert.equal(h.publicacao.tentativas, 1); assert.equal(h.publicacao.erro, null);
});

test('voltar-pra-aprovacao é recusado fora de publicando com erro', () => {
  const MSG = /Esse vídeo não está com erro no envio\./;
  const pub = aplicar(noPacote(), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA);
  assert.throws(() => aplicar(pub, { tipo: 'voltar-pra-aprovacao' }, AGORA), MSG); // enviando, sem erro
  assert.throws(() => aplicar(noPacote(), { tipo: 'voltar-pra-aprovacao' }, AGORA), MSG);
  assert.throws(() => aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), { tipo: 'voltar-pra-aprovacao' }, AGORA), MSG);
  const outraSala = aplicar({ ...novo(), etapa: 'postagem' }, { tipo: 'falhou', mensagem: 'x' }, AGORA);
  assert.throws(() => aplicar(outraSala, { tipo: 'voltar-pra-aprovacao' }, AGORA), MSG);
  // "Tentar de novo" numa rede depois que outra já saiu: voltar pra aprovação postaria de novo na que saiu
  let r = aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }), { tipo: 'publicou', resultados: [TT_OK, YT_ERRO] }, AGORA);
  r = aplicar(aplicar(r, { tipo: 'republicar', conta: 'spc_yt' }, AGORA), { tipo: 'falhou', mensagem: 'x' }, AGORA);
  assert.throws(() => aplicar(r, { tipo: 'voltar-pra-aprovacao' }, AGORA), /já foi criado no Post for Me/);
  assert.equal(podeVoltarPraAprovacao(r.publicacao), false);
});

test('voltar-pra-aprovacao recusa quando outra rede ainda espera num post já criado (não esquece o post)', () => {
  // TT esperando no post pst_1, YT falhou → Tentar de novo no YT → o envio falha
  let r = aplicar(emAgendado({ spc_tt: 'esperando', spc_yt: 'falhou' }), { tipo: 'republicar', conta: 'spc_yt' }, AGORA);
  r = aplicar(r, { tipo: 'falhou', mensagem: 'x' }, AGORA);
  assert.equal(r.etapa, 'publicando'); assert.equal(r.publicacao.contas.spc_tt.postId, 'pst_1');
  assert.equal(podeVoltarPraAprovacao(r.publicacao), false);
  assert.throws(() => aplicar(r, { tipo: 'voltar-pra-aprovacao' }, AGORA), /já foi criado no Post for Me/);
  // só postIds guardado (sem postId nas contas) também conta como post criado
  const s = structuredClone(r);
  for (const c of Object.values(s.publicacao.contas)) c.postId = null;
  assert.throws(() => aplicar(s, { tipo: 'voltar-pra-aprovacao' }, AGORA), /já foi criado no Post for Me/);
  // primeira tentativa que falhou: nenhum post criado, a volta vale
  const p = aplicar(aplicar(noPacote(), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: null } }, AGORA), { tipo: 'falhou', mensagem: 'x' }, AGORA);
  assert.equal(podeVoltarPraAprovacao(p.publicacao), true);
  assert.equal(aplicar(p, { tipo: 'voltar-pra-aprovacao' }, AGORA).etapa, 'aprovacao-pacote');
});

test('podeCancelar: só com horário marcado e mais de 2 minutos antes', () => {
  assert.equal(MARGEM_CANCELAR_MS, 2 * 60_000);
  const pub = quando => ({ pedido: { contas: CONTAS, quando } });
  assert.equal(podeCancelar(pub(null), AGORA), false);                                         // Publicar agora
  assert.equal(podeCancelar(pub(new Date(AGORA - 60_000).toISOString()), AGORA), false);       // horário vencido
  assert.equal(podeCancelar(pub(new Date(AGORA + MARGEM_CANCELAR_MS).toISOString()), AGORA), false); // dentro da margem
  assert.equal(podeCancelar(pub(new Date(AGORA + MARGEM_CANCELAR_MS + 1000).toISOString()), AGORA), true);
  assert.equal(podeCancelar(null, AGORA), false);
});

test('quando é guardado como ISO normalizado', () => {
  const f = aplicar(noPacote(), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: '2026-11-21T15:00:00-03:00' } }, AGORA);
  assert.equal(f.publicacao.pedido.quando, '2026-11-21T18:00:00.000Z');
});

test('fichaDaIdeia: where the video starts depends on the script that came with the idea', () => {
  const ideia = { id: 'i1', titulo: 'T', abertura: 'A', origem: 'pesquisa', roteiro: null, porQueDeuCerto: 'p', referencia: { titulo: 'r', url: 'https://x' } };
  const f = fichaDaIdeia({ id: 'v', ideia });
  assert.deepEqual([f.etapa, f.ideiaId, f.abertura, f.pular, f.referencia.porQueFuncionou], ['roteiro', 'i1', 'A', [], 'p']);
  const comRoteiro = fichaDaIdeia({ id: 'v', ideia: { ...ideia, roteiro: { titulo: 'R' } } });
  assert.deepEqual([comRoteiro.etapa, comRoteiro.roteiro.titulo], ['aprovacao-roteiro', 'R']);
  assert.equal(aplicar(comRoteiro, { tipo: 'aprovou' }).etapa, 'aguardando-gravacao');
  assert.equal(fichaDaIdeia({ id: 'v', ideia: { ...ideia, origem: 'estilo', referencia: null, roteiro: { titulo: 'R' } } }).etapa, 'aguardando-gravacao');
});

test('cancelar a edição guarda de onde saiu, e voltar continua dali', () => {
  for (const etapa of ['bruto-recebido', 'escolhas-edicao', 'editando', 'aprovacao-video', 'exportando']) {
    const f = { ...criarFicha({ id: 'a', porta: 'bruto', bruto: 'b.mp4', agora: 1 }), etapa, revisao: 'legenda maior', erro: { sala: 'edicao', mensagem: 'x', em: 1 } };
    const c = aplicar(f, { tipo: 'cancelou-edicao' });
    assert.equal(c.etapa, 'cancelado'); assert.equal(c.canceladoDe, etapa); assert.equal(c.erro, null);
    assert.equal(emTrabalho(c), false);
    const v = aplicar(c, { tipo: 'voltar-pra-edicao' });
    assert.equal(v.etapa, etapa); assert.equal(v.revisao, 'legenda maior'); assert.equal('canceladoDe' in v, false);
  }
});

test('só cancela quem está no Roteiro ou na Edição, e só volta quem foi cancelado', () => {
  for (const etapa of ['pesquisa', 'postagem', 'publicando', 'agendado', 'concluido', 'cancelado'])
    assert.throws(() => aplicar({ ...criarFicha({ id: 'a', porta: 'bruto', agora: 1 }), etapa }, { tipo: 'cancelou-edicao' }), /não está no Roteiro nem na Edição/);
  assert.throws(() => aplicar(criarFicha({ id: 'a', porta: 'bruto', agora: 1 }), { tipo: 'voltar-pra-edicao' }), /não foi cancelado/);
});

test('não quero mais este vídeo: sai do Roteiro em qualquer etapa e volta pra mesma, com o que tinha', () => {
  const video = (etapa, mais = {}) => ({ ...criarFicha({ id: 'a', porta: 'ideia', tema: 'Cobrar', agora: 1 }), etapa, ...mais }), roteiros = [{ angulo: 'passos', roteiro: { titulo: 'x' } }];
  for (const f of [video('roteiro'), video('roteiro', { revisao: 'mais curto', refazerAngulo: 'passos', roteiros }), video('roteiro', { maisAngulos: true, angulosDe: 'aguardando-gravacao', roteiros }), video('aprovacao-roteiro', { roteiros }), video('aguardando-gravacao', { roteiros }), video('roteiro', { erro: { sala: 'roteiro', mensagem: 'caiu', em: 1 } })]) {
    assert.equal(podeLargar(f), true); const c = aplicar(f, { tipo: 'cancelou-edicao' }, 2); assert.deepEqual([c.etapa, c.canceladoDe, c.erro, largado(c), textoDaEtapa(c)], ['cancelado', f.etapa, null, true, 'Vídeo cancelado'], f.etapa);
    const v = aplicar(c, { tipo: 'voltar-pra-edicao' }, 3), { historico, atualizadaEm, ...resto } = v, { historico: h0, atualizadaEm: a0, ...antes } = f; assert.deepEqual(resto, antes, 'nada muda, nem o erro: ela não paga outra tentativa sozinha');
    assert.ok(!/edição/i.test(historico.slice(h0.length).map(h => h.nota).join())); }
  const editando = aplicar({ ...video('editando'), bruto: 'b.mp4' }, { tipo: 'cancelou-edicao' }); assert.deepEqual([largado(editando), textoDaEtapa(editando)], [false, 'Edição cancelada']); assert.equal(podeLargar(video('editando')), false);
  const c = criarCarrossel({ id: 'c', tema: 't' }); assert.equal(podeLargar(c), false); assert.throws(() => aplicar(c, { tipo: 'cancelou-edicao' }), /Este carrossel não está na Edição/);
});

// ---- the angles ----
const rot = gancho => ({ titulo: gancho, gancho, desenvolvimento: ['a'], cta: '', duracaoSegundos: 30 });
const TRES = ['historia', 'passos', 'erro'].map(angulo => ({ angulo, roteiro: rot(angulo) }));
const concluir = (f, roteiros) => aplicar(f, { tipo: 'concluiu', dados: { roteiros, roteiro: roteiros.length === 1 ? roteiros[0].roteiro : null } });
const escrevendo = () => criarFicha({ id: 'v', porta: 'ideia', tema: 'Cobrar', pular: ['pesquisa'], agora: 1 });
const escolhendo = () => concluir(escrevendo(), TRES), gravando = (angulo = 'historia') => aplicar(escolhendo(), { tipo: 'aprovou', angulo });
// As the 0.9.0 left it on the disk: none of the new fields.
function daAntiga(etapa, mais = {}) { const { roteiros, angulo, ...f } = criarFicha({ id: 'v', porta: 'ideia', tema: 'Cobrar', agora: 1 }); return { ...f, etapa, roteiro: rot('de antes'), ...mais }; }
const chaves = f => f.roteiros.map(r => r.angulo);

test('três roteiros: ninguém escolheu ainda, e escolher um grava ele e o ângulo', () => {
  const f = escolhendo(); assert.deepEqual([f.etapa, f.roteiro, f.angulo, f.roteiros], ['aprovacao-roteiro', null, null, TRES]); assert.deepEqual(outrosAngulos(f), []);
  assert.throws(() => aplicar(f, { tipo: 'aprovou' }), /Escolha qual roteiro você vai gravar\./);
  for (const angulo of ['bastidor', 'toString', null, 7]) assert.throws(() => aplicar(f, { tipo: 'aprovou', angulo }), /Esse roteiro não existe mais\./);
  const g = aplicar(f, { tipo: 'aprovou', angulo: 'passos' }); assert.deepEqual([g.etapa, g.angulo, g.roteiro, g.roteiros], ['aguardando-gravacao', 'passos', TRES[1].roteiro, TRES]);
  assert.deepEqual(outrosAngulos(g), [TRES[0], TRES[2]]);
});

test('dois cliques em Gravar este: o segundo não muda o ângulo', () => {
  const f = gravando(); assert.throws(() => aplicar(f, { tipo: 'aprovou', angulo: 'passos' }), /não está esperando aprovação/); assert.equal(f.angulo, 'historia');
});

test('ficha da 0.9.0 em aprovacao-roteiro aprova, revisa e vira estilo sem dizer ângulo', () => {
  const f = daAntiga('aprovacao-roteiro'), g = aplicar(f, { tipo: 'aprovou' }); // "estilo" keeps the script this gives (serve.mjs)
  assert.deepEqual([g.etapa, g.roteiro, g.angulo], ['aguardando-gravacao', rot('de antes'), null]); assert.deepEqual(outrosAngulos(g), []);
  const r = aplicar(f, { tipo: 'revisar', texto: 'mais curto' }); assert.deepEqual([r.etapa, r.revisao, r.refazerAngulo], ['roteiro', 'mais curto', null]);
  const p = concluir(r, [{ angulo: null, roteiro: rot('curto') }]); assert.deepEqual([p.etapa, p.roteiro.gancho, p.angulo, 'refazerAngulo' in p], ['aprovacao-roteiro', 'curto', null, false]);
  assert.equal(aplicar(f, { tipo: 'aprovou', angulo: null }).etapa, 'aguardando-gravacao');
  // Closed there in the middle of an adjustment, which had no angle to say.
  assert.equal(concluir(daAntiga('roteiro', { revisao: 'x' }), [{ angulo: null, roteiro: rot('novo') }]).roteiro.gancho, 'novo');
});

test('ajuste de um entre três: só ele muda, e falhar ou tentar de novo não esquece qual era', () => {
  const f = escolhendo(); assert.throws(() => aplicar(f, { tipo: 'revisar', texto: 'x' }), /Escolha qual roteiro/); assert.throws(() => aplicar(f, { tipo: 'revisar', texto: 'x', angulo: 'bastidor' }), /não existe mais/);
  assert.throws(() => aplicar(f, { tipo: 'revisar', texto: ' ', angulo: 'passos' }), /Escreva o que mudar/); // without a text the room would write all of them again
  let r = aplicar(f, { tipo: 'revisar', texto: 'mais curto', angulo: 'passos' }); assert.deepEqual([r.etapa, r.refazerAngulo, r.roteiros], ['roteiro', 'passos', TRES]);
  r = aplicar(aplicar(r, { tipo: 'falhou', mensagem: 'caiu' }), { tipo: 'tentar-de-novo' }); assert.deepEqual([r.etapa, r.erro, r.revisao, r.refazerAngulo, r.roteiros], ['roteiro', null, 'mais curto', 'passos', TRES]);
  const p = concluir(r, TRES.with(1, { angulo: 'passos', roteiro: rot('curto') }));
  assert.deepEqual([p.etapa, p.roteiro, p.revisao, chaves(p), p.roteiros[1].roteiro.gancho, 'refazerAngulo' in p], ['aprovacao-roteiro', null, null, ['historia', 'passos', 'erro'], 'curto', false]);
});

test('trocar o ângulo só vale enquanto a gravação não chegou', () => {
  const f = gravando(), t = aplicar(f, { tipo: 'trocou-angulo', angulo: 'erro' }); assert.deepEqual([t.etapa, t.angulo, t.roteiro, t.roteiros], ['aguardando-gravacao', 'erro', TRES[2].roteiro, TRES]);
  assert.deepEqual(outrosAngulos(t).map(r => r.angulo), ['historia', 'passos']); assert.equal(aplicar(t, { tipo: 'trocou-angulo', angulo: 'erro' }).angulo, 'erro'); // the same click twice
  assert.throws(() => aplicar(f, { tipo: 'trocou-angulo', angulo: 'bastidor' }), /não existe mais/); assert.throws(() => aplicar(f, { tipo: 'trocou-angulo' }), /Escolha qual roteiro/);
  for (const g of [escolhendo(), aplicar(f, { tipo: 'bruto', arquivo: 'b.mp4' })]) assert.throws(() => aplicar(g, { tipo: 'trocou-angulo', angulo: 'erro' }), /antes de mandar a gravação/);
});

test('mais ângulos num vídeo da 0.9.0: volta pra escolha com os três, e quem já estava escolhido continua sendo', () => {
  // Waiting for the approval: nobody had chosen, so now there is one to choose.
  const m = aplicar(daAntiga('aprovacao-roteiro'), { tipo: 'mais-angulos' }); assert.deepEqual([m.etapa, m.maisAngulos, m.angulosDe, m.roteiro.gancho], ['roteiro', true, 'aprovacao-roteiro', 'de antes']);
  const tres = [{ angulo: 'contraria', roteiro: rot('de antes') }, TRES[0], TRES[1]], p = concluir(m, tres); assert.deepEqual([p.etapa, p.roteiro, p.angulo, p.roteiros], ['aprovacao-roteiro', null, null, tres]);
  for (const k of ['maisAngulos', 'angulosDe']) assert.ok(!(k in p), k); assert.throws(() => aplicar(p, { tipo: 'mais-angulos' }), /já tem os três/);
  // Waiting for the recording: it had one, whose angle is known only now.
  const g = concluir(aplicar(daAntiga('aguardando-gravacao'), { tipo: 'mais-angulos' }), tres); assert.deepEqual([g.etapa, g.roteiro.gancho, g.angulo], ['aprovacao-roteiro', 'de antes', 'contraria']); assert.deepEqual(outrosAngulos(g), []);
  // Adjusted there, the chosen one is not left with the old text.
  assert.equal(concluir(aplicar(g, { tipo: 'revisar', texto: 'x', angulo: 'contraria' }), tres.with(0, { angulo: 'contraria', roteiro: rot('novo') })).roteiro.gancho, 'novo');
  // Nobody found out what angle the old one is: it can still be chosen, by null.
  const n = concluir(aplicar(daAntiga('aprovacao-roteiro'), { tipo: 'mais-angulos' }), [{ angulo: null, roteiro: rot('de antes') }, TRES[0], TRES[1]]); assert.throws(() => aplicar(n, { tipo: 'aprovou' }), /Escolha qual/);
  const e = aplicar(n, { tipo: 'aprovou', angulo: null }); assert.deepEqual([e.roteiro.gancho, e.angulo, outrosAngulos(e).length], ['de antes', null, 2]);
});

test('mais ângulos que falha: tentar de novo pede a mesma coisa, e desistir devolve tudo como estava', () => {
  for (const etapa of ['aprovacao-roteiro', 'aguardando-gravacao']) {
    const antes = daAntiga(etapa), falhou = aplicar(aplicar(antes, { tipo: 'mais-angulos' }), { tipo: 'falhou', mensagem: 'limite' });
    const t = aplicar(falhou, { tipo: 'tentar-de-novo' }); assert.deepEqual([t.etapa, t.maisAngulos, t.angulosDe, t.erro], ['roteiro', true, etapa, null]);
    const { historico, atualizadaEm, ...d } = aplicar(falhou, { tipo: 'desistiu-dos-angulos' }), { historico: _h, atualizadaEm: _a, ...era } = antes; assert.deepEqual(d, era);
  }
  for (const f of [escolhendo(), gravando(), aplicar(escrevendo(), { tipo: 'falhou', mensagem: 'x' })]) assert.throws(() => aplicar(f, { tipo: 'desistiu-dos-angulos' }), /não tem um pedido de roteiro pra desistir/);
});

test('mais ângulos é recusado sem roteiro, com três, ou depois da gravação', () => {
  assert.throws(() => aplicar(daAntiga('aguardando-gravacao', { roteiro: null }), { tipo: 'mais-angulos' }), /não tem roteiro/); assert.throws(() => aplicar(gravando(), { tipo: 'mais-angulos' }), /já tem os três/);
  for (const e of ['roteiro', 'bruto-recebido', 'concluido']) assert.throws(() => aplicar(daAntiga(e), { tipo: 'mais-angulos' }), /antes de mandar a gravação/);
});

test('fichaDaIdeia: com um ou mais roteiros, espera a escolha; os do estilo já foram escolhidos', () => {
  const ideia = { id: 'i', titulo: 'T', origem: 'pesquisa', roteiro: TRES[0].roteiro, roteiros: TRES }, de = mais => fichaDaIdeia({ id: 'v', ideia: { ...ideia, ...mais } });
  const f = de({}); assert.deepEqual([f.etapa, f.roteiro, f.roteiros], ['aprovacao-roteiro', null, TRES]); assert.equal(aplicar(f, { tipo: 'aprovou', angulo: 'erro' }).roteiro.gancho, 'erro');
  for (const roteiros of [[], undefined]) { const u = de({ roteiros }); assert.deepEqual([u.etapa, u.roteiro, u.angulo, u.roteiros], ['aprovacao-roteiro', TRES[0].roteiro, null, [{ angulo: null, roteiro: TRES[0].roteiro }]]); assert.equal(aplicar(u, { tipo: 'aprovou' }).etapa, 'aguardando-gravacao'); }
  const e = de({ origem: 'estilo', roteiros: [] }); assert.deepEqual([e.etapa, e.roteiro], ['aguardando-gravacao', TRES[0].roteiro]);
  const n = de({ roteiro: null, roteiros: [] }); assert.deepEqual([n.etapa, n.roteiro, n.roteiros], ['roteiro', null, []]);
});

test('gravar também: outro vídeo com aquele roteiro, sem a ideia nem a abertura', () => {
  const f = { ...gravando(), ideiaId: 'i', abertura: 'Abre', referencia: { titulo: 'R' } }, s = fichaIrma(f, { id: 's', angulo: 'passos', agora: 9 });
  assert.deepEqual([s.id, s.tema, s.etapa, s.roteiro, s.angulo, s.roteiros, s.irmaoDe, s.referencia, s.abertura, 'ideiaId' in s, s.bruto, s.criadaEm], ['s', 'Cobrar (passo a passo)', 'aguardando-gravacao', TRES[1].roteiro, 'passos', [TRES[1]], 'v', { titulo: 'R' }, null, false, null, 9]);
  assert.throws(() => fichaIrma(f, { id: 's', angulo: 'historia' }), /já é o roteiro deste vídeo/); for (const angulo of ['bastidor', undefined]) assert.throws(() => fichaIrma(f, { id: 's', angulo }), /não existe mais/);
  for (const g of [escolhendo(), escrevendo(), aplicar({ ...gravando(), roteiros: TRES.slice(0, 2) }, { tipo: 'mais-angulos' })]) assert.throws(() => fichaIrma(g, { id: 's', angulo: 'passos' }), /Escolha primeiro/);
  for (const etapa of ['bruto-recebido', 'aprovacao-video', 'concluido', 'cancelado']) assert.equal(fichaIrma({ ...f, etapa }, { id: 's', angulo: 'erro' }).angulo, 'erro', etapa);
  // The new one is a video like any other: it asks for angles of its own, and its name does not pile them up.
  const mais = concluir(aplicar(s, { tipo: 'mais-angulos' }), [TRES[1], TRES[0], TRES[2]]); assert.equal(mais.etapa, 'aprovacao-roteiro');
  assert.equal(fichaIrma(aplicar(mais, { tipo: 'aprovou', angulo: 'passos' }), { id: 'x', angulo: 'erro' }).tema, 'Cobrar (erro comum)');
  assert.equal(fichaIrma({ ...f, roteiros: [{ angulo: null, roteiro: rot('de antes') }, TRES[0]] }, { id: 's', angulo: null }).tema, 'Cobrar (roteiro de antes)');
});

test('editar de novo e refazer levam o roteiro escolhido', () => {
  const f = { ...gravando('erro'), etapa: 'concluido', bruto: 'bruto.mp4', irmaoDe: 'outro' }, r = fichaRefeita(f, { id: 'r', tema: 'T' }); assert.deepEqual([r.roteiro.gancho, r.angulo, r.roteiros], ['erro', 'erro', TRES]); assert.equal(outrosAngulos(r).length, 2);
  const { guardada, nova } = separarVersao(f, { idDaGuardada: 'g', tema: 'T (versão 2)', texto: 'x' }); for (const v of [guardada, nova]) assert.deepEqual([v.roteiro.gancho, v.angulo, outrosAngulos(v).length], ['erro', 'erro', 2]);
  assert.deepEqual([guardada.irmaoDe, nova.irmaoDe], [undefined, 'outro']); // one video only answers for "Gravar também"
  const { roteiros, angulo, ...antiga } = f; assert.deepEqual([fichaRefeita(antiga, { id: 'r', tema: 'T' }).roteiro.gancho, outrosAngulos(fichaRefeita(antiga, { id: 'r', tema: 'T' }))], ['erro', []]);
});

test('ajuste que falhou também dá pra desistir: volta pra escolha com tudo como estava', () => {
  const sem = ({ historico, atualizadaEm, ...f }) => f, tres = escolhendo(), escolhido = concluir(aplicar(daAntiga('aguardando-gravacao'), { tipo: 'mais-angulos' }), TRES.with(0, { angulo: 'historia', roteiro: rot('de antes') }));
  // Among three, with one of them already chosen before, and the single script of the 0.9.0.
  for (const [f, angulo] of [[tres, 'passos'], [escolhido, 'historia'], [daAntiga('aprovacao-roteiro'), undefined]]) {
    const r = aplicar(f, { tipo: 'revisar', texto: 'mais curto', angulo }); assert.throws(() => aplicar(r, { tipo: 'desistiu-dos-angulos' }), /não tem um pedido de roteiro pra desistir/); // nothing went wrong
    assert.deepEqual(sem(aplicar(aplicar(r, { tipo: 'falhou', mensagem: 'x' }), { tipo: 'desistiu-dos-angulos' })), sem(f));
  }
  // Stopped there by the 0.9.0 itself, which did not write which one it was.
  const erro = { sala: 'roteiro', mensagem: 'x', em: 1 }, d = aplicar(daAntiga('roteiro', { revisao: 'x', erro }), { tipo: 'desistiu-dos-angulos' }); assert.deepEqual([d.etapa, d.roteiro.gancho, d.revisao, d.erro], ['aprovacao-roteiro', 'de antes', null, null]);
  // A first writing has nothing to keep, even with a request left over from the search.
  for (const revisao of [null, 'só em português']) assert.throws(() => aplicar({ ...escrevendo(), revisao, erro }, { tipo: 'desistiu-dos-angulos' }), /não tem um pedido de roteiro pra desistir/);
});

test('pular o Roteiro com vários pra escolher é recusado; com um só, segue com ele', () => {
  const f = escolhendo(), pular = { tipo: 'pular', sala: 'roteiro' }, ajuste = aplicar(aplicar(f, { tipo: 'revisar', texto: 'x', angulo: 'erro' }), { tipo: 'falhou', mensagem: 'x' });
  for (const g of [f, ajuste]) assert.throws(() => aplicar(g, pular), /Escolha qual roteiro você vai gravar\./);
  const u = aplicar(daAntiga('aprovacao-roteiro'), pular); assert.deepEqual([u.etapa, u.roteiro.gancho], ['aguardando-gravacao', 'de antes']);
  assert.equal(aplicar(aplicar(escrevendo(), { tipo: 'falhou', mensagem: 'x' }), pular).etapa, 'aguardando-gravacao'); assert.equal(aplicar(gravando(), { tipo: 'pular', sala: 'postagem' }).etapa, 'aguardando-gravacao');
});

// ---------- A data de cada conteúdo (dataPlanejada) ----------
const PLANO = '2026-11-25T21:00:00.000Z', agendadoPra = quando => { const f = emAgendado({ spc_tt: 'esperando', spc_yt: 'esperando' }); f.publicacao.pedido.quando = quando; return f; };
const mudar = (f, em) => aplicar(f, { tipo: 'mudou-data', em }, AGORA);

test('lerData: um momento com fuso, de hoje em diante; dia solto e data que já passou são recusados', () => {
  assert.equal(lerData(null, AGORA), null); assert.equal(lerData('2026-11-25T18:00:00-03:00', AGORA), PLANO); assert.equal(lerData(PLANO, AGORA), PLANO);
  for (const ruim of ['2026-11-25', '2026-11-25T18:00', 'amanhã', '', 7, {}, undefined, '2026-13-45T18:00:00Z']) assert.throws(() => lerData(ruim, AGORA), /Escolha o dia e a hora/, String(ruim));
  assert.throws(() => lerData('2026-11-18T12:00:00Z', AGORA), /de hoje em diante/);
  const cedo = new Date(new Date(AGORA).setHours(0, 5, 0, 0)).toISOString(); assert.equal(lerData(cedo, AGORA), cedo, 'hoje mais cedo ainda é hoje');
});

test('mudou-data: marca, muda e tira o dia em qualquer etapa antes de sair, sem mudar etapa, histórico nem erro', () => {
  for (const etapa of ['pesquisa', 'roteiro', 'aguardando-gravacao', 'editando', 'exportando', 'aprovacao-pacote', 'pronto-pra-postar']) {
    const f = { ...noPacote(), etapa, erro: { sala: 'x', mensagem: 'y', em: 1 } }, g = mudar(f, PLANO);
    assert.deepEqual([g.etapa, g.dataPlanejada, g.historico.length, g.erro], [etapa, PLANO, f.historico.length, f.erro], etapa); assert.equal(mudar(g, null).dataPlanejada, null);
  }
  assert.throws(() => mudar(noPacote(), 'amanhã'), /Escolha o dia e a hora/);
  const velha = noPacote(); delete velha.dataPlanejada; assert.equal(mudar(velha, PLANO).dataPlanejada, PLANO);
});

test('mudou-data: agendado, publicando e o que já saiu', () => {
  assert.throws(() => mudar(agendadoPra(FUTURO), null), { message: 'Cancele o agendamento primeiro.' }); assert.throws(() => mudar(agendadoPra(FUTURO), PLANO), /agendamento/, 'sem passar pelo serviço, a data dele seria outra');
  assert.throws(() => mudar(agendadoPra(null), null), /já está sendo publicado/);
  const pub = aplicar(noPacote(), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: FUTURO } }, AGORA); assert.throws(() => mudar(pub, PLANO), /já está sendo publicado/);
  assert.throws(() => mudar({ ...noPacote(), etapa: 'concluido' }, PLANO), /já saiu/);
});

test('remarcou: a data que o serviço confirmou, só no agendado', () => {
  const f = aplicar(agendadoPra(FUTURO), { tipo: 'remarcou', em: PLANO, conferir: AGORA }, AGORA); assert.equal(f.etapa, 'agendado'); assert.equal(f.publicacao.pedido.quando, PLANO); assert.equal(f.publicacao.conferirData, AGORA);
  const g = aplicar(f, { tipo: 'remarcou', em: PLANO, conferir: null }, AGORA); assert.equal('conferirData' in g.publicacao, false); assert.equal(g.historico.length, f.historico.length);
  assert.throws(() => aplicar(noPacote(), { tipo: 'remarcou', em: PLANO }, AGORA), /não está agendado/);
});

test('cancelar o agendamento deixa a data dele como plano; o "Publicar agora" cancelado fica com o plano que tinha', () => {
  const f = aplicar({ ...agendadoPra(PLANO), dataPlanejada: FUTURO }, { tipo: 'cancelou-agendamento' }, AGORA); assert.equal(f.publicacao, null); assert.equal(f.dataPlanejada, PLANO);
  assert.equal(aplicar({ ...agendadoPra(null), dataPlanejada: FUTURO }, { tipo: 'cancelou-agendamento' }, AGORA).dataPlanejada, FUTURO);
});

test('publicação que falhou deixa a data como plano, nas duas portas de volta pra aprovação', () => {
  const f = aplicar(agendadoPra(PLANO), { tipo: 'publicou', resultados: [TT_ERRO, YT_ERRO] }, AGORA); assert.equal(f.etapa, 'aprovacao-pacote'); assert.equal(f.dataPlanejada, PLANO);
  let g = aplicar(noPacote(), { tipo: 'aprovou', publicar: { contas: CONTAS, quando: PLANO } }, AGORA); g = aplicar(aplicar(g, { tipo: 'falhou', mensagem: 'x' }, AGORA), { tipo: 'voltar-pra-aprovacao' }, AGORA); assert.equal(g.dataPlanejada, PLANO);
  assert.equal(aplicar(agendadoPra(null), { tipo: 'publicou', resultados: [TT_ERRO, YT_ERRO] }, AGORA).dataPlanejada, null, 'sem agendamento nem plano, não se inventa data');
});

test('o plano se cumpre quando sai: a próxima versão não nasce atrasada', () => {
  const comPlano = { ...agendadoPra(PLANO), dataPlanejada: PLANO }, f = aplicar(comPlano, { tipo: 'publicou', resultados: [TT_OK, YT_ERRO] }, AGORA); assert.equal(f.etapa, 'aguardando-numeros'); assert.equal(f.dataPlanejada, null);
  const mao = aplicar({ ...aplicar(noPacote(), { tipo: 'aprovou' }, AGORA), dataPlanejada: PLANO }, { tipo: 'postado' }, AGORA); assert.equal(mao.dataPlanejada, null);
});

test('o trabalho que termina, a etapa que anda e a legenda refeita não mexem na data', () => {
  let f = { ...criarFicha({ id: 'p1', porta: 'bruto', bruto: 'b.mp4', agora: AGORA, dataPlanejada: PLANO }) };
  for (const ev of [{ tipo: 'concluiu' }, { tipo: 'escolhas-prontas' }, { tipo: 'concluiu' }, { tipo: 'aprovou' }, { tipo: 'concluiu' }, { tipo: 'concluiu', dados: { postagem: POST } }, { tipo: 'revisar', texto: 'x' }, { tipo: 'falhou', mensagem: 'x' }, { tipo: 'tentar-de-novo' }, { tipo: 'concluiu', dados: { postagem: POST } }, { tipo: 'aprovou' }]) {
    f = aplicar(f, ev, AGORA); assert.equal(f.dataPlanejada, PLANO, ev.tipo);
  }
  assert.equal(f.etapa, 'pronto-pra-postar');
});

test('criar já com data: vídeo, carrossel e ideia; sem ela, null', () => {
  assert.equal(novo().dataPlanejada, null); assert.equal(novo({ dataPlanejada: PLANO }).dataPlanejada, PLANO);
  assert.equal(criarCarrossel({ id: 'c', tema: 'T' }).dataPlanejada, null); assert.equal(criarCarrossel({ id: 'c', tema: 'T', dataPlanejada: PLANO }).dataPlanejada, PLANO);
  assert.equal(fichaDaIdeia({ id: 'i', ideia: { id: 'x', titulo: 'T' }, dataPlanejada: PLANO }).dataPlanejada, PLANO);
});

test('Editar de novo: a marca do envio perdido vai com a versão nova, com o nome de antes', () => {
  const f = { ...aplicar(noPacote(), { tipo: 'aprovou' }, AGORA), envioAnterior: { semResposta: true }, refazerOpcao: 1 }, { guardada, nova } = separarVersao(f, { idDaGuardada: 'g', tema: 'T', texto: 'x', agora: AGORA });
  assert.equal('envioAnterior' in guardada, false); assert.deepEqual(nova.envioAnterior, { semResposta: true, nome: `${f.id}:1` }); assert.equal(nova.tentativasPublicacao, 1, 'e a versão nova ganha o nome dela');
  for (const x of [guardada, nova]) assert.equal('refazerOpcao' in x, false, 'o pedido de uma legenda não passa pra nenhuma das duas');
});

test('Editar de novo e Gravar também: a data fica com quem ainda vai sair', () => {
  const pronto = { ...aplicar(noPacote(), { tipo: 'aprovou' }, AGORA), dataPlanejada: PLANO }, { guardada, nova } = separarVersao(pronto, { idDaGuardada: 'g', tema: 'T', texto: 'x', agora: AGORA });
  assert.equal(nova.dataPlanejada, PLANO); assert.equal(guardada.dataPlanejada, null);
  assert.equal(fichaRefeita({ ...pronto, etapa: 'aprovacao-video' }, { id: 'n', tema: 'T' }).dataPlanejada, PLANO, 'a de antes vai pra Cancelados');
  assert.equal(fichaRefeita(pronto, { id: 'n', tema: 'T' }).dataPlanejada, null, 'a de antes ainda vai sair, no dia dela');
  const dois = { ...criarFicha({ id: 'v', porta: 'ideia', tema: 'T', pular: ['pesquisa'], agora: 1, dataPlanejada: PLANO }), etapa: 'aguardando-gravacao', angulo: 'historia', roteiro: { gancho: 'a' }, roteiros: [{ angulo: 'historia', roteiro: { gancho: 'a' } }, { angulo: 'erro', roteiro: { gancho: 'b' } }] };
  assert.equal(fichaIrma(dois, { id: 'i', angulo: 'erro' }).dataPlanejada, null);
});
test('TikTok entregue: ela diz que publicou, e pode desdizer', () => {
  const c = (plataforma, status = 'publicado') => ({ plataforma, status }), f = { ...novo(), etapa: 'aguardando-numeros', publicacao: { contas: { t: c('tiktok'), i: c('instagram'), k: c('tiktok', 'falhou') } } }, dizer = (g, conta, mais) => aplicar(g, { tipo: 'publicou-no-tiktok', conta, ...mais });
  const g = dizer(f, 't'); assert.equal(g.publicacao.contas.t.publicou, true); assert.equal(g.etapa, f.etapa); assert.equal(dizer(g, 't', { nao: true }).publicacao.contas.t.publicou, undefined); for (const x of ['i', 'k', 'z']) assert.throws(() => dizer(f, x), /rascunho/);
});
