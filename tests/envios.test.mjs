// What happens to a post after the click, through the real server and a Post for Me that takes its time, loses answers and forgets nothing: old results,
// a send that got no answer, a schedule that is gone, and what was posted by hand. Never two living posts of one content on one account, at any request.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarServidor } from '../serve.mjs';
import { loadConfig } from '../config.mjs';
import { aplicar, criarCarrossel, criarFicha, horaDoEnvio, podeDesfazerPostado, podeMudarData, semConfirmacao } from '../lib/ficha.mjs';
import { dataDe } from '../lib/calendario.mjs';
import { CHAVE_DE_OUTRA_CONTA, CHAVE_PFM, CHAVE_RENOVADA, iniciarPostForMeFalso } from './fixtures/postforme-falso.mjs';

const MIN = 60_000, H = 60 * MIN, TT = { id: 'spc_tt', plataforma: 'tiktok', usuario: '@teste' }, YT = { id: 'spc_yt', plataforma: 'youtube', usuario: 'Teste' };
const emDias = (d, h = 18) => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), x.getDate() + d, h).toISOString(); }, daqui = ms => new Date(Date.now() + ms).toISOString();
const POSTAGEM = { opcoes: [{ numero: 1, angulo: '', titulo: 'T', legenda: 'Oi', hashtags: [], recusada: false }], escolhida: 0, titulo: 'T', legenda: 'Oi', hashtags: [], horario: emDias(1), motivoHorario: '' };
const SUMIU = 'Esse agendamento não existe mais no Post for Me.', CRIAR = ({ metodo, caminho }) => metodo === 'POST' && caminho === '/v1/social-posts';

async function subir(t, { modo, fim = true } = {}) {
  const pfm = await iniciarPostForMeFalso({ modo }), antes = process.env.OFC_POSTFORME_URL; process.env.OFC_POSTFORME_URL = pfm.base;
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-envios-')), config = loadConfig({ OFC_DATA: dados, PORT: '0', OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([path.resolve('tests/fixtures/claude-falso.mjs')]), OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina') });
  fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ postForMe: CHAVE_PFM }));
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false }), { store } = app.orquestrador;
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); app.iniciar();
  t.after(async () => { await app.fechar(); await pfm.fechar(); if (antes === undefined) delete process.env.OFC_POSTFORME_URL; else process.env.OFC_POSTFORME_URL = antes; fs.rmSync(dados, { recursive: true, force: true }); if (fim) assert.deepEqual(pfm.dobras, [], 'dois vivos ao mesmo tempo'); });
  const base = `http://127.0.0.1:${app.server.address().port}`, id = 'post', ficha = (qual = id) => store.carregar(qual);
  const pedir = async (acao, corpo = {}, qual = id) => { const r = await fetch(`${base}/api/videos/${qual}/${acao}`, { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(corpo) }); return { status: r.status, ...(await r.json()) }; };
  const quieto = async () => { await app.orquestrador.esperarOcioso(); await app.relogio.ocioso(); }, volta = async () => { await app.relogio.volta(); await quieto(); return ficha(); };
  const ev = async (tipo, mais = {}) => { const r = await pedir('evento', { tipo, ...mais }); assert.equal(r.status, 200, r.erro); await quieto(); return ficha(); };
  const por = (extra = {}, qual = id) => { fs.mkdirSync(path.join(store.pasta(qual), 'edit'), { recursive: true }); fs.writeFileSync(path.join(store.pasta(qual), 'edit', 'final.mp4'), 'mp4'); fs.writeFileSync(path.join(store.pasta(qual), 'bruto.mp4'), 'x'); return store.salvar({ ...criarFicha({ id: qual, porta: 'bruto', bruto: 'bruto.mp4', tema: 'T' }), etapa: 'aprovacao-pacote', postagem: POSTAGEM, ...extra }); };
  // Time goes by for everybody: what is written on the ficha and what the service has are that much older.
  const passar = ms => {
    const f = ficha(), p = f.publicacao, antes = iso => (iso ? new Date(Date.parse(iso) - ms).toISOString() : iso);
    for (const h of f.historico) h.em -= ms; f.dataPlanejada = antes(f.dataPlanejada); if (f.erro) f.erro.em -= ms; if (f.envioAnterior?.em) f.envioAnterior.em -= ms; for (const x of f.tardios || []) x.em -= ms;
    if (p) { p.pedido.quando = antes(p.pedido.quando); for (const k of ['cancelando', 'conferirData']) if (p[k]) p[k] -= ms; if (p.perdido) p.perdido.em -= ms; }
    store.salvar(f); for (const x of pfm.vivos()) if (x.scheduled_at) pfm.mudarPost(x.id, { scheduled_at: antes(x.scheduled_at) }); return f;
  };
  const aprovar = (quando, contas = [TT]) => ev('aprovou', { publicar: { contas, quando } }), status = (f = ficha()) => Object.fromEntries(Object.entries(f.publicacao.contas).map(([k, c]) => [k, c.status])), apagou = () => pfm.chamadas.filter(c => c.metodo === 'DELETE').length;
  // The send that was done and whose answer never came.
  const perder = async (quando = emDias(2), contas = [TT]) => { pfm.defeito = x => (CRIAR(x) ? 'faz-e-cai' : undefined); const f = await aprovar(quando, contas); assert.ok(f.erro); pfm.defeito = null; return f; };
  const semRede = () => { pfm.defeito = () => 'cai'; }, comRede = () => { pfm.defeito = null; };
  const comChave = postForMe => fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ postForMe }));
  return { comChave, app, pfm, store, id, ficha, pedir, ev, por, passar, aprovar, perder, semRede, comRede, status, apagou, quieto, volta };
}

