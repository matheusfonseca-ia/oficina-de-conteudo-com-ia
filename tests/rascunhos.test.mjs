import test from 'node:test';
import assert from 'node:assert/strict';

// The module reads the storage when it is loaded, as a page does: each load here is a page.
let n = 0; const abrirPagina = () => import(`../src/rascunhos.js?pagina=${n++}`);
const caixa = (dados = new Map()) => ({ dados, getItem: k => dados.get(k) ?? null, setItem: (k, v) => void dados.set(k, String(v)), removeItem: k => void dados.delete(k) });
const com = s => Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, ...(typeof s === 'function' ? { get: s } : { value: s, writable: true }) });

test('o que estava escrito volta quando a página é recarregada, e some quando é enviado', async () => {
  const c = caixa(); com(c); const a = await abrirPagina(); a.preencherRascunho('revisao-v1', 'mais curto'); a.preencherRascunho('pesquisa', 'como cobrar'); a.preencherRascunho('vazio', '');
  const b = await abrirPagina(); assert.equal(b.rascunho('revisao-v1'), 'mais curto'); assert.equal(b.rascunho('pesquisa'), 'como cobrar'); assert.equal(b.temRascunho('vazio'), true, 'ela apagou tudo'); assert.equal(b.algumRascunho(), true);
  b.esquecer('revisao-v1'); assert.equal((await abrirPagina()).rascunho('revisao-v1'), ''); b.esquecer('pesquisa'); b.esquecer('vazio'); assert.equal(c.dados.size, 0, 'nada fica pra trás');
});
test('o campo que se salva sozinho não volta por cima do que já foi gravado', async () => {
  com(caixa()); const a = await abrirPagina(); a.preencherRascunho('slide-c1-s1-texto', 'velho', { salvaSozinho: true }); a.preencherRascunho('pesquisa', 'x'); assert.equal(a.rascunho('slide-c1-s1-texto'), 'velho');
  const b = await abrirPagina(); assert.equal(b.temRascunho('slide-c1-s1-texto'), false); assert.equal(b.rascunho('pesquisa'), 'x');
});
test('o que a própria página pôs no campo só conta depois de mudado', async () => {
  const c = caixa(); com(c); const a = await abrirPagina(), nome = 'nome-e1'; a.preencherRascunho(nome, 'Meu jeito', { daPagina: true }); assert.equal(a.rascunho(nome), 'Meu jeito'); assert.equal(a.algumRascunho(), false, 'ninguém escreveu nada'); assert.equal(c.dados.size, 0, 'nem fica no navegador');
  a.preencherRascunho(nome, 'Meu jeito novo'); assert.equal(a.algumRascunho(), true); assert.equal((await abrirPagina()).rascunho(nome), 'Meu jeito novo'); a.preencherRascunho(nome, 'Meu jeito'); assert.equal(a.algumRascunho(), false, 'voltou a ser como era'); assert.equal(c.dados.size, 0);
  a.esquecer(nome); assert.equal(a.temRascunho(nome), false); a.preencherRascunho(nome, 'Meu jeito'); assert.equal(a.algumRascunho(), true, 'depois de esquecido, o que ela escreve é dela, até igual');
});
test('sem poder guardar, ou com lixo guardado, os rascunhos continuam valendo na página', async () => {
  const cheio = { ...caixa(), setItem() { throw new Error('QuotaExceededError'); } }, lixo = t => caixa(new Map([['ofc-rascunhos', t]]));
  for (const s of [() => { throw new Error('SecurityError'); }, cheio, lixo('{'), lixo('null'), lixo('[1]')]) {
    com(s); const a = await abrirPagina(); assert.equal(a.algumRascunho(), false); a.preencherRascunho('k', 'texto'); assert.equal(a.rascunho('k'), 'texto'); a.esquecer('k'); assert.equal(a.temRascunho('k'), false);
  }
});
