import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { estadoConexoes, chaveDe, conectar, desconectar, redesPreferidas, salvarRedes, esquecerApify, SERVICOS } from '../lib/conexoes.mjs';

const pasta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-con-'));
const lerConfig = d => JSON.parse(fs.readFileSync(path.join(d, 'config.json'), 'utf8'));
const CHAVE_PFM = 'pfm_chave_de_teste_123';
const ok = async () => {};
const falha = async () => { throw new Error('401'); };

test('só existe a conexão do Post for Me', () => { assert.deepEqual(SERVICOS, ['postForMe']); });

test('sem config.json nada está conectado', () => {
  const d = pasta();
  assert.deepEqual(estadoConexoes(d), { postForMe: false, zernio: false });
  assert.equal(chaveDe(d, 'higgsfield'), null);
});

test('conectar limpa espaços, testa, grava e preserva o resto do config.json', async () => {
  const d = pasta();
  fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ porta: 5000 }));
  let testada = null;
  const r = await conectar(d, 'postForMe', '  pfm_chave_de\n_teste_123 ', { testar: async c => { testada = c; } });
  assert.equal(testada, CHAVE_PFM);
  assert.deepEqual(r, { postForMe: true, zernio: false });
  assert.deepEqual(lerConfig(d), { porta: 5000, postForMe: CHAVE_PFM });
  assert.equal(chaveDe(d, 'postForMe'), CHAVE_PFM);
});

test('chave curta demais é recusada e não é gravada', async () => {
  const d = pasta();
  await assert.rejects(conectar(d, 'postForMe', 'abc', { testar: ok }), /Cole a chave inteira/);
  assert.equal(fs.existsSync(path.join(d, 'config.json')), false);
});

test('chave que falha no teste não é gravada', async () => {
  const d = pasta();
  await assert.rejects(conectar(d, 'postForMe', CHAVE_PFM, { testar: falha }), /não funcionou/);
  assert.equal(chaveDe(d, 'postForMe'), null);
});

test('serviço desconhecido é recusado', async () => {
  await assert.rejects(conectar(pasta(), 'outro', CHAVE_PFM, { testar: ok }), /não conheço/);
});

test('desconectar remove só a chave', async () => {
  const d = pasta();
  fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ porta: 5000, postForMe: CHAVE_PFM }));
  assert.deepEqual(desconectar(d, 'postForMe'), { postForMe: false, zernio: false });
  assert.deepEqual(lerConfig(d), { porta: 5000 });
});

test('estadoConexoes nunca traz a chave', async () => {
  const d = pasta();
  await conectar(d, 'postForMe', 'pfm_segredo_muito_grande', { testar: ok });
  assert.ok(!JSON.stringify(estadoConexoes(d)).includes('segredo'));
});

test('sem internet não diz que a chave está errada', async () => {
  const semRede = async () => { const e = new Error('rede'); e.code = 'SEM_CONEXAO'; throw e; };
  await assert.rejects(conectar(pasta(), 'postForMe', CHAVE_PFM, { testar: semRede }), /Não consegui falar com o Post for Me/);
});


test('Post for Me: conectar limpa espaços, testa, grava e preserva o que já estava no arquivo (até a chave antiga do Higgsfield)', async () => {
  const d = pasta();
  fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ higgsfield: 'a:b', porta: 5000 }));
  let testada = null;
  const r = await conectar(d, 'postForMe', `  ${CHAVE_PFM} `, { testar: async c => { testada = c; } });
  assert.equal(testada, CHAVE_PFM);
  assert.deepEqual(r, { postForMe: true, zernio: false });
  assert.deepEqual(lerConfig(d), { higgsfield: 'a:b', porta: 5000, postForMe: CHAVE_PFM });
  assert.equal(chaveDe(d, 'postForMe'), CHAVE_PFM);
});

test('Post for Me: chave curta é recusada e não é gravada', async () => {
  const d = pasta();
  await assert.rejects(conectar(d, 'postForMe', 'abc', { testar: ok }), /chave inteira do Post for Me/);
  assert.equal(fs.existsSync(path.join(d, 'config.json')), false);
});

test('Post for Me: chave que falha no teste não é gravada, e sem internet o aviso é outro', async () => {
  const d = pasta();
  await assert.rejects(conectar(d, 'postForMe', CHAVE_PFM, { testar: falha }), /chave do Post for Me não funcionou/);
  const semRede = async () => { const e = new Error('rede'); e.code = 'SEM_CONEXAO'; throw e; };
  await assert.rejects(conectar(d, 'postForMe', CHAVE_PFM, { testar: semRede }), /Não consegui falar com o Post for Me/);
  assert.equal(chaveDe(d, 'postForMe'), null);
});

test('Post for Me: estadoConexoes nunca traz a chave', async () => {
  const d = pasta();
  await conectar(d, 'postForMe', CHAVE_PFM, { testar: ok });
  const estado = estadoConexoes(d);
  assert.deepEqual(estado, { postForMe: true, zernio: false });
  assert.ok(!JSON.stringify(estado).includes(CHAVE_PFM));
});

