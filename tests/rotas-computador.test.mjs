import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { criarServidor } from '../serve.mjs';
import { loadConfig } from '../config.mjs';
import { ehDoPrograma } from '../lib/rotas-computador.mjs';
import { checarFerramentas, semAEdicao } from '../lib/checagem.mjs';
import { ComputadorFalso, GRAVACAO, sha } from './fixtures/computador-falso.mjs';
import { criarFicha } from '../lib/ficha.mjs';

const FAKE = path.resolve('tests/fixtures/claude-falso.mjs'), PAINEL = path.resolve('tests/fixtures/painel-falso.mjs');
async function subir(t, { dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rcomp-')), modo = 'no-computador', runners } = {}) {
  if (!fs.existsSync(path.join(dados, 'config.json')) && modo) fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ edicao: modo }));
  const config = loadConfig({ OFC_DATA: dados, OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([FAKE]), OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina') });
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), painelScript: PAINEL, intervaloCaixa: 0, runners, relogio: false });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); app.iniciar(); let aberta = true; const fechar = async () => { if (aberta) { aberta = false; await app.fechar(); } }; t.after(fechar);
  const url = `http://127.0.0.1:${app.server.address().port}`, post = async (p, corpo = {}, cab = {}) => { const r = await fetch(url + p, { method: 'POST', headers: { 'x-oficina': '1', ...cab }, body: corpo instanceof Uint8Array ? corpo : JSON.stringify(corpo) }); return { status: r.status, corpo: await r.json() }; };
  const estado = async () => (await fetch(url + '/api/estado')).json(), ate = async (cond, oQue = '') => { for (let i = 0; i < 200; i++) { const e = await estado(); if (cond(e)) return e; await new Promise(r => setTimeout(r, 25)); } throw new Error('não aconteceu: ' + (oQue || cond)); };
  return { dados, app, url, post, estado, ate, fechar, store: app.caixa.store };
}
async function ligar(s, mais) { const { corpo: { codigo } } = await s.post('/api/computador/codigo'), c = new ComputadorFalso({ url: s.url, ...mais }), r = await c.ligar(codigo); assert.equal(r.status, 200); await c.gravacoes(); return c; }

