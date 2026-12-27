// Who used Post for Me before the 0.13.0: what the first opening does with the key and with each content that was in it (lib/servico-antigo.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { comoEsta, dataDe, marcadosNaSemana } from '../lib/calendario.mjs';
import { esperandoVoce, itensEsperando } from '../lib/esperando.mjs';
import { aplicar, comoEditarDeNovo, criarFicha, envioQueSaiu, podeMudarData, semNoticia, separarVersao } from '../lib/ficha.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { aposentarServicoAntigo } from '../lib/servico-antigo.mjs';
import { notaDoPost, quandoFoi } from '../src/publicar.js';
import { daqui, emDias, subirOficina, TT } from './fixtures/oficina-que-envia.mjs';

const H = 3600e3, AGORA = Date.now(), iso = ms => new Date(AGORA + ms).toISOString(), POR = { nome: 'Post for Me', site: 'app.postforme.dev' };
const AGENDADO = 'Este post foi agendado pelo Post for Me, que a Oficina não usa mais. Ele continua marcado lá, e só dá pra mudar ou cancelar em app.postforme.dev.';
const ENVIANDO = 'Este post estava sendo enviado pelo Post for Me, que a Oficina não usa mais. Confira nas suas redes antes de postar de novo.';
const NUMEROS = 'A Oficina não lê mais os números deste post, porque ele saiu pelo Post for Me.';
const conta = (status, mais = {}) => ({ plataforma: 'instagram', usuario: '@ana', status, postId: 'sp_1', idNaRede: null, link: null, erro: null, ...mais });
const NO_AR = conta('publicado', { idNaRede: '9', link: 'https://instagram.com/p/9' });
const POSTAGEM = { opcoes: [{ numero: 1, angulo: '', titulo: 'T', legenda: 'Oi', hashtags: [], recusada: false }], escolhida: 0, titulo: 'T', legenda: 'Oi', hashtags: [], horario: iso(H), motivoHorario: '' };
const publicacao = (mais = {}) => ({ pedido: { contas: [{ id: 'spc_ig', plataforma: 'instagram', usuario: '@ana' }], quando: iso(48 * H) }, tentativas: 1, postIds: ['sp_1'], chave: 'c0', contas: { spc_ig: conta('esperando') }, pendentes: [], publicadoEm: null, erro: null, ...mais });
const ficha = (etapa, mais = {}) => ({ ...criarFicha({ id: 'v', porta: 'bruto', bruto: 'b.mp4', tema: 'T', agora: AGORA - 90 * H }), etapa, postagem: POSTAGEM, publicacao: publicacao(), ...mais });
const LEITURA = { marco: '48h', em: iso(-H), numeros: { porRede: { instagram: { visualizacoes: 10 } }, total: { visualizacoes: 10 } }, links: {}, resumo: 'r', funcionou: [], melhorar: [], nota: 3, aprendizado: 'a', decisao: null };

function casa(t) {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-antigo-')), store = new FichasStore(dados); store.garantirPastas(); t.after(() => fs.rmSync(dados, { recursive: true, force: true }));
  const por = f => { fs.mkdirSync(store.pasta(f.id), { recursive: true }); return store.salvar(f); }, config = path.join(dados, 'config.json');
  return { dados, store, por, config, abrir: (agora = AGORA) => aposentarServicoAntigo({ dados, store, agora }), noDisco: (id = 'v') => fs.readFileSync(path.join(store.pasta(id), 'ficha.json'), 'utf8') };
}
const migrar = (t, f) => { const c = casa(t); c.por(f); c.abrir(); return c.store.carregar(f.id); };

