import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FichasStore } from '../lib/fichas-store.mjs';
import { acharIrmao, aplicar, comoEditarDeNovo, criarFicha, nomeDaVersao } from '../lib/ficha.mjs';
import { ajustarPronto, gravarTambem, refazerVideo } from '../lib/nova-versao.mjs';

const POST = { opcoes: [{ numero: 1, angulo: '', titulo: 'T', legenda: 'Legenda aprovada', hashtags: ['#a'], recusada: false }], escolhida: 0, titulo: 'T', legenda: 'Legenda aprovada', hashtags: ['#a'], horario: '2026-01-05T18:00:00.000Z', motivoHorario: '' };
const PUB = { pedido: { contas: [], quando: null }, tentativas: 2, postIds: ['p'], contas: { a: { plataforma: 'instagram', status: 'publicado', link: 'https://x' } }, publicadoEm: '2026-01-05T18:00:00.000Z' };
function montar(extra = {}) {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-versao-')), store = new FichasStore(dados); store.garantirPastas();
  const id = '2026-01-01-video', pasta = store.pasta(id); fs.mkdirSync(path.join(pasta, 'edit', 'projeto'), { recursive: true }); fs.mkdirSync(path.join(pasta, 'broll'));
  for (const [n, t] of [['bruto.mp4', 'gravação'], ['broll/a.mp4', 'clipe'], ['edit/final.mp4', 'versão 1'], ['edit/miniatura.jpg', 'jpg'], ['edit/resumo.md', 'resumo'], ['edit/escolhas.json', '{}'], ['edit/projeto/index.html', 'projeto']]) fs.writeFileSync(path.join(pasta, n), t);
  const ficha = store.salvar({ ...criarFicha({ id, porta: 'bruto', tema: 'Meu vídeo', bruto: 'bruto.mp4' }), etapa: 'concluido', edicao: { sessao: 's-1' }, postagem: POST, ...extra });
  const ler = (i, n) => { try { return fs.readFileSync(path.join(store.pasta(i), n), 'utf8'); } catch { return null; } };
  return { store, ficha, id, ler };
}

test('nomeDaVersao conta as versões que já existem', () => {
  assert.equal(nomeDaVersao('Meu vídeo', ['Meu vídeo', 'Outro (versão 9)']), 'Meu vídeo (versão 2)');
  assert.equal(nomeDaVersao('Meu vídeo (versão 2)', ['Meu vídeo', 'Meu vídeo (versão 2)', 'Meu vídeo (versão 3)', null]), 'Meu vídeo (versão 4)');
});

test('comoEditarDeNovo diz o que dá pra fazer em cada etapa', () => {
  const de = (etapa, extra = {}) => { const r = comoEditarDeNovo({ etapa, ...extra }); return [!r.ajuste, !r.refazer]; };
  assert.deepEqual(de('editando'), [false, false]); assert.deepEqual(de('cancelado'), [false, false]); assert.deepEqual(de('exportando'), [false, false]);
  assert.deepEqual(de('aprovacao-video'), [false, true]); assert.deepEqual(de('agendado'), [false, true]); assert.deepEqual(de('postagem'), [false, true]); assert.deepEqual(de('postagem', { erro: {} }), [true, true]);
  for (const e of ['aprovacao-pacote', 'pronto-pra-postar', 'aguardando-numeros', 'concluido']) assert.deepEqual(de(e), [true, true], e);
});

