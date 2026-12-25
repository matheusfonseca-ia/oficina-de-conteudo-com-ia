import { paginasFalsas } from './fixtures/paginas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Orquestrador } from '../lib/orquestrador.mjs';
import { ExecutionLimiter } from '../lib/execution.mjs';
import { arqPrevia, previaEm } from '../lib/previa.mjs';
import { criarFicha, aplicar } from '../lib/ficha.mjs';
import { lerAprendizados } from '../lib/aprendizados.mjs';
import { Cronometro } from '../lib/cronometro.mjs';

const FAKE = path.resolve('tests/fixtures/claude-falso.mjs');

const PULAR = ['pesquisa', 'roteiro', 'analise'];
function montar(runners, config = {}, extra = {}) {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-orq-'));
  const store = new FichasStore(dados); store.garantirPastas();
  const nova = (id, etapa = 'bruto-recebido') => { fs.mkdirSync(store.pasta(id)); return store.salvar({ ...criarFicha({ id, porta: 'bruto', bruto: 'bruto.mp4', pular: PULAR, agora: 1 }), etapa }); };
  const o = new Orquestrador({ store, config, cerebroDir: store.cerebroDir, runners: { baixarPagina: paginasFalsas(), ...runners }, ...extra });
  return { store, o, nova };
}

test('bruto-recebido runs PREPARAR and stops at escolhas-edicao with the session saved', async () => {
  const chamadas = [];
  const { store, o, nova } = montar({ edicao: async ({ comando }) => { chamadas.push(comando); return { estado: { etapa: 'aguardando-escolhas' }, sessao: 'S1' }; } });
  nova('a'); o.acordar(); await o.esperarOcioso();
  assert.deepEqual(chamadas, ['PREPARAR']);
  const f = store.carregar('a'); assert.equal(f.etapa, 'escolhas-edicao'); assert.equal(f.edicao.sessao, 'S1');
});

test('escolhas → editando → aprovacao-video → revisar sends REVISAR: text → aprovar → exportando → postagem', async () => {
  const chamadas = [];
  const { store, o, nova } = montar({
    edicao: async ({ comando }) => { chamadas.push(comando); return { estado: { etapa: comando === 'EXPORTAR' ? 'exportado' : 'revisao' }, sessao: 'S1' }; },
    postagem: async () => ({ legenda: 'L', hashtags: [], horario: '2099-01-01T21:00:00.000Z', motivoHorario: '' }),
  });
  nova('a', 'escolhas-edicao');
  o.evento('a', { tipo: 'escolhas-prontas' }); await o.esperarOcioso();
  assert.equal(store.carregar('a').etapa, 'aprovacao-video');
  o.evento('a', { tipo: 'revisar', texto: 'legenda maior' }); await o.esperarOcioso();
  o.evento('a', { tipo: 'aprovou' }); await o.esperarOcioso();
  assert.deepEqual(chamadas, ['ESCOLHAS_PRONTAS', 'REVISAR: legenda maior', 'EXPORTAR']);
  const f = store.carregar('a'); assert.equal(f.etapa, 'aprovacao-pacote'); assert.equal(f.postagem.legenda, 'L');
});

test('a failing room records the error and does not loop; tentar-de-novo runs again', async () => {
  let vezes = 0;
  const { store, o, nova } = montar({ edicao: async () => { vezes++; throw new Error('Falta o FFmpeg'); } });
  nova('a'); o.acordar(); await o.esperarOcioso(); o.acordar(); await o.esperarOcioso();
  assert.equal(vezes, 1); assert.equal(store.carregar('a').erro.mensagem, 'Falta o FFmpeg');
  o.evento('a', { tipo: 'tentar-de-novo' }); await o.esperarOcioso();
  assert.equal(vezes, 2);
});

test('two videos in edição run one after the other, never at the same time', async () => {
  let ativos = 0, maximo = 0;
  const { o, nova } = montar({ edicao: async () => { ativos++; maximo = Math.max(maximo, ativos); await new Promise(r => setTimeout(r, 30)); ativos--; return { estado: { etapa: 'aguardando-escolhas' }, sessao: 'S' }; } });
  nova('a'); nova('b'); o.acordar(); await o.esperarOcioso();
  assert.equal(maximo, 1);
});

test('naFila tells the video that waits for the room from the one being worked on', async () => {
  let soltar; const espera = new Promise(r => { soltar = r; });
  const { o, nova } = montar({ edicao: async () => { await espera; return { estado: { etapa: 'aguardando-escolhas' }, sessao: 'S' }; } });
  nova('a'); nova('b'); o.acordar(); await new Promise(r => setImmediate(r));
  assert.deepEqual(['a', 'b'].map(id => [o.ocupado(id), o.naFila(id)]).sort(), [[true, false], [true, true]]);
  soltar(); await o.esperarOcioso();
  assert.equal(o.naFila('a') || o.naFila('b'), false);
});

test('retomar after a restart picks up fichas left in a work etapa', async () => {
  const chamadas = [];
  const { store, o, nova } = montar({ edicao: async ({ comando }) => { chamadas.push(comando); return { estado: { etapa: 'revisao' }, sessao: 'S1' }; } });
  const f = nova('a', 'editando'); store.salvar({ ...f, edicao: { sessao: 'S1' } });
  o.retomar(); await o.esperarOcioso();
  assert.deepEqual(chamadas, ['ESCOLHAS_PRONTAS']); assert.equal(store.carregar('a').etapa, 'aprovacao-video');
});

test('andamento exposes the live estado.json of the running edição', async () => {
  let liberar; const segura = new Promise(r => { liberar = r; });
  const { store, o, nova } = montar({ edicao: async ({ pastaVideo }) => {
    // A Máquina nunca escreve no mesmo milissegundo em que o trabalho começa; o mtime do arquivo tem
    // resolução de ~1 ms e pode cair um pouco antes do Date.now() do início, o que fazia o teste falhar às vezes.
    await new Promise(r => setTimeout(r, 10));
    fs.mkdirSync(path.join(pastaVideo, 'edit'), { recursive: true });
    fs.writeFileSync(path.join(pastaVideo, 'edit', 'estado.json'), JSON.stringify({ etapa: 'montando', progresso: 0.5, mensagem: 'Cortando' }));
    await segura; return { estado: { etapa: 'aguardando-escolhas' }, sessao: 'S' };
  } });
  nova('a'); o.acordar();
  for (let i = 0; i < 200 && !o.andamento('a'); i++) await new Promise(r => setTimeout(r, 10)); // espera a condição, não um tempo fixo
  assert.equal(o.ocupado('a'), true); assert.deepEqual(o.andamento('a'), { progresso: 0.5, mensagem: 'Cortando' });
  liberar(); await o.esperarOcioso(); assert.equal(o.andamento('a'), null);
});

test('andamento ignores the estado.json left by the previous run until this run writes a new one', async () => {
  let liberar; const segura = new Promise(r => { liberar = r; });
  let escrever;
  const { o, nova } = montar({ edicao: async ({ pastaVideo }) => {
    await new Promise(r => { escrever = r; });
    fs.writeFileSync(path.join(pastaVideo, 'edit', 'estado.json'), JSON.stringify({ etapa: 'montando', progresso: 0.2, mensagem: 'Cortando' }));
    await segura; return { estado: { etapa: 'revisao' }, sessao: 'S' };
  } });
  nova('a', 'editando');
  const arq = path.join(o.store.pasta('a'), 'edit', 'estado.json');
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  fs.writeFileSync(arq, JSON.stringify({ etapa: 'aguardando-escolhas', progresso: 1, mensagem: 'Pronto pra você escolher formato e estilo' }));
  const antes = new Date(Date.now() - 60000); fs.utimesSync(arq, antes, antes);
  o.acordar(); await new Promise(r => setTimeout(r, 20));
  assert.equal(o.andamento('a'), null);
  escrever(); await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(o.andamento('a'), { progresso: 0.2, mensagem: 'Cortando' });
  liberar(); await o.esperarOcioso();
});