// ---- the config ----
test('config só com ele: a chave e as redes dela saem, e o resto fica byte a byte igual', t => {
  const c = casa(t), dentro = '  "motor": "claude",\n  "agentesJuntos": 2.0,\n  "extra": { "postForMe": "não é a chave", "redes": [1, "}\\"," ] }';
  for (const [antes, depois] of [
    [`{\n  "postForMe": "pfm_chave_de_teste_123",\n${dentro},\n  "redes": ["spc_a","spc_b"]\n}`, `{\n${dentro}\n}`],
    [`\uFEFF{${dentro.replaceAll('\n', '\r\n')},"redes":[],"postForMe":"pfm_chave_de_teste_123"}\r\n`, `\uFEFF{${dentro.replaceAll('\n', '\r\n')}}\r\n`],
    ['{"\\u0070ostForMe":"x"}', '{}'], ['{ "redes": ["spc_a"] }\n', '{ }\n'],
  ]) { fs.writeFileSync(c.config, antes, { mode: 0o644 }); c.abrir(); assert.equal(fs.readFileSync(c.config, 'utf8'), depois); c.abrir(); assert.equal(fs.readFileSync(c.config, 'utf8'), depois); if (process.platform !== 'win32') assert.equal(fs.statSync(c.config).mode & 0o777, 0o600); }
});
test('config com os dois: o Zernio fica inteiro, com as redes dele', t => {
  const c = casa(t), zernio = { registro: 'reg_1', conta: 'u:w', nome: 'Ana', acesso: 'zat', renovacao: 'zrt', venceEm: 1, redes: ['acc_ig'] };
  fs.writeFileSync(c.config, JSON.stringify({ postForMe: 'pfm_chave_de_teste_123', zernio, redes: ['spc_a'], motor: 'codex' }, null, 2)); c.abrir(); assert.equal(fs.readFileSync(c.config, 'utf8'), JSON.stringify({ zernio, motor: 'codex' }, null, 2));
});
test('config sem nada dele, ausente ou com defeito: não é tocado, e as fichas são vistas do mesmo jeito', t => {
  for (const texto of ['{"zernio":{"conta":"u:w","redes":["a"]}}', '{"postForMe": "pfm_1', '[1]', null]) {
    const c = casa(t); if (texto !== null) fs.writeFileSync(c.config, texto); c.por(ficha('agendado')); c.abrir();
    assert.equal(texto === null ? fs.existsSync(c.config) : fs.readFileSync(c.config, 'utf8'), texto ?? false); assert.equal(c.store.carregar('v').etapa, 'concluido');
  }
});

