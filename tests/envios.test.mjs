// What happens to a post after the click, through the real server and a service that takes its time, loses answers and forgets nothing: old results,
// a send that got no answer, a schedule that is gone, and what was posted by hand. Never two living posts of one content on one account, at any request.
// Every test runs twice, once for each service (`S`), against its own fake one. The ones about changing from one to the other are in entre-servicos.test.mjs.
import registrar from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { aplicar, criarCarrossel, criarFicha, envioQueSaiu, horaDoEnvio, podeDesfazerPostado, podeDizerQueNaoPostou, podeMudarData, semConfirmacao } from '../lib/ficha.mjs';
import { comoEsta, dataDe } from '../lib/calendario.mjs';
import { SERVICOS } from './fixtures/dois-servicos.mjs';
import { CRIAR, daqui, emDias, H, MIN, POSTAGEM, subirOficina, TT, YT } from './fixtures/oficina-que-envia.mjs';

let S, SUMIU, OUTRA;
const usar = servico => { S = { servico, ...SERVICOS[servico] }; SUMIU = `Esse agendamento não existe mais no ${S.nome}.`; OUTRA = `Esse agendamento é de outra conta do ${S.nome}.`; };
function test(nome, opcoes, fn = opcoes) { for (const servico of Object.keys(SERVICOS)) registrar(`${nome} [${SERVICOS[servico].nome}]`, fn === opcoes ? {} : opcoes, t => { usar(servico); return fn(t); }); }

const subir = (t, opcoes) => subirOficina(t, { servico: S.servico, ...opcoes });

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
    const s = await subir(t), quando = emDias(2); s.por(); await s.aprovar(quando); s.pfm.defeito = ({ metodo }) => (metodo === 'DELETE' ? feito : 'cai'); const r = await s.pedir('cancelar'); assert.equal(r.status, 502); assert.equal(r.erro, `Não consegui confirmar o cancelamento no ${S.nome}. A Oficina vai conferir de novo sozinha.`);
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
  const naFila = async (t, abertaHa) => { const s = await subir(t); s.app.orquestrador.abertaEm = Date.now() - abertaHa; const f = aplicar(s.por(), { tipo: 'aprovou', publicar: { contas: [TT], quando: null, servico: S.servico } }, Date.now() - 30 * MIN); s.store.salvar(f); s.app.orquestrador.acordar(); await s.quieto(); return s; };
  const aberta = await naFila(t, H); assert.equal(aberta.ficha().etapa, 'agendado', aberta.ficha().erro?.mensagem); const fechada = await naFila(t, MIN); assert.match(fechada.ficha().erro.mensagem, /foi interrompido/); assert.equal(fechada.pfm.posts.length, 0);
});

// ---------- Terceira revisão ----------
const ESPERE = 'O envio anterior ficou sem resposta. Espere uns 3 minutos antes de tentar de novo, pra não sair duas vezes.';
const so = (metodo, fim, r) => x => (x.metodo === metodo && x.caminho.split('?')[0].endsWith(fim) ? r : undefined);

test('o relógio com um conteúdo que dá erro sempre: os outros não perdem o resultado, a leitura nem a procura', { timeout: 40000 }, async t => {
  for (const [nome, defeito] of [['DELETE com 500', so('DELETE', '/sp_1', { status: 500 })], ['DELETE sem resposta', so('DELETE', '/sp_1', 'cai')], ['leitura sem resposta', so('GET', '/sp_1', 'cai')], ['leitura proibida', so('GET', '/sp_1', { status: 403 })]]) await t.test(nome, async t => {
    const s = await subir(t); s.por(); await s.aprovar(emDias(9)); s.pfm.defeito = so('DELETE', '/sp_1', 'cai'); await s.pedir('cancelar'); assert.ok(s.ficha().publicacao.cancelando); s.pfm.defeito = null;
    s.por({ criadaEm: 1 }, 'outro'); await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: null } }, 'outro'); await s.quieto();
    s.por({ criadaEm: 0, etapa: 'aguardando-numeros', publicacao: { servico: S.servico, pedido: { contas: [], quando: null }, contas: {}, postIds: [], publicadoEm: daqui(-49 * H) }, analise: { proxima: null, leituras: [] } }, 'numeros');
    s.pfm.defeito = defeito; await s.app.relogio.volta(); assert.equal(s.ficha('outro').etapa, 'aguardando-numeros'); assert.equal(s.ficha('numeros').historico.some(h => h.nota === 'ler 48h'), true); assert.equal(s.ficha().etapa, 'agendado'); assert.equal(s.app.relogio.avisos()[S.servico], null);
    s.pfm.defeito = null; await s.quieto(); assert.equal((await s.volta()).etapa, 'aprovacao-pacote');
  });
  const s = await subir(t); s.por(); await s.aprovar(emDias(9)); s.comChave('recusada'); await s.volta(); assert.equal(s.app.relogio.avisos()[S.servico], 'reconectar', 'a chave recusada de verdade continua avisando');
});

