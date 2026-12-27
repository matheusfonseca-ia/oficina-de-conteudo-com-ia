// Two accounts of Zernio, what is only true there (held networks, YouTube going up early, a bill to settle, signing out).
// Through the real server. Never the same post twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { envioQueSaiu, jaNoYoutube, MARGEM_YOUTUBE_MS, podeCancelar, podeMudarData } from '../lib/ficha.mjs';
import { CRIAR, daqui, DE_B, emDias, FB, H, IG, MIN, subirOficina, TT, YT } from './fixtures/oficina-que-envia.mjs';

const depoisDe = (quando, horas) => Date.parse(quando) - Date.now() + horas * H; // `emDias` is always at 18:00: how far it is depends on when the tests run
const APROVAR = { tipo: 'aprovou', publicar: { contas: [DE_B], quando: emDias(6) } }; // by the account 'b'
const perdidoNaA = async (t, mais = {}) => { const s = await subirOficina(t, mais); s.por(); await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.passar(10 * MIN); s.app.orquestrador.aoSobrarEnvio = null; s.ligar('b'); return s; };

// ---- a send lost in one account, and the approval by the other (the question and the yes: envios.test.mjs) ----
test('o que se perdeu na conta de antes já saiu: não sai outro por esta, e Já saiu vale do mesmo jeito', async t => {
  const s = await subirOficina(t); s.por(); await s.perder(emDias(1)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.passar(3 * 24 * H); await s.volta(); assert.ok(envioQueSaiu(s.ficha())); s.ligar('b');
  for (const clique of [1, 2]) { const r = await s.pedir('evento', APROVAR); assert.equal(r.status, 409, `clique ${clique}`); assert.match(r.erro, /já saiu\. Veja o aviso/); } assert.equal(s.zernio.posts.length, 1);
  const f = await s.ev('ja-saiu'); assert.deepEqual([f.publicacao.servico, f.publicacao.contas.spc_tt.postId, f.etapa], ['zernio', 'sp_1', 'aguardando-numeros']);
});
test('ela sabe que saiu pela conta de antes e quer outro: vai por esta, com outro nome', async t => {
  const s = await subirOficina(t, { fim: false }); s.por(); await s.perder(emDias(1)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.passar(3 * 24 * H); await s.volta(); s.ligar('b'); await s.ev('publicar-mesmo-assim');
  const f = await s.aprovar(emDias(6), [DE_B]); assert.deepEqual([f.etapa, s.zernio.posts.map(p => p.external_id)], ['agendado', ['post:1', 'post:2']]);
});
test('perdeu nas duas contas: o da primeira não é esquecido quando o da segunda também se perde, e cada um some com a conta dele', async t => {
  const s = await perdidoNaA(t); await s.pedir('evento', APROVAR); s.dizerSim(); s.zernio.defeito = x => (CRIAR(x) ? 'faz-e-cai' : undefined); await s.aprovar(emDias(6), [DE_B]); s.semRede(); let f = await s.ev('voltar-pra-aprovacao'); s.comRede();
  assert.deepEqual([f.envioAnterior.semResposta, f.envioAnterior.contas, f.tardios.map(x => [x.nome, x.contas])], [true, ['spc_b_tt'], [['post:1', ['spc_tt']]]]); s.passar(10 * MIN); f = await s.volta(); assert.deepEqual([f.envioAnterior.semResposta, f.tardios.length, s.zernio.vivos().map(p => p.id)], [false, 1, ['sp_1']]);
  s.ligar('a'); f = await s.volta(); assert.deepEqual(['tardios' in f, s.zernio.vivos().length], [false, 0]);
});
test('o sim vale só pro envio de que se falou, e com dois perdidos são dois sins', async t => {
  const s = await perdidoNaA(t, { fim: false }), POR = { nome: 'Outro Serviço', site: 'outro.exemplo' }; s.store.salvar({ ...s.ficha(), tardios: [{ nome: 'post:0', em: Date.now() - H, contas: ['x'], chave: 'x', por: POR }] });
  const aprovar = sabe => s.pedir('evento', { ...APROVAR, publicar: { ...APROVAR.publicar, sabe } }), um = await aprovar([]); assert.equal(um.codigo, 'pode-haver-outro'); assert.match(um.erro, /foi pelo Zernio.*A conta do Zernio ligada aqui é outra\..*Se ele sair depois, o post sai duas vezes\..*zernio\.com/); assert.ok(um.envio);
  const dois = await aprovar([um.envio]); assert.equal(dois.codigo, 'pode-haver-outro'); assert.match(dois.erro, /foi pelo Outro Serviço.*A Oficina não usa mais o Outro Serviço\..*outro\.exemplo/); assert.notEqual(dois.envio, um.envio); assert.equal((await aprovar([dois.envio])).envio, um.envio, 'o sim do outro não serve pra este'); assert.equal((await aprovar(['inventado'])).envio, um.envio); assert.equal((await aprovar('tudo')).envio, um.envio);
  assert.deepEqual([s.ficha().envioAnterior.arriscou, s.ficha().tardios[0].arriscou], [undefined, undefined], 'nada fica escrito enquanto não vai'); assert.equal(s.zernio.posts.length, 1);
  assert.equal((await aprovar([um.envio, dois.envio])).status, 200); await s.quieto(); assert.equal(s.zernio.posts.length, 2); assert.equal(s.ficha().publicacao.pedido.sabe, undefined);
});
test('o Zernio não diz de quem são as redes na hora de aprovar: manda tentar de novo, sem oferecer publicar mesmo assim', async t => {
  for (const [nome, defeito] of Object.entries({ 503: () => ({ status: 503 }), 'sem conexão': () => 'cai', 429: () => ({ status: 429, corpo: { message: 'slow' } }) })) await t.test(nome, async t => {
    const s = await perdidoNaA(t); s.zernio.defeito = defeito; const r = await s.pedir('evento', APROVAR); assert.deepEqual([r.status, r.codigo], [409, undefined]); assert.match(r.erro, /[.] Tente de novo daqui a pouco\.$/); assert.equal(s.zernio.posts.length, 1); s.comRede(); assert.equal((await s.pedir('evento', APROVAR)).codigo, 'pode-haver-outro');
  });
});
test('fechou no meio do envio, e ao abrir o login foi recusado: pode ter ficado um lá, e a outra conta não manda sem perguntar', async t => {
  const s = await subirOficina(t); s.por(); let antes; const { salvar } = s.store; s.store.salvar = x => { if (x.etapa === 'publicando') antes = structuredClone(x); return salvar.call(s.store, x); }; await s.aprovar(emDias(3)); s.store.salvar = salvar;
  s.ligar('recusada'); s.store.salvar(antes); s.app.orquestrador.abertaEm = Date.now() + 1; s.app.orquestrador.acordar(); await s.quieto(); assert.match(s.ficha().erro.mensagem, /Entre de novo|acabou/); await s.ev('voltar-pra-aprovacao'); s.passar(10 * MIN); s.ligar('b');
  const r = await s.pedir('evento', APROVAR); assert.deepEqual([r.status, r.codigo], [409, 'pode-haver-outro']); assert.equal(s.zernio.posts.length, 1);
});
test('o login foi recusado antes de mandar qualquer coisa: entrar em outra conta e aprovar vai direto', async t => {
  const s = await subirOficina(t); s.por(); s.ligar('recusada'); await s.aprovar(emDias(3)); await s.ev('voltar-pra-aprovacao'); s.ligar('b'); const f = await s.aprovar(emDias(4), [DE_B]); assert.equal(f.etapa, 'agendado', f.erro?.mensagem);
});

// ---- signed out ----
test('ela saiu do Zernio com um agendado: nada muda, a tela diz o que fazer, e um dia depois da hora ela decide', async t => {
  const s = await subirOficina(t); s.por(); await s.aprovar(emDias(2)); s.ligar(null); const era = s.ficha(); await s.volta(); assert.deepEqual(s.ficha(), era);
  for (const [acao, corpo] of [['cancelar'], ['data', { em: emDias(5) }]]) { const r = await s.pedir(acao, corpo); assert.deepEqual([r.status, r.erro], [400, 'Entre no Zernio primeiro.'], acao); } assert.deepEqual(s.ficha(), era); assert.equal((await s.estado()).conexoes.zernio, false);
  s.zernio.segurar('sp_1', 'spc_tt'); s.passar(depoisDe(emDias(2), 2)); await s.volta(); assert.equal(s.ficha().etapa, 'agendado', 'nem depois da hora'); let r = await s.pedir('nao-saiu', { mesmoAssim: true }); assert.equal(r.status, 400);
  // A day later nobody may ever know: she decides, after being told.
  s.passar(24 * H); r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.codigo], [409, 'ainda-guarda']); assert.match(r.erro, /O Zernio não está ligado aqui.*nas suas redes.*o post sai duas vezes/); r = await s.pedir('nao-saiu', { mesmoAssim: true }); assert.deepEqual([r.status, r.etapa], [200, 'aprovacao-pacote']); assert.match(r.publicacao.erro, /O Zernio não está ligado aqui.*Confira na rede antes de aprovar de novo/);
});
test('sem ninguém no Zernio: tentar de novo numa rede não anda, aprovar é recusado, e os números das outras continuam sendo esperados', async t => {
  const s = await subirOficina(t); s.por(); s.zernio.falharEm('sp_1', 'spc_yt', 'x'); await s.aprovar(null, [TT, YT]); await s.volta(); s.ligar(null); const r = await s.pedir('evento', { tipo: 'republicar', conta: 'spc_yt' }); assert.deepEqual([r.status, r.erro], [400, 'Entre no Zernio primeiro.']); assert.equal(s.ficha().etapa, 'aguardando-numeros');
  s.por({}, 'outro'); const a = await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(3) } }, 'outro'); assert.equal(a.status, 409); assert.match(a.erro, /Ligue ele de novo em Conexões/); assert.equal(s.ficha('outro').etapa, 'aprovacao-pacote'); assert.equal((await fetch(`${s.base}/api/redes`)).status, 400);
});
test('as redes marcadas da última vez ficam com a conta', async t => {
  const s = await subirOficina(t), redes = async () => (await fetch(`${s.base}/api/redes`)).json(); s.por(); assert.deepEqual((await redes()).redes, []); await s.aprovar(emDias(3)); assert.deepEqual((await redes()).redes, ['spc_tt']); s.ligar('b'); assert.deepEqual((await redes()).redes, []);
});

