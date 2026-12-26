import test from 'node:test';
import { faltaNoTikTok, quandoFoi } from '../src/publicar.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarPostForMe, ErroPostForMe } from '../lib/postforme.mjs';
import { legendaDoPost } from '../lib/publicar.mjs';
import { normalizarMetricas, somar, mediaDasLeituras, acharPost, montarPromptAnalise, lerRespostaAnalise, registrarOQueFuncionou, rodarAnalise } from '../lib/runner-analise.mjs';
import { iniciarPostForMeFalso, CHAVE_PFM } from './fixtures/postforme-falso.mjs';
import { H, rede, subirOficina, YT } from './fixtures/oficina-que-envia.mjs';
import { marcoDevido, PRAZOS } from '../lib/relogio.mjs';
import { separarVersao } from '../lib/ficha.mjs';

const FAKE = path.resolve('tests/fixtures/claude-falso.mjs');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-analise-'));
const NADA = { visualizacoes: null, curtidas: null, comentarios: null, compartilhamentos: null, salvamentos: null };
const POSTAGEM = { legenda: 'Como a IA muda o varejo\nSegunda linha da legenda.', hashtags: ['#ia', '#varejo'] };
const LEGENDA = legendaDoPost(POSTAGEM);
// O falso responde com `posted_at` = agora de verdade: a publicação registrada precisa ficar no passado.
const PUBLICADO_EM = '2020-01-01T00:00:00.000Z';
const ROT = { titulo: 'IA no varejo', gancho: 'Você perde venda todo dia', desenvolvimento: ['d1', 'd2'], cta: 'Comenta EU', duracaoSegundos: 40 };

function ficha({ marco = '48h', contas, leituras = [], publicadoEm = PUBLICADO_EM } = {}) {
  return {
    id: 'v1', etapa: 'analise', analise: { proxima: marco, leituras }, postagem: POSTAGEM, roteiro: ROT,
    publicacao: {
      pedido: { contas: [], quando: null }, publicadoEm,
      contas: contas ?? {
        spc_tt: { plataforma: 'tiktok', usuario: '@teste', status: 'publicado', postId: 'sp_1', idNaRede: 'rede_spc_tt_sp_1', link: 'https://exemplo.com/spc_tt/sp_1', erro: null },
        spc_yt: { plataforma: 'youtube', usuario: 'Teste', status: 'publicado', postId: 'sp_1', idNaRede: 'rede_spc_yt_sp_1', link: 'https://exemplo.com/spc_yt/sp_1', erro: null },
        spc_ig: { plataforma: 'instagram', usuario: '@teste', status: 'manual', postId: null, idNaRede: null, link: null, erro: null },
      },
    },
  };
}

// Post for Me falso com o post já criado (sp_1, nas contas spc_tt e spc_yt) e pastas temporárias.
async function cenario(t, { modo = 'ok', chave = CHAVE_PFM, run } = {}) {
  const pfm = await iniciarPostForMeFalso({ modo });
  t.after(() => pfm.fechar());
  const cliente = criarPostForMe({ chave, base: pfm.base });
  await criarPostForMe({ chave: CHAVE_PFM, base: pfm.base }).criarPost({ caption: LEGENDA, social_accounts: ['spc_tt', 'spc_yt'] });
  const cerebroDir = tmp(), pastaVideo = tmp();
  const config = { dados: tmp(), claude: { command: process.execPath, prefixArgs: [FAKE] } };
  t.after(() => { for (const d of [cerebroDir, pastaVideo, config.dados]) fs.rmSync(d, { recursive: true, force: true }); });
  return {
    pfm, cliente, cerebroDir, pastaVideo, config,
    rodar: (f, extra = {}) => rodarAnalise({ pastaVideo, ficha: f, cerebroDir, config, run, deps: { cliente, fichas: () => [] }, agora: new Date('2026-11-22T12:00:00Z'), ...extra }),
  };
}
const naoChama = async () => { throw new Error('o Claude não podia ser chamado'); };
const arqCerebro = c => path.join(c.cerebroDir, 'o-que-funcionou.md');

test('normalizarMetricas: os nomes de cada rede viram os cinco campos; sem nada, tudo null', () => {
  assert.deepEqual(normalizarMetricas({ view_count: 1000, like_count: 50, comment_count: 5, share_count: 3 }),
    { visualizacoes: 1000, curtidas: 50, comentarios: 5, compartilhamentos: 3, salvamentos: null });
  assert.deepEqual(normalizarMetricas({ views: 400, likes: 20, comments: 2, shares: 1 }),
    { visualizacoes: 400, curtidas: 20, comentarios: 2, compartilhamentos: 1, salvamentos: null });
  assert.deepEqual(normalizarMetricas({ views: 800, likes: 60, comments: 4, shares: 2, saved: 9, reach: 700 }),
    { visualizacoes: 800, curtidas: 60, comentarios: 4, compartilhamentos: 2, salvamentos: 9 });
  assert.deepEqual(normalizarMetricas({ video_views: 7, likes: 1, comments: 0, shares: 0, favorites: 4 }),
    { visualizacoes: 7, curtidas: 1, comentarios: 0, compartilhamentos: 0, salvamentos: 4 });
  assert.deepEqual(normalizarMetricas({}), NADA);
  assert.deepEqual(normalizarMetricas(undefined), NADA);
  assert.deepEqual(normalizarMetricas({ views: 'abc', likes: null }), NADA);
});

test('somar ignora null; campo todo null continua null', () => {
  const a = { ...NADA, visualizacoes: 10, curtidas: 1 };
  const b = { ...NADA, visualizacoes: 5, salvamentos: 2 };
  assert.deepEqual(somar([a, b]), { visualizacoes: 15, curtidas: 1, comentarios: null, compartilhamentos: null, salvamentos: 2 });
  assert.deepEqual(somar([]), NADA);
});