test('a store.salvar that throws inside the failure path is not an unhandled rejection; the office keeps working', async () => {
  const soltas = []; const pegar = e => soltas.push(e); process.on('unhandledRejection', pegar);
  const erroOriginal = console.error; console.error = () => {};
  try {
    let quebrar = true, vezesA = 0;
    const { store, o, nova } = montar({ edicao: async ({ ficha }) => { if (ficha.id === 'a') { vezesA++; throw new Error('Falta o FFmpeg'); } return { estado: { etapa: 'aguardando-escolhas' }, sessao: 'S' }; } });
    const salvar = store.salvar.bind(store);
    store.salvar = f => { if (quebrar && f.erro) throw new Error('disco ocupado'); return salvar(f); };
    nova('a'); o.acordar(); await o.esperarOcioso();
    await new Promise(r => setTimeout(r, 20));
    assert.deepEqual(soltas, []);
    quebrar = false;
    nova('b'); o.acordar(); await o.esperarOcioso();
    assert.equal(store.carregar('b').etapa, 'escolhas-edicao');
    assert.equal(vezesA, 1); // a ficha que quebrou não entra em laço
  } finally { process.off('unhandledRejection', pegar); console.error = erroOriginal; }
});

test('pararTudo kills the running Claude child and leaves the ficha without error, ready for retomar', { timeout: 20000 }, async () => {
  const config = { claude: { command: process.execPath, prefixArgs: [FAKE] }, skillsDir: '/s', maquinaDir: '/m', modeloEdicao: null };
  const { store, o, nova } = montar({}, config);
  const arqPid = path.join(os.tmpdir(), `esc-pid-${process.pid}-${Date.now()}`);
  process.env.OFC_TEST_MODO = 'lento'; process.env.OFC_TEST_PID = arqPid;
  try {
    nova('a'); o.acordar();
    for (let i = 0; i < 200 && !fs.existsSync(arqPid); i++) await new Promise(r => setTimeout(r, 25));
    const pid = Number(fs.readFileSync(arqPid, 'utf8'));
    assert.ok(pid > 0);
    await o.pararTudo();
    assert.throws(() => process.kill(pid, 0), /ESRCH/);
    const f = store.carregar('a'); assert.equal(f.erro, null); assert.equal(f.etapa, 'bruto-recebido');
    assert.equal(o.rodando.size, 0);
    o.acordar(); assert.equal(o.rodando.size, 0); // depois de parar, nada novo começa
  } finally { delete process.env.OFC_TEST_MODO; delete process.env.OFC_TEST_PID; fs.rmSync(arqPid, { force: true }); }
});

test('an edited video gets its preview by itself, and a new one after each change; exported, it goes away', async () => {
  const feitas = [];
  const { store, o, nova } = montar({ edicao: async ({ comando }) => ({ estado: { etapa: comando === 'EXPORTAR' ? 'exportado' : 'revisao' }, sessao: 'S' }), postagem: async () => ({ legenda: 'L' }),
    previa: async ({ pastaVideo, aoAndar }) => { aoAndar(0.5); feitas.push({ ...o.andamento('a'), naFila: o.naFila('a'), havia: previaEm(pastaVideo) }); fs.mkdirSync(path.join(pastaVideo, 'edit'), { recursive: true }); fs.writeFileSync(arqPrevia(pastaVideo), 'v'); } });
  nova('a', 'editando'); o.acordar(); await o.esperarOcioso();
  assert.equal(store.carregar('a').etapa, 'aprovacao-video'); assert.ok(previaEm(store.pasta('a')));
  o.acordar(); assert.equal(o.ocupado('a'), false); // it is there: nothing to do
  o.evento('a', { tipo: 'revisar', texto: 'legenda maior' }); await o.esperarOcioso();
  const uma = { progresso: 0.5, mensagem: 'Montando a prévia pra você assistir', naFila: false, havia: null }; assert.deepEqual(feitas, [uma, uma]);
  o.evento('a', { tipo: 'aprovou' }); await o.esperarOcioso();
  assert.equal(store.carregar('a').etapa, 'aprovacao-pacote'); assert.equal(previaEm(store.pasta('a')), null); assert.equal(feitas.length, 2);
});

test('a preview that fails does not hold the video: no loop, try again when asked, approving still works', async () => {
  let vezes = 0; const { store, o, nova } = montar({ edicao: async () => ({ estado: { etapa: 'exportado' }, sessao: 'S' }), postagem: async () => ({ legenda: 'L' }), previa: async () => { vezes++; throw new Error('sem projeto'); } });
  nova('a', 'aprovacao-video'); o.acordar(); await o.esperarOcioso(); o.acordar(); await o.esperarOcioso();
  assert.equal(vezes, 1); assert.equal(store.carregar('a').erro, null);
  o.refazerPrevia('a'); await o.esperarOcioso(); assert.equal(vezes, 2);
  nova('b', 'concluido'); assert.throws(() => o.refazerPrevia('b'), /não está esperando revisão/);
  o.evento('a', { tipo: 'aprovou' }); await o.esperarOcioso(); assert.equal(store.carregar('a').etapa, 'aprovacao-pacote');
});

test('the preview does not wait for the Edição, and cancelling the edit stops it', async () => {
  let soltar, parada = null;
  const { store, o, nova } = montar({ edicao: async () => { await new Promise(r => { soltar = r; }); return { estado: { etapa: 'aguardando-escolhas' }, sessao: 'S' }; },
    previa: ({ signal }) => new Promise((_, falha) => signal.addEventListener('abort', () => { parada = signal.reason.message; falha(signal.reason); })) });
  nova('a'); nova('b', 'aprovacao-video'); o.acordar(); await new Promise(r => setImmediate(r));
  assert.equal(o.naFila('a'), false); assert.equal(o.naFila('b'), false);
  assert.throws(() => o.evento('b', { tipo: 'aprovou' }), /ainda está trabalhando/);
  o.evento('b', { tipo: 'cancelou-edicao' }); await new Promise(r => setImmediate(r));
  assert.match(parada, /cancelada/); assert.equal(store.carregar('b').etapa, 'cancelado'); soltar(); await o.esperarOcioso();
});

const REF = { titulo: 'A', url: 'https://a', porQueFuncionou: 'x' };
const ROT = { titulo: 'T', gancho: 'G', desenvolvimento: ['d'], cta: 'C', duracaoSegundos: 30 };
const UM = { roteiros: [{ angulo: null, roteiro: ROT }], roteiro: ROT };
function ideia(store, id = 'i') {
  fs.mkdirSync(store.pasta(id));
  return store.salvar(criarFicha({ id, porta: 'ideia', tema: 'IA', pular: ['analise'], agora: 1 }));
}

test('ideia: pesquisa → escolha → roteiro → aprovação → aguardando-gravacao, each room once, with the chosen reference', async () => {
  const chamadas = [];
  const { store, o } = montar({
    pesquisa: async ({ cerebroDir }) => { chamadas.push('pesquisa'); assert.ok(cerebroDir); return { referencias: [REF] }; },
    roteiro: async ({ ficha }) => { chamadas.push('roteiro:' + (ficha.referencia?.titulo || '-')); return UM; },
  });
  ideia(store); o.acordar(); await o.esperarOcioso();
  assert.equal(store.carregar('i').etapa, 'escolha-referencia');
  o.evento('i', { tipo: 'escolheu-referencia', indice: 0 }); await o.esperarOcioso();
  assert.equal(store.carregar('i').etapa, 'aprovacao-roteiro'); assert.deepEqual(store.carregar('i').roteiro, ROT);
  o.evento('i', { tipo: 'aprovou' }); await o.esperarOcioso();
  assert.equal(store.carregar('i').etapa, 'aguardando-gravacao');
  assert.deepEqual(chamadas, ['pesquisa', 'roteiro:A']);
});

test('a failing pesquisa stops with the error and can be skipped to roteiro', async () => {
  const { store, o } = montar({ pesquisa: async () => { throw new Error('A Pesquisa não achou referências.'); }, roteiro: async () => UM });
  ideia(store); o.acordar(); await o.esperarOcioso();
  const f = store.carregar('i'); assert.equal(f.etapa, 'pesquisa'); assert.match(f.erro.mensagem, /não achou/);
  o.evento('i', { tipo: 'pular', sala: 'pesquisa' }); await o.esperarOcioso();
  assert.equal(store.carregar('i').etapa, 'aprovacao-roteiro');
});