test('sair do Zernio com um post agendado por ele, do começo ao fim: pergunta antes; depois, a tela diz pra entrar de novo', async t => {
  const s = await subirOficina(t), sair = async corpo => { const r = await fetch(`${s.base}/api/zernio/sair`, { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(corpo) }); return { status: r.status, ...(await r.json()) }; }; s.por(); await s.aprovar(emDias(2)); let r = await sair({}); assert.deepEqual([r.status, r.codigo, r.quantos], [409, 'AGENDADOS', 1]);
  r = await sair({ mesmoAssim: true }); assert.equal(r.status, 200); assert.equal((await s.pedir('cancelar')).erro, 'Entre no Zernio primeiro.'); assert.equal((await s.volta()).etapa, 'agendado'); s.ligar('a'); assert.equal((await s.pedir('cancelar')).etapa, 'aprovacao-pacote');
});

// ---- the login ----
test('o login do Zernio acabou: nada é dado como perdido nem falho, e a tela pede pra entrar', async t => {
  const s = await subirOficina(t); s.por(); await s.aprovar(emDias(1)); s.passar(3 * 24 * H); s.ligar('recusada'); const era = s.ficha(); await s.volta(); assert.deepEqual(s.ficha(), era); const e = await s.estado(); assert.deepEqual([e.avisos, e.conexoes.zernio], [{ zernio: 'reconectar' }, true]);
  for (const acao of ['nao-saiu', 'cancelar', 'data']) { const r = await s.pedir(acao, { em: emDias(4) }); assert.ok(r.status >= 400); assert.ok(r.erro); } assert.deepEqual(s.ficha(), era); assert.match((await s.pedir('nao-saiu')).erro, /login no Zernio acabou|Entre de novo/);
  s.ligar('a'); assert.equal((await s.volta()).etapa, 'aguardando-numeros'); assert.equal((await s.estado()).avisos.zernio, null);
});
test('entrou em outra conta do Zernio no meio da volta: nada é concluído, e não se pede pra entrar de novo', async t => {
  const s = await subirOficina(t); s.por(); await s.aprovar(emDias(1)); s.passar(3 * 24 * H); const era = s.ficha(), { defeito } = s.zernio; void defeito; s.zernio.segurar('sp_1', 'spc_tt'); s.zernio.defeito = () => { s.ligar('b'); }; await s.volta(); s.comRede(); assert.deepEqual(s.ficha(), era); assert.equal(s.app.relogio.avisos().zernio, null);
  await s.volta(); assert.equal(s.ficha().etapa, 'agendado', 'nem na volta seguinte, já na outra conta');
});

