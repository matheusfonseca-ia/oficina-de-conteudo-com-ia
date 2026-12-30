// The parts of the livelier look that do not need a screen: what just happened, the poses, the pace, the welcome, the numbers next to the others, and
// what is kept of the sounds and of the welcome.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarAcontecimentos } from '../src/acontecimentos.js';
import { poseDeFolga, giroDaCadeira } from '../src/robos.js';
import { criarRitmo } from '../src/ritmo.js';
import { cenaDaAbertura, TEMPOS } from '../src/abertura.js';
import { ICONES } from '../src/icones.js';
import { ORDEM } from '../src/layout.js';
import { acimaDaMedia, anteriores, comparar } from '../lib/numeros-do-post.mjs';
import { salasComoEstao, trabalhaAgora } from '../lib/esperando.mjs';
import { gravarSom, gravarTema, lerInicio, marcarAberturaVista } from '../lib/inicio.mjs';
import { criarRotasIdeias } from '../lib/rotas-ideias.mjs';
import { apagarPrevia } from '../lib/previa.mjs';
import { Miniaturas } from '../lib/video.mjs';

// ---- what just happened ----
const video = (id, mais = {}) => ({ id, tema: `Tema ${id}`, etapa: 'postagem', exportadoEm: null, ...mais }), post = (id, contas, mais = {}) => video(id, { etapa: 'aguardando-numeros', publicacao: { publicadoEm: '2026-12-29T12:00:00.000Z', contas }, ...mais });
const ig = { c1: { plataforma: 'instagram', status: 'publicado' } }, item = (chave, quantos = 1) => ({ chave, quantos });
test('abrir ou recarregar a página não comemora nem toca nada do que já estava pronto', () => {
  const estado = { videos: [video('a', { exportadoEm: 10 }), post('b', ig)] }, itens = [item('video:a')];
  for (let i = 0; i < 2; i++) { const ver = criarAcontecimentos(); assert.deepEqual(ver(estado, itens), { festas: [], som: null }); assert.deepEqual(ver(estado, itens), { festas: [], som: null }, 'nem na leitura seguinte'); }
});
test('vídeo exportado e post publicado comemoram uma vez só, cada um na sua sala', () => {
  const ver = criarAcontecimentos(); ver({ videos: [video('a', { etapa: 'exportando' })] }, []);
  assert.deepEqual(ver({ videos: [video('a', { etapa: 'exportando', exportadoEm: 10 })] }, []).festas, [], 'ainda exportando, o motor confere o arquivo');
  const pronto = { videos: [video('a', { exportadoEm: 10 })] }; assert.deepEqual(ver(pronto, []), { festas: [{ sala: 'edicao', frase: 'Vídeo pronto!', id: 'a', nome: 'Tema a' }], som: 'pronto' });
  assert.deepEqual(ver(pronto, []).festas, []); assert.deepEqual(ver({ videos: [video('a')] }, []).festas, [], 'o arquivo sumiu'); assert.deepEqual(ver(pronto, []).festas, [], 'e voltou: não é outro vídeo');
  assert.deepEqual(ver({ videos: [video('a-guardado', { exportadoEm: 10 })] }, []).festas, [], 'o mesmo MP4 em outra ficha (Editar de novo) também não');
  assert.deepEqual(ver({ videos: [video('a', { exportadoEm: 99 })] }, []).festas.map(f => f.id), ['a'], 'exportado de novo é um vídeo novo');
  assert.deepEqual(ver({ videos: [post('b', ig)] }, []).festas, [{ sala: 'postagem', frase: 'Post publicado!', id: 'b', nome: 'Tema b' }]);
});
test('rascunho no TikTok não é post publicado, nem quando os números dele chegam depois', () => {
  const ver = criarAcontecimentos(), contas = { t: { plataforma: 'tiktok', status: 'publicado' } }; ver({ videos: [] }, []);
  assert.deepEqual(ver({ videos: [post('b', contas)] }, []).festas, []); assert.deepEqual(ver({ videos: [post('b', { t: { ...contas.t, publicou: true } })] }, []).festas, []);
  assert.equal(ver({ videos: [post('c', { ...contas, ...ig })] }, []).festas.length, 1, 'com outra rede no ar, é');
  assert.deepEqual(ver({ videos: [post('d', { x: { plataforma: 'instagram', status: 'falhou' } })] }, []).festas, []);
});
test('o som de espera toca quando algo passa a esperar, e não quando a pessoa resolve', () => {
  const ver = criarAcontecimentos(), e = { videos: [] }; ver(e, [item('video:a')]);
  assert.equal(ver(e, [item('video:a')]).som, null); assert.equal(ver(e, []).som, null, 'ela resolveu'); assert.equal(ver(e, [item('video:a')]).som, 'espera', 'voltou a esperar');
  assert.equal(ver(e, [item('video:a'), item('ideias', 1)]).som, 'espera'); assert.equal(ver(e, [item('video:a'), item('ideias', 3)]).som, 'espera', 'mais ideias'); assert.equal(ver(e, [item('video:a'), item('ideias', 2)]).som, null);
  assert.equal(ver({ videos: [video('z', { exportadoEm: 5 })] }, [item('video:z')]).som, 'pronto', 'um som por vez, e o que ficou pronto ganha');
});