test('revisar records the adjustment for pesquisa, roteiro and postagem, never for edição', async () => {
  const { store, o, nova } = montar({
    pesquisa: async () => ({ referencias: [REF] }), roteiro: async () => UM,
    edicao: async () => ({ estado: { etapa: 'revisao' }, sessao: 'S' }),
  });
  ideia(store); o.acordar(); await o.esperarOcioso();
  o.evento('i', { tipo: 'revisar', texto: 'só em português' }); await o.esperarOcioso();
  o.evento('i', { tipo: 'escolheu-referencia', indice: null }); await o.esperarOcioso();
  o.evento('i', { tipo: 'revisar', texto: 'gancho mais curto' }); await o.esperarOcioso();
  assert.match(lerAprendizados(store.cerebroDir, 'pesquisa'), /só em português/);
  assert.match(lerAprendizados(store.cerebroDir, 'roteiro'), /gancho mais curto/);
  nova('e', 'aprovacao-video');
  o.evento('e', { tipo: 'revisar', texto: 'legenda maior' }); await o.esperarOcioso();
  assert.equal(fs.existsSync(path.join(store.cerebroDir, 'aprendizados', 'edicao.md')), false);
});

test('depois da exportação vem a Postagem; um vídeo parado na antiga sala de Capa segue sozinho ao abrir a Oficina', async () => {
  let posts = 0;
  const { store, o, nova } = montar({
    edicao: async () => ({ estado: { etapa: 'exportado' }, sessao: 'S1' }),
    postagem: async () => { posts++; return { legenda: 'L', hashtags: [], horario: '2099-01-01T21:00:00.000Z', motivoHorario: '' }; },
  });
  nova('a', 'exportando'); nova('velho', 'capa');
  o.retomar(); await o.esperarOcioso();
  assert.equal(store.carregar('a').etapa, 'aprovacao-pacote'); assert.equal(store.carregar('velho').etapa, 'aprovacao-pacote'); assert.equal(posts, 2);
});

test('aprendizado da Análise: só vai pro Cérebro quando o dono aprova, com o texto dele e o link do post', async () => {
  const { store, o } = montar({});
  const leitura = { ...LEITURA_7D, links: { tiktok: 'https://exemplo.com/p' }, aprendizado: 'Comece com um número.', decisao: null };
  naAnalise(store); store.salvar({ ...store.carregar('n'), etapa: 'concluido', analise: { proxima: null, leituras: [{ ...leitura, marco: '48h' }, leitura] } });
  const arq = path.join(store.cerebroDir, 'o-que-funcionou.md');
  o.evento('n', { tipo: 'decidiu-aprendizado', marco: '48h', decisao: 'recusar' }); assert.equal(fs.existsSync(arq), false);
  const f = o.evento('n', { tipo: 'decidiu-aprendizado', marco: '7d', decisao: 'aprovar', texto: 'Comece com um número grande.' });
  assert.deepEqual(f.analise.leituras.map(l => l.decisao), ['recusado', 'aprovado']); assert.equal(f.etapa, 'concluido');
  assert.match(fs.readFileSync(arq, 'utf8'), /\[vídeo\]: Comece com um número grande\. \(https:\/\/exemplo\.com\/p\)/);
  assert.throws(() => o.evento('n', { tipo: 'decidiu-aprendizado', marco: '7d', decisao: 'aprovar' }), /já foi aprovado/);
  assert.equal(o.evento('n', { tipo: 'decidiu-aprendizado', marco: '48h', decisao: 'recuperar' }).analise.leituras[0].decisao, null);
});

// ---------- Etapa 4: publicar e Análise ----------

const TT = { id: 'spc_tt', plataforma: 'tiktok', usuario: '@teste' };
// Ficha na aprovação do post, aprovada pra publicar: fica em `publicando`, com o registro do pedido.
function publicando(store, id = 'p') {
  fs.mkdirSync(store.pasta(id));
  const base = { ...criarFicha({ id, porta: 'bruto', bruto: 'bruto.mp4', pular: PULAR, agora: 1 }), etapa: 'aprovacao-pacote', postagem: { legenda: 'Oi', hashtags: [], horario: null } };
  return store.salvar(aplicar(base, { tipo: 'aprovou', publicar: { contas: [TT], quando: null } }));
}
const registro = (ficha, postId = 'sp_1') => ({ ...ficha.publicacao, tentativas: 1, postIds: [postId], pendentes: [],
  contas: { spc_tt: { plataforma: 'tiktok', usuario: '@teste', status: 'esperando', postId, idNaRede: null, link: null, erro: null } } });
const LEITURA_7D = { marco: '7d', em: '2026-11-22T12:00:00.000Z', numeros: { porRede: {}, total: {} }, links: {}, resumo: 'Foi bem.', funcionou: ['a'], melhorar: ['b'], nota: 4 };
// Ficha já na etapa `analise`, esperando a leitura de `marco`.
function naAnalise(store, id = 'n', marco = '7d') {
  fs.mkdirSync(store.pasta(id));
  return store.salvar({ ...criarFicha({ id, porta: 'bruto', bruto: 'bruto.mp4', pular: PULAR.filter(s => s !== 'analise'), agora: 1 }), etapa: 'analise',
    publicacao: { publicadoEm: '2026-11-15T12:00:00.000Z', contas: {} }, analise: { proxima: marco, leituras: [] } });
}

test('publicando: o runner de publicar recebe a ficha e o registro volta pra ficha, que fica agendado', async () => {
  let recebido;
  const { store, o } = montar({ publicar: async args => { recebido = args; return registro(args.ficha); } });
  publicando(store); o.acordar(); await o.esperarOcioso();
  const f = store.carregar('p');
  assert.equal(f.etapa, 'agendado'); assert.equal(f.erro, null);
  assert.equal(f.publicacao.contas.spc_tt.status, 'esperando'); assert.equal(f.publicacao.tentativas, 1);
  assert.equal(recebido.ficha.id, 'p'); assert.ok(recebido.signal instanceof AbortSignal); assert.ok(recebido.pastaVideo);
});

test('publicando: falha do runner marca erro na ficha e tentar-de-novo roda de novo', async () => {
  let vezes = 0;
  const { store, o } = montar({ publicar: async args => { vezes++; if (vezes === 1) throw new Error('Conecte o Post for Me'); return registro(args.ficha); } });
  publicando(store); o.acordar(); await o.esperarOcioso();
  let f = store.carregar('p'); assert.equal(f.etapa, 'publicando'); assert.match(f.erro.mensagem, /Conecte o Post for Me/);
  o.evento('p', { tipo: 'tentar-de-novo' }); await o.esperarOcioso();
  assert.equal(store.carregar('p').etapa, 'agendado'); assert.equal(vezes, 2);
});

test('publicando usa a fila da Postagem: dois envios nunca ao mesmo tempo', async () => {
  let ativos = 0, maximo = 0;
  const { store, o } = montar({ publicar: async args => { ativos++; maximo = Math.max(maximo, ativos); await new Promise(r => setTimeout(r, 30)); ativos--; return registro(args.ficha); } });
  publicando(store, 'p1'); publicando(store, 'p2'); o.acordar(); await o.esperarOcioso();
  assert.equal(maximo, 1); assert.equal(store.carregar('p1').etapa, 'agendado'); assert.equal(store.carregar('p2').etapa, 'agendado');
});

test('publicando: fechar a Oficina no meio do envio não marca erro; o retomar() continua', async () => {
  let vezes = 0;
  const { store, o } = montar({ publicar: async args => { vezes++; if (vezes === 1) await new Promise((_, rej) => args.signal.addEventListener('abort', () => rej(args.signal.reason), { once: true })); return registro(args.ficha); } });
  publicando(store); o.acordar();
  for (let i = 0; i < 100 && vezes === 0; i++) await new Promise(r => setTimeout(r, 10));
  await o.pararTudo();
  const f = store.carregar('p'); assert.equal(f.etapa, 'publicando'); assert.equal(f.erro, null);
  const o2 = new Orquestrador({ store, config: {}, cerebroDir: store.cerebroDir, runners: { publicar: async args => registro(args.ficha) } });
  o2.retomar(); await o2.esperarOcioso();
  assert.equal(store.carregar('p').etapa, 'agendado');
});

test('analise: o runner recebe o cerebroDir; uma leitura de 7d conclui o vídeo', async () => {
  let recebido;
  const { store, o } = montar({ analise: async args => { recebido = args; return { leitura: LEITURA_7D }; } });
  naAnalise(store); o.acordar(); await o.esperarOcioso();
  const f = store.carregar('n');
  assert.equal(f.etapa, 'concluido'); assert.equal(f.analise.leituras.length, 1); assert.equal(f.analise.leituras[0].marco, '7d');
  assert.equal(recebido.cerebroDir, store.cerebroDir); assert.equal(recebido.ficha.id, 'n');
});

