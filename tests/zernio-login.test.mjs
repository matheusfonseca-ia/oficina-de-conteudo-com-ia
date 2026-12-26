import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarZernioFalso } from './fixtures/zernio-falso.mjs';
import { acessoDoZernio, iniciarLogin, sairDoZernio, terminarLogin } from '../lib/zernio-login.mjs';
import { chaveDe, conectar, desconectar, estadoConexoes, nomeNoZernio, redesPreferidas, salvarRedes } from '../lib/conexoes.mjs';
import { clienteDe } from '../lib/servicos.mjs';
import { criarRelogio } from '../lib/relogio.mjs';
import { ErroDoServico } from '../lib/erro-do-servico.mjs';

const VOLTA = 'http://127.0.0.1:4540/zernio/volta', TOKEN = 'POST /api/oauth/token', MIN = 60_000;
const lerConfig = d => JSON.parse(fs.readFileSync(path.join(d, 'config.json'), 'utf8'));
const codigo = c => e => e instanceof ErroDoServico && e.code === c;
async function cena(t) {
  const z = await criarZernioFalso(), dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-zl-')), antes = { ...process.env };
  process.env.OFC_ZERNIO_URL = z.base; process.env.OFC_ZERNIO_LOGIN_URL = z.login;
  t.after(async () => { for (const k of ['OFC_ZERNIO_URL', 'OFC_ZERNIO_LOGIN_URL']) if (antes[k] === undefined) delete process.env[k]; else process.env[k] = antes[k]; await z.fechar(); });
  const comecar = async (volta = VOLTA) => (await iniciarLogin({ dados, volta })).endereco;
  const entrar = async opcoes => terminarLogin({ dados, url: z.oauth.autorizar(await comecar(), opcoes) });
  return { z, dados, comecar, entrar, renovacoes: () => z.feitos(TOKEN).filter(p => p.corpo.includes('refresh_token=late_rt_')), trocas: () => z.feitos(TOKEN).filter(p => p.corpo.includes('grant_type=authorization_code')) };
}
// Holds the answer of the next request of a route until it is let go (the request itself arrives, and is done).
function segurar(t, z, caminho) {
  const real = globalThis.fetch; let soltar, chegou; const solto = new Promise(r => { soltar = r; }), pediu = new Promise(r => { chegou = r; }); let primeiro = true;
  globalThis.fetch = async (u, o) => { const r = await real(u, o); if (primeiro && String(u) === z.login + caminho) { primeiro = false; chegou(); await solto; } return r; };
  t.after(() => { globalThis.fetch = real; }); return { soltar, pediu };
}
// What is revoked without anybody waiting for it: up to a second for it to get there.
const ate = async cond => { for (let i = 0; i < 100 && !cond(); i++) await new Promise(r => setTimeout(r, 10)); return cond(); };
const revogadas = z => z.oauth.concessoes.map(c => c.revogada);
const passar = (t, ms) => { t.mock.timers.enable({ apis: ['Date'], now: Date.now() + ms }); };

test('entrar: registra esta instalação uma vez, manda o desafio e nunca o segredo dele', async t => {
  const { z, dados, comecar } = await cena(t), u = new URL(await comecar()), q = u.searchParams;
  assert.equal(u.origin + u.pathname, z.login + '/oauth/authorize');
  assert.deepEqual(JSON.parse(z.feitos('POST /api/oauth/register')[0].corpo), { client_name: 'Oficina de Conteúdo com IA', redirect_uris: [VOLTA], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], scope: 'posts:read posts:write accounts:read analytics:read' });
  assert.deepEqual([q.get('response_type'), q.get('redirect_uri'), q.get('scope'), q.get('code_challenge_method')], ['code', VOLTA, 'posts:read posts:write accounts:read analytics:read', 'S256']);
  assert.ok(!u.search.includes('+'), 'o espaço vai como %20'); assert.ok(q.get('state').length >= 32); assert.ok(!u.search.includes('verifier'));
  const outro = new URL(await comecar()).searchParams; assert.equal(z.oauth.registros.size, 1);
  assert.notEqual(outro.get('state'), q.get('state')); assert.notEqual(outro.get('code_challenge'), q.get('code_challenge')); assert.equal(outro.get('client_id'), q.get('client_id'));
  assert.deepEqual(lerConfig(dados), { zernio: { registro: q.get('client_id') } }, 'nenhum segredo que nada usa'); assert.deepEqual(estadoConexoes(dados), { postForMe: false, zernio: false });
});

