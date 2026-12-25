import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Marca, FONTES } from '../lib/marca.mjs';
import { Fotos, medidasDaImagem, tipoDaImagem } from '../lib/fotos.mjs';
import { pedirJSON } from '../lib/runner-sala.mjs';
import { enxerga } from '../lib/motores.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { PERFIL } from './fixtures/perfil.mjs';
import { fazerPNG } from './fixtures/png.mjs';

const tmp = t => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-marca-')); t.after(() => fs.rmSync(p, { recursive: true, force: true })); return p; };
const arquivo = (dir, nome, dados) => { const p = path.join(dir, `.parcial-${nome}`); fs.writeFileSync(p, dados); return p; };
// A JPEG that only has what is read: the turn of the EXIF (optional) and the size.
export function jpeg(largura, altura, orientacao = null) {
  const seg = (m, d) => { const c = Buffer.alloc(4); c.writeUInt16BE(0xff00 | m, 0); c.writeUInt16BE(d.length + 2, 2); return Buffer.concat([c, d]); };
  const exif = orientacao && Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.from('4949 2a00 08000000 0100 1201 0300 01000000'.replaceAll(' ', ''), 'hex'), Buffer.from([orientacao, 0, 0, 0, 0, 0, 0, 0])]);
  const sof = Buffer.from([8, altura >> 8, altura & 255, largura >> 8, largura & 255, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), ...(exif ? [seg(0xe1, exif)] : []), seg(0xdb, Buffer.alloc(65)), seg(0xc0, sof), Buffer.from([0xff, 0xd9])]);
}
const webp = (w, h) => { const b = Buffer.alloc(30); b.write('RIFF', 0); b.write('WEBPVP8X', 8); b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); return b; };
const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(40)]);