// ---- what was going on in it ----
test('agendado: vai pra Prontos com o aviso, e o calendário mostra o dia dele sem oferecer mudar nem cancelar', t => {
  for (const servico of [undefined, 'postForMe']) {
    const f = migrar(t, ficha('agendado', { dataPlanejada: iso(5 * H), publicacao: publicacao({ servico, cancelando: AGORA, desistiu: { em: AGORA, visto: false }, conferirData: AGORA }) })), quando = iso(48 * H);
    assert.deepEqual([f.etapa, f.nota, f.erro, f.dataPlanejada], ['concluido', AGENDADO, null, null]); assert.deepEqual(f.publicacao, { ...publicacao(), por: POR });
    assert.deepEqual(dataDe(f), { em: quando, de: 'agendado' }); assert.deepEqual(comoEsta(f, { agora: AGORA }), { cor: 'agendado', texto: 'Agendado', nota: 'Fora da Oficina' }); assert.equal(podeMudarData(f, AGORA), AGENDADO);
    assert.equal(comoEditarDeNovo(f).ajuste, AGENDADO, 'outra versão sairia ao lado dele'); assert.equal(marcadosNaSemana([f], Date.parse(quando) - H), 1); assert.match(quandoFoi(f), /^Agendado pra .*, fora da Oficina$/); assert.match(notaDoPost(f), /app\.postforme\.dev/);
    // Its day came: nobody here knows if it went out.
    const depois = AGORA + 50 * H; assert.deepEqual(comoEsta(f, { agora: depois }), { cor: 'pronto', texto: 'Confira nas suas redes', nota: '' }); assert.deepEqual(dataDe(f), { em: quando, de: 'agendado' });
    for (const tipo of ['cancelando', 'cancelou-agendamento', 'republicar', 'ja-saiu', 'nao-postei']) assert.throws(() => aplicar(f, { tipo, conta: 'spc_ig', em: 1 }), tipo);
  }
});
test('agendado que já tinha passado da hora, ou mandado na hora: não se diz que continua marcado', t => {
  for (const quando of [null, iso(-H)]) { const f = migrar(t, ficha('agendado', { publicacao: publicacao({ pedido: { contas: [], quando } }) })); assert.deepEqual([f.etapa, f.nota], ['concluido', ENVIANDO]); assert.equal(comoEsta(f, { agora: AGORA }).texto, 'Confira nas suas redes'); assert.equal(quandoFoi(f), 'Confira nas suas redes'); }
});
test('publicando, com ou sem erro: nunca é mandado de novo, e o aviso manda conferir', t => {
  for (const mais of [{}, { erro: { sala: 'postagem', mensagem: 'x', em: 1 } }]) {
    const f = migrar(t, ficha('publicando', { ...mais, publicacao: publicacao({ postIds: [], contas: { spc_ig: conta('enviando', { postId: null }), spc_yt: { ...NO_AR, plataforma: 'youtube' } }, pendentes: ['spc_ig'], criando: { em: 1, chave: 'c0' }, publicarAgora: true, perdido: { em: 1 } }) }));
    assert.deepEqual([f.etapa, f.nota, f.erro, f.publicacao.pendentes], ['concluido', ENVIANDO, null, []]); assert.equal(f.publicacao.contas.spc_yt.link, NO_AR.link); for (const k of ['criando', 'publicarAgora', 'perdido']) assert.equal(k in f.publicacao, false, k);
    assert.equal(comoEsta(f, { agora: AGORA }).texto, 'Confira nas suas redes'); assert.equal(esperandoVoce(f, {}), false);
  }
});
test('esperando os números, ou no meio da leitura: fica com os links, a data e os números que já tinha', t => {
  for (const etapa of ['aguardando-numeros', 'analise']) for (const leituras of [[], [LEITURA]]) {
    const em = iso(-50 * H), f = migrar(t, ficha(etapa, { publicacao: publicacao({ publicadoEm: em, pedido: { contas: [], quando: null }, contas: { spc_ig: NO_AR, spc_tt: conta('falhou', { plataforma: 'tiktok', erro: 'x' }) } }), analise: { proxima: etapa === 'analise' ? '48h' : null, leituras, tentarEm: 5, semNumerosDesde: 4 } }));
    assert.deepEqual([f.etapa, f.nota], ['concluido', NUMEROS]); assert.deepEqual(f.analise, { proxima: null, leituras }); assert.equal(f.publicacao.contas.spc_ig.link, NO_AR.link); assert.deepEqual(dataDe(f), { em, de: 'publicado' }); assert.equal(comoEsta(f, { agora: AGORA }).texto, 'No ar'); assert.match(quandoFoi(f), /^Publicado em/);
    // The lesson of a reading that is already there still waits for her.
    if (leituras.length) assert.equal(aplicar(f, { tipo: 'decidiu-aprendizado', marco: '48h', decisao: 'aprovar' }).analise.leituras[0].decisao, 'aprovado');
  }
});
test('nada do que foi pra Prontos espera por ela, e Editar de novo não leva o aviso', t => {
  const c = casa(t); for (const [i, etapa] of ['agendado', 'publicando', 'aguardando-numeros', 'analise'].entries()) c.por({ ...ficha(etapa, i > 1 ? { publicacao: publicacao({ publicadoEm: iso(-H), contas: { spc_ig: NO_AR } }) } : {}), id: `v${i}` }); c.abrir();
  assert.deepEqual(itensEsperando({ videos: c.store.listar() }), []);
  const { guardada, nova } = separarVersao(c.store.carregar('v2'), { idDaGuardada: 'g', tema: 'T (versão 2)', texto: 'mais curto' }); assert.equal(guardada.nota, NUMEROS); assert.deepEqual([nova.etapa, nova.publicacao, 'nota' in nova], ['editando', null, false]);
});