test('dois cliques juntos na primeira vez fazem um registro só, e qualquer uma das duas abas serve', async t => {
  const { z, dados, comecar } = await cena(t), [a] = await Promise.all([comecar(), comecar()]);
  assert.equal(z.oauth.registros.size, 1); assert.equal((await terminarLogin({ dados, url: z.oauth.autorizar(a) })).nome, 'Ana Teste (Loja da Ana)');
});

test('registro sem resposta ou recusado não grava nada, e o próximo clique tenta de novo', async t => {
  const { z, dados, comecar } = await cena(t);
  z.falhar('POST /api/oauth/register'); await assert.rejects(comecar(), codigo('SEM_CONEXAO'));
  z.falhar('POST /api/oauth/register', { status: 400 }); await assert.rejects(comecar(), codigo('RECUSADO'));
  assert.equal(fs.existsSync(path.join(dados, 'config.json')), false); await comecar(); assert.equal(z.oauth.registros.size, 1);
});

test('terminar: troca o código, confere de quem é a conta e guarda só no servidor, com permissão 600', async t => {
  const { z, dados, entrar } = await cena(t); fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ porta: 5000 }), { mode: 0o644 });
  assert.deepEqual(await entrar(), { nome: 'Ana Teste (Loja da Ana)' });
  const c = lerConfig(dados); assert.equal(c.porta, 5000); assert.equal(c.zernio.conta, 'usr_1:wsp_1'); assert.equal(nomeNoZernio(dados), 'Ana Teste (Loja da Ana)');
  assert.deepEqual(estadoConexoes(dados), { postForMe: false, zernio: true });
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dados, 'config.json')).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(dados), ['config.json']); assert.ok(z.tokens.has(await acessoDoZernio(dados)({ renovar: false }))); assert.equal(z.feitos(TOKEN).length, 1);
});

test('sem saber de quem é a conta não há login', async t => {
  const { z, dados, entrar } = await cena(t);
  z.falhar('GET /auth/verify'); await assert.rejects(entrar(), codigo('SEM_CONEXAO')); assert.equal(estadoConexoes(dados).zernio, false);
  z.falhar('GET /auth/verify', { status: 200, texto: '{}' }); await assert.rejects(entrar(), codigo('RECUSADO')); assert.equal(estadoConexoes(dados).zernio, false);
  z.oauth.quem.workspace = null; await assert.rejects(entrar(), e => codigo('RECUSADO')(e) && /zernio\.com/.test(e.message) && /Entrar com o Zernio/.test(e.message)); assert.deepEqual(Object.keys(lerConfig(dados).zernio), ['registro'], 'nem pela metade');
});

test('quem só pode olhar a conta de outra pessoa não entra, e fica sabendo por quê', async t => {
  const { z, dados, entrar } = await cena(t); z.oauth.quem.readOnly = true;
  await assert.rejects(entrar(), /só pode ver/); assert.equal(estadoConexoes(dados).zernio, false); z.oauth.quem.readOnly = false; await entrar(); assert.equal(estadoConexoes(dados).zernio, true);
});

test('o nome diz a pessoa e o espaço que ela escolheu, com o que houver', async t => {
  const { z, entrar } = await cena(t);
  for (const [pessoa, espaco, nome] of [['Ana', 'Loja', 'Ana (Loja)'], ['Ana', 'Ana', 'Ana'], [null, 'Loja', 'Loja'], ['Ana', null, 'Ana'], [null, null, null]]) {
    z.oauth.quem.user.name = pessoa; z.oauth.quem.workspace.name = espaco; assert.deepEqual(await entrar(), { nome });
  }
});

test('a volta troca o código uma vez só, e a de um login que ninguém começou não vale', async t => {
  const { z, dados, comecar } = await cena(t), certa = z.oauth.autorizar(await comecar());
  const outra = new URL(certa); outra.searchParams.set('state', 'inventado');
  for (const url of [outra.href, `${VOLTA}?code=x`, `${VOLTA}?error=access_denied`, `${VOLTA}?error=access_denied&state=inventado`, VOLTA, '', undefined, 'oi']) await assert.rejects(terminarLogin({ dados, url }), codigo('RECUSADO'), String(url));
  assert.equal(z.feitos(TOKEN).length, 0, 'nada disso chega ao Zernio'); await terminarLogin({ dados, url: certa }); // nor spoils the login that is open
  assert.deepEqual(await terminarLogin({ dados, url: certa }), { nome: 'Ana Teste (Loja da Ana)' }, 'recarregar a página não diz que deu errado'); assert.equal(estadoConexoes(dados).zernio, true); assert.equal(z.feitos(TOKEN).length, 1);
  await sairDoZernio(dados); await assert.rejects(terminarLogin({ dados, url: certa }), /já foi usad/); assert.equal(z.feitos(TOKEN).length, 1); assert.equal(estadoConexoes(dados).zernio, false);
});