test('ajuste: a versão pronta vira um vídeo próprio e o projeto continua na mesma pasta e conversa', () => {
  const m = montar({ publicacao: PUB, analise: { proxima: null, leituras: [{ marco: '7d' }] } }), nova = ajustarPronto({ store: m.store, ficha: m.ficha, texto: ' legenda maior ' });
  assert.deepEqual([nova.id, nova.tema, nova.etapa, nova.revisao, nova.edicao.sessao, nova.publicacao, nova.analise, nova.tentativasPublicacao], [m.id, 'Meu vídeo (versão 2)', 'editando', 'legenda maior', 's-1', null, null, 2]);
  assert.equal(m.ler(m.id, 'edit/final.mp4'), null); assert.equal(m.ler(m.id, 'edit/projeto/index.html'), 'projeto');
  const g = m.store.listar().find(f => f.id !== m.id); assert.deepEqual([g.tema, g.etapa, g.versaoDe, g.publicacao.publicadoEm, g.analise.leituras.length, g.postagem.legenda], ['Meu vídeo', 'concluido', m.id, PUB.publicadoEm, 1, 'Legenda aprovada']);
  assert.equal(m.ler(g.id, 'edit/final.mp4'), 'versão 1'); assert.equal(m.ler(g.id, 'edit/resumo.md'), 'resumo'); assert.equal(m.ler(g.id, 'edit/projeto/index.html'), null);
  // Exported again: the caption that was approved comes back, with a time in the future, and the Postagem does not write.
  let f = aplicar(nova, { tipo: 'concluiu', dados: {} }); f = aplicar(f, { tipo: 'aprovou' }); const agora = Date.parse('2026-02-01T12:00:00Z'); f = aplicar(f, { tipo: 'concluiu', dados: {} }, agora);
  assert.equal(f.etapa, 'aprovacao-pacote'); assert.equal(f.postagem.legenda, 'Legenda aprovada'); assert.equal(f.postagem.horario, '2026-02-02T18:00:00.000Z');
});

test('a versão guardada também dá pra refazer: a gravação e os clipes estão na pasta da versão nova', async () => {
  const m = montar(); ajustarPronto({ store: m.store, ficha: m.ficha, texto: 'x' }); const g = m.store.listar().find(f => f.id !== m.id);
  assert.match(comoEditarDeNovo(g).ajuste, /versão mais nova/); assert.throws(() => ajustarPronto({ store: m.store, ficha: g, texto: 'y' }), /versão mais nova/);
  const nova = await refazerVideo({ store: m.store, ficha: g });
  assert.deepEqual([nova.tema, nova.semProjeto, m.ler(nova.id, 'bruto.mp4'), m.ler(nova.id, 'broll/a.mp4')], ['Meu vídeo (versão 3)', undefined, 'gravação', 'clipe']);
});

test('ajuste: esperando os números, a leitura continua na versão guardada; sem texto ou agendado, nada muda', () => {
  const m = montar({ etapa: 'aguardando-numeros', publicacao: PUB });
  assert.throws(() => ajustarPronto({ store: m.store, ficha: m.ficha, texto: ' ' }), /Escreva o que mudar/);
  assert.throws(() => ajustarPronto({ store: m.store, ficha: { ...m.ficha, etapa: 'agendado' }, texto: 'x' }), /agendado/);
  assert.equal(m.store.listar().length, 1); assert.equal(fs.readdirSync(m.store.videosDir).length, 1); assert.equal(m.ler(m.id, 'edit/final.mp4'), 'versão 1');
  ajustarPronto({ store: m.store, ficha: m.ficha, texto: 'x' }); assert.equal(m.store.listar().find(f => f.id !== m.id).etapa, 'aguardando-numeros');
});

test('ajuste: se não der pra gravar, o vídeo pronto volta pro lugar', () => {
  const m = montar(), salvar = m.store.salvar.bind(m.store); m.store.salvar = () => { throw new Error('disco cheio'); };
  assert.throws(() => ajustarPronto({ store: m.store, ficha: m.ficha, texto: 'x' }), /disco cheio/); m.store.salvar = salvar;
  assert.equal(m.ler(m.id, 'edit/final.mp4'), 'versão 1'); assert.equal(fs.readdirSync(m.store.videosDir).length, 1);
});

test('refazer: vídeo novo com a mesma gravação e os clipes, sem nada da edição; o original não muda', async () => {
  const m = montar({ etapa: 'agendado', publicacao: PUB }), antes = JSON.stringify(m.store.carregar(m.id)), nova = await refazerVideo({ store: m.store, ficha: m.ficha });
  assert.deepEqual([nova.tema, nova.etapa, nova.versaoDe, nova.edicao.sessao, nova.publicacao, nova.postagem.legenda], ['Meu vídeo (versão 2)', 'bruto-recebido', m.id, null, null, 'Legenda aprovada']);
  assert.equal(m.ler(nova.id, 'bruto.mp4'), 'gravação'); assert.equal(m.ler(nova.id, 'broll/a.mp4'), 'clipe'); assert.equal(fs.existsSync(path.join(m.store.pasta(nova.id), 'edit')), false);
  assert.equal(JSON.stringify(m.store.carregar(m.id)), antes); assert.equal(m.ler(m.id, 'edit/final.mp4'), 'versão 1');
  fs.rmSync(path.join(m.store.pasta(m.id), 'bruto.mp4')); await assert.rejects(refazerVideo({ store: m.store, ficha: m.ficha }), /gravação original/); assert.equal(fs.readdirSync(m.store.videosDir).length, 2);
});

