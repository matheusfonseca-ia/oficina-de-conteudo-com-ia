import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Pesquisador } from '../lib/pesquisador.mjs';
import { aplicar } from '../lib/ficha.mjs';
import { BancoDeIdeias } from '../lib/banco-de-ideias.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { ExecutionLimiter } from '../lib/execution.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { PASTAS_PADRAO } from '../lib/runner-pastas.mjs';
import { PERFIL } from './fixtures/perfil.mjs';

const ROT = (titulo = 'T') => ({ titulo, gancho: 'G ' + titulo, desenvolvimento: ['a'], cta: 'C', duracaoSegundos: 40 });
const REF = { titulo: 'r', url: 'https://x.com/1', plataforma: 'instagram', criador: '@a', perfil: null, views: 10, vezesAMedia: 2 };
const ideia = (titulo, pastaId) => ({ titulo, pastaId, abertura: 'Abre ' + titulo, referencia: REF, porQueDeuCerto: 'porque', porQueServe: 'serve' });
// Waits until `cond()` is true.
const ate = async cond => { for (let i = 0; i < 200; i++) { if (cond()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timeout'); };
const pendente = signal => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));

function montar(t, runners = {}, dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-pes-'))) {
  const store = new FichasStore(dados); store.garantirPastas();
  const banco = new BancoDeIdeias(dados), criadas = [], chamadas = [];
  if (!banco.pastas().length) banco.salvarPastas([{ nome: 'Vendas' }, { nome: 'Rotina' }]);
  const anotar = (nome, fn) => args => { chamadas.push([nome, args]); return fn(args); };
  const p = new Pesquisador({ banco, store, config: { dados }, cerebroDir: store.cerebroDir, limites: { pesquisa: new ExecutionLimiter(1), roteiro: new ExecutionLimiter(1) }, aoCriarFicha: f => criadas.push(f.id),
    runners: { ideias: anotar('ideias', runners.ideias || (async ({ pasta, pastas }) => ({ ideias: ['A', 'B', 'C'].map(x => ideia(x, (pasta || pastas[0]).id)), aviso: null }))),
      modificar: anotar('modificar', runners.modificar || (async ({ ideia: i, texto }) => ({ titulo: texto, abertura: 'nova', referencia: i.referencia, porQueDeuCerto: 'x', porQueServe: 'y' }))),
      escrever: anotar('escrever', runners.escrever || (async ({ tema }) => ROT(tema))), angulos: anotar('angulos', runners.angulos || (async ({ ja }) => [...ja, ...['historia', 'passos'].map(angulo => ({ angulo, roteiro: ROT(angulo) }))])), estilo: anotar('estilo', runners.estilo || (async () => [ROT('E1'), ROT('E2'), ROT('E3')])),
      pastas: anotar('pastas', runners.pastas || (async () => [{ nome: 'P1', sobre: '' }, { nome: 'P2', sobre: '' }])) }, tempoPastasMs: runners.tempoPastasMs });
  t.after(() => p.pararTudo(500));
  return { p, banco, store, dados, criadas, chamadas, ideias: () => banco.ler().ideias };
}
const comIdeias = async (t, runners, dados) => { const m = montar(t, runners, dados); m.p.pesquisar({ texto: 'ia' }); await m.p.esperarOcioso(); return m; };

test('a search fills the folder; the empty ones are refused in pt-BR', async t => {
  const { p, banco, ideias } = montar(t);
  assert.throws(() => p.pesquisar({ texto: ' ' }), e => e.status === 400 && /Escreva/.test(e.message));
  assert.throws(() => p.pesquisar({ texto: 'x', pastaId: 'nada' }), e => e.status === 404);
  const rotina = banco.pastas()[1];
  p.pesquisar({ pastaId: rotina.id }); // "Mais ideias" of a folder needs no text
  assert.equal(p.resumo().trabalhos.pesquisa, true);
  await p.esperarOcioso();
  assert.deepEqual(ideias().map(i => [i.titulo, i.pastaId, i.numero]), [['A', rotina.id, 1], ['B', rotina.id, 2], ['C', rotina.id, 3]]);
  assert.deepEqual([p.resumo().novas.pesquisa, p.resumo().feitas, p.resumo().trabalhos.pesquisa], [3, 1, false]);
});

test('the same request twice in a row is one search', async t => {
  const { p, chamadas } = montar(t);
  assert.equal(p.pesquisar({ texto: 'ia' }).id, p.pesquisar({ texto: 'ia' }).id);
  await p.esperarOcioso(); assert.equal(chamadas.length, 1);
});

test('approving one idea creates one video and leaves the others alone', async t => {
  const { p, ideias, store, criadas } = await comIdeias(t);
  const [a, b, c] = ideias();
  const f = p.aprovar(a.id), g = p.aprovar(a.id); // double click
  assert.equal(f.id, g.id); assert.equal(store.listar().length, 1); assert.deepEqual(criadas, [f.id]);
  assert.deepEqual([f.etapa, f.tema, f.abertura, f.referencia.porQueFuncionou, f.pular.length], ['roteiro', 'A', 'Abre A', 'porque', 0]);
  assert.deepEqual(ideias().map(i => i.status), ['aprovada', 'nova', 'nova']);
  assert.deepEqual([ideias()[1], ideias()[2]], [b, c]);
  assert.throws(() => p.recusar(a.id), /já está em produção/);
});

test('closed between creating the video and marking the idea: approving again finds the same video', async t => {
  const { p, banco, ideias, store } = await comIdeias(t);
  const f = p.aprovar(ideias()[0].id);
  banco.mudarIdeia(ideias()[0].id, { status: 'nova', destinos: { video: null, carrossel: null } });
  assert.equal(p.aprovar(ideias()[0].id).id, f.id);
  assert.equal(store.listar().length, 1); assert.equal(ideias()[0].status, 'aprovada');
});

test('seeing the script does not approve; approving afterwards takes the script along', async t => {
  const { p, ideias, store, chamadas } = await comIdeias(t);
  const [a, b] = ideias();
  p.pedirRoteiro(a.id); p.pedirRoteiro(a.id); await p.esperarOcioso();
  assert.equal(chamadas.filter(c => c[0] === 'escrever').length, 1);
  assert.equal(chamadas.at(-1)[1].abertura, 'Abre A');
  assert.equal(ideias()[0].roteiro.titulo, 'A'); assert.equal(store.listar().length, 0);
  p.pedirRoteiro(a.id); assert.equal(p.rodando.size, 0); // written once
  const f = p.aprovar(a.id);
  assert.equal(f.etapa, 'aprovacao-roteiro'); assert.match(fs.readFileSync(path.join(store.pasta(f.id), 'roteiro.md'), 'utf8'), /G A/);
  assert.equal(p.pedirRoteiros(b.pastaId), 2); await p.esperarOcioso(); // "de todas": only what is missing
  assert.ok(ideias().every(i => i.roteiro));
});

test('modifying changes only that idea and drops its old script; the request teaches the room', async t => {
  const { p, ideias, store } = await comIdeias(t);
  const id = ideias()[1].id, antes = structuredClone([ideias()[0], ideias()[2]]);
  p.pedirRoteiro(id); await p.esperarOcioso();
  assert.throws(() => p.modificar(id, ' '), /o que você quer mudar/);
  p.modificar(id, 'mais curta');
  assert.throws(() => p.aprovar(id), /ainda está refazendo/);
  await p.esperarOcioso();
  assert.deepEqual([ideias()[1].titulo, ideias()[1].roteiro, ideias()[1].numero, ideias()[1].trabalho, ideias()[1].pedido], ['mais curta', null, 2, null, null]);
  assert.deepEqual([ideias()[0], ideias()[2]], antes);
  assert.match(fs.readFileSync(path.join(store.cerebroDir, 'aprendizados', 'pesquisa.md'), 'utf8'), /mais curta/);
});

test('trying a failed change again does not write the same lesson twice', async t => {
  let falhar = true;
  const { p, ideias, store, chamadas } = await comIdeias(t, { modificar: async ({ ideia: i, texto }) => { if (falhar) throw new Error('caiu'); return { ...i, titulo: texto }; } });
  const id = ideias()[0].id, licoes = () => fs.readFileSync(path.join(store.cerebroDir, 'aprendizados', 'pesquisa.md'), 'utf8').trim().split('\n').length;
  for (let n = 0; n < 3; n++) { p.modificar(id, 'mais curta'); await p.esperarOcioso(); assert.equal(ideias()[0].erro.trabalho, 'modificar'); }
  assert.equal(licoes(), 1);
  assert.equal(chamadas.at(-1)[1].aprendizados, ''); // the request being answered is not shown as one of another video
  falhar = false; p.modificar(id, 'mais direta'); await p.esperarOcioso(); // another request is another lesson
  assert.deepEqual([licoes(), ideias()[0].titulo], [2, 'mais direta']);
  assert.match(chamadas.at(-1)[1].aprendizados, /mais curta$/);
});

test('refused ideas wait in Recusadas, come back, and tell the next search what to avoid', async t => {
  const { p, ideias, chamadas } = await comIdeias(t);
  const id = ideias()[0].id;
  p.recusar(id);
  assert.throws(() => p.aprovar(id), /Recusadas/); assert.throws(() => p.pedirRoteiro(id), /Recusadas/);
  p.pesquisar({ texto: 'mais' }); await p.esperarOcioso();
  assert.deepEqual([chamadas.at(-1)[1].recusadas, chamadas.at(-1)[1].existentes], [['A'], ['B', 'C']]);
  assert.equal(p.recuperar(id).status, 'nova');
});

test('a failure keeps the idea and says what happened; the search can be tried again', async t => {
  let quebra = true;
  const { p, banco, ideias } = await comIdeias(t, { escrever: async () => { throw new Error('usage limit reached'); }, ideias: async ({ pastas, texto }) => { if (texto === 'x' && quebra) throw new Error('não achou'); return { ideias: [ideia('N', pastas[0].id)], aviso: null }; } });
  p.pedirRoteiro(ideias()[0].id); await p.esperarOcioso();
  assert.equal(ideias()[0].erro.trabalho, 'roteiro'); assert.match(ideias()[0].erro.mensagem, /limite de uso/); assert.deepEqual(p.resumo().ideiasComErro, { pesquisa: 1, roteiro: 0 });
  const pedido = p.pesquisar({ texto: 'x' }); await p.esperarOcioso();
  assert.equal(banco.pedido(pedido.id).erro, 'não achou'); assert.deepEqual(p.resumo().pedidosComErro, { pesquisa: 1, roteiro: 0 });
  quebra = false; p.tentar(pedido.id); await p.esperarOcioso();
  assert.equal(banco.pedido(pedido.id), null); assert.equal(ideias().length, 2);
});

test('closing in the middle marks no error and the next opening finishes the job', async t => {
  const um = await comIdeias(t);
  um.p.runners.ideias = ({ signal }) => pendente(signal); um.p.runners.escrever = ({ signal }) => pendente(signal);
  um.p.pesquisar({ texto: 'outra' }); um.p.pedirRoteiro(um.ideias()[0].id);
  await ate(() => um.p.estado().trabalhando.length === 2);
  await um.p.pararTudo();
  assert.deepEqual([um.ideias().length, um.ideias()[0].erro, um.banco.ler().pedidos[0].estado], [3, null, 'fila']);
  const dois = montar(t, {}, um.dados);
  assert.equal(dois.chamadas.length, 0); // nothing starts by itself
  dois.p.retomar(); await dois.p.esperarOcioso();
  assert.equal(dois.ideias().length, 6); assert.equal(dois.ideias()[0].roteiro.titulo, 'A'); assert.equal(dois.banco.ler().pedidos.length, 0);
});

test('dismissing a search in progress stops it and delivers nothing', async t => {
  const { p, ideias, banco } = montar(t, { ideias: ({ signal }) => pendente(signal) });
  const pedido = p.pesquisar({ texto: 'x' });
  await ate(() => p.estado().trabalhando.length === 1);
  p.dispensar(pedido.id); await p.esperarOcioso();
  assert.deepEqual([ideias().length, banco.ler().pedidos.length], [0, 0]);
});

test('approving while the script is being written stops it: the video writes its own', async t => {
  const { p, ideias } = await comIdeias(t, { escrever: ({ signal }) => pendente(signal) });
  const id = ideias()[0].id; p.pedirRoteiro(id);
  await ate(() => p.estado().trabalhando.length === 1);
  assert.equal(p.aprovar(id).etapa, 'roteiro'); await p.esperarOcioso();
  assert.deepEqual([ideias()[0].status, ideias()[0].trabalho, ideias()[0].erro], ['aprovada', null, null]);
});

test('a folder removed during the search: the ideas land in the first one', async t => {
  let soltar; const { p, banco, ideias } = montar(t, { ideias: ({ pasta }) => new Promise(r => { soltar = () => r({ ideias: [ideia('X', pasta.id)], aviso: null }); }) });
  const [v, r] = banco.pastas();
  p.pesquisar({ pastaId: r.id }); await ate(() => soltar);
  banco.salvarPastas([v]); soltar(); await p.esperarOcioso();
  assert.deepEqual(ideias().map(i => i.pastaId), [v.id]);
});

test('"Gerar mais nesse estilo": three scripts; approving one waits only for the recording', async t => {
  const { p, banco, ideias, chamadas } = montar(t);
  assert.throws(() => p.gerarNoEstilo('nada', ''), e => e.status === 404);
  const m = banco.guardarModelo({ roteiro: ROT('Modelo'), videoId: 'v' });
  p.gerarNoEstilo(m.id, 'preço'); assert.equal(p.resumo().trabalhos.roteiro, true); await p.esperarOcioso();
  assert.equal(chamadas[0][1].texto, 'preço'); assert.equal(chamadas[0][1].modelo.id, m.id);
  assert.deepEqual(ideias().map(i => [i.titulo, i.origem, i.pastaId, i.abertura]), [['E1', 'estilo', null, 'G E1'], ['E2', 'estilo', null, 'G E2'], ['E3', 'estilo', null, 'G E3']]);
  assert.deepEqual([p.resumo().novas.roteiro, p.resumo().novas.pesquisa], [3, 0]);
  assert.equal(p.aprovar(ideias()[0].id).etapa, 'aguardando-gravacao');
  p.modificar(ideias()[1].id, 'mais direto'); await p.esperarOcioso(); // rewrites the script, looking at the old one
  assert.deepEqual([chamadas.at(-1)[0], chamadas.at(-1)[1].revisao, chamadas.at(-1)[1].anterior.titulo, chamadas.at(-1)[1].modelos.length], ['escrever', 'mais direto', 'E2', 1]);
});

test('folders suggested by the boss; without the AI (error or too slow) the default ones come with a notice', async t => {
  const semPerfil = montar(t); await assert.rejects(semPerfil.p.sugerirPastas(), /perguntas do chefe/);
  const com = runners => { const m = montar(t, runners); salvarPerfil(m.store.cerebroDir, PERFIL); return m; };
  const ok = com(); assert.deepEqual((await ok.p.sugerirPastas()), { pastas: [{ nome: 'P1', sobre: '' }, { nome: 'P2', sobre: '' }], aviso: null });
  assert.ok(!ok.chamadas[0][1].perfil.includes('Ana Souza'));
  for (const r of [{ pastas: async () => { throw new Error('x'); } }, { pastas: ({ signal }) => pendente(signal), tempoPastasMs: 20 }]) {
    const s = await com(r).p.sugerirPastas(); assert.deepEqual(s.pastas, PASTAS_PADRAO); assert.match(s.aviso, /Deixei três/);
  }
});

test('rev changes with every step, so the page knows when to read again', async t => {
  const { p } = montar(t); const vistos = new Set([p.rev]);
  p.pesquisar({ texto: 'x' }); vistos.add(p.rev); await p.esperarOcioso(); vistos.add(p.rev);
  assert.equal(vistos.size, 3);
});

// ---- one idea, two destinations ----
import { Carrosseis } from '../lib/carrosseis.mjs';
import { Marca } from '../lib/marca.mjs';
const PEDIDO = { tipo: 'carrossel', objetivo: 'contato', chamada: { para: 'comentar', palavra: 'GUIA' } };
async function comDestinos(t, runners) {
  const m = await comIdeias(t, runners), marca = new Marca(m.dados); m.cs = new Carrosseis({ store: m.store, marca, cerebroDir: m.store.cerebroDir }); m.marca = marca;
  m.p.fazerCarrossel = pedido => m.cs.novo(pedido); m.id = m.ideias()[0].id; return m;
}
test('os dois destinos, nas duas ordens; clique duplo por tipo não duplica', async t => {
  const { p, cs, ideias, store, marca, criadas, id } = await comDestinos(t), outra = ideias()[1].id;
  const c1 = p.aprovar(id, PEDIDO), c2 = p.aprovar(id, PEDIDO), v = p.aprovar(id); assert.equal(c1.id, c2.id); assert.notEqual(v.id, c1.id); assert.equal(p.aprovar(id).id, v.id); assert.equal(store.listar().length, 2);
  assert.deepEqual([c1.tipo, c1.ideiaId, c1.tema, c1.referencia.porQueFuncionou, v.tipo], ['carrossel', id, 'A', 'porque', undefined]); assert.deepEqual(ideias()[0].destinos, { video: v.id, carrossel: c1.id }); assert.equal(ideias()[0].status, 'aprovada');
  const v2 = p.aprovar(outra), c3 = p.aprovar(outra, PEDIDO); assert.deepEqual(ideias()[1].destinos, { video: v2.id, carrossel: c3.id }); assert.deepEqual(criadas, [c1.id, v.id, v2.id, c3.id]);
  const c = cs.exigir(c1.id); assert.deepEqual([c.de, c.objetivo, c.chamada.palavra], ['ideia', 'contato', 'GUIA']); assert.match(cs.origem(c1.id), /A[\s\S]*Abre A[\s\S]*serve/); assert.equal(marca.ler().palavra, 'GUIA');
});
test('fechou no meio: o carrossel criado é achado e a ideia volta a apontar pra ele', async t => {
  const { p, ideias, banco, store, id } = await comDestinos(t), c = p.aprovar(id, PEDIDO); banco.mudarIdeia(id, { status: 'nova', destinos: { video: null, carrossel: null } }); assert.equal(p.aprovar(id, PEDIDO).id, c.id); assert.equal(store.listar().length, 1); assert.equal(ideias()[0].destinos.carrossel, c.id);
});
test('ideia usada num destino não pode ser modificada nem recusada', async t => {
  const { p, id } = await comDestinos(t); p.aprovar(id, PEDIDO); assert.throws(() => p.modificar(id, 'x'), /já virou carrossel/); assert.throws(() => p.recusar(id), /já virou carrossel/); const v = p.aprovar(id); assert.throws(() => p.recusar(id), /já está em produção/);
  const mp4 = path.join(p.store.pasta(v.id), 'edit', 'final.mp4'); fs.mkdirSync(path.dirname(mp4), { recursive: true }); fs.writeFileSync(mp4, 'x'); assert.throws(() => p.recusar(id), /já virou vídeo e carrossel/, 'só com o MP4 no disco');
});
test('roteiro que deu errado só espera o aluno enquanto dá pra tentar de novo', async t => {
  let quebrar; const { p, ideias, id } = await comDestinos(t, { escrever: () => new Promise((_, no) => { quebrar = () => no(new Error('caiu')); }) }), outra = ideias()[1].id, erros = () => p.resumo().ideiasComErro.pesquisa;
  const falhar = async () => { await ate(() => quebrar); quebrar(); quebrar = null; await p.esperarOcioso(); };
  // Failed, then approved as a carousel: the retry is refused from here on.
  p.pedirRoteiro(id); await falhar(); assert.equal(erros(), 1); p.aprovar(id, PEDIDO); assert.ok(ideias()[0].erro); assert.throws(() => p.pedirRoteiro(id), /já virou carrossel/); assert.equal(erros(), 0);
  // Approved while the script was being written, and it failed later.
  p.pedirRoteiro(outra); await ate(() => quebrar); p.aprovar(outra, PEDIDO); await falhar(); assert.ok(ideias()[1].erro); assert.equal(erros(), 0);
  // Approved as a video too: nothing left to try again.
  p.aprovar(id); assert.equal(ideias()[0].erro, null); assert.equal(erros(), 0);
});
test('carrossel com pedido errado não cria nada', async t => {
  const { p, store, id } = await comDestinos(t); for (const [d, m] of [[{ ...PEDIDO, objetivo: 'xx' }, /objetivo/], [{ ...PEDIDO, chamada: { para: 'comentar' } }, /palavra/], [{ tipo: 'podcast' }, /vídeo ou carrossel/]]) assert.throws(() => p.aprovar(id, d), e => e.status === 400 && m.test(e.message)); assert.equal(store.listar().length, 0);
});
test('roteiro de vídeo já escrito vai como material, e o que está sendo escrito não é jogado fora', async t => {
  let soltar; const { p, cs, ideias, id } = await comDestinos(t, { escrever: ({ tema }) => new Promise(r => { soltar = () => r(ROT(tema)); }) }); p.pedirRoteiro(id); await ate(() => soltar);
  const c = p.aprovar(id, PEDIDO); assert.doesNotMatch(cs.origem(c.id), /G A/); soltar(); await p.esperarOcioso(); assert.equal(ideias()[0].roteiro.gancho, 'G A'); assert.equal(p.aprovar(id).etapa, 'aprovacao-roteiro');
  const b = ideias()[1].id; soltar = null; p.pedirRoteiro(b); await ate(() => soltar); soltar(); await p.esperarOcioso(); assert.match(cs.origem(p.aprovar(b, PEDIDO).id), /G B/);
});

// ---- the angles of an idea ----
const comRoteiro = async (t, runners) => { const m = await comIdeias(t, runners); m.id = m.ideias()[0].id; m.p.pedirRoteiro(m.id); await m.p.esperarOcioso(); return m; };
test('outros ângulos de uma ideia: completa os três, e o primeiro continua sendo o roteiro dela', async t => {
  const { p, ideias, chamadas, id } = await comRoteiro(t); assert.deepEqual(ideias()[0].roteiros, []); // "Ver roteiro" writes one
  p.pedirAngulos(id); assert.equal(p.resumo().trabalhos.roteiro, true); assert.equal(p.pedirAngulos(id).trabalho, 'angulos'); await p.esperarOcioso(); // double click
  const pedidos = chamadas.filter(c => c[0] === 'angulos'); assert.equal(pedidos.length, 1); assert.deepEqual([pedidos[0][1].tema, pedidos[0][1].ja, pedidos[0][1].referencia.porQueFuncionou], ['A', [{ angulo: null, roteiro: ROT('A') }], 'porque']);
  const i = ideias()[0]; assert.deepEqual([i.trabalho, i.roteiro, i.roteiros.map(r => r.angulo)], [null, ROT('A'), [null, 'historia', 'passos']]); assert.throws(() => p.pedirAngulos(id), /já tem os três/);
  const f = p.aprovar(id); assert.deepEqual([f.etapa, f.roteiros, f.roteiro], ['aprovacao-roteiro', i.roteiros, null]);
});
test('outros ângulos só pra ideia aberta da Pesquisa que já tem roteiro', async t => {
  const { p, banco, ideias, id } = await comRoteiro(t), [, b, c] = ideias(); assert.throws(() => p.pedirAngulos('nada'), e => e.status === 404); assert.throws(() => p.pedirAngulos(b.id), /Peça o roteiro/);
  p.recusar(c.id); assert.throws(() => p.pedirAngulos(c.id), /Recusadas/);
  const m = banco.guardarModelo({ roteiro: ROT('M') }); p.gerarNoEstilo(m.id, ''); await p.esperarOcioso(); assert.throws(() => p.pedirAngulos(ideias().find(i => i.pastaId === null).id), /ideias da Pesquisa/);
  p.modificar(id, 'mais curta'); assert.throws(() => p.pedirAngulos(id), /ainda está refazendo/); await p.esperarOcioso(); p.aprovar(b.id); assert.throws(() => p.pedirAngulos(b.id), /já está em produção/);
});
test('modificar a ideia limpa os ângulos, e para os que estavam sendo escritos', async t => {
  const { p, ideias, id } = await comRoteiro(t); p.pedirAngulos(id); await p.esperarOcioso(); p.modificar(id, 'mais curta'); await p.esperarOcioso(); assert.deepEqual([ideias()[0].roteiro, ideias()[0].roteiros], [null, []]);
  const m = await comRoteiro(t, { angulos: ({ signal }) => pendente(signal) }); m.p.pedirAngulos(m.id); await ate(() => m.p.estado().trabalhando.length === 1); m.p.modificar(m.id, 'outra'); await m.p.esperarOcioso(); assert.deepEqual([m.ideias()[0].titulo, m.ideias()[0].roteiros, m.ideias()[0].erro], ['outra', [], null]);
});
test('ângulos que falham deixam o roteiro que havia, e dá pra pedir de novo', async t => {
  let falhar = true; const { p, ideias, id } = await comRoteiro(t, { angulos: async ({ ja }) => { if (falhar) throw new Error('caiu'); return [...ja, { angulo: 'erro', roteiro: ROT('E') }]; } });
  p.pedirAngulos(id); await p.esperarOcioso(); assert.deepEqual([ideias()[0].erro, ideias()[0].roteiro, ideias()[0].roteiros], [{ trabalho: 'angulos', mensagem: 'caiu' }, ROT('A'), []]);
  falhar = false; p.pedirAngulos(id); await p.esperarOcioso(); assert.deepEqual([ideias()[0].erro, ideias()[0].roteiros.length], [null, 2]); p.pedirAngulos(id); assert.equal(ideias()[0].trabalho, 'angulos'); await p.esperarOcioso(); // two are fewer than three
});
test('fechada enquanto escrevia os ângulos de uma ideia: ao abrir continua, sem repetir nada', async t => {
  const um = await comRoteiro(t, { angulos: ({ signal }) => pendente(signal) }); um.p.pedirAngulos(um.id); await ate(() => um.p.estado().trabalhando.length === 1); await um.p.pararTudo();
  assert.deepEqual([um.ideias()[0].trabalho, um.ideias()[0].erro, um.ideias()[0].roteiro], ['angulos', null, ROT('A')]);
  const dois = montar(t, {}, um.dados); dois.p.retomar(); await dois.p.esperarOcioso(); assert.deepEqual([dois.ideias()[0].trabalho, dois.ideias()[0].roteiros.map(r => r.angulo)], [null, [null, 'historia', 'passos']]);
});
test('Fazer vídeo enquanto os ângulos são escritos: o vídeo continua o pedido, com o roteiro que a ideia já tem', async t => {
  const { p, ideias, id } = await comRoteiro(t, { angulos: ({ signal }) => pendente(signal) }); p.pedirAngulos(id); await ate(() => p.estado().trabalhando.length === 1);
  const f = p.aprovar(id); await p.esperarOcioso(); assert.deepEqual([f.etapa, f.maisAngulos, f.angulosDe, f.roteiro.titulo, ideias()[0].trabalho], ['roteiro', true, 'aprovacao-roteiro', 'A', null]);
  assert.deepEqual(f.historico.map(h => [h.etapa, h.nota]), [['roteiro', 'mais ângulos']]);
  // The Roteiro ends it there, or she gives it up, as in any video.
  const [r] = f.roteiros, tres = [r, ...['passos', 'erro'].map(angulo => ({ angulo, roteiro: { ...r.roteiro, titulo: angulo } }))], g = aplicar(f, { tipo: 'concluiu', dados: { roteiros: tres, roteiro: null } });
  assert.deepEqual([g.etapa, g.roteiros.length, g.roteiro], ['aprovacao-roteiro', 3, null]); assert.deepEqual([(x => [x.etapa, x.roteiro.titulo])(aplicar(aplicar(f, { tipo: 'falhou', mensagem: 'x' }), { tipo: 'desistiu-dos-angulos' }))], [['aprovacao-roteiro', 'A']]);
});

test('ideia que já virou conteúdo, pedida pra um dia: ganha a data se não tem; se tem, fica a dela', async t => {
  const { p, ideias, store } = await comIdeias(t), [a, b] = ideias(), dia = n => new Date(Date.now() + n * 86_400_000).toISOString(), f = p.aprovar(a.id); assert.equal(f.dataPlanejada, null);
  assert.deepEqual([p.aprovar(a.id, { dataPlanejada: dia(3) }).id, store.listar().length], [f.id, 1]); const com = store.carregar(f.id).dataPlanejada; assert.ok(com); p.aprovar(a.id, { dataPlanejada: dia(5) }); p.aprovar(a.id); assert.equal(store.carregar(f.id).dataPlanejada, com);
  const g = p.aprovar(b.id); store.salvar({ ...store.carregar(g.id), etapa: 'concluido' }); assert.equal(p.aprovar(b.id, { dataPlanejada: dia(3) }).dataPlanejada, null, 'o que já saiu fica como está');
});
test('ideia aprovada pra um dia: a data vai pro vídeo ou pro carrossel; inválida não cria nada', async t => {
  const { p, ideias, store } = await comIdeias(t), [a, b, c] = ideias(), em = new Date(Date.now() + 3 * 86_400_000).toISOString(), pedidos = [];
  assert.throws(() => p.aprovar(a.id, { dataPlanejada: 'amanhã' }), e => e.status === 400 && /dia e a hora/.test(e.message)); assert.equal(store.listar().length, 0); assert.equal(ideias()[0].status, 'nova');
  assert.equal(p.aprovar(a.id, { dataPlanejada: em }).dataPlanejada, em); assert.equal(p.aprovar(b.id).dataPlanejada, null);
  p.fazerCarrossel = pedido => { pedidos.push(pedido); return { id: 'c' }; }; p.aprovar(c.id, { tipo: 'carrossel', objetivo: 'ensinar', chamada: { para: 'comentar', palavra: 'X' }, dataPlanejada: em }); assert.equal(pedidos[0].dataPlanejada, em);
});