// ---- 1: old results ----
test('resultado velho de um post não derruba a rede que já está em outro, e nada sai três vezes', async t => {
  for (const modo of ['ok', 'filtro-ignorado']) await t.test(modo, async t => {
    const s = await subir(t, { modo }); s.por(); s.pfm.falharEm('sp_1', 'spc_yt', 'Video too short'); s.pfm.segurar('sp_1', 'spc_tt'); s.pfm.segurar('sp_2', 'spc_yt');
    await s.aprovar(null, [TT, YT]); let f = await s.volta(); assert.deepEqual(s.status(f), { spc_tt: 'esperando', spc_yt: 'falhou' }); assert.equal(f.etapa, 'agendado');
    f = await s.ev('republicar', { conta: 'spc_yt' }); assert.equal(f.publicacao.contas.spc_yt.postId, 'sp_2'); f = await s.volta(); assert.deepEqual(s.status(f), { spc_tt: 'esperando', spc_yt: 'esperando' }, 'o "falhou" é do post de antes');
    s.pfm.soltar('sp_1', 'spc_tt'); s.pfm.soltar('sp_2', 'spc_yt'); f = await s.volta(); assert.deepEqual(s.status(f), { spc_tt: 'publicado', spc_yt: 'publicado' }); assert.equal(f.etapa, 'aguardando-numeros'); assert.equal(s.pfm.posts.length, 2);
  });
});

// ---- 2: the send without an answer ----
test('envio sem resposta: ao voltar pra aprovação, o que ficou agendado lá é apagado na hora', async t => {
  const s = await subir(t); s.por(); await s.perder(); assert.equal(s.pfm.vivos().length, 1); const f = await s.ev('voltar-pra-aprovacao'); assert.equal(s.pfm.vivos().length, 0); assert.equal(f.envioAnterior.semResposta, false); assert.equal('saiu' in f.envioAnterior, false);
});
test('envio sem resposta e sem internet: cada caminho procura de novo, e nenhum espera por isso', { timeout: 60000 }, async t => {
  const carrossel = { ...criarCarrossel({ id: 'post', tema: 'S' }), etapa: 'aprovacao-pacote', postagem: POSTAGEM };
  const CAMINHOS = { 'mudar o dia': s => s.pedir('data', { em: emDias(9) }), 'aprovar na mão': s => s.pedir('evento', { tipo: 'aprovou' }), 'pedir outra legenda': s => s.pedir('evento', { tipo: 'escolheu-legenda', opcao: 0 }), 'Editar de novo': s => s.pedir('editar-de-novo', { modo: 'ajuste', texto: 'x' }),
    'recusar o carrossel': s => s.pedir('evento', { tipo: 'recusou-carrossel' }) };
  for (const [nome, fazer] of Object.entries(CAMINHOS)) await t.test(nome, async t => {
    const s = await subir(t); s.por(); await s.perder(); s.semRede(); let f = await s.ev('voltar-pra-aprovacao'); assert.equal(f.envioAnterior.semResposta, true); assert.equal(s.pfm.vivos().length, 1);
    if (nome.includes('carrossel')) s.store.salvar({ ...f, ...carrossel, envioAnterior: f.envioAnterior, publicacao: f.publicacao });
    // The service hangs: the click is answered all the same.
    s.comRede(); let soltar; const preso = new Promise(r => { soltar = r; }), original = globalThis.fetch; globalThis.fetch = async (u, o) => { if (String(u).startsWith(s.pfm.base)) await preso; return original(u, o); }; t.after(() => { globalThis.fetch = original; });
    const r = await fazer(s); assert.equal(r.status, 200, r.erro); assert.equal(s.pfm.vivos().length, 1); soltar(); await s.app.relogio.ocioso(); assert.equal(s.pfm.vivos().length, 0); f = s.ficha(); assert.equal(f.envioAnterior.semResposta, false);
  });
});
test('envio sem resposta: sem ninguém mexer, o relógio procura e apaga, em qualquer etapa', async t => {
  for (const etapa of ['aprovacao-pacote', 'pronto-pra-postar', 'concluido', 'cancelado', 'editando']) await t.test(etapa, async t => {
    const s = await subir(t); s.por(); await s.perder(); s.semRede(); const f = await s.ev('voltar-pra-aprovacao'); s.store.salvar({ ...f, etapa, ...(etapa === 'editando' && { erro: { sala: 'edicao', mensagem: 'x', em: 1 } }) }); assert.equal((await s.volta()).envioAnterior.semResposta, true);
    s.comRede(); const g = await s.volta(); assert.equal(s.pfm.vivos().length, 0); assert.equal(g.envioAnterior.semResposta, false); assert.equal(g.etapa, etapa);
  });
});
test('envio sem resposta que saiu no dia antigo: fica anotado, com o dia e as redes, e aprovar de novo não manda outro', async t => {
  const s = await subir(t), quando = emDias(2); s.por(); await s.perder(quando, [TT, YT]); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(3 * 24 * H); s.comRede(); s.pfm.falharEm('sp_1', 'spc_yt', 'x'); const f = await s.volta();
  assert.deepEqual(f.envioAnterior.saiu, { em: new Date(Date.parse(quando) - 3 * 24 * H).toISOString(), redes: [{ plataforma: 'tiktok', usuario: '@teste' }] }); assert.equal(f.envioAnterior.semResposta, false); assert.equal(s.apagou(), 0);
  await s.aprovar(emDias(6)); assert.equal(s.pfm.posts.length, 1); assert.equal(s.ficha().publicacao.contas.spc_tt.postId, 'sp_1'); assert.equal('envioAnterior' in s.ficha(), false);
});
test('envio sem resposta que nenhuma rede aceitou: não saiu, e não se diz que saiu', async t => {
  const s = await subir(t); s.por(); await s.perder(null); s.pfm.falharEm('sp_1', 'spc_tt', 'x'); const f = await s.ev('voltar-pra-aprovacao'); assert.equal(f.envioAnterior.semResposta, false); assert.equal('saiu' in f.envioAnterior, false);
});
test('envio sem resposta que está saindo: diz que saiu, e continua olhando até as redes responderem', async t => {
  const s = await subir(t); s.por(); s.pfm.segurar('sp_1', 'spc_tt'); await s.perder(null); let f = await s.ev('voltar-pra-aprovacao'); assert.ok(f.envioAnterior.saiu); assert.equal(f.envioAnterior.semResposta, true);
  s.pfm.soltar('sp_1', 'spc_tt'); s.pfm.falharEm('sp_1', 'spc_tt', 'x'); f = await s.volta(); assert.equal(f.envioAnterior.semResposta, false); assert.equal('saiu' in f.envioAnterior, false, 'no fim, não saiu');
});
test('envio sem resposta a 2 minutos ou menos de sair: não se apaga, espera e anota', async t => {
  const s = await subir(t); s.por(); await s.perder(); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.pfm.mudarPost('sp_1', { scheduled_at: daqui(MIN) }); let f = await s.volta(); assert.equal(f.envioAnterior.semResposta, true); assert.equal(s.apagou(), 0);
  s.pfm.mudarPost('sp_1', { scheduled_at: daqui(-MIN) }); f = await s.volta(); assert.ok(f.envioAnterior.saiu); assert.equal(s.apagou(), 0);
});
test('envio sem resposta que ainda não apareceu lá: só se dá por resolvido um tempo depois', async t => {
  const s = await subir(t); s.por(); s.pfm.defeito = x => (CRIAR(x) ? 'cai' : undefined); await s.aprovar(emDias(2)); s.comRede(); let f = await s.ev('voltar-pra-aprovacao'); assert.equal(f.envioAnterior.semResposta, true, 'ele ainda pode chegar'); s.passar(3 * MIN); f = await s.volta(); assert.equal(f.envioAnterior.semResposta, false);
});
test('aprovar enquanto o envio antigo ainda é procurado: fica um só, no dia novo', { timeout: 30000 }, async t => {
  for (const onde of ['GET', 'DELETE']) await t.test(onde, async t => {
    const s = await subir(t); s.por(); await s.perder(); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede();
    let soltar, chegou; const preso = new Promise(r => { soltar = r; }), noMeio = new Promise(r => { chegou = r; }), original = globalThis.fetch; let primeira = true;
    globalThis.fetch = async (u, o) => { if (primeira && String(u).startsWith(s.pfm.base) && o.method === onde) { primeira = false; chegou(); await preso; } return original(u, o); }; t.after(() => { globalThis.fetch = original; });
    const varrendo = s.app.relogio.volta(); await noMeio; const r = await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(6) } }); assert.equal(r.status, 200, r.erro); await s.app.orquestrador.esperarOcioso(); soltar(); await varrendo; await s.quieto();
    assert.deepEqual(s.pfm.vivos().map(p => p.scheduled_at), [emDias(6)]); const f = s.ficha(); assert.equal(f.etapa, 'agendado'); assert.equal(f.publicacao.contas.spc_tt.postId, s.pfm.vivos()[0].id); assert.equal('envioAnterior' in f, false);
  });
});

