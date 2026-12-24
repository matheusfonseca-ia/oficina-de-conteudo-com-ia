// The cheap acceptance (scripts/aceite-carrossel.mjs --tweets --so-texto), with the fake Claude: it stops as soon as the text of the slides is ready.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { chamadasDe, lerJSON } from '../scripts/aceite-relatorio.mjs';
import { pessoas } from '../scripts/aceite-pessoas.mjs';

const SCRIPT = path.join(import.meta.dirname, '..', 'scripts', 'aceite-carrossel.mjs');
const rodar = (...args) => spawnSync(process.execPath, [SCRIPT, '--falso', ...args], { encoding: 'utf8', timeout: 110_000 });
const pasta = t => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-so-texto-'))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('cada pessoa tem quatro temas, com objetivos e chamadas variados; os dois novos só existem no --so-texto', () => {
  for (const [nome, p] of Object.entries(pessoas())) { const temas = [...p.tweets, ...p.soTexto].filter(x => x.de === 'tema'); assert.equal(temas.length, 4, nome); assert.equal(new Set(temas.map(x => x.texto)).size, 4); assert.equal(p.soTexto.length, 2); assert.ok(new Set(temas.map(x => x.objetivo)).size === 3, nome); assert.ok(new Set(temas.map(x => x.chamada.para)).size >= 3, nome); }
});
test('os temas novos: quatro por pessoa, só por tema, sem repetir nenhum, com objetivos, chamadas e entrega variados', () => {
  const todas = Object.values(pessoas()), listas = ['temasNovos', 'temasNovos3', 'temasNovos2'].map(k => todas.flatMap(p => p[k])); for (const novos of listas) { assert.equal(novos.length, 12); assert.equal(novos.filter(x => x.chamada.entrega).length, 6); } assert.equal(new Set([...listas.flat(), ...todas.flatMap(p => [...p.tweets, ...p.soTexto, ...p.estilo])].map(x => x.texto)).size, 36 + 24);
  for (const l of todas.flatMap(p => [p.temasNovos, p.temasNovos3, p.temasNovos2])) { assert.equal(l.length, 4); assert.ok(l.every(x => x.de === 'tema')); assert.equal(new Set(l.map(x => x.objetivo)).size, 3); assert.equal(new Set(l.map(x => x.chamada.para)).size, 4); }
});
test('--temas-novos pede só os quatro novos, e só com --so-texto', t => {
  const base = pasta(t), r = rodar('--pasta', base, '--tweets', '--so-texto', '--temas-novos', '--so', 'plantas'); assert.equal(r.status, 0, r.stdout + r.stderr); const dir = path.join(base, 'prontos', 'plantas'), pastas = fs.readdirSync(dir).sort(); assert.equal(pastas.length, 4); assert.match(fs.readFileSync(path.join(dir, pastas[2], 'texto.md'), 'utf8'), /^# Como parar de comprar planta por impulso/); assert.deepEqual(lerJSON(path.join(base, 'plantas', 'aceite.json')).carrosseis.map(c => c.chave), [1, 2, 3, 4].map(n => `novos4-${n}`));
  const tres = rodar('--pasta', pasta(t), '--tweets', '--so-texto', '--temas-novos', '3', '--so', 'plantas', '--teto-dolares', '0.1'); assert.match(tres.stdout, /novos3-1|não pedi/);
  const dois = rodar('--pasta', pasta(t), '--tweets', '--so-texto', '--temas-novos', '2', '--so', 'plantas', '--teto-dolares', '0.1'); assert.match(dois.stdout, /novos-1|não pedi/); assert.equal(rodar('--pasta', pasta(t), '--tweets', '--so-texto', '--temas-novos', '7').status, 2);
  const x = rodar('--pasta', pasta(t), '--tweets', '--temas-novos'); assert.equal(x.status, 2); assert.match(x.stderr, /--so-texto/);
});
test('metade das chamadas dos Tweets tem entrega', () => { const l = Object.values(pessoas()).flatMap(p => [...p.tweets, ...p.soTexto]).map(x => !!x.chamada.entrega); assert.ok(Math.abs(l.filter(Boolean).length - l.length / 2) <= 1, `${l.filter(Boolean).length} de ${l.length}`); });
test('--so-texto para no roteiro, escreve o texto com a história, as candidatas e os links, e o mesmo comando não paga de novo', t => {
  const base = pasta(t), comando = ['--pasta', base, '--tweets', '--so-texto', '--so', 'plantas'], r = rodar(...comando); assert.equal(r.status, 0, r.stdout + r.stderr);
  const dir = path.join(base, 'prontos', 'plantas'), pastas = fs.readdirSync(dir).sort(); assert.deepEqual(pastas.map(x => x[0]), ['1', '2', '3', '4', '5']); const pedidos = () => chamadasDe(base, 'plantas').map(c => /CARROSSEL: (\w+)/.exec(c.pedido)?.[1]); const feitas = pedidos();
  assert.ok(feitas.includes('ESCREVER') && feitas.includes('CONFERIR')); for (const x of ['BUSCAR', 'ARTE', 'OLHAR', 'LEGENDAS', undefined]) assert.equal(feitas.includes(x), false, `${x}`);
  const tema = path.join(dir, pastas[0]), texto = fs.readFileSync(path.join(tema, 'texto.md'), 'utf8'); for (const x of [/## Slides\n\n### 1\n\nUma confeiteira/, /### 6\n/, /## A história\n\nUma confeiteira trocou o balcão/, /O que fez: anotou cada encomenda/, /## Candidatas\n\n1\. A confeiteira\./, /https:\/\/jornal\.example\.com\/confeiteira-1/, /## Conferência/, /## A tarefa\n\nSlide 5: /, /Gesto: anotar o pedido na hora/, /Como responde ao tema/, /entrega: a lista das plantas/]) assert.match(texto, x);
  assert.equal(lerJSON(path.join(tema, 'fatos.json')).length, 4); const colado = fs.readFileSync(path.join(dir, pastas.find(x => /texto$/.test(x)), 'texto.md'), 'utf8'); assert.match(colado, /## O que o dono escreveu\n\nDona Célia/); assert.doesNotMatch(colado, /## (?:A história|Candidatas|Fatos)/);
  assert.match(fs.readFileSync(path.join(base, 'leitura.html'), 'utf8'), /Só o texto/); assert.doesNotMatch(fs.readFileSync(path.join(base, 'resumo.md'), 'utf8'), /não ficou pronto/);
  assert.equal(rodar(...comando).status, 0); assert.equal(pedidos().length, feitas.length, 'retomada');
  const cheia = rodar('--pasta', base, '--tweets', '--so', 'plantas'); assert.equal(cheia.status, 2); assert.match(cheia.stderr, /só de texto/); assert.equal(pedidos().length, feitas.length);
});
test('--so-texto respeita o teto, e não aceita o que precisa de imagem', t => {
  const base = pasta(t), r = rodar('--pasta', base, '--tweets', '--so-texto', '--so', 'contabilidade', '--teto-dolares', '0.1'); assert.equal(r.status, 1); assert.match(fs.readFileSync(path.join(base, 'resumo.md'), 'utf8'), /não foi pedido, porque o gasto passou do teto/); assert.deepEqual(fs.readdirSync(path.join(base, 'prontos', 'contabilidade')).length, 1);
  const comImagens = pasta(t), anotar = a => { fs.mkdirSync(path.join(comImagens, 'plantas'), { recursive: true }); fs.writeFileSync(path.join(comImagens, 'plantas', 'aceite.json'), JSON.stringify(a)); };
  for (const a of [{ carrosseis: [{ chave: 'tweets-1', id: 'x', ms: 5 }] }, { carrosseis: [{ chave: 'tweets-1', id: 'x', ms: null }] }, { estilo: { id: 'e1' }, carrosseis: [] }]) { anotar(a); const x = rodar('--pasta', comImagens, '--tweets', '--so-texto', '--so', 'contabilidade'); assert.equal(x.status, 2, JSON.stringify(a)); assert.match(x.stderr, /já tem uma rodada com imagens/); }
  for (const args of [['--so-texto'], ['--so-texto', '--tweets', '--trocas'], ['--so-texto', '--tweets', '--video']]) { const x = rodar('--pasta', base, ...args); assert.equal(x.status, 2, args.join(' ')); assert.match(x.stderr, /--so-texto/); }
});
