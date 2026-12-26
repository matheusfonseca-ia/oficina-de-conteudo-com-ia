// A student with two services: posts that went by one and are looked after there, the change to the other in the middle of things, a service that was turned off, and
// what only Zernio has (held networks, YouTube going up early, a bill to settle). Through the real server. Never the same post twice, not even one in each service.
import registrar from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { envioQueSaiu, jaNoYoutube, MARGEM_YOUTUBE_MS, podeCancelar, podeMudarData, textoDaEtapa } from '../lib/ficha.mjs';
import { CRIAR, daqui, emDias, H, MIN, rede, subirOficina, TT, YT } from './fixtures/oficina-que-envia.mjs';
import { SERVICOS } from './fixtures/dois-servicos.mjs';

const test = registrar, IG = rede('ig', 'instagram', '@teste'), FB = rede('fb', 'facebook', 'Teste'), CHAMOU = f => f.chamadas.filter(c => c.metodo !== 'GET').map(c => `${c.metodo} ${c.caminho.split('?')[0].split('/').at(-1)}`);
const nomeDe = s => SERVICOS[s].nome, depoisDe = (quando, horas) => Date.parse(quando) - Date.now() + horas * H; // `emDias` is always at 18:00: how far it is depends on when the tests run
// In both directions. `s.trocar(quem)`: from here on new posts go by the other one; `quem`: whoever is still signed in to the first (null: it was turned off).
function nosDoisSentidos(nome, opcoes, fn) {
  for (const [de, para] of [['postForMe', 'zernio'], ['zernio', 'postForMe']]) registrar(`${nome} [${nomeDe(de)} → ${nomeDe(para)}]`, { timeout: 40000 }, async t => {
    const s = await subirOficina(t, { servico: de, tambem: para, ...opcoes }); s.por();
    // New posts go by Zernio whenever it is on, so going back to Post for Me is leaving it: the first one is then always off.
    await fn({ ...s, de, para, velho: s.falsos[de], novo: s.falsos[para], trocar: (quem = 'a') => s.ligar({ [para]: 'a', ...(quem && para === 'zernio' && { [de]: quem }) }) }, t);
  });
}

// ---- posts already scheduled in the first one ----
test('agendado no Post for Me, e ela entra no Zernio: ler, mudar o dia e cancelar continuam no Post for Me; o próximo vai pelo Zernio', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }), z = s.falsos.zernio; s.por(); await s.aprovar(emDias(3)); assert.equal(s.ficha().publicacao.servico, 'postForMe'); s.ligar({ postForMe: 'a', zernio: 'a' });
  assert.equal((await s.pedir('data', { em: emDias(5) })).status, 200); assert.equal(s.pfm.vivos()[0].scheduled_at, emDias(5)); await s.volta(); assert.equal((await s.pedir('cancelar')).etapa, 'aprovacao-pacote'); assert.equal(s.pfm.vivos().length, 0); assert.deepEqual(z.chamadas.map(c => c.caminho), [], 'ninguém perguntou dele no Zernio');
  const f = await s.aprovar(emDias(4)); assert.deepEqual([f.etapa, f.publicacao.servico, z.vivos().map(p => p.external_id), s.pfm.vivos().length], ['agendado', 'zernio', ['post:2'], 0]); assert.equal(textoDaEtapa(f), 'Agendado no Zernio');
  s.passar(5 * 24 * H); assert.equal((await s.volta()).etapa, 'aguardando-numeros'); assert.equal(s.ficha().publicacao.contas.spc_tt.postId, 'sp_1');
});
test('saiu pelo Post for Me com uma rede em falha: tentar de novo é pelo Post for Me, mesmo com o Zernio ligado', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }); s.por(); s.pfm.falharEm('sp_1', 'spc_yt', 'x'); await s.aprovar(null, [TT, YT]); await s.volta(); s.ligar({ postForMe: 'a', zernio: 'a' }); const f = await s.ev('republicar', { conta: 'spc_yt' });
  assert.deepEqual([f.etapa, f.erro, s.pfm.posts.length, s.falsos.zernio.posts.length], ['agendado', null, 2, 0]);
});