// ---- 3: the schedule that is gone ----
test('cancelar com a resposta perdida: lê de novo antes de responder', async t => {
  const s = await subir(t), quando = emDias(2); s.por(); await s.aprovar(quando); s.pfm.defeito = ({ metodo }) => (metodo === 'DELETE' ? 'faz-e-cai' : undefined); const r = await s.pedir('cancelar'); assert.deepEqual([r.status, r.etapa, r.dataPlanejada], [200, 'aprovacao-pacote', quando]);
  assert.equal((await s.pedir('data', { em: null })).dataPlanejada, null, 'e o dia pode ser tirado');
});
test('cancelar sem resposta nenhuma: diz que não sabe, fica escrito, e o relógio termina', async t => {
  for (const [nome, feito] of [['foi apagado lá', 'faz-e-cai'], ['não foi', 'cai']]) await t.test(nome, async t => {
    const s = await subir(t), quando = emDias(2); s.por(); await s.aprovar(quando); s.pfm.defeito = ({ metodo }) => (metodo === 'DELETE' ? feito : 'cai'); const r = await s.pedir('cancelar'); assert.equal(r.status, 502); assert.equal(r.erro, 'Não consegui confirmar o cancelamento no Post for Me. A Oficina vai conferir de novo sozinha.');
    let f = s.ficha(); assert.equal(f.etapa, 'agendado'); assert.ok(f.publicacao.cancelando); assert.match(podeMudarData(f), /ainda está sendo conferido/); assert.equal((await s.pedir('data', { em: emDias(5) })).status, 409);
    s.semRede(); assert.equal((await s.volta()).etapa, 'agendado'); s.comRede(); f = await s.volta(); assert.deepEqual([f.etapa, f.dataPlanejada, f.publicacao, s.pfm.vivos().length], ['aprovacao-pacote', quando, null, 0]);
  });
});
test('cancelar que não chegou lá a tempo: o post saiu, e a ficha diz isso', async t => {
  const s = await subir(t); s.por(); await s.aprovar(emDias(2)); s.pfm.defeito = ({ metodo }) => (metodo === 'DELETE' ? 'cai' : undefined); assert.equal((await s.pedir('cancelar')).status, 502); s.passar(3 * 24 * H); s.comRede(); const f = await s.volta(); assert.equal(f.etapa, 'aguardando-numeros'); assert.equal('cancelando' in f.publicacao, false);
});
test('cancelar recusado com clareza: nada fica por conferir', async t => {
  const s = await subir(t); s.por(); await s.aprovar(emDias(2)); s.pfm.defeito = ({ metodo }) => (metodo === 'DELETE' ? { status: 409, corpo: { message: 'nope' } } : undefined); assert.equal((await s.pedir('cancelar')).status, 502); assert.equal('cancelando' in s.ficha().publicacao, false); assert.equal(s.ficha().etapa, 'agendado');
});
test('agendamento que não existe mais: 15 minutos depois da hora, volta pra aprovação com o dia guardado', async t => {
  const s = await subir(t), quando = emDias(2), falta = Date.parse(quando) - Date.now(); s.por(); await s.aprovar(quando); s.pfm.apagar('sp_1'); s.passar(falta + 10 * MIN); assert.equal((await s.volta()).etapa, 'agendado', 'ainda pode ser só demora');
  s.passar(6 * MIN); const hora = s.ficha().publicacao.pedido.quando, f = await s.volta(); assert.deepEqual([f.etapa, f.publicacao.erro, f.dataPlanejada], ['aprovacao-pacote', `${SUMIU} Escolha outra data.`, hora]); assert.deepEqual(s.status(f), { spc_tt: 'falhou' });
  await s.aprovar(emDias(4)); assert.equal(s.pfm.vivos().length, 1); assert.equal(s.ficha().etapa, 'agendado');
});
test('agendamento atrasado que ainda está lá, ou sem internet pra ler: continua como está', async t => {
  const s = await subir(t); s.por(); await s.aprovar(emDias(2)); s.pfm.segurar('sp_1', 'spc_tt'); s.passar(3 * 24 * H); assert.equal((await s.volta()).etapa, 'agendado'); s.pfm.apagar('sp_1'); s.pfm.defeito = ({ caminho }) => (caminho.endsWith('/sp_1') ? { status: 500 } : undefined); assert.equal((await s.volta()).etapa, 'agendado');
});
test('uma rede saiu e o post da outra sumiu: só ela fica em falha', async t => {
  const s = await subir(t); s.por(); s.pfm.falharEm('sp_1', 'spc_yt', 'x'); await s.aprovar(null, [TT, YT]); await s.volta(); s.pfm.segurar('sp_2', 'spc_yt'); await s.ev('republicar', { conta: 'spc_yt', agora: true }); assert.equal(s.ficha().etapa, 'agendado'); s.pfm.apagar('sp_2'); s.passar(20 * MIN); const f = await s.volta();
  assert.equal(f.etapa, 'aguardando-numeros'); assert.deepEqual(s.status(f), { spc_tt: 'publicado', spc_yt: 'falhou' }); assert.equal(f.publicacao.contas.spc_yt.erro, SUMIU);
});