test('outra conta do Post for Me: cancelar não diz que cancelou, e o relógio não conclui nada', async t => {
  const s = await subir(t), quando = emDias(2); s.por(); await s.aprovar(quando); assert.ok(s.ficha().publicacao.chave); assert.doesNotMatch(JSON.stringify(s.ficha()), /pfm_/, 'a chave nunca fica na ficha');
  s.comChave('b'); const r = await s.pedir('cancelar'); assert.deepEqual([r.status, r.erro], [409, `${OUTRA} Cancele por lá: ${S.site}.`]); assert.equal(s.ficha().etapa, 'agendado'); assert.equal('cancelando' in s.ficha().publicacao, false);
  s.passar(Date.parse(quando) - Date.now() + 2 * H); assert.equal((await s.volta()).etapa, 'agendado', 'pode ter saído por lá');
  const n = await s.pedir('nao-saiu'); assert.deepEqual([n.status, n.etapa, n.publicacao.erro], [200, 'aprovacao-pacote', `${OUTRA} Confira na rede antes de aprovar de novo.`]); assert.ok(n.dataPlanejada);
});
test('chave nova da mesma conta, ou conteúdo de antes sem o registro da chave: vale pela conta da rede', async t => {
  for (const [nome, chave, semRegistro, vale] of [['chave nova', 'renovada', false, true], ['sem registro, mesma conta', 'a', true, true], ['sem registro, outra conta', 'b', true, false]]) await t.test(nome, async t => {
    const s = await subir(t); s.por(); await s.aprovar(emDias(2)); s.pfm.apagar('sp_1'); if (semRegistro) { const f = s.ficha(); delete f.publicacao.chave; s.store.salvar(f); } s.comChave(chave); assert.equal((await s.pedir('cancelar')).status, vale ? 200 : 409);
  });
});
test('outra conta: o cancelamento sem resposta e o envio perdido continuam em aberto, e se resolvem quando a conta volta', async t => {
  const s = await subir(t); s.por(); await s.aprovar(emDias(2)); s.pfm.defeito = so('DELETE', '/sp_1', 'cai'); await s.pedir('cancelar'); s.pfm.defeito = null; s.comChave('b'); let f = await s.volta(); assert.equal(f.etapa, 'agendado'); assert.ok(f.publicacao.cancelando); s.comChave('a'); assert.equal((await s.volta()).etapa, 'aprovacao-pacote');
  const o = await subir(t); o.por(); await o.perder(); o.comChave('b'); await o.ev('voltar-pra-aprovacao'); o.passar(10 * MIN); f = await o.volta(); assert.equal(f.envioAnterior.semResposta, true); assert.equal(o.pfm.vivos().length, 1); o.comChave('a'); f = await o.volta(); assert.equal(f.envioAnterior.semResposta, false); assert.equal(o.pfm.vivos().length, 0);
});
const ATRASA = x => (CRIAR(x) ? 'chega-depois' : undefined);
const NA_OUTRA = { id: 'spc_b_tt', plataforma: 'tiktok', usuario: '@outra' }, aprovarNaOutra = quando => ({ tipo: 'aprovou', publicar: { contas: [NA_OUTRA], quando } });
test('envio perdido numa conta, e ela aprova por outra do mesmo serviço: pergunta antes, e o de antes continua sendo procurado', async t => {
  const s = await subir(t); s.por(); await s.perder(); s.comChave('b'); await s.ev('voltar-pra-aprovacao'); let r = await s.pedir('evento', aprovarNaOutra(emDias(6))); assert.deepEqual([r.status, r.codigo], [409, undefined]); assert.match(r.erro, /Espere uns 3 minutos/); s.passar(10 * MIN);
  r = await s.pedir('evento', aprovarNaOutra(emDias(6))); assert.deepEqual([r.status, r.codigo, s.pfm.posts.length], [409, 'pode-haver-outro', 1]); assert.match(r.erro, /é outra/); assert.match(r.erro, /sai duas vezes/); assert.ok(r.erro.includes(S.site)); assert.throws(() => s.app.orquestrador.evento('post', { ...aprovarNaOutra(emDias(6)), publicar: { contas: [NA_OUTRA], quando: emDias(6), servico: S.servico, chave: 'b' } }), /Ainda não dá pra saber/);
  s.dizerSim(); r = await s.pedir('evento', aprovarNaOutra(emDias(6))); assert.equal(r.status, 200, r.erro); await s.quieto(); let f = await s.volta(); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.deepEqual([f.tardios.length, f.tardios[0].outraConta, s.pfm.vivos().length], [1, true, 2]);
  s.comChave('a'); f = await s.volta(); assert.equal('tardios' in f, false); assert.deepEqual(s.pfm.vivos().map(p => p.id), ['sp_2']); assert.equal(f.etapa, 'agendado', 'o da outra conta continua valendo');
});
test('chave ou login novo da mesma conta: aprovar não pergunta nada', async t => {
  for (const contas of [[TT], [YT]]) await t.test(contas[0].plataforma, async t => { const s = await subir(t); s.por(); await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.app.orquestrador.aoSobrarEnvio = null; s.comChave('renovada'); const f = await s.aprovar(emDias(6), contas); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.deepEqual(s.pfm.vivos().map(p => p.scheduled_at), [emDias(6)]); });
});
test('envio perdido numa conta, e "Tentar de novo" de outra: não apaga a dúvida nem manda outro', async t => {
  for (const [nome, mexer] of [['a hora passou', s => s.passar(3 * 24 * H)], ['dias à frente', s => s.passar(10 * MIN)]]) await t.test(nome, async t => {
    const s = await subir(t); s.por(); await s.perder(emDias(2)); mexer(s); s.comChave('b'); let f = await s.ev('tentar-de-novo'); assert.ok(f.erro); assert.match(f.erro.mensagem, /outra conta/); assert.equal(f.publicacao.semResposta, true); assert.equal(s.pfm.posts.length, 1);
    f = await s.ev('voltar-pra-aprovacao'); assert.equal(f.envioAnterior.semResposta, true); s.passar(10 * MIN); const r = await s.pedir('evento', aprovarNaOutra(emDias(9))); assert.deepEqual([r.status, r.codigo], [409, 'pode-haver-outro']); s.comChave('a'); f = await s.volta(); assert.equal(f.envioAnterior.semResposta, false);
  });
});
test('saiu numa conta, e ela aprova por outra: não vai outro sem ela dizer', async t => {
  const s = await subir(t); s.por(); await s.perder(emDias(1)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.passar(3 * 24 * H); assert.ok(envioQueSaiu(await s.volta())); s.comChave('b'); const r = await s.pedir('evento', aprovarNaOutra(emDias(6))); assert.equal(r.status, 409); assert.match(r.erro, /já saiu/); assert.equal(s.pfm.posts.length, 1);
});
test('perdeu numa conta e depois na outra, com o mesmo nome: cada um é procurado na sua', async t => {
  const s = await subir(t, { fim: false }); s.por(); await s.perder(emDias(3)); s.comChave('b'); await s.ev('voltar-pra-aprovacao'); s.passar(10 * MIN); await s.pedir('evento', aprovarNaOutra(emDias(6))); s.dizerSim();
  s.pfm.defeito = x => (CRIAR(x) ? 'faz-e-cai' : undefined); await s.ev('aprovou', aprovarNaOutra(emDias(6))); s.semRede(); let f = await s.ev('voltar-pra-aprovacao'); s.comRede(); assert.deepEqual([f.envioAnterior.semResposta, f.envioAnterior.contas, f.tardios.map(x => x.contas)], [true, ['spc_b_tt'], [['spc_tt']]]);
  s.passar(10 * MIN); f = await s.volta(); assert.deepEqual([f.envioAnterior.semResposta, f.tardios?.length, s.pfm.vivos().map(p => p.id)], [false, 1, ['sp_1']]); s.comChave('a'); f = await s.volta(); assert.deepEqual(['tardios' in f, s.pfm.vivos().length], [false, 0]);
});
test('perdeu nas duas contas, com o mesmo nome, e mandou mais uma vez: uma não responde pela outra', async t => {
  const s = await subir(t, { fim: false }); s.por(); await s.perder(emDias(3)); s.comChave('b'); await s.ev('voltar-pra-aprovacao'); s.passar(10 * MIN); await s.pedir('evento', aprovarNaOutra(emDias(6))); s.dizerSim();
  s.pfm.defeito = ATRASA; await s.ev('aprovou', aprovarNaOutra(emDias(6))); s.comRede(); await s.ev('voltar-pra-aprovacao'); s.passar(3 * MIN); let f = await s.ev('aprovou', aprovarNaOutra(emDias(7))); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.deepEqual(f.tardios.map(x => [x.nome, x.contas[0]]), [['post:1', 'spc_tt'], ['post:1', 'spc_b_tt']]);
  // As if the ficha had the one of the first account alone, with one of the same name late in the second.
  s.store.salvar({ ...f, tardios: [f.tardios[0]] }); s.pfm.chegar(); s.passar(10 * MIN); f = await s.volta(); assert.deepEqual(f.tardios.map(x => [x.contas[0], x.outraConta]), [['spc_tt', true]], 'o que há na segunda não resolve o da primeira'); s.comChave('a'); f = await s.volta(); assert.equal('tardios' in f, false); assert.equal(s.pfm.vivos().some(p => p.id === 'sp_1'), false);
});
test('a outra conta recusa o envio com clareza: isso não diz nada do que se perdeu na primeira', async t => {
  const s = await subir(t, { fim: false }); s.por(); await s.perder(emDias(3)); s.comChave('b'); await s.ev('voltar-pra-aprovacao'); s.passar(10 * MIN); await s.pedir('evento', aprovarNaOutra(emDias(6))); s.dizerSim(); s.pfm.defeito = x => (CRIAR(x) ? { status: 400 } : undefined); await s.ev('aprovou', aprovarNaOutra(emDias(6))); s.comRede();
  assert.equal((await s.ev('voltar-pra-aprovacao')).envioAnterior.semResposta, true); s.comChave('a'); assert.equal((await s.volta()).envioAnterior.semResposta, false); assert.equal(s.pfm.vivos().length, 0);
});

// ---- closed in the middle of a send, and by the time its turn comes again the service is another one ----
// The post was created and the Oficina closed before writing it down; it opened again, and this send waits in line.
async function fechouDepoisDeCriar(t) {
  const s = await subir(t); s.por(); let antes; const { salvar } = s.store; s.store.salvar = x => { if (x.etapa === 'publicando') antes = structuredClone(x); return salvar.call(s.store, x); }; await s.aprovar(emDias(3)); s.store.salvar = salvar; s.app.orquestrador.abrir(Date.now() + 1);
  return { ...s, seguir: async () => { s.store.salvar(antes); s.app.orquestrador.acordar(); await s.quieto(); return s.ficha(); } };
}
test('fechou depois de criar, e o serviço foi desligado antes da vez dele: ninguém diz que não há nada lá', async t => {
  const s = await fechouDepoisDeCriar(t); s.ligar({}); let f = await s.seguir(); assert.ok(f.erro); f = await s.ev('voltar-pra-aprovacao'); assert.equal(f.envioAnterior.semResposta, true); s.passar(10 * MIN); s.comChave('b'); assert.equal((await s.pedir('evento', aprovarNaOutra(emDias(6)))).codigo, 'pode-haver-outro'); s.comChave('a'); assert.equal((await s.volta()).envioAnterior.semResposta, false); assert.equal(s.pfm.vivos().length, 0);
});
test('fechou depois de criar, e ela entrou em outra conta antes da vez dele: idem, e tentar de novo não apaga a dúvida', async t => {
  const s = await fechouDepoisDeCriar(t); s.comChave('b'); let f = await s.seguir(); assert.match(f.erro.mensagem, /outra conta/); f = await s.ev('tentar-de-novo'); assert.match(f.erro.mensagem, /outra conta/); f = await s.ev('voltar-pra-aprovacao'); assert.equal(f.envioAnterior.semResposta, true); assert.equal(s.pfm.posts.length, 1); s.comChave('a'); f = await s.aprovar(emDias(6)); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.equal(s.pfm.vivos().length, 1);
});

// ---- the Oficina stops while the service is still creating the post ----
// The real server, in a process of its own, over the data folder of `s`. `parar`: how it stops.
async function oficinaDeVerdade(t, dados) {
  const PORT = await new Promise(r => { const x = net.createServer().listen(0, '127.0.0.1', () => { const { port } = x.address(); x.close(() => r(String(port))); }); });
  const filho = spawn(process.execPath, ['serve.mjs'], { stdio: 'ignore', env: { ...process.env, OFC_DATA: dados, PORT, OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([path.resolve('tests/fixtures/claude-falso.mjs')]), OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina') } }), saiu = new Promise(r => filho.on('exit', r));
  t.after(() => filho.kill('SIGKILL')); const base = `http://127.0.0.1:${PORT}`; for (let i = 0; i < 200; i++) { try { await fetch(`${base}/api/estado`); break; } catch { await new Promise(r => setTimeout(r, 50)); } }
  return { pedir: async (acao, corpo) => (await fetch(`${base}/api/videos/post/${acao}`, { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(corpo) })).json(), parar: async como => { filho.kill(como); await saiu; } };
}
test('a Oficina para enquanto o serviço cria o post, e abre de novo em seguida: fica um só', { timeout: 60000 }, async t => {
  for (const como of ['SIGKILL', 'SIGTERM']) for (const [quando, nome] of [[null, 'agora'], [emDias(4), 'marcado']]) await t.test(`${como}, ${nome}`, async t => {
    const s = await subir(t, { fim: false }); s.por(); await s.app.fechar(); let o = await oficinaDeVerdade(t, s.store.dados), noDisco = null; s.pfm.defeito = x => { if (!CRIAR(x)) return undefined; noDisco ??= s.ficha().publicacao; return 'demora'; };
    await o.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando } }); await ate(() => noDisco, 'a criação não saiu'); assert.ok(noDisco.criando?.chave, 'escrito antes de o pedido sair'); await o.parar(como); assert.equal(s.ficha().etapa, 'publicando'); s.pfm.defeito = null;
    o = await oficinaDeVerdade(t, s.store.dados); await ate(() => s.ficha().erro || s.ficha().etapa === 'agendado', 'ninguém continuou'); s.pfm.chegar(); let f = s.ficha();
    const pedido = f.publicacao.pedido.quando; assert.deepEqual([f.erro?.mensagem, s.pfm.posts.length], [ESPERE, 1]); await o.pedir('evento', { tipo: 'tentar-de-novo' }); await ate(() => s.ficha().etapa === 'agendado', 'achado pelo nome'); f = s.ficha(); assert.deepEqual([s.pfm.vivos().map(p => p.id), 'criando' in f.publicacao], [[f.publicacao.contas.spc_tt.postId], false]); if (quando) assert.deepEqual([f.publicacao.pedido.quando, s.pfm.vivos()[0].scheduled_at], [pedido, pedido]);
  });
});
test('a marca de que um envio está saindo some quando o serviço responde, e o que não chegou a sair não deixa dúvida', async t => {
  const s = await subir(t); s.por(); s.pfm.defeito = x => (CRIAR(x) ? { status: 400 } : undefined); let f = await s.aprovar(emDias(3)); assert.deepEqual([f.publicacao.criando, f.publicacao.semResposta, f.publicacao.perdido], [null, false, undefined]); s.comRede(); f = await s.ev('tentar-de-novo'); assert.equal('criando' in f.publicacao, false); await s.pedir('cancelar');
  // Approved, and closed before its turn: nothing left, so turning the service off says nothing of a post over there.
  f = aplicar(s.ficha(), { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(5), servico: S.servico, chave: 'x' } }); s.store.salvar(f); s.ligar({}); s.app.orquestrador.abrir(Date.now() + 1); s.app.orquestrador.acordar(); await s.quieto(); assert.ok(s.ficha().erro); assert.equal((await s.ev('voltar-pra-aprovacao')).envioAnterior.semResposta, false);
});
test('tentar de novo numa rede que falhou também escreve quando a criação sai', async t => {
  const s = await subir(t); s.por(); s.pfm.falharEm('sp_1', 'spc_yt', 'x'); await s.aprovar(null, [TT, YT]); await s.volta(); assert.equal('criando' in s.ficha().publicacao, false); const { criando } = aplicar(s.ficha(), { tipo: 'republicar', conta: 'spc_yt' }).publicacao; assert.equal(criando, null, 'nada saiu ainda, e isso se sabe');
  let marca; s.pfm.defeito = x => { if (CRIAR(x)) marca = s.ficha().publicacao.criando; }; await s.ev('republicar', { conta: 'spc_yt' }); assert.ok(marca?.em); assert.equal(s.ficha().etapa, 'agendado');
});
test('o post foi criado e a ficha não pôde ser salva: Tentar de novo não apaga a marca, e não sai outro', async t => {
  for (const quando of [null, emDias(4)]) await t.test(quando ? 'marcado' : 'agora', async t => {
    const s = await subir(t); s.por(); const { salvar } = s.store; let cheio = false; s.pfm.defeito = x => { if (!CRIAR(x)) return undefined; cheio = true; return 'chega-depois'; }; s.store.salvar = (...x) => { if (cheio) throw new Error('disco cheio'); return salvar.apply(s.store, x); };
    await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando } }); await s.app.orquestrador.esperarOcioso(); s.store.salvar = salvar; s.pfm.defeito = null; assert.deepEqual([s.ficha().etapa, !!s.ficha().publicacao.criando, s.ficha().erro], ['publicando', true, null]);
    let f = await s.ev('tentar-de-novo'); assert.deepEqual([f.erro?.mensagem, s.pfm.posts.length], [ESPERE, 0]); s.pfm.chegar(); f = await s.ev('tentar-de-novo'); assert.deepEqual([f.etapa, s.pfm.vivos().map(p => p.id)], ['agendado', [f.publicacao.contas.spc_tt.postId]]);
  });
});
test('ficha interrompida numa versão que não escrevia a marca: continua como dúvida', async t => {
  const s = await fechouDepoisDeCriar(t); s.ligar({}); const { salvar } = s.store; s.store.salvar = x => { s.store.salvar = salvar; const { criando, chave, ...publicacao } = x.publicacao; void criando; void chave; return salvar.call(s.store, { ...x, publicacao }); }; const f = await s.seguir(); assert.ok(f.erro); assert.equal((await s.ev('voltar-pra-aprovacao')).envioAnterior.semResposta, true);
});

