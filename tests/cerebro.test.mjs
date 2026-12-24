import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { salvarPerfil, lerCerebro } from '../lib/cerebro.mjs';
import { validarPerfil, perfilEmTexto, perfilParaFormulario } from '../lib/perfil.mjs';
import { lerInicio, marcarGuiaVisto, marcarNovidadeVista } from '../lib/inicio.mjs';
import { PERFIL } from './fixtures/perfil.mjs';
import { registrarAprendizado, lerAprendizados } from '../lib/aprendizados.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-cer-'));
const antigo = { nicho: 'IA pra lojas', publico: 'lojistas', tom: 'direto', arroba: '@eu', referencias: ['@um', 'https://instagram.com/dois'] };
const gravarAntigo = d => { fs.writeFileSync(path.join(d, 'perfil.json'), JSON.stringify(antigo)); fs.writeFileSync(path.join(d, 'perfil.md'), '# Quem eu sou\nIA pra lojas'); };

test('validarPerfil trims, adds the @, reads an Instagram link and drops empty references', () => {
  const p = validarPerfil(PERFIL);
  assert.equal(p.versao, 2); assert.equal(p.empresa, 'IA pra pequenos negócios'); assert.equal(p.instagram, '@ana.ia');
  assert.deepEqual(p.referencias.pessoas, ['https://instagram.com/perfil1', '@perfil.dois']);
  assert.equal(validarPerfil({ ...PERFIL, instagram: '' }).instagram, '');
  assert.equal(validarPerfil({ ...PERFIL, instagram: 'https://www.instagram.com/ana.ia/?hl=pt' }).instagram, '@ana.ia');
});

test('validarPerfil refuses each missing answer in pt-BR', () => {
  const casos = [[{ nome: ' ' }, /seu nome/], [{ email: '' }, /seu e-mail/], [{ email: 'ana@' }, /e-mail parece errado/], [{ instagram: 'meu perfil!' }, /Instagram parece errado/],
    [{ quem: '' }, /quem é você/], [{ empresa: '' }, /sua empresa faz/], [{ publico: '' }, /seu público/], [{ porque: '' }, /por que você faz/],
    [{ fortes: ['a', 'b', ' '] }, /3 pontos fortes/], [{ fracos: [] }, /3 pontos fracos/], [{ personalidade: 'toString' }, /personalidade/], [{ quem: 'x'.repeat(601) }, /até 600 caracteres/],
    [{ referencias: { pessoas: ['instagram.com/x'] } }, /Pessoas/], [{ referencias: { formatos: ['a', 'b', 'c', 'd'] } }, /No máximo 3/],
    [{ negocio: { tem: true, esteira: '', ticket: 'x', produtos: 'y' } }, /esteira/], [{ negocio: { tem: true, esteira: 'a', ticket: '', produtos: 'y' } }, /ticket/], [{ negocio: undefined }, /já tem produto/]];
  for (const [campo, erro] of casos) assert.throws(() => validarPerfil({ ...PERFIL, ...campo }), e => erro.test(e.message) && e.campo === Object.keys(campo)[0], String(erro)); // `campo` tells the onboarding where to stop
  assert.throws(() => validarPerfil(null), /seu nome/);
});

test('"Ainda não tenho produto" is a complete answer to stage 4', () => {
  assert.deepEqual(validarPerfil({ ...PERFIL, negocio: { tem: false, esteira: 'sobra' } }).negocio, { tem: false, esteira: '', ticket: '', produtos: '' });
  assert.match(perfilEmTexto(validarPerfil({ ...PERFIL, negocio: { tem: false } })), /Ainda não tenho produto/);
});

test('perfil.md (what the AI reads) never carries the name or the e-mail', () => {
  const t = perfilEmTexto(validarPerfil(PERFIL));
  assert.ok(!t.includes('Ana Souza')); assert.ok(!t.includes('ana@example.com'));
  for (const s of ['consultora de IA', 'donos de loja', 'explico bem', 'não danço', 'Direto e provocador', '@ana.ia', 'R$ 497', '- @perfil.dois', '- @capas']) assert.ok(t.includes(s), s);
});