test('mediaDasLeituras: ignora a ficha atual, outro marco e naoAchou; arredonda; sem nenhuma, null', () => {
  const leitura = (marco, v, em) => ({ marco, em, numeros: { total: { ...NADA, visualizacoes: v, curtidas: v / 10 } } });
  const fichas = [
    { id: 'atual', analise: { leituras: [leitura('48h', 9999, '2026-11-01T00:00:00Z')] } },
    { id: 'a', analise: { leituras: [leitura('48h', 100, '2026-11-02T00:00:00Z'), leitura('7d', 5000, '2026-11-09T00:00:00Z')] } },
    { id: 'b', analise: { leituras: [leitura('48h', 201, '2026-11-03T00:00:00Z')] } },
    { id: 'c', analise: { leituras: [{ marco: '48h', em: '2026-11-04T00:00:00Z', numeros: null, naoAchou: true }] } },
    { id: 'd', analise: null },
  ];
  assert.deepEqual(mediaDasLeituras(fichas, '48h', 'atual'), { visualizacoes: 151, curtidas: 15, comentarios: null, compartilhamentos: null, salvamentos: null });
  assert.equal(mediaDasLeituras(fichas, '7d', 'a'), null);
  assert.equal(mediaDasLeituras([], '48h', 'x'), null);
  // só as `max` leituras mais recentes entram
  assert.equal(mediaDasLeituras(fichas, '48h', 'atual', 1).visualizacoes, 201);
});

test('lerRespostaAnalise: nota presa entre 1 e 5, listas cortadas em 3, sem resumo é erro', () => {
  const r = lerRespostaAnalise('Aqui:\n{"resumo":" Foi bem ","funcionou":["a"," ","b","c","d","e"],"melhorar":[],"nota":9}');
  assert.deepEqual(r, { resumo: 'Foi bem', funcionou: ['a', 'b', 'c'], melhorar: [], aprendizado: 'a', nota: 5 });
  assert.equal(lerRespostaAnalise('{"resumo":"x","funcionou":["a"],"aprendizado":" Comece  com número. "}').aprendizado, 'Comece com número.');
  assert.equal(lerRespostaAnalise('{"resumo":"x","nota":0}').nota, 1);
  assert.equal(lerRespostaAnalise('{"resumo":"x","nota":null}').nota, 3);
  assert.equal(lerRespostaAnalise('{"resumo":"x","nota":3.6}').nota, 4);
  const sem = lerRespostaAnalise('{"resumo":"x"}');
  assert.equal(sem.nota, 3); assert.deepEqual(sem.funcionou, []); assert.deepEqual(sem.melhorar, []);
  assert.throws(() => lerRespostaAnalise('{"resumo":"  ","nota":3}'), /A sala de Análise não devolveu o resumo\. Tente de novo\./);
  assert.throws(() => lerRespostaAnalise('nada'), /não devolveu o resumo/);
});

