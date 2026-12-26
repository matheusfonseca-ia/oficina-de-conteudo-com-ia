// The login routes, and what another website open in the same browser could try with each one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { criarServidor } from '../serve.mjs';
import { loadConfig } from '../config.mjs';
import { criarFicha } from '../lib/ficha.mjs';
import { criarZernioFalso } from './fixtures/zernio-falso.mjs';

async function subir(t) {
  const z = await criarZernioFalso(); process.env.OFC_ZERNIO_URL = z.base; process.env.OFC_ZERNIO_LOGIN_URL = z.login;
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rz-')), config = loadConfig({ OFC_DATA: dados, PORT: '0', OFC_CLAUDE_COMMAND: process.execPath, OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina') });
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); const porta = app.server.address().port, base = `http://127.0.0.1:${porta}`; t.after(async () => { await app.fechar(); await z.fechar(); });
  const post = async (p, corpo = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { 'x-oficina': '1', 'content-type': 'application/json' }, body: JSON.stringify(corpo) }); return { status: r.status, texto: await r.clone().text(), ...(await r.json()) }; };
  const estado = async () => (await fetch(base + '/api/estado')).json(), autorizar = async o => z.oauth.autorizar((await post('/api/zernio/entrar')).endereco, o);
  return { z, app, dados, base, porta, post, estado, autorizar };
}
const pagina = async url => { const r = await fetch(url); return { status: r.status, cabecalhos: r.headers, texto: await r.text() }; };

test('entrar pelo botão: a volta liga a conta, e nem a página nem o estado veem o código de acesso', async t => {
  const { z, dados, porta, estado, autorizar } = await subir(t), url = await autorizar();
  assert.ok(url.startsWith(`http://127.0.0.1:${porta}/zernio/volta?`)); const p = await pagina(url);
  assert.equal(p.status, 200); assert.match(p.cabecalhos.get('content-type'), /text\/html/); assert.match(p.texto, /Pronto/); assert.match(p.texto, /lang="pt-BR"/);
  const e = await estado(); assert.deepEqual(e.conexoes, { postForMe: false, zernio: true }); assert.equal(e.contaDoZernio, 'Ana Teste (Loja da Ana)');
  const { acesso, renovacao, registro } = JSON.parse(fs.readFileSync(path.join(dados, 'config.json'), 'utf8')).zernio;
  for (const segredo of [acesso, renovacao, registro]) assert.ok(!(p.texto + JSON.stringify(e)).includes(segredo)); assert.equal(z.feitos('POST /api/oauth/token').length, 1);
});

test('a página da volta não repete nada do endereço, não roda nada, não cabe em outra e não conta pra ninguém de onde veio', async t => {
  const { base, estado } = await subir(t), mau = '<img src=x onerror=alert(1)>';
  for (const q of ['', `?code=${encodeURIComponent(mau)}&state=${encodeURIComponent(mau)}`, `?error=${encodeURIComponent(mau)}&error_description=visite-meu-site`]) {
    const p = await pagina(`${base}/zernio/volta${q}`); assert.equal(p.status, 400); assert.ok(!/onerror|visite-meu-site|<script/i.test(p.texto)); assert.match(p.texto, /Oficina/);
    assert.match(p.cabecalhos.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/); assert.equal(p.cabecalhos.get('referrer-policy'), 'no-referrer'); assert.equal(p.cabecalhos.get('cache-control'), 'no-store'); assert.equal(p.cabecalhos.get('access-control-allow-origin'), null);
  }
  assert.equal((await estado()).conexoes.zernio, false);
});

