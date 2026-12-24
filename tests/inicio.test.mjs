import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lerInicio, marcarGuiaVisto, marcarNovidadeVista, marcarSalaAberta } from '../lib/inicio.mjs';
import { criarRotasIdeias } from '../lib/rotas-ideias.mjs';

const pasta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-inicio-'));

test('o convite vale até a primeira sala aberta, também pra quem já viu o guia', () => {
  const novo = path.join(pasta(), 'nova'), antigo = pasta();
  assert.equal(lerInicio(novo).convite, true);
  fs.writeFileSync(path.join(antigo, 'inicio.json'), JSON.stringify({ guiaVistoEm: '2026-11-20T10:00:00.000Z', novidade: '0.8.0' }));
  assert.equal(lerInicio(antigo).convite, true, 'quem já usa também vê uma vez');
  marcarSalaAberta(antigo); assert.deepEqual(lerInicio(antigo), { guia: true, novidade: false, convite: false, tema: 'escuro' });
  const gravado = fs.readFileSync(path.join(antigo, 'inicio.json'), 'utf8'); marcarSalaAberta(antigo);
  assert.equal(fs.readFileSync(path.join(antigo, 'inicio.json'), 'utf8'), gravado, 'abrir outra sala não grava de novo');
  marcarGuiaVisto(antigo); marcarNovidadeVista(antigo); assert.equal(lerInicio(antigo).convite, false, 'rever o guia não traz o convite de volta');
  marcarSalaAberta(novo); assert.deepEqual([lerInicio(novo).convite, lerInicio(novo).guia], [false, false]);
});

test('POST /api/convite grava que a primeira sala já abriu', async () => {
  const dados = pasta(), atender = criarRotasIdeias({ pesquisador: {}, banco: {}, config: { dados } });
  assert.deepEqual(await atender('POST', '/api/convite', async () => ({})), { status: 200, corpo: { ok: true } });
  assert.equal(lerInicio(dados).convite, false);
});