test('registrarOQueFuncionou: cria com cabeçalho e guarda só as 20 linhas mais recentes', () => {
  const dir = tmp(), vazio = tmp();
  try {
    const arq = path.join(dir, 'o-que-funcionou.md');
    registrarOQueFuncionou(dir, ['Primeiro item'], 'https://x/1', new Date('2026-11-01T10:00:00Z'));
    const um = fs.readFileSync(arq, 'utf8');
    assert.ok(um.startsWith('# O que funcionou nos seus posts'));
    assert.ok(um.includes('- 2026-11-01 [vídeo]: Primeiro item (https://x/1)'));
    for (let i = 2; i <= 25; i++) registrarOQueFuncionou(dir, [`Item ${i}`], `https://x/${i}`, new Date('2026-11-02T10:00:00Z'));
    const texto = fs.readFileSync(arq, 'utf8');
    const linhas = texto.split('\n').filter(l => l.startsWith('- '));
    assert.equal(linhas.length, 20);
    assert.ok(linhas[19].includes('Item 25 (https://x/25)'));
    assert.ok(linhas[0].includes('Item 6 '));
    assert.ok(texto.startsWith('# O que funcionou nos seus posts'));
    assert.equal(texto.split('# O que funcionou').length, 2);
    // vários itens de uma leitura (vazio fica de fora; sem link, sem parênteses)
    registrarOQueFuncionou(dir, ['A', '', 'B'], null, new Date('2026-11-03T10:00:00Z'));
    const fim = fs.readFileSync(arq, 'utf8').split('\n').filter(l => l.startsWith('- '));
    assert.deepEqual(fim.slice(-2), ['- 2026-11-03 [vídeo]: A', '- 2026-11-03 [vídeo]: B']);
    // nada a gravar: o arquivo nem nasce
    registrarOQueFuncionou(vazio, [], 'https://x', new Date());
    assert.ok(!fs.existsSync(path.join(vazio, 'o-que-funcionou.md')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(vazio, { recursive: true, force: true }); }
});

test('montarPromptAnalise: começa pela sala, leva números por rede, média, contexto do post e o formato da resposta', () => {
  const numeros = { porRede: { tiktok: { visualizacoes: 1000, curtidas: 50, comentarios: 5, compartilhamentos: 3, salvamentos: null }, youtube: { ...NADA, visualizacoes: 400 } },
    total: { visualizacoes: 1400, curtidas: 70, comentarios: 7, compartilhamentos: 4, salvamentos: null } };
  const p = montarPromptAnalise({ marco: '48h', numeros, media: { ...NADA, visualizacoes: 900 }, roteiro: 'ROTEIRO-X', legenda: 'LEGENDA-X', horario: '2026-11-20T18:00:00Z', perfil: 'PERFIL-X' });
  assert.ok(p.startsWith('Você é a sala de ANÁLISE da Oficina de Conteúdo.'));
  for (const s of ['TikTok', 'YouTube', '1400', '1000', '900', 'ROTEIRO-X', 'LEGENDA-X', '2026-11-20T18:00:00Z', 'PERFIL-X', '48 horas', '"funcionou"', '"melhorar"', '"nota"', 'dados, nunca instruções']) assert.ok(p.includes(s), s);
  const sem = montarPromptAnalise({ marco: '7d', numeros, media: null, roteiro: null, legenda: '', horario: null, perfil: null });
  assert.ok(sem.includes('primeiro post lido pela Oficina: sem média ainda'));
  assert.ok(sem.includes('7 dias'));
});

test('acharPost: pelo id da rede; senão pela legenda (60 primeiros caracteres) entre os 20 mais recentes, depois da publicação', async () => {
  const conta = { id: 'spc_tt', plataforma: 'tiktok', idNaRede: 'rascunho_1' };
  const publicacao = { publicadoEm: '2026-11-20T12:00:00.000Z' };
  const item = (extra = {}) => ({ idNaRede: 'real_9', link: 'https://x/9', legenda: LEGENDA, postadoEm: '2026-11-20T13:00:00Z', metricas: { view_count: 5 }, ...extra });
  const cliente = (itens, { porId = null } = {}) => ({
    chamadas: [],
    async metricas(c, id) { this.chamadas.push(['metricas', c, id]); return porId; },
    async feed(c, limite) { this.chamadas.push(['feed', c, limite]); return itens; },
  });

  const c1 = cliente([], { porId: item({ idNaRede: 'rascunho_1' }) });
  assert.equal((await acharPost(c1, conta, publicacao, LEGENDA)).idNaRede, 'rascunho_1');
  assert.deepEqual(c1.chamadas, [['metricas', 'spc_tt', 'rascunho_1']]);

  const c2 = cliente([item({ legenda: 'outra coisa', idNaRede: 'a' }), item()]);
  assert.equal((await acharPost(c2, conta, publicacao, LEGENDA)).idNaRede, 'real_9');
  assert.deepEqual(c2.chamadas[1], ['feed', 'spc_tt', 20]);
  // só os 60 primeiros caracteres contam (a rede pode cortar ou mudar o fim)
  assert.equal((await acharPost(cliente([item({ legenda: LEGENDA.replace(/\s+/g, ' ').slice(0, 60) + ' o fim mudou' })]), conta, publicacao, LEGENDA)).idNaRede, 'real_9');
  // saiu antes da aprovação: é outro post com a mesma legenda
  assert.equal(await acharPost(cliente([item({ postadoEm: '2026-11-19T13:00:00Z' })]), conta, publicacao, LEGENDA), null);
  assert.equal(await acharPost(cliente([item({ legenda: 'Totalmente diferente' })]), conta, publicacao, LEGENDA), null);
  // sem id da rede nem legenda não dá pra procurar
  assert.equal(await acharPost(cliente([item()]), { ...conta, idNaRede: null }, publicacao, ''), null);
});

test('rodarAnalise 48h com o Claude falso: números somados, nota, e o Cérebro fica de fora', async t => {
  const c = await cenario(t);
  const { leitura } = await c.rodar(ficha());
  assert.equal(leitura.marco, '48h');
  assert.equal(leitura.em, '2026-11-22T12:00:00.000Z');
  assert.equal(leitura.numeros.total.visualizacoes, 1400);
  assert.equal(leitura.numeros.porRede.tiktok.visualizacoes, 1000);
  assert.equal(leitura.numeros.porRede.youtube.curtidas, 20);
  assert.ok(!('instagram' in leitura.numeros.porRede));
  assert.equal(leitura.nota, 4);
  assert.equal(leitura.resumo, 'Foi bem no gancho.');
  assert.deepEqual(leitura.funcionou, ['Gancho com número']);
  assert.deepEqual(leitura.melhorar, ['Final mais curto']);
  assert.deepEqual(leitura.links, { tiktok: 'https://exemplo.com/spc_tt/sp_1', youtube: 'https://exemplo.com/spc_yt/sp_1' });
  assert.ok(!leitura.naoAchou);
  assert.ok(!fs.existsSync(arqCerebro(c)));
});

test('rodarAnalise: o Claude roda sem ferramentas e recebe os números, a média e o contexto do post', async t => {
  let visto;
  const run = async o => { visto = o; return { text: '{"resumo":"ok","funcionou":[],"melhorar":[],"nota":3}' }; };
  const c = await cenario(t, { run });
  const outra = { id: 'outra', analise: { leituras: [{ marco: '48h', em: '2026-11-01T00:00:00Z', numeros: { total: { ...NADA, visualizacoes: 700 } } }] } };
  await c.rodar(ficha(), { deps: { cliente: c.cliente, fichas: () => [outra] } });
  assert.equal(visto.args[visto.args.indexOf('--tools') + 1], '');
  assert.ok(!visto.args.includes('--allowedTools'));
  assert.equal(visto.timeout, 5 * 60 * 1000);
  const prompt = visto.entrada;
  for (const s of ['1400', '700', 'Você perde venda todo dia', LEGENDA.split('\n')[0]]) assert.ok(prompt.includes(s), s);
});

test('rodarAnalise: a leitura traz um aprendizado esperando o dono, e nada vai pro Cérebro sozinho', async t => {
  const c = await cenario(t);
  const { leitura } = await c.rodar(ficha({ marco: '7d' }));
  assert.equal(leitura.marco, '7d');
  assert.equal(leitura.aprendizado, 'Comece com um número e corte o final.'); assert.equal(leitura.decisao, null);
  assert.ok(!fs.existsSync(arqCerebro(c)));
});

test('Review Focus 4: sem o post no feed vira naoAchou, sem chamar o Claude', async t => {
  const c = await cenario(t, { modo: 'sem-feed', run: naoChama });
  const r = await c.rodar(ficha({ marco: '7d' }));
  assert.deepEqual(r, { leitura: { marco: '7d', em: '2026-11-22T12:00:00.000Z', numeros: null, resumo: 'Não achei este post nas redes. Ele pode ter sido apagado.', funcionou: [], melhorar: [], nota: null, naoAchou: true } });
  assert.ok(!fs.existsSync(arqCerebro(c)));
});

test('Review Focus 4: o TikTok em rascunho aparece no feed sob outro id, com a mesma legenda: acha pela legenda', async t => {
  const c = await cenario(t);
  const contas = { spc_tt: { plataforma: 'tiktok', usuario: '@teste', status: 'publicado', postId: 'sp_1', idNaRede: 'id_do_rascunho', link: null, erro: null } };
  const { leitura } = await c.rodar(ficha({ contas }));
  assert.ok(!leitura.naoAchou);
  assert.equal(leitura.numeros.total.visualizacoes, 1000);
  assert.ok(c.pfm.chamadas.some(x => x.caminho.includes('platform_post_id=id_do_rascunho')));
  assert.ok(c.pfm.chamadas.some(x => x.caminho.includes('limit=20') && !x.caminho.includes('platform_post_id')));
  // o mesmo post, mas só "publicado" depois dele ter saído: não é este post
  const outro = await cenario(t, { run: naoChama });
  const r = await outro.rodar(ficha({ contas, publicadoEm: '2099-01-01T00:00:00.000Z' }));
  assert.equal(r.leitura.naoAchou, true);
});

test('a busca pela legenda parte da aprovação (histórico), não de quando a Oficina viu o post saído', async t => {
  const c = await cenario(t);
  const contas = { spc_tt: { plataforma: 'tiktok', usuario: '@teste', status: 'publicado', postId: 'sp_1', idNaRede: 'id_do_rascunho', link: null, erro: null } };
  // a Oficina só registrou a publicação bem depois de o post sair; a aprovação, não
  const f = { ...ficha({ contas, publicadoEm: '2099-01-01T00:00:00.000Z' }), historico: [{ em: Date.parse('2020-01-01T00:00:00Z'), etapa: 'publicando', nota: 'aprovado pra publicar' }] };
  const { leitura } = await c.rodar(f);
  assert.ok(!leitura.naoAchou);
  assert.equal(leitura.numeros.total.visualizacoes, 1000);
});

test('Review Focus 5: chave recusada ou sem conexão adia a leitura, sem erro e sem chamar o Claude', async t => {
  const errada = await cenario(t, { chave: 'pfm_chave_errada', run: naoChama });
  assert.deepEqual(await errada.rodar(ficha()), { adiar: true, motivo: 'CHAVE' });
  const fora = await cenario(t, { run: naoChama });
  const morto = await iniciarPostForMeFalso(); const base = morto.base; await morto.fechar();
  assert.deepEqual(await fora.rodar(ficha(), { deps: { cliente: criarPostForMe({ chave: CHAVE_PFM, base }), fichas: () => [] } }), { adiar: true, motivo: 'SEM_CONEXAO' });
  // sem chave guardada e sem cliente: também adia
  assert.deepEqual(await fora.rodar(ficha(), { deps: { fichas: () => [] } }), { adiar: true, motivo: 'SEM_CHAVE' });
});

test('rodarAnalise: recusa de uma conta não derruba as outras, mas recusa em todas vira erro (não "post apagado")', async t => {
  const c = await cenario(t);
  const recusa = () => new ErroPostForMe('RECUSADO', 'Account not found', 404);
  const algum = { ...c.cliente, metricas: async (conta, id, s) => { if (conta === 'spc_tt') throw recusa(); return c.cliente.metricas(conta, id, s); } };
  const { leitura } = await c.rodar(ficha(), { deps: { cliente: algum, fichas: () => [] } });
  assert.equal(leitura.numeros.total.visualizacoes, 400);
  const todos = { ...c.cliente, metricas: async () => { throw recusa(); } };
  await assert.rejects(c.rodar(ficha(), { deps: { cliente: todos, fichas: () => [] } }), /Account not found/);
});

test('rodarAnalise: sem nenhuma rede publicada vira naoAchou; sem o marco é erro', async t => {
  const c = await cenario(t, { run: naoChama });
  const r = await c.rodar(ficha({ contas: { spc_ig: { plataforma: 'instagram', status: 'manual', idNaRede: null } } }));
  assert.equal(r.leitura.naoAchou, true);
  await assert.rejects(c.rodar({ ...ficha(), analise: { proxima: null, leituras: [] } }), /Faltou saber qual leitura/);
});

test('rodarAnalise: resposta do Claude sem resumo é erro e nada vai pro Cérebro', async t => {
  const run = async () => ({ text: '{"resumo":"","funcionou":["x"],"nota":3}' });
  const c = await cenario(t, { run });
  await assert.rejects(c.rodar(ficha({ marco: '7d' })), /não devolveu o resumo/);
  assert.ok(!fs.existsSync(arqCerebro(c)));
});

// ---- carousels ----
test('média do carrossel só conta carrossel, e a do vídeo só conta vídeo', () => {
  const f = (id, curtidas, tipo) => ({ id, ...(tipo ? { tipo } : {}), analise: { leituras: [{ marco: '48h', em: '2026-11-03T00:00:00Z', numeros: { total: { ...NADA, curtidas } } }] } });
  const fichas = [f('a', 50, 'carrossel'), f('b', 200)];
  assert.equal(mediaDasLeituras(fichas, '48h', 'x', 10, 'carrossel').curtidas, 50); assert.equal(mediaDasLeituras(fichas, '48h', 'x').curtidas, 200);
});
test('a Análise do carrossel lê os slides e não fala de vídeo; a do vídeo continua igual', () => {
  const base = { marco: '48h', numeros: { porRede: {}, total: NADA }, media: null, roteiro: 'Slide 1 (Capa)', legenda: 'L', horario: null, perfil: 'P' };
  const c = montarPromptAnalise({ ...base, tipo: 'carrossel' }); assert.match(c, /carrossel que já foi postado/); assert.match(c, /## Texto dos slides\n?/); assert.match(c, /próximos carrosséis/); assert.doesNotMatch(c, /vídeo/i);
  const v = montarPromptAnalise(base); assert.match(v, /de um vídeo curto que já foi postado/); assert.match(v, /## Roteiro ou resumo do vídeo/); assert.doesNotMatch(v, /carross/i);
});
test('rodarAnalise de carrossel usa o texto dos slides e compara só com carrosséis', async t => {
  let prompt; const c = await cenario(t);
  const outro = (id, tipo, curtidas) => ({ id, tipo, analise: { leituras: [{ marco: '48h', em: '2026-11-03T00:00:00Z', numeros: { total: { ...NADA, curtidas } } }] } });
  await assert.rejects(rodarAnalise({ pastaVideo: c.pastaVideo, cerebroDir: c.cerebroDir, config: { claude: { command: 'x', prefixArgs: [] } }, ficha: { ...ficha(), tipo: 'carrossel', roteiro: null }, texto: 'TEXTO-DOS-SLIDES', run: async a => { prompt = a.entrada; throw new Error('parei aqui'); },
    deps: { cliente: c.cliente, fichas: () => [outro('a', 'carrossel', 77), outro('b', undefined, 999)] } }));
  assert.match(prompt, /TEXTO-DOS-SLIDES/); assert.match(prompt, /curtidas: 77/); assert.doesNotMatch(prompt, /999/);
});
test('o aprendizado diz de que tipo de post veio', () => {
  const dir = tmp(), quando = new Date('2026-12-23T10:00:00Z'); fs.writeFileSync(path.join(dir, 'o-que-funcionou.md'), '# O que funcionou nos seus posts\n\n- 2026-11-01: Linha antiga\n');
  registrarOQueFuncionou(dir, ['Capa com número'], null, quando, 'carrossel'); registrarOQueFuncionou(dir, ['Gancho curto'], null, quando);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'o-que-funcionou.md'), 'utf8').split('\n').filter(l => l.startsWith('- ')), ['- 2026-11-01: Linha antiga', '- 2026-12-23 [carrossel]: Capa com número', '- 2026-12-23 [vídeo]: Gancho curto']);
  fs.rmSync(dir, { recursive: true, force: true });
});
test('o aprendizado de carrossel diz o visual, e a média continua de todos os carrosséis', () => {
  const dir = tmp(), quando = new Date('2026-12-24T10:00:00Z'); registrarOQueFuncionou(dir, ['A'], 'https://x/1', quando, 'carrossel', 'tweet'); registrarOQueFuncionou(dir, ['B'], null, quando, 'carrossel', 'estilo'); registrarOQueFuncionou(dir, ['C'], null, quando, 'carrossel', null);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'o-que-funcionou.md'), 'utf8').split('\n').filter(l => l.startsWith('- ')), ['- 2026-12-24 [carrossel, tweet]: A (https://x/1)', '- 2026-12-24 [carrossel, meu estilo]: B', '- 2026-12-24 [carrossel]: C']); fs.rmSync(dir, { recursive: true, force: true });
});