test('a mesma volta chegando duas vezes ao mesmo tempo troca o código uma vez só', async t => {
  const { z, dados, comecar } = await cena(t), url = z.oauth.autorizar(await comecar());
  const r = await Promise.allSettled([terminarLogin({ dados, url }), terminarLogin({ dados, url })]);
  assert.deepEqual(r.map(x => x.status), ['fulfilled', 'fulfilled']); assert.equal(z.feitos(TOKEN).length, 1);
});

test('a volta vence em 10 minutos', async t => {
  const { z, dados, comecar } = await cena(t), url = z.oauth.autorizar(await comecar()); passar(t, 10 * MIN + 1);
  await assert.rejects(terminarLogin({ dados, url }), codigo('RECUSADO')); assert.equal(z.feitos(TOKEN).length, 0);
});

test('a volta que não diz que é do Zernio, ou diz que é de outro, é recusada antes da troca', async t => {
  const { z, dados, comecar, trocas } = await cena(t);
  for (const mexer of [q => q.delete('iss'), q => q.set('iss', 'https://zernio.com.exemplo.com')]) {
    const u = new URL(z.oauth.autorizar(await comecar())); mexer(u.searchParams); await assert.rejects(terminarLogin({ dados, url: u.href }), codigo('RECUSADO'));
  }
  assert.equal(trocas().length, 0);
});

test('quem não autorizou recebe o que fazer; quem tirou uma permissão também', async t => {
  const { dados, entrar } = await cena(t);
  await assert.rejects(entrar({ negar: true }), /não autorizou/);
  for (const escopos of [['posts:read', 'accounts:read', 'analytics:read'], ['posts:write', 'analytics:read'], ['posts:write', 'accounts:read']]) await assert.rejects(entrar({ escopos }), /permiss/);
  assert.equal(estadoConexoes(dados).zernio, false); await entrar({ escopos: ['posts:write', 'accounts:read', 'analytics:read'] }); assert.equal(estadoConexoes(dados).zernio, true);
});

test('endereço colado: sem o http, quebrado em linhas ou com espaços; e o da página de autorizar não gasta o login', async t => {
  const { z, dados, comecar } = await cena(t);
  const endereco = await comecar(); await assert.rejects(terminarLogin({ dados, url: endereco }), /endereço inteiro/);
  await terminarLogin({ dados, url: z.oauth.autorizar(endereco).replace('http://', '  ').replace('&', '\n&') + '\n' }); assert.equal(estadoConexoes(dados).zernio, true);
});

test('troca recusada ou sem resposta não liga nada, e a mensagem não leva o que veio de lá', async t => {
  const { z, dados, comecar } = await cena(t);
  z.falhar(TOKEN); await assert.rejects(terminarLogin({ dados, url: z.oauth.autorizar(await comecar()) }), codigo('SEM_CONEXAO'));
  const url = z.oauth.autorizar(await comecar()); z.falhar(TOKEN, { status: 400, texto: '{"error":"invalid_grant","error_description":"code late_ac_x"}' });
  await assert.rejects(terminarLogin({ dados, url }), e => codigo('RECUSADO')(e) && !/late_|invalid/.test(e.message + JSON.stringify(e))); assert.equal(estadoConexoes(dados).zernio, false);
});

test('registro que o Zernio não conhece mais é esquecido, e o próximo clique faz outro', async t => {
  const { z, dados, comecar, entrar } = await cena(t), url = z.oauth.autorizar(await comecar()); z.oauth.registros.clear();
  await assert.rejects(terminarLogin({ dados, url }), codigo('RECUSADO')); await entrar(); assert.equal(estadoConexoes(dados).zernio, true);
});

