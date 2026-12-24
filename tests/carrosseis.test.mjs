import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { Carrosseis } from '../lib/carrosseis.mjs';
import { fazerZip } from '../lib/zip.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Marca } from '../lib/marca.mjs';
import { Fotos } from '../lib/fotos.mjs';
import { ExecutionLimiter } from '../lib/execution.mjs';
import { digital } from '../lib/pagina-de-slides.mjs';
import { gravarInteiro } from '../lib/gravar.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { limparSlide } from '../lib/carrossel.mjs';
import { fazerPNG } from './fixtures/png.mjs';
import { PERFIL } from './fixtures/perfil.mjs';

const PRONTO = path.join(import.meta.dirname, 'fixtures', 'estilo-de-carrossel'), id = 'c';
const postagem = { legenda: 'Antes', hashtags: [] };
const textos = c => c.slides.map(s => s.campos);
// Each fake picture says which slide it shows; the real fingerprint and the real folder rules are used.
function renderFalso(espera = 0) {
  const r = async ({ estilo, slides, fixos, posicoes, total, pastaSaida, pastaImagens, signal }) => {
    r.vezes.push(slides.map(s => s.id)); await new Promise(x => setTimeout(x, espera)); signal?.throwIfAborted(); if (r.erro) throw new Error(r.erro);
    fs.mkdirSync(pastaSaida, { recursive: true });
    return slides.map((s, i) => {
      if (s.imagem) assert.ok(fs.existsSync(path.join(pastaImagens, s.imagem.arquivo)), 'a imagem do slide está na pasta dele');
      const d = digital(s, { estilo, fixos, posicao: posicoes[i], total }), defeitos = r.defeitos?.(s) || [];
      gravarInteiro(path.join(pastaSaida, `${d}.png`), s.tipo === 'capa' ? 'capa' : s.id); gravarInteiro(path.join(pastaSaida, `${d}.json`), JSON.stringify({ defeitos }));
      return { id: s.id, digital: d, defeitos };
    });
  };
  r.vezes = []; return r;
}
async function montar(t, { espera = 0 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-carrosseis-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new FichasStore(dir); store.garantirPastas(); fs.mkdirSync(store.pasta(id)); salvarPerfil(store.cerebroDir, PERFIL);
  const estilos = new Map([['e1', { id: 'e1', versao: 1, nome: 'Meu', pasta: path.join(dir, 'e1') }], ['apertado', { id: 'apertado', versao: 3, nome: 'Apertado', pasta: path.join(dir, 'apertado') }]]);
  for (const e of estilos.values()) fs.cpSync(PRONTO, e.pasta, { recursive: true });
  const arq = path.join(dir, 'apertado', 'estilo.json'), j = JSON.parse(fs.readFileSync(arq, 'utf8')); fs.writeFileSync(arq, JSON.stringify({ ...j, limites: { lista: { itens: 40 } } }));
  const desenhista = { aprovado: x => estilos.get(x) || null, excluir: x => { fs.rmSync(estilos.get(x).pasta, { recursive: true }); estilos.delete(x); } };
  const fotos = new Fotos({ dados: dir, config: { motor: 'codex' } }), png = path.join(dir, 'x.png'); fs.writeFileSync(png, fazerPNG(20, 20, () => [9, 9, 9])); fotos.guardar(png, 'eu.png');
  const renderizar = renderFalso(espera), cs = new Carrosseis({ store, desenhista, fotos, marca: new Marca(dir), cerebroDir: store.cerebroDir, limite: new ExecutionLimiter(1), renderizar }); t.after(() => cs.pararTudo());
  cs.criar(id, { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'seguir', palavra: '' } });
  const s = (tipo, campos) => ({ tipo, campos });
  cs.guardar(id, c => { c.slides = cs.comIds(c, [s('capa', { titulo: 'Capa' }), s('lista', { titulo: 'Dois', itens: ['a'.repeat(60), 'b'] }), s('frase', { frase: 'Três' }), s('passos', { titulo: 'Quatro', passos: ['x', 'y'] }), s('chamada', { titulo: 'Fim', acao: 'Siga' })]); });
  cs.usarEstilo(id, estilos.get('e1')); await cs.atualizar(id);
  return { cs, dir, store, desenhista, fotos, renderizar, antes: textos(cs.ler(id)), pasta: path.join(store.pasta(id), 'carrossel') };
}
const troca = (titulo = 'Outro', slide = 's2') => ({ tipo: 'texto', slide, campos: { titulo } });
const lidos = l => l.map(a => fs.readFileSync(a, 'utf8'));
function abrirZip(b) {
  const fim = b.length - 22; assert.equal(b.readUInt32LE(fim), 0x06054b50); const r = [];
  for (let i = 0, p = b.readUInt32LE(fim + 16); i < b.readUInt16LE(fim + 10); i++) {
    const n = b.readUInt16LE(p + 28), tam = b.readUInt32LE(p + 24), de = b.readUInt32LE(p + 42), dados = b.subarray(de + 30 + b.readUInt16LE(de + 26), de + 30 + b.readUInt16LE(de + 26) + tam);
    assert.equal(b.readUInt32LE(p + 16), zlib.crc32(dados)); r.push({ nome: b.toString('utf8', p + 46, p + 46 + n), dados }); p += 46 + n;
  }
  return r;
}

