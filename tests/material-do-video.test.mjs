import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { arquivosDoMaterial, materialDoVideo, temMaterial } from '../lib/material-do-video.mjs';

const ROTEIRO = { titulo: 'Bolo por encomenda', gancho: 'Perdi metade dos pedidos.', desenvolvimento: ['Anotei tudo num caderno.'], cta: 'Comenta BOLO', duracaoSegundos: 40 };
const palavras = (...l) => JSON.stringify(l.map((text, i) => ({ id: `w${i}`, text, start: i, end: i + 1 })));
function pasta(t, arquivos = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-material-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [nome, texto] of Object.entries(arquivos)) por(dir, nome, texto); return dir;
}
function por(dir, nome, texto) { const arq = path.join(dir, nome); fs.mkdirSync(path.dirname(arq), { recursive: true }); fs.writeFileSync(arq, texto); return arq; }
const fala = (n, p = 'palavra') => Array.from({ length: n }, (_, i) => `${p}${i}`), LONGA = fala(100).join(' ');
const TODOS = { 'edit/transcricao.md': `A fala final.\n\n${LONGA}\n`, 'edit/work/transcript.json': palavras('Bruta', ...fala(100)), 'edit/resumo.md': '# Resumo do vídeo\nTema: bolo' };
const de = (pastaVideo, ficha = {}) => materialDoVideo({ pastaVideo, ficha });