// ---- a lost send in the first one, and the approval for the other ----
nosDoisSentidos('envio perdido no primeiro, desligado depois: aprovar no outro é recusado até ela dizer', { fim: false }, async s => {
  await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.trocar(null); const pedido = { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(6) } };
  let r = await s.pedir('evento', pedido); assert.deepEqual([r.status, r.codigo], [409, undefined]); assert.match(r.erro, /ainda pode chegar lá. Espere uns 3 minutos/); s.passar(10 * MIN);
  assert.equal((await s.volta()).envioAnterior.semResposta, true, 'desligado, ninguém conclui nada');
  r = await s.pedir('evento', pedido); assert.deepEqual([r.status, r.codigo], [409, 'pode-haver-outro']); assert.ok(r.erro.includes(`foi pelo ${nomeDe(s.de)}`) && r.erro.includes('não está ligado aqui') && r.erro.includes(SERVICOS[s.de].site), r.erro); assert.equal(s.novo.posts.length, 0); assert.equal((await s.estado()).videos[0].religar, s.de);
  assert.equal(s.ficha().etapa, 'aprovacao-pacote'); assert.throws(() => s.app.orquestrador.evento('post', { ...pedido, publicar: { ...pedido.publicar, servico: s.para } }), /Ainda não dá pra saber/, 'nem por outro caminho');
  // She looked, and wants another all the same.
  s.dizerSim(); const f = await s.ev('aprovou', pedido); assert.deepEqual([f.etapa, f.publicacao.servico, s.novo.vivos().length], ['agendado', s.para, 1]); assert.deepEqual(f.tardios.map(x => [x.nome, x.servico, x.arriscou]), [['post:1', s.de, true]]);
  // Turned on again, the old one is still looked for, there, and it leaves; the new one, with the same name, stays.
  s.ligar({ [s.de]: 'a', [s.para]: 'a' }); const g = await s.volta(); assert.deepEqual([s.velho.vivos().length, s.novo.vivos().length, g.etapa, 'tardios' in g], [0, 1, 'agendado', false]);
});
nosDoisSentidos('envio perdido no primeiro, e a conta certa volta antes de aprovar: ele sai do caminho e só vai um', {}, async s => {
  await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.trocar(null); s.passar(10 * MIN); s.ligar({ [s.de]: 'a', [s.para]: 'a' }); await s.volta(); assert.equal(s.velho.vivos().length, 0); if (s.para === 'postForMe') s.ligar({ postForMe: 'a' });
  const f = await s.aprovar(emDias(6)); assert.deepEqual([f.etapa, f.publicacao.servico, s.novo.vivos().length, s.velho.vivos().length], ['agendado', s.para, 1, 0]);
});
test('os dois ligados: aprovar no Zernio procura antes no Post for Me e apaga o que ficou lá', async t => {
  for (const [nome, quem, impede] of [['achou', 'a', null], ['chave recusada', 'recusada', /A chave do Post for Me não funcionou/], ['outra conta', 'b', /A conta do Post for Me ligada aqui é outra/]]) await t.test(nome, async t => {
    const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }); s.por(); await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.passar(10 * MIN); s.app.orquestrador.aoSobrarEnvio = null; s.ligar({ postForMe: quem, zernio: 'a' });
    const r = await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(6) } }); await s.quieto(); if (impede) { assert.deepEqual([r.status, r.codigo], [409, 'pode-haver-outro']); assert.match(r.erro, impede); assert.equal(s.falsos.zernio.posts.length, 0); assert.equal(s.pfm.vivos().length, 1); return; }
    assert.equal(r.status, 200, r.erro); assert.deepEqual([s.ficha().etapa, s.pfm.vivos().length, s.falsos.zernio.vivos().length], ['agendado', 0, 1]);
  });
});
test('o que se perdeu no Post for Me já saiu: não sai outro pelo Zernio, e Já saiu continua no Post for Me', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }), pedido = { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(6) } }; s.por(); await s.perder(emDias(1)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.passar(3 * 24 * H); s.ligar({ postForMe: 'a', zernio: 'a' });
  let r = await s.pedir('evento', pedido); assert.equal(r.status, 409); assert.match(r.erro, /já saiu\. Veja o aviso/); assert.ok(envioQueSaiu(s.ficha())); r = await s.pedir('evento', pedido); assert.equal(r.status, 409, 'e o segundo clique também não'); assert.equal(s.falsos.zernio.posts.length, 0);
  const f = await s.ev('ja-saiu'); assert.deepEqual([f.publicacao.servico, f.publicacao.contas.spc_tt.postId, f.etapa], ['postForMe', 'sp_1', 'aguardando-numeros']);
});
test('ela sabe que saiu pelo Post for Me e quer outro: vai pelo Zernio, com outro nome', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio', fim: false }); s.por(); await s.perder(emDias(1)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.passar(3 * 24 * H); await s.volta(); s.ligar({ postForMe: 'a', zernio: 'a' }); await s.ev('publicar-mesmo-assim');
  const f = await s.aprovar(emDias(6)); assert.deepEqual([f.etapa, f.publicacao.servico, s.falsos.zernio.posts.map(p => p.external_id)], ['agendado', 'zernio', ['post:2']]);
});
test('perdeu nos dois: o do Post for Me não é esquecido quando o do Zernio também se perde', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }), z = s.falsos.zernio; s.por(); await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(10 * MIN); s.ligar({ zernio: 'a' }); await s.pedir('evento', APROVAR); s.dizerSim();
  z.defeito = x => (CRIAR(x) ? 'faz-e-cai' : undefined); await s.aprovar(emDias(6)); z.defeito = () => 'cai'; let f = await s.ev('voltar-pra-aprovacao'); z.defeito = null; assert.deepEqual([f.envioAnterior.servico, f.envioAnterior.semResposta, f.tardios.map(x => [x.nome, x.servico])], ['zernio', true, [['post:1', 'postForMe']]]);
  s.comRede(); s.ligar({ postForMe: 'a', zernio: 'a' }); s.passar(10 * MIN); f = await s.volta(); assert.deepEqual([s.pfm.vivos().length, z.vivos().length, f.envioAnterior.semResposta, 'tardios' in f], [0, 0, false, false]);
});
test('perdeu nos dois, com o mesmo nome, e mandou mais uma vez: os dois continuam sendo procurados, cada um no seu', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio', fim: false }), z = s.falsos.zernio; s.por(); await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(10 * MIN); s.ligar({ zernio: 'a' }); await s.pedir('evento', APROVAR); s.dizerSim();
  z.defeito = x => (CRIAR(x) ? 'chega-depois' : undefined); await s.aprovar(emDias(6)); z.defeito = null; await s.ev('voltar-pra-aprovacao'); s.passar(3 * MIN); const f = await s.aprovar(emDias(7)); assert.deepEqual([f.etapa, f.tardios.map(x => [x.nome, x.servico])], ['agendado', [['post:1', 'postForMe'], ['post:1', 'zernio']]]);
  z.chegar(); s.comRede(); s.ligar({ postForMe: 'a', zernio: 'a' }); s.passar(10 * MIN); const g = await s.volta(); assert.deepEqual([s.pfm.vivos().length, z.vivos().map(p => p.id), 'tardios' in g], [0, [g.publicacao.contas.spc_tt.postId], false]);
});
test('fechou no meio do envio, e ao abrir a chave foi recusada: pode ter ficado um lá, e o Zernio não manda outro sem perguntar', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }); s.por(); let antes; const { salvar } = s.store; s.store.salvar = x => { if (x.etapa === 'publicando') antes = structuredClone(x); return salvar.call(s.store, x); }; await s.aprovar(emDias(3)); s.store.salvar = salvar;
  s.comChave('recusada'); s.store.salvar(antes); s.app.orquestrador.abertaEm = Date.now() + 1; s.app.orquestrador.acordar(); await s.quieto(); assert.match(s.ficha().erro.mensagem, /não funcionou/); await s.ev('voltar-pra-aprovacao'); s.passar(10 * MIN); s.ligar({ zernio: 'a' });
  const r = await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(6) } }); assert.deepEqual([r.status, r.codigo], [409, 'pode-haver-outro']); assert.equal(s.falsos.zernio.posts.length, 0);
});
test('a chave do Post for Me foi recusada antes de mandar qualquer coisa: entrar no Zernio e aprovar vai direto', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }); s.por(); s.comChave('recusada'); await s.aprovar(emDias(3)); await s.ev('voltar-pra-aprovacao'); for (const quem of [{ zernio: 'a' }, { postForMe: 'recusada', zernio: 'a' }]) { s.ligar(quem); const f = await s.aprovar(emDias(4)); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); await s.pedir('cancelar'); }
});
test('envio perdido de antes da 0.11.0, sem marca nenhuma: aprovar no Zernio acha e apaga o do Post for Me', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }); s.por(); await s.perder(emDias(3)); const { envioAnterior, ...f } = s.ficha(); void envioAnterior; s.store.salvar({ ...f, etapa: 'aprovacao-pacote', erro: null, publicacao: null, tentativasPublicacao: 0 }); s.ligar({ postForMe: 'a', zernio: 'a' });
  const g = await s.aprovar(emDias(6)); assert.deepEqual([g.etapa, s.pfm.vivos().length, s.falsos.zernio.vivos().length], ['agendado', 0, 1]);
  const o = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }); o.por(); o.ligar({ postForMe: 'a', zernio: 'a' }); o.semRede(); assert.equal((await o.aprovar(emDias(6))).etapa, 'agendado', 'sem sinal de envio perdido, o Post for Me fora do ar não segura nada');
});