test('mudou o texto: fica pendente até a imagem nova sair, e a velha não serve mais', async t => {
  const { cs, renderizar } = await montar(t, { espera: 10 }); assert.equal(cs.pendente(id), false); assert.equal(cs.arquivos(id).length, 5);
  const p = cs.mudar(id, troca()); assert.equal(cs.pendente(id), true); assert.throws(() => cs.arquivos(id), /Espere/); assert.throws(() => cs.zip(id), /Espere/); assert.equal(cs.imagem(id, 's2'), null);
  const c = await p; assert.equal(cs.pendente(id), false); assert.equal(c.slides[1].campos.titulo, 'Outro'); assert.equal(c.slides[1].campos.itens.length, 2, 'os outros campos ficam'); assert.deepEqual(renderizar.vezes.at(-1), ['s2']);
});
test('três correções seguidas no mesmo slide: a última vence', async t => {
  const { cs, pasta } = await montar(t, { espera: 5 }); await Promise.all(['a', 'b', 'c'].map(x => cs.mudar(id, troca(x))));
  assert.equal(cs.ler(id).slides[1].campos.titulo, 'c'); assert.equal(cs.pendente(id), false); assert.equal(fs.readdirSync(path.join(pasta, 'slides')).length, 10, 'sem sobras');
});
test('mudou e voltou atrás com a imagem ainda saindo: a limpeza não apaga a pasta em uso', async t => {
  const { cs, pasta } = await montar(t), montando = path.join(pasta, 'slides', '.montar'), falso = cs.renderizar; let sumiu = null;
  cs.renderizar = async a => { fs.mkdirSync(montando, { recursive: true }); await new Promise(r => setTimeout(r, 40)); sumiu = !fs.existsSync(montando); fs.rmSync(montando, { recursive: true, force: true }); return falso(a); };
  const antes = cs.ler(id).slides[1].campos.titulo, p = cs.mudar(id, troca('Por um instante')); await new Promise(r => setTimeout(r, 10)); // drawing
  await cs.mudar(id, troca(antes)); await p; assert.equal(sumiu, false); assert.equal(cs.pendente(id), false); assert.equal(fs.readdirSync(path.join(pasta, 'slides')).length, 10, 'no fim, só sobra o que se usa');
});
test('reordenar e tirar: arquivos e zip seguem a tela', async t => {
  const { cs } = await montar(t); await cs.mudar(id, { tipo: 'mover', slide: 's4', para: 1 }); await cs.mudar(id, { tipo: 'tirar', slide: 's3' });
  assert.deepEqual(lidos(cs.arquivos(id)), ['capa', 's4', 's2', 's5']);
  const z = abrirZip(cs.zip(id, 'Legenda ç')); assert.deepEqual(z.map(x => x.nome), ['slide-01.png', 'slide-02.png', 'slide-03.png', 'slide-04.png', 'legenda.txt']); assert.deepEqual(z.map(x => x.dados.toString()), ['capa', 's4', 's2', 's5', 'Legenda ç']);
  await assert.rejects(cs.mudar(id, { tipo: 'mover', slide: 's1', para: 2 }), /capa/); await assert.rejects(cs.mudar(id, { tipo: 'xx' }), /mudança/); await assert.rejects(cs.mudar(id, troca('a', 's99')), /não existe mais/);
});
test('slide novo nasce vazio, chega marcado e nunca reaproveita o nome de um que saiu', async t => {
  const { cs } = await montar(t), c = await cs.mudar(id, { tipo: 'novo', modelo: 'lista', depois: 's2' });
  assert.equal(c.slides[2].tipo, 'lista'); assert.equal(c.slides[2].id, 's6'); assert.match(cs.avisos(id).s6[0].motivo, /Falta o texto/); assert.equal(cs.resumo(id).avisos, 1);
  await cs.mudar(id, { tipo: 'tirar', slide: 's6' }); assert.equal((await cs.mudar(id, { tipo: 'novo', modelo: 'frase', depois: null })).slides.at(-2).id, 's7'); assert.equal(cs.ler(id).slides.at(-1).tipo, 'chamada');
});
test('trocar de estilo mantém os textos e marca o que não coube', async t => {
  const { cs, antes } = await montar(t); await cs.mudar(id, { tipo: 'estilo', estilo: 'apertado' });
  assert.deepEqual(textos(cs.ler(id)), antes); assert.match(cs.avisos(id).s2[0].motivo, /não coube/); assert.equal(cs.resumo(id).estilo, 'Apertado'); await assert.rejects(cs.mudar(id, { tipo: 'estilo', estilo: 'zz' }), /estilo/);
});
test('estilo excluído ou mudado: o carrossel continua com a cópia dele', async t => { const { cs, desenhista } = await montar(t); desenhista.excluir('e1'); await cs.mudar(id, troca()); assert.equal(cs.pendente(id), false); });
test('trocar o logo ou o @ depois não mexe num carrossel pronto', async t => {
  const { cs, dir, store } = await montar(t); const p = path.join(dir, 'l.png'); fs.writeFileSync(p, fazerPNG(9, 9, () => [1, 2, 3])); cs.marca.guardarLogo(p); salvarPerfil(store.cerebroDir, { ...PERFIL, instagram: 'outro' });
  assert.equal(cs.pendente(id), false); await cs.mudar(id, { tipo: 'estilo', estilo: 'e1' }); assert.match(cs.ler(id).fixos.logo, /^logo-/); assert.equal(cs.ler(id).fixos.arroba, '@outro');
});
test('foto apagada da coleção continua no slide que a usou', async t => {
  const { cs, fotos } = await montar(t); await cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: 'f1' }); fotos.excluir('f1'); await cs.mudar(id, troca()); assert.equal(cs.ler(id).slides[1].imagem.fotoId, 'f1'); assert.equal(cs.pendente(id), false);
  await assert.rejects(cs.mudar(id, { tipo: 'imagem', slide: 's3', foto: 'f1' }), /foto não existe/); await cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: null }); assert.equal(cs.ler(id).slides[1].imagem, null);
});
test('tirar o desenho não perde ele: dá pra voltar', async t => {
  const { cs } = await montar(t), svg = '<svg viewBox="0 0 9 9"><rect width="9" height="9"/></svg>'; cs.guardar(id, c => { c.slides[2].desenho = svg; });
  await cs.mudar(id, { tipo: 'imagem', slide: 's3', foto: null }); assert.equal(cs.ler(id).slides[2].desenho, null); await cs.mudar(id, { tipo: 'imagem', slide: 's3', foto: 'f1' });
  await cs.mudar(id, { tipo: 'imagem', slide: 's3', foto: 'desenho' }); assert.equal(cs.ler(id).slides[2].desenho, svg); assert.equal(cs.ler(id).slides[2].imagem, null);
});
test('desfazer devolve slides, estilo e legendas e só existe uma vez', async t => {
  const { cs, antes, renderizar } = await montar(t); cs.guardarAntes(id, 'pedido', postagem); assert.equal(cs.resumo(id).desfazer, true); await cs.mudar(id, { tipo: 'estilo', estilo: 'apertado' }); await cs.mudar(id, troca()); await cs.mudar(id, { tipo: 'novo', modelo: 'frase' });
  const vezes = renderizar.vezes.length, revisao = cs.ler(id).revisao, r = cs.desfazer(id); assert.deepEqual(textos(r.carrossel), antes); assert.deepEqual(r.postagem, postagem); assert.equal(r.motivo, 'pedido'); assert.ok(r.carrossel.revisao > revisao);
  assert.equal(cs.pendente(id), false, 'as imagens de antes ficaram guardadas'); assert.equal(renderizar.vezes.length, vezes); assert.equal(cs.resumo(id).estilo, 'Meu'); assert.equal(cs.resumo(id).desfazer, false); assert.throws(() => cs.desfazer(id));
  assert.equal((await cs.mudar(id, { tipo: 'novo', modelo: 'frase' })).slides.at(-2).id, 's7');
});
test('legendas ficam velhas quando o texto muda, não quando a imagem muda', async t => {
  const { cs } = await montar(t); assert.equal(cs.resumo(id).legendasVelhas, false); cs.legendasEscritas(id); await cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: 'f1' }); assert.equal(cs.resumo(id).legendasVelhas, false);
  await cs.mudar(id, troca()); assert.equal(cs.resumo(id).legendasVelhas, true); await cs.mudar(id, troca('Dois')); assert.equal(cs.resumo(id).legendasVelhas, false);
});
test('defeito medido e problema visto pelo Claude marcam o slide; o do Claude some quando ele muda', async t => {
  const { cs, renderizar } = await montar(t); renderizar.defeitos = s => (s.id === 's3' ? [{ codigo: 'contraste', campo: 'frase', motivo: 'A frase está difícil de ler em cima do fundo.' }] : []);
  await cs.mudar(id, { tipo: 'texto', slide: 's3', campos: { frase: 'Nova' } }); assert.match(cs.avisos(id).s3[0].motivo, /difícil de ler/);
  cs.marcarVistos(id, [{ slide: 's2', motivo: 'A imagem não combina.' }]); assert.equal(cs.avisos(id).s2[0].motivo, 'A imagem não combina.'); await cs.mudar(id, troca()); assert.equal(cs.avisos(id).s2, undefined);
});
test('a imagem não saiu: o motivo fica guardado e dá pra tentar de novo', async t => {
  const { cs, renderizar } = await montar(t); renderizar.erro = 'spawn npx ENOENT'; await assert.rejects(cs.mudar(id, troca())); assert.ok(cs.erroDasImagens(id)); assert.equal(cs.pendente(id), true); assert.equal(cs.ler(id).slides[1].campos.titulo, 'Outro');
  renderizar.erro = null; await cs.atualizar(id); assert.equal(cs.erroDasImagens(id), null); assert.equal(cs.pendente(id), false);
});
test('fechar no meio para as imagens sem virar erro', async t => { const { cs } = await montar(t, { espera: 30 }), p = cs.mudar(id, troca()); p.catch(() => {}); await cs.pararTudo(); await assert.rejects(p); assert.equal(cs.erroDasImagens(id), null); });
test('carrossel que não existe: null ao ler, frase clara ao mexer', async t => { const { cs } = await montar(t); assert.equal(cs.ler('nada'), null); await assert.rejects(cs.mudar('nada', troca()), /não existe mais/); assert.equal(cs.resumo('nada'), null); });
test('zip vazio e com nome acentuado abrem', () => { assert.deepEqual(abrirZip(fazerZip([])), []); assert.equal(abrirZip(fazerZip([{ nome: 'ação.txt', dados: Buffer.from('x') }]))[0].nome, 'ação.txt'); });
test('ler o estado não abre o arquivo do logo, por mais carrosséis que existam', async t => {
  const { cs, dir } = await montar(t), logo = path.join(dir, 'logo.png'); fs.writeFileSync(logo, fazerPNG(30, 20, () => [1, 2, 3])); cs.marca.fixos = () => ({ arroba: '@ana', logo });
  await cs.mudar(id, { tipo: 'estilo', estilo: 'e1' }); assert.match(cs.ler(id).fixos.logo, /^logo-/); assert.equal(cs.pendente(id), false);
  const ler = fs.readFileSync, abertos = []; t.mock.method(fs, 'readFileSync', (a, ...r) => { abertos.push(String(a)); return ler(a, ...r); });
  assert.ok(cs.imagem(id, 's1')); cs.resumo(id); assert.deepEqual(abertos.filter(a => /logo-/.test(a)), []);
});
test('no Windows, a pasta do estilo presa por um instante não impede de usar ele', async t => {
  const { cs } = await montar(t), renomear = fs.renameSync; let presas = 2;
  t.mock.method(fs, 'renameSync', (de, para) => { if (/parcial-apertado/.test(de) && presas-- > 0) throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' }); return renomear(de, para); });
  cs.aplicar(id, { tipo: 'estilo', estilo: 'apertado' }); assert.equal(cs.ler(id).estilo.nome, 'Apertado'); assert.equal(presas, -1);
});
