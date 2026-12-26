import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Computador, POSSE_MS } from '../lib/computador.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Orquestrador } from '../lib/orquestrador.mjs';
import { criarFicha, textoDaEspera } from '../lib/ficha.mjs';
import { arqPrevia, previaEm } from '../lib/previa.mjs';
import { refazerVideo, ajustarPronto } from '../lib/nova-versao.mjs';
import { resumoDasSalas } from '../lib/resumo.mjs';
import { carregarSalas } from '../lib/salas.mjs';
import { CONTEXTO, ESTADOS, GRAVACAO, comandoDe, sha } from './fixtures/computador-falso.mjs';

const respiro = () => new Promise(r => setTimeout(r, 5));
const PULAR = ['pesquisa', 'roteiro', 'analise'], A = 'posse-do-processo-a', B = 'posse-do-processo-b';
const recusa = (codigo, status) => e => { assert.equal(e.codigo, codigo, e.message); if (status) assert.equal(e.status, status); return true; };

// A server with the mode on, without HTTP. `relogio.anda(ms)` moves the clock of the computer and of the stopwatch.
function montar({ dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-comp-')), relogio = { agora: 1_800_000_000_000 }, versao = '0.13.0', postagem } = {}) {
  relogio.anda ??= ms => { relogio.agora += ms; };
  const store = new FichasStore(dados); store.garantirPastas();
  const c = new Computador({ dados, versao, agora: () => relogio.agora, passou: () => relogio.agora, livre: () => relogio.livre ?? 500e9 });
  const pedir = (tipo, a) => c.pedir({ ...a, fichaId: a.ficha.id, tipo, sessao: a.ficha.edicao?.sessao ?? null });
  const o = new Orquestrador({ store, config: {}, cerebroDir: store.cerebroDir, runners: { edicao: a => pedir('edicao', a), previa: a => pedir('previa', a), postagem: postagem || (async () => ({ legenda: 'L', hashtags: [], horario: '2099-01-01T21:00:00.000Z', motivoHorario: '' })) } });
  o.cronometro.agora = () => relogio.agora;
  const nova = (id, etapa = 'bruto-recebido', mais = {}) => { fs.mkdirSync(path.join(store.pasta(id), 'edit'), { recursive: true }); return store.salvar({ ...criarFicha({ id, porta: 'bruto', tema: id, bruto: 'bruto.mov', pular: PULAR, agora: 1, noComputador: GRAVACAO }), etapa, ...mais }); };
  const edit = (id, nome) => path.join(store.pasta(id), 'edit', nome);
  return { dados, relogio, store, c, o, nova, edit };
}
const ligado = m => { m.c.ultimoPalpite = -Infinity; const { codigo } = m.c.novoCodigo(); return m.c.ligar({ codigo, nome: 'Mac da Ana', versao: '0.13.0' }).credencial; };
const pegar = (c, posse = A) => c.trabalho({ posse });
const mandar = (c, t, nome, conteudo, posse = A) => { const total = Buffer.from(conteudo); return c.receber(t.id, posse, nome, { tamanho: total.length, sha256: sha(total), inicio: 0 }, total); };
const ARQUIVOS = { PREPARAR: { 'painel-contexto.json': JSON.stringify(CONTEXTO) }, ESCOLHAS_PRONTAS: { 'plano.md': '# Plano' }, REVISAR: { 'plano.md': '# Plano 2' }, EXPORTAR: { 'final.mp4': 'mp4 inteiro', 'resumo.md': 'Tema: x' }, previa: { 'previa.mp4': 'prévia inteira' } };
const resposta = t => (t.tipo === 'previa' ? { ok: true } : { ok: true, sessao: 'S1', estado: { etapa: ESTADOS[comandoDe(t)], progresso: 1, mensagem: 'feito' } });
async function fazer(c, t, posse = A) { for (const [n, x] of Object.entries(ARQUIVOS[comandoDe(t)])) await mandar(c, t, n, x, posse); return c.terminar(t.id, posse, resposta(t)); }

// ---- signing in ----
test('código: 8 caracteres sem os que se confundem, vale uma vez e por 10 minutos', () => {
  const m = montar(), { codigo, venceEm } = m.c.novoCodigo();
  assert.match(codigo, /^[A-HJ-KM-NP-Z2-9]{8}$/); assert.equal(venceEm, m.relogio.agora + 10 * 60_000);
  assert.throws(() => m.c.ligar({ codigo: 'AAAAAAAA', nome: 'x', versao: '0.13.0' }), recusa('codigo', 403)); m.relogio.anda(1000);
  const { credencial } = m.c.ligar({ codigo: ` ${codigo.slice(0, 4).toLowerCase()}-${codigo.slice(4)} `, nome: '  Mac\nda Ana ', versao: '0.13.0' }); // typed the way people type
  assert.equal(Buffer.from(credencial, 'base64url').length, 32); assert.equal(m.c.quem(credencial).nome, 'Mac da Ana'); m.relogio.anda(1000);
  assert.throws(() => m.c.ligar({ codigo, nome: 'x', versao: '0.13.0' }), recusa('codigo', 403));
  const outro = m.c.novoCodigo(); m.relogio.anda(10 * 60_000 + 1); assert.throws(() => m.c.ligar({ codigo: outro.codigo, nome: 'x', versao: '0.13.0' }), recusa('codigo', 403)); assert.ok(m.c.quem(credencial));
});
test('código: um palpite por segundo ao todo, com a mesma resposta com ou sem código aberto; errar não mata o código', () => {
  const m = montar(), dizer = codigo => { try { return m.c.ligar({ codigo, versao: '0.13.0' }) && 'ligou'; } catch (e) { return [e.status, e.codigo, e.message]; } }, sem = dizer('ABCDEFGH'); assert.deepEqual(sem.slice(0, 2), [403, 'codigo']);
  const { codigo } = m.c.novoCodigo(), errado = codigo === 'ABCDEFGH' ? 'HGFEDCBA' : 'ABCDEFGH'; for (let i = 0; i < 50; i++) { m.relogio.anda(1000); assert.deepEqual(dizer(errado), sem); }
  assert.deepEqual(dizer(codigo).slice(0, 2), [429, 'espere'], 'nem o certo passa antes da hora'); m.relogio.anda(999); assert.equal(dizer(codigo)[0], 429); m.relogio.anda(1);
  // What cannot be a code is not a guess: it takes nobody's turn.
  for (const x of ['', 'abc', 'ABCDEFG0', 'ABCDEFGHJ', {}]) assert.deepEqual(dizer(x), sem); assert.equal(dizer(codigo), 'ligou');
});
test('o relógio do servidor voltou uma hora: a posse, o código e o "ligado agora" seguem pelo tempo que passou', async () => {
  let passou = 0; const m = montar(), c = new Computador({ dados: m.dados, versao: '0.13.0', agora: () => m.relogio.agora, passou: () => passou, livre: () => 500e9 }); m.nova('a');
  const { codigo } = c.novoCodigo(); m.relogio.anda(-3600_000); c.ligar({ codigo, nome: 'x', versao: '0.13.0' }); c.pedir({ fichaId: 'a', tipo: 'edicao', comando: 'PREPARAR', pastaVideo: m.store.pasta('a') }); const t = await c.trabalho({ posse: A });
  passou += 59_000; assert.equal(await c.trabalho({ posse: B }), null); passou += 2000; assert.equal((await c.trabalho({ posse: B })).id, t.id); assert.equal(c.estado().online, true); passou += 60_001; assert.equal(c.estado().online, false);
  const outro = c.novoCodigo(); m.relogio.anda(-3600_000); passou += 10 * 60_000 + 1; assert.throws(() => c.ligar({ codigo: outro.codigo, versao: '0.13.0' }), recusa('codigo'));
});
test('credencial: no disco só fica a impressão digital, só pro dono; desligar e ligar outro invalidam na hora', () => {
  const m = montar(), cred = ligado(m), arq = path.join(m.dados, 'computador.json'), texto = fs.readFileSync(arq, 'utf8');
  assert.ok(!texto.includes(cred)); if (process.platform !== 'win32') assert.equal(fs.statSync(arq).mode & 0o077, 0);
  assert.ok(montar({ dados: m.dados, relogio: m.relogio }).c.quem(cred), 'vale depois de reabrir');
  for (const x of [null, undefined, '', 'x', cred + 'a', cred.slice(1)]) assert.equal(m.c.quem(x), null);
  const outra = ligado(m); assert.equal(m.c.quem(cred), null); assert.ok(m.c.quem(outra));
  m.relogio.anda(1000); m.c.desligar(); assert.equal(m.c.quem(outra), null); assert.deepEqual([m.c.estado().ligado, m.c.estado().gravacoes], [false, []]);
});
test('versões diferentes: não liga, não gasta o código e diz qual atualizar', () => {
  const m = montar(), { codigo } = m.c.novoCodigo();
  assert.throws(() => m.c.ligar({ codigo, nome: 'x', versao: '0.12.9' }), e => recusa('versao', 409)(e) && e.mais.atualizar === 'computador'); m.relogio.anda(1000);
  assert.throws(() => m.c.ligar({ codigo, nome: 'x', versao: '0.14.0' }), e => e.mais.atualizar === 'oficina'); m.relogio.anda(1000);
  m.c.ligar({ codigo, nome: 'x', versao: '0.13.0' }); assert.equal(m.c.estado().atualizar, null);
  assert.throws(() => m.c.contato('0.13.1'), e => recusa('versao', 409)(e) && e.mais.atualizar === 'oficina');
  assert.deepEqual([m.c.estado().versao, m.c.estado().atualizar], ['0.13.1', 'oficina']); m.c.contato('0.13.0'); assert.equal(m.c.estado().atualizar, null);
});
test('estado: nome, visto e online; a lista de gravações não mostra a que já está num vídeo', () => {
  const m = montar(); assert.deepEqual(m.c.estado(), { ligado: false, nome: null, visto: null, online: false, versao: null, atualizar: null, codigoVenceEm: null, semEspaco: false, naCaixa: [], gravacoes: [] });
  ligado(m); m.c.guardarGravacoes([GRAVACAO, { ...GRAVACAO, id: 'g2', nome: '../../x/<b>outra.mp4', duracao: null }, { id: 'g3', nome: 'notas.txt', tamanho: 1 }, { id: '../g4', nome: 'a.mp4', tamanho: 1 }, { id: 'g5', nome: 'a.mp4', tamanho: -1 }, null]);
  assert.deepEqual(m.c.estado().gravacoes, [GRAVACAO, { id: 'g2', nome: '<b>outra.mp4', tamanho: GRAVACAO.tamanho, duracao: null }]);
  m.nova('a'); assert.deepEqual(m.c.estado().gravacoes.map(g => g.id), ['g2']); m.store.salvar({ ...m.store.carregar('a'), etapa: 'cancelado' }); assert.equal(m.c.estado().gravacoes.length, 2);
  assert.equal(m.c.estado().online, true); m.relogio.anda(POSSE_MS + 1); assert.deepEqual([m.c.estado().online, m.c.estado().visto], [false, m.relogio.agora - POSSE_MS - 1]);
});

// ---- the way of a video ----
test('do preparar ao MP4: os arquivos pequenos voltam, a prévia e o final só aparecem inteiros', async () => {
  const m = montar(); ligado(m); m.nova('a'); fs.writeFileSync(path.join(m.store.pasta('a'), 'roteiro.md'), 'Fala'); m.o.acordar(); await respiro();
  let t = await pegar(m.c); assert.deepEqual([t.tipo, t.comando, t.sessao, t.ficha.id], ['edicao', 'PREPARAR', null, 'a']);
  assert.deepEqual(t.gravacao, { ...GRAVACAO, arquivo: 'bruto.mov', de: null }); assert.deepEqual(t.desce.map(d => d.caminho), ['roteiro.md']); assert.deepEqual(t.exige, ['painel-contexto.json']);
  m.c.andamento(t.id, A, { estado: { etapa: 'preparando', progresso: 0.3, mensagem: 'Transcrevendo', lixo: 'x' } }); assert.deepEqual(m.o.andamento('a'), { progresso: 0.3, mensagem: 'Transcrevendo' });
  await fazer(m.c, t); await respiro(); let f = m.store.carregar('a'); assert.deepEqual([f.etapa, f.edicao.sessao], ['escolhas-edicao', 'S1']);
  const contexto = JSON.parse(fs.readFileSync(m.edit('a', 'painel-contexto.json'), 'utf8')); assert.equal(contexto.pasta, undefined, 'a pasta é a do outro computador'); assert.deepEqual(contexto.videos, [{ arquivo: 'bruto.mov', caminho: 'bruto.mov', orientacao: 'vertical', duracao: 60 }]);
  assert.ok(fs.existsSync(m.edit('a', 'escritorio.json')), 'o painel sabe que é da Oficina');

  fs.writeFileSync(m.edit('a', 'escolhas.json'), '{"caminho":"x"}'); for (const d of ['imagens', 'broll']) { fs.mkdirSync(path.join(m.store.pasta('a'), d)); fs.writeFileSync(path.join(m.store.pasta('a'), d, 'foto 1.png'), 'png'); }
  m.o.evento('a', { tipo: 'escolhas-prontas' }); await respiro(); t = await pegar(m.c);
  assert.deepEqual([t.comando, t.sessao], ['ESCOLHAS_PRONTAS', 'S1']); assert.deepEqual(t.desce.map(d => d.caminho), ['roteiro.md', 'edit/escolhas.json', 'imagens/foto 1.png', 'broll/foto 1.png']);
  for (const d of t.desce) { assert.match(d.nome, /^[0-9a-f]{16}$/); assert.equal(d.tamanho, fs.statSync(path.join(m.store.pasta('a'), d.caminho)).size); assert.equal(m.c.paraBaixar(t.id, A, d.nome), path.join(m.store.pasta('a'), d.caminho)); }
  await fazer(m.c, t); await respiro(); assert.equal(m.store.carregar('a').etapa, 'aprovacao-video'); assert.equal(previaEm(m.store.pasta('a')), null);

  t = await pegar(m.c); assert.deepEqual([t.tipo, t.comando, t.desce], ['previa', null, []]); m.c.andamento(t.id, A, { progresso: 0.5 }); assert.equal(m.o.andamento('a').progresso, 0.5);
  await mandar(m.c, t, 'previa.mp4', 'prévia inteira'); assert.equal(previaEm(m.store.pasta('a')), null, 'só no fim'); m.c.terminar(t.id, A, { ok: true }); await respiro();
  assert.equal(fs.readFileSync(arqPrevia(m.store.pasta('a')), 'utf8'), 'prévia inteira'); assert.equal(m.o.ocupado('a'), false);

  m.o.evento('a', { tipo: 'revisar', texto: 'letra maior' }); await respiro(); t = await pegar(m.c); assert.equal(t.comando, 'REVISAR: letra maior'); await fazer(m.c, t); await respiro();
  await fazer(m.c, await pegar(m.c)); await respiro(); m.o.evento('a', { tipo: 'aprovou' }); await respiro(); t = await pegar(m.c); assert.deepEqual([t.comando, t.exige], ['EXPORTAR', ['final.mp4', 'resumo.md']]);
  fs.writeFileSync(m.edit('a', 'transcricao.md'), 'a fala da versão de antes'); await mandar(m.c, t, 'miniatura.jpg', Buffer.from([0xff, 0xd8, 0xff, 1])); await fazer(m.c, t); await m.o.esperarOcioso();
  assert.equal(m.store.carregar('a').etapa, 'aprovacao-pacote'); assert.equal(fs.readFileSync(m.edit('a', 'final.mp4'), 'utf8'), 'mp4 inteiro'); assert.equal(fs.existsSync(m.edit('a', 'transcricao.md')), false);
  assert.ok(fs.statSync(m.edit('a', 'miniatura.jpg')).mtimeMs >= fs.statSync(m.edit('a', 'final.mp4')).mtimeMs, 'a miniatura serve sem o FFmpeg'); assert.equal(await pegar(m.c), null);
  assert.deepEqual(fs.readdirSync(path.join(m.dados, 'computador')), [], 'nada fica pra trás');
});
test('fim: faltando arquivo não vale; repetido responde igual; estado de outra etapa é recusado', async () => {
  const m = montar(); ligado(m); m.nova('a', 'exportando'); m.o.acordar(); await respiro(); const t = await pegar(m.c);
  assert.throws(() => m.c.terminar(t.id, A, resposta(t)), e => recusa('faltam', 409)(e) && assert.deepEqual(e.mais.faltam, ['final.mp4', 'resumo.md']) === undefined);
  await mandar(m.c, t, 'final.mp4', 'mp4 inteiro'); assert.throws(() => m.c.terminar(t.id, A, resposta(t)), recusa('faltam')); assert.equal(fs.existsSync(m.edit('a', 'final.mp4')), false); await mandar(m.c, t, 'resumo.md', 'Tema');
  assert.deepEqual(fs.readdirSync(path.join(m.store.pasta('a'), 'edit')), ['escritorio.json']);
  for (const estado of [undefined, null, { etapa: 'revisao' }]) assert.throws(() => m.c.terminar(t.id, A, { ok: true, sessao: 'S', estado }), recusa('estado', 400));
  assert.deepEqual(m.c.terminar(t.id, A, resposta(t)), { ok: true }); await m.o.esperarOcioso(); const { mtimeMs } = fs.statSync(m.edit('a', 'final.mp4'));
  assert.deepEqual(m.c.terminar(t.id, A, resposta(t)), { ok: true }); await pegar(m.c); assert.deepEqual(m.c.terminar(t.id, A, resposta(t)), { ok: true }); assert.equal(fs.statSync(m.edit('a', 'final.mp4')).mtimeMs, mtimeMs);
  assert.equal(m.store.carregar('a').etapa, 'aprovacao-pacote'); assert.deepEqual(montar({ dados: m.dados, relogio: m.relogio }).c.terminar(t.id, A, resposta(t)), { ok: true }, 'também depois de reabrir');
});
test('o que deu errado no computador é o erro da ficha, traduzido, e tentar de novo é outro trabalho', async () => {
  const m = montar(); ligado(m); m.nova('a'); m.o.acordar(); await respiro(); const t = await pegar(m.c);
  assert.deepEqual(m.c.terminar(t.id, A, { ok: false, erro: 'Falta instalar o FFmpeg' }), { ok: true }); await respiro(); assert.equal(m.store.carregar('a').erro.mensagem, 'Falta instalar o FFmpeg'); assert.equal(await pegar(m.c), null);
  m.o.evento('a', { tipo: 'tentar-de-novo' }); await respiro(); const outro = await pegar(m.c); assert.notEqual(outro.id, t.id); assert.deepEqual(m.c.terminar(t.id, A, { ok: false, erro: 'x' }), { ok: true }); assert.equal(m.store.carregar('a').erro, null);
});

// ---- the files ----
test('arquivo: em partes, continua de onde parou; tamanho ou SHA errado não fica', async () => {
  const m = montar(); ligado(m); m.nova('a', 'exportando'); m.o.acordar(); await respiro(); const t = await pegar(m.c), total = Buffer.from('0123456789'), cab = { tamanho: 10, sha256: sha(total) };
  const por = (inicio, dados, mais) => m.c.receber(t.id, A, 'final.mp4', { ...cab, inicio, ...mais }, Buffer.from(dados));
  assert.deepEqual(await por(0, '0123'), { recebido: 4, completo: false }); assert.deepEqual(await por(0, ''), { recebido: 4, completo: false });
  await assert.rejects(por(0, '0123'), e => recusa('inicio', 409)(e) && e.mais.recebido === 4); await assert.rejects(por(4, '4567890123'), recusa('tamanho', 400));
  assert.throws(() => m.c.terminar(t.id, A, resposta(t)), recusa('faltam')); assert.deepEqual(await por(4, '456789'), { recebido: 10, completo: true }); assert.deepEqual(await por(0, '0123'), { recebido: 10, completo: true });
  // Another one in its place, with a byte changed on the way.
  await assert.rejects(m.c.receber(t.id, A, 'resumo.md', { tamanho: 4, sha256: sha('Tema'), inicio: 0 }, Buffer.from('Tama')), e => recusa('sha', 422)(e) && e.mais.recebido === 0); assert.throws(() => m.c.terminar(t.id, A, resposta(t)), recusa('faltam'));
  await assert.rejects(por(0, 'x', { tamanho: 0 }), recusa('tamanho', 400)); await assert.rejects(por(0, 'x', { tamanho: 1e13 }), recusa('tamanho', 413)); await assert.rejects(por(0, 'x', { sha256: 'abc' }), recusa('sha', 400));
});
test('arquivo: só os nomes da lista daquele comando, e nada fora da pasta', async () => {
  const m = montar(); ligado(m); m.nova('a'); m.o.acordar(); await respiro(); const t = await pegar(m.c);
  for (const nome of ['final.mp4', 'previa.mp4', 'escolhas.json', 'estado.json', 'ficha.json', '../ficha.json', '..\\ficha.json', 'projeto/index.html', '__proto__', 'constructor', '']) await assert.rejects(mandar(m.c, t, nome, 'x'), recusa('nome', 400), nome);
  await assert.rejects(mandar(m.c, t, 'painel-contexto.json', 'não é json'), recusa('conteudo', 422)); await assert.rejects(mandar(m.c, t, 'painel-contexto.json', '[1]'), recusa('conteudo'));
  for (const nome of ['../ficha.json', 'ficha.json', 'roteiro.md', '0000000000000000']) assert.throws(() => m.c.paraBaixar(t.id, A, nome), recusa('nome', 404));
  // What the panel opens is by name, inside the folder of the video.
  const mau = { ...CONTEXTO, audios: [{ arquivo: 'voz.wav', caminho: '/etc/passwd' }, { arquivo: '../../../config.json' }] }; await mandar(m.c, t, 'painel-contexto.json', JSON.stringify(mau)); m.c.terminar(t.id, A, resposta(t));
  assert.deepEqual(JSON.parse(fs.readFileSync(m.edit('a', 'painel-contexto.json'), 'utf8')).audios, [{ arquivo: 'voz.wav', caminho: 'voz.wav' }, { arquivo: 'config.json', caminho: 'config.json' }]);
});
test('atalho (link) na pasta do vídeo não desce', { skip: process.platform === 'win32' }, async () => {
  const m = montar(); ligado(m); m.nova('a', 'editando'); fs.mkdirSync(path.join(m.store.pasta('a'), 'imagens')); fs.symlinkSync('/etc/passwd', path.join(m.store.pasta('a'), 'imagens', 'x.png')); m.o.acordar(); await respiro(); assert.deepEqual((await pegar(m.c)).desce, []);
});

// ---- never two, never lost ----
test('um por vez: quem pegou recebe o mesmo de novo; outro só depois de 60 s sem notícia, e aí o primeiro para', async () => {
  const m = montar(); ligado(m); m.nova('a'); m.o.acordar(); await respiro(); const t = await pegar(m.c, A); assert.equal((await pegar(m.c, A)).id, t.id, 'a resposta se perdeu no caminho'); assert.equal(await pegar(m.c, B), null);
  m.relogio.anda(50_000); m.c.andamento(t.id, A, {}); m.relogio.anda(50_000); assert.equal(await pegar(m.c, B), null); assert.throws(() => m.c.andamento(t.id, B, {}), recusa('tomado', 409));
  // Offline for hours, and nobody else came: it is still its own.
  m.relogio.anda(5 * 3600_000); m.c.bater(); assert.deepEqual(m.c.andamento(t.id, A, {}), { cancelado: false }); assert.equal(await pegar(m.c, B), null);
  m.relogio.anda(POSSE_MS + 1); assert.equal((await pegar(m.c, B)).id, t.id); assert.throws(() => m.c.andamento(t.id, A, {}), recusa('tomado')); await assert.rejects(mandar(m.c, t, 'painel-contexto.json', '{}', A), recusa('tomado')); assert.throws(() => m.c.terminar(t.id, A, resposta(t)), recusa('tomado'));
  await fazer(m.c, t, B); await respiro(); assert.equal(m.store.carregar('a').etapa, 'escolhas-edicao');
});
test('dois vídeos: enquanto um é feito, o outro não sai, nem pro mesmo computador', async () => {
  const m = montar(); ligado(m); m.nova('a', 'aprovacao-video'); m.nova('b'); m.o.acordar(); await respiro(); const t = await pegar(m.c, A), ids = m.c.trabalhos.map(x => x.id); assert.equal(ids.length, 2);
  assert.equal((await pegar(m.c, A)).id, t.id); await fazer(m.c, t); assert.equal((await pegar(m.c, A)).id, ids.find(i => i !== t.id));
});
test('a Oficina fecha e abre com o trabalho no computador: é o mesmo trabalho, com o que já tinha chegado', async () => {
  const m = montar(), cred = ligado(m); m.nova('a', 'exportando'); m.o.acordar(); await respiro(); const t = await pegar(m.c), final = Buffer.from('mp4 inteiro');
  await m.c.receber(t.id, A, 'final.mp4', { tamanho: final.length, sha256: sha(final), inicio: 0 }, final.subarray(0, 5)); await mandar(m.c, t, 'resumo.md', 'Tema'); m.c.parar(); await m.o.pararTudo(); assert.equal(m.store.carregar('a').erro, null);
  const d = montar({ dados: m.dados, relogio: m.relogio }); assert.ok(d.c.quem(cred)); d.o.retomar(); await respiro();
  assert.equal(await pegar(d.c, B), null, 'acabou de abrir: quem estava com ele tem 60 s pra aparecer'); assert.deepEqual(d.c.andamento(t.id, A, { estado: { etapa: 'exportando', progresso: 0.5, mensagem: 'x' } }), { cancelado: false });
  assert.equal(d.o.andamento('a').progresso, 0.5); assert.deepEqual(await d.c.receber(t.id, A, 'final.mp4', { tamanho: final.length, sha256: sha(final), inicio: 5 }, final.subarray(5)), { recebido: final.length, completo: true });
  d.c.terminar(t.id, A, resposta(t)); await d.o.esperarOcioso(); assert.equal(d.store.carregar('a').etapa, 'aprovacao-pacote'); assert.equal(fs.readFileSync(d.edit('a', 'final.mp4'), 'utf8'), 'mp4 inteiro');
});
test('o fim chega com a Oficina abrindo, ou ela cai logo depois dele: o resultado vale e nada é refeito', async () => {
  const m = montar(); ligado(m); m.nova('a', 'exportando'); m.o.acordar(); await respiro(); const t = await pegar(m.c); for (const [n, x] of Object.entries(ARQUIVOS.EXPORTAR)) await mandar(m.c, t, n, x); await m.o.pararTudo();
  const d = montar({ dados: m.dados, relogio: m.relogio }); assert.deepEqual(d.c.terminar(t.id, A, resposta(t)), { ok: true }); // nobody is waiting for it yet
  const e = montar({ dados: m.dados, relogio: m.relogio }); assert.equal(await pegar(e.c), null); e.o.retomar(); await e.o.esperarOcioso();
  assert.equal(e.store.carregar('a').etapa, 'aprovacao-pacote'); assert.equal(e.store.carregar('a').edicao.sessao, 'S1'); assert.equal(fs.readFileSync(e.edit('a', 'final.mp4'), 'utf8'), 'mp4 inteiro');
});
test('a Oficina cai no meio de guardar os arquivos do fim: mandar o fim de novo termina o que faltou', async () => {
  const m = montar(); ligado(m); m.nova('a', 'exportando'); m.o.acordar(); await respiro(); const t = await pegar(m.c); for (const [n, x] of Object.entries(ARQUIVOS.EXPORTAR)) await mandar(m.c, t, n, x);
  const pasta = path.join(m.dados, 'computador', t.id); fs.renameSync(path.join(pasta, fs.readdirSync(pasta).find(n => n.startsWith('final.mp4'))), m.edit('a', 'final.mp4')); m.c.terminar(t.id, A, resposta(t)); await m.o.esperarOcioso(); assert.equal(m.store.carregar('a').etapa, 'aprovacao-pacote'); assert.equal(fs.readFileSync(m.edit('a', 'resumo.md'), 'utf8'), 'Tema: x');
});

test('a ficha que não dá pra ler agora não derruba o trabalho, e o que sobrou de um que acabou sai ao abrir', async () => {
  const m = montar(); ligado(m); m.nova('a'); m.o.acordar(); await respiro(); const t = await pegar(m.c), arq = path.join(m.store.pasta('a'), 'ficha.json'), ficha = fs.readFileSync(arq); fs.writeFileSync(arq, '{'); assert.deepEqual(m.c.andamento(t.id, A, {}), { cancelado: false }); fs.writeFileSync(arq, ficha);
  const sobra = path.join(m.dados, 'computador', 'x'); fs.mkdirSync(sobra, { recursive: true }); m.c.iniciar(); m.c.parar(); assert.equal(fs.existsSync(sobra), false);
});
// ---- what she decides while the computer is away ----
test('cancelar vence: o computador fica sabendo, o resultado atrasado não entra e voltar é outro trabalho', async () => {
  const m = montar(); ligado(m); m.nova('a', 'exportando'); m.o.acordar(); await respiro(); const t = await pegar(m.c); await mandar(m.c, t, 'final.mp4', 'velho');
  m.o.evento('a', { tipo: 'cancelou-edicao' }); await respiro(); const r = m.c.andamento(t.id, A, {}); assert.equal(r.cancelado, true); assert.match(r.motivo, /cancelada/);
  await assert.rejects(mandar(m.c, t, 'resumo.md', 'x'), recusa('descartado', 410)); assert.throws(() => m.c.terminar(t.id, A, resposta(t)), recusa('descartado', 410)); assert.equal(fs.existsSync(m.edit('a', 'final.mp4')), false); assert.equal(m.store.carregar('a').erro, null);
  m.o.evento('a', { tipo: 'voltar-pra-edicao' }); await respiro(); assert.throws(() => m.c.terminar(t.id, A, resposta(t)), recusa('descartado')); const novo = await pegar(m.c); assert.notEqual(novo.id, t.id);
  assert.throws(() => m.c.terminar(novo.id, A, resposta(novo)), recusa('faltam'), 'o que tinha chegado do outro não conta');
});
test('cancelada enquanto o último pedaço é conferido: o arquivo não fica', async () => {
  const m = montar(); ligado(m); m.nova('a', 'exportando'); m.o.acordar(); await respiro(); const t = await pegar(m.c), chegando = mandar(m.c, t, 'final.mp4', 'x'.repeat(100_000)); m.o.evento('a', { tipo: 'cancelou-edicao' }); await assert.rejects(chegando, recusa('descartado', 410)); assert.equal(fs.existsSync(m.edit('a', 'final.mp4')), false);
});
test('cancelada com a Oficina caindo antes de soltar o trabalho: ao abrir, ele também não vale', async () => {
  const m = montar(); ligado(m); m.nova('a'); m.o.acordar(); await respiro(); const t = await pegar(m.c); m.store.salvar({ ...m.store.carregar('a'), etapa: 'cancelado', historico: [...m.store.carregar('a').historico, { em: 2, etapa: 'cancelado', nota: 'x' }] });
  const d = montar({ dados: m.dados, relogio: m.relogio }); assert.equal(d.c.andamento(t.id, A, {}).cancelado, true); fs.rmSync(m.store.pasta('a'), { recursive: true }); assert.equal(m.c.andamento(t.id, A, {}).cancelado, true); assert.equal(d.c.andamento('nunca-existiu', A, {}).cancelado, true);
});
test('com a prévia esperando o computador, dá pra pedir ajuste, aprovar e editar de novo; com ela sendo feita, não', async () => {
  for (const [ev, comando] of [[{ tipo: 'revisar', texto: 'letra maior' }, 'REVISAR: letra maior'], [{ tipo: 'aprovou' }, 'EXPORTAR']]) {
    const m = montar(); ligado(m); m.nova('a', 'aprovacao-video'); m.nova('b', 'aprovacao-video'); m.o.acordar(); await respiro(); const velho = await pegar(m.c), id = velho.ficha.id, outro = id === 'a' ? 'b' : 'a';
    assert.throws(() => m.o.evento(id, ev), /ainda está trabalhando/); assert.equal(m.o.preso(id), true); assert.equal(m.o.preso(outro), false, 'a dele ninguém está fazendo');
    m.relogio.anda(POSSE_MS + 1); m.c.bater(); assert.equal(m.o.preso(id), false); m.o.evento(id, ev); await respiro(); assert.equal(m.c.andamento(velho.id, A, {}).cancelado, true); assert.throws(() => m.c.terminar(velho.id, A, { ok: true }), recusa('descartado'));
    const agora = m.c.trabalhos.find(t => t.fichaId === id); assert.equal(agora.comando, comando); assert.equal(m.o.semPrevia.has(id), false); m.c.parar(); await m.o.pararTudo();
  }
});
test('editar de novo: a versão nova sai da gravação que ficou na pasta da outra, e o ajuste continua no mesmo lugar', async () => {
  const m = montar(), pronto = { edicao: { sessao: 'S1' }, postagem: { legenda: 'L' } }; ligado(m); m.nova('a', 'pronto-pra-postar', pronto); fs.writeFileSync(m.edit('a', 'final.mp4'), 'v1'); fs.mkdirSync(path.join(m.store.pasta('a'), 'imagens')); fs.writeFileSync(path.join(m.store.pasta('a'), 'imagens', 'x.png'), 'png');
  const nova = await refazerVideo({ store: m.store, ficha: m.store.carregar('a') }); assert.deepEqual([nova.bruto, nova.brutoNoComputador], ['bruto.mov', { ...GRAVACAO, de: 'a' }]); m.o.acordar(); await respiro();
  let t = await pegar(m.c); assert.deepEqual([t.ficha.id, t.comando, t.gravacao.de, t.desce.map(d => d.caminho)], [nova.id, 'PREPARAR', 'a', ['imagens/x.png']]); await fazer(m.c, t); await respiro();
  const ajuste = ajustarPronto({ store: m.store, ficha: m.store.carregar('a'), texto: 'sem música' }); assert.equal(ajuste.id, 'a'); m.o.acordar(); await respiro(); t = await pegar(m.c); assert.deepEqual([t.ficha.id, t.comando, t.sessao], ['a', 'REVISAR: sem música', 'S1']);
  const guardada = m.store.listar().find(f => f.semProjeto); assert.equal((await refazerVideo({ store: m.store, ficha: guardada })).brutoNoComputador.de, 'a'); m.c.parar(); await m.o.pararTudo();
});

// ---- waiting is not an error and is not time ----
test('esperando o computador: sem erro, sem contar tempo, e a tela sabe a diferença entre desligado e ocupado', async () => {
  const m = montar(); m.nova('a', 'editando'); m.o.acordar(); await respiro(); m.relogio.anda(3 * 86_400_000); assert.equal(m.store.carregar('a').erro, null); assert.equal(m.c.situacao('a'), 'esperando'); assert.equal(m.o.tempo('a'), null);
  ligado(m); assert.equal(m.c.situacao('a'), 'fila'); const t = await pegar(m.c); assert.equal(m.c.situacao('a'), null); m.relogio.anda(40_000); m.c.andamento(t.id, A, {}); m.relogio.anda(20_000); await fazer(m.c, t); await respiro();
  m.relogio.anda(3600_000); const p = await pegar(m.c); m.relogio.anda(5000); await fazer(m.c, p); await m.o.esperarOcioso(); assert.deepEqual(m.o.cronometro.amostras('edicao').map(x => x.ms), [65_000], 'só o trabalho');
});
test('sumiu no meio e voltou: continua, mas a medida não vira amostra', async () => {
  const m = montar(); ligado(m); m.nova('a', 'exportando'); m.o.acordar(); await respiro(); const t = await pegar(m.c); m.relogio.anda(30_000); m.c.bater(); assert.equal(m.c.situacao('a'), null); m.relogio.anda(POSSE_MS); m.c.bater(); assert.equal(m.c.situacao('a'), 'esperando'); assert.equal(m.store.carregar('a').erro, null);
  m.c.contato('0.13.0'); m.c.andamento(t.id, A, {}); assert.equal(m.c.situacao('a'), null); await fazer(m.c, t); await m.o.esperarOcioso(); assert.equal(m.store.carregar('a').etapa, 'aprovacao-pacote'); assert.deepEqual(m.o.cronometro.amostras('exportacao'), []);
});
test('a Oficina fechou com o computador trabalhando: ninguém mediu aquele tempo, então não vira amostra', async () => {
  const m = montar(); ligado(m); m.nova('a', 'exportando'); m.o.acordar(); await respiro(); const t = await pegar(m.c); m.relogio.anda(5000); await m.o.pararTudo(); m.relogio.anda(20_000);
  const d = montar({ dados: m.dados, relogio: m.relogio }); d.o.retomar(); await respiro(); m.relogio.anda(1000); await fazer(d.c, t); await d.o.esperarOcioso(); assert.equal(d.store.carregar('a').etapa, 'aprovacao-pacote'); assert.deepEqual(d.o.cronometro.amostras('exportacao'), []);
});
test('desligar no meio: para de valer na hora, o vídeo espera, e quem ligar depois pega', async () => {
  const m = montar(); ligado(m); m.nova('a'); m.o.acordar(); await respiro(); const t = await pegar(m.c); m.c.desligar(); assert.equal(m.c.situacao('a'), 'esperando'); assert.equal(m.store.carregar('a').erro, null); ligado(m); assert.equal((await pegar(m.c, B)).id, t.id);
});
test('espera longa: responde assim que aparece trabalho, e para quando a conexão cai ou a Oficina fecha', async () => {
  const m = montar(); ligado(m); const p = m.c.trabalho({ posse: A, esperaMs: 20_000 }); m.nova('a'); m.o.acordar(); const t0 = Date.now(); assert.equal((await p).ficha.id, 'a'); assert.ok(Date.now() - t0 < 1000);
  const m2 = montar(); ligado(m2); const ctrl = new AbortController(), q = m2.c.trabalho({ posse: A, esperaMs: 20_000, signal: ctrl.signal }); ctrl.abort(); m2.nova('b'); m2.o.acordar(); assert.equal(await q, null); assert.equal(m2.c.trabalhos[0]?.posse ?? null, null, 'ninguém ficou com ele');
  const m3 = montar(); ligado(m3); const r = m3.c.trabalho({ posse: A, esperaMs: 20_000 }); m3.c.parar(); assert.equal(await r, null);
});
test('os textos: "Esperando o seu computador" na ficha e na sala, sem dizer que ela trabalha', () => {
  const f = { ...criarFicha({ id: 'a', porta: 'bruto', bruto: 'b.mov', noComputador: GRAVACAO }), etapa: 'editando', esperandoComputador: true }; assert.equal(textoDaEspera(f), 'Esperando o seu computador');
  const sala = fs => resumoDasSalas(carregarSalas(), fs).find(s => s.chave === 'edicao').fazendo; assert.deepEqual(sala([f]), { estado: 'ocioso', texto: 'Esperando o seu computador' }); assert.equal(sala([f, { ...f, esperandoComputador: false }]).estado, 'trabalhando');
  assert.equal('brutoNoComputador' in criarFicha({ id: 'a', porta: 'bruto', bruto: 'b.mov' }), false);
});

// ---- a disk that fails, or is full ----
// `falhar(n)`: the next n times that computador.json is written, the disk refuses.
function comDiscoRuim(m) { const salvar = m.c.salvar; let faltam = 0; m.c.salvar = function (...a) { if (faltam > 0) { faltam--; throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); } return salvar.apply(this, a); }; return n => { faltam = n; }; }
test('o fim que não deu pra gravar não muda nada, e mandado de novo termina de verdade', async () => {
  for (const etapa of ['exportando', 'bruto-recebido', 'aprovacao-video']) {
    const m = montar(), falhar = comDiscoRuim(m); ligado(m); m.nova('a', etapa); m.o.acordar(); await respiro(); const t = await pegar(m.c); for (const [n, x] of Object.entries(ARQUIVOS[comandoDe(t)])) await mandar(m.c, t, n, x); const antes = fs.readdirSync(path.join(m.store.pasta('a'), 'edit'));
    falhar(1); assert.throws(() => m.c.terminar(t.id, A, resposta(t)), /ENOSPC/); assert.deepEqual(fs.readdirSync(path.join(m.store.pasta('a'), 'edit')), antes); assert.equal(m.o.ocupado('a'), true); assert.deepEqual(m.c.andamento(t.id, A, {}), { cancelado: false });
    assert.deepEqual(m.c.terminar(t.id, A, resposta(t)), { ok: true }); await m.o.esperarOcioso(); const f = m.store.carregar('a'); assert.equal(f.erro, null); assert.equal(f.etapa, { exportando: 'aprovacao-pacote', 'bruto-recebido': 'escolhas-edicao', 'aprovacao-video': 'aprovacao-video' }[etapa]); if (etapa === 'aprovacao-video') assert.ok(previaEm(m.store.pasta('a')));
  }
});
test('falha em qualquer gravação do caminho: repetir a chamada resolve, e ninguém fica esperando pra sempre', async () => {
  const m = montar(), falhar = comDiscoRuim(m); ligado(m); m.nova('a', 'aprovacao-video'); m.o.acordar(); await respiro();
  falhar(1); await assert.rejects(pegar(m.c), /ENOSPC/); assert.equal(m.c.trabalhos[0].posse, null); const t = await pegar(m.c); const total = Buffer.from('prévia inteira');
  falhar(1); await assert.rejects(mandar(m.c, t, 'previa.mp4', total), /ENOSPC/); assert.throws(() => m.c.terminar(t.id, A, { ok: true }), recusa('faltam')); assert.deepEqual(await m.c.receber(t.id, A, 'previa.mp4', { tamanho: total.length, sha256: sha(total), inicio: 0 }, Buffer.alloc(0)), { recebido: total.length, completo: true });
  // The end is written and taking the job away is not: the preview is there, and the repeated end lets go of who waits.
  let n = 0; const { salvar } = m.c; m.c.salvar = function (...a) { if (++n === 2) throw new Error('ENOSPC'); return salvar.apply(this, a); }; assert.throws(() => m.c.terminar(t.id, A, { ok: true }), /ENOSPC/); assert.deepEqual(m.c.terminar(t.id, A, { ok: true }), { ok: true }); await m.o.esperarOcioso(); assert.ok(previaEm(m.store.pasta('a')));
});
test('cancelar com o disco falhando não derruba o servidor, e o trabalho some na próxima', async () => {
  const m = montar(), falhar = comDiscoRuim(m); ligado(m); m.nova('a'); m.o.acordar(); await respiro(); const t = await pegar(m.c); falhar(1); m.o.evento('a', { tipo: 'cancelou-edicao' }); await respiro(); assert.equal(m.o.ocupado('a'), false); assert.equal(m.c.andamento(t.id, A, {}).cancelado, true);
});
test('sem espaço: recusa o arquivo que deixaria menos de 1 GB livre, a página sabe, e passa quando ela libera', async () => {
  const m = montar(); ligado(m); m.nova('a', 'exportando'); m.o.acordar(); await respiro(); const t = await pegar(m.c), por = tamanho => m.c.receber(t.id, A, 'final.mp4', { tamanho, sha256: sha('x'), inicio: 0 }, Buffer.from('x'));
  m.relogio.livre = 3 * 1024 ** 3; await assert.rejects(por(2 * 1024 ** 3 + 1), e => recusa('espaco', 507)(e) && /espaço/.test(e.message)); assert.equal(m.c.estado().semEspaco, true); assert.equal(m.store.carregar('a').erro, null); assert.deepEqual(await por(2 * 1024 ** 3), { recebido: 1, completo: false }); assert.equal(m.c.estado().semEspaco, false);
  // The job that asked for the room goes away, or ends without that file: nobody is waiting for space any more.
  m.relogio.livre = 0; await assert.rejects(m.c.receber(t.id, A, 'final.mp4', { tamanho: 3, sha256: sha('x'), inicio: 1 }, Buffer.from('x')), recusa('espaco')); assert.equal(m.c.estado().semEspaco, true); m.o.evento('a', { tipo: 'cancelou-edicao' }); await respiro(); assert.equal(m.c.estado().semEspaco, false);
  m.o.evento('a', { tipo: 'voltar-pra-edicao' }); await respiro(); const u = await pegar(m.c); await assert.rejects(m.c.receber(u.id, A, 'final.mp4', { tamanho: 1, sha256: sha('x'), inicio: 0 }, Buffer.from('x')), recusa('espaco')); assert.equal(m.c.estado().semEspaco, true); m.c.terminar(u.id, A, { ok: false, erro: 'x' }); assert.equal(m.c.estado().semEspaco, false);
});