// ---- the light of a room ----
test('a sala que trabalha acende também com outra coisa esperando a pessoa nela', () => {
  const salas = [{ chave: 'edicao', fazendo: { estado: 'trabalhando', texto: 'Editando' } }, { chave: 'roteiro', fazendo: { estado: 'ocioso', texto: 'Nada' } }], videos = [{ id: 'a', etapa: 'aprovacao-video', criadaEm: 1 }, { id: 'b', etapa: 'editando', trabalhando: true, criadaEm: 2 }];
  const [ed, ro] = salasComoEstao({ salas, videos }, [{ sala: 'edicao', nome: 'A', falta: 'Aprovar vídeo', quantos: 1 }]); assert.equal(ed.estado, 'esperando'); assert.equal(trabalhaAgora({ videos }, ed), true); assert.equal(trabalhaAgora({ videos }, ro), false);
  for (const mais of [{ naFila: true }, { esperandoComputador: true }, { erro: {} }]) assert.equal(trabalhaAgora({ videos: [{ ...videos[1], ...mais }] }, ro), false);
  assert.equal(trabalhaAgora({ videos: [{ ...videos[1], naFila: true }] }, { chave: 'edicao', estado: 'ocioso' }), false, 'na fila ninguém está trabalhando nele');
});

// ---- the robots ----
test('parados, os robôs trocam de pose em tempos diferentes, com poses que existem', () => {
  const builders = fs.readFileSync('src/builders.js', 'utf8'), vistas = ORDEM.map(() => new Set()); let iguais = 0, soltos = 0, n = 0;
  for (let t = 0; t < 180_000; t += 250) { const agora = ORDEM.map((_, i) => poseDeFolga(i, t)); n++; agora.forEach((p, i) => { vistas[i].add(p.pose); assert.ok(p.parte >= 0 && p.parte < 1); }); if (new Set(agora.map(p => p.pose)).size === 1) iguais++; if (agora.filter(p => ['spin', 'stretch'].includes(p.pose)).length > 2) soltos++; }
  for (const v of vistas) { assert.deepEqual([...v].sort(), ['glance', 'phone', 'read', 'sip', 'spin', 'stretch']); for (const pose of v) assert.ok(builders.includes(`case '${pose}'`), pose); }
  assert.equal(iguais, 0, 'nunca os cinco juntos'); assert.ok(soltos / n < 0.02, `${soltos} de ${n}`); assert.deepEqual(poseDeFolga(2, 1234), poseDeFolga(2, 1234));
  assert.equal(giroDaCadeira(0), 0); assert.ok(Math.abs(giroDaCadeira(1) - Math.PI * 2) < 1e-9);
});

