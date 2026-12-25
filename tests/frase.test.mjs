import test from 'node:test';
import assert from 'node:assert/strict';
import { comeco, primeiraFrase, regraNaTela } from '../src/util.js';
import { ANGULOS, nomeDoAngulo } from '../lib/angulos.mjs';
import { comAngulo } from '../lib/comeco.mjs';

test('primeiraFrase: só a primeira, e as notas técnicas que vêm depois ficam de fora', () => {
  assert.equal(primeiraFrase('"legenda maior": toda a legenda ficou 20% maior que o padrão do formato. Frase acumulando: 54 → 65 px. O topo continua 40 px abaixo do queixo (y = 1361).'), '"legenda maior": toda a legenda ficou 20% maior que o padrão do formato.');
  assert.equal(primeiraFrase('Legenda maior. 54 → 65 px. `hyperframes check` passou.'), 'Legenda maior.');
  assert.equal(primeiraFrase('Sem zoom! E sem música…'), 'Sem zoom!'); assert.equal(primeiraFrase('Abre com “Olha só.” Depois entra a legenda.'), 'Abre com “Olha só.”');
});

test('primeiraFrase: número, abreviação e regra sem ponto não cortam no meio', () => {
  for (const inteira of ['Corte a cada 1.5 segundo, sem respiro', 'Corte a cada 1,5 a 2 segundos.', 'Palavra forte em destaque, p. ex. o preço, na cor da marca.', 'Cor chamativa (ex. amarelo) na palavra forte.', 'Legenda com máx. 3 palavras, aprox. 40 px do queixo.', 'Entram clipes, prints etc. no lugar da fala.', 'Música do Sr. Fulano... bem baixa', '1. Legenda no meio da tela', '', 'v2.0'])
    assert.equal(primeiraFrase(inteira), inteira);
  assert.equal(primeiraFrase('Entram clipes, prints etc. Depois volta a câmera.'), 'Entram clipes, prints etc.'); assert.equal(primeiraFrase(undefined), '');
});

test('regra na tela: a do dono inteira; a da IA diz com … que algo ficou de fora', () => {
  const r = 'Legenda maior. 54 → 65 px.'; assert.equal(regraNaTela(r, true), r); assert.equal(regraNaTela(r), 'Legenda maior…'); assert.equal(regraNaTela('Sem zoom! E sem música'), 'Sem zoom! …');
  assert.equal(regraNaTela('Legenda maior.'), 'Legenda maior.', 'nada ficou de fora'); assert.equal(regraNaTela('Abre com “Olha só.” Depois entra.'), 'Abre com “Olha só.” …'); assert.equal(regraNaTela('Música baixa… Depois sobe.'), 'Música baixa …'); assert.equal(regraNaTela(undefined), '');
});

test('comeco: o ângulo que diferencia dois vídeos da mesma ideia fica no fim, à vista', () => {
  const longo = 'Como cobrar um cliente atrasado sem medo de perder ele e sem parecer desesperado por dinheiro no fim do mês';
  for (const k of [...Object.keys(ANGULOS), null]) { const fim = ` (${nomeDoAngulo(k).toLowerCase()})`, c = comeco(longo + fim); assert.ok(c.endsWith(`…${fim}`) && c.length <= 91, c); }
  assert.match(comeco(`${longo} (história) (versão 2)`), /… \(história\) \(versão 2\)$/); assert.match(comeco(`${longo} (rascunho)`), /[^)]…$/, 'outro parêntese não é ângulo');
  assert.equal(comeco('Cobrar (história)'), 'Cobrar (história)');
});

test('comAngulo: um ângulo só no nome, também antes da versão', () => {
  for (const [de, para] of [['Cobrar', 'Cobrar (erro comum)'], ['Cobrar (história)', 'Cobrar (erro comum)'], ['Cobrar (história) (versão 2)', 'Cobrar (erro comum) (versão 2)'], ['Cobrar (versão 2)', 'Cobrar (versão 2) (erro comum)'], ['Cobrar (versão 2) (roteiro de antes)', 'Cobrar (versão 2) (erro comum)'], ['A (história) de um cliente', 'A (história) de um cliente (erro comum)']])
    assert.equal(comAngulo(de, 'erro'), para);
});