test('salvarPerfil writes perfil.json and perfil.md; lerCerebro reads them back', () => {
  const d = tmp();
  assert.deepEqual([lerCerebro(d).preenchido, lerCerebro(d).completo], [false, false]);
  salvarPerfil(d, PERFIL);
  const c = lerCerebro(d);
  assert.deepEqual([c.preenchido, c.completo], [true, true]); assert.equal(c.perfil.nome, 'Ana Souza');
  assert.match(c.texto, /## Tom de voz\nDireto e provocador/);
});

test('the first interview still counts, is not complete, and fills the new form', () => {
  const d = tmp(); gravarAntigo(d);
  const c = lerCerebro(d);
  assert.deepEqual([c.preenchido, c.completo], [true, false]);
  assert.deepEqual(perfilParaFormulario(c.perfil), { instagram: '@eu', empresa: 'IA pra lojas', publico: 'lojistas', referencias: { pessoas: ['@um', 'https://instagram.com/dois'] } });
  assert.equal(perfilParaFormulario(null), null);
});

test('the older text (by hand or from the first interview) is kept in perfil-antigo.md, only once', () => {
  for (const preparar of [d => fs.writeFileSync(path.join(d, 'perfil.md'), 'meu texto'), gravarAntigo]) {
    const d = tmp(); preparar(d);
    const antes = fs.readFileSync(path.join(d, 'perfil.md'), 'utf8');
    salvarPerfil(d, PERFIL); salvarPerfil(d, { ...PERFIL, empresa: 'outra' });
    assert.equal(fs.readFileSync(path.join(d, 'perfil-antigo.md'), 'utf8'), antes);
  }
});

test('the guide is seen once and stays seen', () => {
  const d = path.join(tmp(), 'nova');
  assert.equal(lerInicio(d).guia, false);
  marcarGuiaVisto(d); marcarGuiaVisto(d);
  assert.equal(lerInicio(d).guia, true);
});

test('novidade dos carrosséis: só pra quem viu o guia de antes, uma vez', () => {
  const novo = path.join(tmp(), 'novo'), antigo = tmp(), quebrado = tmp();
  assert.deepEqual(lerInicio(novo), { guia: false, novidade: false, convite: true, tema: 'escuro' }, 'quem está chegando vê o guia, não a novidade');
  marcarGuiaVisto(novo); assert.deepEqual(lerInicio(novo), { guia: true, novidade: false, convite: true, tema: 'escuro' }, 'o guia novo já fala de carrossel');
  fs.writeFileSync(path.join(antigo, 'inicio.json'), JSON.stringify({ guiaVistoEm: '2026-11-20T10:00:00.000Z' })); // written by 0.7.0
  assert.deepEqual(lerInicio(antigo), { guia: true, novidade: true, convite: true, tema: 'escuro' });
  marcarNovidadeVista(antigo); marcarNovidadeVista(antigo); assert.deepEqual(lerInicio(antigo), { guia: true, novidade: false, convite: true, tema: 'escuro' });
  assert.equal(JSON.parse(fs.readFileSync(path.join(antigo, 'inicio.json'), 'utf8')).guiaVistoEm, '2026-11-20T10:00:00.000Z', 'o que já estava lá fica');
  fs.writeFileSync(path.join(quebrado, 'inicio.json'), '{'); assert.deepEqual(lerInicio(quebrado), { guia: false, novidade: false, convite: true, tema: 'escuro' });
});
test('quem revê o guia por conta própria também já viu a novidade', () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 'inicio.json'), JSON.stringify({ guiaVistoEm: '2026-11-20T10:00:00.000Z' }));
  marcarGuiaVisto(d); assert.deepEqual(lerInicio(d), { guia: true, novidade: false, convite: true, tema: 'escuro' });
});

test('aprendizados: one dated line per adjustment, only for rooms that learn, last N read back', () => {
  const d = tmp(); const dia = new Date('2026-11-12T12:00:00Z');
  assert.equal(registrarAprendizado(d, 'roteiro', '  gancho  mais\n curto ', dia), true);
  assert.equal(registrarAprendizado(d, 'edicao', 'x', dia), false);
  assert.equal(registrarAprendizado(d, 'roteiro', '   ', dia), false);
  for (let i = 0; i < 20; i++) registrarAprendizado(d, 'roteiro', `ajuste ${i}`, dia);
  const t = lerAprendizados(d, 'roteiro', 15);
  assert.equal(t.split('\n').length, 15);
  assert.match(t, /- 2026-11-12: ajuste 19$/); assert.doesNotMatch(t, /gancho/);
  assert.equal(lerAprendizados(d, 'pesquisa'), '');
});
