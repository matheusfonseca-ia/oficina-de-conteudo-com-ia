import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contaNoZernio, estadoConexoes, redesPreferidas, salvarRedes, esquecerApify } from '../lib/conexoes.mjs';

const pasta = cfg => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-con-')); if (cfg) fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(cfg)); return d; };
const lerConfig = d => JSON.parse(fs.readFileSync(path.join(d, 'config.json'), 'utf8'));
const ZERNIO = { conta: 'u:w', acesso: 'zat_segredo_grande' };

test('sem config.json nada está conectado; com o login, só diz que está, e nunca mostra o acesso', () => {
  assert.deepEqual(estadoConexoes(pasta()), { zernio: false }); assert.deepEqual(estadoConexoes(pasta({ zernio: { registro: 'r' } })), { zernio: false }, 'só o registro não é um login');
  assert.deepEqual(estadoConexoes(pasta({ zernio: ZERNIO })), { zernio: true });
});

test('redes: sem config.json não há redes preferidas, e sem login não há onde guardar', () => {
  const d = pasta(); assert.deepEqual(redesPreferidas(d), []); salvarRedes(d, ['acc_tt']); assert.equal(fs.existsSync(path.join(d, 'config.json')), false);
});

test('redes: salvarRedes e redesPreferidas dão ida e volta, preservando o resto do config.json', () => {
  const d = pasta({ higgsfield: 'a:b', zernio: ZERNIO, porta: 5000 });
  salvarRedes(d, ['acc_tt', 'acc_yt']);
  assert.deepEqual(redesPreferidas(d), ['acc_tt', 'acc_yt']);
  assert.deepEqual(lerConfig(d), { higgsfield: 'a:b', zernio: { ...ZERNIO, redes: ['acc_tt', 'acc_yt'] }, porta: 5000 });
  salvarRedes(d, []);
  assert.deepEqual(redesPreferidas(d), []);
});

test('redes: só guarda textos, no máximo 20', () => {
  const d = pasta({ zernio: ZERNIO });
  salvarRedes(d, ['acc_a', 5, null, { id: 'x' }, 'acc_b']);
  assert.deepEqual(redesPreferidas(d), ['acc_a', 'acc_b']);
  salvarRedes(d, Array.from({ length: 30 }, (_, i) => `acc_${i}`));
  assert.equal(redesPreferidas(d).length, 20);
  salvarRedes(d, 'acc_tt');
  assert.deepEqual(redesPreferidas(d), []);
});

test('redes: config.json com "redes" torto devolve o que dá pra ler', () => {
  assert.deepEqual(redesPreferidas(pasta({ zernio: { ...ZERNIO, redes: 'acc_tt' } })), []); assert.deepEqual(redesPreferidas(pasta({ zernio: { ...ZERNIO, redes: ['acc_tt', 3] } })), ['acc_tt']);
});

test('a chave antiga do Apify é apagada uma vez, e o resto do config fica', () => {
  const d = pasta(); fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ apify: 'apify_api_x', zernio: ZERNIO, motor: 'codex' }));
  assert.equal(esquecerApify(d), true);
  assert.deepEqual(lerConfig(d), { zernio: ZERNIO, motor: 'codex' });
  assert.equal(esquecerApify(d), false);
});

test('sem config.json, esquecer o Apify não cria arquivo', () => {
  const d = pasta(); assert.equal(esquecerApify(d), false); assert.equal(fs.existsSync(path.join(d, 'config.json')), false);
});

test('config.json ilegível, ou que não é um objeto, fica como está', () => {
  for (const conteudo of ['{ "apify": "x", ', '"apify"', '["apify"]', 'null']) {
    const d = pasta(), arq = path.join(d, 'config.json'); fs.writeFileSync(arq, conteudo);
    assert.equal(esquecerApify(d), false); assert.equal(fs.readFileSync(arq, 'utf8'), conteudo);
  }
});

test('config.json que não dá pra ler agora não é gravado por cima como se estivesse vazio', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
  const d = pasta(), arq = path.join(d, 'config.json'), texto = JSON.stringify({ zernio: ZERNIO }); fs.writeFileSync(arq, texto); fs.chmodSync(arq, 0);
  assert.throws(() => salvarRedes(d, ['a'])); fs.chmodSync(arq, 0o600); assert.equal(fs.readFileSync(arq, 'utf8'), texto);
});

test('o que é gravado só é lido pelo dono do computador', { skip: process.platform === 'win32' }, () => {
  const d = pasta({ zernio: ZERNIO }); fs.chmodSync(path.join(d, 'config.json'), 0o644); salvarRedes(d, ['a']); assert.equal(fs.statSync(path.join(d, 'config.json')).mode & 0o777, 0o600);
});

test('config.json com defeito não é gravado por cima, e a pessoa fica sabendo qual arquivo é', () => {
  for (const texto of ['{ "zernio": "zat_segredo_grande", }', '["a"]', '"a"']) {
    const d = pasta(), arq = path.join(d, 'config.json'); fs.writeFileSync(arq, texto);
    assert.throws(() => salvarRedes(d, ['a']), e => e.message.includes(arq) && !e.message.includes('segredo')); assert.equal(fs.readFileSync(arq, 'utf8'), texto); assert.deepEqual(estadoConexoes(d), { zernio: false });
  }
  for (const vazio of ['', ' \n', 'null']) { const d = pasta(); fs.writeFileSync(path.join(d, 'config.json'), vazio); assert.deepEqual(estadoConexoes(d), { zernio: false }); salvarRedes(d, ['a']); }
});

test('config.json com a marca invisível de alguns editores do Windows é lido e mantido', () => {
  const d = pasta(); fs.writeFileSync(path.join(d, 'config.json'), '\uFEFF' + JSON.stringify({ porta: 5000, zernio: ZERNIO })); assert.equal(contaNoZernio(d), 'u:w'); salvarRedes(d, ['a']); assert.deepEqual(lerConfig(d), { porta: 5000, zernio: { ...ZERNIO, redes: ['a'] } });
});