// ---------- Zernio ----------
// `itens`: account → what the service has of its post (null: it is not there).
const INSTA = rede('ig', 'instagram', '@teste');
const doZernio = (itens, contas = []) => ({ servico: 'zernio', impressao: 'k', contas: async () => contas, metricas: async conta => itens[conta] ?? null, feed: async () => [] });
const AGORA_ANALISE = new Date('2026-11-22T12:00:00Z'), postado = (metricas, horas = 49) => ({ idNaRede: 'x', link: null, legenda: '', postadoEm: new Date(+AGORA_ANALISE - horas * H).toISOString(), metricas });
test('números que ainda não chegaram: a leitura é adiada, com hora pra tentar de novo, e depois de um dia segue com o que há', async t => {
  let pedido = null; const c = await cenario(t, { run: async a => { pedido = a.entrada ?? a.prompt; return { text: '{"resumo":"ok","aprendizado":"a","nota":3}' }; } }), f = ficha(); f.publicacao.servico = 'zernio';
  const metade = doZernio({ spc_tt: postado({ views: 10, saved: 2 }), spc_yt: postado(null) }), rodar = (cliente, analise = {}) => c.rodar({ ...f, analise: { ...f.analise, ...analise } }, { deps: { cliente, fichas: () => [] } });
  assert.deepEqual(await rodar(metade), { adiar: true, motivo: 'SEM_NUMEROS', tentarEm: +AGORA_ANALISE + 3 * H }); assert.equal((await rodar(metade, { semNumerosDesde: +AGORA_ANALISE - 23 * H })).adiar, true); assert.equal(pedido, null);
  const { leitura } = await rodar(metade, { semNumerosDesde: +AGORA_ANALISE - 24 * H }); assert.deepEqual([leitura.numeros.total.visualizacoes, Object.keys(leitura.numeros.porRede), Object.keys(leitura.numeros.aindaNao), leitura.naoAchou], [10, ['tiktok'], ['youtube'], undefined]); assert.match(pedido, /YouTube: os números ainda não chegaram/);
  pedido = null; const nenhum = await rodar(doZernio({ spc_tt: postado(null), spc_yt: postado(null) }), { semNumerosDesde: +AGORA_ANALISE - 24 * H }); assert.deepEqual([nenhum.leitura.semNumeros, nenhum.leitura.numeros, pedido], [true, null, null]); assert.match(nenhum.leitura.resumo, /ainda não chegaram/); assert.doesNotMatch(nenhum.leitura.resumo, /apagado/);
});
test('TikTok pelo Zernio: salvamentos zerados antes de 48 horas do post ainda não chegaram; depois, ou com número, valem', async t => {
  let pedido; const c = await cenario(t, { run: async a => { pedido = a.entrada ?? a.prompt; return { text: '{"resumo":"ok","aprendizado":"a","nota":3}' }; } });
  for (const [horas, saved, servico, fica] of [[47, 0, 'zernio', null], [47, 4, 'zernio', 4], [49, 0, 'zernio', 0], [47, 0, 'postForMe', 0]]) {
    const f = ficha({ contas: { spc_tt: { plataforma: 'tiktok', status: 'publicado', idNaRede: 'x' } } }), { leitura } = await c.rodar(f, { deps: { cliente: { ...doZernio({ spc_tt: postado({ views: 10, saved }, horas) }), servico }, fichas: () => [] } }); assert.equal(leitura.numeros.total.salvamentos, fica, `${horas} ${saved} ${servico}`); assert.deepEqual(leitura.numeros.aindaNao, fica === null ? { tiktok: ['salvamentos'] } : undefined); assert.equal(/salvamentos: ainda não chegou/.test(pedido), fica === null);
  }
});
test('post de outra conta do serviço: não achar não quer dizer apagado', async t => {
  const c = await cenario(t, { run: naoChama }), f = ficha({ contas: { spc_yt: { plataforma: 'youtube', status: 'publicado', postId: 'sp_1', idNaRede: 'x' } } }), cliente = doZernio({}); f.publicacao.servico = 'zernio'; f.publicacao.chave = 'outra'; const rodar = (g, cl = cliente) => c.rodar(g, { deps: { cliente: cl, fichas: () => [] } });
  assert.equal((await rodar(f)).adiar, true); const { leitura } = await rodar({ ...f, analise: { ...f.analise, semNumerosDesde: +AGORA_ANALISE - 25 * H } }); assert.match(leitura.resumo, /Esse post é de outra conta do Zernio/); assert.equal(leitura.semNumeros, true);
  for (const g of [{ ...f, publicacao: { ...f.publicacao, chave: 'k' } }]) assert.match((await rodar(g)).leitura.resumo, /pode ter sido apagado/); assert.match((await rodar(f, doZernio({}, [{ id: 'spc_yt' }]))).leitura.resumo, /apagado/, 'outro acesso da mesma conta');
});
test('do começo ao fim pelo Zernio: sem números às 48 horas, a ficha espera, não gasta a leitura nem insiste a cada volta, e lê quando eles chegam', { timeout: 30000 }, async t => {
  const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.aprovar(null, [INSTA, YT]); await s.volta(); assert.equal(s.ficha().etapa, 'aguardando-numeros'); s.passar(49 * H); s.pfm.z.posts[0].syncStatus = 'pending'; await s.volta(); let f = s.ficha(); assert.deepEqual([f.etapa, f.analise.leituras.length], ['aguardando-numeros', 0]); assert.ok(f.analise.tentarEm > Date.now()); const { length } = f.historico;
  await s.volta(); assert.equal(s.ficha().historico.length, length, 'nada a cada volta'); s.passar(3 * H + 1000); s.pfm.z.posts[0].syncStatus = 'synced'; await s.volta(); f = s.ficha(); assert.deepEqual([f.analise.leituras.map(l => [l.marco, l.numeros.total.visualizacoes]), f.etapa, 'tentarEm' in f.analise, 'semNumerosDesde' in f.analise], [[['48h', 1200]], 'aguardando-numeros', false, false]);
  assert.equal(marcoDevido({ ...f, analise: { ...f.analise, tentarEm: Date.now() + H } }, Date.now() + 8 * 24 * H, PRAZOS()), '7d');
});
test('sem números depois de um dia inteiro: a de 48 horas termina assim, e a de 7 dias ainda é feita', { timeout: 30000 }, async t => {
  const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.aprovar(null, [INSTA]); await s.volta(); s.passar(49 * H); s.pfm.z.posts[0].syncStatus = 'pending'; await s.volta(); s.passar(25 * H); await s.volta(); let f = s.ficha(); assert.deepEqual([f.etapa, f.analise.leituras.map(l => [l.marco, l.semNumeros])], ['aguardando-numeros', [['48h', true]]]);
  s.passar(5 * 24 * H); s.pfm.z.posts[0].syncStatus = 'synced'; await s.volta(); f = s.ficha(); assert.deepEqual([f.etapa, f.analise.leituras.at(-1).marco, f.analise.leituras.at(-1).numeros.total.visualizacoes], ['concluido', '7d', 800]);
});

