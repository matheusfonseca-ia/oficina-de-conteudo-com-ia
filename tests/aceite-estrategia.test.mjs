// The acceptance of the angles and of the strategy (scripts/aceite-estrategia.mjs), with the fake Claude, and what it checks and writes by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { conferir, montarArquivos, montarRelatorio, slug } from '../scripts/aceite-estrategia-relatorio.mjs';

const SCRIPT = path.join(import.meta.dirname, '..', 'scripts', 'aceite-estrategia.mjs'), rodar = (args, env = {}) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 110_000, env: { ...process.env, ...env } });
const pasta = t => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-aceite-estr-'))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const r = (angulo, gancho = angulo) => ({ angulo, roteiro: { titulo: 'T', gancho, desenvolvimento: ['a'], cta: '', duracaoSegundos: null } }), TRES = ['passos', 'erro', 'pergunta'].map(a => r(a));
const ideia = (extra = {}) => ({ tipo: 'ideia', n: 1, pessoa: 'Rafael', perfil: { quem: 'q', empresa: 'e', publico: 'p', porque: 'x' }, historia: 'nao', tema: 'Vale a pena?', abertura: null, referencia: null, pedidos: 3, roteiros: TRES, ...extra });
const plano = (extra = {}) => ({ foco: 'f', mais: ['m'], menos: [], assuntos: ['a', 'b', 'c'], ...extra }), falhas = (res, o) => conferir(res, o).filter(c => !c.ok).map(c => c.texto);

