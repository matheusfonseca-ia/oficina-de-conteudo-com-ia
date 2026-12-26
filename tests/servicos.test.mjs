import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarZernioFalso } from './fixtures/zernio-falso.mjs';
import { iniciarLogin, sairDoZernio, terminarLogin } from '../lib/zernio-login.mjs';
import { clienteDaFicha, clienteDe, servicoAtivo } from '../lib/servicos.mjs';

const pasta = cfg => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-sv-')); if (cfg) fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(cfg)); return d; };
async function comZernio(t, dados) {
  const z = await criarZernioFalso(); process.env.OFC_ZERNIO_URL = z.base; process.env.OFC_ZERNIO_LOGIN_URL = z.login; t.after(() => z.fechar());
  const { endereco } = await iniciarLogin({ dados, volta: 'http://127.0.0.1:1/zernio/volta' }); await terminarLogin({ dados, url: z.oauth.autorizar(endereco) }); return z;
}

test('nada ligado: nenhum serviço e nenhum cliente', () => {
  const d = pasta(); assert.equal(servicoAtivo(d), null);
  for (const s of ['zernio', 'postForMe', undefined]) assert.equal(clienteDe(d, s), null); assert.equal(clienteDaFicha(d, {}), null);
});

test('posts novos vão pelo Zernio quando os dois estão ligados, e cada ficha segue no serviço por onde saiu', async t => {
  const d = pasta({ postForMe: 'k'.repeat(20) }); assert.equal(servicoAtivo(d), 'postForMe'); await comZernio(t, d); assert.equal(servicoAtivo(d), 'zernio');
  assert.equal(clienteDe(d, 'zernio').servico, 'zernio'); assert.equal(clienteDe(d, 'postForMe').servico, 'postForMe'); assert.equal(clienteDe(d).servico, 'postForMe', 'sem dizer qual, é de antes da 0.12.0');
  assert.equal(clienteDaFicha(d, { publicacao: { servico: 'zernio' } }).servico, 'zernio'); assert.equal(clienteDaFicha(d, { publicacao: { chave: 'x' } }).servico, 'postForMe');
  await sairDoZernio(d); assert.equal(servicoAtivo(d), 'postForMe'); assert.equal(clienteDaFicha(d, { publicacao: { servico: 'zernio' } }), null);
});

test('o cliente do Zernio renova sozinho o acesso vencido, e é reconhecido depois de entrar de novo na mesma conta', async t => {
  const d = pasta(), z = await comZernio(t, d), { impressao } = clienteDe(d, 'zernio');
  z.oauth.vencerAcessos(); assert.equal((await clienteDe(d, 'zernio').contas()).length, 3);
  z.oauth.concessoes[0].revogada = true; z.oauth.vencerAcessos(); const c = clienteDe(d, 'zernio'); assert.equal(c.impressao, impressao); await assert.rejects(c.contas(), { code: 'CHAVE' }); assert.equal(servicoAtivo(d), 'zernio');
});