// ---- when she is asked, and what a yes is worth ----
const perdidoNoPfm = async (t, mais = {}) => { const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio', ...mais }); s.por(); await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.passar(10 * MIN); s.app.orquestrador.aoSobrarEnvio = null; s.ligar({ postForMe: 'a', zernio: 'a' }); return s; };
const APROVAR = { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(6) } };
test('o serviço antigo só tropeçou: manda tentar de novo, sem oferecer publicar mesmo assim; logo depois, resolve', async t => {
  const TROPECOS = { '503 na busca': () => ({ status: 503 }), 'sem conexão': () => 'cai', '429': () => ({ status: 429, corpo: { message: 'slow' } }), '503 ao apagar': ({ metodo }) => (metodo === 'DELETE' ? { status: 503 } : undefined) };
  for (const [nome, defeito] of Object.entries(TROPECOS)) await t.test(nome, async t => {
    const s = await perdidoNoPfm(t); s.pfm.defeito = defeito; const r = await s.pedir('evento', APROVAR); assert.deepEqual([r.status, r.codigo], [409, undefined]); assert.match(r.erro, /[.] Tente de novo daqui a pouco\.$/); assert.equal(s.falsos.zernio.posts.length, 0); s.comRede(); const f = await s.ev('aprovou', APROVAR); assert.deepEqual([f.etapa, s.pfm.vivos().length, s.falsos.zernio.vivos().length], ['agendado', 0, 1]);
  });
});
test('cobrança pendente no Zernio, com um envio perdido lá: pergunta, com o risco e onde olhar', async t => {
  const s = await subirOficina(t, { servico: 'zernio', tambem: 'postForMe' }); s.por(); await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(10 * MIN); s.app.orquestrador.aoSobrarEnvio = null; s.ligar({ postForMe: 'a', zernio: 'a' }); const { conferirOutroServico } = await import('../lib/envios.mjs'), { clienteDe } = await import('../lib/servicos.mjs');
  s.pfm.defeito = ({ metodo }) => (metodo === 'DELETE' ? { status: 402, code: 'payment_required' } : undefined); const r = await conferirOutroServico({ store: s.store, orquestrador: s.app.orquestrador, clienteDe: x => clienteDe(s.store.dados, x), id: 'post', servico: 'postForMe', contas: [TT] }); assert.equal(r.impede.codigo, 'pode-haver-outro'); for (const diz of [/cobrança pendente/, /sai duas vezes/, /zernio\.com/]) assert.match(r.impede.erro, diz);
});
test('ela disse que sim, e o serviço antigo voltou antes de aprovar: ele é procurado do mesmo jeito, e só vai um', async t => {
  const s = await perdidoNoPfm(t); s.ligar({ zernio: 'a' }); assert.equal((await s.pedir('evento', APROVAR)).codigo, 'pode-haver-outro'); s.dizerSim(); s.ligar({ postForMe: 'a', zernio: 'a' }); const f = await s.ev('aprovou', APROVAR); assert.deepEqual([f.etapa, s.pfm.vivos().length, s.falsos.zernio.vivos().length], ['agendado', 0, 1]);
  const o = await perdidoNoPfm(t, { fim: false }); o.ligar({ zernio: 'a' }); await o.pedir('evento', APROVAR); o.dizerSim(); o.ligar({ postForMe: 'a', zernio: 'a' }); o.semRede(); assert.equal((await o.ev('aprovou', APROVAR)).etapa, 'agendado', 'sem poder olhar, vale o que ela disse'); o.comRede(); await o.volta(); assert.equal(o.pfm.vivos().length, 0);
});
test('o sim vale só pro envio de que se falou, e com dois perdidos são dois sins', async t => {
  const s = await perdidoNoPfm(t, { fim: false }), f = s.ficha(); s.store.salvar({ ...f, tardios: [{ nome: 'post:0', em: Date.now() - H, contas: ['spc_b_tt'], servico: 'zernio', chave: 'x' }] }); s.ligar({ zernio: 'a' }); s.app.orquestrador.aoSobrarEnvio = null;
  const aprovar = sabe => s.pedir('evento', { ...APROVAR, publicar: { ...APROVAR.publicar, sabe } }), um = await aprovar([]); assert.equal(um.codigo, 'pode-haver-outro'); assert.match(um.erro, /Post for Me/); assert.ok(um.envio);
  const dois = await aprovar([um.envio]); assert.equal(dois.codigo, 'pode-haver-outro'); assert.match(dois.erro, /foi pelo Zernio/); assert.notEqual(dois.envio, um.envio); assert.equal((await aprovar([dois.envio])).envio, um.envio, 'o sim do outro não serve pra este'); assert.equal((await aprovar(['inventado'])).envio, um.envio); assert.equal((await aprovar('tudo')).envio, um.envio);
  assert.deepEqual([s.ficha().envioAnterior.arriscou, s.ficha().tardios[0].arriscou], [undefined, undefined], 'nada fica escrito enquanto não vai'); assert.equal(s.falsos.zernio.posts.length, 0);
  assert.equal((await aprovar([um.envio, dois.envio])).status, 200); await s.quieto(); assert.equal(s.falsos.zernio.posts.length, 1); assert.equal(s.ficha().publicacao.pedido.sabe, undefined);
});
test('o texto da pergunta: por onde foi, por quê, o risco e onde olhar; e o do serviço desligado também', async t => {
  const s = await perdidoNoPfm(t); s.ligar({ zernio: 'a' }); const { erro } = await s.pedir('evento', APROVAR); for (const diz of [/foi pelo Post for Me/, /não está ligado aqui/, /Se ele sair depois, o post sai duas vezes\./, /app\.postforme\.dev/]) assert.match(erro, diz); assert.doesNotMatch(erro, /[^.!?] [A-Z]\w+ de novo/);
  const o = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }); o.por(); await o.aprovar(emDias(1)); o.pfm.segurar('sp_1', 'spc_tt'); o.passar(3 * 24 * H); for (const quem of [{ zernio: 'a' }, { postForMe: 'a' }]) { o.ligar(quem); const r = await o.pedir('nao-saiu'); assert.equal(r.codigo, 'ainda-guarda'); assert.match(r.erro, /o post sai duas vezes/); assert.match(r.erro, /nas suas redes/); }
});