// ---- the pace ----
const rodar = (r, de, segundos, fps) => { let t = de; for (; t < de + segundos * 1000; t += 1000 / fps) r.quadro(t); return t; };
test('abaixo de 40 quadros por alguns segundos os efeitos diminuem, e voltam quando sobra folga', () => {
  const r = criarRitmo(); let t = rodar(r, 0, 10, 60); assert.equal(r.leve, false); t = rodar(r, t, 2, 25); assert.equal(r.leve, false, 'um engasgo não conta'); t = rodar(r, t, 5, 60); assert.equal(r.leve, false);
  t = rodar(r, t, 5, 25); assert.equal(r.leve, true); assert.ok(r.fps > 20 && r.fps < 30); t = rodar(r, t, 10, 60); assert.equal(r.leve, true, 'não fica indo e voltando'); t = rodar(r, t, 14, 60); assert.equal(r.leve, false);
  t = rodar(r, t, 5, 25); assert.equal(r.leve, true); t = rodar(r, t, 30, 60); assert.equal(r.leve, true, 'da segunda vez, espera mais'); rodar(r, t, 40, 60); assert.equal(r.leve, false);
});
test('a aba escondida não é um computador lento', () => { const r = criarRitmo(); let t = rodar(r, 0, 3, 60); for (let i = 0; i < 20; i++) { t += 5000; r.quadro(t); } assert.equal(r.leve, false); });

// ---- the welcome ----
test('a abertura acende uma sala por vez, dura até 6 s e não diz o nome do produto', () => {
  assert.ok(TEMPOS.fim <= 6000); let antes = 0; const textos = new Set();
  for (let t = 0; t <= TEMPOS.fim; t += 50) { const c = cenaDaAbertura(t); assert.ok(c.acesas.length - antes <= 1 && c.acesas.length >= antes); antes = c.acesas.length; assert.deepEqual(c.acesas, ORDEM.slice(0, antes)); textos.add(c.titulo).add(c.sub); }
  assert.equal(antes, 5); assert.ok(cenaDaAbertura(TEMPOS.fim).fim && !cenaDaAbertura(TEMPOS.fim - 50).fim); assert.ok(TEMPOS.pronta < TEMPOS.fim - 1000, 'dá tempo de ler o fim');
  for (const t of textos) assert.doesNotMatch(t, /oficina|máquina|conteúdo com ia|[—–]/i);
});
test('os desenhos: um pra cada sala, pro chefe e pros dois tipos', () => { for (const k of [...ORDEM, 'chefe', 'Vídeo', 'Carrossel']) assert.match(ICONES[k], /^M/, k); });