test('o caminho inteiro por HTTP: da gravação que está no computador ao post, sem ela subir', { timeout: 30_000 }, async t => {
  const s = await subir(t), mp4 = Buffer.alloc(9 * 1024 * 1024, 'oficina'), c = await ligar(s, { mp4 }); let e = await s.estado();
  assert.deepEqual([e.computador.ligado, e.computador.nome, e.computador.online, e.computador.gravacoes], [true, 'Mac de teste', true, [GRAVACAO]]);
  const nova = await s.post('/api/videos/de-gravacao', { gravacao: 'g1' }), { id } = nova.corpo; assert.equal(nova.status, 200); assert.deepEqual([nova.corpo.tema, nova.corpo.bruto, nova.corpo.brutoNoComputador, nova.corpo.porta], ['Minha aula', 'bruto.mov', { ...GRAVACAO, em: 'Mac de teste' }, 'bruto']);
  assert.deepEqual((await s.estado()).computador.gravacoes, []); assert.equal((await s.post('/api/videos/de-gravacao', { gravacao: 'g1' })).status, 409); assert.equal((await s.post('/api/videos/de-gravacao', { gravacao: 'g9' })).status, 404);
  c.rodar(); await s.ate(x => x.videos[0].etapa === 'escolhas-edicao'); await s.post(`/api/videos/${id}/painel`);
  e = await s.ate(x => x.videos[0].etapa === 'aprovacao-video' && !x.videos[0].trabalhando); assert.ok(e.videos[0].previaEm); assert.equal(e.videos[0].notaEdicao, 'ok');
  await s.post(`/api/videos/${id}/evento`, { tipo: 'revisar', texto: 'letra maior' }); await s.ate(x => x.videos[0].etapa === 'aprovacao-video' && !x.videos[0].trabalhando);
  await s.post(`/api/videos/${id}/evento`, { tipo: 'aprovou' }); e = await s.ate(x => x.videos[0].etapa === 'aprovacao-pacote'); await c.parar();
  assert.deepEqual(c.feitos, ['PREPARAR', 'ESCOLHAS_PRONTAS', 'previa', 'REVISAR', 'previa', 'EXPORTAR']); assert.ok(e.videos[0].exportadoEm); assert.equal(e.videos[0].podeVirarCarrossel, true);
  assert.deepEqual(Buffer.from(await (await fetch(`${s.url}/api/videos/${id}/final.mp4`)).arrayBuffer()), mp4);
  assert.equal((await s.post(`/api/videos/${id}/salvar-estilo`)).corpo.erro ?? 'guardou', 'Esse vídeo não guardou as escolhas da edição, então não dá pra salvar o estilo dele.'); // the fake panel chooses nothing
  const achados = []; (function andar(d) { for (const n of fs.readdirSync(d, { withFileTypes: true })) if (n.isDirectory()) andar(path.join(d, n.name)); else achados.push(n.name); })(s.store.pasta(id)); assert.ok(!achados.some(n => n.startsWith('bruto') || n.endsWith('.parte')), achados.join());
});
test('usar a gravação num vídeo que já tem roteiro: o roteiro desce', async t => {
  const s = await subir(t); fs.mkdirSync(s.store.pasta('v')); fs.writeFileSync(path.join(s.store.pasta('v'), 'roteiro.md'), 'Fala daqui'); s.store.salvar({ ...criarFicha({ id: 'v', porta: 'ideia', tema: 'V' }), etapa: 'aguardando-gravacao' });
  assert.equal((await s.post('/api/videos/v/usar-gravacao', { gravacao: 'g1' })).status, 404); const c = await ligar(s); assert.equal((await s.post('/api/videos/v/usar-gravacao', { gravacao: 'g1' })).corpo.etapa, 'bruto-recebido'); assert.equal((await s.post('/api/videos/v/usar-gravacao', { gravacao: 'g1' })).status, 409);
  const { corpo: j } = await c.trabalho(5), [d] = j.desce, b = await c.baixar(j.id, d.nome); assert.equal(b.dados.toString(), 'Fala daqui'); assert.deepEqual([b.tipo, b.anexo], ['application/octet-stream', 'attachment'], 'a porta de entrada não reescreve');
  assert.equal((await c.baixar(j.id, '0123456789abcdef')).status, 404);
});
test('ninguém ligado: o vídeo espera sem erro, e a sala diz isso', async t => {
  const s = await subir(t), c = await ligar(s); await s.post('/api/videos/de-gravacao', { gravacao: 'g1' }); let e = await s.estado(); assert.equal(e.videos[0].naFila, true); assert.equal(e.videos[0].esperandoComputador, undefined);
  await s.post('/api/computador/desligar'); e = await s.estado(); assert.deepEqual([e.videos[0].esperandoComputador, e.videos[0].naFila, e.videos[0].erro, e.videos[0].trabalhando, e.computador.ligado], [true, undefined, null, true, false]);
  assert.equal(e.salas.find(x => x.chave === 'edicao').fazendo.texto, 'Esperando o seu computador'); assert.equal('esperandoComputador' in JSON.parse(fs.readFileSync(path.join(s.store.pasta(e.videos[0].id), 'ficha.json'), 'utf8')), false);
  assert.equal((await c.trabalho()).status, 401);
});

