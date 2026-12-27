import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registrarAprendizado } from '../lib/aprendizados.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { DO_TWEET } from '../lib/regras-do-tweet.mjs';
import { registrarOQueFuncionou } from '../lib/runner-analise.mjs';
import { montarPrompt } from '../lib/runner-postagem.mjs';

// Only in the process of this file: node --test gives each one its own.
test('depois das 21h no Brasil, "hoje" ainda é hoje: na data, na festa e no dia da semana', () => {
  process.env.TZ = 'America/Sao_Paulo'; const noite = new Date('2026-12-25T01:30:00Z'); // 24/12, 22h30
  assert.match(DO_TWEET.hoje(noite), /^Hoje é 2026-12-24, véspera de Natal/); assert.match(DO_TWEET.hoje(new Date('2026-12-26T02:00:00Z')), /^Hoje é 2026-12-25, Natal/);
  assert.match(montarPrompt({ resumo: 'x', perfil: '', agora: noite }), /Hoje é 2026-12-24 \(quinta-feira\)/);
});
test('nenhum pedido diz a data de Londres', () => {
  const lib = path.join(import.meta.dirname, '..', 'lib');
  for (const n of fs.readdirSync(lib).filter(x => x.endsWith('.mjs'))) assert.doesNotMatch(fs.readFileSync(path.join(lib, n), 'utf8'), /Hoje é \$\{[^}]*toISOString/, n);
});

test('de noite no Brasil ainda é hoje: a pasta do vídeo, o aprendizado e o que funcionou levam o dia deste computador', t => {
  process.env.TZ = 'America/Sao_Paulo'; const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-dia-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const linhas = arq => fs.readFileSync(path.join(dir, arq), 'utf8').split('\n').filter(l => l.startsWith('- '));
  for (const hora of ['2026-12-26T21:30:00-03:00', '2026-12-26T10:00:00-03:00', '2026-12-26T00:10:00-03:00']) {
    const agora = new Date(hora), sala = 'aprendizados/roteiro.md'; assert.equal(new FichasStore(dir).novoIdDeTexto('Bolo de pote', +agora), '2026-12-26-bolo-de-pote', hora);
    registrarAprendizado(dir, 'roteiro', 'mais curto', agora); assert.equal(linhas(sala).at(-1), '- 2026-12-26: mais curto', hora);
    registrarOQueFuncionou(dir, ['Capa com número'], null, agora); assert.equal(linhas('o-que-funcionou.md').at(-1), '- 2026-12-26 [vídeo]: Capa com número', hora);
  }
});