test('analise: { adiar: true } volta pra aguardando-numeros, sem leitura e sem erro; o aviso só liga quando a chave foi recusada', async () => {
  const avisos = [];
  const motivos = ['CHAVE', 'SEM_CONEXAO'];
  const { store, o } = montar({ analise: async () => ({ adiar: true, motivo: motivos.shift() }) }, {}, { aoAdiar: m => avisos.push(m) });
  naAnalise(store, 'a'); o.acordar(); await o.esperarOcioso();
  let f = store.carregar('a');
  assert.equal(f.etapa, 'aguardando-numeros'); assert.equal(f.analise.leituras.length, 0); assert.equal(f.erro, null);
  naAnalise(store, 'b'); o.acordar(); await o.esperarOcioso();
  assert.equal(store.carregar('b').etapa, 'aguardando-numeros');
  assert.deepEqual(avisos, ['CHAVE', 'SEM_CONEXAO']);
});

test('analise: sem runner injetado usa a leitura de verdade, que sem chave do Post for Me adia sem erro', async () => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-orq-dados-'));
  const motivos = [];
  const { store, o } = montar({}, { dados }, { aoAdiar: m => motivos.push(m) });
  naAnalise(store, 'a', '48h'); o.acordar(); await o.esperarOcioso();
  const f = store.carregar('a');
  assert.equal(f.etapa, 'aguardando-numeros'); assert.equal(f.erro, null); assert.equal(f.analise.leituras.length, 0);
  assert.deepEqual(motivos, ['SEM_CHAVE']);
});

test('a Análise tem a sua própria fila de uma ficha por vez', () => {
  const { o } = montar({});
  assert.ok(o.limites.analise instanceof ExecutionLimiter); assert.notEqual(o.limites.analise, o.limites.postagem);
});

// A room that only stops when it is told to, like the real Claude child.
const ateParar = (chamadas = []) => ({ comando, signal }) => new Promise((ok, falha) => { chamadas.push(comando); signal.addEventListener('abort', () => setTimeout(() => falha(signal.reason), 20), { once: true }); });

test('cancelar no meio da edição para a sala, não marca erro e libera a vez do próximo', async () => {
  const chamadas = [], parar = ateParar(chamadas); let primeira = true;
  const { store, o, nova } = montar({ edicao: a => (primeira ? (primeira = false, parar(a)) : (chamadas.push(a.comando), Promise.resolve({ estado: {}, sessao: 'S' }))) });
  nova('a', 'editando'); o.acordar(); nova('b', 'editando'); o.acordar();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(o.evento('a', { tipo: 'cancelou-edicao' }).etapa, 'cancelado');
  assert.throws(() => o.evento('a', { tipo: 'voltar-pra-edicao' }), /ainda está trabalhando/); // still stopping
  await o.esperarOcioso();
  assert.equal(store.carregar('a').etapa, 'cancelado'); assert.equal(store.carregar('a').erro, null);
  assert.equal(store.carregar('b').etapa, 'aprovacao-video');
  o.evento('a', { tipo: 'voltar-pra-edicao' }); await o.esperarOcioso();
  assert.equal(store.carregar('a').etapa, 'aprovacao-video'); assert.equal(chamadas.length, 3);
});

test('não quero mais este vídeo, com o Roteiro escrevendo: para na hora, e desfazer na mesma hora volta a escrever', async () => {
  let vezes = 0; const { store, o, nova } = montar({ roteiro: ({ signal }) => (++vezes === 1 ? ateParar()({ signal }) : Promise.resolve({ roteiros: [{ angulo: 'passos', roteiro: { titulo: 'T', gancho: 'G', desenvolvimento: ['d'], cta: '' } }] })) });
  nova('a', 'roteiro'); nova('b', 'roteiro'); o.acordar(); await new Promise(r => setTimeout(r, 10)); assert.equal(o.evento('a', { tipo: 'cancelou-edicao' }).etapa, 'cancelado'); assert.equal(o.ocupado('a'), true, 'ainda parando');
  assert.equal(o.evento('a', { tipo: 'voltar-pra-edicao' }).etapa, 'roteiro'); await o.esperarOcioso(); const a = store.carregar('a'); assert.deepEqual([a.etapa, a.erro, vezes], ['aguardando-gravacao', null, 3]); assert.equal(store.carregar('b').etapa, 'aguardando-gravacao', 'e a vez passou pro próximo enquanto isso');
});

test('cancelar um vídeo que ainda está na fila da Edição tira ele da fila', async () => {
  const chamadas = [];
  const { store, o, nova } = montar({ edicao: ateParar(chamadas) });
  nova('a', 'editando'); o.acordar(); nova('b', 'editando'); o.acordar();
  await new Promise(r => setTimeout(r, 10));
  o.evento('b', { tipo: 'cancelou-edicao' }); o.evento('a', { tipo: 'cancelou-edicao' });
  await o.esperarOcioso();
  assert.equal(chamadas.length, 1); assert.equal(store.carregar('b').etapa, 'cancelado');
});

// ---- carousels ----
import { Carrosseis } from '../lib/carrosseis.mjs';
import { Marca } from '../lib/marca.mjs';
import { criarCarrossel } from '../lib/ficha.mjs';
import { ESTILO_PRONTO, renderFalso } from './fixtures/carrossel.mjs';
function comCarrosseis({ runners = {}, estilo = true } = {}) {
  const POST = { opcoes: [{ angulo: 'a', titulo: 't', legenda: 'L', hashtags: [] }], horario: '2099-01-01T21:00:00.000Z', motivoHorario: '' }, m = montar({ postagem: async () => POST, ...runners }, {}), { store, o } = m;
  let aprovado = estilo ? { id: 'e1', versao: 1, nome: 'Meu', pasta: ESTILO_PRONTO } : null; const desenhista = { padrao: () => aprovado, aprovado: () => aprovado, aprovar() { aprovado = { id: 'e1', versao: 1, nome: 'Meu', pasta: ESTILO_PRONTO }; o.acordar(); } };
  const cs = new Carrosseis({ store, desenhista, fotos: null, marca: new Marca(store.dados), cerebroDir: store.cerebroDir, renderizar: renderFalso() }), nos = [];
  o.runners.textoDoCarrossel = runners.textoDoCarrossel || (async ({ ficha }) => { cs.guardar(ficha.id, c => { c.slides = cs.comIds(c, [{ tipo: 'capa', campos: { titulo: `Capa ${c.revisao}` } }, { tipo: 'chamada', campos: { titulo: 'Fim', acao: 'Siga' } }]); }); return { carrossel: cs.resumo(ficha.id), semEstilo: !desenhista.padrao() }; });
  o.runners.montagem = runners.montagem || (async ({ ficha, signal }) => { nos.push(ficha.id); if (!cs.ler(ficha.id).estilo) cs.usarEstilo(ficha.id, desenhista.padrao()); await cs.atualizar(ficha.id, { signal }); return { carrossel: cs.resumo(ficha.id) }; });
  o.ligarCarrosseis({ carrosseis: cs, desenhista, fotos: null, marca: new Marca(store.dados) });
  const novo = id => { fs.mkdirSync(store.pasta(id)); cs.criar(id, { de: 'tema', texto: 'x', objetivo: 'ensinar', chamada: { para: 'seguir', palavra: '' } }); return store.salvar(criarCarrossel({ id, tema: 'x' })); };
  return { ...m, cs, desenhista, novo, nos, etapa: id => store.carregar(id).etapa };
}
test('carrossel anda sozinho do roteiro até a aprovação e só para lá', async () => {
  const { o, novo, etapa, store } = comCarrosseis(); novo('c'); o.acordar(); await o.esperarOcioso(); assert.equal(etapa('c'), 'aprovacao-pacote'); assert.deepEqual(store.carregar('c').historico.map(h => h.etapa), ['roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote']); assert.equal(store.carregar('c').carrossel.legendasVelhas, false);
});
test('montar carrossel não espera um vídeo que está editando', async () => {
  let soltar; const { o, novo, nova, etapa } = comCarrosseis({ runners: { edicao: () => new Promise(r => { soltar = () => r({ sessao: 's' }); }) } }); nova('video', 'editando'); novo('c'); o.acordar(); await o.rodando.get('c'); while (o.rodando.has('c')) await o.rodando.get('c');
  assert.equal(etapa('video'), 'editando'); assert.equal(etapa('c'), 'aprovacao-pacote'); soltar(); await o.pararTudo();
});
test('sem estilo: o texto sai, espera, e aprovar o estilo continua todos os que esperavam', async () => {
  const { o, novo, etapa, desenhista } = comCarrosseis({ estilo: false }); novo('a'); novo('b'); o.acordar(); await o.esperarOcioso(); assert.deepEqual(['a', 'b'].map(etapa), ['esperando-estilo', 'esperando-estilo']); desenhista.aprovar(); await o.esperarOcioso(); assert.deepEqual(['a', 'b'].map(etapa), ['aprovacao-pacote', 'aprovacao-pacote']);
});
test('estilo aprovado enquanto o texto saía não deixa o carrossel parado', async () => {
  const { o, novo, etapa, desenhista, cs } = comCarrosseis({ estilo: false }); const f = novo('a'), texto = o.runners.textoDoCarrossel; o.runners.textoDoCarrossel = async a => { const r = await texto(a); desenhista.aprovar(); return r; }; o.acordar(); await o.esperarOcioso(); assert.equal(etapa(f.id), 'aprovacao-pacote'); assert.ok(cs.ler('a').estilo);
});
test('pedido que falhou: desfazer devolve slides e legendas de antes', async () => {
  const { o, novo, etapa, store, cs } = comCarrosseis(); novo('c'); o.acordar(); await o.esperarOcioso(); const textos = cs.ler('c').slides.map(s => s.campos), legendas = store.carregar('c').postagem; o.runners.montagem = async () => { throw new Error('usage limit reached'); };
  o.pedirNosSlides('c', { texto: 'muda tudo' }); await o.esperarOcioso(); assert.ok(store.carregar('c').erro); assert.notDeepEqual(cs.ler('c').slides.map(s => s.campos), textos);
  o.desfazer('c'); assert.equal(etapa('c'), 'aprovacao-pacote'); assert.equal(store.carregar('c').erro, null); assert.deepEqual(cs.ler('c').slides.map(s => s.campos), textos); assert.deepEqual(store.carregar('c').postagem, legendas); assert.equal(cs.pendente('c'), false);
});
test('desfazer com a sala trabalhando, ou pedido recusado, não perde o ponto de volta', async () => {
  const { o, novo, cs } = comCarrosseis(); novo('c'); o.acordar(); await o.esperarOcioso(); o.pedirNosSlides('c', { texto: 'um' }); assert.throws(() => o.desfazer('c'), /trabalhando/); assert.throws(() => o.pedirNosSlides('c', { texto: 'dois' }), /trabalhando/); await o.esperarOcioso();
  const antes = cs.json('c', 'antes.json'); assert.throws(() => o.pedirNosSlides('c', { texto: ' ' }), /Escreva/); assert.throws(() => o.trocarObjetivo('c', { objetivo: 'xx' }), /objetivo/); assert.deepEqual(cs.json('c', 'antes.json'), antes);
});
test('fechar no meio da montagem não é erro e continua ao abrir', async () => {
  const { o, novo, etapa, store } = comCarrosseis({ runners: { montagem: ({ signal }) => new Promise((_, r) => signal.addEventListener('abort', () => r(signal.reason))) } }); novo('c'); o.acordar(); while (etapa('c') !== 'montando-carrossel' || !o.naVez.has('c')) await new Promise(r => setTimeout(r, 2)); await o.pararTudo(); assert.equal(etapa('c'), 'montando-carrossel'); assert.equal(store.carregar('c').erro, null);
});

