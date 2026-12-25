import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { montarPromptRoteiro, lerRespostaRoteiro, rodarRoteiro, roteiroEmTexto, montarPromptEstilo, lerRespostaEstilo } from '../lib/runner-roteiro.mjs';

const FAKE = path.resolve('tests/fixtures/claude-falso.mjs');
const config = { claude: { command: process.execPath, prefixArgs: [FAKE] } };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rot-'));
const TRES = r => ({ roteiros: ['passos', 'erro', 'pergunta'].map((angulo, i) => ({ angulo, ...r, gancho: `${r.gancho}${i || ''}` })) });
const ROT = { titulo: 'T', gancho: 'G', desenvolvimento: ['d1', 'd2'], cta: 'C', duracaoSegundos: 5 };

test('prompt carries idea, profile, chosen reference, past adjustments, previous version and the request', () => {
  const p = montarPromptRoteiro({ tema: 'IA no varejo', perfil: 'Tom: direto', referencia: { titulo: 'Ref X', url: 'https://x', porQueFuncionou: 'número no gancho', gancho: '3 erros' },
    aprendizados: '- 2026-11-01: sem palavrão', revisao: 'mais curto', anterior: ROT });
  for (const s of ['IA no varejo', 'Tom: direto', 'Ref X', 'número no gancho', '3 erros', 'sem palavrão', 'mais curto', '## Gancho\nG']) assert.ok(p.includes(s), s);
});

test('prompt without reference or revision has no empty sections', () => {
  assert.doesNotMatch(montarPromptRoteiro({ tema: 't', referencia: { titulo: 'r', url: 'https://x.com/1', porQueFuncionou: '' } }), /Por que funcionou/);
  const p = montarPromptRoteiro({ tema: 'IA', perfil: null, referencia: null, aprendizados: '', revisao: null, anterior: null });
  assert.ok(!p.includes('Referência escolhida')); assert.ok(!p.includes('Versão anterior')); assert.ok(p.includes('tom direto e casual'));
});

test('without an angle nor other scripts, the request is the same one without those two parts, letter by letter', () => {
  const anterior = { titulo: 'T', gancho: 'G', desenvolvimento: ['a', 'b'], cta: 'c' }, referencia = { titulo: 'r', url: 'https://x', porQueFuncionou: 'p', gancho: 'g' }, caso = { tema: 'x', revisao: 'curto', anterior, perfil: 'P', referencia, modelos: [{ roteiro: anterior }] };
  const sem = montarPromptRoteiro(caso), com = montarPromptRoteiro({ ...caso, angulo: 'erro', outros: [{ angulo: 'passos', roteiro: anterior }] }), de = com.indexOf('## O ângulo deste roteiro'), ate = com.indexOf('## Versão anterior');
  assert.ok(de > 0 && ate > de); assert.equal(com.slice(0, de) + com.slice(ate), sem); assert.doesNotMatch(sem, /ângulo|já tem desta ideia/); assert.equal(montarPromptRoteiro({ ...caso, angulo: null, outros: [] }), sem);
});

test('a duração vem da conta das palavras faladas, a 160 por minuto, e não do que o modelo diz', () => {
  const com = n => JSON.stringify({ gancho: 'um dois', desenvolvimento: [Array(n - 5).fill('fala').join(' '), 'mais - uma'], cta: 'fim', duracaoSegundos: 45 }), dura = n => lerRespostaRoteiro(com(n)).duracaoSegundos;
  assert.deepEqual([160, 150, 207, 240, 6].map(dura), [60, 55, 80, 90, 5]);
  assert.equal(lerRespostaEstilo(`{"roteiros":[${com(160)}]}`)[0].duracaoSegundos, 60);
  for (const p of [montarPromptRoteiro({ tema: 'x' }), montarPromptEstilo({ modelo: MODELO('M') })]) { assert.doesNotMatch(p, /duracaoSegundos/); assert.match(p, /80 a 240 palavras/); }
});

test('o ajuste sabe quantas palavras tem a versão de agora e até onde vai uma mais curta', () => {
  const anterior = { ...ROT, desenvolvimento: [Array(198).fill('fala').join(' ')] }, p = montarPromptRoteiro({ tema: 'x', revisao: 'mais curto', anterior }); // 1 + 198 + 1
  assert.match(p, /200 palavras/); assert.match(p, /no máximo 140/); assert.doesNotMatch(montarPromptRoteiro({ tema: 'x' }), /versão anterior|escreva no máximo/);
});

test('todo pedido de roteiro protege o dono e quem assiste', () => {
  for (const p of [montarPromptRoteiro({ tema: 'x' }), montarPromptEstilo({ modelo: MODELO('M') })]) {
    assert.match(p, /costuma ouvir, ver ou responder/); assert.match(p, /prometa.*resposta, diagnóstico ou presente/); assert.match(p, /mesmo ramo.*corrigiria.*ao pé da letra/); assert.match(p, /"não é X, é Y".*uma vez/i);
  }
});

test('lerRespostaRoteiro cleans the answer; missing hook or body is a pt-BR error', () => {
  const r = lerRespostaRoteiro('Pronto:\n{"titulo":"","gancho":" G ","desenvolvimento":[" a ",""," b "],"cta":"C","duracaoSegundos":"40"}');
  assert.deepEqual(r, { titulo: 'Roteiro', gancho: 'G', desenvolvimento: ['a', 'b'], cta: 'C', duracaoSegundos: 5 });
  assert.throws(() => lerRespostaRoteiro('{"gancho":"","desenvolvimento":["a"]}'), /não devolveu o roteiro/);
  assert.throws(() => lerRespostaRoteiro('nada'), /não devolveu o roteiro/);
});