// ---- the service of the post was turned off ----
nosDoisSentidos('o serviço do agendamento foi desligado: nada muda, e a tela diz qual ligar', {}, async s => {
  await s.aprovar(emDias(2)); s.trocar(null); const era = s.ficha(), diz = new RegExp(`agendado pelo ${nomeDe(s.de)}\\. Ligue o ${nomeDe(s.de)} de novo`); await s.volta(); assert.deepEqual(s.ficha(), era);
  for (const [acao, corpo] of [['cancelar'], ['data', { em: emDias(5) }]]) { const r = await s.pedir(acao, corpo); assert.equal(r.status, 400); assert.match(r.erro, diz, acao); } assert.deepEqual(s.ficha(), era); const e = await s.estado(); assert.deepEqual([e.servicoAtivo, e.videos[0].religar, e.videos[0].publicacao.servico], [s.para, s.de, s.de]);
  s.velho.segurar('sp_1', 'spc_tt'); s.passar(depoisDe(emDias(2), 2)); await s.volta(); assert.equal(s.ficha().etapa, 'agendado', 'nem depois da hora'); let r = await s.pedir('nao-saiu', { mesmoAssim: true }); assert.equal(r.status, 400); assert.match(r.erro, diz);
  // A day later nobody will ever know: she decides, after being told.
  s.passar(24 * H); r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.codigo], [409, 'ainda-guarda']); assert.match(r.erro, /não está ligado aqui/); r = await s.pedir('nao-saiu', { mesmoAssim: true }); assert.deepEqual([r.status, r.etapa], [200, 'aprovacao-pacote']); assert.match(r.publicacao.erro, new RegExp(`O ${nomeDe(s.de)} não está ligado aqui.*Confira na rede antes de aprovar de novo`));
  assert.equal(s.novo.chamadas.filter(c => c.caminho.includes('sp_1')).length, 0, 'ninguém perguntou dele no serviço errado');
});
test('tentar de novo numa rede, com o serviço do post desligado: nada anda, e os números das outras continuam sendo esperados', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }); s.por(); s.pfm.falharEm('sp_1', 'spc_yt', 'x'); await s.aprovar(null, [TT, YT]); await s.volta(); s.ligar({ zernio: 'a' }); const r = await s.pedir('evento', { tipo: 'republicar', conta: 'spc_yt' }); assert.equal(r.status, 400); assert.match(r.erro, /Ligue o Post for Me de novo/); assert.equal(s.ficha().etapa, 'aguardando-numeros');
});
test('aprovar com as redes de um serviço que não é mais o ligado: nada vai, e ela escolhe de novo', async t => {
  const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }), redes = async onde => { const r = await fetch(s.base + onde); return { status: r.status, ...(await r.json()) }; }; s.por(); const antes = await redes('/api/redes'); assert.deepEqual([antes.servico, antes.redes], ['postForMe', []]);
  s.ligar({ postForMe: 'a', zernio: 'a' }); const r = await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(3), servico: antes.servico } }); assert.equal(r.status, 409); assert.match(r.erro, /saem pelo Zernio/); assert.equal(s.ficha().etapa, 'aprovacao-pacote');
  assert.equal((await redes('/api/redes')).servico, 'zernio'); assert.equal((await redes('/api/postforme/contas')).servico, 'postForMe'); await s.aprovar(emDias(3)); assert.deepEqual([(await redes('/api/redes')).redes, (await redes('/api/postforme/contas')).redes], [['spc_tt'], []], 'cada serviço guarda as suas'); s.ligar({}); assert.equal((await redes('/api/redes')).status, 400);
});
test('sair do Zernio com um post agendado por ele, do começo ao fim: pergunta antes; depois, a tela diz pra entrar de novo', async t => {
  const s = await subirOficina(t, { servico: 'zernio' }), sair = async corpo => { const r = await fetch(`${s.base}/api/zernio/sair`, { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(corpo) }); return { status: r.status, ...(await r.json()) }; }; s.por(); await s.aprovar(emDias(2)); let r = await sair({}); assert.deepEqual([r.status, r.codigo, r.quantos], [409, 'AGENDADOS', 1]);
  r = await sair({ mesmoAssim: true }); assert.equal(r.status, 200); assert.equal((await s.pedir('cancelar')).erro, 'Entre no Zernio primeiro.'); assert.equal((await s.volta()).etapa, 'agendado'); assert.equal((await s.estado()).videos[0].religar, 'zernio'); s.ligar({ zernio: 'a' }); assert.equal((await s.pedir('cancelar')).etapa, 'aprovacao-pacote');
});