// A room that writes what the test says and stays open until the test lets it go.
function motorNaMao() {
  const sala = { comando: null, pasta: null, soltar: null };
  sala.edicao = async ({ pastaVideo, comando }) => { Object.assign(sala, { pasta: pastaVideo, comando }); await new Promise((ok, falha) => { sala.soltar = erro => (erro ? falha(new Error(erro)) : ok()); }); return { estado: {}, sessao: 'S' }; };
  let t = Date.now() + 1000;
  sala.diz = extra => {
    const arq = path.join(sala.pasta, 'edit', 'estado.json'); fs.mkdirSync(path.dirname(arq), { recursive: true });
    fs.writeFileSync(arq, JSON.stringify({ etapa: 'montando', progresso: 0.5, mensagem: 'Cortando', ...extra })); t += 10; fs.utimesSync(arq, new Date(t), new Date(t));
  };
  return sala;
}
const marcas = a => a.passos?.map(p => `${p.nome}:${p.situacao}`);

test('andamento de uma edição completa diz os passos, e o que já foi marcado não desmarca', async () => {
  const previa = async ({ pastaVideo }) => fs.writeFileSync(arqPrevia(pastaVideo), 'v');
  const sala = motorNaMao(), { o, nova } = montar({ edicao: sala.edicao, previa });
  nova('a', 'editando'); o.acordar(); await respiro();
  assert.equal(sala.comando, 'ESCOLHAS_PRONTAS');
  sala.diz({}); assert.deepEqual(o.andamento('a'), { progresso: 0.5, mensagem: 'Cortando' });
  for (const passo of ['transcricao', 'cortes', 'graficos', 'legendas']) { sala.diz({ passo, passos: ['transcricao', 'cortes', 'graficos', 'legendas'] }); o.andamento('a'); }
  assert.deepEqual(marcas(o.andamento('a')), ['Transcrição:feito', 'Cortes:feito', 'Gráficos:feito', 'Legendas:agora']);
  // Back to the cuts, and the list changes halfway: what was marked stays in it.
  sala.diz({ passo: 'cortes', passos: ['transcricao', 'cortes', 'som'], mensagem: 'Ajustando um corte' });
  assert.deepEqual(marcas(o.andamento('a')), ['Transcrição:feito', 'Cortes:agora', 'Gráficos:feito', 'Legendas:feito', 'Som:falta']);
  assert.equal(o.andamento('a').mensagem, 'Ajustando um corte');
  sala.soltar('quebrou'); await o.esperarOcioso();
  // Tried again: a new edit starts with nothing marked.
  o.evento('a', { tipo: 'tentar-de-novo' }); await respiro();
  sala.diz({ passo: 'transcricao', passos: ['transcricao', 'cortes'] });
  assert.deepEqual(marcas(o.andamento('a')), ['Transcrição:agora', 'Cortes:falta']);
  sala.soltar(); await o.esperarOcioso();
});

test('uma escrita sem passos vale a última lista dita pelo motor, sem marcar passo que o formato não usa', async () => {
  const sala = motorNaMao(), { o, nova } = montar({ edicao: sala.edicao, previa: async ({ pastaVideo }) => fs.writeFileSync(arqPrevia(pastaVideo), 'v') });
  nova('a', 'editando'); o.acordar(); await respiro();
  const passos = ['transcricao', 'cortes', 'legendas'], tres = ['Transcrição:feito', 'Cortes:feito', 'Legendas:agora'];
  // The list may come before the first step.
  sala.diz({ passos }); assert.equal(o.andamento('a').passos, undefined);
  sala.diz({ passo: 'transcricao' }); o.andamento('a'); sala.diz({ passo: 'cortes' });
  assert.deepEqual(marcas(o.andamento('a')), ['Transcrição:feito', 'Cortes:agora', 'Legendas:falta']);
  sala.diz({ passo: 'legendas', passos }); assert.deepEqual(marcas(o.andamento('a')), tres);
  sala.diz({}); assert.deepEqual(marcas(o.andamento('a')), tres, 'sem passo nem passos');
  sala.diz({ passo: 'legendas' }); assert.deepEqual(marcas(o.andamento('a')), tres, 'sem passos');
  sala.diz({ passo: 'legendas', passos }); assert.deepEqual(marcas(o.andamento('a')), tres);
  sala.soltar(); await o.esperarOcioso();
});

test('preparar, ajuste, prévia e exportação mostram só a mensagem e a barra', async () => {
  const sala = motorNaMao(), { store, o, nova } = montar({ edicao: sala.edicao, previa: async () => {}, postagem: async () => ({ legenda: 'L' }) });
  for (const [id, etapa, comando, extra] of [['a', 'bruto-recebido', 'PREPARAR'], ['b', 'editando', 'REVISAR: legenda maior', { revisao: 'legenda maior' }], ['c', 'exportando', 'EXPORTAR']]) {
    store.salvar({ ...nova(id, etapa), ...extra });
    o.acordar(); await respiro(); assert.equal(sala.comando, comando);
    sala.diz({ passo: 'cortes', passos: ['cortes'] });
    assert.deepEqual(o.andamento(id), { progresso: 0.5, mensagem: 'Cortando' }, comando);
    sala.soltar('chega'); await o.esperarOcioso();
  }
});