// ---- 4: every approval is a new one ----
test('vindo da 0.9.0, com envio perdido e "Editar de novo", sem marca nenhuma: aprovar troca o que ficou lá', async t => {
  const s = await subir(t); s.por(); await s.perder(); const { envioAnterior, ...f } = s.store.carregar('post'); void envioAnterior; s.store.salvar({ ...f, etapa: 'aprovacao-pacote', erro: null, publicacao: null, tentativasPublicacao: 0 }); await s.aprovar(emDias(6)); assert.deepEqual(s.pfm.vivos().map(p => p.scheduled_at), [emDias(6)]); assert.equal(s.ficha().etapa, 'agendado');
});
test('fechar entre criar e gravar: ao reabrir, um só', async t => {
  for (const [nome, quando] of [['dias à frente', emDias(3)], ['na hora', null], ['quase na hora', daqui(100_000)]]) await t.test(nome, async t => {
    const s = await subir(t); s.por(); const antes = await (async () => { let f; const { salvar } = s.store; s.store.salvar = x => { if (x.etapa === 'publicando') f = structuredClone(x); return salvar.call(s.store, x); }; await s.aprovar(quando); s.store.salvar = salvar; return f; })();
    s.store.salvar(antes); s.app.orquestrador.acordar(); await s.quieto(); const f = s.ficha(); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.equal(s.pfm.vivos().length, 1); assert.equal(f.publicacao.contas.spc_tt.postId, s.pfm.vivos()[0].id);
  });
});

// ---- 5: skipped, with a day ----
test('pular a Postagem com dia marcado: para em pronto pra postar, com o dia; sem dia, termina como antes', async t => {
  for (const [dia, etapa] of [[emDias(3), 'pronto-pra-postar'], [null, 'concluido']]) await t.test(etapa, async t => {
    const s = await subir(t); s.por({ etapa: 'postagem', postagem: null, erro: { sala: 'postagem', mensagem: 'x', em: 1 }, dataPlanejada: dia }); let f = await s.ev('pular', { sala: 'postagem' }); assert.equal(f.etapa, etapa); assert.equal(f.dataPlanejada, dia); if (!dia) return;
    assert.equal(f.postagem, null); f = await s.ev('postado'); assert.equal(f.etapa, 'concluido');
  });
  const pulado = { ...criarFicha({ id: 'v', porta: 'bruto', bruto: 'b.mp4', pular: ['postagem'] }), etapa: 'exportando' }; assert.equal(aplicar({ ...pulado, dataPlanejada: emDias(1) }, { tipo: 'concluiu' }).etapa, 'pronto-pra-postar', 'pulada antes de exportar'); assert.equal(aplicar(pulado, { tipo: 'concluiu' }).etapa, 'concluido');
});

// ---- 7: by hand ----
test('rede postada na mão não entra no erro quando a outra falha, e continua registrada depois de aprovar de novo', async t => {
  const s = await subir(t); s.por(); s.pfm.falharEm('sp_1', 'spc_tt', 'TikTok recusou'); s.pfm.segurar('sp_1', 'spc_yt'); await s.aprovar(null, [TT, YT]); await s.volta(); let f = await s.ev('postar-na-mao', { conta: 'spc_tt' }); assert.equal(f.publicacao.contas.spc_tt.erro, null);
  s.pfm.soltar('sp_1', 'spc_yt'); s.pfm.falharEm('sp_1', 'spc_yt', 'YouTube recusou'); f = await s.volta(); assert.equal(f.etapa, 'aprovacao-pacote'); assert.match(f.publicacao.erro, /YouTube recusou/); assert.doesNotMatch(f.publicacao.erro, /TikTok/); assert.deepEqual(s.status(f), { spc_tt: 'manual', spc_yt: 'falhou' });
  f = await s.perder(emDias(2), [YT]); assert.equal(f.publicacao.contas.spc_tt.status, 'manual'); f = await s.ev('voltar-pra-aprovacao'); assert.equal(f.etapa, 'aprovacao-pacote'); f = await s.aprovar(null, [YT]); f = await s.volta(); assert.deepEqual(s.status(f), { spc_tt: 'manual', spc_yt: 'publicado' });
});
test('a última que faltava também foi postada na mão: terminou, sem erro', () => {
  let f = aplicar({ ...criarFicha({ id: 'v', porta: 'bruto', bruto: 'b.mp4' }), etapa: 'aprovacao-pacote', postagem: POSTAGEM, dataPlanejada: emDias(1) }, { tipo: 'aprovou', publicar: { contas: [TT, YT], quando: null } });
  for (const c of Object.values(f.publicacao.contas)) Object.assign(c, { status: 'falhou', erro: 'x', postId: 'sp_1' }); f.etapa = 'agendado'; f = aplicar(f, { tipo: 'postar-na-mao', conta: 'spc_tt' });
  assert.equal(f.etapa, 'aprovacao-pacote', 'com uma ainda em falha, volta pra aprovação'); f.etapa = 'agendado'; f.publicacao.erro = null; f = aplicar(f, { tipo: 'postar-na-mao', conta: 'spc_yt' }); assert.deepEqual([f.etapa, f.dataPlanejada, f.publicacao.erro], ['concluido', null, null]); assert.equal(dataDe(f).de, 'publicado');
});