// ---- what stays as it was ----
test('concluído por ele, e tudo que é do Zernio: nem um byte muda', t => {
  const doZernio = { servico: 'zernio', chave: 'z0' };
  for (const f of [ficha('concluido', { publicacao: publicacao({ publicadoEm: iso(-H), contas: { spc_ig: NO_AR } }) }), ficha('concluido', { publicacao: null }), ficha('aprovacao-pacote', { publicacao: null, envioAnterior: { semResposta: false } }),
    ...['publicando', 'agendado', 'aguardando-numeros', 'analise', 'aprovacao-pacote'].map(etapa => ficha(etapa, { publicacao: publicacao(doZernio), envioAnterior: { semResposta: false }, tardios: [{ nome: 'v:1', em: 1, contas: [], ...doZernio }] })),
    ficha('aprovacao-pacote', { publicacao: publicacao(doZernio), envioAnterior: { semResposta: true, em: 5, contas: [], ...doZernio } }), ficha('aprovacao-pacote', { publicacao: null, envioAnterior: { semResposta: false, saiu: { em: iso(0), redes: [] }, registro: { nome: 'v:1', contas: {}, ...doZernio } } })]) {
    const c = casa(t); c.por(f); const antes = c.noDisco(); c.abrir(); assert.equal(c.noDisco(), antes, f.etapa);
  }
});

// ---- in another step ----
const APROVAR = { tipo: 'aprovou', publicar: { chave: 'z0', contas: [{ id: 'acc_ig', plataforma: 'instagram', usuario: '@ana' }], quando: null } };
test('voltou pra aprovação depois de um erro: continua, diz de quem era o erro, e o próximo envio é do Zernio e sem rastro do antigo', t => {
  const f = migrar(t, ficha('aprovacao-pacote', { publicacao: publicacao({ erro: 'A hora marcada já passou.', postIds: [] }), envioAnterior: { semResposta: false, em: 5, contas: ['spc_ig'], chave: 'c0', nome: 'v:0' } }));
  assert.equal(f.etapa, 'aprovacao-pacote'); assert.deepEqual(f.envioAnterior, { semResposta: false }); assert.deepEqual(f.publicacao.por, POR); assert.equal('nota' in f, false);
  const g = aplicar(f, APROVAR); assert.deepEqual([g.etapa, g.publicacao.servico, g.publicacao.chave, g.publicacao.tentativas, 'por' in g.publicacao], ['publicando', 'zernio', 'z0', 1, false]); assert.deepEqual(g.envioAnterior, { semResposta: false });
});
test('ninguém sabe se o envio antigo saiu: a pergunta continua, o sim vale, e a dúvida não some depois', t => {
  for (const onde of ['envioAnterior', 'tardios']) for (const em of [5, undefined]) {
    const perdido = { em, contas: ['spc_ig'], chave: 'c0' }, velha = onde === 'tardios' ? { tardios: [{ nome: 'v:1', ...perdido }] } : { envioAnterior: { semResposta: true, ...perdido } }, f = migrar(t, ficha('aprovacao-pacote', velha));
    const [x] = semNoticia(f, { chave: 'z0', contas: [] }); assert.deepEqual(x.por, POR); assert.ok(x.em > 0); assert.throws(() => aplicar(f, APROVAR), /pelo Post for Me/);
    const sabe = ['Post for Me ' + (x.nome ?? '') + ' ' + x.em], g = aplicar(f, { ...APROVAR, publicar: { ...APROVAR.publicar, sabe } }); assert.equal(g.etapa, 'publicando');
    const h = aplicar(g, { tipo: 'concluiu', dados: { publicacao: { ...g.publicacao, tentativas: 2, postIds: ['p'], pendentes: [] } } }); assert.equal(h.tardios.length, 1); assert.deepEqual([h.tardios[0].por, h.tardios[0].arriscou], [POR, true]); assert.equal('envioAnterior' in h, false);
  }
});
test('o envio do Zernio que falha não apaga a dúvida do antigo', t => {
  const f = migrar(t, ficha('aprovacao-pacote', { envioAnterior: { semResposta: true, contas: ['spc_ig'], chave: 'c0' } })), [x] = semNoticia(f, {}), sabe = [`Post for Me  ${x.em}`];
  let g = aplicar(f, { ...APROVAR, publicar: { ...APROVAR.publicar, sabe } }); g = aplicar(g, { tipo: 'falhou', mensagem: 'x', semResposta: false }); g = aplicar(g, { tipo: 'voltar-pra-aprovacao' }); assert.deepEqual([...(g.tardios ?? []), g.envioAnterior].filter(y => y.por).length, 1);
});
test('o envio antigo que saiu: ela ainda diz o que fazer, e "Já saiu" termina sem esperar números', t => {
  const saiu = { em: iso(-H), redes: [{ plataforma: 'instagram', usuario: '@ana' }] }, f = migrar(t, ficha('aprovacao-pacote', { publicacao: null, tentativasPublicacao: 1, envioAnterior: { semResposta: false, saiu, registro: { nome: 'v:1', contas: { spc_ig: NO_AR, spc_yt: conta('esperando', { plataforma: 'youtube' }) }, chave: 'c0' } } }));
  assert.deepEqual(envioQueSaiu(f), saiu); assert.throws(() => aplicar(f, APROVAR), /já saiu/);
  const g = aplicar(f, { tipo: 'ja-saiu' }); assert.deepEqual([g.etapa, g.nota, g.publicacao.contas.spc_yt.status, g.publicacao.contas.spc_ig.link], ['concluido', NUMEROS, 'manual', NO_AR.link]); assert.deepEqual(g.publicacao.por, POR); assert.equal(dataDe(g).em, saiu.em);
  const h = aplicar(aplicar(f, { tipo: 'publicar-mesmo-assim' }), APROVAR); assert.equal(h.etapa, 'publicando'); assert.equal('saiu' in h.envioAnterior, false);
});
test('a dúvida do antigo numa ficha que já é do Zernio, ou já concluída: só ela é marcada', t => {
  const nova = publicacao({ servico: 'zernio', chave: 'z0' }), velho = { nome: 'v:1', em: 5, contas: ['spc_ig'], chave: 'c0', arriscou: true }, seu = { nome: 'v:2', em: 6, contas: [], servico: 'zernio' };
  for (const etapa of ['agendado', 'concluido']) { const antes = ficha(etapa, { publicacao: nova, tardios: [velho, seu] }), f = migrar(t, antes); assert.deepEqual(f, { ...antes, tardios: [{ ...velho, por: POR }, seu] }); }
});

