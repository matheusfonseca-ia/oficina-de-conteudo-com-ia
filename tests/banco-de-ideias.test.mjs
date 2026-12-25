import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BancoDeIdeias, MAX_MODELOS } from '../lib/banco-de-ideias.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-ban-'));
const ROT = { titulo: 'T', gancho: 'G', desenvolvimento: ['a'], cta: 'C', duracaoSegundos: 40 };
const comPastas = () => { const d = tmp(), b = new BancoDeIdeias(d); return { d, b, pastas: b.salvarPastas([{ nome: 'Vendas', sobre: 'x' }, { nome: 'Rotina' }]) }; };

test('folders: named, unique, at least one; ids survive a rename', () => {
  const { b, pastas } = comPastas();
  assert.equal(pastas.length, 2);
  const [p] = b.salvarPastas([{ id: pastas[0].id, nome: ' Vendas  e IA ' }, { nome: '  ' }]);
  assert.deepEqual([p.id, p.nome], [pastas[0].id, 'Vendas e IA']);
  assert.throws(() => b.salvarPastas([]), /pelo menos uma pasta/);
  assert.throws(() => b.salvarPastas([{ nome: 'A' }, { nome: 'a' }]), /mesmo nome/);
  assert.throws(() => b.salvarPastas(Array.from({ length: 9 }, (_, i) => ({ nome: 'P' + i }))), /até 8 pastas/);
});

test('ideas are numbered per folder and survive reopening; the request leaves with them', () => {
  const { d, b, pastas: [v, r] } = comPastas();
  const p = b.criarPedido({ tipo: 'ideias', texto: 'ia' });
  b.entregar(p.id, [{ pastaId: v.id, titulo: '1' }, { pastaId: v.id, titulo: '2' }, { pastaId: r.id, titulo: '3' }]);
  const outro = new BancoDeIdeias(d).ler();
  assert.deepEqual(outro.ideias.map(i => [i.titulo, i.numero, i.status]), [['1', 1, 'nova'], ['2', 2, 'nova'], ['3', 1, 'nova']]);
  assert.equal(outro.pedidos.length, 0);
});

test('removing a folder moves its ideas to the first one, with new numbers', () => {
  const { b, pastas: [v, r] } = comPastas();
  b.entregar('x', [{ pastaId: v.id, titulo: 'a' }, { pastaId: r.id, titulo: 'b' }, { pastaId: r.id, titulo: 'c' }]);
  b.salvarPastas([v]);
  assert.deepEqual(b.ler().ideias.map(i => [i.titulo, i.pastaId, i.numero]), [['a', v.id, 1], ['b', v.id, 2], ['c', v.id, 3]]);
});

test('a notice keeps the request on screen until it is dismissed', () => {
  const { b, pastas: [v] } = comPastas();
  const p = b.criarPedido({ tipo: 'ideias' });
  b.entregar(p.id, [{ pastaId: v.id, titulo: 'a' }], { aviso: 'sem números' });
  assert.deepEqual([b.pedido(p.id).estado, b.pedido(p.id).aviso], ['pronto', 'sem números']);
  b.tirarPedido(p.id); assert.equal(b.pedido(p.id), null);
});

test('an unreadable file is set aside, never overwritten', () => {
  const { d, b } = comPastas();
  fs.writeFileSync(b.arquivo, '{"ideias": [');
  const novo = new BancoDeIdeias(d);
  assert.deepEqual(novo.pastas(), []);
  novo.salvarPastas([{ nome: 'Nova' }]);
  const copia = fs.readdirSync(b.dir).find(n => n.startsWith('banco-corrompido-'));
  assert.equal(fs.readFileSync(path.join(b.dir, copia), 'utf8'), '{"ideias": [');
});

test('a write the disk refuses changes nothing in memory', t => {
  const { b } = comPastas();
  t.mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('disco cheio'), { code: 'ENOSPC' }); });
  assert.throws(() => b.salvarPastas([{ nome: 'Outra' }]), /disco cheio/);
  assert.equal(b.pastas().length, 2);
});