// ---- whose account it is ----
test('fechou depois de criar e abriu já em outra conta, ou abriu mais uma vez nela: o envio é da conta em que foi aprovado', async t => {
  for (const vezes of [1, 2]) await t.test(`${vezes} abertura(s)`, async t => {
    const s = await fechouDepoisDeCriar(t); s.comChave('b'); for (let i = 0; i < vezes; i++) s.app.orquestrador.abrir(Date.now() + 1); let f = await s.seguir(); assert.match(f.erro.mensagem, /outra conta/); f = await s.ev('voltar-pra-aprovacao'); assert.equal(f.envioAnterior.semResposta, true); s.passar(10 * MIN); assert.equal((await s.pedir('evento', aprovarNaOutra(emDias(6)))).codigo, 'pode-haver-outro'); assert.equal(s.pfm.posts.length, 1);
  });
});
test('aprovou numa conta e entrou em outra antes de sair qualquer coisa: pede pra escolher de novo, sem dizer que pode haver outro', async t => {
  const s = await subir(t); s.por(); const f = aplicar(s.ficha(), { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(5), servico: S.servico, chave: 'da-primeira' } }); assert.equal(f.publicacao.chave, 'da-primeira'); s.store.salvar(f); s.comChave('b'); s.app.orquestrador.acordar(); await s.quieto(); assert.match(s.ficha().erro.mensagem, /outra conta/); const g = await s.ev('voltar-pra-aprovacao'); assert.equal(g.envioAnterior.semResposta, false); assert.equal((await s.pedir('evento', aprovarNaOutra(emDias(6)))).status, 200); await s.quieto();
});