test('sem a credencial nada responde: nem trabalho, nem arquivo, nem lista; e ela não abre mais nada', async t => {
  const s = await subir(t), c = await ligar(s); await s.post('/api/videos/de-gravacao', { gravacao: 'g1' }); const { corpo: j } = await c.trabalho(5);
  for (const credencial of [null, 'x', c.credencial.slice(0, -1), c.credencial + 'A']) {
    const x = new ComputadorFalso({ url: s.url, credencial, posse: c.posse });
    for (const r of [await x.trabalho(), await x.gravacoes([]), await x.andar(j.id), await x.fim(j.id, { ok: false, erro: 'x' }), await x.parte(j.id, 'painel-contexto.json', Buffer.from('{}')), await x.baixar(j.id, '0123456789abcdef')]) { assert.equal(r.status, 401); assert.deepEqual(Object.keys(r.corpo ?? JSON.parse(r.dados)).sort(), ['codigo', 'erro']); }
  }
  assert.equal((await s.estado()).videos[0].erro, null); assert.equal((await s.estado()).computador.gravacoes.length, 0);
  // Turned off with a long wait open and with a part on its way.
  const espera = c.trabalho(20), t0 = Date.now(); await new Promise(r => setTimeout(r, 50)); await s.post('/api/computador/desligar'); assert.ok([401, 200].includes((await espera).status)); assert.ok(Date.now() - t0 < 3000); assert.equal((await c.andar(j.id)).status, 401);
});
test('código errado: 403 igual com e sem código aberto; o seguinte em menos de 1 s manda esperar', async t => {
  const s = await subir(t), c = new ComputadorFalso({ url: s.url }), sem = await c.ligar('AAAAAAAA'); assert.equal(sem.status, 403);
  const { corpo } = await s.post('/api/computador/codigo'); assert.ok(corpo.venceEm > Date.now()); const r = await c.ligar('AAAAAAAA'); assert.deepEqual([r.status, r.corpo.codigo], [429, 'espere']); assert.ok(r.corpo.esperar > 0 && r.corpo.esperar <= 1000); await new Promise(x => setTimeout(x, 1010)); assert.deepEqual(await c.ligar('AAAAAAAA'), sem); await new Promise(x => setTimeout(x, 1010)); assert.equal((await c.ligar(corpo.codigo)).status, 200);
  for (const corpo of ['', '[]', 'null', '{"codigo":{}}', '{"codigo":["A"]}']) assert.ok([400, 403].includes((await s.post('/api/computador/ligar', new TextEncoder().encode(corpo))).status), corpo);
  assert.equal((await s.post('/api/computador/ligar', { codigo: 'x'.repeat(5000) })).status, 413, 'ninguém enche a memória sem credencial');
});
test('versão diferente: 409 em tudo, com qual atualizar, e a página sabe', async t => {
  const s = await subir(t), c = await ligar(s); c.versao = '99.0.0'; const r = await c.trabalho(); assert.deepEqual([r.status, r.corpo.codigo, r.corpo.atualizar], [409, 'versao', 'oficina']); assert.equal((await c.gravacoes([])).status, 409);
  await s.post('/api/videos/de-gravacao', { gravacao: 'g1' }); const e = await s.estado(); assert.deepEqual([e.computador.versao, e.computador.atualizar, e.videos[0].esperandoComputador], ['99.0.0', 'oficina', true]);
  c.versao = '0.0.1'; assert.equal((await c.trabalho()).corpo.atualizar, 'computador');
});