// ---- 10: without confirmation ----
async function semResposta(t, mais = {}) { const s = await subir(t), quando = emDias(2); s.por(); await s.aprovar(quando, mais.contas); s.pfm.segurar('sp_1', 'spc_tt'); s.pfm.segurar('sp_1', 'spc_yt'); s.passar(Date.parse(quando) - Date.now() + (mais.depois ?? 2 * H)); return s; }
test('sem confirmação: só depois de 1 hora da hora marcada, ou de ter sido mandado', async t => {
  const s = await semResposta(t, { depois: 50 * MIN }); assert.equal(semConfirmacao(s.ficha(), Date.now()), false); assert.equal((await s.pedir('evento', { tipo: 'ja-saiu' })).erro, 'Esse post ainda pode sair sozinho. Espere mais um pouco.'); assert.equal((await s.pedir('nao-saiu')).status, 409); s.passar(15 * MIN); assert.equal(semConfirmacao(s.ficha(), Date.now()), true);
  const f = s.ficha(); f.historico.push({ em: Date.now(), etapa: 'agendado', nota: 'enviado' }); assert.equal(semConfirmacao(f, Date.now()), false, 'uma rede mandada de novo agora'); assert.ok(horaDoEnvio(f) > Date.now() - MIN); assert.equal(semConfirmacao({ ...f, etapa: 'aguardando-numeros' }, Date.now()), false);
});
test('Já saiu: as redes que esperavam ficam como postadas, no dia e na hora marcados', async t => {
  const s = await semResposta(t, { contas: [TT, YT] }), hora = s.ficha().publicacao.pedido.quando, f = await s.ev('ja-saiu'); assert.equal(f.etapa, 'concluido'); assert.deepEqual(s.status(f), { spc_tt: 'manual', spc_yt: 'manual' }); assert.deepEqual(dataDe(f), { em: hora, de: 'publicado' }); assert.equal(f.dataPlanejada, null); assert.equal(podeDesfazerPostado(f), false);
});
test('Já saiu com uma rede no ar segue pros números; com uma que falhou, volta só com o erro dela', async t => {
  const s = await semResposta(t, { contas: [TT, YT] }); s.pfm.soltar('sp_1', 'spc_yt'); await s.volta(); let f = await s.ev('ja-saiu'); assert.equal(f.etapa, 'aguardando-numeros'); assert.deepEqual(s.status(f), { spc_tt: 'manual', spc_yt: 'publicado' });
  const o = await semResposta(t, { contas: [TT, YT] }); o.pfm.soltar('sp_1', 'spc_yt'); o.pfm.falharEm('sp_1', 'spc_yt', 'recusou'); await o.volta(); f = await o.ev('ja-saiu'); assert.equal(f.etapa, 'aprovacao-pacote'); assert.match(f.publicacao.erro, /recusou$/); assert.deepEqual(o.status(f), { spc_tt: 'manual', spc_yt: 'falhou' });
});
test('Voltar pra aprovação sem confirmação: só quando o serviço diz que o post não está vivo', async t => {
  const s = await semResposta(t); s.semRede(); let r = await s.pedir('nao-saiu'); assert.equal(r.status, 502); assert.match(r.erro, /não dá pra saber se esse post saiu/); assert.equal(s.ficha().etapa, 'agendado');
  s.comRede(); r = await s.pedir('nao-saiu'); assert.equal(r.status, 409); assert.match(r.erro, /ainda está saindo.*Já saiu/); assert.equal(s.ficha().etapa, 'agendado'); s.pfm.apagar('sp_1'); r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.etapa, r.publicacao.erro], [200, 'aprovacao-pacote', `${SUMIU} Escolha outra data.`]); assert.ok(r.dataPlanejada);
});
test('Voltar pra aprovação de um post que o serviço nunca mandou: ele é apagado antes', async t => {
  const s = await semResposta(t); s.pfm.mudarPost('sp_1', { status: 'scheduled' }); s.pfm.defeito = ({ metodo }) => (metodo === 'DELETE' ? 'cai' : undefined); assert.equal((await s.pedir('nao-saiu')).status, 502); assert.equal(s.ficha().etapa, 'agendado');
  s.comRede(); const r = await s.pedir('nao-saiu'); assert.equal(r.etapa, 'aprovacao-pacote'); assert.equal(s.pfm.vivos().length, 0);
});
test('Voltar pra aprovação e o serviço conta que saiu, ou que a rede recusou', async t => {
  const s = await semResposta(t); s.pfm.soltar('sp_1', 'spc_tt'); let r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.etapa], [200, 'aguardando-numeros']);
  const o = await semResposta(t); o.pfm.soltar('sp_1', 'spc_tt'); o.pfm.falharEm('sp_1', 'spc_tt', 'recusou'); r = await o.pedir('nao-saiu'); assert.equal(r.etapa, 'aprovacao-pacote'); assert.match(r.publicacao.erro, /recusou/);
});

