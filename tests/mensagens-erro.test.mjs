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

test('modelo grátis do OpenCode: não manda esperar, manda conectar um provedor', () => {
  const m = mensagemAmigavel('Free usage limit reached. Connect a provider or subscribe to OpenCode Go to keep going, or switch models.');
  assert.match(m, /modelos grátis do OpenCode/); assert.match(m, /provedor/); assert.doesNotMatch(m, /Espere/);
});

test('mensagem desconhecida (ou já nossa) passa sem mudar', () => {
  assert.equal(mensagemAmigavel('O Claude não devolveu um resultado concluído.'), 'O Claude não devolveu um resultado concluído.');
  assert.equal(mensagemAmigavel(undefined), '');
});

test('demora demais (ou o computador dormiu no meio) diz o que fazer', () => {
  for (const bruto of ['O Claude demorou mais de 300 s.', 'O OpenCode demorou mais de 300 s.']) {
    const m = mensagemAmigavel(bruto);
    assert.match(m, /demorou demais/); assert.match(m, /dormiu/); assert.match(m, /Tentar de novo/); assert.doesNotMatch(m, /\d+ s\b/);
  }
});

test('texto grande demais pra IA diz como resolver e que nada se perdeu', () => {
  assert.equal(mensagemAmigavel('Prompt is too long'), 'Esse texto passou do que a IA consegue ler de uma vez. Divida em partes ou deixe só o essencial. O que você escreveu continua guardado.');
});