// ---- the late cleaning, with another one leaving ----
test('a limpeza dos atrasados não toca no post que está sendo criado agora, com o mesmo nome', async t => {
  const s = await subir(t, { fim: false }); s.por({ tardios: [{ nome: 'post:1', em: Date.now() - H, contas: ['spc_tt'], ...(S.servico === 'zernio' && { servico: 'zernio' }) }] }); let volta = null; const { evento } = s.app.orquestrador; void evento;
  let soltar, chegou; const preso = new Promise(r => { soltar = r; }), criou = new Promise(r => { chegou = r; }), original = globalThis.fetch; t.after(() => { globalThis.fetch = original; }); globalThis.fetch = async (u, o) => { const r = await original(u, o); if (String(u).startsWith(s.pfm.base) && CRIAR({ metodo: o?.method, caminho: String(u) })) { chegou(); await preso; } return r; };
  const r = await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(5) } }); assert.equal(r.status, 200, r.erro); await criou; const antes = s.pfm.chamadas.length; volta = s.app.relogio.volta(); await volta; assert.equal(s.pfm.vivos().length, 1, 'o relógio apagou o que estava nascendo'); assert.equal(s.pfm.chamadas.length, antes, 'nem pergunta'); assert.equal(s.ficha().tardios.length, 1); soltar(); await s.quieto(); const f = await s.volta(); assert.deepEqual([f.etapa, s.pfm.vivos().length, 'tardios' in f], ['agendado', 1, false]);
});
test('a limpeza que começou antes da aprovação, e só acha o post depois de criado e antes de escrito: também não', async t => {
  for (const quando of [emDias(5), null]) await t.test(quando ? 'marcado' : 'agora', async t => {
    const s = await subir(t, { fim: false }), original = globalThis.fetch, espera = () => { let soltar, chegou; const preso = new Promise(r => { soltar = r; }), la = new Promise(r => { chegou = r; }); return { soltar, chegou, preso, la, vale: true }; }, busca = espera(), criacao = espera(); s.por({ tardios: [{ nome: 'post:1', em: Date.now() - H, contas: ['spc_tt'], ...(S.servico === 'zernio' && { servico: 'zernio' }) }] });
    t.after(() => { globalThis.fetch = original; }); globalThis.fetch = async (u, o) => { const x = { metodo: o?.method, caminho: String(u) }, nossa = x.caminho.startsWith(s.pfm.base); if (nossa && busca.vale && /external_?id=/i.test(x.caminho)) { busca.vale = false; busca.chegou(); await busca.preso; } const r = await original(u, o); if (nossa && criacao.vale && CRIAR(x)) { criacao.vale = false; criacao.chegou(); await criacao.preso; } return r; };
    const volta = s.app.relogio.volta(); await busca.la; await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando } }); await criacao.la; busca.soltar(); await volta; assert.equal(s.pfm.vivos().length, 1); assert.equal(s.ficha().envioAnterior?.saiu, undefined, 'nem diz que o de antes saiu'); criacao.soltar(); await s.quieto(); assert.equal(s.ficha().etapa, 'agendado', s.ficha().erro?.mensagem);
  });
});
test('a limpeza que começou antes da aprovação também não', async t => {
  // "Publicar agora": it is out at once, and must not be told as the late one that went out.
  const n = await subir(t, { fim: false }), tarde = { nome: 'post:1', em: Date.now() - H, contas: ['spc_tt'], ...(S.servico === 'zernio' && { servico: 'zernio' }) }; n.por({ tardios: [tarde] }); const p = prender(t, n, x => x.metodo === 'GET' && /external_?id=/i.test(x.caminho)), v = n.app.relogio.volta(); await p.noMeio; await n.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: null } }); await n.app.orquestrador.esperarOcioso(); p.soltar(); await v; await n.quieto(); assert.equal(n.ficha().envioAnterior, undefined); assert.equal(n.pfm.vivos().length, 1);
  const s = await subir(t, { fim: false }), tardio = { nome: 'post:1', em: Date.now() - H, contas: ['spc_tt'], ...(S.servico === 'zernio' && { servico: 'zernio' }) }; s.por({ tardios: [tardio] }); const { noMeio, soltar } = prender(t, s, x => x.metodo === 'GET' && /external_?id=/i.test(x.caminho)), volta = s.app.relogio.volta(); await noMeio; await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(5) } }); await s.app.orquestrador.esperarOcioso(); soltar(); await volta; await s.quieto(); assert.deepEqual([s.ficha().etapa, s.pfm.vivos().length], ['agendado', 1]);
});