// ---- 17 and 21: undoing ----
test('desfazer uma troca de dia: volta pro de antes, mesmo que ele já tenha passado', async t => {
  const s = await subir(t); s.por({ dataPlanejada: emDias(-3) }); await s.pedir('data', { em: emDias(4) }); assert.equal((await s.pedir('data', { em: emDias(-3) })).status, 400); const r = await s.pedir('data', { em: emDias(-3), desfazer: true }); assert.deepEqual([r.status, r.dataPlanejada], [200, emDias(-3)]); assert.equal((await s.pedir('data', { em: 'ontem', desfazer: true })).status, 400);
  assert.equal((await s.pedir('data', { em: null, desfazer: true })).dataPlanejada, null);
});
test('desfazer num agendado passa pelo serviço, com as mesmas recusas', async t => {
  const s = await subir(t), quando = emDias(2); s.por(); await s.aprovar(quando); await s.pedir('data', { em: emDias(5) }); assert.equal(s.pfm.vivos()[0].scheduled_at, emDias(5)); assert.equal((await s.pedir('data', { em: quando, desfazer: true })).status, 200); assert.equal(s.pfm.vivos()[0].scheduled_at, quando); assert.equal(s.ficha().publicacao.pedido.quando, quando);
  const r = await s.pedir('data', { em: daqui(-H), desfazer: true }); assert.equal(r.status, 409); assert.match(r.erro, /daqui pra frente/); assert.deepEqual(s.pfm.publicadosNaHora, []);
});
test('Já postei: fica no dia marcado até 24 horas depois da hora, senão na hora do clique, e dá pra desfazer', async t => {
  const s = await subir(t), feito = async dia => { s.por({ etapa: 'pronto-pra-postar', dataPlanejada: dia }); return s.ev('postado'); }, perto = f => Math.abs(Date.parse(dataDe(f).em) - Date.now()) < 5000;
  let f = await feito(daqui(-20 * H)); assert.ok(Math.abs(Date.parse(dataDe(f).em) - (Date.now() - 20 * H)) < 5000); assert.ok(perto(await feito(daqui(-25 * H)))); assert.ok(perto(await feito(daqui(5 * H))), 'postou antes da hora'); assert.ok(perto(await feito(null)));
  const dia = daqui(-H); f = await feito(dia); assert.equal(podeDesfazerPostado(f), true); f = await s.ev('desfazer-postado'); assert.deepEqual([f.etapa, f.dataPlanejada], ['pronto-pra-postar', dia]); assert.equal(f.historico.some(h => h.nota === 'postado'), false, 'pra conta do mês e pro calendário, não foi postado'); assert.equal((await s.pedir('evento', { tipo: 'desfazer-postado' })).erro, 'Não dá mais pra desfazer.');
  f = await s.ev('postado'); assert.equal(dataDe(f).em, dia); assert.equal((await s.pedir('evento', { tipo: 'desfazer-postado' })).status, 200);
});

// ---- 24: waiting in line ----
test('"Publicar agora" que esperou na fila com a Oficina aberta sai; com a Oficina fechada no meio, não', async t => {
  const naFila = async (t, abertaHa) => { const s = await subir(t); s.app.orquestrador.abertaEm = Date.now() - abertaHa; const f = aplicar(s.por(), { tipo: 'aprovou', publicar: { contas: [TT], quando: null } }, Date.now() - 30 * MIN); s.store.salvar(f); s.app.orquestrador.acordar(); await s.quieto(); return s; };
  const aberta = await naFila(t, H); assert.equal(aberta.ficha().etapa, 'agendado', aberta.ficha().erro?.mensagem); const fechada = await naFila(t, MIN); assert.match(fechada.ficha().erro.mensagem, /foi interrompido/); assert.equal(fechada.pfm.posts.length, 0);
});

// ---------- Terceira revisão ----------
const OUTRA = 'Esse agendamento é de outra conta do Post for Me.', ESPERE = 'O envio anterior ficou sem resposta. Espere uns 3 minutos antes de tentar de novo, pra não sair duas vezes.';
const so = (metodo, fim, r) => x => (x.metodo === metodo && x.caminho.split('?')[0].endsWith(fim) ? r : undefined);

test('o relógio com um conteúdo que dá erro sempre: os outros não perdem o resultado, a leitura nem a procura', { timeout: 40000 }, async t => {
  for (const [nome, defeito] of [['DELETE com 500', so('DELETE', '/sp_1', { status: 500 })], ['DELETE sem resposta', so('DELETE', '/sp_1', 'cai')], ['leitura sem resposta', so('GET', '/sp_1', 'cai')], ['leitura proibida', so('GET', '/sp_1', { status: 403 })]]) await t.test(nome, async t => {
    const s = await subir(t); s.por(); await s.aprovar(emDias(9)); s.pfm.defeito = so('DELETE', '/sp_1', 'cai'); await s.pedir('cancelar'); assert.ok(s.ficha().publicacao.cancelando); s.pfm.defeito = null;
    s.por({ criadaEm: 1 }, 'outro'); await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: null } }, 'outro'); await s.quieto();
    s.por({ criadaEm: 0, etapa: 'aguardando-numeros', publicacao: { pedido: { contas: [], quando: null }, contas: {}, postIds: [], publicadoEm: daqui(-49 * H) }, analise: { proxima: null, leituras: [] } }, 'numeros');
    s.pfm.defeito = defeito; await s.app.relogio.volta(); assert.equal(s.ficha('outro').etapa, 'aguardando-numeros'); assert.equal(s.ficha('numeros').historico.some(h => h.nota === 'ler 48h'), true); assert.equal(s.ficha().etapa, 'agendado'); assert.equal(s.app.relogio.avisos().postForMe, null);
    s.pfm.defeito = null; await s.quieto(); assert.equal((await s.volta()).etapa, 'aprovacao-pacote');
  });
  const s = await subir(t); s.por(); await s.aprovar(emDias(9)); s.comChave('pfm_chave_recusada_000'); await s.volta(); assert.equal(s.app.relogio.avisos().postForMe, 'reconectar', 'a chave recusada de verdade continua avisando');
});