// ---- YouTube, that Zernio sends early ----
test('YouTube pelo Zernio a menos de 20 minutos: nem cancelar nem mudar a data, e a página já sabe', async t => {
  for (const [contas, falta, pode] of [[[TT, YT], 19, false], [[TT, YT], 21, true], [[TT], 19, true]]) await t.test(`${contas.length} rede(s), ${falta} min`, async t => {
    const s = await subirOficina(t); s.por(); await s.aprovar(daqui(falta * MIN + 5000), contas); const [v] = (await s.estado()).videos; assert.deepEqual([podeCancelar(v.publicacao), podeMudarData(v) === null], [pode, pode]);
    const d = await s.pedir('data', { em: emDias(3) }); assert.equal(d.status, pode ? 200 : 409, d.erro); if (!pode) assert.match(d.erro, /O YouTube recebe o vídeo uns minutos antes/); const r = await s.pedir('cancelar'); assert.equal(r.status, pode ? 200 : 409); if (!pode) { assert.match(r.erro, /YouTube/); assert.equal(s.apagou(), 0); }
  });
  const p = { servico: 'zernio', pedido: { quando: daqui(MIN) }, contas: { a: { plataforma: 'youtube', status: 'esperando' } } }; assert.equal(jaNoYoutube(p), null, 'a um minuto está saindo em todas'); assert.equal(MARGEM_YOUTUBE_MS, 20 * MIN);
});