// ---- the access ----
test('acesso: o mesmo enquanto falta mais de 5 minutos; depois renova, grava o novo antes de entregar e guarda o resto', async t => {
  const { z, dados, entrar, renovacoes } = await cena(t); await entrar(); const acesso = acessoDoZernio(dados), a = await acesso({ renovar: false }), antes = lerConfig(dados).zernio;
  passar(t, 54 * MIN); assert.equal(await acesso({ renovar: false }), a); t.mock.timers.reset();
  passar(t, 56 * MIN); const b = await acesso({ renovar: false }), agora = lerConfig(dados).zernio;
  assert.notEqual(b, a); assert.equal(agora.acesso, b); assert.notEqual(agora.renovacao, antes.renovacao); assert.deepEqual([agora.registro, agora.conta, agora.nome], [antes.registro, antes.conta, antes.nome]);
  assert.equal(renovacoes().length, 1); assert.ok(!renovacoes()[0].corpo.includes('secret')); assert.ok(z.tokens.has(b));
});

test('renovar pedido renova na hora, uma vez só pra todos, mesmo de clientes diferentes', async t => {
  const { dados, entrar, renovacoes } = await cena(t); await entrar(); const um = acessoDoZernio(dados), outro = acessoDoZernio(dados), a = await um({ renovar: false }); await outro({ renovar: false });
  const novos = await Promise.all([um({ renovar: true }), um({ renovar: true }), outro({ renovar: true })]); assert.equal(new Set(novos).size, 1); assert.notEqual(novos[0], a); assert.equal(renovacoes().length, 1);
  await um({ renovar: true }); assert.equal(renovacoes().length, 2);
  assert.equal(await outro({ renovar: true }), lerConfig(dados).zernio.acesso); assert.equal(renovacoes().length, 2, 'o que ele tinha já foi trocado por outro: serve o que está guardado');
});

test('renovação sem resposta não desliga ninguém: o código de antes continua valendo', async t => {
  const { z, dados, entrar } = await cena(t); await entrar(); const acesso = acessoDoZernio(dados), antes = lerConfig(dados);
  for (const f of [{}, { status: 503 }, { status: 429 }, { status: 403, texto: '<html>' }, { status: 200, texto: '<html>' }, { depoisDeGravar: true }]) {
    z.falhar(TOKEN, f); await assert.rejects(acesso({ renovar: true }), codigo('SEM_CONEXAO'), JSON.stringify(f)); assert.deepEqual(lerConfig(dados), antes);
  }
  assert.ok(z.tokens.has(await acesso({ renovar: true })), 'mesmo com a resposta perdida depois de trocado');
});

test('faltando pouco e sem resposta, o acesso que ainda vale serve; vencido, não', async t => {
  const { z, dados, entrar } = await cena(t); await entrar(); const acesso = acessoDoZernio(dados), a = await acesso({ renovar: false });
  passar(t, 57 * MIN); z.falhar(TOKEN); assert.equal(await acesso({ renovar: false }), a); t.mock.timers.reset();
  passar(t, 61 * MIN); z.falhar(TOKEN); await assert.rejects(acesso({ renovar: false }), codigo('SEM_CONEXAO'));
});

test('login que acabou: diz CHAVE, não pergunta de novo a cada volta e continua sabendo de quem era', async t => {
  const { z, dados, entrar } = await cena(t); await assert.rejects(acessoDoZernio(dados)({ renovar: false }), codigo('CHAVE'));
  await entrar(); z.oauth.concessoes[0].revogada = true; const acesso = acessoDoZernio(dados), { registro } = lerConfig(dados).zernio;
  await assert.rejects(acesso({ renovar: true }), codigo('CHAVE')); const n = z.pedidos.length; await assert.rejects(acesso({ renovar: false }), codigo('CHAVE')); assert.equal(z.pedidos.length, n);
  assert.deepEqual(lerConfig(dados).zernio, { registro, conta: 'usr_1:wsp_1', nome: 'Ana Teste (Loja da Ana)' }); assert.equal(estadoConexoes(dados).zernio, true, 'ligado, esperando entrar de novo: os posts não mudam de serviço sozinhos');
  await entrar(); assert.ok(z.tokens.has(await acesso({ renovar: false })));
});

test('não conseguiu gravar o novo: não entrega ele, e o de antes continua valendo', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async t => {
  const { z, dados, entrar } = await cena(t); await entrar(); const acesso = acessoDoZernio(dados); fs.chmodSync(dados, 0o500);
  try { await assert.rejects(acesso({ renovar: true }), codigo('SEM_CONEXAO')); } finally { fs.chmodSync(dados, 0o700); }
  assert.ok(z.tokens.has(await acesso({ renovar: true })));
});