test('outra conta do Post for Me: cancelar não diz que cancelou, e o relógio não conclui nada', async t => {
  const s = await subir(t), quando = emDias(2); s.por(); await s.aprovar(quando); assert.ok(s.ficha().publicacao.chave); assert.doesNotMatch(JSON.stringify(s.ficha()), /pfm_/, 'a chave nunca fica na ficha');
  s.comChave(CHAVE_DE_OUTRA_CONTA); const r = await s.pedir('cancelar'); assert.deepEqual([r.status, r.erro], [409, `${OUTRA} Cancele por lá: app.postforme.dev.`]); assert.equal(s.ficha().etapa, 'agendado'); assert.equal('cancelando' in s.ficha().publicacao, false);
  s.passar(Date.parse(quando) - Date.now() + 2 * H); assert.equal((await s.volta()).etapa, 'agendado', 'pode ter saído por lá');
  const n = await s.pedir('nao-saiu'); assert.deepEqual([n.status, n.etapa, n.publicacao.erro], [200, 'aprovacao-pacote', `${OUTRA} Confira na rede antes de aprovar de novo.`]); assert.ok(n.dataPlanejada);
});
test('chave nova da mesma conta, ou conteúdo de antes sem o registro da chave: vale pela conta da rede', async t => {
  for (const [nome, chave, semRegistro, vale] of [['chave nova', CHAVE_RENOVADA, false, true], ['sem registro, mesma conta', CHAVE_PFM, true, true], ['sem registro, outra conta', CHAVE_DE_OUTRA_CONTA, true, false]]) await t.test(nome, async t => {
    const s = await subir(t); s.por(); await s.aprovar(emDias(2)); s.pfm.apagar('sp_1'); if (semRegistro) { const f = s.ficha(); delete f.publicacao.chave; s.store.salvar(f); } s.comChave(chave); assert.equal((await s.pedir('cancelar')).status, vale ? 200 : 409);
  });
});
test('outra conta: o cancelamento sem resposta e o envio perdido continuam em aberto, e se resolvem quando a conta volta', async t => {
  const s = await subir(t); s.por(); await s.aprovar(emDias(2)); s.pfm.defeito = so('DELETE', '/sp_1', 'cai'); await s.pedir('cancelar'); s.pfm.defeito = null; s.comChave(CHAVE_DE_OUTRA_CONTA); let f = await s.volta(); assert.equal(f.etapa, 'agendado'); assert.ok(f.publicacao.cancelando); s.comChave(CHAVE_PFM); assert.equal((await s.volta()).etapa, 'aprovacao-pacote');
  const o = await subir(t); o.por(); await o.perder(); o.comChave(CHAVE_DE_OUTRA_CONTA); await o.ev('voltar-pra-aprovacao'); o.passar(10 * MIN); f = await o.volta(); assert.equal(f.envioAnterior.semResposta, true); assert.equal(o.pfm.vivos().length, 1); o.comChave(CHAVE_PFM); f = await o.volta(); assert.equal(f.envioAnterior.semResposta, false); assert.equal(o.pfm.vivos().length, 0);
});
test('outra conta: aprovar nela não esquece o envio perdido na de antes', async t => {
  const s = await subir(t); s.por(); await s.perder(); s.comChave(CHAVE_DE_OUTRA_CONTA); await s.ev('voltar-pra-aprovacao'); s.passar(10 * MIN); await s.aprovar(emDias(6), [{ id: 'spc_b_tt', plataforma: 'tiktok', usuario: '@outra' }]); let f = await s.volta(); assert.equal(f.etapa, 'agendado'); assert.equal(f.tardios.length, 1); assert.equal(f.tardios[0].outraConta, true); assert.equal(s.pfm.vivos().length, 2);
  s.comChave(CHAVE_PFM); f = await s.volta(); assert.equal('tardios' in f, false); assert.deepEqual(s.pfm.vivos().map(p => p.id), ['sp_2']); assert.equal(f.etapa, 'agendado', 'o da outra conta continua valendo');
});

const ATRASA = x => (CRIAR(x) ? 'chega-depois' : undefined);
test('criação que chega depois da segunda: o relógio procura mais uma vez e apaga a que sobrou', async t => {
  for (const como of ['tentar-de-novo', 'aprovar de novo', 'aprovar de novo e cancelar']) await t.test(como, async t => {
    const s = await subir(t, { fim: false }); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(emDias(4)); s.pfm.defeito = null; if (como === 'tentar-de-novo') await s.ev(como); else { await s.ev('voltar-pra-aprovacao'); await s.aprovar(emDias(6)); }
    let f = s.ficha(); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.equal(f.tardios.length, 1); const dela = f.publicacao.contas.spc_tt.postId; if (como.includes('cancelar')) await s.pedir('cancelar'); s.pfm.chegar(); await s.volta(); assert.equal(s.ficha().tardios.length, 1, 'cedo demais pra concluir');
    s.passar(3 * MIN); f = await s.volta(); assert.deepEqual(s.pfm.vivos().map(p => p.id), como.includes('cancelar') ? [] : [dela]); assert.equal('tardios' in f, false); assert.equal(f.etapa, como.includes('cancelar') ? 'aprovacao-pacote' : 'agendado');
  });
});
test('"Publicar agora" sem resposta: tentar de novo, ou aprovar de novo, espera antes de mandar outro', { timeout: 40000 }, async t => {
  for (const [como, outra] of [['tentar-de-novo', null], ['aprovar agora', null], ['aprovar pra outro dia', emDias(5)]]) await t.test(como, async t => {
    const s = await subir(t); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(null); s.pfm.defeito = null; const mandar = async () => { if (como === 'tentar-de-novo') return s.ev(como); if (s.ficha().etapa === 'publicando') await s.ev('voltar-pra-aprovacao'); return s.aprovar(outra); };
    let f = await mandar(); assert.equal(f.erro?.mensagem, ESPERE); assert.equal(s.pfm.posts.length, 0); f = await mandar(); assert.equal(f.erro?.mensagem, ESPERE, 'e insistir não recomeça a conta'); const perda = f.publicacao.perdido?.em ?? f.envioAnterior.em; s.passar(3 * MIN); assert.ok(perda <= Date.now());
    f = await mandar(); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.equal(s.pfm.vivos().length, 1);
  });
  await t.test('ela chegou: é ela, sem esperar', async t => { const s = await subir(t); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(null); s.pfm.defeito = null; s.pfm.chegar(); const f = await s.ev('tentar-de-novo'); assert.equal(f.publicacao.contas.spc_tt.postId, 'sp_1'); assert.equal(s.pfm.posts.length, 1); });
  await t.test('marcado pra dias à frente não espera', async t => { const s = await subir(t); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(emDias(3)); s.pfm.defeito = null; assert.equal((await s.ev('tentar-de-novo')).etapa, 'agendado'); });
  await t.test('recusado com clareza logo depois de um sem resposta: ainda não se sabe', async t => { const s = await subir(t); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(emDias(3)); s.pfm.defeito = x => (CRIAR(x) ? { status: 400 } : undefined); await s.ev('tentar-de-novo'); s.pfm.defeito = null; const f = await s.ev('voltar-pra-aprovacao'); assert.equal(f.envioAnterior.semResposta, true); s.pfm.chegar(); await s.volta(); assert.equal(s.pfm.vivos().length, 0); });
});