// ---- held networks ----
const parar = (s, conta = 'spc_fb', reason = 'account_inactive') => { s.zernio.z.posts.at(-1).platforms.find(l => l.accountId === conta).hold = { reason }; }, soltar = s => { for (const p of s.zernio.z.posts) for (const l of p.platforms) delete l.hold; };
const facebooks = s => s.zernio.z.vivos().flatMap(p => p.platforms).filter(l => l.accountId === 'spc_fb' && l.status !== 'failed').length;
test('rede parada no Zernio: a ficha diz qual, e some quando ela volta; nada vira falha', async t => {
  const s = await subirOficina(t); s.por(); await s.aprovar(emDias(1), [IG, FB]); parar(s); let f = await s.volta(); assert.deepEqual([f.publicacao.contas.spc_fb.parada, f.publicacao.contas.spc_ig.parada], ['account_inactive', undefined]); const { atualizadaEm } = f; assert.equal((await s.volta()).atualizadaEm, atualizadaEm, 'sem novidade, nada é gravado');
  s.passar(2 * 24 * H); f = await s.volta(); assert.deepEqual([f.etapa, s.status(f), f.publicacao.contas.spc_fb.parada], ['agendado', { spc_ig: 'publicado', spc_fb: 'esperando' }, 'account_inactive']);
  const r = await s.pedir('evento', { tipo: 'ja-saiu' }); assert.equal(r.status, 409); assert.match(r.erro, /o Facebook está desligado no Zernio/); soltar(s); f = await s.volta(); assert.deepEqual([f.etapa, s.status(f), 'parada' in f.publicacao.contas.spc_fb], ['aguardando-numeros', { spc_ig: 'publicado', spc_fb: 'publicado' }, false]);
});
test('Já saiu com uma rede sem confirmar e outra parada: vale só pra que não está parada', async t => {
  const s = await subirOficina(t); s.por(); await s.aprovar(emDias(1), [IG, FB]); parar(s); s.zernio.segurar('sp_1', 'spc_ig'); s.passar(2 * 24 * H); await s.volta(); let f = await s.ev('ja-saiu'); assert.deepEqual([f.etapa, s.status(f)], ['agendado', { spc_ig: 'manual', spc_fb: 'esperando' }]); soltar(s); s.zernio.soltar('sp_1', 'spc_ig'); f = await s.volta(); assert.deepEqual(s.status(f), { spc_ig: 'manual', spc_fb: 'publicado' });
});
async function metade(t, horas = 2) { const s = await subirOficina(t); s.por(); await s.aprovar(emDias(1), [IG, FB]); parar(s); s.passar(depoisDe(emDias(1), horas)); return s; }
const apagar = resposta => ({ metodo }) => (metodo === 'DELETE' ? resposta : undefined);
test('"Não saiu" pela rota, com o Instagram no ar e o Facebook parado: ele sai do caminho, e mandar de novo dá um só', async t => {
  for (const [horas, mesmoAssim] of [[2, false], [25, true]]) await t.test(`${horas} h`, async t => {
    const s = await metade(t, horas), r = await s.pedir('nao-saiu', { mesmoAssim }); assert.equal(r.status, 200, r.erro); assert.deepEqual([r.etapa, s.status()], ['aguardando-numeros', { spc_ig: 'publicado', spc_fb: 'falhou' }]); assert.match(r.publicacao.contas.spc_fb.erro, /não existe mais no Zernio/); assert.match(r.publicacao.contas.spc_ig.link, /^https/); assert.equal(facebooks(s), 0);
    soltar(s); await s.ev('republicar', { conta: 'spc_fb', agora: true }); await s.volta(); assert.equal(facebooks(s), 1); assert.equal(s.ficha().etapa, 'aguardando-numeros');
  });
});
test('"Não saiu" pela rota, e o Zernio não deixa apagar a parada: pergunta, com o Instagram já anotado, e não abre outro Facebook', async t => {
  const s = await metade(t, 25); s.zernio.defeito = apagar({ status: 503 }); let r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.codigo], [409, 'ainda-guarda']); assert.match(r.erro, /O Zernio diz que esse post ainda está saindo/); assert.deepEqual(s.status(), { spc_ig: 'publicado', spc_fb: 'esperando' }); assert.equal((await s.pedir('evento', { tipo: 'republicar', conta: 'spc_fb' })).status, 409);
  s.comRede(); r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, facebooks(s)], [200, 0]); const m = await metade(t, 25); m.zernio.defeito = apagar({ status: 503 }); r = await m.pedir('nao-saiu', { mesmoAssim: true }); assert.equal(r.status, 200); assert.match(r.publicacao.contas.spc_fb.erro, /O Zernio ainda guarda esse post/);
  const p = await metade(t); p.zernio.defeito = apagar('faz-e-cai'); r = await p.pedir('nao-saiu'); assert.deepEqual([r.status, p.status()], [200, { spc_ig: 'publicado', spc_fb: 'falhou' }], 'a resposta se perdeu, mas ele não está mais lá');
});
test('"Não saiu" com todas paradas, dias depois da hora: o post sai do caminho na hora', async t => {
  const s = await subirOficina(t); s.por(); await s.aprovar(emDias(1), [FB]); parar(s); s.passar(4 * 24 * H); await s.volta(); assert.equal(s.ficha().etapa, 'agendado'); const r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.etapa, s.zernio.vivos().length], [200, 'aprovacao-pacote', 0]);
});
test('o relógio resolve a rede parada entre as duas partes do clique: a resposta é a ficha, sem erro', async t => {
  const s = await metade(t), o = s.app.orquestrador, { reservar } = o; let vezes = 0; o.reservar = async (id, fn) => { const r = await reservar.call(o, id, fn); if (++vezes === 2) o.evento(id, { tipo: 'sumiu', postIds: r.sumiram }); return r; };
  const r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.etapa, s.status()], [200, 'aguardando-numeros', { spc_ig: 'publicado', spc_fb: 'falhou' }]);
});
test('envio perdido com todas as redes paradas, dias depois da hora: não se espera por ele, e aprovar manda um só', async t => {
  const perdido = async t => { const s = await subirOficina(t); s.por(); await s.perder(emDias(1), [FB]); parar(s); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(3 * 24 * H); return s; };
  const s = await perdido(t); s.comRede(); assert.equal((await s.volta()).envioAnterior.semResposta, false); assert.equal(s.zernio.vivos().length, 0);
  const o = await perdido(t); o.app.orquestrador.aoSobrarEnvio = null; o.comRede(); const f = await o.aprovar(emDias(5), [FB]); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); soltar(o); await o.volta(); assert.deepEqual(o.zernio.vivos().map(p => p.scheduled_at), [emDias(5)]);
});
test('envio perdido que saiu no Instagram, com o Facebook parado: só se diz o Instagram, e o Facebook não sai depois ao lado do novo', async t => {
  const perdido = async t => { const s = await subirOficina(t, { fim: false }); s.por(); await s.perder(emDias(1), [IG, FB]); parar(s); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(3 * 24 * H); s.comRede(); return s; };
  const s = await perdido(t); let f = await s.volta(); assert.deepEqual([f.envioAnterior.saiu.redes.map(r => r.plataforma), f.envioAnterior.semResposta, facebooks(s)], [['instagram'], false, 0]); f = await s.ev('ja-saiu'); assert.deepEqual([f.etapa, s.status(f)], ['aguardando-numeros', { spc_ig: 'publicado', spc_fb: 'falhou' }]); soltar(s); await s.ev('republicar', { conta: 'spc_fb', agora: true }); assert.equal(facebooks(s), 1);
  // Closed right after taking it out, before writing that down: what the ficha knew of Instagram stays.
  const o = await perdido(t); o.zernio.defeito = apagar({ status: 503 }); f = await o.volta(); assert.deepEqual([f.envioAnterior.semResposta, !!f.envioAnterior.saiu, facebooks(o)], [true, true, 1]); o.comRede(); o.zernio.apagar('sp_1'); f = await o.volta(); assert.deepEqual([f.envioAnterior.semResposta, f.envioAnterior.saiu.redes.length], [false, 1]); assert.ok(envioQueSaiu(f));
});