// ---- the login ----
test('o login do Zernio acabou: nada é dado como perdido nem falho, a tela pede pra entrar, e o Post for Me segue', async t => {
  const s = await subirOficina(t, { servico: 'zernio', tambem: 'postForMe', fim: false }); // two contents, made from the same one
  s.por(); s.ligar({ postForMe: 'a' }); await s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: null } }); await s.quieto(); const doPfm = s.ficha(); assert.equal(doPfm.publicacao.servico, 'postForMe'); s.por({}, 'outro'); s.store.salvar({ ...doPfm, id: 'outro' });
  s.comChave('a'); s.por(); await s.aprovar(emDias(1)); s.passar(3 * 24 * H); s.ligar({ postForMe: 'a', zernio: 'recusada' }); const era = s.ficha(); await s.volta(); assert.deepEqual(s.ficha(), era); assert.equal(s.ficha('outro').etapa, 'aguardando-numeros'); let e = await s.estado(); assert.deepEqual([e.avisos, e.conexoes.zernio, e.videos.find(v => v.id === 'post').religar, e.videos.find(v => v.id === 'outro').religar], [{ postForMe: null, zernio: 'reconectar' }, true, 'zernio', null]);
  for (const acao of ['nao-saiu', 'cancelar', 'data']) { const r = await s.pedir(acao, { em: emDias(4) }); assert.ok(r.status >= 400); assert.ok(r.erro); } assert.deepEqual(s.ficha(), era); assert.match((await s.pedir('nao-saiu')).erro, /login no Zernio acabou|Entre de novo/);
  s.ligar({ postForMe: 'a', zernio: 'a' }); assert.equal((await s.volta()).etapa, 'aguardando-numeros'); assert.equal((await s.estado()).avisos.zernio, null);
});
test('entrou em outra conta do Zernio no meio da volta: nada é concluído, e não se pede pra entrar de novo', async t => {
  const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.aprovar(emDias(1)); s.passar(3 * 24 * H); const era = s.ficha(), { defeito } = s.pfm; void defeito; s.pfm.segurar('sp_1', 'spc_tt'); s.pfm.defeito = () => { s.comChave('b'); }; await s.volta(); s.comRede(); assert.deepEqual(s.ficha(), era); assert.equal(s.app.relogio.avisos().zernio, null);
  await s.volta(); assert.equal(s.ficha().etapa, 'agendado', 'nem na volta seguinte, já na outra conta');
});

// ---- YouTube, that Zernio sends early ----
test('YouTube pelo Zernio a menos de 20 minutos: nem cancelar nem mudar a data, e a página já sabe', async t => {
  for (const [servico, contas, falta, pode] of [['zernio', [TT, YT], 19, false], ['zernio', [TT, YT], 21, true], ['zernio', [TT], 19, true], ['postForMe', [TT, YT], 19, true]]) await t.test(`${nomeDe(servico)}, ${contas.length} rede(s), ${falta} min`, async t => {
    const s = await subirOficina(t, { servico }); s.por(); await s.aprovar(daqui(falta * MIN + 5000), contas); const [v] = (await s.estado()).videos; assert.deepEqual([podeCancelar(v.publicacao), podeMudarData(v) === null], [pode, pode]);
    const d = await s.pedir('data', { em: emDias(3) }); assert.equal(d.status, pode ? 200 : 409, d.erro); if (!pode) assert.match(d.erro, /O YouTube recebe o vídeo uns minutos antes/); const r = await s.pedir('cancelar'); assert.equal(r.status, pode ? 200 : 409); if (!pode) { assert.match(r.erro, /YouTube/); assert.equal(s.apagou(), 0); }
  });
  const p = { servico: 'zernio', pedido: { quando: daqui(MIN) }, contas: { a: { plataforma: 'youtube', status: 'esperando' } } }; assert.equal(jaNoYoutube(p), null, 'a um minuto está saindo em todas'); assert.equal(MARGEM_YOUTUBE_MS, 20 * MIN);
});