test('rodarRoteiro: no tools, writes roteiro.md in the video folder', async () => {
  const pasta = tmp();
  let visto;
  const run = async o => { visto = o; return { text: JSON.stringify(ROT) }; };
  const r = await rodarRoteiro({ pastaVideo: pasta, ficha: { tema: 'IA', referencia: null, revisao: 'mais curto', roteiro: { ...ROT, gancho: 'antes' } }, cerebroDir: tmp(), config, run });
  assert.deepEqual(r, { roteiros: [{ angulo: null, roteiro: ROT }], roteiro: ROT });
  assert.equal(visto.args[visto.args.indexOf('--tools') + 1], '');
  assert.equal(fs.readFileSync(path.join(pasta, 'roteiro.md'), 'utf8'), roteiroEmTexto(ROT));
  assert.match(roteiroEmTexto(ROT), /^# T\n\n## Gancho\nG\n\n## Desenvolvimento\n1\. d1\n2\. d2/);
});

test('rodarRoteiro with the fake Claude', async () => {
  const r = await rodarRoteiro({ pastaVideo: tmp(), ficha: { tema: 'IA', referencia: null, revisao: null, roteiro: null }, cerebroDir: tmp(), config });
  assert.equal(r.roteiros.length, 3); assert.equal(r.roteiros[0].roteiro.gancho, 'Gancho de teste');
});

test('prompt com oQueFuncionou leva a seção do Cérebro; sem ele, nada', () => {
  const p = montarPromptRoteiro({ tema: 'IA', perfil: null, oQueFuncionou: '# O que funcionou nos seus posts\n- 2026-11-20: Gancho com número (https://x/1)' });
  assert.ok(p.includes('## O que já funcionou pra este perfil\n# O que funcionou nos seus posts\n- 2026-11-20: Gancho com número (https://x/1)'));
  assert.ok(!montarPromptRoteiro({ tema: 'IA', perfil: null }).includes('O que já funcionou'));
});

test('rodarRoteiro lê cerebro/o-que-funcionou.md e manda no prompt (o mesmo texto da Pesquisa)', async () => {
  const cerebro = tmp();
  fs.writeFileSync(path.join(cerebro, 'o-que-funcionou.md'), '# O que funcionou nos seus posts\n\n- 2026-11-20: Final com pergunta (https://x/2)\n');
  let prompt;
  const run = async o => { prompt = o.entrada; return { text: JSON.stringify(TRES(ROT)) }; };
  await rodarRoteiro({ pastaVideo: tmp(), ficha: { tema: 'IA', referencia: null, revisao: null, roteiro: null }, cerebroDir: cerebro, config, run });
  assert.ok(prompt.includes('## O que já funcionou pra este perfil\n# O que funcionou nos seus posts\n\n- 2026-11-20: Final com pergunta (https://x/2)'));
  // sem o arquivo, a seção não aparece
  await rodarRoteiro({ pastaVideo: tmp(), ficha: { tema: 'IA', referencia: null, revisao: null, roteiro: null }, cerebroDir: tmp(), config, run });
  assert.ok(!prompt.includes('O que já funcionou'));
});

const MODELO = t => ({ id: t, roteiro: { titulo: t, gancho: 'G', desenvolvimento: ['a'], cta: 'c', duracaoSegundos: 30 } });
test('models go into every script prompt: the last three, as a style and never as a subject', () => {
  const p = montarPromptRoteiro({ tema: 'x', abertura: 'Abre assim', perfil: 'y', modelos: ['M1', 'M2', 'M3', 'M4'].map(MODELO) });
  assert.match(p, /aprovou como estilo/); assert.match(p, /Nunca copie o assunto/); assert.match(p, /Abertura já escolhida[^\n]*\nAbre assim/);
  assert.ok(p.includes('M3') && !p.includes('M4'));
});

test('"mais nesse estilo": prompt with the model, the theme and what already exists; bad scripts are dropped', () => {
  const p = montarPromptEstilo({ modelo: MODELO('M1'), texto: 'preço', existentes: ['Velho'], perfil: 'y' });
  for (const s of ['ROTEIROS NOVOS', 'M1', 'preço', 'Velho']) assert.ok(p.includes(s), s);
  const r = lerRespostaEstilo(JSON.stringify({ roteiros: [MODELO('A').roteiro, { gancho: '' }, ...['B', 'C', 'D'].map(t => MODELO(t).roteiro)] }));
  assert.deepEqual(r.map(x => x.titulo), ['A', 'B', 'C']);
  assert.throws(() => lerRespostaEstilo('{}'), /não devolveu os roteiros/);
});

test('an adjustment on the script does not hold on to the approved opening', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rot-')); let prompt;
  const run = async ({ entrada }) => { prompt = entrada; return { text: JSON.stringify({ ...ROT, ...TRES(ROT) }) }; };
  const chamar = revisao => rodarRoteiro({ pastaVideo: d, ficha: { tema: 'x', abertura: 'Abre', revisao, roteiro: MODELO('V').roteiro }, cerebroDir: d, config: { claude: { command: 'x', prefixArgs: [] } }, run });
  await chamar(null); assert.match(prompt, /Abertura já escolhida/);
  await chamar('muda o começo'); assert.ok(!prompt.includes('Abertura já escolhida'));
});
