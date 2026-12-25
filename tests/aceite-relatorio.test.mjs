// What the acceptance leaves for whoever checks the facts one by one (scripts/aceite-relatorio.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { guardarCarrossel, guardarTexto, lerJSON } from '../scripts/aceite-relatorio.mjs';
import { Carrosseis } from '../lib/carrosseis.mjs';
import { criarCarrossel } from '../lib/ficha.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Marca } from '../lib/marca.mjs';

test('fatos.json leva as palavras da página, que a tela não recebe; carrossel.json diz o jeito sorteado', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-aceite-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); const store = new FichasStore(dir); store.garantirPastas(); fs.mkdirSync(store.pasta('c')); store.salvar(criarCarrossel({ id: 'c', tema: 'x' }));
  const cs = new Carrosseis({ store, desenhista: null, fotos: null, marca: new Marca(dir), cerebroDir: store.cerebroDir }); cs.criar('c', { de: 'tema', texto: 'x', objetivo: 'ensinar', chamada: { para: 'seguir' }, visual: 'tweet' });
  const fatos = [{ fato: 'Um.', link: 'https://a.example/1', pagina: 'A' }, { fato: 'Dois.', link: 'https://a.example/2', pagina: 'A' }], jeito = { entrada: 'fala' }; cs.guardarFatos('c', { achou: true, historia: 'h', fatos: [{ ...fatos[0], trecho: 'one and the next' }, fatos[1]] }); cs.guardar('c', c => { c.jeito = jeito; });
  const destino = path.join(dir, 'prontos'); guardarCarrossel({ app: { carrosseis: cs, orquestrador: { store }, fotos: null }, id: 'c', v: { visual: 'tweet', slides: [], fatos, historia: 'h' }, destino });
  assert.deepEqual(lerJSON(path.join(destino, 'fatos.json')), [{ ...fatos[0], trecho: 'one and the next' }, fatos[1]]); assert.deepEqual(lerJSON(path.join(destino, 'carrossel.json')).jeito, jeito);
});
test('texto.md diz quais slides o último conserto mudou e ninguém conferiu de novo', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-aceite-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); const store = new FichasStore(dir); store.garantirPastas(); fs.mkdirSync(store.pasta('c')); store.salvar(criarCarrossel({ id: 'c', tema: 'x' }));
  const cs = new Carrosseis({ store, desenhista: null, fotos: null, marca: new Marca(dir), cerebroDir: store.cerebroDir }); cs.criar('c', { de: 'tema', texto: 'x', objetivo: 'ensinar', chamada: { para: 'seguir' }, visual: 'tweet' }); cs.guardar('c', c => { c.slides = cs.comIds(c, ['a', 'b', 'c'].map(texto => ({ tipo: 'tweet', campos: { texto } }))); });
  const ler = slides => { cs.guardar('c', c => { c.conferencia = { passo: 'feita', slides, achados: [] }; }); guardarTexto({ app: { carrosseis: cs, orquestrador: { store } }, id: 'c', destino: dir }); return fs.readFileSync(path.join(dir, 'texto.md'), 'utf8'); }; assert.match(ler(['s2', 's3']), /## Sem conferir de novo\n\nO último conserto mudou os slides 2, 3, e nesta rodada/); assert.doesNotMatch(ler([]), /Sem conferir de novo/);
});