test('MP4 cortado no meio: não fica pronto nem parte dele; mandado de novo, fica', async t => {
  const s = await subir(t); const c = await ligar(s), mp4 = Buffer.alloc(300_000, 'v'); fs.mkdirSync(path.join(s.store.pasta('v'), 'edit'), { recursive: true }); s.store.salvar({ ...criarFicha({ id: 'v', porta: 'bruto', bruto: 'bruto.mov', noComputador: GRAVACAO }), etapa: 'exportando' }); s.app.orquestrador.acordar();
  const { corpo: j } = await c.trabalho(5), final = path.join(s.store.pasta('v'), 'edit', 'final.mp4'); await c.enviar(j.id, 'resumo.md', 'Tema'); await c.cortar(j.id, 'final.mp4', mp4); await new Promise(r => setTimeout(r, 80));
  assert.deepEqual((await c.enviar(j.id, 'final.mp4', mp4, { ate: 0 })).corpo, { recebido: 0, completo: false }); assert.deepEqual((await c.enviar(j.id, 'final.mp4', mp4, { parte: 100_000, ate: 200_000 })).corpo, { recebido: 200_000, completo: false });
  const fim = await c.fim(j.id, c.resposta(j)); assert.deepEqual([fim.status, fim.corpo.codigo, fim.corpo.faltam], [409, 'faltam', ['final.mp4']]); assert.equal(fs.existsSync(final), false); assert.equal((await s.estado()).videos[0].exportadoEm, null);
  assert.equal((await c.enviar(j.id, 'final.mp4', mp4)).corpo.completo, true); assert.equal(fs.existsSync(final), false); assert.equal((await c.fim(j.id, c.resposta(j))).status, 200); await s.ate(e => e.videos[0].exportadoEm); assert.equal(sha(fs.readFileSync(final)), sha(mp4)); assert.deepEqual(await c.fim(j.id, c.resposta(j)), { status: 200, corpo: { ok: true } });
});
test('desligado com um pedaço no caminho: ele não conta', async t => {
  const s = await subir(t), c = await ligar(s); await s.post('/api/videos/de-gravacao', { gravacao: 'g1' }); const { corpo: j } = await c.trabalho(5), dados = Buffer.from('{"a":1}'), u = new URL(s.url);
  const status = await new Promise(ok => { const r = http.request({ hostname: u.hostname, port: u.port, method: 'PUT', path: `/api/computador/trabalhos/${j.id}/arquivos/painel-contexto.json`, headers: c.cabecalhos({ 'content-length': dados.length, 'x-tamanho': dados.length, 'x-sha256': sha(dados), 'x-inicio': '0' }) }, x => { x.resume(); ok(x.statusCode); });
    r.write(dados.subarray(0, 3), async () => { await new Promise(x => setTimeout(x, 50)); await s.post('/api/computador/desligar'); r.end(dados.subarray(3)); }); });
  assert.equal(status, 401); assert.equal(fs.existsSync(path.join(s.dados, 'computador', j.id)), false);
});
test('pedaço maior que 8 MB é recusado antes de encher a memória', async t => {
  const s = await subir(t), c = await ligar(s); await s.post('/api/videos/de-gravacao', { gravacao: 'g1' }); const { corpo: j } = await c.trabalho(5), r = await c.parte(j.id, 'painel-contexto.json', Buffer.alloc(8 * 1024 * 1024 + 1)).catch(() => ({ status: 413 })); assert.equal(r.status, 413); // the connection may close before the answer is read
});
test('o servidor cai e volta com o trabalho no computador: a mesma credencial, o mesmo trabalho', { timeout: 20_000 }, async t => {
  const s = await subir(t), c = await ligar(s); await s.post('/api/videos/de-gravacao', { gravacao: 'g1' }); const { corpo: j } = await c.trabalho(5); await s.fechar();
  const d = await subir(t, { dados: s.dados }); c.url = d.url; assert.deepEqual(await c.andar(j.id, { estado: { etapa: 'preparando', progresso: 0.2, mensagem: 'x' } }), { status: 200, corpo: { cancelado: false } }); assert.deepEqual((await d.estado()).videos[0].andamento, { progresso: 0.2, mensagem: 'x' });
  await c.enviar(j.id, 'painel-contexto.json', JSON.stringify(c.contexto)); assert.equal((await c.fim(j.id, c.resposta(j))).status, 200); await d.ate(e => e.videos[0].etapa === 'escolhas-edicao');
});
test('cancelar e editar de novo com o computador fora', async t => {
  const s = await subir(t), c = await ligar(s); await s.post('/api/videos/de-gravacao', { gravacao: 'g1' }); const { corpo: j } = await c.trabalho(5), [{ id }] = (await s.estado()).videos;
  assert.equal((await s.post(`/api/videos/${id}/evento`, { tipo: 'cancelou-edicao' })).status, 200); const r = await c.andar(j.id); assert.equal(r.corpo.cancelado, true); const f = await c.fim(j.id, c.resposta(j)); assert.deepEqual([f.status, f.corpo.codigo], [410, 'descartado']);
  s.store.salvar({ ...s.store.carregar(id), etapa: 'aprovacao-video', edicao: { sessao: 'S' } }); s.app.orquestrador.acordar(); await s.post('/api/computador/desligar'); { const [v] = (await s.estado()).videos; assert.deepEqual([v.previaParada, v.esperandoComputador, v.trabalhando], [true, true, true]); }
  const nova = await s.post(`/api/videos/${id}/editar-de-novo`, { modo: 'refazer' }); assert.equal(nova.status, 200, nova.corpo.erro); assert.equal(nova.corpo.brutoNoComputador.de, id); assert.equal(s.store.carregar(id).etapa, 'cancelado');
});

