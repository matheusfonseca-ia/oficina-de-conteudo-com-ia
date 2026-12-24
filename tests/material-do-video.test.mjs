import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { materialDoVideo, temMaterial } from '../lib/material-do-video.mjs';

const ROTEIRO = { titulo: 'Bolo por encomenda', gancho: 'Perdi metade dos pedidos.', desenvolvimento: ['Anotei tudo num caderno.'], cta: 'Comenta BOLO', duracaoSegundos: 40 };
const palavras = (...l) => JSON.stringify(l.map((text, i) => ({ id: `w${i}`, text, start: i, end: i + 1 })));
function pasta(t, arquivos = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-material-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [nome, texto] of Object.entries(arquivos)) por(dir, nome, texto); return dir;
}
function por(dir, nome, texto) { const arq = path.join(dir, nome); fs.mkdirSync(path.dirname(arq), { recursive: true }); fs.writeFileSync(arq, texto); return arq; }
const TODOS = { 'edit/transcricao.md': 'A fala final.\n\nSegundo parágrafo.\n', 'edit/work/transcript.json': palavras('A', 'fala', 'bruta.'), 'edit/resumo.md': '# Resumo do vídeo\nTema: bolo' };
const de = (pastaVideo, ficha = {}) => materialDoVideo({ pastaVideo, ficha });