const naEdit = (m, n, t) => { const arq = path.join(m.store.pasta(m.id), 'edit', n); fs.mkdirSync(path.dirname(arq), { recursive: true }); fs.writeFileSync(arq, t); return arq; }, guardar = m => { ajustarPronto({ store: m.store, ficha: m.ficha, texto: 'x' }); return m.store.listar().find(f => f.id !== m.id); };
const lista = n => JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: `w${i}`, text: `p${i}`, start: i, end: i })));
test('ajuste: a versão guardada leva a fala dela, pra ainda poder virar carrossel', () => {
  const m = montar(); naEdit(m, 'transcricao.md', 'A fala.'); naEdit(m, 'work/pk/transcript.json', lista(60)); naEdit(m, 'work/wh/transcript.json', lista(5)); const g = guardar(m);
  assert.equal(m.ler(g.id, 'edit/transcricao.md'), 'A fala.'); assert.equal(m.ler(g.id, 'edit/work/pk/transcript.json'), lista(60)); assert.equal(m.ler(g.id, 'edit/work/wh/transcript.json'), null, 'só a escolhida');
});
test('ajuste: fala que é atalho pra fora, pasta ou arquivo sem leitura não impede nada', { skip: process.platform === 'win32' }, t => {
  t.mock.method(console, 'error', () => {}); const fora = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-fora-')), 'segredo.md'); fs.writeFileSync(fora, 'segredo');
  for (const estragar of [arq => fs.symlinkSync(fora, arq), arq => fs.mkdirSync(arq), arq => { fs.writeFileSync(arq, 'x'); fs.chmodSync(arq, 0); }, arq => fs.symlinkSync(path.join(path.dirname(fora), 'nada'), arq)]) for (const n of ['transcricao.md', 'work/transcript.json', 'resumo.md']) {
    const m = montar(), arq = path.join(m.store.pasta(m.id), 'edit', n); fs.mkdirSync(path.dirname(arq), { recursive: true }); fs.rmSync(arq, { force: true }); estragar(arq); const g = guardar(m); assert.equal(g.etapa, 'concluido'); assert.equal(m.ler(g.id, 'edit/final.mp4'), 'versão 1'); if (process.getuid?.() !== 0) assert.equal(fs.existsSync(path.join(m.store.pasta(g.id), 'edit', n)), false, `${estragar} ${n}`);
  }
});