test('com o modo ligado, a gravação não sobe: nem pela página, nem num vídeo que espera; e estilo por link avisa', async t => {
  const s = await subir(t), cab = { 'x-nome-arquivo': 'a.mp4' }; fs.mkdirSync(s.store.pasta('v')); s.store.salvar({ ...criarFicha({ id: 'v', porta: 'ideia', tema: 'V' }), etapa: 'aguardando-gravacao' });
  for (const p of ['/api/upload', '/api/videos/v/bruto', '/api/estilos/arquivo']) { const r = await s.post(p, new Uint8Array([1]), cab); assert.equal(r.status, 409, p); assert.match(r.corpo.erro, /seu computador/); }
  assert.match((await s.post('/api/estilos/link', { link: 'https://www.instagram.com/reel/X/' })).corpo.erro, /seu computador/); assert.deepEqual(fs.readdirSync(s.store.caixaDir), []);
});
test('os estilos: o painel mostra os da Máquina que está no computador, e o visual feito aqui desce junto', async t => {
  const s = await subir(t), c = await ligar(s), visuais = path.join(s.dados, 'maquina', 'estilos-visuais'), edit = path.join(s.store.pasta('v'), 'edit'); fs.mkdirSync(visuais, { recursive: true }); fs.writeFileSync(path.join(visuais, 'letra-amarela.md'), '# Letra amarela'); fs.mkdirSync(edit, { recursive: true });
  fs.writeFileSync(path.join(edit, 'painel-contexto.json'), JSON.stringify({ ...c.contexto, estilosVisuais: [{ id: 'neon', nome: 'Neon', origem: 'pessoa' }, { id: 'apagado', nome: 'Apagado', origem: 'pessoa' }] })); fs.mkdirSync(path.join(s.dados, 'estilos', 'visuais-excluidos'), { recursive: true }); fs.writeFileSync(path.join(s.dados, 'estilos', 'visuais-excluidos', 'apagado.md'), '# x');
  s.app.estilista.prepararPainel(s.store.pasta('v')); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(edit, 'painel-contexto.json'), 'utf8')).estilosVisuais.map(e => e.id), ['neon']);
  fs.writeFileSync(path.join(edit, 'escolhas.json'), JSON.stringify({ caminho: 'formato-pronto', estiloVisual: { id: 'letra-amarela', nome: 'Letra amarela' } })); s.store.salvar({ ...criarFicha({ id: 'v', porta: 'bruto', bruto: 'bruto.mov', noComputador: GRAVACAO }), etapa: 'editando' }); s.app.orquestrador.acordar();
  const { corpo: j } = await c.trabalho(5); assert.deepEqual(j.desce.map(d => d.caminho), ['edit/escolhas.json', 'estilos-visuais/letra-amarela.md']); assert.equal((await c.baixar(j.id, j.desce[1].nome)).dados.toString(), '# Letra amarela');
});
test('no servidor, outro agente nas salas: a Oficina abre e diz o que fazer', async t => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rcomp-')); fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ edicao: 'no-computador', motor: 'codex' })); const e = await (await subir(t, { dados })).estado();
  assert.equal(e.checagem.ok, false); assert.match(e.checagem.mensagem, /só o Claude Code/);
});
test('com o modo desligado, nada disso existe', async t => {
  for (const modo of [null, 'aqui']) {
    const s = await subir(t, { modo }); assert.equal('computador' in await s.estado(), false); assert.equal(s.app.computador, null);
    for (const p of ['/api/computador/codigo', '/api/computador/ligar', '/api/computador/desligar', '/api/videos/de-gravacao']) assert.equal((await s.post(p)).status, 404, p); assert.equal((await fetch(s.url + '/api/computador/trabalho')).status, 404); assert.equal(fs.existsSync(path.join(s.dados, 'computador.json')), false);
    assert.equal((await s.post('/api/upload', new Uint8Array([1]), { 'x-nome-arquivo': 'a.mp4' })).status, 200); const e = await s.ate(x => x.videos[0]?.etapa === 'escolhas-edicao'), f = JSON.parse(fs.readFileSync(path.join(s.store.pasta(e.videos[0].id), 'ficha.json'), 'utf8')); assert.equal('brutoNoComputador' in f, false); assert.equal(f.edicao.sessao.length, 36);
  }
});
test('o modo desligado e ligado de novo com o servidor: o vídeo espera e diz por quê, e o trabalho pronto entra', async t => {
  const s = await subir(t), c = await ligar(s); await s.post('/api/videos/de-gravacao', { gravacao: 'g1' }); const { corpo: j } = await c.trabalho(5); await c.enviar(j.id, 'painel-contexto.json', JSON.stringify(c.contexto)); await s.fechar(); const modo = x => fs.writeFileSync(path.join(s.dados, 'config.json'), JSON.stringify(x ? { edicao: x } : {}));
  modo(null); const d = await subir(t, { dados: s.dados, runners: { edicao: async () => assert.fail('não é aqui') } }), [v] = (await d.estado()).videos; assert.deepEqual([v.erro, v.etapa, v.esperandoComputador, v.modoDesligado], [null, 'bruto-recebido', true, true]); assert.equal((await d.estado()).salas.find(x => x.chave === 'edicao').fazendo.texto, 'Esperando a edição no seu computador ser ligada de novo'); assert.equal('computador' in await d.estado(), false);
  c.url = d.url; const r = await c.andar(j.id); assert.deepEqual([r.status, r.corpo.codigo], [404, undefined], 'o programa espera');
  const outro = await d.post('/api/upload', new Uint8Array([1]), { 'x-nome-arquivo': 'daqui.mp4' }); assert.equal(outro.status, 200); await d.fechar();
  modo('no-computador'); const e = await subir(t, { dados: s.dados }); c.url = e.url; assert.equal((await c.fim(j.id, c.resposta(j))).status, 200); await e.ate(x => x.videos.find(y => y.id === v.id).etapa === 'escolhas-edicao'); assert.equal((await e.estado()).videos.length, 2);
});
test('arquivo que ficou na caixa de entrada quando o modo foi ligado: a página sabe', async t => {
  const s = await subir(t); fs.writeFileSync(path.join(s.store.caixaDir, 'aula.mp4'), 'x'); fs.writeFileSync(path.join(s.store.caixaDir, '.parcial-x.mp4'), 'x'); assert.deepEqual((await s.estado()).computador.naCaixa, ['aula.mp4']);
});
test('vídeo e imagem que subiram: com o tipo deles e nosniff, digam o que disserem por dentro', async t => {
  const s = await subir(t), c = await ligar(s, { mp4: Buffer.from('<html><script>alert(1)</script>') }), edit = path.join(s.store.pasta('v'), 'edit'); fs.mkdirSync(edit, { recursive: true }); s.store.salvar({ ...criarFicha({ id: 'v', porta: 'bruto', bruto: 'bruto.mov', noComputador: GRAVACAO }), etapa: 'exportando' }); s.app.orquestrador.acordar();
  const { corpo: j } = await c.trabalho(5); assert.equal((await c.enviar(j.id, 'miniatura.jpg', '<svg onload=alert(1)>')).corpo.codigo, 'conteudo'); assert.equal((await c.enviar(j.id, 'miniatura.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('<svg>')]))).status, 200); await c.fazer(j); await s.ate(e => e.videos[0].exportadoEm); fs.writeFileSync(path.join(edit, 'previa.mp4'), '<html>');
  for (const [n, tipo] of [['assistir.mp4', 'video/mp4'], ['final.mp4', 'video/mp4'], ['previa.mp4', 'video/mp4'], ['miniatura.jpg', 'image/jpeg']]) { const r = await fetch(`${s.url}/api/videos/v/${n}`); assert.deepEqual([r.status, r.headers.get('content-type'), r.headers.get('x-content-type-options')], [200, tipo, 'nosniff'], n); await r.arrayBuffer(); }
});
test('desligar corta também o que já estava descendo', async t => {
  const s = await subir(t), c = await ligar(s), pasta = path.join(s.store.pasta('v'), 'broll'); fs.mkdirSync(pasta, { recursive: true }); const f = fs.openSync(path.join(pasta, 'a.mp4'), 'w'); fs.ftruncateSync(f, 200e6); fs.closeSync(f); s.store.salvar(criarFicha({ id: 'v', porta: 'bruto', bruto: 'bruto.mov', noComputador: GRAVACAO })); s.app.orquestrador.acordar();
  const { corpo: j } = await c.trabalho(5), u = new URL(s.url); const veio = await new Promise(ok => { let n = 0; http.get({ hostname: u.hostname, port: u.port, path: `/api/computador/trabalhos/${j.id}/arquivos/${j.desce[0].nome}`, headers: c.cabecalhos() }, r => { r.once('data', () => { r.pause(); s.post('/api/computador/desligar').then(() => r.resume()); }); r.on('data', d => { n += d.length; }); r.on('error', () => {}); r.on('close', () => ok(n)); }); }); assert.ok(veio < 50e6, String(veio));
});
test('e vídeo de antes, com a gravação aqui, continua sendo editado aqui', async t => {
  const s = await subir(t); fs.mkdirSync(s.store.pasta('v')); fs.writeFileSync(path.join(s.store.pasta('v'), 'bruto.mp4'), 'x'); s.store.salvar(criarFicha({ id: 'v', porta: 'bruto', bruto: 'bruto.mp4' })); s.app.orquestrador.acordar(); await s.ate(e => e.videos[0].etapa === 'escolhas-edicao');
});

test('o que passa sem a senha da página: só os endereços do programa, já lidos como o servidor lê', async t => {
  const s = await subir(t), sem = { 'x-oficina-sem-senha': '1' }, id = '00000000-0000-0000-0000-000000000000';
  for (const [m, c] of [['POST', 'ligar'], ['GET', 'trabalho'], ['POST', 'gravacoes'], ['POST', `trabalhos/${id}/fim`], ['POST', `trabalhos/${id}/andamento`], ['PUT', `trabalhos/${id}/arquivos/final.mp4`], ['GET', `trabalhos/${id}/arquivos/0123456789abcdef`]]) assert.equal(ehDoPrograma(m, `/api/computador/${c}`), true, c);
  for (const [m, c] of [['POST', '/api/computador/codigo'], ['POST', '/api/computador/desligar'], ['GET', '/api/estado'], ['GET', '/'], ['POST', '/api/videos/de-gravacao'], ['GET', '/api/computador/ligar'], ['DELETE', '/api/computador/trabalho'], ['GET', `/api/computador/trabalhos/${id}/arquivos/..`], ['GET', '/api/computador/trabalho/']]) assert.equal(ehDoPrograma(m, c), false, c);
  // Sent as they are: fetch would put them in order first.
  const cru = (method, p, headers = sem) => new Promise(ok => { const u = new URL(s.url), r = http.request({ hostname: u.hostname, port: u.port, method, path: p, headers: { 'x-oficina': '1', ...headers } }, x => { x.resume(); ok(x.statusCode); }); r.end(); });
  for (const p of ['/api/estado', '/', `/api/computador/trabalhos/${id}/arquivos/../../../../estado`, `/api/computador/trabalhos/${id}/arquivos/..\\..\\..\\..\\estado`, '/api/computador/%2e%2e/estado', '//api/estado', '/api/computador/trabalho/../../estado']) assert.equal(await cru('GET', p), 403, p);
  for (const p of ['/api/computador/codigo', '/api/computador/desligar', '/api/computador/ligar/../codigo']) assert.equal(await cru('POST', p), 403, p); assert.equal(await cru('GET', '/api/computador/trabalho'), 401); assert.equal(await cru('GET', '/api/estado', {}), 200);
  assert.equal((await fetch(s.url + '/api/computador/codigo', { method: 'POST' })).status, 403, 'outro site não gera código');
});
test('a checagem do servidor não cobra o que só a edição usa', () => {
  const r = semAEdicao(checarFerramentas({ exec: c => ({ ok: !c.startsWith('python') }), skillsDir: '/nao/existe', maquinaDir: '/nao/existe' })); assert.equal(r.ok, false); assert.match(r.mensagem, /Máquina de Edição/); assert.ok(!r.itens.some(i => ['Python', 'earshot'].includes(i.nome)));
});

test('tirar a gravação do vídeo errado: ela volta pra lista, e o trabalho que esperava acaba', { timeout: 30_000 }, async t => {
  const s = await subir(t), c = await ligar(s), roteiro = { titulo: 'T', gancho: 'G', desenvolvimento: ['a'], cta: 'c' }; fs.mkdirSync(s.store.pasta('espera'), { recursive: true }); s.store.salvar({ ...criarFicha({ id: 'espera', porta: 'ideia', tema: 'Espera' }), etapa: 'aguardando-gravacao', roteiro, historico: [{ em: 1, etapa: 'aguardando-gravacao', nota: 'x' }] });
  assert.equal((await s.post('/api/videos/espera/usar-gravacao', { gravacao: 'g1' })).status, 200); const { corpo: w } = await c.trabalho(1); assert.equal(w.ficha.id, 'espera'); assert.deepEqual((await s.estado()).computador.gravacoes, []);
  const r = await s.post('/api/videos/espera/tirar-gravacao'); assert.equal(r.status, 200, r.corpo.erro); assert.deepEqual([r.corpo.etapa, r.corpo.bruto, r.corpo.roteiro], ['aguardando-gravacao', null, roteiro]); assert.equal((await c.andar(w.id)).corpo.cancelado, true); assert.deepEqual((await s.estado()).computador.gravacoes, [GRAVACAO]);
  assert.equal((await s.post('/api/videos/espera/tirar-gravacao')).status, 409); assert.equal((await s.post('/api/videos/nao-existe/tirar-gravacao')).status, 404); assert.equal((await s.post('/api/videos/espera/usar-gravacao', { gravacao: 'g1' })).status, 200, 'e pode ser usada de novo');
});

test('o painel de escolhas aberto fecha quando a gravação é tirada, e o da próxima é outro; a frase da segunda página é verdade', { timeout: 30_000 }, async t => {
  process.env.OFC_TEST_PAINEL_MS = '20000'; t.after(() => { delete process.env.OFC_TEST_PAINEL_MS; });
  const s = await subir(t), c = await ligar(s); await c.gravacoes([GRAVACAO, { ...GRAVACAO, id: 'g2', nome: 'certa.mp4' }]); c.rodar(); t.after(() => c.parar()); fs.mkdirSync(s.store.pasta('espera'), { recursive: true }); s.store.salvar({ ...criarFicha({ id: 'espera', porta: 'ideia', tema: 'Espera' }), etapa: 'aguardando-gravacao', historico: [{ em: 1, etapa: 'aguardando-gravacao', nota: 'x' }] });
  const v = '/api/videos/espera', escolher = () => s.ate(e => e.videos.find(x => x.id === 'espera').etapa === 'escolhas-edicao'), painel = async () => (await s.estado()).videos.find(x => x.id === 'espera').painelUrl;
  await s.post(`${v}/usar-gravacao`, { gravacao: 'g1' }); await escolher(); assert.equal((await s.post(`${v}/painel`)).status, 200); assert.ok(await painel()); assert.equal((await s.post(`${v}/tirar-gravacao`, { gravacao: 'g1' })).status, 200); assert.equal(await painel(), null, 'o painel da gravação errada fechou');
  const deNovo = await s.post(`${v}/tirar-gravacao`, { gravacao: 'g1' }); assert.equal(deNovo.status, 409); assert.match(deNovo.corpo.erro, /já foi tirada.*esperando outra/); await s.post(`${v}/usar-gravacao`, { gravacao: 'g2' }); await escolher();
  const velha = await s.post(`${v}/tirar-gravacao`, { gravacao: 'g1' }); assert.equal(velha.status, 409); assert.match(velha.corpo.erro, /já está com outra gravação/); assert.equal(s.store.carregar('espera').brutoNoComputador.id, 'g2', 'a página velha não tira a gravação certa'); assert.equal(await painel(), null);
});
test('o erro da edição guarda o nome do computador em que foi', { timeout: 30_000 }, async t => {
  const s = await subir(t), c = await ligar(s, { nome: 'Mac da Ana' }), { corpo: { id } } = await s.post('/api/videos/de-gravacao', { gravacao: 'g1' }), { corpo: w } = await c.trabalho(1); await c.fim(w.id, { ok: false, erro: 'Deu ruim.' }); await s.ate(e => !!e.videos[0]?.erro); await new Promise(r => setTimeout(r, 1050));
  await ligar(s, { nome: 'PC novo' }); assert.equal(s.store.carregar(id).erro.onde, 'Mac da Ana'); assert.equal((await s.estado()).videos[0].erro.onde, 'Mac da Ana');
});