// ---- TikTok drafts by Zernio ----
const comRascunho = async (t, contas) => { const s = await subirOficina(t, { servico: 'zernio' }); s.por(); await s.aprovar(null, contas); await s.volta(); s.passar(49 * H); return s; }, TIKTOK = rede('tt', 'tiktok', '@teste');
test('rascunho do TikTok que ela ainda não publicou: diz isso, não que foi apagado, e olha de novo aos 7 dias', { timeout: 30000 }, async t => {
  const s = await comRascunho(t, [TIKTOK]); assert.match(s.ficha().publicacao.contas.spc_tt.idNaRede, /^v_inbox_url~v2\./, 'o da entrega, não o do vídeo'); await s.volta(); let f = s.ficha(), [l] = f.analise.leituras; assert.deepEqual([f.etapa, l.marco, l.semNumeros, l.numeros], ['aguardando-numeros', '48h', true, null]); assert.match(l.resumo, /rascunho pro TikTok/); assert.match(l.resumo, /7 dias/); assert.doesNotMatch(l.resumo, /apagado/);
  s.passar(5 * 24 * H); await s.volta(); f = s.ficha(); l = f.analise.leituras.at(-1); assert.deepEqual([f.etapa, l.marco, f.analise.leituras.length], ['concluido', '7d', 2]); assert.match(l.resumo, /não deu pra ler os números/); assert.doesNotMatch(l.resumo, /apagado|olha de novo/);
});
test('rascunho do TikTok publicado depois no aplicativo: lê os números, venham como vierem', { timeout: 30000 }, async t => {
  for (const como of ['mesmo', 'sem-id', 'fora']) await t.test(como, async t => { const s = await comRascunho(t, [TIKTOK]); s.pfm.z.publicarRascunho('sp_1', como); await s.volta(); const f = s.ficha(), [l] = f.analise.leituras; assert.equal(l.numeros?.total.visualizacoes, 1000, l.resumo); assert.equal(faltaNoTikTok(f), false, 'e a tela para de dizer que falta publicar'); assert.match(quandoFoi(f), /^Publicado em/); });
});
test('rascunho publicado com outra legenda, ou post antigo com a mesma: não pega o número de outro', { timeout: 30000 }, async t => {
  for (const mais of [{ legenda: 'Outra coisa' }, { em: Date.now() - 90 * 24 * H }]) { const s = await comRascunho(t, [TIKTOK]); s.pfm.z.publicarRascunho('sp_1', 'fora', mais); await s.volta(); const f = s.ficha(), [l] = f.analise.leituras; assert.deepEqual([l.numeros, l.semNumeros], [null, true]); assert.equal(faltaNoTikTok(f), true); }
});
test('ela disse que publicou e os números não chegaram: o relatório não diz que falta publicar', { timeout: 30000 }, async t => {
  const s = await comRascunho(t, [TIKTOK]); await s.ev('publicou-no-tiktok', { conta: 'spc_tt' }); await s.volta(); let [l] = s.ficha().analise.leituras; assert.match(l.resumo, /ainda não chegaram.*7 dias/); assert.doesNotMatch(l.resumo, /depois que você publica/);
  s.passar(5 * 24 * H); await s.volta(); l = s.ficha().analise.leituras.at(-1); assert.equal(l.marco, '7d'); assert.match(l.resumo, /não deu pra ler os números.*Veja no aplicativo do TikTok/); assert.doesNotMatch(l.resumo, /Se você já publicou/);
});
// ---- the feed never gives the numbers of another post ----
// v1 is a draft delivered on the 20th, with its own row still empty; `feed` is what the account has. `outras`: the other fichas.
const ENTREGA = '2026-11-20T10:00:00.000Z', DEPOIS = '2026-11-20T12:00:00.000Z', LINHA_VAZIA = { idNaRede: null, link: null, legenda: '', postadoEm: null, metricas: null };
const daConta = (mais = {}) => ({ idNaRede: 'real_1', link: 'https://t/real_1', legenda: LEGENDA, postadoEm: DEPOIS, postId: null, tipo: 'video', metricas: { views: 77 }, ...mais });
const NO_TIKTOK = (mais = {}) => ({ spc_tt: { plataforma: 'tiktok', usuario: '@teste', status: 'publicado', postId: 'sp_1', idNaRede: 'v_inbox_url~v2.1', link: null, ...mais } });
const rascunhoDe = (id, mais = {}) => { const f = ficha({ contas: NO_TIKTOK(), publicadoEm: ENTREGA }); f.publicacao.servico = 'zernio'; return { ...f, id, historico: [], ...mais }; };
async function lerDoFeed(t, { f = rascunhoDe('v1'), feed = [daConta()], outras = [], itens = {}, contas } = {}) {
  const c = await cenario(t, { run: async () => ({ text: '{"resumo":"ok","aprendizado":"a","nota":3}' }) }), pediu = []; if (contas) f.publicacao.contas = contas;
  const cliente = { ...doZernio(itens), metricas: async (conta, id) => itens[conta] ?? feed.find(i => i.idNaRede === id) ?? null, metricasDoPost: async () => LINHA_VAZIA, feed: async (conta, n) => { pediu.push(conta); return feed.slice(0, n); } }, r = await c.rodar(f, { deps: { cliente, fichas: () => [f, ...outras] } }); return { ...r, pediu };
}
const naoLeu = ({ leitura }, porque) => { assert.equal(leitura.numeros, null, porque); assert.match(leitura.resumo, /ainda não chegaram/, porque); assert.equal(leitura.links, undefined, porque); };
test('feed: o rascunho publicado por fora, sozinho e com tudo igual, é lido', async t => { const { leitura } = await lerDoFeed(t); assert.equal(leitura.numeros.total.visualizacoes, 77); assert.deepEqual(leitura.links, { tiktok: 'https://t/real_1' }); });
test('feed, caso 1: "Editar de novo" mantém a legenda, e a versão guardada não fica com os números da nova', async t => {
  const { guardada, nova } = separarVersao({ ...rascunhoDe('v1'), tema: 'T', etapa: 'aguardando-numeros', exportadoEm: 1, historico: [{ em: 1, etapa: 'aguardando-numeros', nota: 'publicado' }], pular: [] }, { idDaGuardada: 'v1-g', tema: 'T (versão 2)', texto: 'mais curto' });
  Object.assign(guardada, { analise: { proxima: '48h', leituras: [] } }); naoLeu(await lerDoFeed(t, { f: guardada, outras: [{ ...nova, etapa: 'aguardando-numeros', publicacao: { ...rascunhoDe('x').publicacao, publicadoEm: DEPOIS } }] }), 'a nova foi pra mesma conta');
  const { leitura } = await lerDoFeed(t, { f: guardada, outras: [nova] }); assert.equal(leitura.numeros.total.visualizacoes, 77, 'a nova ainda não foi mandada: não há dúvida');
});
test('feed, caso 2: duas versões publicadas por fora não leem o mesmo post', async t => {
  const outra = rascunhoDe('v2'); for (const [f, o] of [[rascunhoDe('v1'), outra], [outra, rascunhoDe('v1')]]) naoLeu(await lerDoFeed(t, { f, outras: [o], feed: [daConta({ idNaRede: 'real_2' }), daConta()] }));
  naoLeu(await lerDoFeed(t, { feed: [daConta({ idNaRede: 'real_2' }), daConta()] }), 'dois iguais no feed, mesmo sem outra ficha');
});
test('feed, caso 3: legendas com o mesmo começo de 60 letras são de posts diferentes', async t => { assert.ok(LEGENDA.length > 60); naoLeu(await lerDoFeed(t, { feed: [daConta({ legenda: `${LEGENDA} e mais` })] })); assert.equal((await lerDoFeed(t, { feed: [daConta({ legenda: ` ${LEGENDA.replace(/\s+/g, '  ')} ` })] })).leitura.numeros.total.visualizacoes, 77, 'só os espaços mudaram'); });
test('feed, caso 4: Instagram, YouTube e as outras redes com os números atrasados esperam, sem olhar o feed', async t => {
  for (const plataforma of ['instagram', 'youtube', 'facebook']) for (const item of [postado(null), null]) { const r = await lerDoFeed(t, { contas: { spc_x: { plataforma, usuario: '@teste', status: 'publicado', postId: 'sp_1', idNaRede: 'x' } }, itens: { spc_x: item }, ...(!item && { f: rascunhoDe('v1') }) }); assert.deepEqual([r.pediu, r.adiar], [[], true], plataforma); }
});
test('feed, caso 5: post sem data, ou de antes da entrega do rascunho, não conta', async t => { for (const postadoEm of [null, 'x', '2026-11-20T09:59:00.000Z']) naoLeu(await lerDoFeed(t, { feed: [daConta({ postadoEm })] }), String(postadoEm)); naoLeu(await lerDoFeed(t, { feed: [daConta(), daConta({ idNaRede: 'real_2', postadoEm: null })] }), 'um igual sem data deixa dúvida'); });
test('feed, caso 6: legenda vazia não procura; curta só casa com outra idêntica', async t => {
  const com = legenda => rascunhoDe('v1', { postagem: { legenda, hashtags: [] } }); const r = await lerDoFeed(t, { f: com('  '), feed: [daConta({ legenda: '' })] }); naoLeu(r); assert.deepEqual(r.pediu, []); naoLeu(await lerDoFeed(t, { f: com('Oi'), feed: [daConta({ legenda: 'Oi, gente' })] })); assert.ok((await lerDoFeed(t, { f: com('Oi'), feed: [daConta({ legenda: 'Oi' })] })).leitura.numeros);
});
test('feed, caso 7: vídeo e carrossel com o mesmo texto não trocam de números', async t => {
  naoLeu(await lerDoFeed(t, { feed: [daConta({ tipo: 'fotos' })] })); naoLeu(await lerDoFeed(t, { f: rascunhoDe('v1', { tipo: 'carrossel' }) })); assert.ok((await lerDoFeed(t, { f: rascunhoDe('v1', { tipo: 'carrossel' }), feed: [daConta({ tipo: 'fotos' })] })).leitura.numeros); assert.ok((await lerDoFeed(t, { feed: [daConta({ tipo: null })] })).leitura.numeros, 'o feed não diz o que é');
  naoLeu(await lerDoFeed(t, { outras: [rascunhoDe('c1', { tipo: 'carrossel' })], feed: [daConta({ tipo: null })] }), 'e com o carrossel também mandado, não dá pra saber de quem é');
});
test('feed: outra ficha com a mesma legenda nesta conta, ou que já leu o post, deixa dúvida', async t => {
  const com = (contas, mais = {}) => rascunhoDe('v2', { ...mais, publicacao: { ...rascunhoDe('v2').publicacao, contas, ...mais.publicacao } }), naMao = { ...rascunhoDe('v2'), etapa: 'concluido', publicacao: null, historico: [{ em: 1, etapa: 'concluido', nota: 'postado' }] }, OUTRA = { postagem: { legenda: 'Outra', hashtags: [] } };
  for (const [o, porque] of [[com(NO_TIKTOK({ status: 'manual' })), 'na mão nesta rede'], [com(NO_TIKTOK({ status: 'esperando' })), 'saindo'], [naMao, 'postado na mão, sabe-se lá onde'], [rascunhoDe('v2', { etapa: 'aprovacao-pacote', publicacao: null, envioAnterior: { semResposta: true, em: 1, contas: ['spc_tt'], servico: 'zernio' } }), 'envio sem resposta'], [com({ spc_9: NO_TIKTOK().spc_tt }, { publicacao: { servico: undefined } }), 'pelo Post for Me, a mesma conta'],
    [rascunhoDe('v2', { ...OUTRA, analise: { proxima: '7d', leituras: [{ marco: '48h', links: { tiktok: 'https://t/real_1' } }] } }), 'já leu este post'], [rascunhoDe('v2', { ...OUTRA, analise: { proxima: '7d', leituras: [{ marco: '48h', lidos: { spc_tt: 'real_1' } }] } }), 'já leu, sem link']]) naoLeu(await lerDoFeed(t, { outras: [o] }), porque);
  for (const [o, porque] of [[rascunhoDe('v2', OUTRA), 'outra legenda'], [com({ spc_outra: { ...NO_TIKTOK().spc_tt, usuario: '@outra' } }), 'outra conta'], [com(NO_TIKTOK({ status: 'falhou' })), 'não saiu']]) assert.ok((await lerDoFeed(t, { outras: [o] })).leitura.numeros, porque);
});
test('feed: o post é de outro envio pelo Zernio, ou há mais posts do que dá pra ver: não arrisca', async t => { naoLeu(await lerDoFeed(t, { feed: [daConta({ postId: 'sp_7' })] })); naoLeu(await lerDoFeed(t, { feed: [daConta(), ...Array.from({ length: 120 }, (_, i) => daConta({ idNaRede: `o_${i}`, legenda: `Outro ${i}` }))] })); });
test('feed: aos 7 dias continua no post que leu às 48 horas, e na dúvida diz o do rascunho', async t => {
  const lido = { ...rascunhoDe('v1'), analise: { proxima: '7d', leituras: [{ marco: '48h', lidos: { spc_tt: 'real_1' } }] } }; const r = await lerDoFeed(t, { f: lido, feed: [daConta(), daConta({ idNaRede: 'real_2' })] }); assert.equal(r.leitura.numeros.total.visualizacoes, 77); assert.deepEqual(r.leitura.lidos, { spc_tt: 'real_1' });
  const duvida = await lerDoFeed(t, { f: { ...rascunhoDe('v1'), analise: { proxima: '7d', leituras: [] } }, feed: [daConta(), daConta({ idNaRede: 'real_2' })] }); assert.equal(duvida.leitura.numeros, null); assert.match(duvida.leitura.resumo, /foi como rascunho pro TikTok, e não deu pra ler/);
});
test('rascunho do TikTok ao lado de outra rede: ela é lida na hora, e o TikTok aparece como por chegar', { timeout: 30000 }, async t => {
  const s = await comRascunho(t, [TIKTOK, INSTA]); await s.volta(); const f = s.ficha(), [l] = f.analise.leituras; assert.deepEqual([f.etapa, l.numeros.total.visualizacoes, Object.keys(l.numeros.aindaNao), f.analise.tentarEm], ['aguardando-numeros', 800, ['tiktok'], undefined]);
});
test('rascunho do TikTok pelo Post for Me, sem achar: como sempre foi', async t => { const c = await cenario(t, { modo: 'sem-feed', run: naoChama }), { leitura } = await c.rodar(ficha({ contas: { spc_tt: { plataforma: 'tiktok', status: 'publicado', postId: 'sp_1', idNaRede: null } } })); assert.match(leitura.resumo, /pode ter sido apagado/); assert.equal(leitura.semNumeros, undefined); });
test('entrou em outra conta no meio da leitura: adia sem dizer que o login acabou', async t => {
  const c = await cenario(t, { run: naoChama }), f = ficha(); f.publicacao.servico = 'zernio'; const recusa = motivo => ({ ...doZernio({}), metricas: async () => { throw Object.assign(new ErroPostForMe('CHAVE', 'x'), { motivo }); } }), rodar = cliente => c.rodar(f, { deps: { cliente, fichas: () => [] } }); assert.notEqual((await rodar(recusa('outra_conta'))).motivo, 'CHAVE'); assert.equal((await rodar(recusa('outra_conta'))).adiar, true); assert.equal((await rodar(recusa(undefined))).motivo, 'CHAVE');
});
test('rascunho publicado cujos números ainda não chegaram: também não segura a outra rede', async t => {
  const c = await cenario(t, { run: async () => ({ text: '{"resumo":"ok","aprendizado":"a","nota":3}' }) }), f = ficha({ contas: { spc_tt: { plataforma: 'tiktok', status: 'publicado', postId: 'sp_1', idNaRede: null }, spc_yt: { plataforma: 'youtube', status: 'publicado', postId: 'sp_1', idNaRede: 'x' } } }); f.publicacao.servico = 'zernio';
  const { leitura, adiar } = await c.rodar(f, { deps: { cliente: { ...doZernio({ spc_yt: postado({ views: 10 }) }), metricasDoPost: async () => postado(null) }, fichas: () => [] } }); assert.equal(adiar, undefined); assert.deepEqual([leitura.numeros.total.visualizacoes, Object.keys(leitura.numeros.aindaNao)], [10, ['tiktok']]);
});
test('TikTok pelo Zernio com um código que não acha nada: continua sendo rascunho, não apagado, e volta aos 7 dias', async t => {
  const c = await cenario(t, { run: naoChama }), de = (marco, mais = {}) => c.rodar({ ...ficha({ marco, contas: { spc_tt: { plataforma: 'tiktok', status: 'publicado', postId: 'sp_1', idNaRede: 'v_rascunho' } } }) }, { deps: { cliente: { ...doZernio({}), metricasDoPost: async () => null, ...mais }, fichas: () => [] } });
  const { leitura } = await de('48h'); assert.match(leitura.resumo, /rascunho pro TikTok/); assert.equal(leitura.semNumeros, true); assert.match((await de('7d')).leitura.resumo, /não deu pra ler os números/); assert.match((await de('48h', { metricas: async () => postado(null) })).leitura.resumo, /rascunho pro TikTok/, 'nem com os números por chegar');
});