// ---- "Gravar também" ----
const rot = gancho => ({ titulo: gancho, gancho, desenvolvimento: ['a'], cta: '', duracaoSegundos: 30 });
const comAngulos = (extra = {}) => montar({ etapa: 'aguardando-gravacao', roteiro: rot('um'), angulo: null, roteiros: [{ angulo: null, roteiro: rot('um') }, { angulo: 'passos', roteiro: rot('dois') }], ...extra });
test('gravar também duas vezes é uma ficha só', async () => {
  const m = comAngulos({ referencia: { titulo: 'R' }, ideiaId: 'i' }), s = gravarTambem({ store: m.store, ficha: m.ficha, angulo: 'passos' });
  assert.deepEqual([s.tema, s.etapa, s.irmaoDe, s.roteiro.gancho, s.referencia.titulo, s.ideiaId], ['Meu vídeo (passo a passo)', 'aguardando-gravacao', m.id, 'dois', 'R', undefined]); assert.match(m.ler(s.id, 'roteiro.md'), /## Gancho\ndois\n/);
  assert.equal(gravarTambem({ store: m.store, ficha: m.ficha, angulo: 'passos' }).id, s.id); assert.equal(m.store.listar().length, 2); assert.deepEqual(m.store.carregar(m.id), m.ficha);
  // The new video went on its own way, with angles of its own: it is still the answer for that one, and only for that one.
  m.store.salvar({ ...s, roteiros: [...s.roteiros, { angulo: 'erro', roteiro: rot('x') }], angulo: 'erro', roteiro: rot('x') }); const mais = { ...m.ficha, roteiros: [...m.ficha.roteiros, { angulo: 'erro', roteiro: rot('três') }] };
  assert.equal(gravarTambem({ store: m.store, ficha: mais, angulo: 'passos' }).id, s.id); const t = gravarTambem({ store: m.store, ficha: mais, angulo: 'erro' }); assert.notEqual(t.id, s.id); assert.equal(m.store.listar().length, 3);
});
test('gravar também numa versão do vídeo acha o que qualquer outra versão já fez', async () => {
  const m = comAngulos({ roteiros: [...['passos', 'erro'].map(angulo => ({ angulo, roteiro: rot(angulo) })), { angulo: null, roteiro: rot('um') }] }), pedir = (ficha, angulo) => gravarTambem({ store: m.store, ficha, angulo }).id, s = pedir(m.ficha, 'passos');
  m.store.salvar({ ...m.ficha, etapa: 'concluido' }); const v2 = await refazerVideo({ store: m.store, ficha: m.store.carregar(m.id) }), v3 = await refazerVideo({ store: m.store, ficha: m.store.salvar({ ...v2, etapa: 'concluido' }) });
  assert.equal(pedir(v2, 'passos'), s); assert.equal(pedir(v3, 'passos'), s, 'a versão da versão também'); const e = pedir(v3, 'erro'); assert.notEqual(e, s); assert.equal(pedir(m.store.carregar(m.id), 'erro'), e, 'e o caminho de volta');
  assert.equal(acharIrmao(m.store.listar(), { ...m.ficha, id: 'outro' }, 'passos'), null, 'outro vídeo, com os mesmos roteiros, não é da família'); assert.equal(acharIrmao(m.store.listar(), m.ficha, 'bastidor'), null);
});
test('gravar também com o outro vídeo em Cancelados faz um novo', () => {
  const m = comAngulos(), pedir = () => gravarTambem({ store: m.store, ficha: m.ficha, angulo: 'passos' }), acha = () => acharIrmao(m.store.listar(), m.ficha, 'passos')?.id ?? null, s = pedir(); assert.equal(acha(), s.id);
  m.store.salvar(aplicar(s, { tipo: 'cancelou-edicao' })); assert.equal(acha(), null, 'quem está em Cancelados não conta'); const novo = pedir(); assert.notEqual(novo.id, s.id); assert.equal(m.store.listar().length, 3);
  assert.equal(pedir().id, novo.id, 'e o segundo clique devolve o novo'); m.store.salvar(aplicar(m.store.carregar(s.id), { tipo: 'voltar-pra-edicao' })); assert.ok([s.id, novo.id].includes(pedir().id), 'o de antes voltou: nada novo é feito'); assert.equal(m.store.listar().length, 3);
});
test('gravar também: o que é recusado, ou que o disco não aceita, não deixa pasta pra trás', t => {
  const m = comAngulos(), pedir = (angulo, ficha = m.ficha) => gravarTambem({ store: m.store, ficha, angulo }), so = () => assert.equal(fs.readdirSync(m.store.videosDir).length, 1);
  assert.throws(() => pedir(null), /já é o roteiro/); assert.throws(() => pedir('erro'), /não existe mais/); assert.throws(() => pedir(undefined), /não existe mais/); assert.throws(() => pedir('passos', { ...m.ficha, etapa: 'aprovacao-roteiro' }), /Escolha primeiro/); assert.throws(() => pedir('passos', { ...m.ficha, tipo: 'carrossel' }), /só existe num vídeo/); so();
  // Switched to that one after the other video was made: it is the script of this one now.
  const s = pedir('passos'); assert.throws(() => pedir('passos', { ...m.ficha, angulo: 'passos', roteiro: rot('dois') }), /já é o roteiro/); fs.rmSync(m.store.pasta(s.id), { recursive: true });
  t.mock.method(m.store, 'salvar', () => { throw new Error('disco cheio'); }); assert.throws(() => pedir('passos'), /disco cheio/); so();
});

test('refazer: o dia mudado enquanto a gravação era copiada é o que vale', async () => {
  const m = montar({ etapa: 'aprovacao-video', dataPlanejada: '2026-01-10T21:00:00.000Z' }), copiando = refazerVideo({ store: m.store, ficha: m.ficha });
  m.store.salvar({ ...m.store.carregar(m.id), dataPlanejada: '2026-01-12T21:00:00.000Z' }); assert.equal((await copiando).dataPlanejada, '2026-01-12T21:00:00.000Z');
});