test('redes: sem config.json não há redes preferidas', () => {
  assert.deepEqual(redesPreferidas(pasta()), []);
});

test('redes: salvarRedes e redesPreferidas dão ida e volta, preservando o resto do config.json', () => {
  const d = pasta();
  fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ higgsfield: 'a:b', postForMe: CHAVE_PFM, porta: 5000 }));
  salvarRedes(d, ['spc_tt', 'spc_yt']);
  assert.deepEqual(redesPreferidas(d), ['spc_tt', 'spc_yt']);
  assert.deepEqual(lerConfig(d), { higgsfield: 'a:b', postForMe: CHAVE_PFM, porta: 5000, redes: ['spc_tt', 'spc_yt'] });
  salvarRedes(d, []);
  assert.deepEqual(redesPreferidas(d), []);
  assert.equal(chaveDe(d, 'higgsfield'), 'a:b');
});

test('redes: só guarda textos, no máximo 20', () => {
  const d = pasta();
  salvarRedes(d, ['spc_a', 5, null, { id: 'x' }, 'spc_b']);
  assert.deepEqual(redesPreferidas(d), ['spc_a', 'spc_b']);
  salvarRedes(d, Array.from({ length: 30 }, (_, i) => `spc_${i}`));
  assert.equal(redesPreferidas(d).length, 20);
  salvarRedes(d, 'spc_tt');
  assert.deepEqual(redesPreferidas(d), []);
});

test('redes: config.json com "redes" torto devolve lista vazia', () => {
  const d = pasta();
  fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ redes: 'spc_tt' }));
  assert.deepEqual(redesPreferidas(d), []);
  fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ redes: ['spc_tt', 3] }));
  assert.deepEqual(redesPreferidas(d), ['spc_tt']);
});

test('desconectar o Post for Me apaga a chave e as redes, e deixa o resto', async () => {
  const d = pasta();
  fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ porta: 5000, higgsfield: 'a:b', postForMe: CHAVE_PFM, redes: ['spc_tt'] }));
  assert.deepEqual(desconectar(d, 'postForMe'), { postForMe: false, zernio: false });
  assert.deepEqual(lerConfig(d), { porta: 5000, higgsfield: 'a:b' });
  assert.deepEqual(redesPreferidas(d), []);
});

test('a chave antiga do Apify é apagada uma vez, e o resto do config fica', () => {
  const d = pasta(); fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ apify: 'apify_api_x', postForMe: 'p'.repeat(20), motor: 'codex', redes: ['a'] }));
  assert.equal(esquecerApify(d), true);
  assert.deepEqual(lerConfig(d), { postForMe: 'p'.repeat(20), motor: 'codex', redes: ['a'] });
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
  const d = pasta(), arq = path.join(d, 'config.json'), texto = JSON.stringify({ postForMe: CHAVE_PFM }); fs.writeFileSync(arq, texto); fs.chmodSync(arq, 0);
  assert.throws(() => salvarRedes(d, ['a'])); fs.chmodSync(arq, 0o600); assert.equal(fs.readFileSync(arq, 'utf8'), texto);
});

test('a chave guardada só é lida pelo dono do computador', { skip: process.platform === 'win32' }, async () => {
  const d = pasta(); await conectar(d, 'postForMe', CHAVE_PFM, { testar: ok }); assert.equal(fs.statSync(path.join(d, 'config.json')).mode & 0o777, 0o600);
});

test('config.json com defeito não é gravado por cima, e a pessoa fica sabendo qual arquivo é', async () => {
  for (const texto of ['{ "postForMe": "pfm_segredo_muito_grande", }', '["a"]', '"a"']) {
    const d = pasta(), arq = path.join(d, 'config.json'); fs.writeFileSync(arq, texto); const recusa = e => e.message.includes(arq) && !e.message.includes('segredo');
    await assert.rejects(conectar(d, 'postForMe', CHAVE_PFM, { testar: ok }), recusa); assert.throws(() => salvarRedes(d, ['a']), recusa); assert.throws(() => desconectar(d, 'postForMe'), recusa); assert.equal(fs.readFileSync(arq, 'utf8'), texto);
  }
  for (const vazio of ['', ' \n', 'null']) { const d = pasta(); fs.writeFileSync(path.join(d, 'config.json'), vazio); await conectar(d, 'postForMe', CHAVE_PFM, { testar: ok }); assert.deepEqual(lerConfig(d), { postForMe: CHAVE_PFM }); }
});

test('config.json com a marca invisível de alguns editores do Windows é lido e mantido', async () => {
  const d = pasta(); fs.writeFileSync(path.join(d, 'config.json'), '\uFEFF' + JSON.stringify({ porta: 5000, postForMe: CHAVE_PFM })); assert.equal(chaveDe(d, 'postForMe'), CHAVE_PFM); salvarRedes(d, ['a']); assert.deepEqual(lerConfig(d), { porta: 5000, postForMe: CHAVE_PFM, redes: ['a'] });
});