// ---- held networks ----
const parar = (s, conta = 'spc_fb', reason = 'account_inactive') => { s.pfm.z.posts.at(-1).platforms.find(l => l.accountId === conta).hold = { reason }; }, soltar = s => { for (const p of s.pfm.z.posts) for (const l of p.platforms) delete l.hold; };
const facebooks = s => s.pfm.z.vivos().flatMap(p => p.platforms).filter(l => l.accountId === 'spc_fb' && l.status !== 'failed').length;
test('rede parada no Zernio: a ficha diz qual, e some quando ela volta; nada vira falha', async t => {
  const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.aprovar(emDias(1), [IG, FB]); parar(s); let f = await s.volta(); assert.deepEqual([f.publicacao.contas.spc_fb.parada, f.publicacao.contas.spc_ig.parada], ['account_inactive', undefined]); const { atualizadaEm } = f; assert.equal((await s.volta()).atualizadaEm, atualizadaEm, 'sem novidade, nada é gravado');
  s.passar(2 * 24 * H); f = await s.volta(); assert.deepEqual([f.etapa, s.status(f), f.publicacao.contas.spc_fb.parada], ['agendado', { spc_ig: 'publicado', spc_fb: 'esperando' }, 'account_inactive']);
  const r = await s.pedir('evento', { tipo: 'ja-saiu' }); assert.equal(r.status, 409); assert.match(r.erro, /o Facebook está desligado no Zernio/); soltar(s); f = await s.volta(); assert.deepEqual([f.etapa, s.status(f), 'parada' in f.publicacao.contas.spc_fb], ['aguardando-numeros', { spc_ig: 'publicado', spc_fb: 'publicado' }, false]);
});
test('Já saiu com uma rede sem confirmar e outra parada: vale só pra que não está parada', async t => {
  const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.aprovar(emDias(1), [IG, FB]); parar(s); s.pfm.segurar('sp_1', 'spc_ig'); s.passar(2 * 24 * H); await s.volta(); let f = await s.ev('ja-saiu'); assert.deepEqual([f.etapa, s.status(f)], ['agendado', { spc_ig: 'manual', spc_fb: 'esperando' }]); soltar(s); s.pfm.soltar('sp_1', 'spc_ig'); f = await s.volta(); assert.deepEqual(s.status(f), { spc_ig: 'manual', spc_fb: 'publicado' });
});
async function metade(t, horas = 2) { const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.aprovar(emDias(1), [IG, FB]); parar(s); s.passar(depoisDe(emDias(1), horas)); return s; }
const apagar = resposta => ({ metodo }) => (metodo === 'DELETE' ? resposta : undefined);
test('"Não saiu" pela rota, com o Instagram no ar e o Facebook parado: ele sai do caminho, e mandar de novo dá um só', async t => {
  for (const [horas, mesmoAssim] of [[2, false], [25, true]]) await t.test(`${horas} h`, async t => {
    const s = await metade(t, horas), r = await s.pedir('nao-saiu', { mesmoAssim }); assert.equal(r.status, 200, r.erro); assert.deepEqual([r.etapa, s.status()], ['aguardando-numeros', { spc_ig: 'publicado', spc_fb: 'falhou' }]); assert.match(r.publicacao.contas.spc_fb.erro, /não existe mais no Zernio/); assert.match(r.publicacao.contas.spc_ig.link, /^https/); assert.equal(facebooks(s), 0);
    soltar(s); await s.ev('republicar', { conta: 'spc_fb', agora: true }); await s.volta(); assert.equal(facebooks(s), 1); assert.equal(s.ficha().etapa, 'aguardando-numeros');
  });
});
test('"Não saiu" pela rota, e o Zernio não deixa apagar a parada: pergunta, com o Instagram já anotado, e não abre outro Facebook', async t => {
  const s = await metade(t, 25); s.pfm.defeito = apagar({ status: 503 }); let r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.codigo], [409, 'ainda-guarda']); assert.match(r.erro, /O Zernio diz que esse post ainda está saindo/); assert.deepEqual(s.status(), { spc_ig: 'publicado', spc_fb: 'esperando' }); assert.equal((await s.pedir('evento', { tipo: 'republicar', conta: 'spc_fb' })).status, 409);
  s.comRede(); r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, facebooks(s)], [200, 0]); const m = await metade(t, 25); m.pfm.defeito = apagar({ status: 503 }); r = await m.pedir('nao-saiu', { mesmoAssim: true }); assert.equal(r.status, 200); assert.match(r.publicacao.contas.spc_fb.erro, /O Zernio ainda guarda esse post/);
  const p = await metade(t); p.pfm.defeito = apagar('faz-e-cai'); r = await p.pedir('nao-saiu'); assert.deepEqual([r.status, p.status()], [200, { spc_ig: 'publicado', spc_fb: 'falhou' }], 'a resposta se perdeu, mas ele não está mais lá');
});
test('"Não saiu" com todas paradas, dias depois da hora: o post sai do caminho na hora', async t => {
  const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.aprovar(emDias(1), [FB]); parar(s); s.passar(4 * 24 * H); await s.volta(); assert.equal(s.ficha().etapa, 'agendado'); const r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.etapa, s.pfm.vivos().length], [200, 'aprovacao-pacote', 0]);
});
test('o relógio resolve a rede parada entre as duas partes do clique: a resposta é a ficha, sem erro', async t => {
  const s = await metade(t), o = s.app.orquestrador, { reservar } = o; let vezes = 0; o.reservar = async (id, fn) => { const r = await reservar.call(o, id, fn); if (++vezes === 2) o.evento(id, { tipo: 'sumiu', postIds: r.sumiram }); return r; };
  const r = await s.pedir('nao-saiu'); assert.deepEqual([r.status, r.etapa, s.status()], [200, 'aguardando-numeros', { spc_ig: 'publicado', spc_fb: 'falhou' }]);
});
test('envio perdido com todas as redes paradas, dias depois da hora: não se espera por ele, e aprovar manda um só', async t => {
  const perdido = async t => { const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.perder(emDias(1), [FB]); parar(s); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(3 * 24 * H); return s; };
  const s = await perdido(t); s.comRede(); assert.equal((await s.volta()).envioAnterior.semResposta, false); assert.equal(s.pfm.vivos().length, 0);
  const o = await perdido(t); o.app.orquestrador.aoSobrarEnvio = null; o.comRede(); const f = await o.aprovar(emDias(5), [FB]); assert.equal(f.etapa, 'agendado', f.erro?.mensagem); soltar(o); await o.volta(); assert.deepEqual(o.pfm.vivos().map(p => p.scheduled_at), [emDias(5)]);
});
test('envio perdido que saiu no Instagram, com o Facebook parado: só se diz o Instagram, e o Facebook não sai depois ao lado do novo', async t => {
  const perdido = async t => { const s = await subirOficina(t, { servico: 'zernio', fim: false }); s.por(); await s.perder(emDias(1), [IG, FB]); parar(s); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(3 * 24 * H); s.comRede(); return s; };
  const s = await perdido(t); let f = await s.volta(); assert.deepEqual([f.envioAnterior.saiu.redes.map(r => r.plataforma), f.envioAnterior.semResposta, facebooks(s)], [['instagram'], false, 0]); f = await s.ev('ja-saiu'); assert.deepEqual([f.etapa, s.status(f)], ['aguardando-numeros', { spc_ig: 'publicado', spc_fb: 'falhou' }]); soltar(s); await s.ev('republicar', { conta: 'spc_fb', agora: true }); assert.equal(facebooks(s), 1);
  // Closed right after taking it out, before writing that down: what the ficha knew of Instagram stays.
  const o = await perdido(t); o.pfm.defeito = apagar({ status: 503 }); f = await o.volta(); assert.deepEqual([f.envioAnterior.semResposta, !!f.envioAnterior.saiu, facebooks(o)], [true, true, 1]); o.comRede(); o.pfm.apagar('sp_1'); f = await o.volta(); assert.deepEqual([f.envioAnterior.semResposta, f.envioAnterior.saiu.redes.length], [false, 1]); assert.ok(envioQueSaiu(f));
});