test('criação que chega ainda mais tarde, depois da segunda: o relógio procura mais uma vez e apaga a que sobrou', async t => {
  for (const como of ['tentar-de-novo', 'aprovar de novo', 'aprovar de novo e cancelar']) await t.test(como, async t => {
    const s = await subir(t, { fim: false }); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(emDias(4)); s.pfm.defeito = null; s.passar(3 * MIN); if (como === 'tentar-de-novo') await s.ev(como); else { s.app.orquestrador.aoSobrarEnvio = null; await s.ev('voltar-pra-aprovacao'); await s.aprovar(emDias(6)); }
    let f = s.ficha(); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.equal(f.tardios.length, 1); const dela = f.publicacao.contas.spc_tt.postId; if (como.includes('cancelar')) await s.pedir('cancelar'); s.pfm.chegar(); f = await s.volta(); assert.deepEqual(s.pfm.vivos().map(p => p.id), como.includes('cancelar') ? [] : [dela]); assert.equal('tardios' in f, false); assert.equal(f.etapa, como.includes('cancelar') ? 'aprovacao-pacote' : 'agendado');
  });
});
test('"Publicar agora" sem resposta: tentar de novo, ou aprovar de novo, espera antes de mandar outro', { timeout: 40000 }, async t => {
  for (const [como, outra] of [['tentar-de-novo', null], ['aprovar agora', null], ['aprovar pra outro dia', emDias(5)]]) await t.test(como, async t => {
    const s = await subir(t); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(null); s.pfm.defeito = null; const mandar = async () => { if (como === 'tentar-de-novo') return s.ev(como); if (s.ficha().etapa === 'publicando') await s.ev('voltar-pra-aprovacao'); return s.aprovar(outra); };
    let f = await mandar(); assert.equal(f.erro?.mensagem, ESPERE); assert.equal(s.pfm.posts.length, 0); f = await mandar(); assert.equal(f.erro?.mensagem, ESPERE, 'e insistir não recomeça a conta'); const perda = f.publicacao.perdido?.em ?? f.envioAnterior.em; s.passar(3 * MIN); assert.ok(perda <= Date.now());
    f = await mandar(); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.equal(s.pfm.vivos().length, 1);
  });
  await t.test('ela chegou: é ela, sem esperar', async t => { const s = await subir(t); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(null); s.pfm.defeito = null; s.pfm.chegar(); const f = await s.ev('tentar-de-novo'); assert.equal(f.publicacao.contas.spc_tt.postId, 'sp_1'); assert.equal(s.pfm.posts.length, 1); });
  await t.test('marcado pra dias à frente espera igual, e depois um clique basta: fica no mesmo dia e na mesma hora', async t => {
    const s = await subir(t); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(emDias(3)); s.pfm.defeito = null; let f = await s.ev('tentar-de-novo'); assert.deepEqual([f.erro?.mensagem, f.publicacao.pedido.quando, s.pfm.posts.length], [ESPERE, emDias(3), 0]); s.passar(3 * MIN); const { quando } = s.ficha().publicacao.pedido; f = await s.ev('tentar-de-novo'); assert.deepEqual([f.etapa, f.publicacao.pedido.quando, s.pfm.vivos().map(p => p.scheduled_at)], ['agendado', quando, [quando]]);
  });
  await t.test('aprovado de novo pra outro dia: também espera, e o clique seguinte manda no dia novo', async t => {
    const s = await subir(t); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(emDias(3)); s.pfm.defeito = null; await s.ev('voltar-pra-aprovacao'); let f = await s.aprovar(emDias(6)); assert.deepEqual([f.erro?.mensagem, s.pfm.posts.length], [ESPERE, 0]); s.passar(3 * MIN); const { quando } = s.ficha().publicacao.pedido; f = await s.ev('tentar-de-novo'); assert.deepEqual([f.etapa, s.pfm.vivos().map(p => p.scheduled_at)], ['agendado', [quando]]);
  });
  await t.test('a ficha já tinha a marca de antes, com naHora: vale igual', async t => {
    for (const naHora of [true, false]) { const s = await subir(t); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(emDias(3)); s.pfm.defeito = null; const f = s.ficha(); f.publicacao.perdido.naHora = naHora; s.store.salvar(f); assert.equal((await s.ev('tentar-de-novo')).erro?.mensagem, ESPERE); await s.ev('voltar-pra-aprovacao'); assert.equal((await s.aprovar(emDias(4))).erro?.mensagem, ESPERE); s.passar(3 * MIN); assert.equal((await s.ev('tentar-de-novo')).etapa, 'agendado'); }
  });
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
  const s = await subir(t), o = s.app.orquestrador, esperando = () => { s.store.salvar(aplicar(s.por(), { tipo: 'aprovou', publicar: { contas: [TT], quando: null, servico: S.servico } }, Date.now() - 30 * MIN)); };
  o.abertaEm = Date.now() - 2 * H; o.ultimaBatida = Date.now() - 29 * MIN; esperando(); o.acordar(); await s.quieto(); assert.match(s.ficha().erro.mensagem, /foi interrompido/); assert.equal(s.pfm.posts.length, 0);
  o.abertaEm = Date.now() - 2 * H; o.ultimaBatida = Date.now() - 40_000; esperando(); o.acordar(); await s.quieto(); assert.equal(s.ficha().etapa, 'agendado', 'acordado o tempo todo: era só fila');
});

// ---------- Passada final ----------
// The next request of that kind waits in the middle: → { noMeio (it got there), soltar }.
function prender(t, s, qual) {
  let soltar, chegou, primeira = true; const preso = new Promise(r => { soltar = r; }), noMeio = new Promise(r => { chegou = r; }), original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (u, o) => { if (primeira && String(u).startsWith(s.pfm.base) && qual({ metodo: o?.method, caminho: String(u) })) { primeira = false; chegou(); await preso; } return original(u, o); }; return { noMeio, soltar };
}
const ate = async (fn, msg) => { for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 20)); } assert.fail(msg); };

// ---- 1: "Deixar como está" ----
async function cancelouSemResposta(t, { feito = 'cai', leitura = undefined, contas } = {}) {
  const s = await subir(t), quando = emDias(2); s.por(); await s.aprovar(quando, contas); let apagando = false; s.pfm.defeito = ({ metodo }) => { if (metodo !== 'DELETE') return apagando ? leitura : undefined; apagando = true; return feito; }; assert.equal((await s.pedir('cancelar')).status, 502); assert.ok(s.ficha().publicacao.cancelando); return { ...s, quando };
}
test('Deixar como está, com o post lá: o cancelamento é esquecido, e o relógio nunca o apaga', async t => {
  const s = await cancelouSemResposta(t); s.comRede(); const tentou = s.apagou(), r = await s.pedir('deixar-agendado'); assert.deepEqual([r.status, r.etapa, 'cancelando' in r.publicacao, r.publicacao.desistiu.visto], [200, 'agendado', false, true]);
  assert.equal(podeMudarData(s.ficha()), null, 'e dá pra mexer de novo'); await s.volta(); assert.ok(s.ficha().publicacao.desistiu, 'o que foi pedido ainda pode chegar lá'); s.passar(3 * MIN); const f = await s.volta(); assert.equal('desistiu' in f.publicacao, false); assert.deepEqual([f.etapa, s.apagou(), s.pfm.vivos().length], ['agendado', tentou, 1]);
});
test('Deixar como está sem internet: diz que não sabe, e o relógio só confere', async t => {
  const s = await cancelouSemResposta(t); s.semRede(); const r = await s.pedir('deixar-agendado'); assert.deepEqual([r.status, r.etapa, 'cancelando' in r.publicacao, r.publicacao.desistiu.visto], [200, 'agendado', false, false]);
  const tentou = s.apagou(); s.comRede(); const f = await s.volta(); assert.deepEqual([f.etapa, f.publicacao.desistiu.visto, s.apagou(), s.pfm.vivos().length], ['agendado', true, tentou, 1]);
});
test('Deixar como está, mas o cancelamento tinha valido, ou vale depois: volta pra aprovação e diz que não existe mais', async t => {
  await t.test('já tinha valido', async t => { const s = await cancelouSemResposta(t, { feito: 'faz-e-cai', leitura: 'cai' }); s.comRede(); const r = await s.pedir('deixar-agendado'); assert.deepEqual([r.status, r.etapa, r.publicacao.erro, r.dataPlanejada], [200, 'aprovacao-pacote', `${SUMIU} Escolha outra data.`, s.quando]); });
  await t.test('sem internet na hora', async t => { const s = await cancelouSemResposta(t, { feito: 'faz-e-cai', leitura: 'cai' }); s.semRede(); assert.equal((await s.pedir('deixar-agendado')).publicacao.desistiu.visto, false); s.comRede(); const f = await s.volta(); assert.deepEqual([f.etapa, f.publicacao.erro], ['aprovacao-pacote', `${SUMIU} Escolha outra data.`]); });
  await t.test('chegou lá depois', async t => { const s = await cancelouSemResposta(t); s.comRede(); await s.pedir('deixar-agendado'); s.pfm.apagar('sp_1'); const f = await s.volta(); assert.equal(f.etapa, 'aprovacao-pacote'); });
});
test('Deixar como está com o relógio terminando o cancelamento no meio', { timeout: 40000 }, async t => {
  await t.test('ainda lendo: não apaga mais', async t => {
    const s = await cancelouSemResposta(t); s.comRede(); const tentou = s.apagou(), { noMeio, soltar } = prender(t, s, x => x.metodo === 'GET' && x.caminho.endsWith('/sp_1')), volta = s.app.relogio.volta(); await noMeio;
    const pedido = s.pedir('deixar-agendado'); await ate(() => !s.ficha().publicacao.cancelando, 'vale na hora'); soltar(); const r = await pedido; await volta; await s.quieto(); assert.deepEqual([r.status, r.etapa, s.ficha().etapa, s.apagou(), s.pfm.vivos().length], [200, 'agendado', 'agendado', tentou, 1]);
  });
  await t.test('já apagando: a verdade é que foi cancelado', async t => {
    const s = await cancelouSemResposta(t); s.comRede(); const { noMeio, soltar } = prender(t, s, x => x.metodo === 'DELETE'), volta = s.app.relogio.volta(); await noMeio; const pedido = s.pedir('deixar-agendado'); await ate(() => !s.ficha().publicacao.cancelando, 'vale na hora'); soltar(); const r = await pedido; await volta;
    assert.deepEqual([r.status, r.etapa, r.dataPlanejada, s.pfm.vivos().length], [200, 'aprovacao-pacote', s.quando, 0]);
  });
  await t.test('o relógio terminou antes do clique', async t => { const s = await cancelouSemResposta(t); s.comRede(); await s.volta(); const r = await s.pedir('deixar-agendado'); assert.deepEqual([r.status, r.etapa], [200, 'aprovacao-pacote']); });
});
test('Deixar como está: nada por conferir não pergunta nada, outra conta não conclui, e cancelar de novo cancela', async t => {
  const s = await subir(t); s.por(); await s.aprovar(emDias(2)); const antes = s.pfm.chamadas.length, r = await s.pedir('deixar-agendado'); assert.deepEqual([r.status, r.etapa, s.pfm.chamadas.length], [200, 'agendado', antes]);
  const o = await cancelouSemResposta(t); o.comRede(); o.comChave('b'); assert.equal((await o.pedir('deixar-agendado')).publicacao.desistiu.visto, false); assert.equal((await o.volta()).etapa, 'agendado');
  const d = await cancelouSemResposta(t); d.comRede(); await d.pedir('deixar-agendado'); assert.equal((await d.pedir('cancelar')).etapa, 'aprovacao-pacote'); assert.equal(d.pfm.vivos().length, 0);
});