test('o motor terminou e a prévia ainda não começou: a sala já diz que está montando, igual na prévia', async () => {
  const sala = motorNaMao(); let soltar; const { store, o, nova } = montar({ edicao: sala.edicao, previa: async ({ pastaVideo }) => { await new Promise(r => { soltar = r; }); fs.writeFileSync(arqPrevia(pastaVideo), 'v'); }, postagem: async () => ({ legenda: 'L' }) });
  for (const [id, extra] of [['a', {}], ['b', { revisao: 'legenda maior' }]]) {
    store.salvar({ ...nova(id, 'editando'), ...extra }); o.acordar(); await respiro();
    sala.diz({ etapa: 'revisao', progresso: 1, mensagem: 'Pronto pra você assistir', passo: 'conferencia' }); const antes = o.andamento(id);
    assert.deepEqual(antes, { progresso: 0, mensagem: 'Montando a prévia pra você assistir' }); sala.soltar(); await respiro(); assert.deepEqual(o.andamento(id), antes); soltar(); await o.esperarOcioso();
  }
});

// ---- how long each edit takes ----
// A clock that only moves when the test says so: each run of the room and each preview takes a known time.
const MIN = 60e3;
function comTempo({ edicao, previa } = {}) {
  const r = { t: 0 }, anda = min => { r.t += min * MIN; };
  const runners = { edicao: edicao || (async ({ comando }) => { anda({ PREPARAR: 100, ESCOLHAS_PRONTAS: 10, EXPORTAR: 3 }[comando] ?? 4); return { estado: {}, sessao: 'S' }; }),
    previa: previa || (async ({ pastaVideo }) => { anda(1); fs.mkdirSync(path.join(pastaVideo, 'edit'), { recursive: true }); fs.writeFileSync(arqPrevia(pastaVideo), 'v'); }), postagem: async () => ({ legenda: 'L' }) };
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-tempo-')), store = new FichasStore(dados); store.garantirPastas();
  // Opens the Oficina on the same folder: what it knows is what is on the disk.
  const abrir = (outros = {}) => new Orquestrador({ store, config: {}, cerebroDir: store.cerebroDir, runners: { ...runners, ...outros }, cronometro: new Cronometro(dados, { agora: () => r.t }) });
  const nova = (id, etapa = 'escolhas-edicao', duracao = 60) => {
    fs.mkdirSync(path.join(store.pasta(id), 'edit'), { recursive: true });
    if (duracao) fs.writeFileSync(path.join(store.pasta(id), 'edit', 'painel-contexto.json'), JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', duracao }] }));
    return store.salvar({ ...criarFicha({ id, porta: 'bruto', bruto: 'bruto.mp4', pular: PULAR, agora: 1 }), etapa });
  };
  const tempos = (o, tipo) => o.cronometro.amostras(tipo).map(a => [a.ms / MIN, a.gravacaoSeg]);
  return { r, anda, store, abrir, nova, tempos };
}
const presa = () => new Promise(() => {}); // the computer was turned off here: never ends, never says anything
const respiro = () => new Promise(r => setTimeout(r, 10));

test('tempo: a edição vai da escolha até a prévia pronta; ajuste e exportação têm a conta deles e preparar não conta', async () => {
  const { abrir, nova, tempos } = comTempo(), o = abrir();
  nova('v', 'bruto-recebido'); o.acordar(); await o.esperarOcioso(); assert.equal(o.cronometro.andando('v'), null);
  fs.writeFileSync(path.join(o.store.pasta('v'), 'edit', 'painel-contexto.json'), JSON.stringify({ videos: [{ duracao: 90.5 }] }));
  o.evento('v', { tipo: 'escolhas-prontas' }); await o.esperarOcioso(); assert.deepEqual(tempos(o, 'edicao'), [[11, 90.5]]);
  o.evento('v', { tipo: 'revisar', texto: 'legenda maior' }); await o.esperarOcioso();
  o.evento('v', { tipo: 'aprovou' }); await o.esperarOcioso();
  assert.deepEqual([tempos(o, 'edicao'), tempos(o, 'ajuste'), tempos(o, 'exportacao')], [[[11, 90.5]], [[5, 90.5]], [[3, 90.5]]]);
});

test('tempo: quem espera a vez na fila não conta', async () => {
  const { abrir, nova, tempos } = comTempo(), o = abrir();
  nova('a'); nova('b'); o.evento('a', { tipo: 'escolhas-prontas' }); o.evento('b', { tipo: 'escolhas-prontas' });
  assert.equal(o.tempo('b'), null); await o.esperarOcioso();
  assert.equal(tempos(o, 'edicao').length, 2); assert.ok(tempos(o, 'edicao').every(([min]) => min <= 12), JSON.stringify(tempos(o, 'edicao')));
});

test('tempo: computador desligado no meio da edição ou da prévia não vira amostra curta', async () => {
  for (const onde of ['edicao', 'previa']) {
    const { r, abrir, nova, tempos, store } = comTempo(), morto = abrir({ [onde]: presa });
    nova('v'); morto.evento('v', { tipo: 'escolhas-prontas' }); await respiro(); assert.ok(morto.naVez.has('v'), onde);
    assert.equal(store.carregar('v').etapa, onde === 'edicao' ? 'editando' : 'aprovacao-video'); r.t += 500 * MIN;
    const o = abrir(); o.retomar(); await o.esperarOcioso();
    assert.equal(store.carregar('v').etapa, 'aprovacao-video'); assert.ok(previaEm(store.pasta('v'))); assert.deepEqual(tempos(o, 'edicao'), [], onde);
    nova('w'); o.evento('w', { tipo: 'escolhas-prontas' }); await o.esperarOcioso(); assert.deepEqual(tempos(o, 'edicao'), [[11, 60]], onde); // only that one was lost
  }
});

test('tempo: fechar a Oficina do jeito certo guarda o que já andou, e o resto soma ao abrir', async () => {
  const { r, anda, abrir, nova, tempos } = comTempo(), primeira = abrir({ edicao: a => { anda(6); return ateParar()(a); } });
  nova('v'); primeira.evento('v', { tipo: 'escolhas-prontas' }); await respiro(); await primeira.pararTudo(); r.t += 500 * MIN;
  const segunda = abrir({ previa: ({ signal }) => { anda(2); return new Promise((_, falha) => signal.addEventListener('abort', () => falha(signal.reason))); } });
  segunda.retomar(); await respiro(); await segunda.pararTudo(); r.t += 500 * MIN;
  const o = abrir(); o.retomar(); await o.esperarOcioso(); assert.deepEqual(tempos(o, 'edicao'), [[6 + 10 + 2 + 1, 60]]);
});

test('tempo: edição que já estava no meio sem medição (versão antiga da Oficina) não vira amostra; a que só esperava a vez, sim', async () => {
  const { abrir, nova, tempos, store } = comTempo(), antes = new Date(Date.now() - 60e3);
  const rodou = (id, quando) => { const arq = path.join(store.pasta(id), 'edit', 'escritorio.json'); fs.writeFileSync(arq, '{}'); fs.utimesSync(arq, quando, quando); };
  for (const [id, quando] of [['a', new Date(Date.now() + 1000)], ['b', antes]]) { store.salvar(aplicar(nova(id), { tipo: 'escolhas-prontas' })); rodou(id, quando); }
  const o = abrir(); o.retomar(); await o.esperarOcioso(); assert.equal(tempos(o, 'edicao').length, 1);
});

test('tempo: erro, cancelamento e prévia que falha não viram amostra, nem depois de tentar de novo', async () => {
  let quebra = true; const m = comTempo({ edicao: async () => { m.anda(5); if (quebra) throw new Error('Falta o FFmpeg'); return { estado: {}, sessao: 'S' }; } }), o = m.abrir();
  m.nova('erro'); o.evento('erro', { tipo: 'escolhas-prontas' }); await o.esperarOcioso(); quebra = false;
  o.evento('erro', { tipo: 'tentar-de-novo' }); await o.esperarOcioso(); assert.equal(m.store.carregar('erro').etapa, 'aprovacao-video'); assert.deepEqual(m.tempos(o, 'edicao'), []);

  const boa = o.runners.edicao; o.runners.edicao = ateParar();
  m.nova('cancelado'); o.evento('cancelado', { tipo: 'escolhas-prontas' }); await respiro(); o.evento('cancelado', { tipo: 'cancelou-edicao' }); await o.esperarOcioso();
  o.runners.edicao = boa; o.evento('cancelado', { tipo: 'voltar-pra-edicao' }); await o.esperarOcioso(); assert.equal(m.store.carregar('cancelado').etapa, 'aprovacao-video'); assert.deepEqual(m.tempos(o, 'edicao'), []);

  const previa = o.runners.previa; o.runners.previa = async () => { throw new Error('quebrou'); };
  m.nova('previa'); o.evento('previa', { tipo: 'escolhas-prontas' }); await o.esperarOcioso(); o.runners.previa = previa;
  o.refazerPrevia('previa'); await o.esperarOcioso(); assert.ok(previaEm(m.store.pasta('previa'))); assert.deepEqual(m.tempos(o, 'edicao'), []);
  o.evento('previa', { tipo: 'revisar', texto: 'x' }); await o.esperarOcioso(); assert.deepEqual(m.tempos(o, 'ajuste'), [[6, 60]]); // the next change is measured as always
});

test('primeira edição medida: vale da edição até a prévia pronta, e não pra ajuste, pra quem já tem amostra nem pra medição estragada', async () => {
  const { abrir, nova } = comTempo(), vistos = [], olhar = (o, onde) => vistos.push([onde, o.primeiraMedida('v')]);
  const o = abrir({ edicao: a => { olhar(o, 'edição'); return boa(a); }, previa: a => { olhar(o, 'prévia'); return boaPrevia(a); } }), boa = abrir().runners.edicao, boaPrevia = abrir().runners.previa;
  nova('v'); o.evento('v', { tipo: 'escolhas-prontas' }); await o.esperarOcioso(); assert.deepEqual(vistos.splice(0), [['edição', true], ['prévia', true]]); assert.equal(o.primeiraMedida('v'), false);
  o.cronometro.feitas.edicao = []; o.evento('v', { tipo: 'revisar', texto: 'x' }); await o.esperarOcioso(); assert.deepEqual(vistos.splice(0), [['edição', false], ['prévia', false]]);
  const com = comTempo(), p = com.abrir({ previa: a => { vistos.push(p.primeiraMedida('w')); return boaPrevia(a); } }); com.nova('w');
  p.runners.edicao = async () => { throw new Error('quebrou'); }; p.evento('w', { tipo: 'escolhas-prontas' }); await p.esperarOcioso(); p.runners.edicao = boa; p.evento('w', { tipo: 'tentar-de-novo' }); await p.esperarOcioso(); assert.deepEqual(vistos, [false]);
});

test('tempo: o texto anda durante a edição e a prévia, sem ler o disco a cada consulta', async () => {
  let soltar; const espera = () => new Promise(r => { soltar = r; }); const m = comTempo(), o = m.abrir();
  m.nova('v', 'escolhas-edicao', 30); assert.equal(o.tempo('v'), null);
  m.nova('antes', 'escolhas-edicao', 60); o.evento('antes', { tipo: 'escolhas-prontas' }); await o.esperarOcioso(); // 11 min for a 1-minute recording
  const previa = o.runners.previa; o.runners.edicao = async () => { await espera(); return { estado: {}, sessao: 'S' }; }; o.runners.previa = async a => { await espera(); return previa(a); };
  o.evento('v', { tipo: 'escolhas-prontas' }); await respiro();
  const ler = fs.readFileSync; let leituras = 0; fs.readFileSync = (...a) => { leituras++; return ler(...a); };
  try { assert.deepEqual(o.tempo('v'), { texto: 'Faltam uns 10 min' }); m.anda(2); assert.deepEqual(o.tempo('v'), { texto: 'Faltam uns 9 min' }); assert.equal(leituras, 0); } finally { fs.readFileSync = ler; }
  m.anda(9); assert.deepEqual(o.tempo('v'), { texto: 'Está demorando mais que o costume' });
  soltar(); await respiro(); for (const min of [1, 9]) { m.anda(min); assert.deepEqual(o.tempo('v'), { texto: 'Falta menos de 1 min' }); } // the preview: it is almost there soltar(); await o.esperarOcioso(); assert.equal(o.tempo('v'), null);
});

test('tempo: segue a barra, só anda pra frente, e fechar no meio não perde nem a barra nem os passos', async () => {
  const sala = motorNaMao(), m = comTempo({ edicao: sala.edicao }), diz = (progresso, passo) => { sala.diz({ progresso, passo }); return [marcas(o.andamento('v')).filter(x => !x.endsWith('falta')).join(' '), o.tempo('v').texto]; };
  let o = m.abrir(); m.nova('v'); o.cronometro.feitas.edicao = [{ ms: 40 * MIN, gravacaoSeg: 60 }]; o.evento('v', { tipo: 'escolhas-prontas' }); await respiro();
  assert.equal(o.tempo('v').texto, 'Faltam uns 40 min'); assert.deepEqual(diz(0.25, 'cortes'), ['Cortes:agora', 'Faltam uns 30 min']); m.anda(5); assert.deepEqual(diz(0.25, 'cortes'), ['Cortes:agora', 'Faltam uns 25 min']);
  assert.deepEqual(diz(0.5, 'som'), ['Cortes:feito Som:agora', 'Faltam uns 20 min']); assert.deepEqual(diz(0.1, 'graficos'), ['Cortes:feito Gráficos:agora Som:feito', 'Faltam uns 20 min']); assert.deepEqual(diz(0.1, 'som'), ['Cortes:feito Gráficos:feito Som:agora', 'Faltam uns 20 min']); assert.equal(diz(0.1, 'graficos')[0], 'Cortes:feito Gráficos:agora Som:feito'); m.anda(10); // the bar went back: what it had reached counts
  const parar = o.pararTudo(); sala.soltar('fechada'); await parar; m.anda(600);
  o = m.abrir(); o.retomar(); await respiro(); assert.equal(o.tempo('v').texto, 'Faltam uns 10 min', 'before the engine says anything'); sala.diz({ progresso: 0.4 }); assert.deepEqual(marcas(o.andamento('v')).filter(x => !x.endsWith('falta')), ['Cortes:feito', 'Gráficos:agora', 'Som:feito'], 'which one is the current is remembered too'); m.anda(2); assert.deepEqual(diz(0.4, 'graficos'), ['Cortes:feito Gráficos:agora Som:feito', 'Faltam uns 8 min']);
  assert.equal(o.andamento('v').progresso, 0.5, 'the bar shows the furthest point too'); assert.deepEqual(diz(0.75, 'conferencia')[1], 'Faltam uns 10 min'); sala.diz({ progresso: 40 }); o.andamento('v'); assert.equal(o.tempo('v').texto, 'Faltam uns 10 min', 'a progress that is not one'); sala.soltar(); await o.esperarOcioso();
});

test('tempo: carrossel não é medido', async () => {
  const { o, novo, etapa } = comCarrosseis(), vistos = []; const montagem = o.runners.montagem; o.runners.montagem = a => { vistos.push(o.tempo('c'), o.cronometro.andando('c')); return montagem(a); };
  novo('c'); o.acordar(); await o.esperarOcioso(); assert.equal(etapa('c'), 'aprovacao-pacote'); assert.deepEqual(vistos, [null, null]);
});
test('aprendizado aprovado num carrossel diz o visual dele; sem os slides no disco, só que é carrossel', async () => {
  const { o, novo, store } = comCarrosseis(), cs = o.carrosseis, arq = path.join(store.cerebroDir, 'o-que-funcionou.md');
  for (const [id, visual] of [['a', 'tweet'], ['b', 'estilo'], ['d', null]]) {
    novo(id); if (visual) cs.guardar(id, c => { c.visual = visual; }); else fs.rmSync(cs.pasta(id), { recursive: true }); store.salvar({ ...store.carregar(id), etapa: 'concluido', analise: { proxima: null, leituras: [{ ...LEITURA_7D, aprendizado: `Lição ${id}`, decisao: null }] } });
    o.evento(id, { tipo: 'decidiu-aprendizado', marco: '7d', decisao: 'aprovar' });
  }
  const texto = fs.readFileSync(arq, 'utf8'); for (const x of [/\[carrossel, tweet\]: Lição a/, /\[carrossel, meu estilo\]: Lição b/, /\[carrossel\]: Lição d/]) assert.match(texto, x);
});

// ---- the angles ----
const rot = gancho => ({ ...ROT, gancho }), TRES = ['historia', 'passos', 'erro'].map(angulo => ({ angulo, roteiro: rot(angulo) }));
// The room as rodarRoteiro answers, without the Claude: `chamadas` says what was asked. `segurar`: the next answer never comes, until the Oficina closes. `falhar`: it goes wrong.
function salaDeRoteiro(quando = {}) {
  const chamadas = [];
  return { chamadas, roteiro: async ({ ficha: f, signal }) => {
    chamadas.push(f.maisAngulos ? 'mais' : f.revisao ? `ajuste ${f.refazerAngulo}` : 'três');
    if (quando.segurar) await new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));
    if (quando.falhar) throw new Error('caiu');
    const roteiros = f.maisAngulos ? [...(f.roteiros?.length ? f.roteiros : [{ angulo: null, roteiro: f.roteiro }]), TRES[1], TRES[2]] : f.revisao ? f.roteiros.map(r => (r.angulo === f.refazerAngulo ? { ...r, roteiro: rot('ajustado') } : r)) : TRES;
    return { roteiros, roteiro: null };
  } };
}
function comRoteiro(ficha, quando = {}) {
  const sala = salaDeRoteiro(quando), m = montar({ roteiro: sala.roteiro }); fs.mkdirSync(m.store.pasta('i'));
  const { roteiros, angulo, ...antiga } = criarFicha({ id: 'i', porta: 'ideia', tema: 'IA', pular: ['pesquisa', 'analise'], agora: 1 });
  m.store.salvar({ ...antiga, ...ficha }); const md = path.join(m.store.pasta('i'), 'roteiro.md');
  return { ...m, quando, chamadas: sala.chamadas, f: () => m.store.carregar('i'), md: () => (fs.existsSync(md) ? fs.readFileSync(md, 'utf8') : null),
    async reabrir() { await m.o.pararTudo(); quando.segurar = false; m.o = new Orquestrador({ store: m.store, config: {}, cerebroDir: m.store.cerebroDir, runners: { roteiro: sala.roteiro } }); m.o.retomar(); await m.o.esperarOcioso(); return m.o; } };
}
const comecou = async m => { for (let i = 0; i < 200 && !m.chamadas.length; i++) await new Promise(r => setTimeout(r, 5)); };
const DE_ANTES = { roteiro: rot('de antes') }; // a ficha from the 0.9.0