// ---- what comes up is rebuilt ----
const MAU = '"><img src=x onerror=alert(1)>';
test('painel-contexto.json é refeito campo por campo: nada fora da lista, do tipo ou do tamanho', async () => {
  const m = montar(); ligado(m); m.nova('a'); m.o.acordar(); await respiro(); const t = await pegar(m.c);
  const mau = { pasta: '/etc', escritorio: false, formatoFixo: MAU, lixo: MAU, semRepetir: MAU, videos: [{ arquivo: 'C:\\x\\bruto.mov', caminho: '/etc/passwd', orientacao: MAU, resolucao: MAU, fps: MAU, duracao: '60', lixo: 1 }, 'x', { arquivo: '..' }], audios: [{ arquivo: '..' }, { arquivo: 'voz.wav', caminho: '../../config.json', url: MAU }],
    pastas: { broll: MAU, x: 1 }, formatos: ['reels-de-negocio', MAU, 7], ferramentas: { node: 'v24', [MAU]: MAU }, estilosVisuais: [{ id: 'meu', nome: 'Meu', resumo: 'r'.repeat(5000), origem: 'pessoa', cores: { destaque: `red${MAU}`, fundo: '#101014' } }, { id: 'bom', nome: 'Bom', origem: 'pessoa', cores: { destaque: '#b44dff', fundo: MAU, x: MAU } }, { id: MAU, nome: 'x' }, { id: 'outro', nome: { a: 1 }, origem: MAU }],
    preferencias: { formato: MAU, estiloVisual: 'pixelado', corMarca: MAU, zero: { nivel: 'completo', capaTitulo: MAU, tipo: MAU, legendas: MAU }, ajustesFixos: ['Legenda maior', 3], resumo: [['Música', 'Sem'], [1, 2], MAU], musicaDaPasta: 1, exportacao: { resolucao: MAU, fps: 60 } } };
  await mandar(m.c, t, 'painel-contexto.json', JSON.stringify(mau)); m.c.terminar(t.id, A, resposta(t)); const texto = fs.readFileSync(m.edit('a', 'painel-contexto.json'), 'utf8'), c = JSON.parse(texto); assert.ok(!texto.includes('onerror'), texto);
  assert.deepEqual(c.videos, [{ arquivo: 'bruto.mov', caminho: 'bruto.mov', duracao: 60 }]); assert.deepEqual(c.audios, [{ arquivo: 'voz.wav', caminho: 'voz.wav' }]); assert.deepEqual(c.formatos, ['reels-de-negocio']); assert.deepEqual(c.pastas, { broll: false, imagens: false, roteiro: false }); assert.deepEqual(c.ferramentas, { node: 'v24' });
  assert.deepEqual(c.estilosVisuais.map(e => [e.id, e.nome, e.origem, e.cores]), [['meu', 'Meu', 'pessoa', undefined], ['bom', 'Bom', 'pessoa', { destaque: '#B44DFF' }], ['outro', 'outro', 'maquina', undefined]]); assert.equal(c.estilosVisuais[0].resumo.length, 400);
  assert.deepEqual(c.preferencias, { resumo: [['Música', 'Sem']], formato: null, estiloVisual: 'pixelado', corMarca: null, zero: { nivel: 'completo' }, ajustesFixos: ['Legenda maior'], musicaDaPasta: false, exportacao: { fps: 60 } });
  assert.deepEqual(Object.keys(c).sort(), ['audios', 'estilosVisuais', 'ferramentas', 'formatos', 'pastas', 'preferencias', 'videos']);
});
test('o contexto de verdade passa inteiro', async () => {
  const { contextoDoComputador } = await import('../lib/do-computador.mjs'), bom = { videos: [{ arquivo: 'bruto.mov', caminho: 'bruto.mov', orientacao: 'vertical', resolucao: '2160x3840', fps: 59.94, duracao: 870.9 }], audios: [{ arquivo: 'lapela.wav', caminho: 'lapela.wav' }], pastas: { broll: false, imagens: true, roteiro: false }, formatos: ['reels-de-negocio'],
    estilosVisuais: [{ id: 'neon-roxo', nome: 'Neon Roxo', resumo: 'x < y & "z"', origem: 'pessoa', cores: { fundo: '#0B0614', destaque: '#B44DFF', texto: '#FFFFFF', card: '#1A1226' } }],
    preferencias: { resumo: [['Música', 'Sem música']], formato: 'reels-de-negocio', estiloVisual: 'pixelado', corMarca: '#9A4DFF', zero: { proporcao: 'vertical', nivel: 'completo', legendas: 'padrao', estilo: 'claro', musica: 'eletronica', efeitos: 'completos', verificar: 'sim' }, ajustesFixos: ['Legendas 15% maiores'], musicaDaPasta: false, exportacao: { resolucao: '1080p', fps: 60 } }, ferramentas: { node: 'v24.14.1', ffmpeg: '8.1.1' } };
  assert.deepEqual(contextoDoComputador(bom), bom); assert.equal(contextoDoComputador({ ...bom, preferencias: null }).preferencias, null); assert.equal('videos' in contextoDoComputador({}), false);
});
test('andamento, cores e transcrição também são refeitos', async () => {
  const m = montar(); ligado(m); m.nova('a', 'editando'); m.o.acordar(); await respiro(); const t = await pegar(m.c), ler = n => JSON.parse(fs.readFileSync(m.edit('a', n), 'utf8'));
  m.c.andamento(t.id, A, { estado: { etapa: 'montando', progresso: 7, mensagem: 'x'.repeat(5000), passo: MAU, passos: [MAU, 'cortes'], projeto: '/etc', studioUrl: MAU, erro: { a: 1 } } }); const e = ler('estado.json'); assert.deepEqual([e.progresso, e.mensagem.length, e.passo, e.passos, e.erro], [1, 500, null, ['cortes'], null]); assert.deepEqual(Object.keys(e), ['etapa', 'progresso', 'mensagem', 'erro', 'passo', 'passos']);
  await mandar(m.c, t, 'cores.json', JSON.stringify({ fundo: MAU, destaque: '#d9822b', [MAU]: '#000000' })); await mandar(m.c, t, 'transcript.json', JSON.stringify([{ text: 'Oi', start: 0, end: 1, x: MAU }, MAU, { text: 3 }])); await fazer(m.c, t); assert.deepEqual(ler('cores.json'), { destaque: '#D9822B' }); assert.deepEqual(ler('work/transcript.json'), [{ text: 'Oi', start: 0, end: 1 }]);
});