test('o que foi gravado durante uma renovação ou um login não se perde', async t => {
  const { z, dados, comecar, entrar } = await cena(t); await entrar();
  let s = segurar(t, z, '/api/oauth/token'); const p = acessoDoZernio(dados)({ renovar: true }); await s.pediu;
  await conectar(dados, 'postForMe', 'pfm_chave_de_teste_123', { testar: async () => {} }); salvarRedes(dados, ['a']); s.soltar(); await p;
  assert.equal(chaveDe(dados, 'postForMe'), 'pfm_chave_de_teste_123'); assert.deepEqual(redesPreferidas(dados), ['a']);
  const url = z.oauth.autorizar(await comecar()); s = segurar(t, z, '/api/oauth/token'); const l = terminarLogin({ dados, url }); await s.pediu; salvarRedes(dados, ['b']); s.soltar(); await l;
  assert.deepEqual([redesPreferidas(dados), chaveDe(dados, 'postForMe')], [['b'], 'pfm_chave_de_teste_123']);
});

test('sair no meio de uma renovação: ela não traz o login de volta', async t => {
  const { z, dados, entrar } = await cena(t); await entrar(); const s = segurar(t, z, '/api/oauth/token'), p = acessoDoZernio(dados)({ renovar: true }); p.catch(() => {}); await s.pediu;
  await sairDoZernio(dados); s.soltar(); await assert.rejects(p, codigo('CHAVE')); assert.equal(estadoConexoes(dados).zernio, false); assert.equal(z.oauth.concessoes[0].revogada, true);
});

test('entrar de novo no meio de uma renovação, aceita ou recusada: fica o login novo', async t => {
  for (const recusada of [false, true]) {
    const { z, dados, entrar } = await cena(t); await entrar(); if (recusada) z.oauth.concessoes[0].revogada = true;
    const s = segurar(t, z, '/api/oauth/token'), p = acessoDoZernio(dados)({ renovar: true }); await s.pediu;
    await entrar(); const novo = lerConfig(dados).zernio; s.soltar();
    assert.equal(await p, novo.acesso); assert.deepEqual(lerConfig(dados).zernio, novo);
  }
});

const outraConta = e => codigo('CHAVE')(e) && e.motivo === 'outra_conta' && e.status === undefined && /outra conta/.test(e.message);
test('entrar em outra conta: quem trabalhava pra de antes não recebe o acesso da nova, nem no meio de uma renovação', async t => {
  for (const recusada of [false, true]) {
    const { z, dados, entrar } = await cena(t); await entrar(); const antes = acessoDoZernio(dados, 'usr_1:wsp_1'), semDizer = acessoDoZernio(dados), cliente = clienteDe(dados, 'zernio'); await antes(); if (recusada) z.oauth.concessoes[0].revogada = true;
    const s = segurar(t, z, '/api/oauth/token'), p = antes({ renovar: true }); p.catch(() => {}); await s.pediu;
    z.oauth.quem.workspace.id = 'wsp_2'; await entrar(); const novo = lerConfig(dados).zernio; s.soltar(); await assert.rejects(p, outraConta);
    for (const acesso of [antes, semDizer]) for (const renovar of [false, true]) await assert.rejects(acesso({ renovar }), outraConta);
    const n = z.feitos('GET /posts/:id').length; await assert.rejects(cliente.lerPost('post_1'), outraConta, 'e nunca "não existe"'); await assert.rejects(cliente.cancelar('post_1'), outraConta); assert.equal(z.feitos('GET /posts/:id').length, n);
    assert.deepEqual(lerConfig(dados).zernio, novo); assert.equal(await acessoDoZernio(dados, 'usr_1:wsp_2')(), novo.acesso);
    z.oauth.quem.workspace.id = 'wsp_1'; await entrar(); assert.equal(await antes(), lerConfig(dados).zernio.acesso, 'de volta à conta dele');
  }
});