// ---- 2: back from "Pronto pra postar" ----
test('Voltar e mudar num vídeo aprovado pra postar na mão: volta com o dia, e depois publica; sem legenda, não', async t => {
  const s = await subir(t), dia = emDias(3); s.por({ dataPlanejada: dia }); let f = await s.ev('aprovou'); assert.equal(f.etapa, 'pronto-pra-postar'); f = await s.ev('voltar-pra-aprovacao'); assert.deepEqual([f.etapa, f.dataPlanejada], ['aprovacao-pacote', dia]); f = await s.aprovar(dia); assert.equal(f.etapa, 'agendado'); assert.equal(s.pfm.vivos().length, 1);
  s.por({ etapa: 'pronto-pra-postar', postagem: null, pular: ['postagem'] }, 'pulou'); assert.equal((await s.pedir('evento', { tipo: 'voltar-pra-aprovacao' }, 'pulou')).erro, 'Você pulou a legenda deste vídeo.');
  assert.equal((await s.pedir('evento', { tipo: 'publicar-mesmo-assim' }, 'pulou')).erro, 'Você pulou a legenda deste vídeo.');
});

// ---- 3: the creation that arrives late ----
const LIGADO = { intervaloMs: 3_600_000, conferirMs: 40 }; // the laps are an hour apart: what happens here is not of a lap
// The first creation arrives after everything; the second is found and taken out; the third is the one of the ficha (`sp_2`), and `chegar()` brings the first (`sp_3`).
const atrasar = async (s, quando = emDias(4)) => {
  s.pfm.defeito = ATRASA; await s.aprovar(quando); s.passar(3 * MIN); s.pfm.defeito = x => (CRIAR(x) ? 'faz-e-cai' : undefined); await s.ev('tentar-de-novo'); s.pfm.defeito = null; await s.ev('tentar-de-novo'); const f = s.ficha(); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.equal(f.tardios.length, 1); assert.equal(f.publicacao.contas.spc_tt.postId, 'sp_2');
};
test('criação que chega tarde: é procurada uns 2 minutos e meio depois, sem esperar a volta', { timeout: 30000 }, async t => {
  const s = await subir(t, { fim: false, relogio: LIGADO }); await s.quieto(); s.por(); await atrasar(s); s.pfm.chegar(); await new Promise(r => setTimeout(r, 200)); assert.equal(s.pfm.vivos().length, 2, 'cedo demais pra concluir'); s.passar(3 * MIN); await ate(() => s.pfm.vivos().length === 1, 'ninguém procurou'); await ate(() => !s.ficha().tardios, 'e resolve'); assert.equal(s.pfm.vivos()[0].id, s.ficha().publicacao.contas.spc_tt.postId);
});
test('criação que chega tarde, sem ninguém ter mandado outra: também sai do caminho sem esperar a volta', { timeout: 30000 }, async t => {
  const s = await subir(t, { relogio: LIGADO }); await s.quieto(); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(daqui(20 * MIN)); s.pfm.defeito = null; await s.ev('voltar-pra-aprovacao'); s.pfm.chegar(); s.passar(3 * MIN); await ate(() => !s.pfm.vivos().length, 'ninguém procurou'); await ate(() => s.ficha().envioAnterior.semResposta === false, 'e resolve');
});
test('duas criações sem resposta seguidas: achar e apagar uma não encerra o assunto enquanto a outra ainda pode chegar', async t => {
  const s = await subir(t, { fim: false }); s.por(); s.pfm.defeito = ATRASA; await s.aprovar(emDias(4)); s.pfm.defeito = x => (CRIAR(x) ? 'faz-e-cai' : undefined); await s.ev('tentar-de-novo'); s.pfm.defeito = null;
  let f = await s.ev('voltar-pra-aprovacao'); assert.equal(s.pfm.vivos().length, 0, 'a que chegou sai na hora'); assert.equal(f.envioAnterior.semResposta, true, 'e a outra ainda pode chegar');
  s.pfm.chegar(); assert.equal(s.pfm.vivos().length, 1); s.passar(3 * MIN); f = await s.volta(); assert.equal(s.pfm.vivos().length, 0, 'ninguém aprovou esse'); f = await s.volta(); assert.equal(f.envioAnterior.semResposta, false);
});
test('a conferência no meio das voltas tenta uma vez só: sem internet, espera a volta', { timeout: 30000 }, async t => {
  const s = await subir(t, { fim: false, relogio: LIGADO }); await s.quieto(); s.por(); await atrasar(s); s.pfm.chegar(); s.semRede(); const antes = s.pfm.chamadas.length; s.passar(3 * MIN); await new Promise(r => setTimeout(r, 500)); const foram = s.pfm.chamadas.length - antes; assert.ok(foram >= 1 && foram <= 2, `${foram}`); s.comRede(); await s.volta(); assert.equal(s.pfm.vivos().length, 1);
});
test('ao abrir a Oficina, o que pode ter chegado tarde é visto antes de tudo', async t => {
  const s = await subir(t, { fim: false }); s.por(); await atrasar(s); s.pfm.chegar(); s.passar(3 * MIN); const antes = s.pfm.chamadas.length; await s.volta(); const [primeira] = s.pfm.chamadas.slice(antes); assert.match(primeira.caminho, /external_?id=/i); assert.equal(s.pfm.vivos().length, 1);
});
test('o que chegou tarde já saiu: fica escrito e dito, com as redes, e se depois a rede recusa, some', async t => {
  const s = await subir(t, { fim: false }); s.por(); await atrasar(s, emDias(4)); s.pfm.chegar(); s.pfm.mudarPost('sp_3', { scheduled_at: daqui(-MIN) }); s.pfm.segurar('sp_3', 'spc_tt'); s.passar(3 * MIN); const antes = s.apagou(); let f = await s.volta();
  assert.deepEqual(f.envioAnterior.saiu.redes, [{ plataforma: 'tiktok', usuario: '@teste' }]); assert.equal(f.etapa, 'agendado'); assert.equal(envioQueSaiu(f), null, 'o de agora continua agendado'); assert.equal(f.tardios.length, 1, 'ainda pode ser recusado'); assert.equal(s.apagou(), antes);
  s.pfm.soltar('sp_3', 'spc_tt'); s.pfm.falharEm('sp_3', 'spc_tt', 'x'); f = await s.volta(); assert.equal('envioAnterior' in f, false); assert.equal('tardios' in f, false);
});
test('o que chegou tarde saiu e o de agora foi cancelado: aprovar outro só depois de dizer que quer mesmo assim', async t => {
  const s = await subir(t, { fim: false }); s.por(); await atrasar(s); s.pfm.chegar(); s.pfm.mudarPost('sp_3', { scheduled_at: daqui(-MIN) }); s.passar(3 * MIN); await s.volta(); await s.pedir('cancelar'); let f = s.ficha(); assert.equal(f.etapa, 'aprovacao-pacote'); assert.ok(envioQueSaiu(f)); assert.equal(s.pfm.vivos().length, 1);
  const r = await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: null } }); assert.equal(r.status, 409); assert.match(r.erro, /já saiu/); assert.equal(s.pfm.vivos().length, 1, 'com a tela velha, não sai outro');
  f = await s.ev('ja-saiu'); assert.equal(f.etapa, 'aguardando-numeros'); assert.equal(f.publicacao.contas.spc_tt.postId, 'sp_3');
});