test('envio perdido que saiu no Instagram, com o Facebook parado, e ela aprova antes de alguém olhar: é ele, sem outro ao lado', async t => {
  const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.perder(emDias(1), [IG, FB]); parar(s); s.app.orquestrador.aoSobrarEnvio = null; await s.ev('voltar-pra-aprovacao'); s.passar(3 * 24 * H); await s.aprovar(emDias(4), [IG, FB]); const f = await s.volta(); assert.deepEqual([s.pfm.posts.length, s.status(f), f.publicacao.contas.spc_fb.parada], [1, { spc_ig: 'publicado', spc_fb: 'esperando' }, 'account_inactive']);
});

test('envio perdido que saiu no Instagram: isso é escrito antes de apagar a parte parada', async t => {
  const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.perder(emDias(1), [IG, FB]); parar(s); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.passar(3 * 24 * H); let sabia = null; s.pfm.defeito = ({ metodo }) => { if (metodo === 'DELETE') sabia = s.ficha().envioAnterior.saiu?.redes.map(r => r.plataforma) ?? 'nada'; }; await s.volta(); assert.deepEqual(sabia, ['instagram']);
  // The same for one that arrived late.
  const o = await subirOficina(t, { servico: 'zernio', fim: false }); o.por(); o.pfm.defeito = x => (CRIAR(x) ? 'chega-depois' : undefined); await o.aprovar(emDias(1), [IG, FB]); o.comRede(); o.passar(3 * MIN); await o.ev('tentar-de-novo'); o.pfm.chegar(); parar(o); o.pfm.z.posts[1].scheduledFor = daqui(-H); o.passar(5 * MIN); sabia = null; o.pfm.defeito = ({ metodo, caminho }) => { if (metodo === 'DELETE' && caminho.endsWith('/sp_2')) sabia = o.ficha().envioAnterior?.saiu?.redes.map(r => r.plataforma) ?? 'nada'; }; await o.volta(); assert.deepEqual(sabia, ['instagram']);
});

// ---- a bill to settle ----
test('cobrança pendente no Zernio: cancelar, mudar a data e Não saiu dizem que é isso, e nada muda', async t => {
  const s = await subirOficina(t, { servico: 'zernio' }), COBRANCA = /cobrança pendente/; s.por(); await s.aprovar(emDias(1)); const era = s.ficha().publicacao; s.pfm.defeito = ({ metodo }) => (metodo !== 'GET' ? { status: 402, code: 'payment_required' } : undefined);
  for (const [acao, corpo] of [['cancelar'], ['data', { em: emDias(4) }]]) { const r = await s.pedir(acao, corpo); assert.ok(r.status >= 400); assert.match(r.erro, COBRANCA, acao); } assert.equal(s.ficha().etapa, 'agendado'); assert.equal(s.ficha().publicacao.pedido.quando, era.pedido.quando); assert.equal('cancelando' in s.ficha().publicacao, false);
  s.pfm.mudarPost('sp_1', { status: 'scheduled' }); s.passar(depoisDe(emDias(1), 2)); let r = await s.pedir('nao-saiu'); assert.equal(r.status, 409); assert.match(r.erro, COBRANCA); const m = await metade(t, 25); m.pfm.defeito = apagar({ status: 402, code: 'payment_required' }); r = await m.pedir('nao-saiu'); assert.deepEqual([r.status, r.codigo], [409, 'ainda-guarda']); assert.match(r.erro, COBRANCA);
});