// ---- leaving ----
test('sair revoga lá, apaga aqui e deixa o resto; sem internet, apaga do mesmo jeito', async t => {
  const { z, dados, entrar } = await cena(t); fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ postForMe: 'k'.repeat(20), redes: ['spc_tt'] })); await entrar(); const { registro } = lerConfig(dados).zernio;
  assert.deepEqual(await sairDoZernio(dados), { revogado: true }); assert.equal(z.oauth.concessoes[0].revogada, true); assert.deepEqual(lerConfig(dados), { postForMe: 'k'.repeat(20), redes: ['spc_tt'], zernio: { registro } });
  await entrar(); assert.equal(z.oauth.registros.size, 1, 'o registro serve pra entrar de novo'); z.falhar('POST /api/oauth/revoke');
  assert.deepEqual(await sairDoZernio(dados), { revogado: false }); assert.equal(estadoConexoes(dados).zernio, false);
});

test('sair sem ter entrado não mexe em nada', async t => {
  const { dados } = await cena(t); fs.writeFileSync(path.join(dados, 'config.json'), '{"redes":["spc_tt"]}'); await sairDoZernio(dados); assert.deepEqual(lerConfig(dados), { redes: ['spc_tt'] });
});

test('nenhum erro leva o código de acesso', async t => {
  const { z, dados, entrar } = await cena(t); await entrar(); const { acesso, renovacao } = lerConfig(dados).zernio, erros = [];
  for (const f of [{}, { status: 503 }, { status: 400, texto: JSON.stringify({ error: 'invalid_grant', error_description: `${acesso} ${renovacao}` }) }]) { z.falhar(TOKEN, f); await acessoDoZernio(dados)({ renovar: true }).catch(e => erros.push(e)); }
  assert.equal(erros.length, 3); for (const e of erros) { const tudo = `${e.stack} ${JSON.stringify(e)} ${e.cause}`; assert.ok(!tudo.includes(acesso) && !tudo.includes(renovacao)); }
});

test('sair enquanto um login está terminando: termina fora', async t => {
  const { z, dados, comecar } = await cena(t), url = z.oauth.autorizar(await comecar()), s = segurar(t, z, '/api/oauth/token'), p = terminarLogin({ dados, url }); p.catch(() => {}); await s.pediu;
  await sairDoZernio(dados); s.soltar(); await assert.rejects(p, /Você saiu/); assert.equal(estadoConexoes(dados).zernio, false); assert.ok(await ate(() => revogadas(z)[0]));
});

test('sair com a página do Zernio ainda aberta não estraga o login que ela vai terminar', async t => {
  const { z, dados, comecar, entrar } = await cena(t); await entrar(); const url = z.oauth.autorizar(await comecar()); await sairDoZernio(dados); await terminarLogin({ dados, url }); assert.equal(estadoConexoes(dados).zernio, true);
});

// ---- what is left behind ----
test('entrar em outra conta revoga a de antes; na mesma, não mexe, porque pode ser o login que está em uso', async t => {
  const { z, dados, entrar } = await cena(t); await entrar(); await entrar(); await new Promise(r => setTimeout(r, 100)); assert.deepEqual(revogadas(z), [false, false]); assert.equal(z.feitos('POST /api/oauth/revoke').length, 0);
  z.oauth.quem.workspace.id = 'wsp_2'; await entrar(); assert.ok(await ate(() => revogadas(z)[1])); assert.equal(revogadas(z)[2], false); assert.ok(z.tokens.has(await acessoDoZernio(dados)({ renovar: true })));
  z.oauth.quem.workspace.id = 'wsp_3'; z.falhar('POST /api/oauth/revoke'); await entrar(); assert.equal(lerConfig(dados).zernio.conta, 'usr_1:wsp_3', 'sem conseguir revogar, entra do mesmo jeito');
});

test('login recusado depois da troca é revogado, a não ser que possa ser o que está em uso', async t => {
  const { z, dados, entrar } = await cena(t), escopos = ['posts:read'];
  await assert.rejects(entrar({ escopos })); assert.ok(await ate(() => revogadas(z)[0]));
  z.oauth.quem.workspace = null; await assert.rejects(entrar()); assert.ok(await ate(() => revogadas(z)[1])); z.oauth.quem.workspace = { id: 'wsp_1', name: 'Loja' };
  z.falhar('GET /auth/verify'); await assert.rejects(entrar()); assert.ok(await ate(() => revogadas(z)[2]));
  await entrar(); await assert.rejects(entrar({ escopos })); await new Promise(r => setTimeout(r, 100)); assert.deepEqual(revogadas(z).slice(3), [false, false], 'de quem é o recusado ninguém sabe');
  z.oauth.quem.workspace.id = 'wsp_2'; z.oauth.quem.readOnly = true; await assert.rejects(entrar()); assert.ok(await ate(() => revogadas(z)[5])); assert.equal(revogadas(z)[3], false); assert.ok(z.tokens.has(await acessoDoZernio(dados)({ renovar: true })));
});