// ---- 4: "Não saiu", but it is on the air ----
async function saiuSozinho(t, { contas = [TT, YT], fim, antes = () => {} } = {}) { const s = await subir(t, { fim }), quando = emDias(2); s.por(); await s.perder(quando, contas); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(3 * 24 * H); s.comRede(); await antes(s); await s.volta(); return s; }
test('o envio anterior saiu: o cartão diz que está no ar, no dia em que saiu, e não que não saiu', async t => {
  const s = await saiuSozinho(t, { contas: [YT] }), f = s.ficha(), { cor, texto } = comoEsta(f); assert.ok(f.publicacao.erro); assert.deepEqual([cor, texto], ['no-ar', 'No ar (envio anterior)']); assert.deepEqual(dataDe(f), { em: f.envioAnterior.saiu.em, de: 'publicado' }); assert.match(podeMudarData(f), /já saiu/);
  assert.equal(comoEsta({ ...f, etapa: 'pronto-pra-postar', dataPlanejada: daqui(-H) }).texto, 'No ar (envio anterior)', 'e não "Hora de postar"');
});
test('Já saiu do envio anterior: vai pros números como um post normal, com os links', async t => {
  for (const etapa of ['aprovacao-pacote', 'pronto-pra-postar']) await t.test(etapa, async t => {
    const s = await saiuSozinho(t, { antes: s => s.pfm.falharEm('sp_1', 'spc_tt', 'recusou') }), { saiu } = s.ficha().envioAnterior; s.store.salvar({ ...s.ficha(), etapa, ...(etapa === 'pronto-pra-postar' && { publicacao: null, tentativasPublicacao: 0 }) }); let f = await s.ev('ja-saiu');
    assert.equal(f.etapa, 'aguardando-numeros'); assert.deepEqual(s.status(f), { spc_tt: 'falhou', spc_yt: 'publicado' }); assert.match(f.publicacao.contas.spc_yt.link, /^https:/); assert.equal(f.publicacao.publicadoEm, saiu.em); assert.deepEqual(dataDe(f), { em: saiu.em, de: 'publicado' }); assert.equal('envioAnterior' in f, false); assert.equal(f.dataPlanejada, null); assert.equal(f.publicacao.tentativas, 1);
    f = await s.ev('republicar', { conta: 'spc_tt', agora: true }); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.equal(f.publicacao.contas.spc_tt.postId, 'sp_2', 'a que falhou pode ser tentada, com outro nome'); assert.deepEqual(s.pfm.vivos().map(p => p.external_id), ['post:1', 'post:2']);
  });
});
test('Já saiu com o serviço ainda sem dizer: espera o resultado, e o relógio leva pros números', async t => {
  const s = await subir(t); s.por(); s.pfm.segurar('sp_1', 'spc_yt'); await s.perder(null, [YT]); let f = await s.ev('voltar-pra-aprovacao'); assert.ok(envioQueSaiu(f)); f = await s.ev('ja-saiu'); assert.equal(f.etapa, 'agendado'); s.pfm.soltar('sp_1', 'spc_yt'); f = await s.volta(); assert.equal(f.etapa, 'aguardando-numeros'); assert.ok(f.publicacao.contas.spc_yt.link);
});
test('Publicar mesmo assim: só então sai outro, com outro nome', async t => {
  for (const etapa of ['aprovacao-pacote', 'pronto-pra-postar']) await t.test(etapa, async t => {
    const s = await saiuSozinho(t, { fim: false, contas: [YT] }); s.store.salvar({ ...s.ficha(), etapa }); let f = await s.ev('publicar-mesmo-assim'); assert.equal(f.etapa, 'aprovacao-pacote'); assert.equal(envioQueSaiu(f), null); assert.ok(f.envioAnterior.saiu, 'e a tela ainda diz o que saiu'); assert.equal(s.pfm.posts.length, 1, 'só a pergunta não publica'); assert.equal(comoEsta(f).texto, 'Escolher legenda');
    const dia = emDias(6); f = await s.aprovar(dia, [YT]); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); assert.deepEqual(s.pfm.posts.map(p => p.external_id), ['post:1', 'post:2']); assert.equal(f.publicacao.contas.spc_yt.postId, 'sp_2'); await s.volta(); assert.equal(s.pfm.vivos().length, 2); assert.equal(s.ficha().etapa, 'agendado');
  });
});
test('o relógio descobre, entre os dois cliques, que a rede recusou: Já saiu diz isso, e Publicar mesmo assim segue', async t => {
  const recusou = async t => { const s = await subir(t); s.por(); s.pfm.segurar('sp_1', 'spc_yt'); await s.perder(null, [YT]); await s.ev('voltar-pra-aprovacao'); assert.ok(envioQueSaiu(s.ficha())); s.pfm.soltar('sp_1', 'spc_yt'); s.pfm.falharEm('sp_1', 'spc_yt', 'x'); await s.volta(); assert.equal(envioQueSaiu(s.ficha()), null); return s; };
  const a = await recusou(t), r = await a.pedir('evento', { tipo: 'ja-saiu' }); assert.equal(r.status, 409); assert.match(r.erro, /não saiu/); assert.equal(a.ficha().etapa, 'aprovacao-pacote'); const b = await recusou(t); assert.equal((await b.ev('publicar-mesmo-assim')).etapa, 'aprovacao-pacote');
});

// ---- 5: Post for Me with a 500, or in English ----
test('erro 500 do Post for Me: diz que é ele, em enviar, Mudar data e Onde postar', async t => {
  const INSTAVEL = `O ${S.nome} está instável agora. Tente de novo daqui a pouco.`, s = await subir(t), { base } = s; s.por(); s.pfm.defeito = () => ({ status: 500, corpo: { message: 'Internal server error' } }); let f = await s.aprovar(emDias(2)); assert.equal(f.erro.mensagem, INSTAVEL);
  const onde = await fetch(`${base}/api/redes`); assert.deepEqual([onde.status, (await onde.json()).erro], [502, INSTAVEL]); s.comRede(); f = await s.ev('tentar-de-novo'); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); s.pfm.defeito = () => ({ status: 503, corpo: { message: 'overloaded' } }); assert.equal((await s.pedir('data', { em: emDias(5) })).erro, INSTAVEL);
});
test('recusa em inglês chega dizendo quem falou, e nunca como erro da IA', async t => {
  const s = await subir(t); s.por(); for (const m of ['Rate limit exceeded', 'Invalid api key format', 'The caption is not valid']) { s.pfm.defeito = x => (CRIAR(x) ? { status: 422, corpo: { message: m } } : undefined); const f = await s.aprovar(emDias(2)); assert.equal(f.erro.mensagem, `A rede recusou: ${m}`); await s.ev('voltar-pra-aprovacao'); }
  s.comRede(); await s.aprovar(emDias(2)); s.pfm.defeito = ({ metodo }) => (['PUT', 'PATCH'].includes(metodo) ? { status: 400, corpo: { error: ['Bad Request'] } } : undefined); assert.equal((await s.pedir('data', { em: emDias(5) })).erro, 'A rede recusou: Bad Request');
});