test('envio perdido que saiu no Instagram, com o Facebook parado, e ela aprova antes de alguém olhar: é ele, sem outro ao lado', async t => {
  const s = await subirOficina(t); s.por(); await s.perder(emDias(1), [IG, FB]); parar(s); s.app.orquestrador.aoSobrarEnvio = null; await s.ev('voltar-pra-aprovacao'); s.passar(3 * 24 * H); await s.aprovar(emDias(4), [IG, FB]); const f = await s.volta(); assert.deepEqual([s.zernio.posts.length, s.status(f), f.publicacao.contas.spc_fb.parada], [1, { spc_ig: 'publicado', spc_fb: 'esperando' }, 'account_inactive']);
});

test('envio perdido que saiu no Instagram: isso é escrito antes de apagar a parte parada', async t => {
  const s = await subirOficina(t); s.por(); await s.perder(emDias(1), [IG, FB]); parar(s); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(3 * 24 * H); let sabia = null; s.zernio.defeito = ({ metodo }) => { if (metodo === 'DELETE') sabia = s.ficha().envioAnterior.saiu?.redes.map(r => r.plataforma) ?? 'nada'; }; await s.volta(); assert.deepEqual(sabia, ['instagram']);
  // The same for one that arrived late.
  const o = await subirOficina(t, { fim: false }); o.por(); o.zernio.defeito = x => (CRIAR(x) ? 'chega-depois' : undefined); await o.aprovar(emDias(1), [IG, FB]); o.comRede(); o.passar(3 * MIN); await o.ev('tentar-de-novo'); o.zernio.chegar(); parar(o); o.zernio.z.posts[1].scheduledFor = daqui(-H); o.passar(5 * MIN); sabia = null; o.zernio.defeito = ({ metodo, caminho }) => { if (metodo === 'DELETE' && caminho.endsWith('/sp_2')) sabia = o.ficha().envioAnterior?.saiu?.redes.map(r => r.plataforma) ?? 'nada'; }; await o.volta(); assert.deepEqual(sabia, ['instagram']);
});