// ---- the numbers next to the ones of before ----
const lida = (id, dia, views, mais = {}, l = {}) => ({ id, publicacao: { publicadoEm: `2026-12-${String(dia).padStart(2, '0')}T12:00:00.000Z` }, analise: { leituras: [{ marco: '48h', numeros: { total: { visualizacoes: views, curtidas: 10 } }, ...l }] }, ...mais });
const antes = [lida('c', 3, 300), lida('a', 1, 100), lida('b', 2, 200)], eu = (views, dia = 10) => lida('eu', dia, views), leitura = v => v.analise.leituras[0];
test('a faixa só aparece com três posts de antes e 1,5 vez a média deles', () => {
  const de = (v, l = antes) => acimaDaMedia([...l, v], v, leitura(v));
  assert.deepEqual(de(eu(640)), { linha: [100, 200, 300, 640], quantos: 3, media: 200, vezes: 3.2 }); assert.equal(de(eu(300)).vezes, 1.5); assert.equal(de(eu(299)), null); assert.equal(de(eu(396)).vezes, 1.9, 'pra baixo, nunca pra cima'); assert.equal(de(eu(640), antes.slice(1)), null, 'com dois não há média');
});
test('só se compara com o que é igual: mesma marca, mesmo tipo, postado antes e com número que chegou inteiro', () => {
  const v = eu(900), l = leitura(v), conta = o => anteriores([...antes, o, v], v, l, 'visualizacoes').length;
  assert.equal(conta(lida('x', 4, 400)), 4); assert.equal(conta(lida('x', 4, 400, {}, { marco: '7d' })), 3); assert.equal(conta(lida('x', 4, 400, { tipo: 'carrossel' })), 3); assert.equal(conta(lida('x', 20, 400)), 3, 'depois dele');
  assert.equal(conta(lida('x', 4, null)), 3); assert.equal(conta(lida('x', 4, 400, {}, { naoAchou: true })), 3); assert.equal(conta(lida('x', 4, 400, {}, { numeros: { total: { visualizacoes: 400 }, aindaNao: { tiktok: ['visualizacoes'] } } })), 3);
  assert.equal(comparar([...antes, v], v, { ...l, numeros: { ...l.numeros, aindaNao: { tiktok: ['visualizacoes'] } } }, 'visualizacoes'), null, 'nem o dele, se falta uma rede'); assert.equal(comparar([...antes, v], v, l, 'salvamentos'), null);
  assert.equal(comparar([lida('a', 1, 0), lida('b', 2, 0), lida('c', 3, 0), v], v, l, 'visualizacoes').vezes, null, 'média zero não vira conta');
  const muitos = Array.from({ length: 12 }, (_, i) => lida(`m${i}`, i + 1, i + 1)); assert.equal(comparar([...muitos, eu(5, 20)], eu(5, 20), leitura(eu(5, 20)), 'visualizacoes').linha.length, 8);
});

// ---- what is kept ----
const pasta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-visual-'));
test('os sons começam desligados, e a escolha fica no computador sem apagar o resto', () => {
  const dados = pasta(); assert.equal(lerInicio(dados).som, false); gravarTema(dados, 'claro'); gravarSom(dados, true); assert.deepEqual([lerInicio(dados).som, lerInicio(dados).tema], [true, 'claro']); gravarSom(dados, false); assert.equal(lerInicio(dados).som, false);
  fs.writeFileSync(path.join(dados, 'inicio.json'), '{"som":"sim"}'); assert.equal(lerInicio(dados).som, false);
});
test('POST /api/som e /api/abertura', async () => {
  const dados = pasta(), atender = criarRotasIdeias({ pesquisador: {}, banco: {}, config: { dados } }), mandar = (rota, corpo) => atender('POST', `/api/${rota}`, async () => corpo);
  assert.equal((await mandar('som', { som: true })).status, 200); for (const som of ['sim', 1, null, undefined]) assert.equal((await mandar('som', { som })).status, 400); assert.equal(lerInicio(dados).som, true);
  assert.equal(lerInicio(dados).abertura, false); assert.equal((await mandar('abertura', {})).status, 200); assert.equal(lerInicio(dados).abertura, true); const uma = fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8'); marcarAberturaVista(dados); assert.equal(fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8'), uma);
});
test('a capa de um vídeo que só tem prévia é um arquivo próprio, e some com ela', async () => {
  const video = pasta(), edit = path.join(video, 'edit'); fs.mkdirSync(edit); for (const n of ['previa.mp4', 'miniatura.jpg']) fs.writeFileSync(path.join(edit, n), n);
  const m = new Miniaturas({ tirar: async (_, destino) => { fs.writeFileSync(destino, 'imagem'); return destino; } }); assert.equal(await m.de(path.join(edit, 'previa.mp4'), 'previa.jpg'), path.join(edit, 'previa.jpg')); assert.equal(fs.readFileSync(path.join(edit, 'miniatura.jpg'), 'utf8'), 'miniatura.jpg', 'a do vídeo pronto não é tocada');
  apagarPrevia(video); assert.deepEqual(fs.readdirSync(edit), ['miniatura.jpg']);
});