// ---- marca
test('até 4 cores, em hexadecimal; vazio é permitido', t => {
  const marca = new Marca(tmp(t));
  assert.deepEqual(marca.ler(), { cores: [], fonte: null, minhaFonte: false, logo: false, palavra: '', foto: null, nomeNoTweet: '', ultimoVisual: null });
  assert.throws(() => marca.salvar({ cores: Array(5).fill('#112233') }), /até 4 cores/);
  assert.throws(() => marca.salvar({ cores: ['azul'] }), /cor/); assert.deepEqual(marca.salvar({}).cores, []);
  assert.deepEqual(marca.salvar({ cores: ['#AABBCC', '#abc', '#aabbcc'] }).cores, ['#aabbcc']); // short form and repeated ones
});
test('fonte: das nove, ou a do aluno depois que ele mandou', t => {
  const dir = tmp(t), marca = new Marca(dir); assert.equal(FONTES.length, 9); assert.ok(FONTES.every(f => fs.existsSync(f.arquivo)));
  assert.equal(marca.salvar({ fonte: 'anton' }).fonte, 'anton'); assert.throws(() => marca.salvar({ fonte: 'comic' }), /fonte/); assert.throws(() => marca.salvar({ fonte: 'minha' }), /arquivo da sua fonte/);
  assert.throws(() => marca.guardarFonte(arquivo(dir, 'a.ttf', 'oi')), /TTF, OTF ou WOFF2/);
  marca.guardarFonte(arquivo(dir, 'a.zip', Buffer.concat([Buffer.from('OTTO'), Buffer.alloc(20)]))); assert.equal(marca.ler().fonte, 'minha'); assert.equal(path.basename(marca.arqFonte()), 'fonte.otf');
  marca.guardarFonte(arquivo(dir, 'b', Buffer.from([0, 1, 0, 0, 0, 9]))); assert.equal(path.basename(marca.arqFonte()), 'fonte.ttf'); assert.deepEqual(fs.readdirSync(path.join(dir, 'marca')).sort(), ['fonte.ttf', 'marca.json']);
  assert.equal(new Marca(dir).ler().fonte, 'minha');
});
test('logo conferido pelo conteúdo; o @ vem do perfil', t => {
  const dir = tmp(t), marca = new Marca(dir), cerebro = path.join(dir, 'cerebro');
  assert.deepEqual(marca.fixos(cerebro), { arroba: '', logo: null, nome: '', foto: null, recorte: null });
  salvarPerfil(cerebro, PERFIL); assert.throws(() => marca.guardarLogo(arquivo(dir, 'l.png', '<svg/>')), /JPG, PNG ou WEBP/);
  marca.guardarLogo(arquivo(dir, 'l.jpg', fazerPNG(20, 10, () => [0, 0, 0]))); assert.deepEqual(marca.fixos(cerebro), { arroba: '@ana.ia', logo: path.join(dir, 'marca', 'logo.png'), nome: PERFIL.nome, foto: null, recorte: null });
  marca.tirarLogo(); assert.equal(marca.ler().logo, false);
});
test('a palavra da última chamada fica guardada e o resto não muda', t => {
  const marca = new Marca(tmp(t)); marca.salvar({ cores: ['#112233'] }); marca.guardarPalavra('GUIA'); assert.deepEqual([marca.ler().palavra, marca.ler().cores], ['GUIA', ['#112233']]);
  marca.salvar({ cores: [] }); assert.equal(marca.ler().palavra, 'GUIA');
});
test('foto de perfil: conferida pelo conteúdo, com recorte, e a nova começa pelo centro', t => {
  const dir = tmp(t), marca = new Marca(dir), cerebro = path.join(dir, 'cerebro'); salvarPerfil(cerebro, PERFIL);
  assert.throws(() => marca.guardarFoto(arquivo(dir, 'a', heic)), /iPhone.*JPG/); assert.throws(() => marca.guardarFoto(arquivo(dir, 'a', 'oi')), /foto em JPG, PNG ou WEBP/); assert.equal(marca.arqFoto(), null);
  assert.throws(() => marca.guardarFoto(arquivo(dir, 'a', Buffer.concat([jpeg(9, 9), Buffer.alloc(15 * 1024 * 1024)]))), /15 MB/);
  assert.deepEqual(marca.guardarFoto(arquivo(dir, 'a', jpeg(90, 60))).foto, { x: 50, y: 50, zoom: 1 }); assert.deepEqual(marca.salvar({ foto: { x: 20, y: -4, zoom: 9 } }).foto, { x: 20, y: 0, zoom: 3 });
  assert.deepEqual(marca.fixos(cerebro), { arroba: '@ana.ia', logo: null, nome: PERFIL.nome, foto: path.join(dir, 'marca', 'foto.jpg'), recorte: { x: 20, y: 0, zoom: 3 } });
  marca.guardarFoto(arquivo(dir, 'b', fazerPNG(9, 9, () => [1, 2, 3]))); assert.equal(path.basename(marca.arqFoto()), 'foto.png'); assert.equal(fs.existsSync(path.join(dir, 'marca', 'foto.jpg')), false); assert.deepEqual(marca.ler().foto, { x: 50, y: 50, zoom: 1 });
  assert.equal(marca.tirarFoto().foto, null); assert.equal(marca.fixos(cerebro).foto, null);
});
test('nome no tweet: vazio vale o do perfil; mudar uma coisa da marca não apaga as outras', t => {
  const dir = tmp(t), marca = new Marca(dir), cerebro = path.join(dir, 'cerebro'); salvarPerfil(cerebro, PERFIL); marca.salvar({ cores: ['#112233'], fonte: 'anton' });
  assert.equal(marca.salvar({ nomeNoTweet: '  Doces   da Ana ' }).nomeNoTweet, 'Doces da Ana'); assert.equal(marca.fixos(cerebro).nome, 'Doces da Ana'); assert.deepEqual([marca.ler().cores, marca.ler().fonte], [['#112233'], 'anton']);
  marca.salvar({ cores: [], fonte: null }); assert.equal(marca.ler().nomeNoTweet, 'Doces da Ana', 'a tela de hoje só manda cores e fonte'); marca.salvar({ nomeNoTweet: ' ' }); assert.equal(marca.fixos(cerebro).nome, PERFIL.nome);
});