// ---- the registration ----
test('uma aba velha com o registro esquecido não derruba o login novo', async t => {
  const { z, dados, comecar, entrar } = await cena(t), velha = z.oauth.autorizar(await comecar()); z.oauth.registros.clear();
  await entrar(); const { zernio } = lerConfig(dados); await assert.rejects(terminarLogin({ dados, url: velha }), codigo('RECUSADO')); assert.deepEqual(lerConfig(dados).zernio, zernio); assert.ok(z.tokens.has(await acessoDoZernio(dados)({ renovar: true })));
});

test('registro esquecido pelo Zernio: o clique faz outro, nunca tendo entrado, depois de sair ou com o login acabado', async t => {
  const { z, dados, comecar, entrar } = await cena(t); await comecar(); z.oauth.registros.clear(); await entrar();
  await sairDoZernio(dados); z.oauth.registros.clear(); await entrar(); z.oauth.registros.clear(); await assert.rejects(acessoDoZernio(dados)({ renovar: true }), codigo('CHAVE')); await entrar(); assert.equal(estadoConexoes(dados).zernio, true);
  assert.equal(z.oauth.registros.size, 1); await sairDoZernio(dados); await comecar(); assert.equal(z.oauth.registros.size, 1, 'o que vale continua sendo usado');
  z.falhar(TOKEN); await comecar(); assert.equal(z.oauth.registros.size, 1, 'sem saber, segue com ele');
});

test('clicar em Entrar já estando dentro não pergunta pelo registro nem desliga ninguém', async t => {
  const { z, dados, comecar, entrar } = await cena(t); await entrar(); const antes = lerConfig(dados), n = z.pedidos.length;
  z.falhar(TOKEN, { status: 401, texto: '{"error":"invalid_client"}' }); await comecar(); assert.deepEqual(lerConfig(dados), antes); assert.equal(z.pedidos.length, n);
});

// ---- the file ----
test('config.json com o login e aberto pra outros (gravado pela 0.11.0) volta a ser só do dono ao abrir', { skip: process.platform === 'win32' }, async t => {
  const { dados, entrar } = await cena(t), arq = path.join(dados, 'config.json'), modo = () => fs.statSync(arq).mode & 0o777; await entrar(); const texto = fs.readFileSync(arq, 'utf8');
  fs.chmodSync(arq, 0o644); await acessoDoZernio(dados)(); assert.equal(modo(), 0o600); assert.equal(fs.readFileSync(arq, 'utf8'), texto);
  await sairDoZernio(dados); fs.chmodSync(arq, 0o644); acessoDoZernio(dados); assert.equal(modo(), 0o644, 'sem login, não mexe');
});

test('config.json com defeito: entrar não apaga nada nem se registra, e diz qual arquivo consertar', async t => {
  const { z, dados, comecar } = await cena(t), arq = path.join(dados, 'config.json'), texto = '{ "postForMe": "pfm_chave_de_teste_123", "motor": "codex", }'; fs.writeFileSync(arq, texto);
  await assert.rejects(comecar(), e => e instanceof ErroDoServico && e.message.includes(arq) && !e.message.includes('pfm_')); assert.equal(fs.readFileSync(arq, 'utf8'), texto); assert.equal(z.pedidos.length, 0);
  fs.writeFileSync(arq, '\uFEFF' + JSON.stringify({ postForMe: 'pfm_chave_de_teste_123', motor: 'codex' })); await comecar(); const c = lerConfig(dados); assert.deepEqual([c.postForMe, c.motor, !!c.zernio.registro], ['pfm_chave_de_teste_123', 'codex', true]);
});