// ---- the mode goes off and on ----
test('desligar e ligar o modo com um vídeo em cada etapa: tudo espera, nada dá erro e nada se perde', async () => {
  const ETAPAS = ['bruto-recebido', 'escolhas-edicao', 'editando', 'aprovacao-video', 'exportando', 'pronto-pra-postar', 'concluido'], m = montar(); ligado(m); for (const e of ETAPAS) m.nova(e, e); m.o.acordar(); await respiro();
  const antes = m.c.trabalhos.map(t => [t.fichaId, t.id]).sort(), t = await pegar(m.c); for (const [n, x] of Object.entries(ARQUIVOS[comandoDe(t)])) await mandar(m.c, t, n, x); m.c.parar(); await m.o.pararTudo(); const disco = fs.readFileSync(path.join(m.dados, 'computador.json'), 'utf8'), fichas = m.store.listar();
  // Without the mode, as serve.mjs does it.
  const { esperarOModo } = await import('../lib/computador.mjs'), semModo = new Orquestrador({ store: m.store, config: {}, cerebroDir: m.store.cerebroDir, runners: { edicao: esperarOModo, previa: esperarOModo } }); semModo.retomar(); await respiro();
  for (const e of ['bruto-recebido', 'editando', 'exportando', 'aprovacao-video']) { assert.equal(semModo.semComputador.has(e), true, e); assert.equal(semModo.naFila(e), false); assert.equal(semModo.tempo(e), null); } await semModo.pararTudo(); assert.deepEqual(m.store.listar(), fichas); assert.equal(fs.readFileSync(path.join(m.dados, 'computador.json'), 'utf8'), disco);
  const d = montar({ dados: m.dados, relogio: m.relogio }); d.o.retomar(); await respiro(); assert.deepEqual(d.c.trabalhos.map(x => [x.fichaId, x.id]).sort(), antes); assert.deepEqual(d.c.andamento(t.id, A, {}), { cancelado: false }); assert.deepEqual(d.c.terminar(t.id, A, resposta(t)), { ok: true }); d.c.parar(); await d.o.pararTudo();
});