// ---- fotos
test('tipo e medidas saem do conteúdo, com a foto já em pé', () => {
  assert.deepEqual([jpeg(8, 6), fazerPNG(8, 6, () => [0, 0, 0]), webp(8, 6), heic, Buffer.from('oi'), Buffer.alloc(0)].map(tipoDaImagem), ['jpg', 'png', 'webp', null, null, null]);
  assert.deepEqual(medidasDaImagem(jpeg(4000, 3000)), { largura: 4000, altura: 3000 }); assert.deepEqual(medidasDaImagem(jpeg(4000, 3000, 6)), { largura: 3000, altura: 4000 }); assert.deepEqual(medidasDaImagem(jpeg(4000, 3000, 3)), { largura: 4000, altura: 3000 });
  assert.deepEqual(medidasDaImagem(fazerPNG(8, 6, () => [0, 0, 0])), { largura: 8, altura: 6 }); assert.deepEqual(medidasDaImagem(webp(900, 700)), { largura: 900, altura: 700 });
  assert.equal(medidasDaImagem(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4])), null);
});
const claude = extra => { const pedidos = []; const run = async ({ args, entrada: prompt }) => { pedidos.push(args); const ids = [...prompt.matchAll(/^- (f\d+): /gm)].map(m => m[1]); return { text: JSON.stringify({ fotos: ids.map(id => ({ id, descricao: `foto ${id}` })) }), ...extra }; }; return { run, pedidos }; };
const montar = (t, { run = claude().run, motor = 'claude', dir = tmp(t) } = {}) => ({ dir, fotos: new Fotos({ dados: dir, config: { motor, claude: { command: 'x', prefixArgs: [] } }, run }) });
test('foto é conferida pelo conteúdo, não pelo nome', t => {
  const { fotos, dir } = montar(t);
  assert.throws(() => fotos.guardar(arquivo(dir, 'a', heic), 'IMG_1.jpg'), /iPhone.*JPG/);
  assert.throws(() => fotos.guardar(arquivo(dir, 'b', 'oi'), 'x.png'), /JPG, PNG ou WEBP/);
  assert.throws(() => fotos.guardar(arquivo(dir, 'c', Buffer.concat([jpeg(10, 10), Buffer.alloc(15 * 1024 * 1024)])), 'x.jpg'), /15 MB/); assert.deepEqual(fotos.lista(), []);
});
test('cada foto é descrita uma vez, seis por chamada', async t => {
  const c = claude(), { fotos, dir } = montar(t, { run: c.run });
  for (let i = 0; i < 7; i++) fotos.guardar(arquivo(dir, `f${i}`, jpeg(100 + i, 100, i ? null : 6)), `IMG_${i}.jpg`);
  await fotos.esperarDescricoes(); assert.equal(c.pedidos.length, 2); assert.equal(fotos.lista().filter(f => f.descricao === `foto ${f.id}`).length, 7);
  assert.equal(c.pedidos[0][c.pedidos[0].indexOf('--tools') + 1], 'Read'); assert.equal(c.pedidos[0][c.pedidos[0].indexOf('--allowedTools') + 1], 'Read(./**)', 'só a pasta das fotos'); assert.deepEqual([fotos.lista()[0].largura, fotos.lista()[0].altura], [100, 100]);
  const reaberta = montar(t, { run: c.run, dir }).fotos; reaberta.acordar(); await reaberta.esperarDescricoes(); assert.equal(c.pedidos.length, 2);
  assert.equal(reaberta.guardar(arquivo(dir, 'nova', jpeg(9, 9)), 'z').id, 'f8');
});
test('agente que não enxerga não descreve: a descrição é a do aluno', async t => {
  const c = claude(), { fotos, dir } = montar(t, { run: c.run, motor: 'codex' });
  assert.deepEqual(['claude', 'codex', 'opencode'].map(motor => enxerga({ motor })), [true, false, false]);
  fotos.guardar(arquivo(dir, 'a', jpeg(9, 9)), 'a.jpg'); await fotos.esperarDescricoes(); assert.equal(c.pedidos.length, 0);
  assert.equal(fotos.descrever('f1', '  eu no   palco ').descricao, 'eu no palco'); assert.throws(() => fotos.descrever('f9', 'x'), /não existe/);
});
test('descrição que falhou: a foto continua valendo e dá pra tentar de novo', async t => {
  let falhar = true; const c = claude(), { fotos, dir } = montar(t, { run: async a => { if (falhar) throw new Error('limite do plano'); return c.run(a); } });
  fotos.guardar(arquivo(dir, 'a', jpeg(9, 9)), 'a.jpg'); await fotos.esperarDescricoes();
  assert.ok(fotos.lista()[0].erro); assert.ok(fs.existsSync(fotos.arquivo('f1')));
  falhar = false; fotos.tentar('f1'); await fotos.esperarDescricoes(); assert.deepEqual([fotos.lista()[0].erro, fotos.lista()[0].descricao], [null, 'foto f1']);
});
test('o que o aluno escreveu não é trocado pela descrição que chega depois; foto excluída no meio some', async t => {
  let soltar; const espera = new Promise(r => { soltar = r; }), c = claude(), { fotos, dir } = montar(t, { run: async a => { await espera; return c.run(a); } });
  fotos.guardar(arquivo(dir, 'a', jpeg(9, 9)), 'a'); fotos.guardar(arquivo(dir, 'b', jpeg(9, 9)), 'b'); await new Promise(r => setTimeout(r, 10));
  const antes = fotos.rev; fotos.descrever('f1', 'minha'); fotos.excluir('f2'); assert.notEqual(fotos.rev, antes); soltar(); await fotos.esperarDescricoes();
  assert.deepEqual(fotos.lista().map(f => [f.id, f.descricao]), [['f1', 'minha']]); assert.equal(fotos.arquivo('f2'), null);
});
test('fechar no meio não marca erro; ao abrir, continua', async t => {
  const dir = tmp(t), presa = montar(t, { dir, run: ({ signal }) => new Promise((_, r) => signal.addEventListener('abort', () => r(signal.reason))) }).fotos;
  presa.guardar(arquivo(dir, 'a', jpeg(9, 9)), 'a'); await new Promise(r => setTimeout(r, 10)); await presa.pararTudo(); assert.equal(presa.lista()[0].erro, null);
  const outra = montar(t, { dir }).fotos; outra.acordar(); await outra.esperarDescricoes(); assert.equal(outra.lista()[0].descricao, 'foto f1');
});
test('esperar pelas descrições pode ser interrompido', async t => {
  const { fotos, dir } = montar(t, { run: () => new Promise(() => {}) }); fotos.guardar(arquivo(dir, 'a', jpeg(9, 9)), 'a');
  await assert.rejects(fotos.esperarDescricoes(AbortSignal.timeout(20)));
});