test('as quatro fontes, na ordem: fala final, gravação, roteiro e resumo', t => {
  const dir = pasta(t, TODOS), ficha = { roteiro: ROTEIRO };
  assert.deepEqual(de(dir, ficha), { de: 'transcricao', texto: `A fala final.\n\n${LONGA}`, minimo: 6 });
  fs.rmSync(path.join(dir, 'edit/transcricao.md')); assert.deepEqual(de(dir, ficha), { de: 'bruto', texto: `Bruta ${LONGA}`, minimo: 6 });
  fs.rmSync(path.join(dir, 'edit/work/transcript.json')); const r = de(dir, ficha); assert.equal(r.de, 'roteiro'); assert.equal(r.minimo, 6); assert.match(r.texto, /Perdi metade dos pedidos[^]*Anotei tudo num caderno[^]*Comenta BOLO/);
  assert.deepEqual(de(dir), { de: 'resumo', texto: '# Resumo do vídeo\nTema: bolo', minimo: 4 });
  fs.rmSync(path.join(dir, 'edit/resumo.md')); assert.equal(de(dir), null); assert.equal(de(path.join(dir, 'nao-existe')), null);
});
test('da gravação, vale a transcrição com mais palavras, em qualquer pasta de trabalho até três níveis', t => {
  for (const onde of ['', 'pk/', 'pk2/', 'tx/pk/', 'tx/cut/', 'a/b/c/']) { const dir = pasta(t, { 'edit/work/wh/transcript.json': palavras(...fala(70, 'trecho')), [`edit/work/${onde}transcript.json`]: palavras(...fala(565)) }); assert.equal(de(dir).texto, fala(565).join(' '), onde); }
  assert.equal(de(pasta(t, { 'edit/work/a/b/c/d/transcript.json': palavras('fundo') })), null); for (const x of ['node_modules', '.cache']) assert.equal(de(pasta(t, { [`edit/work/${x}/transcript.json`]: palavras('Oi') })), null, x);
  assert.equal(de(pasta(t, { 'edit/work/transcript.json': '{', 'edit/work/wh/transcript.json': palavras('Boa') })).texto, 'Boa', 'a quebrada não conta');
});
test('duas do mesmo tamanho: a mais recente', t => {
  const dir = pasta(t, { 'edit/work/a/transcript.json': palavras('velha'), 'edit/work/b/transcript.json': palavras('nova') }), quando = (x, s) => fs.utimesSync(path.join(dir, `edit/work/${x}/transcript.json`), s, s); quando('a', 100); quando('b', 200); assert.equal(de(dir).texto, 'nova'); quando('a', 300); assert.equal(de(dir).texto, 'velha');
});
test('transcrição de poucos segundos não passa na frente do roteiro nem do resumo; sozinha, serve', t => {
  const dir = pasta(t, { 'edit/work/wh/transcript.json': palavras(...fala(39)), 'edit/resumo.md': 'Tema: bolo' }); assert.equal(de(dir, { roteiro: ROTEIRO }).de, 'roteiro'); assert.equal(de(dir).de, 'resumo'); fs.rmSync(path.join(dir, 'edit/resumo.md')); assert.equal(de(dir).de, 'bruto');
  assert.equal(de(pasta(t, { 'edit/work/transcript.json': palavras(...fala(40)), 'edit/resumo.md': 'Tema: bolo' })).de, 'bruto');
});
test('fala curta pede de 4 a 6 slides, como o resumo', t => {
  for (const [n, minimo] of [[79, 4], [80, 6]]) { assert.equal(de(pasta(t, { 'edit/transcricao.md': fala(n).join(' ') })).minimo, minimo); assert.equal(de(pasta(t, { 'edit/work/transcript.json': palavras(...fala(n)) })).minimo, minimo); }
});
test('marca de som não é fala', t => {
  for (const marca of ['[Music]', '[Música]', '(risos)', '[MÚSICA DE FUNDO]', '(Aplausos)', '[BLANK_AUDIO]', '[ Risos ]']) { assert.equal(de(pasta(t, { 'edit/transcricao.md': `${marca}\n\n${marca}`, 'edit/work/transcript.json': palavras(...marca.split(' ')) })), null, marca); assert.equal(de(pasta(t, { 'edit/transcricao.md': `Oi, gente. ${marca}\n\n${marca}\n\nTchau.` })).texto, 'Oi, gente.\n\nTchau.', marca); }
  assert.equal(de(pasta(t, { 'edit/work/transcript.json': palavras('Oi', '[', 'Music', ']', 'gente.') })).texto, 'Oi gente.'); for (const x of ['[Música de fundo]', '[MUSIC PLAYING]', '(Risos e aplausos)', '(risos.)']) assert.equal(de(pasta(t, { 'edit/transcricao.md': `Oi. ${x}` })).texto, 'Oi.', x);
  for (const normal of ['Música boa (a do João) e [entre colchetes]  fim.', 'Fui lá (Palmas, no Tocantins).', 'Parei (pausa pro café, que eu adoro).', 'Ouvi (som de carro velho).', 'Ri (risos que não acabavam).']) assert.equal(de(pasta(t, { 'edit/transcricao.md': normal })).texto, normal);
});
test('arquivosDoMaterial: a fala final, a transcrição escolhida e o resumo, só arquivo de verdade de dentro do vídeo', t => {
  const dir = pasta(t, { ...TODOS, 'edit/work/pk/transcript.json': palavras(...fala(300)) }), nomes = () => arquivosDoMaterial(dir).map(x => x.nome.split(path.sep).join('/')); assert.deepEqual(nomes(), ['transcricao.md', 'work/pk/transcript.json', 'resumo.md']);
  fs.rmSync(path.join(dir, 'edit/transcricao.md')); fs.mkdirSync(path.join(dir, 'edit/transcricao.md')); fs.rmSync(path.join(dir, 'edit/work'), { recursive: true }); fs.rmSync(path.join(dir, 'edit/resumo.md')); assert.deepEqual(nomes(), []);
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
  const ligada = pasta(t, { 'edit/work/x.txt': '' }), longe = pasta(t, { 'pk/transcript.json': palavras('Alheia') }); fs.symlinkSync(path.join(longe, 'pk'), path.join(ligada, 'edit/work/pk')); assert.equal(de(ligada), null); assert.equal(temMaterial({ pastaVideo: ligada, ficha: {} }), false);
  const outro = pasta(t); fs.symlinkSync(path.join(fora, 'edit'), path.join(outro, 'edit')); assert.equal(de(outro), null); assert.equal(temMaterial({ pastaVideo: outro, ficha: {} }), false);
});
test('perguntar se há texto não lê o arquivo de novo enquanto ele não muda', t => {
  const dir = pasta(t, { 'edit/work/transcript.json': palavras('Oi') }), arq = path.join(dir, 'edit/work/transcript.json'), tem = (ficha = {}) => temMaterial({ pastaVideo: dir, ficha }), lido = t.mock.method(fs, 'readFileSync');
  assert.equal(tem(), true); assert.equal(lido.mock.callCount(), 1); for (let i = 0; i < 5; i++) assert.equal(tem(), true); assert.equal(lido.mock.callCount(), 1);
  fs.writeFileSync(arq, 'estragou'); assert.equal(tem(), false); assert.equal(tem(), false); assert.equal(lido.mock.callCount(), 2); assert.equal(tem({ roteiro: ROTEIRO }), true); assert.equal(lido.mock.callCount(), 2);
  fs.rmSync(arq); assert.equal(tem(), false); por(dir, 'edit/resumo.md', 'Tema: bolo'); assert.equal(tem(), true);
});
test('perguntar se há texto não lista de novo uma pasta que não mudou, e só procura a gravação quando não há mais nada', t => {
  const dir = pasta(t, { 'edit/resumo.md': 'Tema: bolo', 'edit/work/pk/quadro.png': 'x' }), lista = t.mock.method(fs, 'readdirSync'), tem = () => temMaterial({ pastaVideo: dir, ficha: {} }); assert.equal(tem(), true); assert.equal(lista.mock.callCount(), 0);
  fs.rmSync(path.join(dir, 'edit/resumo.md')); const n = (assert.equal(tem(), false), lista.mock.callCount()); assert.ok(n > 0); for (let i = 0; i < 5; i++) tem(); assert.equal(lista.mock.callCount(), n); por(dir, 'edit/work/pk/transcript.json', palavras('Oi')); assert.equal(tem(), true);
});
test('arquivo que não deu pra ler agora é tentado de novo na próxima vez', t => {
  const dir = pasta(t, { 'edit/transcricao.md': 'Oi.' }), ler = t.mock.method(fs, 'readFileSync', () => { throw Object.assign(new Error('ocupado'), { code: 'EBUSY' }); });
  assert.equal(temMaterial({ pastaVideo: dir, ficha: {} }), false); ler.mock.restore(); assert.equal(temMaterial({ pastaVideo: dir, ficha: {} }), true);
});