// ---- the fichas that are on the disk since the 0.11.0 ----
// As that version wrote them: with `chave`, and nothing that says the service.
const DA_0_11 = { chave: (async () => (await import('../lib/postforme.mjs')).criarPostForMe({ chave: SERVICOS.postForMe.config().postForMe }).impressao)() };
test('fichas da 0.11.0 em cada etapa, com o Zernio já ligado: tudo continua no Post for Me', { timeout: 60000 }, async t => {
  const chave = await DA_0_11.chave, NOTAS = [{ em: Date.now() - 3 * H, etapa: 'aprovacao-pacote', nota: 'concluiu' }, { em: Date.now() - 2 * H, etapa: 'publicando', nota: 'aprovado pra publicar' }];
  const conta = (status, mais = {}) => ({ spc_tt: { plataforma: 'tiktok', usuario: '@teste', status, postId: 'sp_1', idNaRede: null, link: null, erro: null, ...mais } }), pub = (quando, contas, mais = {}) => ({ pedido: { contas: [TT], quando }, tentativas: 1, postIds: ['sp_1'], contas, pendentes: [], publicadoEm: null, erro: null, chave, ...mais });
  const com = async (t, ficha, quando, externo = 'post:1') => { const s = await subirOficina(t, { servico: 'postForMe', tambem: 'zernio' }); await fetch(`${s.pfm.base}/v1/social-posts`, { method: 'POST', headers: { authorization: `Bearer ${SERVICOS.postForMe.config().postForMe}` }, body: JSON.stringify({ caption: 'Oi', social_accounts: ['spc_tt'], media: [{ url: 'http://x/1' }], platform_configurations: { tiktok: { is_draft: true } }, external_id: externo, scheduled_at: quando }) }); s.por({ historico: NOTAS, ...ficha }); s.ligar({ postForMe: 'a', zernio: 'a' }); return s; };
  const nada = s => assert.deepEqual(s.falsos.zernio.chamadas.map(c => c.caminho).filter(c => !c.startsWith('/v2/accounts')), [], 'nada foi perguntado ao Zernio');
  await t.test('agendado', async t => { const quando = emDias(2), s = await com(t, { etapa: 'agendado', publicacao: pub(quando, conta('esperando')) }, quando); assert.equal((await s.volta()).etapa, 'agendado'); assert.equal((await s.pedir('data', { em: emDias(3) })).status, 200); assert.equal((await s.pedir('cancelar')).etapa, 'aprovacao-pacote'); assert.equal(s.pfm.vivos().length, 0); nada(s); });
  await t.test('agendado que já saiu', async t => { const s = await com(t, { etapa: 'agendado', publicacao: pub(daqui(-H), conta('esperando')) }, daqui(-H)); assert.equal((await s.volta()).etapa, 'aguardando-numeros'); nada(s); });
  await t.test('publicando, interrompida depois de criar', async t => { const quando = emDias(2), s = await com(t, { etapa: 'publicando', publicacao: { ...pub(quando, conta('enviando', { postId: null })), tentativas: 0, postIds: [], pendentes: ['spc_tt'] } }, quando); s.app.orquestrador.acordar(); await s.quieto(); const f = s.ficha(); assert.deepEqual([f.etapa, f.publicacao.contas.spc_tt.postId, s.pfm.posts.length], ['agendado', 'sp_1', 1]); nada(s); });
  await t.test('esperando os números', async t => { const s = await com(t, { etapa: 'aguardando-numeros', publicacao: pub(null, conta('publicado', { idNaRede: 'rede_spc_tt_sp_1', link: 'https://exemplo.com/x' }), { publicadoEm: daqui(-49 * H) }), analise: { proxima: null, leituras: [] } }); await s.volta(); const f = s.ficha(); assert.deepEqual([f.analise.leituras.length, f.analise.leituras[0].numeros.total.visualizacoes], [1, 1000]); nada(s); });
  await t.test('esperando a aprovação, com um envio sem resposta', async t => { const quando = emDias(2), s = await com(t, { etapa: 'aprovacao-pacote', publicacao: null, envioAnterior: { naHora: false, chave, em: Date.now() - H, contas: ['spc_tt'], semResposta: true } }, quando); const f = await s.aprovar(emDias(4)); assert.deepEqual([f.etapa, f.publicacao.servico, s.pfm.vivos().length, s.falsos.zernio.vivos().length], ['agendado', 'zernio', 0, 1]); });
  await t.test('agendada, com um envio que pode chegar tarde', async t => { const quando = emDias(2), s = await com(t, { etapa: 'agendado', publicacao: pub(quando, conta('esperando')), tardios: [{ nome: 'post:0', em: Date.now() - H, contas: ['spc_tt'], chave }] }, quando); await fetch(`${s.pfm.base}/v1/social-posts`, { method: 'POST', headers: { authorization: `Bearer ${SERVICOS.postForMe.config().postForMe}` }, body: JSON.stringify({ caption: 'Oi', social_accounts: ['spc_yt'], external_id: 'post:0', scheduled_at: quando }) }); const f = await s.volta(); assert.deepEqual(['tardios' in f, s.pfm.vivos().map(p => p.id)], [false, ['sp_1']]); nada(s); });
});

// ---- what the review found no test for ----
test('cobrança pendente com o envio de antes no caminho, no próprio Zernio: o erro do envio fala dela', async t => {
  const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.perder(emDias(3)); s.semRede(); await s.ev('voltar-pra-aprovacao'); s.app.orquestrador.aoSobrarEnvio = null; s.pfm.defeito = apagar({ status: 402, code: 'payment_required' }); const f = await s.aprovar(emDias(6)); assert.match(f.erro.mensagem, /cobrança pendente/); assert.equal(f.publicacao.semResposta, true); assert.equal(s.pfm.posts.length, 1);
});
test('legenda de vídeo com mais de 2.200 letras e TikTok marcado: pelo Zernio, é recusada ao aprovar', async t => {
  for (const [servico, status] of [['zernio', 409], ['postForMe', 200]]) await t.test(servico, async t => { const s = await subirOficina(t, { servico }), f = s.por(), legenda = 'a'.repeat(2201); s.store.salvar({ ...f, postagem: { ...f.postagem, legenda, opcoes: [{ ...f.postagem.opcoes[0], legenda }] } }); const r = await s.pedir('evento', { ...APROVAR, publicar: { contas: [TT], quando: emDias(2) } }); assert.equal(r.status, status, r.erro); if (status === 409) { assert.match(r.erro, /2200/); assert.equal(s.ficha().etapa, 'aprovacao-pacote'); } await s.quieto(); });
});
test('"Editar de novo" depois de um envio que saiu pelo Zernio: a versão guardada diz por onde', async t => {
  const s = await subirOficina(t, { servico: 'zernio', fim: false }); s.por(); await s.perder(null, [IG]); await s.ev('voltar-pra-aprovacao'); assert.ok(s.ficha().envioAnterior.saiu); assert.equal((await s.pedir('editar-de-novo', { modo: 'ajuste', texto: 'x' })).status, 200); const g = s.store.listar().find(f => f.versaoDe === 'post'); assert.equal(g.envioAnterior.servico, 'zernio'); void fs; void path;
});