// ---- pedirJSON
const respostas = (...l) => { const r = async ({ entrada }) => { r.prompts.push(entrada); return { text: l.shift() }; }; r.prompts = []; return r; };
const config = { claude: { command: 'x', prefixArgs: [] } };
test('resposta fora do formato: uma nova tentativa, depois erro', async () => {
  const run = respostas('oi', '{"a":1}'), r = await pedirJSON({ ler: JSON.parse, prompt: 'P', config, run });
  assert.deepEqual(r, { valor: { a: 1 }, chamadas: 2 }); assert.match(run.prompts[1], /^P[\s\S]*não pôde ser usada/);
  assert.equal((await pedirJSON({ ler: JSON.parse, prompt: 'P', config, run: respostas('{}') })).chamadas, 1);
  await assert.rejects(pedirJSON({ ler: JSON.parse, prompt: 'P', config, run: respostas('oi', 'oi') }));
});
test('o último visual fica guardado com a marca, sem mexer no resto; o que não existe vale como nenhum', t => {
  const dir = tmp(t), marca = new Marca(dir); marca.salvar({ cores: ['#112233'] }); assert.equal(marca.guardarVisual('tweet').ultimoVisual, 'tweet'); assert.deepEqual(marca.salvar({ nomeNoTweet: 'Ana', ultimoVisual: 'estilo' }).ultimoVisual, 'tweet'); assert.deepEqual(marca.ler().cores, ['#112233']);
  fs.writeFileSync(path.join(dir, 'marca', 'marca.json'), JSON.stringify({ ultimoVisual: 'constructor' })); assert.equal(marca.ler().ultimoVisual, null);
});