// ---- 7: held by the service for good ----
test('post que o serviço segura há mais de 24 horas: volta pra aprovação só depois da pergunta', async t => {
  const cedo = await semResposta(t, { depois: 23 * H }); let r = await cedo.pedir('nao-saiu', { mesmoAssim: true }); assert.deepEqual([r.status, r.codigo], [409, undefined]); assert.match(r.erro, /ainda está saindo/); assert.equal(cedo.ficha().etapa, 'agendado');
  const vivosDepois = S.servico === 'zernio' ? 2 : 1; // Zernio never takes back one that is already going out
  for (const [nome, defeito, vivos] of [['sai do caminho', null, vivosDepois], ['nem isso deixa', { status: 409 }, 2]]) await t.test(nome, async t => {
    const s = await semResposta(t, { depois: 25 * H }); const era = s.pfm.dobras.length; void era; r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.codigo, s.ficha().etapa, s.apagou()], [409, 'ainda-guarda', 'agendado', 0]);
    if (defeito) s.pfm.defeito = ({ metodo }) => (metodo === 'DELETE' ? defeito : undefined); r = await s.pedir('nao-saiu', { mesmoAssim: true }); assert.deepEqual([r.status, r.etapa], [200, 'aprovacao-pacote']); assert.ok(r.publicacao.erro); assert.ok(r.dataPlanejada); s.comRede();
    await s.aprovar(emDias(4)); assert.equal(s.ficha().etapa, 'agendado'); assert.equal(s.pfm.vivos().length, vivos); if (vivos === 2) { assert.ok(s.pfm.dobras.length, 'foi ela quem quis'); s.pfm.dobras.length = 0; }
  });
});
test('o resultado chega entre a pergunta e a resposta dela: vale o que o serviço disse', async t => {
  const s = await semResposta(t, { depois: 25 * H }); assert.equal((await s.pedir('nao-saiu')).codigo, 'ainda-guarda'); s.pfm.soltar('sp_1', 'spc_tt'); let r = await s.pedir('nao-saiu', { mesmoAssim: true }); assert.deepEqual([r.status, r.etapa, s.apagou()], [200, 'aguardando-numeros', 0]);
  const o = await semResposta(t, { depois: 25 * H }); await o.pedir('nao-saiu'); o.pfm.soltar('sp_1', 'spc_tt'); await o.volta(); r = await o.pedir('nao-saiu', { mesmoAssim: true }); assert.deepEqual([r.status, r.etapa], [200, 'aguardando-numeros'], 'e quando foi o relógio que viu');
});
test('Não saiu com outra rede no ar: ela continua no ar, e só a que faltava pode ser tentada', async t => {
  const s = await semResposta(t, { contas: [TT, YT] }); s.pfm.soltar('sp_1', 'spc_yt'); await s.volta(); s.pfm.soltar('sp_1', 'spc_tt'); s.pfm.falharEm('sp_1', 'spc_tt', 'x'); const r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.etapa, s.status()], [200, 'aguardando-numeros', { spc_tt: 'falhou', spc_yt: 'publicado' }]);
});

// ---- another account, in the middle of a change of date ----
test('data nova mandada sem resposta, e ela entra em outra conta: a data de antes não é confirmada, e a certa aparece quando a conta volta', async t => {
  const s = await subir(t), quando = emDias(2), nova = emDias(5), MUDAR = ({ metodo }) => ['PUT', 'PATCH'].includes(metodo); s.por(); await s.aprovar(quando); let mandou = false; s.pfm.defeito = x => { if (MUDAR(x)) { mandou = true; return 'faz-e-cai'; } return mandou ? 'cai' : undefined; };
  assert.equal((await s.pedir('data', { em: nova })).status, 502); s.comRede(); assert.equal(s.pfm.vivos()[0].scheduled_at, nova); s.comChave('b'); const f = s.ficha(); f.publicacao.conferirData -= 10 * MIN; s.store.salvar(f); await s.volta(); assert.ok(s.ficha().publicacao.conferirData, 'ninguém sabe'); assert.equal(s.ficha().publicacao.pedido.quando, quando);
  const r = await s.pedir('data', { em: emDias(7) }); assert.equal(r.status, 409); assert.ok(r.erro.startsWith(OUTRA), r.erro); s.passar(3 * 24 * H - 2 * H); s.passar(3 * H + 20 * MIN); if (semConfirmacao(s.ficha())) { const n = await s.pedir('nao-saiu'); assert.equal(n.status, 409); assert.ok(n.erro.startsWith(OUTRA), n.erro); assert.equal(s.ficha().etapa, 'agendado', 'lá ele ainda está marcado pra outro dia'); } else assert.fail('era pra estar sem confirmação');
  s.comChave('a'); const g = await s.volta(); assert.equal('conferirData' in g.publicacao, false); assert.equal(g.publicacao.pedido.quando, s.pfm.vivos()[0].scheduled_at); assert.equal(g.etapa, 'agendado');
});
test('marcado como postado na mão: volta pra aprovação a qualquer hora, também o que é da 0.11.0', async t => {
  const s = await subir(t), feito = async (mais = {}) => { s.por({ etapa: 'pronto-pra-postar', dataPlanejada: null, ...mais }); return s.ev('postado'); }, dia = daqui(-H);
  let f = await feito({ dataPlanejada: dia }); assert.equal(podeDizerQueNaoPostou(f), true); f = await s.ev('nao-postei'); assert.deepEqual([f.etapa, f.dataPlanejada, f.historico.some(h => h.nota === 'postado')], ['aprovacao-pacote', dia, false]); assert.equal((await s.pedir('evento', { tipo: 'nao-postei' })).status, 409);
  f = await feito(); delete f.antesDePostado; s.store.salvar(f); assert.equal(podeDizerQueNaoPostou(s.ficha()), true, 'a 0.11.0 pode não ter guardado o dia'); assert.equal((await s.ev('nao-postei')).etapa, 'aprovacao-pacote');
  f = await feito({ pular: ['postagem'] }); assert.equal((await s.ev('nao-postei')).etapa, 'pronto-pra-postar', 'sem legenda não tem aprovação');
  for (const nao of [{ versaoDe: 'v0', historico: [...f.historico, { em: 1, etapa: 'concluido', nota: 'versão guardada' }] }, { publicacao: { contas: { a: { status: 'manual' } } } }, { etapa: 'aguardando-numeros' }]) assert.equal(podeDizerQueNaoPostou({ ...f, ...nao }), false);
});
test('sem internet na hora de publicar: diz se o post foi', async t => {
  const s = await subir(t); s.por(); s.semRede(); let f = await s.aprovar(emDias(2)); assert.match(f.erro.mensagem, /^Não consegui falar com o (Zernio|Post for Me), e o post não foi\. Confira a internet e tente de novo\.$/);
  s.por(); s.pfm.defeito = x => (CRIAR(x) ? 'faz-e-cai' : undefined); f = await s.aprovar(emDias(2)); assert.match(f.erro.mensagem, /ainda não dá pra saber se o post foi.*Espere uns 3 minutos/, 'a primeira mensagem já diz pra esperar'); s.semRede(); f = await s.ev('tentar-de-novo'); assert.match(f.erro.mensagem, /ainda não dá pra saber se o post foi/, 'o de antes pode ter ido'); s.comRede();
});
test('o serviço cai no meio da criação (5xx): também diz pra esperar, e a segunda mensagem não contradiz', async t => {
  const s = await subir(t); s.por(); s.pfm.defeito = x => (CRIAR(x) ? { status: 500 } : undefined); let f = await s.aprovar(emDias(2)); assert.match(f.erro.mensagem, /ainda não dá pra saber se o post foi.*Espere uns 3 minutos/); s.pfm.defeito = null; f = await s.ev('tentar-de-novo'); assert.match(f.erro.mensagem, /3 minutos/);
});
test('o post foi criado e só a ficha não gravou: fica como um envio sem resposta, e voltar não esquece dele', async t => {
  const s = await subir(t); s.por(); const { store } = s, salvar = store.salvar.bind(store); let falhou = 0; store.salvar = (f, ...r) => { if (f.etapa === 'agendado' && !falhou++) throw new Error('EBUSY: o arquivo está preso'); return salvar(f, ...r); };
  let f = await s.aprovar(emDias(2)); assert.equal(falhou, 1); assert.ok(f.erro); assert.equal(s.pfm.vivos().length, 1); assert.deepEqual([f.publicacao.semResposta, !!f.publicacao.perdido, f.publicacao.criando], [true, true, null]);
  s.semRede(); f = await s.ev('voltar-pra-aprovacao'); assert.equal(f.envioAnterior.semResposta, true, 'outro serviço vai perguntar antes'); s.comRede();
});