// ---- opening again, or halfway ----
test('abrir de novo, queda no meio e ficha quebrada: o fim é o mesmo', t => {
  const casos = { a: ficha('agendado'), b: ficha('publicando'), c: ficha('aprovacao-pacote', { envioAnterior: { semResposta: true, chave: 'c0' } }), d: ficha('analise', { analise: { proxima: '7d', leituras: [LEITURA] } }) };
  const montar = () => { const c = casa(t); fs.writeFileSync(c.config, '{"postForMe":"pfm_chave_de_teste_123","redes":["a"],"motor":"claude"}'); for (const [id, f] of Object.entries(casos)) c.por({ ...f, id }); return c; }, tudo = c => [fs.readFileSync(c.config, 'utf8'), ...Object.keys(casos).map(c.noDisco)];
  const inteira = montar(); inteira.abrir(); const certo = tudo(inteira); inteira.abrir(AGORA + 900 * H); assert.deepEqual(tudo(inteira), certo, 'a segunda abertura não muda nada');
  for (let ate = 0; ate < 4; ate++) {
    const c = montar(), { salvar } = c.store; let n = 0; c.store.salvar = (...a) => { if (n++ === ate) throw Object.assign(new Error('sem luz'), { code: 'EIO' }); return salvar.apply(c.store, a); };
    const { error } = console; console.error = () => {}; try { c.abrir(); } finally { console.error = error; } assert.notDeepEqual(tudo(c), certo); c.store.salvar = salvar; c.abrir(); assert.deepEqual(tudo(c), certo, `parou na ${ate}`);
  }
  const c = montar(); for (const [id, texto] of [['quebrada', '{"etapa":"agen'], ['nada', 'null'], ['torta', '{"id":"torta","etapa":"agendado","publicacao":"x","tardios":7,"envioAnterior":[]}']]) { fs.mkdirSync(c.store.pasta(id)); fs.writeFileSync(path.join(c.store.pasta(id), 'ficha.json'), texto); } fs.mkdirSync(path.join(c.store.videosDir, 'vazia'));
  c.abrir(); assert.deepEqual(tudo(c), certo); assert.equal(c.noDisco('quebrada'), '{"etapa":"agen');
});