test('procura antiga que termina depois de outro envio se perder: não apaga a marca do novo', async t => {
  const s = await subir(t); s.por(); await s.perder(); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.passar(10 * MIN);
  let soltar, chegou; const preso = new Promise(r => { soltar = r; }), noMeio = new Promise(r => { chegou = r; }), original = globalThis.fetch; let primeira = true;
  globalThis.fetch = async (u, o) => { const r = await original(u, o); if (primeira && o.method === 'DELETE') { primeira = false; chegou(); await preso; } return r; }; t.after(() => { globalThis.fetch = original; });
  const velha = s.app.relogio.volta(); await noMeio; s.app.orquestrador.aoSobrarEnvio = null; const ev = async (tipo, mais = {}) => { const r = await s.pedir('evento', { tipo, ...mais }); assert.equal(r.status, 200, r.erro); await s.app.orquestrador.esperarOcioso(); };
  s.pfm.defeito = x => (CRIAR(x) ? 'faz-e-cai' : undefined); await ev('aprovou', { publicar: { contas: [TT], quando: emDias(3) } }); s.comRede(); await ev('voltar-pra-aprovacao'); soltar(); await velha; assert.equal(s.ficha().envioAnterior.semResposta, true); assert.equal(s.pfm.vivos().length, 1); await s.volta(); assert.equal(s.pfm.vivos().length, 0);
});

test('"Editar de novo" depois de um envio perdido que saiu: a versão nova é publicada, e a guardada diz o que saiu', { timeout: 40000 }, async t => {
  for (const quando of ['antes', 'depois', 'nunca']) await t.test(`descoberto ${quando} de editar`, async t => {
    const s = await subir(t, { fim: false }); s.por(); await s.perder(null); if (quando !== 'antes') s.semRede(); await s.ev('voltar-pra-aprovacao'); assert.equal(!!s.ficha().envioAnterior.saiu, quando === 'antes');
    if (quando === 'nunca') s.app.orquestrador.aoSobrarEnvio = null; const r = await s.pedir('editar-de-novo', { modo: 'ajuste', texto: 'x' }); assert.equal(r.status, 200, r.erro); await s.app.orquestrador.esperarOcioso(); s.comRede(); if (quando !== 'nunca') await s.volta(); s.passar(5 * MIN);
    const guardada = s.store.listar().find(f => f.versaoDe === 'post'); if (quando === 'antes') { assert.ok(guardada.envioAnterior.saiu); assert.equal('envioAnterior' in s.ficha(), false); } else if (quando === 'depois') assert.ok(s.ficha().envioAnterior.saiu);
    s.store.salvar({ ...s.ficha(), etapa: 'aprovacao-pacote', erro: null, postagem: POSTAGEM }); fs.writeFileSync(path.join(s.store.pasta('post'), 'edit', 'final.mp4'), 'nova'); const f = await s.aprovar(emDias(5)); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.equal(s.pfm.posts.length, 2, 'a versão nova saiu do lugar'); assert.equal(f.publicacao.contas.spc_tt.postId, 'sp_2'); assert.equal(f.publicacao.pedido.quando, emDias(5));
  });
  await t.test('o que estava agendado sai do caminho', async t => {
    const s = await subir(t); s.por(); await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.app.orquestrador.aoSobrarEnvio = null; await s.pedir('editar-de-novo', { modo: 'ajuste', texto: 'x' }); await s.quieto(); s.comRede();
    s.store.salvar({ ...s.ficha(), etapa: 'aprovacao-pacote', erro: null, postagem: POSTAGEM }); fs.writeFileSync(path.join(s.store.pasta('post'), 'edit', 'final.mp4'), 'nova'); await s.aprovar(emDias(5)); assert.deepEqual(s.pfm.vivos().map(p => p.scheduled_at), [emDias(5)]);
  });
});

test('Voltar pra aprovação com a data por conferir: pergunta a data antes', async t => {
  const s = await semResposta(t); s.app.orquestrador.evento('post', { tipo: 'remarcou', em: s.ficha().publicacao.pedido.quando, conferir: 1 }); s.pfm.mudarPost('sp_1', { scheduled_at: emDias(5) }); // the move had been done
  const r = await s.pedir('nao-saiu'); assert.equal(r.status, 409); assert.match(r.erro, /ainda pode sair sozinho/); assert.equal(s.apagou(), 0); assert.equal(s.ficha().publicacao.pedido.quando, emDias(5));
});

test('o computador dormiu: conta como fechado pro "Publicar agora" que ficou esperando', async t => {
  const s = await subir(t), o = s.app.orquestrador, esperando = () => { s.store.salvar(aplicar(s.por(), { tipo: 'aprovou', publicar: { contas: [TT], quando: null } }, Date.now() - 30 * MIN)); };
  o.abertaEm = Date.now() - 2 * H; o.ultimaBatida = Date.now() - 29 * MIN; esperando(); o.acordar(); await s.quieto(); assert.match(s.ficha().erro.mensagem, /foi interrompido/); assert.equal(s.pfm.posts.length, 0);
  o.abertaEm = Date.now() - 2 * H; o.ultimaBatida = Date.now() - 40_000; esperando(); o.acordar(); await s.quieto(); assert.equal(s.ficha().etapa, 'agendado', 'acordado o tempo todo: era só fila');
});