test('fechada enquanto escrevia os três: retomar escreve uma vez e nada se duplica', async () => {
  const m = comRoteiro({}, { segurar: true }); m.o.acordar(); await comecou(m); await m.reabrir();
  assert.deepEqual(m.chamadas, ['três', 'três']); assert.deepEqual([m.f().etapa, m.f().erro, m.f().roteiros, m.f().roteiro, m.md()], ['aprovacao-roteiro', null, TRES, null, null]);
});

test('fechada no meio do ajuste de um: ao abrir, só aquele é refeito', async () => {
  const m = comRoteiro({ etapa: 'aprovacao-roteiro', roteiros: TRES }, { segurar: true }); m.o.evento('i', { tipo: 'revisar', texto: 'x', angulo: 'passos' }); await comecou(m); await m.reabrir();
  assert.deepEqual(m.chamadas, ['ajuste passos', 'ajuste passos']); assert.deepEqual(m.f().roteiros.map(r => [r.angulo, r.roteiro.gancho]), [['historia', 'historia'], ['passos', 'ajustado'], ['erro', 'erro']]);
});

test('fechada no meio de mais-angulos: o roteiro escolhido continua na ficha', async () => {
  const m = comRoteiro({ etapa: 'aguardando-gravacao', ...DE_ANTES }, { segurar: true }); m.o.evento('i', { tipo: 'mais-angulos' }); await comecou(m); await m.o.pararTudo();
  assert.deepEqual([m.f().etapa, m.f().erro, m.f().roteiro.gancho, m.f().maisAngulos], ['roteiro', null, 'de antes', true]);
  const o = await m.reabrir(); assert.deepEqual(m.chamadas, ['mais', 'mais']); assert.deepEqual([m.f().etapa, m.f().roteiro.gancho, m.f().roteiros.length], ['aprovacao-roteiro', 'de antes', 3]);
  o.evento('i', { tipo: 'aprovou', angulo: null }); assert.equal(m.f().roteiro.gancho, 'de antes');
});