test('as quatro fontes, na ordem: fala final, gravação, roteiro e resumo', t => {
  const dir = pasta(t, TODOS), ficha = { roteiro: ROTEIRO };
  assert.deepEqual(de(dir, ficha), { de: 'transcricao', texto: 'A fala final.\n\nSegundo parágrafo.', minimo: 6 });
  fs.rmSync(path.join(dir, 'edit/transcricao.md')); assert.deepEqual(de(dir, ficha), { de: 'bruto', texto: 'A fala bruta.', minimo: 6 });
  fs.rmSync(path.join(dir, 'edit/work/transcript.json')); const r = de(dir, ficha); assert.equal(r.de, 'roteiro'); assert.equal(r.minimo, 6); assert.match(r.texto, /Perdi metade dos pedidos[^]*Anotei tudo num caderno[^]*Comenta BOLO/);
  assert.deepEqual(de(dir), { de: 'resumo', texto: '# Resumo do vídeo\nTema: bolo', minimo: 4 });
  fs.rmSync(path.join(dir, 'edit/resumo.md')); assert.equal(de(dir), null); assert.equal(de(path.join(dir, 'nao-existe')), null);
});
test('a transcrição de trabalho também pode estar em work/wh', t => {
  assert.deepEqual(de(pasta(t, { 'edit/work/wh/transcript.json': palavras(' Oi,', ' gente.') })), { de: 'bruto', texto: 'Oi, gente.', minimo: 6 });
  assert.equal(de(pasta(t, { 'edit/work/transcript.json': '{', 'edit/work/wh/transcript.json': palavras('Boa') })).texto, 'Boa');
});
test('arquivo vazio, quebrado ou em outro formato passa pra próxima fonte', t => {
  for (const ruim of ['', '{', 'null', '[]', '{"segments":[{"text":"oi"}]}', '["oi"]', '[null,3,{"text":7},{"texto":"oi"}]', palavras(' ', '...', '♪')]) assert.equal(de(pasta(t, { ...TODOS, 'edit/transcricao.md': ' \n', 'edit/work/transcript.json': ruim })).de, 'resumo', ruim);
  for (const ruim of ['', '\uFEFF\n', '# Transcrição\n\n', '---\n...', Buffer.from('A fala', 'utf16le')]) assert.equal(de(pasta(t, { ...TODOS, 'edit/transcricao.md': ruim })).de, 'bruto', String(ruim));
  for (const roteiro of ['texto', {}, { titulo: 'x', gancho: 'y' }, { titulo: 'x', desenvolvimento: [] }]) assert.equal(de(pasta(t, { 'edit/resumo.md': 'Tema: bolo' }), { roteiro }).de, 'resumo', JSON.stringify(roteiro));
  const dir = pasta(t, { 'edit/resumo.md': 'Tema: bolo' }); fs.mkdirSync(path.join(dir, 'edit/transcricao.md')); assert.equal(de(dir).de, 'resumo', 'uma pasta com o nome do arquivo');
});
test('a marca do começo do arquivo não entra no texto nem quebra a lista', t => {
  assert.equal(de(pasta(t, { 'edit/transcricao.md': '\uFEFFOi.\r\n\r\nTchau.' })).texto, 'Oi.\n\nTchau.'); assert.equal(de(pasta(t, { 'edit/work/transcript.json': `\uFEFF${palavras('Oi.')}` })).texto, 'Oi.');
});
test('cem mil letras chegam inteiras; um arquivo absurdo não é lido', t => {
  const longa = 'palavra '.repeat(12_500).trim(); assert.equal(de(pasta(t, { 'edit/transcricao.md': longa })).texto, longa); assert.equal(de(pasta(t, { 'edit/work/transcript.json': palavras(...longa.split(' ')) })).texto, longa);
  const dir = pasta(t, TODOS); fs.truncateSync(path.join(dir, 'edit/transcricao.md'), 200 * 1024 * 1024); assert.equal(de(dir).de, 'bruto');
});
test('um atalho pra fora da pasta do vídeo não é seguido', { skip: process.platform === 'win32' }, t => {
  const fora = pasta(t, { 'segredo.md': 'Senha do banco', 'edit/transcricao.md': 'De outro vídeo' }), dir = pasta(t, { 'edit/resumo.md': 'Tema: bolo', 'edit/fala.md': 'De dentro' });
  fs.symlinkSync(path.join(fora, 'segredo.md'), path.join(dir, 'edit/transcricao.md')); assert.equal(de(dir).de, 'resumo'); assert.equal(temMaterial({ pastaVideo: dir, ficha: {} }), true);
  fs.rmSync(path.join(dir, 'edit/transcricao.md')); fs.symlinkSync('fala.md', path.join(dir, 'edit/transcricao.md')); assert.equal(de(dir).texto, 'De dentro');
  const outro = pasta(t); fs.symlinkSync(path.join(fora, 'edit'), path.join(outro, 'edit')); assert.equal(de(outro), null); assert.equal(temMaterial({ pastaVideo: outro, ficha: {} }), false);
});
test('perguntar se há texto não lê o arquivo de novo enquanto ele não muda', t => {
  const dir = pasta(t, { 'edit/work/transcript.json': palavras('Oi') }), arq = path.join(dir, 'edit/work/transcript.json'), tem = (ficha = {}) => temMaterial({ pastaVideo: dir, ficha }), lido = t.mock.method(fs, 'readFileSync');
  assert.equal(tem(), true); assert.equal(lido.mock.callCount(), 1); for (let i = 0; i < 5; i++) assert.equal(tem(), true); assert.equal(lido.mock.callCount(), 1);
  fs.writeFileSync(arq, 'estragou'); assert.equal(tem(), false); assert.equal(tem(), false); assert.equal(lido.mock.callCount(), 2); assert.equal(tem({ roteiro: ROTEIRO }), true); assert.equal(lido.mock.callCount(), 2);
  fs.rmSync(arq); assert.equal(tem(), false); por(dir, 'edit/resumo.md', 'Tema: bolo'); assert.equal(tem(), true);
});
test('arquivo que não deu pra ler agora é tentado de novo na próxima vez', t => {
  const dir = pasta(t, { 'edit/transcricao.md': 'Oi.' }), ler = t.mock.method(fs, 'readFileSync', () => { throw Object.assign(new Error('ocupado'), { code: 'EBUSY' }); });
  assert.equal(temMaterial({ pastaVideo: dir, ficha: {} }), false); ler.mock.restore(); assert.equal(temMaterial({ pastaVideo: dir, ficha: {} }), true);
});
