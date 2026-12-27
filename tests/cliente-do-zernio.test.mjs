import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarZernioFalso } from './fixtures/zernio-falso.mjs';
import { iniciarLogin, sairDoZernio, terminarLogin } from '../lib/zernio-login.mjs';
import { clienteDe, deOutraConta } from '../lib/cliente-do-zernio.mjs';

const pasta = cfg => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-sv-')); if (cfg) fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(cfg)); return d; };
async function comZernio(t, dados) {
  const z = await criarZernioFalso(); process.env.OFC_ZERNIO_URL = z.base; process.env.OFC_ZERNIO_LOGIN_URL = z.login; t.after(() => z.fechar());
  const { endereco } = await iniciarLogin({ dados, volta: 'http://127.0.0.1:1/zernio/volta' }); await terminarLogin({ dados, url: z.oauth.autorizar(endereco) }); return z;
}

test('ninguém entrou, ou saiu: não há cliente', async t => {
  const d = pasta(); assert.equal(clienteDe(d), null);
  await comZernio(t, d); assert.match(clienteDe(d).impressao, /^[0-9a-f]{16}$/); await sairDoZernio(d); assert.equal(clienteDe(d), null);
});

test('de outra conta: só o que foi pelo Zernio, com outra impressão digital, e ainda por acontecer', async t => {
  const d = pasta(), f = (etapa, publicacao) => ({ etapa, publicacao }); assert.equal(deOutraConta(d)(f('agendado', { servico: 'zernio', chave: 'x' })), false, 'sem ninguém ligado não há outra');
  await comZernio(t, d); const de = deOutraConta(d), { impressao } = clienteDe(d);
  assert.deepEqual([f('agendado', { servico: 'zernio', chave: 'x' }), f('analise', { servico: 'zernio', chave: 'x' }), f('agendado', { servico: 'zernio', chave: impressao }), f('agendado', { servico: 'zernio' }), f('agendado', { chave: 'x' }), f('concluido', { servico: 'zernio', chave: 'x' }), f('agendado', null)].map(de), [true, true, false, false, false, false, false]);
});

test('o cliente do Zernio renova sozinho o acesso vencido, e é reconhecido depois de entrar de novo na mesma conta', async t => {
  const d = pasta(), z = await comZernio(t, d), { impressao } = clienteDe(d);
  z.oauth.vencerAcessos(); assert.equal((await clienteDe(d).contas()).length, 3);
  z.oauth.concessoes[0].revogada = true; z.oauth.vencerAcessos(); const c = clienteDe(d); assert.equal(c.impressao, impressao); await assert.rejects(c.contas(), { code: 'CHAVE' }); assert.ok(clienteDe(d), 'login acabado não desliga');
});