test('os três, o ajuste e mais ângulos que falham: tentar de novo repete o mesmo pedido, e o que havia continua lá', async () => {
  for (const [ficha, ev, chamada, fica] of [[{}, null, 'três', 0], [{ etapa: 'aprovacao-roteiro', roteiros: TRES }, { tipo: 'revisar', texto: 'x', angulo: 'erro' }, 'ajuste erro', 3], [{ etapa: 'aguardando-gravacao', ...DE_ANTES }, { tipo: 'mais-angulos' }, 'mais', 1]]) {
    const m = comRoteiro(ficha, { falhar: true }); if (ev) m.o.evento('i', ev); else m.o.acordar(); await m.o.esperarOcioso();
    assert.deepEqual([m.f().etapa, m.f().erro.mensagem, (m.f().roteiros?.length || 0) + (m.f().roteiro ? 1 : 0)], ['roteiro', 'caiu', fica]);
    m.quando.falhar = false; m.o.evento('i', { tipo: 'tentar-de-novo' }); await m.o.esperarOcioso(); assert.deepEqual(m.chamadas, [chamada, chamada]); assert.deepEqual([m.f().etapa, m.f().roteiros.length], ['aprovacao-roteiro', 3]);
  }
});

test('mais ângulos que falha e desistir: volta pra onde estava, com o roteiro que tinha, sem escrever de novo', async () => {
  const m = comRoteiro({ etapa: 'aguardando-gravacao', ...DE_ANTES }, { falhar: true }); m.o.evento('i', { tipo: 'mais-angulos' }); await m.o.esperarOcioso(); m.o.evento('i', { tipo: 'desistiu-dos-angulos' }); await m.o.esperarOcioso();
  assert.deepEqual([m.f().etapa, m.f().roteiro.gancho, m.f().erro, m.chamadas.length], ['aguardando-gravacao', 'de antes', null, 1]);
});

test('roteiro.md é o do ângulo escolhido, e trocar regrava; o mesmo clique duas vezes não muda nada', async () => {
  const m = comRoteiro({}); m.o.acordar(); await m.o.esperarOcioso(); assert.equal(m.md(), null);
  m.o.evento('i', { tipo: 'aprovou', angulo: 'historia' }); assert.match(m.md(), /## Gancho\nhistoria\n/); assert.throws(() => m.o.evento('i', { tipo: 'aprovou', angulo: 'passos' }), /aprovação/); assert.match(m.md(), /## Gancho\nhistoria\n/);
  m.o.evento('i', { tipo: 'trocou-angulo', angulo: 'erro' }); m.o.evento('i', { tipo: 'trocou-angulo', angulo: 'erro' }); assert.match(m.md(), /## Gancho\nerro\n/); assert.equal(m.f().angulo, 'erro');
});

test('roteiro.md que não dá pra gravar não aprova nada', async t => {
  const m = comRoteiro({ etapa: 'aprovacao-roteiro', roteiros: TRES }), gravar = fs.writeFileSync; t.mock.method(fs, 'writeFileSync', (arq, ...r) => { if (String(arq).includes('roteiro.md')) throw new Error('disco cheio'); return gravar(arq, ...r); });
  assert.throws(() => m.o.evento('i', { tipo: 'aprovou', angulo: 'erro' }), /disco cheio/); assert.deepEqual([m.f().etapa, m.f().roteiro], ['aprovacao-roteiro', null]);
});

test('trocar o ângulo com o disco falhando no meio da escrita: o roteiro.md aprovado continua inteiro', async t => {
  const m = comRoteiro({ etapa: 'aprovacao-roteiro', roteiros: TRES }), gravar = fs.writeFileSync; m.o.evento('i', { tipo: 'aprovou', angulo: 'historia' }); const antes = m.md(); assert.match(antes, /historia/);
  t.mock.method(fs, 'writeFileSync', (arq, texto, ...r) => { if (!String(arq).includes('roteiro.md')) return gravar(arq, texto, ...r); gravar(arq, ''); throw new Error('disco cheio'); }); // opened, and nothing more
  assert.throws(() => m.o.evento('i', { tipo: 'trocou-angulo', angulo: 'erro' }), /disco cheio/); assert.equal(m.md(), antes); assert.equal(m.f().angulo, 'historia');
  t.mock.restoreAll(); m.o.evento('i', { tipo: 'trocou-angulo', angulo: 'erro' }); assert.match(m.md(), /## Gancho\nerro\n/); assert.deepEqual(fs.readdirSync(m.store.pasta('i')).sort(), ['ficha.json', 'roteiro.md']);
});
