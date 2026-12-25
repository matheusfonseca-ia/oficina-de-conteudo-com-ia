import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DO_TWEET } from '../lib/regras-do-tweet.mjs';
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