test('as redes marcadas são de cada serviço, e desligar um não apaga as do outro', async t => {
  const { z, dados, entrar } = await cena(t); fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ postForMe: 'k'.repeat(20), redes: ['spc_tt'] })); assert.deepEqual(redesPreferidas(dados), ['spc_tt'], 'as da 0.11.0');
  await entrar(); assert.deepEqual(redesPreferidas(dados), []); salvarRedes(dados, ['acc_ig']); assert.deepEqual([redesPreferidas(dados), redesPreferidas(dados, 'zernio'), redesPreferidas(dados, 'postForMe')], [['acc_ig'], ['acc_ig'], ['spc_tt']]);
  salvarRedes(dados, ['spc_yt'], 'postForMe'); await entrar(); assert.deepEqual([redesPreferidas(dados), redesPreferidas(dados, 'postForMe')], [['acc_ig'], ['spc_yt']]);
  desconectar(dados, 'postForMe'); assert.deepEqual([redesPreferidas(dados), redesPreferidas(dados, 'postForMe')], [['acc_ig'], []]);
  z.oauth.concessoes.at(-1).revogada = true; await acessoDoZernio(dados)({ renovar: true }).catch(() => {}); assert.deepEqual(redesPreferidas(dados), ['acc_ig'], 'login acabado, mesma conta');
  z.oauth.quem.workspace.id = 'wsp_2'; await entrar(); assert.deepEqual(redesPreferidas(dados), []);
});

// ---- what each failure says ----
test('na volta, o que falha manda clicar de novo, e recarregar a página repete a mesma resposta', async t => {
  const { z, dados, comecar } = await cena(t); let url = z.oauth.autorizar(await comecar()); z.falhar(TOKEN);
  for (let i = 0; i < 2; i++) await assert.rejects(terminarLogin({ dados, url }), e => codigo('SEM_CONEXAO')(e) && /internet/.test(e.message) && /clique em Entrar com o Zernio de novo/.test(e.message) && !/tente de novo/.test(e.message));
  for (const [status, diz] of [[402, /cobrança/], [401, /não aceitou/], [403, /não deixa/]]) { url = z.oauth.autorizar(await comecar()); z.falhar('GET /auth/verify', { status }); await assert.rejects(terminarLogin({ dados, url }), e => codigo('RECUSADO')(e) && diz.test(e.message) && /clique em Entrar com o Zernio de novo/.test(e.message), String(status)); }
  for (const q of ['error=access_denied', 'error=access_denied&state=de_outra']) await assert.rejects(terminarLogin({ dados, url: `${VOLTA}?${q}` }), /não autorizou/);
});

test('renovação recusada por outro motivo: diz pra entrar de novo sem apagar o login, e o acesso que ainda vale serve', async t => {
  const { z, dados, entrar } = await cena(t); await entrar(); const acesso = acessoDoZernio(dados), a = await acesso(), antes = lerConfig(dados), falha = { status: 400, texto: '{"error":"invalid_request"}' };
  z.falhar(TOKEN, falha); await assert.rejects(acesso({ renovar: true }), e => codigo('CHAVE')(e) && /Entre de novo/.test(e.message) && !/internet/.test(e.message)); assert.deepEqual(lerConfig(dados), antes);
  passar(t, 57 * MIN); z.falhar(TOKEN, falha); assert.equal(await acesso(), a); t.mock.timers.reset(); z.falhar(TOKEN, { status: 400, texto: '{"error":"temporarily_unavailable"}' }); await assert.rejects(acesso({ renovar: true }), codigo('SEM_CONEXAO'));
});

test('Oficina sempre aberta, sem nenhum post andando: o relógio renova o login uma vez por dia', async t => {
  const { dados, entrar, renovacoes } = await cena(t); await entrar(); const DIA = 24 * 60 * MIN, relogio = criarRelogio({ store: { listar: () => [] }, orquestrador: {}, config: { dados }, cerebroDir: dados }), lap = async () => { await relogio.volta(); return renovacoes().length; };
  assert.equal(await lap(), 0, 'acabou de entrar'); for (let dia = 1; dia <= 3; dia++) { t.mock.timers.reset(); passar(t, dia * (DIA + 2 * 60 * MIN)); assert.equal(await lap(), dia); assert.equal(await lap(), dia, 'não a cada volta'); }
  t.mock.timers.reset(); assert.equal(relogio.avisos().zernio, null);
});
test('a renovação do dia sem internet: não diz nada, e a volta seguinte tenta de novo', async t => {
  const { z, dados, entrar, renovacoes } = await cena(t); await entrar(); const relogio = criarRelogio({ store: { listar: () => [] }, orquestrador: {}, config: { dados }, cerebroDir: dados }); passar(t, 30 * 60 * MIN);
  z.falhar(TOKEN); await relogio.volta(); assert.equal(relogio.avisos().zernio, null); const antes = lerConfig(dados).zernio.renovacao; await relogio.volta(); assert.notEqual(lerConfig(dados).zernio.renovacao, antes); assert.ok(renovacoes().length >= 2);
});