test('outro site aberto no mesmo navegador não entra na conta dele aqui, não estraga o login que está aberto nem desliga o que há', async t => {
  const { z, base, porta, estado, autorizar } = await subir(t), minha = await autorizar();
  // It has a real code, of its own account, and guesses the rest: an image pointing here is all it can send.
  const dela = z.oauth.quem; z.oauth.quem = { user: { id: 'usr_mau', name: 'Outro' }, workspace: { id: 'wsp_mau', name: 'Outro' }, readOnly: false }; const dele = new URL(await autorizar()); dele.searchParams.set('state', 'a'.repeat(43));
  const p = await pagina(dele.href); assert.equal(p.status, 400); assert.match(p.texto, /cole lá/, 'é também o que vê quem usa a Oficina num servidor e tem outra aberta aqui'); await pagina(`${base}/zernio/volta?error=access_denied`); assert.equal((await estado()).conexoes.zernio, false); assert.ok(!z.feitos('POST /api/oauth/token').some(p => p.corpo.includes('code=')));
  z.oauth.quem = dela; assert.equal((await pagina(minha)).status, 200); assert.equal((await estado()).contaDoZernio, 'Ana Teste (Loja da Ana)');
  // What changes something needs the header, which a page of another site cannot send without asking first, and nobody answers yes.
  const n = z.pedidos.length;
  for (const rota of ['entrar', 'colar-volta', 'sair']) {
    assert.equal((await fetch(`${base}/api/zernio/${rota}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"mesmoAssim":true}' })).status, 403, rota);
    const antes = await fetch(`${base}/api/zernio/${rota}`, { method: 'OPTIONS', headers: { origin: 'https://exemplo.com', 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-oficina' } });
    assert.equal(antes.ok, false); assert.equal(antes.headers.get('access-control-allow-origin'), null); assert.equal((await fetch(`${base}/api/zernio/${rota}`)).status, 404, 'por GET não existe');
  }
  // A name of theirs that points to this computer.
  assert.equal(await new Promise(r => http.get(minha, { headers: { host: `exemplo.com:${porta}` } }, x => { x.resume(); r(x.statusCode); })), 403);
  assert.equal(z.pedidos.length, n); assert.equal((await estado()).conexoes.zernio, true);
});

test('num servidor: colar o endereço da volta faz o mesmo; o errado diz o que fazer', async t => {
  const { post, estado, autorizar } = await subir(t), url = await autorizar();
  const errado = await post('/api/zernio/colar-volta', { url: 'https://zernio.com/dashboard' }); assert.equal(errado.status, 400); assert.match(errado.erro, /endereço inteiro/);
  const r = await post('/api/zernio/colar-volta', { url }); assert.deepEqual([r.status, r.nome, r.conexoes], [200, 'Ana Teste (Loja da Ana)', { postForMe: false, zernio: true }]); assert.ok(!r.texto.includes('late_')); assert.equal((await estado()).conexoes.zernio, true);
  assert.equal((await post('/api/zernio/colar-volta', { url })).status, 200, 'colado duas vezes'); assert.match((await pagina(url)).texto, /Pronto/, 'e a página recarregada');
});

test('sem internet: entrar e colar respondem 502 em português, e a página da volta manda tentar de novo', async t => {
  const { z, post, autorizar } = await subir(t); z.falhar('POST /api/oauth/register'); const r = await post('/api/zernio/entrar'); assert.equal(r.status, 502); assert.match(r.erro, /Não consegui falar com o Zernio/);
  let url = await autorizar(); z.falhar('POST /api/oauth/token'); assert.equal((await post('/api/zernio/colar-volta', { url })).status, 502);
  url = await autorizar(); z.falhar('POST /api/oauth/token'); const p = await pagina(url); assert.equal(p.status, 502); assert.match(p.texto, /Não consegui falar com o Zernio/); assert.ok(!/cole lá/.test(p.texto), 'esse endereço já não serve');
});

test('sair com posts agendados pelo Zernio pergunta antes; os do Post for Me não contam', async t => {
  const { z, app, post, estado, autorizar } = await subir(t); await pagina(await autorizar()); const store = app.caixa.store;
  const agendar = servico => { const id = store.novoIdDeTexto(servico ?? 'antigo'), f = { ...criarFicha({ id, porta: 'ideia' }), etapa: 'agendado', publicacao: { ...(servico && { servico }), pedido: { quando: new Date(Date.now() + 864e5).toISOString() }, contas: {}, postIds: [] } }; fs.mkdirSync(store.pasta(id), { recursive: true }); store.salvar(f); };
  agendar(); agendar('zernio'); const r = await post('/api/zernio/sair');
  assert.deepEqual([r.status, r.codigo, r.quantos], [409, 'AGENDADOS', 1]); assert.match(r.erro, /mesmo assim/); assert.equal((await estado()).conexoes.zernio, true); assert.equal(z.oauth.concessoes[0].revogada, false);
  const s = await post('/api/zernio/sair', { mesmoAssim: true }); assert.deepEqual([s.status, s.revogado, s.conexoes], [200, true, { postForMe: false, zernio: false }]); assert.equal(z.oauth.concessoes[0].revogada, true);
});

test('abrir a Oficina renova o acesso vencido, pra o login não acabar por falta de uso', async t => {
  const { z, app, dados, autorizar } = await subir(t); await pagina(await autorizar()); const arq = path.join(dados, 'config.json'), c = JSON.parse(fs.readFileSync(arq, 'utf8')); fs.writeFileSync(arq, JSON.stringify({ ...c, zernio: { ...c.zernio, venceEm: Date.now() - 1 } }));
  app.iniciar(); for (let i = 0; i < 100 && z.oauth.renovacoes.size < 2; i++) await new Promise(r => setTimeout(r, 20)); assert.equal(z.oauth.renovacoes.size, 2);
});

// ---- what the page is told ----
test('entrou de novo: o aviso de login acabado sai na hora, sem esperar a volta do relógio', async t => {
  const { app, estado, autorizar, post } = await subir(t); await pagina(await autorizar()); app.relogio.sinalizarChaveRecusada('zernio'); assert.equal((await estado()).avisos.zernio, 'reconectar');
  await pagina(await autorizar()); assert.equal((await estado()).avisos.zernio, null, 'pela página da volta'); app.relogio.sinalizarChaveRecusada('zernio'); await post('/api/zernio/colar-volta', { url: await autorizar() }); assert.equal((await estado()).avisos.zernio, null, 'pelo endereço colado');
});
test('pedir as redes com o login acabado levanta o aviso, sem esperar o relógio', async t => {
  const { z, base, estado, autorizar, dados } = await subir(t); await pagina(await autorizar()); const arq = path.join(dados, 'config.json'), c = JSON.parse(fs.readFileSync(arq, 'utf8')); delete c.zernio.acesso; delete c.zernio.renovacao; fs.writeFileSync(arq, JSON.stringify(c));
  const r = await fetch(`${base}/api/redes`); assert.equal(r.status, 502); assert.match((await r.json()).erro, /Entre de novo/); assert.equal((await estado()).avisos.zernio, 'reconectar'); void z;
});
test('entrou em outra conta: o estado diz quais agendados ficaram na de antes', async t => {
  const { z, app, estado, autorizar } = await subir(t), { store } = app.orquestrador; await pagina(await autorizar());
  const { clienteDe } = await import('../lib/servicos.mjs'), { impressao } = clienteDe(store.dados, 'zernio');
  const por = (id, publicacao) => fs.mkdirSync(store.pasta(id), { recursive: true }) && store.salvar({ ...criarFicha({ id, porta: 'bruto', bruto: 'b.mp4', tema: id }), etapa: 'agendado', publicacao: { pedido: { contas: [], quando: '2099-01-01T12:00:00.000Z' }, postIds: ['p'], contas: { a: { plataforma: 'tiktok', status: 'esperando', postId: 'p' } }, pendentes: [], ...publicacao } });
  por('daqui', { servico: 'zernio', chave: impressao }); por('antigo', { chave: 'outra' }); const deOutra = async () => (await estado()).videos.filter(v => v.deOutraConta).map(v => v.id); assert.deepEqual(await deOutra(), []);
  z.oauth.quem = { user: { id: 'usr_2', name: 'Bia' }, workspace: { id: 'wsp_2', name: 'Bia' }, readOnly: false }; await pagina(await autorizar()); assert.deepEqual(await deOutra(), ['daqui'], 'e o do Post for Me não tem nada com isso');
});

test('nenhum outro site põe a Oficina dentro de um quadro, nem a página da volta', async t => {
  const { base } = await subir(t);
  for (const u of ['/', '/oficina.html', '/zernio/volta?code=x&state=y']) { const { cabecalhos } = await pagina(base + u); assert.equal(cabecalhos.get('x-frame-options'), 'DENY', u); assert.match(cabecalhos.get('content-security-policy'), /frame-ancestors 'none'/, u); }
  assert.doesNotMatch((await pagina(base + '/')).cabecalhos.get('content-security-policy'), /default-src|frame-src|script-src/, 'só diz quem pode pôr ela num quadro: o painel da Edição, que é o quadro dela, continua abrindo');
});

// ---- the login, as it goes ----
test('o login em andamento: a Oficina sabe se ele espera, se entrou ou se foi recusado, com a mesma frase da outra aba', async t => {
  const { z, base, post, estado } = await subir(t), login = async () => (await estado()).loginDoZernio; assert.equal(await login(), null);
  let { id, endereco } = await post('/api/zernio/entrar', { naoEsta: 'Bia' }); assert.deepEqual(await login(), { id, endereco, situacao: 'esperando', erro: null, naoEsta: 'Bia' });
  let volta = await pagina(z.oauth.autorizar(endereco, { negar: true })); let l = await login(); assert.deepEqual([l.id, l.situacao, l.endereco], [id, 'recusado', null]); assert.match(l.erro, /^Você não autorizou a Oficina no Zernio\. Se foi sem querer, clique em Tentar de novo\.$/); assert.match(volta.texto, /Você não autorizou a Oficina no Zernio/);
  z.oauth.quem.readOnly = true; ({ id, endereco } = await post('/api/zernio/entrar')); volta = await pagina(z.oauth.autorizar(endereco)); l = await login(); assert.equal(l.situacao, 'recusado'); assert.match(l.erro, /só pode ver os posts/); assert.match(volta.texto, /só pode ver os posts/); assert.equal((await estado()).conexoes.zernio, false);
  z.oauth.quem.readOnly = false; ({ id, endereco } = await post('/api/zernio/entrar')); await pagina(`${base}/zernio/volta?error=access_denied&state=inventado`); await post('/api/zernio/colar-volta', { url: 'https://exemplo.com/nada' }); assert.equal((await login()).situacao, 'esperando', 'o que não é deste login não diz nada dele');
  await pagina(z.oauth.autorizar(endereco)); l = await login(); assert.deepEqual([l.id, l.situacao, l.erro], [id, 'entrou', null]);
});
test('login que passou de 10 minutos: diz isso', async t => {
  const { post, estado } = await subir(t); await post('/api/zernio/entrar'); t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 11 * 60_000 }); const l = (await estado()).loginDoZernio; assert.equal(l.situacao, 'recusado'); assert.match(l.erro, /10 minutos.*clique em Tentar de novo/i);
  t.mock.timers.setTime(Date.now() + 5 * 3600_000); assert.equal((await estado()).loginDoZernio?.situacao, 'recusado', 'quem volta horas depois ainda lê o que houve');
});
test('cancelar o login cancela de verdade: quem termina na outra aba não entra', async t => {
  const { z, post, estado } = await subir(t), { endereco } = await post('/api/zernio/entrar'), url = z.oauth.autorizar(endereco); assert.equal((await post('/api/zernio/cancelar-login')).status, 200); { const l = (await estado()).loginDoZernio; assert.deepEqual([l.situacao, l.endereco, l.erro], ['cancelado', null, null], 'as outras páginas sabem que foi ela'); }
  const v = await pagina(url); assert.equal(v.status, 400); assert.match(v.texto, /Você cancelou este login na Oficina/); assert.equal((await estado()).conexoes.zernio, false); assert.equal((await post('/api/zernio/colar-volta', { url })).status, 400);
});
test('entrar em outra conta sem sair: até o login novo dar certo, a de antes continua', async t => {
  const { z, post, estado, autorizar } = await subir(t); await pagina(await autorizar()); const { endereco } = await post('/api/zernio/entrar'); await pagina(z.oauth.autorizar(endereco, { negar: true })); let e = await estado(); assert.deepEqual([e.conexoes.zernio, e.contaDoZernio], [true, 'Ana Teste (Loja da Ana)']);
  z.oauth.quem = { user: { id: 'usr_2', name: 'Bia' }, workspace: { id: 'wsp_2', name: 'Bia' }, readOnly: false }; await pagina(await autorizar()); e = await estado(); assert.equal(e.contaDoZernio, 'Bia');
});

// ---- whose posts they are ----
const agendar = (store, id, chave, mais = {}) => { fs.mkdirSync(store.pasta(id), { recursive: true }); return store.salvar({ ...criarFicha({ id, porta: 'bruto', bruto: 'b.mp4', tema: id }), etapa: 'agendado', publicacao: { servico: 'zernio', chave, pedido: { contas: [], quando: '2099-01-01T12:00:00.000Z' }, postIds: ['p'], contas: { a: { plataforma: 'tiktok', status: 'esperando', postId: 'p' } }, pendentes: [] }, ...mais }); };
test('sair só pergunta pelos posts da conta em uso, e avisa dos números que ficam sem ler', async t => {
  const { app, dados, post, estado, autorizar } = await subir(t), { store } = app.orquestrador, { clienteDe } = await import('../lib/servicos.mjs'); await pagina(await autorizar()); const { impressao } = clienteDe(dados, 'zernio');
  agendar(store, 'de-outra', 'outra'); assert.equal((await post('/api/zernio/sair')).status, 200, 'os da outra conta já não dependiam desta'); await pagina(await autorizar());
  agendar(store, 'daqui', impressao); let r = await post('/api/zernio/sair'); assert.deepEqual([r.status, r.codigo, r.quantos], [409, 'AGENDADOS', 1]);
  agendar(store, 'daqui', impressao, { etapa: 'aguardando-numeros' }); r = await post('/api/zernio/sair'); assert.deepEqual([r.status, r.codigo, r.quantos], [409, 'AGENDADOS', 0]); assert.match(r.erro, /ainda vai ler os números de 1 post/); assert.match(r.erro, /mesmo assim/);
  await post('/api/zernio/sair', { mesmoAssim: true }); void estado;
});
test('entrou em outra conta: os que esperam os números também ficam na de antes', async t => {
  const { z, app, dados, estado, autorizar } = await subir(t), { store } = app.orquestrador, { clienteDe } = await import('../lib/servicos.mjs'); await pagina(await autorizar()); agendar(store, 'no-ar', clienteDe(dados, 'zernio').impressao, { etapa: 'aguardando-numeros' });
  z.oauth.quem = { user: { id: 'usr_2', name: 'Bia' }, workspace: { id: 'wsp_2', name: 'Bia' }, readOnly: false }; await pagina(await autorizar()); assert.equal((await estado()).videos[0].deOutraConta, true);
});

// ---- a login that is over ----
test('login morto continua pedindo pra entrar de novo, mesmo com voltas do relógio que não têm o que perguntar', async t => {
  const { z, app, estado, autorizar } = await subir(t); await pagina(await autorizar()); z.oauth.vencerAcessos(); for (const c of z.oauth.concessoes) c.revogada = true;
  app.relogio.sinalizarChaveRecusada('zernio'); await app.relogio.volta(); assert.equal((await estado()).avisos.zernio, 'reconectar'); await app.relogio.volta(); assert.equal((await estado()).avisos.zernio, 'reconectar');
  await pagina(await autorizar()); assert.equal((await estado()).avisos.zernio, null); await app.relogio.volta(); assert.equal((await estado()).avisos.zernio, null);
});
test('login que já se sabe que acabou: o aviso está lá desde a primeira leitura, sem ninguém perguntar ao Zernio', async t => {
  const { z, estado, autorizar, dados } = await subir(t); await pagina(await autorizar()); const arq = path.join(dados, 'config.json'), c = JSON.parse(fs.readFileSync(arq, 'utf8')); delete c.zernio.acesso; delete c.zernio.renovacao; fs.writeFileSync(arq, JSON.stringify(c)); const n = z.pedidos.length;
  assert.equal((await estado()).avisos.zernio, 'reconectar'); assert.equal(z.pedidos.length, n);
});