// ---- through the real server ----
test('pelo servidor: abriu esta versão com fichas dele e o Zernio ligado: nada é mandado, nada é perguntado, e tudo aparece em Prontos', async t => {
  const chave = 'c0', conta = (status, mais = {}) => ({ spc_tt: { plataforma: 'tiktok', usuario: '@teste', status, postId: 'sp_9', idNaRede: null, link: null, erro: null, ...mais } }), pub = (quando, contas, mais = {}) => ({ pedido: { contas: [TT], quando }, tentativas: 1, postIds: ['sp_9'], contas, pendentes: [], publicadoEm: null, erro: null, chave, ...mais });
  const PASSOU = { agendado: { etapa: 'agendado', publicacao: pub(emDias(2), conta('esperando')), tardios: [{ nome: 'agendado:0', em: 1, contas: ['spc_tt'], chave }] }, enviando: { etapa: 'publicando', publicacao: { ...pub(null, conta('enviando', { postId: null })), postIds: [], pendentes: ['spc_tt'] } },
    parado: { etapa: 'publicando', erro: { sala: 'postagem', mensagem: 'x', em: 1 }, publicacao: { ...pub(null, conta('enviando', { postId: null })), pendentes: ['spc_tt'], criando: { em: 1, chave } } }, numeros: { etapa: 'aguardando-numeros', publicacao: pub(null, conta('publicado', { idNaRede: 'r' }), { publicadoEm: daqui(-49 * H) }), analise: { proxima: null, leituras: [] } },
    lendo: { etapa: 'analise', publicacao: pub(null, conta('publicado', { idNaRede: 'r' }), { publicadoEm: daqui(-49 * H) }), analise: { proxima: '48h', leituras: [] } } };
  const s = await subirOficina(t, { relogio: { intervaloMs: 1e9 }, antes({ por, dados }) { for (const [id, f] of Object.entries(PASSOU)) por(f, id); por({ publicacao: null, envioAnterior: { semResposta: true, em: Date.now() - H, contas: ['spc_tt'], chave } }, 'duvida'); const c = path.join(dados, 'config.json'); fs.writeFileSync(c, JSON.stringify({ ...JSON.parse(fs.readFileSync(c, 'utf8')), postForMe: 'pfm_chave_de_teste_123', redes: ['spc_tt'] })); } });
  await s.quieto(); await s.volta(); const { videos, conexoes } = await s.estado(); for (const id of Object.keys(PASSOU)) { const v = videos.find(x => x.id === id); assert.equal(v.etapa, 'concluido', id); assert.ok(v.nota, id); }
  assert.deepEqual([conexoes, s.zernio.posts.length], [{ zernio: true }, 0]); assert.deepEqual(s.zernio.chamadas.map(c => c.caminho).filter(c => c.includes('/posts')), [], 'nada foi perguntado ao Zernio'); assert.equal(s.ficha('duvida').envioAnterior.semResposta, true, 'não achar no Zernio não quer dizer nada');
  // The doubt is still hers, and with her yes the next one goes by Zernio.
  const aprovar = () => s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(4) } }, 'duvida'), r = await aprovar(); assert.deepEqual([r.status, r.codigo], [409, 'pode-haver-outro']); s.dizerSim(); assert.equal((await aprovar()).status, 200); await s.quieto(); await s.volta(); const f = s.ficha('duvida'); assert.deepEqual([f.etapa, f.publicacao.servico, f.tardios.length, s.zernio.vivos().length], ['agendado', 'zernio', 1, 1]);
});