// ---- the room goes on ----
test('esperando um computador desligado, a Edição faz o que é daqui; e cada vídeo de lá diz que espera, sem fila', async () => {
  const m = montar(), daqui = []; const noComputador = m.o.runners.edicao; m.o.runners.edicao = a => (a.ficha.brutoNoComputador ? noComputador(a) : (daqui.push(a.ficha.id), Promise.resolve({ estado: {}, sessao: 'S' }))); for (const id of ['a', 'b']) m.nova(id); m.o.acordar(); await respiro();
  fs.mkdirSync(m.store.pasta('velho')); m.store.salvar(criarFicha({ id: 'velho', porta: 'bruto', bruto: 'bruto.mp4' })); m.o.acordar(); let estilo = false; await m.o.limites.edicao.run(async () => { estilo = true; }); await respiro(); assert.deepEqual([daqui, estilo], [['velho'], true]); assert.equal(m.store.carregar('velho').etapa, 'escolhas-edicao');
  for (const id of ['a', 'b']) assert.deepEqual([m.c.situacao(id), m.o.naFila(id)], ['esperando', false]); ligado(m); const t = await pegar(m.c); assert.equal(await pegar(m.c, B), null, 'um por vez'); assert.equal(m.c.situacao(t.ficha.id === 'a' ? 'b' : 'a'), 'fila');
});
test('com a prévia parada, tentar de novo pede outra em vez de deixar todas esperando', async () => {
  const m = montar(); ligado(m); m.nova('a', 'aprovacao-video'); m.o.acordar(); await respiro(); const velho = await pegar(m.c); m.relogio.anda(POSSE_MS + 1); m.c.bater(); m.o.evento('a', { tipo: 'tentar-de-novo' }); await respiro(); assert.equal(m.c.andamento(velho.id, A, {}).cancelado, true);
  const t = await pegar(m.c); assert.notEqual(t.id, velho.id); await fazer(m.c, t); await m.o.esperarOcioso(); assert.ok(previaEm(m.store.pasta('a')));
});
test('trabalho que cai por outro caminho solta quem espera por ele', async () => {
  const m = montar(); m.nova('a'); const p = m.c.pedir({ fichaId: 'a', tipo: 'edicao', comando: 'PREPARAR', pastaVideo: m.store.pasta('a') }), f = m.store.carregar('a'); await respiro(); m.store.salvar({ ...f, historico: [...f.historico, { em: 2, etapa: f.etapa, nota: 'x' }] }); m.c.faxina(); await assert.rejects(p, /outro caminho/);
});