// ---- a bill to settle ----
test('cobrança pendente no Zernio: cancelar, mudar a data e Não saiu dizem que é isso, e nada muda', async t => {
  const s = await subirOficina(t), COBRANCA = /cobrança pendente/; s.por(); await s.aprovar(emDias(1)); const era = s.ficha().publicacao; s.zernio.defeito = ({ metodo }) => (metodo !== 'GET' ? { status: 402, code: 'payment_required' } : undefined);
  for (const [acao, corpo] of [['cancelar'], ['data', { em: emDias(4) }]]) { const r = await s.pedir(acao, corpo); assert.ok(r.status >= 400); assert.match(r.erro, COBRANCA, acao); } assert.equal(s.ficha().etapa, 'agendado'); assert.equal(s.ficha().publicacao.pedido.quando, era.pedido.quando); assert.equal('cancelando' in s.ficha().publicacao, false);
  s.zernio.mudarPost('sp_1', { status: 'scheduled' }); s.passar(depoisDe(emDias(1), 2)); let r = await s.pedir('nao-saiu'); assert.equal(r.status, 409); assert.match(r.erro, COBRANCA); const m = await metade(t, 25); m.zernio.defeito = apagar({ status: 402, code: 'payment_required' }); r = await m.pedir('nao-saiu'); assert.deepEqual([r.status, r.codigo], [409, 'ainda-guarda']); assert.match(r.erro, COBRANCA);
});