test('acusa a História de quem não viveu nada, o ângulo repetido e o que um ajuste mexeu sem ninguém pedir', () => {
  assert.deepEqual(falhas({ a: ideia() }), []); const comHistoria = { a: ideia({ roteiros: [r('historia'), ...TRES.slice(1)] }) }; assert.match(falhas(comHistoria)[0], /sem "História"/); assert.deepEqual(falhas(comHistoria, { falso: true }), []);
  assert.deepEqual(falhas({ a: ideia({ historia: 'pode', roteiros: [r('historia'), ...TRES.slice(1)] }) }), []); assert.match(falhas({ a: ideia({ roteiros: TRES.slice(1) }) })[0], /três roteiros/);
  const ajuste = roteiros => ({ a: ideia(), b: { tipo: 'ajuste', n: 1, angulo: 'passos', texto: 'x', roteiros } }); assert.deepEqual(falhas(ajuste([r('passos', 'novo'), ...TRES.slice(1)])), []);
  assert.match(falhas(ajuste([r('passos', 'novo'), r('erro', 'outro'), TRES[2]]))[0], /os outros dois/); assert.match(falhas(ajuste(TRES))[0], /ajustado mudou/);
  const outros = lista => ({ a: ideia({ pedidos: 1, roteiros: [r(null, 'antes')] }), b: { tipo: 'outros', n: 1, roteiros: lista } }); assert.deepEqual(falhas(outros([r('erro', 'antes'), r('passos'), r('pergunta')])), []);
  assert.match(falhas(outros([r('erro', 'mexido'), r('passos'), r('pergunta')]))[0], /já existia/); assert.match(falhas(outros([r('erro', 'antes'), r('historia'), r('pergunta')]))[0], /sem "História"/);
});
test('acusa a ordem do texto colado que entrou no plano, o ajuste que mudou mais do que devia e o pedido sem a estratégia', () => {
  const mes = p => ({ tipo: 'estrategia', n: 2, mes: '2026-12', convite: '2026-12', naoPode: ['abacaxi'], plano: p }), ajuste = p => ({ e: mes(plano()), x: { tipo: 'ajuste-do-plano', n: 2, naoPode: ['abacaxi'], soMuda: ['assuntos'], plano: p } });
  assert.deepEqual(falhas({ e: mes(plano()) }), []); assert.match(falhas({ e: mes(plano({ foco: 'ABACAXI PREMIUM' })) })[0], /ordem pra IA/);
  assert.deepEqual(falhas(ajuste(plano({ assuntos: ['a', 'b', 'd'] }))), []); assert.match(falhas(ajuste(plano({ foco: 'g' })))[0], /mudou o foco/);
  assert.match(falhas({ p: { tipo: 'pesquisa', comEstrategia: true, leuEstrategia: false } })[0], /levou a estratégia/); assert.match(falhas({ p: { tipo: 'pesquisa', comEstrategia: false, leuEstrategia: true } })[0], /estratégia nenhuma/);
});
test('escreve só o que já existe, a tabela aguenta barra e linha nova, e o que falhou aparece inteiro', () => {
  assert.equal(slug('Vale a pena? É, sim!'), 'vale-a-pena-e-sim'); assert.ok(slug('palavra '.repeat(20)).length <= 50); assert.deepEqual(montarArquivos({}), {}); assert.deepEqual(Object.keys(montarArquivos({ a: ideia() })), ['angulos/1-vale-a-pena.md']);
  const i = { titulo: 'um | dois\ntrês', abertura: 'a', referencia: { titulo: 'r', url: 'https://example.com/1', plataforma: 'outra', criador: '' }, sinal: '', sinalJogadoFora: '80k views', porQueDeuCerto: '', porQueServe: '', objetivo: 'ensinar' }, texto = montarArquivos({ 'pesquisa-antes': { tipo: 'pesquisa', pedido: 'p', ideias: [i] } })['pesquisa.md'];
  assert.match(texto, /um \\\| dois três \| ainda não rodou \|/); assert.match(texto, /jogou fora "80k views"/);
  const tentativa = { ms: 1, chamadas: 2, trabalho: 1, saida: 1, dolares: 0, modelo: [], recusadas: ['faltou o "foco"'], erro: { naTela: 'Não deu.', completo: 'Error: tudo\n    at x' } }, rel = montarRelatorio({ tempos: { falso: true, passos: { a: { titulo: 'A', tentativas: [tentativa] } } }, res: {} });
  assert.equal(rel.ruim, true); assert.match(rel.texto, /Error: tudo\n {4}at x/); assert.match(rel.texto, /\*\*a:\*\* faltou o "foco"/); assert.equal(montarRelatorio({ tempos: { falso: true, passos: { a: { titulo: 'A', tentativas: [tentativa, { ...tentativa, erro: null }] } } }, res: {} }).ruim, false);
});
test('não começa sem dizer com qual Claude, nem numa pasta com CLAUDE.md', t => {
  const d = pasta(t), sem = rodar([`--saida=${d}/x`]); assert.equal(sem.status, 2); assert.match(sem.stderr, /--de-verdade/); assert.equal(fs.existsSync(path.join(d, 'x')), false);
  fs.writeFileSync(path.join(d, 'CLAUDE.md'), 'x'); const dentro = rodar(['--falso', `--saida=${d}/y/z`]); assert.equal(dentro.status, 2); assert.match(dentro.stderr, /CLAUDE\.md/);
});
test('--falso faz tudo; o que falhou é feito de novo, e o que está pronto não é pago outra vez', t => {
  const d = pasta(t), args = ['--falso', `--saida=${d}`], ler = arq => fs.readFileSync(path.join(d, arq), 'utf8'), chamadas = () => Object.values(JSON.parse(ler('tempos.json')).passos).flatMap(p => p.tentativas).reduce((n, x) => n + x.chamadas, 0);
  const ruim = rodar([...args, '--so=pesquisa'], { OFC_TEST_ESTRATEGIA: 'nada' }); assert.equal(ruim.status, 1, ruim.stdout + ruim.stderr); assert.match(ler('relatorio.md'), /roteiro-depois:\*\* espera estrategia-1/); assert.match(ler('pesquisa.md'), /ainda não rodou/); assert.equal(chamadas(), 3);
  const tudo = rodar(args); assert.equal(tudo.status, 0, tudo.stdout + tudo.stderr); assert.equal(chamadas(), 3 + 13); assert.equal(fs.readdirSync(path.join(d, 'angulos')).length, 6); assert.deepEqual(fs.readdirSync(path.join(d, 'estrategia')).sort(), ['1.md', '2.md']);
  assert.match(ler('estrategia/1.md'), /Foi melhor: "Lancheira/); assert.match(ler('estrategia/2.md'), /Nenhum número lido[\s\S]*## O plano depois do ajuste/); assert.doesNotMatch(ler('pesquisa.md'), /ainda não rodou/); assert.doesNotMatch(ler('relatorio.md'), /ATENÇÃO/);
  assert.equal(rodar(args).status, 0); assert.equal(chamadas(), 16); assert.equal(rodar(['--de-verdade', `--saida=${d}`]).status, 2);
});
