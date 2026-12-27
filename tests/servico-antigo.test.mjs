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
const dia = q => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(q)) + ' às ' + new Date(q).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const AGENDADO = q => `Este post foi agendado pelo Post for Me, que a Oficina não usa mais. Ele estava marcado lá pra ${dia(q)}; só dá pra mudar ou cancelar em app.postforme.dev.`;
const CANCELANDO = q => `Este post foi agendado pelo Post for Me, que a Oficina não usa mais. Você pediu pra cancelar o de ${dia(q)}, e o cancelamento não foi confirmado. Confira em app.postforme.dev se ele ainda está marcado.`;
const PERDIDO = q => `Este post estava sendo enviado pelo Post for Me, que a Oficina não usa mais. Confira nas suas redes e em app.postforme.dev antes de postar de novo: ele pode estar marcado lá pra ${dia(q)}.`;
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
    const f = migrar(t, ficha('agendado', { dataPlanejada: iso(5 * H), publicacao: publicacao({ servico, desistiu: { em: AGORA, visto: false }, conferirData: AGORA }) })), quando = iso(48 * H), AVISO = AGENDADO(quando);
    assert.deepEqual([f.etapa, f.nota, f.erro, f.dataPlanejada], ['concluido', AVISO, null, null]); assert.deepEqual(f.publicacao, { ...publicacao(), por: POR });
    assert.deepEqual(dataDe(f), { em: quando, de: 'agendado' }); assert.deepEqual(comoEsta(f, { agora: AGORA }), { cor: 'agendado', texto: 'Agendado', nota: 'Fora da Oficina' }); assert.equal(podeMudarData(f, AGORA), AVISO);
    assert.equal(comoEditarDeNovo(f).ajuste, AVISO, 'outra versão sairia ao lado dele'); assert.equal(marcadosNaSemana([f], Date.parse(quando) - H), 1); assert.match(quandoFoi(f), /^Agendado pra .*, fora da Oficina$/); assert.match(notaDoPost(f), /app\.postforme\.dev/);
    // Its day came: nobody here knows if it went out.
    const depois = AGORA + 50 * H; assert.deepEqual(comoEsta(f, { agora: depois }), { cor: 'pronto', texto: 'Confira nas suas redes', nota: '' }); assert.deepEqual(dataDe(f), { em: quando, de: 'agendado' });
    for (const tipo of ['cancelando', 'cancelou-agendamento', 'republicar', 'ja-saiu', 'nao-postei']) assert.throws(() => aplicar(f, { tipo, conta: 'spc_ig', em: 1 }), tipo);
  }
});
test('agendado que já tinha passado da hora, ou mandado na hora: não se diz que continua marcado', t => {
  for (const quando of [null, iso(-H)]) { const f = migrar(t, ficha('agendado', { publicacao: publicacao({ pedido: { contas: [], quando } }) })); assert.deepEqual([f.etapa, f.nota], ['concluido', ENVIANDO]); assert.equal(comoEsta(f, { agora: AGORA }).texto, 'Confira nas suas redes'); assert.equal(quandoFoi(f), 'Confira nas suas redes'); }
});
test('agendado com o cancelamento sem resposta: manda conferir lá se ele ainda está marcado', t => {
  const quando = iso(48 * H), f = migrar(t, ficha('agendado', { publicacao: publicacao({ cancelando: AGORA }) })); assert.deepEqual([f.etapa, f.nota, 'cancelando' in f.publicacao], ['concluido', CANCELANDO(quando), false]);
  assert.deepEqual(comoEsta(f, { agora: AGORA }), { cor: 'agendado', texto: 'Pode estar agendado', nota: 'Fora da Oficina' }); assert.match(quandoFoi(f), /^Pode estar agendado pra .*, fora da Oficina$/); assert.equal(podeMudarData(f, AGORA), CANCELANDO(quando));
});
const EM_MEIO = (mais = {}) => publicacao({ postIds: [], contas: { spc_ig: conta('enviando', { postId: null }) }, pendentes: ['spc_ig'], ...mais }), PASSOS = (...notas) => notas.map((nota, i) => ({ em: AGORA - H + i * 1000, etapa: nota.startsWith('voltou') ? 'aprovacao-pacote' : 'publicando', nota }));
const APROVOU = 'aprovado pra publicar', FALHOU = 'falhou', VOLTOU = 'voltou pra aprovação', erro = mensagem => ({ sala: 'postagem', mensagem, em: AGORA - H }), SEM_NOTICIA = 'Não consegui falar com o Post for Me.', DA_CHAVE = 'A chave do Post for Me não funcionou.';
test('publicando, e ninguém sabe se foi criado: nunca é mandado de novo, e o aviso diz onde conferir e a data que tinha', t => {
  const quando = iso(48 * H);
  for (const [nome, mais, p] of [['fechada no meio, sem criando (até a 0.11.0)', {}, {}], ['fechada no meio da criação', {}, { criando: { em: 1, chave: 'c0' }, publicarAgora: true }], ['criação sem resposta', { erro: erro(SEM_NOTICIA), historico: PASSOS(APROVOU, FALHOU) }, { criando: null, semResposta: true, perdido: { em: 1 } }],
    ['0.9.0, sem resposta', { erro: erro(SEM_NOTICIA), historico: PASSOS(APROVOU, FALHOU) }, {}], ['0.9.0, resposta que não diz nada', { erro: erro('O Post for Me recusou o pedido.'), historico: PASSOS(APROVOU, FALHOU) }, {}],
    ['recusa depois de uma perdida', { erro: erro(DA_CHAVE), historico: PASSOS(APROVOU, FALHOU, 'tentar de novo', FALHOU) }, {}], ['a de antes ainda sem resposta', { envioAnterior: { semResposta: true, em: 5 } }, { criando: null, semResposta: false }]]) {
    for (const [q, nota, cor] of [[quando, PERDIDO(quando), 'Pode estar agendado'], [null, ENVIANDO, 'Confira nas suas redes'], [iso(-H), ENVIANDO, 'Confira nas suas redes']]) {
      const f = migrar(t, ficha('publicando', { ...mais, publicacao: EM_MEIO({ pedido: { contas: [], quando: q }, ...p }) })); assert.deepEqual([f.etapa, f.nota, f.erro, f.publicacao.pendentes], ['concluido', nota, null, []], nome);
      for (const k of ['criando', 'publicarAgora', 'perdido']) assert.equal(k in f.publicacao, false, k); assert.equal(comoEsta(f, { agora: AGORA }).texto, cor, nome); assert.equal(quandoFoi(f).startsWith(cor), true, nome); assert.equal(esperandoVoce(f, {}), false);
      assert.equal(comoEsta(f, { agora: AGORA + 50 * H }).texto, 'Confira nas suas redes');
    }
  }
});
test('publicando, com a certeza de que nada foi criado: volta pra aprovação, sem dúvida e com o dia que tinha, e o próximo envio é do Zernio', t => {
  const quando = iso(48 * H);
  for (const [nome, mais, p] of [['ainda na fila (0.12.0)', {}, { criando: null }], ['chave recusada', { erro: erro(DA_CHAVE), historico: PASSOS(APROVOU, FALHOU) }, { criando: null, semResposta: false }], ['chave recusada (0.9.0)', { erro: erro(DA_CHAVE), historico: PASSOS(APROVOU, FALHOU) }, {}],
    ['sem o vídeo exportado (0.9.0)', { erro: erro('Não achei o vídeo exportado (edit/final.mp4). Exporte de novo na sala de Edição.'), historico: PASSOS(APROVOU, FALHOU) }, {}], ['recusado (0.11.0)', { erro: erro('x'), historico: PASSOS(APROVOU, FALHOU) }, { semResposta: false }]]) {
    const f = migrar(t, ficha('publicando', { ...mais, publicacao: EM_MEIO(p) })); assert.deepEqual([f.etapa, f.erro, 'nota' in f, f.dataPlanejada, f.envioAnterior], ['aprovacao-pacote', null, false, quando, { semResposta: false }], nome); assert.match(f.publicacao.erro, /não chegou a sair/); assert.equal(comoEsta(f, { agora: AGORA }).texto, 'Não saiu');
    const g = aplicar(f, APROVAR); assert.deepEqual([g.etapa, g.publicacao.servico, g.publicacao.pendentes], ['publicando', 'zernio', ['acc_ig']], nome);
  }
});
test('chave recusada (0.9.0) muito depois do clique: a Oficina pode ter fechado no meio do envio, e a dúvida fica', t => {
  const longe = PASSOS(APROVOU, FALHOU); longe.at(-2).em = longe.at(-1).em - 61_000;
  const f = migrar(t, ficha('publicando', { erro: erro(DA_CHAVE), historico: longe, publicacao: EM_MEIO({}) }));
  assert.equal(f.etapa, 'concluido'); assert.match(f.nota, /antes de postar de novo/);
  const perto = PASSOS(APROVOU, FALHOU); perto.at(-2).em = perto.at(-1).em - 59_000;
  assert.equal(migrar(t, ficha('publicando', { erro: erro(DA_CHAVE), historico: perto, publicacao: EM_MEIO({}) })).etapa, 'aprovacao-pacote');
});
test('publicando de novo numa rede só, que não saiu: as outras ficam no ar, e ela aparece como a que falta', t => {
  const f = migrar(t, ficha('publicando', { erro: erro(DA_CHAVE), historico: PASSOS('tentar de novo numa rede', FALHOU), publicacao: publicacao({ publicadoEm: iso(-H), pendentes: ['spc_yt'], criando: null, semResposta: false, contas: { spc_ig: NO_AR, spc_yt: conta('enviando', { plataforma: 'youtube', postId: null }) } }) }));
  assert.deepEqual([f.etapa, f.nota, f.publicacao.contas.spc_ig, f.publicacao.contas.spc_yt.status, f.publicacao.contas.spc_yt.erro], ['concluido', NUMEROS, NO_AR, 'falhou', DA_CHAVE]);
});
test('uma rede que não saiu não some: o aviso diz qual e por quê, e "Postar na mão" resolve', t => {
  const falhou = conta('falhou', { plataforma: 'youtube', usuario: 'Ana', erro: 'Video too short' });
  for (const etapa of ['aguardando-numeros', 'agendado']) {
    const f = migrar(t, ficha(etapa, { publicacao: publicacao({ publicadoEm: iso(-H), pedido: { contas: [], quando: null }, contas: { spc_ig: NO_AR, spc_yt: falhou } }) })); assert.equal(f.etapa, 'concluido');
    const [item] = itensEsperando({ videos: [f] }); assert.deepEqual([item.sala, item.falta, item.erro], ['postagem', 'Resolver', true]); assert.equal(comoEsta(f, { agora: AGORA }).texto, 'Deu erro');
    const tela = notaDoPost(f); assert.match(tela, /YouTube · Ana · não saiu nesta rede<div class="erro">[^<]*Video too short/); assert.match(tela, /data-acao="postar-na-mao" data-conta="spc_yt"/); assert.doesNotMatch(tela, /tentar-rede/); assert.throws(() => aplicar(f, { tipo: 'republicar', conta: 'spc_yt' }));
    const g = aplicar(f, { tipo: 'postar-na-mao', conta: 'spc_yt' }); assert.deepEqual([g.etapa, g.publicacao.contas.spc_yt.status, itensEsperando({ videos: [g] })], ['concluido', 'manual', []]); assert.doesNotMatch(notaDoPost(g), /postar-na-mao/); assert.equal(comoEsta(g, { agora: AGORA }).texto, 'No ar');
  }
  const z = ficha('concluido', { publicacao: publicacao({ servico: 'zernio', contas: { spc_yt: falhou } }) }); assert.throws(() => aplicar(z, { tipo: 'postar-na-mao', conta: 'spc_yt' }), 'do Zernio, concluído, segue como era');
});
test('esperando os números, ou no meio da leitura: fica com os links, a data e os números que já tinha', t => {
  for (const etapa of ['aguardando-numeros', 'analise']) for (const leituras of [[], [LEITURA]]) {
    const em = iso(-50 * H), f = migrar(t, ficha(etapa, { publicacao: publicacao({ publicadoEm: em, pedido: { contas: [], quando: null }, contas: { spc_ig: NO_AR, spc_tt: conta('manual', { plataforma: 'tiktok' }) } }), analise: { proxima: etapa === 'analise' ? '48h' : null, leituras, tentarEm: 5, semNumerosDesde: 4 } }));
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
  let g = aplicar(f, { ...APROVAR, publicar: { ...APROVAR.publicar, sabe } }); g = aplicar(g, { tipo: 'falhou', mensagem: 'x', semResposta: false }); g = aplicar(g, { tipo: 'voltar-pra-aprovacao' }); const velhas = [...(g.tardios ?? []), g.envioAnterior].filter(y => y.por);
  assert.equal(velhas.length, 1); assert.equal(velhas[0].semResposta, true, 'o que o Zernio diz do envio dele não diz nada do antigo');
});
test('perdido numa versão que não escrevia a dúvida, e de volta na aprovação: ela é perguntada antes de aprovar', t => {
  const voltou = { historico: PASSOS(APROVOU, FALHOU, VOLTOU) }, em = PASSOS(APROVOU, FALHOU)[1].em;
  for (const mensagem of [SEM_NOTICIA, 'O Post for Me recusou o pedido.', 'O Post for Me não confirmou o envio. Tente de novo.', "Cannot read properties of null (reading 'id')", 'O envio anterior ficou sem resposta. Espere uns 3 minutos antes de tentar de novo, pra não sair duas vezes.', 'Algo deu errado.']) {
    const f = migrar(t, ficha('aprovacao-pacote', { ...voltou, publicacao: EM_MEIO({ tentativas: 0, erro: mensagem }) })); assert.deepEqual(f.envioAnterior, { semResposta: true, em, contas: ['spc_ig'], por: POR }, mensagem); assert.throws(() => aplicar(f, APROVAR), /pelo Post for Me/, mensagem);
    const [x] = semNoticia(f, { chave: 'z0', contas: [] }), g = aplicar(f, { ...APROVAR, publicar: { ...APROVAR.publicar, sabe: [`Post for Me  ${x.em}`] } }); assert.equal(g.etapa, 'publicando');
  }
  // Approved by hand since then, or edited again: the ficha has nothing of it but the history.
  for (const [etapa, notas] of [['pronto-pra-postar', ['aprovado']], ['editando', ['editar de novo']]]) { const { dataPlanejada, ...antes } = ficha(etapa, { historico: [...voltou.historico, ...PASSOS(...notas)], publicacao: null }); assert.equal(migrar(t, antes).envioAnterior?.semResposta, true, etapa); }
  // What is known not to have gone out asks nothing, and what was found out neither.
  for (const mais of [{ publicacao: EM_MEIO({ erro: 'A legenda passa do limite do TikTok.' }) }, { publicacao: EM_MEIO({ erro: DA_CHAVE }) }, { publicacao: publicacao({ erro: 'O Post for Me não conseguiu postar: x' }), historico: [...PASSOS(APROVOU, FALHOU), { em: AGORA, etapa: 'aprovacao-pacote', nota: 'publicação falhou' }] }]) {
    const f = migrar(t, ficha('aprovacao-pacote', { ...voltou, ...mais })); assert.equal(f.envioAnterior?.semResposta ?? false, false); assert.equal(aplicar(f, APROVAR).etapa, 'publicando');
  }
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
test('pelo servidor: a ficha que não deu pra gravar na abertura é tentada de novo antes de qualquer envio, e enquanto não der nada sai nem é aprovado', async t => {
  const contas = { spc_tt: { plataforma: 'tiktok', usuario: '@teste', status: 'enviando', postId: null, idNaRede: null, link: null, erro: null } }, base = { pedido: { contas: [TT], quando: emDias(2) }, tentativas: 0, postIds: [], contas, pendentes: ['spc_tt'], publicadoEm: null, erro: null }, { salvar } = FichasStore.prototype, { error } = console;
  t.after(() => { FichasStore.prototype.salvar = salvar; console.error = error; });
  for (const vezes of [1, Infinity]) {
    const falhas = {}; let ligada = false; console.error = () => {};
    FichasStore.prototype.salvar = function (f, o) { if (ligada && o?.jaNoDisco && (falhas[f.id] ?? 0) < vezes) { falhas[f.id] = (falhas[f.id] ?? 0) + 1; throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); } return salvar.call(this, f, o); };
    const s = await subirOficina(t, { relogio: { intervaloMs: 1e9 }, antes({ por }) { por({ etapa: 'publicando', publicacao: base, historico: PASSOS(APROVOU) }); por({ publicacao: { ...base, erro: SEM_NOTICIA }, historico: PASSOS(APROVOU, FALHOU, VOLTOU) }, 'b'); ligada = true; } });
    await s.quieto(); await s.volta(); assert.deepEqual(Object.keys(falhas).sort(), ['b', 'post']); assert.equal(s.ficha('b').envioAnterior, undefined);
    const f = s.ficha(), aprovar = () => s.pedir('evento', { tipo: 'aprovou', publicar: { contas: [TT], quando: emDias(3) } }, 'b');
    if (vezes === 1) assert.deepEqual([f.etapa, f.publicacao.por], ['concluido', POR], 'tentada de novo antes do envio');
    else { assert.equal(f.etapa, 'publicando'); assert.match(f.erro.mensagem, /não conseguiu atualizar este post/); assert.equal(f.publicacao.semResposta, true);
      for (const pedido of [() => s.pedir('evento', { tipo: 'voltar-pra-aprovacao' }), aprovar]) { const r = await pedido(); assert.equal(r.status, 409); assert.match(r.erro, /não conseguiu atualizar este post/); assert.doesNotMatch(r.erro, /aprove de novo|não usa mais/i); }
      ligada = false; await s.pedir('evento', { tipo: 'tentar-de-novo' }); assert.equal(s.ficha().etapa, 'concluido'); }
    // It can be written now: the first click settles it, and says so; the next one asks what has to be asked.
    let r = await aprovar(); assert.deepEqual([r.status, r.codigo], [409, undefined]); assert.match(r.erro, /acabou de atualizar/); r = await aprovar(); assert.equal(r.codigo, 'pode-haver-outro'); assert.match(r.erro, /não usa mais o Post for Me/);
    assert.equal(s.zernio.posts.length, 0); FichasStore.prototype.salvar = salvar; console.error = error;
  }
});