// ---- a ficha of the service of before (servico-antigo.test.mjs) ----
test('uma ficha do serviço antigo que não deu pra acertar na abertura: não vai pelo Zernio, nem é lida por ele', async t => {
  const s = await subirOficina(t), contas = { spc_tt: { plataforma: 'tiktok', usuario: '@teste', status: 'esperando', postId: 'sp_1' } }, publicacao = { pedido: { contas: [TT], quando: null }, contas, postIds: [], pendentes: ['spc_tt'], tentativas: 0 };
  s.por({ etapa: 'publicando', publicacao }); s.app.orquestrador.acordar(); await s.quieto(); assert.match(s.ficha().erro.mensagem, /não conseguiu atualizar este post/); assert.equal(s.ficha().publicacao.semResposta, true); s.por({ etapa: 'agendado', publicacao }, 'b'); s.por({ etapa: 'aguardando-numeros', publicacao: { ...publicacao, publicadoEm: daqui(-99 * H) } }, 'c'); await s.volta(); assert.deepEqual([s.ficha('b').etapa, s.ficha('c').etapa, s.zernio.posts.length], ['agendado', 'aguardando-numeros', 0]);
  assert.deepEqual(s.zernio.chamadas.map(c => c.caminho).filter(c => c.includes('/posts')), []);
});

// ---- what the review found no test for ----
test('cobrança pendente com o envio de antes no caminho, no próprio Zernio: o erro do envio fala dela', async t => {
  const s = await subirOficina(t); s.por(); await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.app.orquestrador.aoSobrarEnvio = null; s.zernio.defeito = apagar({ status: 402, code: 'payment_required' }); const f = await s.aprovar(emDias(6)); assert.match(f.erro.mensagem, /cobrança pendente/); assert.equal(f.publicacao.semResposta, true); assert.equal(s.zernio.posts.length, 1);
});
test('legenda de vídeo com mais de 2.200 letras e TikTok marcado: pelo Zernio, é recusada ao aprovar', async t => {
  const s = await subirOficina(t), f = s.por(), legenda = 'a'.repeat(2201); s.store.salvar({ ...f, postagem: { ...f.postagem, legenda, opcoes: [{ ...f.postagem.opcoes[0], legenda }] } }); const r = await s.pedir('evento', { ...APROVAR, publicar: { contas: [TT], quando: emDias(2) } }); assert.equal(r.status, 409); assert.match(r.erro, /2200/); assert.equal(s.ficha().etapa, 'aprovacao-pacote');
});
test('"Editar de novo" depois de um envio que saiu pelo Zernio: a versão guardada diz por onde', async t => {
  const s = await subirOficina(t, { fim: false }); s.por(); await s.perder(null, [IG]); await s.ev('voltar-pra-aprovacao'); assert.ok(s.ficha().envioAnterior.saiu); assert.equal((await s.pedir('editar-de-novo', { modo: 'ajuste', texto: 'x' })).status, 200); const g = s.store.listar().find(f => f.versaoDe === 'post'); assert.equal(g.envioAnterior.servico, 'zernio');
});
