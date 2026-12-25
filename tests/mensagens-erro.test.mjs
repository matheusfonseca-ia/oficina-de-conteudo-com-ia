import test from 'node:test';
import assert from 'node:assert/strict';
import { mensagemAmigavel, soOAlunoResolve, tipoDoErro } from '../lib/mensagens-erro.mjs';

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

const SEM_HORA = 'O limite de uso do seu plano do Claude acabou por enquanto. Espere liberar e clique em Tentar de novo.';
test('limite do plano com a hora em que libera: em pt-BR, em 24 horas, sem nada em inglês', () => {
  const libera = m => { const r = mensagemAmigavel(m); assert.equal(mensagemAmigavel(r), r, 'read again from the disk, it stays the same'); return /^O limite de uso do seu plano do Claude acabou por enquanto\. Ele libera (.+)\. Depois disso, clique em Tentar de novo\.$/.exec(r)?.[1] ?? r; };
  for (const [ingles, quando] of [
    ["You've hit your 5-hour limit · resets 7:50pm (America/Sao_Paulo)", 'às 19h50'], ['You’ve hit your weekly limit · resets 7pm', 'às 19h'], ["You've hit your session limit · resets 9:05am (America/Sao_Paulo)", 'às 9h05'],
    ["You've hit your Opus limit · resets 12am (America/Sao_Paulo)", 'à 0h'], ["You've hit your Sonnet limit · resets 12:30pm", 'às 12h30'], ["You've hit your limit · resets 1am", 'à 1h'], ["You've reached your weekly limit · resets 11 PM", 'às 23h'],
    ["You've hit your weekly limit · resets Dec 29, 3pm (America/Sao_Paulo)", 'em 29/12, às 15h'], ["You've hit your weekly limit · resets Jan 2 at 12:15am", 'em 02/01, à 0h15'], ["You've hit your weekly limit · resets on December 29, 2026, 10am.", 'em 29/12, às 10h'],
    ['5-hour limit reached ∙ resets 7pm', 'às 19h'], ['Claude usage limit reached. Your limit will reset at 7pm (America/Sao_Paulo).', 'às 19h'], ["You've hit your 5-hour limit · resets 7:50pm (America/Sao_Paulo)\n/upgrade to keep going", 'às 19h50'],
  ]) assert.equal(libera(ingles), quando, ingles);
});
test('limite do plano sem hora, ou com uma que não dá pra entender: a frase de sempre', () => {
  for (const m of ["You've hit your 5-hour limit", "You've hit your weekly limit · resets Monday 3pm", "You've hit your limit · resets in 3 hours", "You've hit your limit · resets 19:50", "You've hit your limit · resets 13pm", "You've hit your limit · resets 7:75pm", "You've hit your limit · resets Dec 45, 3pm", "You've hit your limit · resets tomorrow at 3pm", 'Claude AI usage limit reached|1796140000'])
    assert.equal(mensagemAmigavel(m), SEM_HORA, m);
  assert.equal(mensagemAmigavel('O corte passou do limite de 60 s.'), 'O corte passou do limite de 60 s.');
});

test('o limite de outro agente não é do plano do Claude', () => {
  const m = "You've hit your usage limit · resets 7pm"; assert.match(mensagemAmigavel(Object.assign(new Error(m), { code: 'AGENTE_FAILED' })), /^O limite de uso do seu plano acabou por enquanto\. Ele libera às 19h\./); assert.match(mensagemAmigavel(new Error(m)), /^O limite de uso do seu plano do Claude acabou/);
});
test('o agente que sai sem resposta não fala em resultado concluído', () => { for (const m of ['O Claude não devolveu um resultado concluído.', 'O Codex não devolveu um resultado concluído.']) assert.equal(mensagemAmigavel(new Error(m)), 'Não deu certo desta vez. Tente de novo.'); });

test('modelo grátis do OpenCode: não manda esperar, manda conectar um provedor', () => {
  const m = mensagemAmigavel('Free usage limit reached. Connect a provider or subscribe to OpenCode Go to keep going, or switch models.');
  assert.match(m, /modelos grátis do OpenCode/); assert.match(m, /provedor/); assert.doesNotMatch(m, /Espere/);
});

test('mensagem desconhecida (ou já nossa) passa sem mudar', () => {
  assert.equal(mensagemAmigavel('O Claude saiu com código 1.'), 'O Claude saiu com código 1.');
  assert.equal(mensagemAmigavel(undefined), '');
});

test('529 dentro de outro número não é serviço instável', () => { for (const m of ['O pedido tinha 15290 tokens.', 'req_0115293']) { assert.equal(tipoDoErro(new Error(m)), null); assert.equal(mensagemAmigavel(m), m); } assert.equal(tipoDoErro(new Error('HTTP 529')), 'instavel'); });

test('demora demais (ou o computador dormiu no meio) diz o que fazer', () => {
  for (const bruto of ['O Claude demorou mais de 300 s.', 'O OpenCode demorou mais de 300 s.']) {
    const m = mensagemAmigavel(bruto);
    assert.match(m, /demorou demais/); assert.match(m, /dormiu/); assert.match(m, /Tentar de novo/); assert.doesNotMatch(m, /\d+ s\b/);
  }
});

test('texto grande demais pra IA diz como resolver e que nada se perdeu', () => {
  assert.equal(mensagemAmigavel('Prompt is too long'), 'Esse texto passou do que a IA consegue ler de uma vez. Divida em partes ou deixe só o essencial. O que você escreveu continua guardado.');
});
test('o que só o aluno resolve: login, limite do plano, modelo grátis e agente não instalado; o resto não', () => {
  const de = (m, resto) => Object.assign(new Error(m), resto), INSTALAR = 'O Claude Code não está instalado (claude não encontrado no PATH).';
  for (const [m, tipo] of [['Not logged in · Please run /login', 'login'], ['Claude AI usage limit reached|1', 'limite'], ['Free usage limit reached.', 'modelo-gratis'], [INSTALAR, 'instalar'], ['O Codex não está instalado (codex não encontrado). Instale com "npm".', 'instalar']]) { assert.equal(tipoDoErro(de(m)), tipo); assert.equal(soOAlunoResolve(de(m)), true, m); }
  for (const [e, tipo] of [[de('O Claude demorou mais de 600 s.'), 'demora'], [de('API Error: 529 overloaded'), 'instavel'], [de('Prompt is too long'), 'grande'], [de('O Claude não devolveu um resultado concluído.'), null], [de('x', { subtype: 'error_max_turns' }), 'passos'], [undefined, null]]) { assert.equal(tipoDoErro(e), tipo); assert.equal(soOAlunoResolve(e), false); }
  assert.equal(mensagemAmigavel(INSTALAR), INSTALAR, 'essa frase já é nossa');
});
test('pedido grande demais, nas palavras de cada serviço, não vira "instável"', () => {
  for (const m of ['Request too large (max 32MB). Try with a smaller file.', "This model's maximum context length is 128000 tokens. However, you requested 152900 tokens", 'Input is too long for requested model.']) { assert.equal(tipoDoErro(new Error(m)), 'grande', m); assert.match(mensagemAmigavel(m), /passou do que a IA consegue ler/); }
  for (const m of ['API Error: 400 messages.3.content.0.image: image exceeds 5 MB maximum', 'API Error: 400 Could not process image']) { assert.equal(tipoDoErro(new Error(m)), 'imagem', m); assert.match(mensagemAmigavel(m), /^Uma das imagens não abriu/); assert.doesNotMatch(mensagemAmigavel(m), /API|image /); }
});
