import test from 'node:test';
import assert from 'node:assert/strict';
import { mensagemAmigavel } from '../lib/mensagens-erro.mjs';

test('login expirado do Claude Code vira pedido de login em pt-BR', () => {
  const m = mensagemAmigavel('Failed to authenticate: OAuth session expired and could not be refreshed');
  assert.match(m, /sem login no Terminal/);
  assert.match(m, /Tentar de novo/);
  assert.doesNotMatch(m, /OAuth/);
  // The Claude app being signed in does not sign the terminal in: this is what it prints then.
  assert.equal(mensagemAmigavel('Not logged in · Please run /login in Claude Code in a terminal on the machine where this ran'), m);
});

test('limite de uso e serviço instável têm texto próprio', () => {
  assert.match(mensagemAmigavel('Claude AI usage limit reached|1796140000'), /limite de uso/);
  assert.match(mensagemAmigavel('API Error: 529 {"type":"error","error":{"type":"overloaded_error"}}'), /instável/);
});

test('mensagem desconhecida (ou já nossa) passa sem mudar', () => {
  assert.equal(mensagemAmigavel('O Claude demorou mais de 300 s.'), 'O Claude demorou mais de 300 s.');
  assert.equal(mensagemAmigavel(undefined), '');
});