test('models: newest first, one per video, capped', () => {
  const { b } = comPastas();
  const m = b.guardarModelo({ roteiro: ROT, videoId: 'v1' });
  b.guardarModelo({ roteiro: ROT, videoId: 'v2' });
  const de_novo = b.guardarModelo({ roteiro: { ...ROT, titulo: 'Novo' }, videoId: 'v1' });
  assert.equal(de_novo.id, m.id);
  assert.deepEqual(b.modelos().map(x => [x.videoId, x.roteiro.titulo]), [['v1', 'Novo'], ['v2', 'T']]);
  for (let i = 0; i < 20; i++) b.guardarModelo({ roteiro: ROT, videoId: 'x' + i });
  assert.equal(b.modelos().length, MAX_MODELOS);
  b.tirarModelo(b.modelos()[0].id); assert.equal(b.modelos().length, MAX_MODELOS - 1);
});

test('what comes out is a copy: changing it does not change the bank', () => {
  const { b } = comPastas();
  b.pastas()[0].nome = 'x'; assert.equal(b.pastas()[0].nome, 'Vendas');
});

test('a bank that exists but cannot be read now is never replaced by an empty one', t => {
  const { d, b, pastas } = comPastas();
  b.entregar(b.criarPedido({ tipo: 'ideias' }).id, [{ titulo: 'A', pastaId: pastas[0].id }]);
  const antes = fs.readFileSync(b.arquivo, 'utf8'), de = fs.readFileSync, outro = new BancoDeIdeias(d);
  let falhas = Infinity;
  const mock = t.mock.method(fs, 'readFileSync', (arq, ...r) => { if (arq === b.arquivo && falhas-- > 0) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return de(arq, ...r); });
  assert.throws(() => outro.ler(), /Não consegui abrir as suas ideias/);
  assert.throws(() => outro.salvarPastas([{ nome: 'Nova' }]), /Não consegui abrir/);
  falhas = 2; // the antivirus lets go: read on the third try
  assert.equal(outro.ler().ideias.length, 1);
  mock.mock.restore();
  assert.equal(fs.readFileSync(b.arquivo, 'utf8'), antes);
});

test('banco de antes: videoId vira destino de vídeo e o carrossel continua disponível', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-banco-')); fs.mkdirSync(path.join(d, 'pesquisa'));
  fs.writeFileSync(path.join(d, 'pesquisa', 'banco.json'), JSON.stringify({ versao: 1, rev: 4, pastas: [{ id: 'p', nome: 'Vendas', sobre: '' }], ideias: [{ id: 'i1', titulo: 'A', status: 'aprovada', videoId: 'v1' }, { id: 'i2', titulo: 'B', status: 'nova', videoId: null }] }));
  const b = new BancoDeIdeias(d); assert.deepEqual(b.ideia('i1').destinos, { video: 'v1', carrossel: null }); assert.deepEqual(b.ideia('i2').destinos, { video: null, carrossel: null }); assert.equal(b.ideia('i2').objetivo, null);
  b.mudarIdeia('i1', { destinos: { video: 'v1', carrossel: 'c1' } }); const outro = new BancoDeIdeias(d); assert.deepEqual(outro.ideia('i1').destinos, { video: 'v1', carrossel: 'c1' }); assert.ok(!('videoId' in outro.ideia('i1')));
});

test('banco da 0.9.0: a ideia abre sem ângulos, com o roteiro que tinha, e nada muda no disco', () => {
  const d = tmp(); fs.mkdirSync(path.join(d, 'pesquisa')); const texto = JSON.stringify({ versao: 1, rev: 4, pastas: [{ id: 'p', nome: 'Vendas', sobre: '' }], ideias: [{ id: 'i', pastaId: 'p', titulo: 'A', status: 'nova', roteiro: ROT, destinos: { video: null, carrossel: null } }] });
  fs.writeFileSync(path.join(d, 'pesquisa', 'banco.json'), texto); const b = new BancoDeIdeias(d), i = b.ideia('i'); assert.deepEqual([i.roteiros, i.roteiro], [[], ROT]); assert.equal(fs.readFileSync(b.arquivo, 'utf8'), texto);
  const [n] = b.entregar('x', [{ pastaId: 'p', titulo: 'B' }]); assert.deepEqual([n.roteiros, n.roteiro], [[], null]);
});
