import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { Carrosseis } from '../lib/carrosseis.mjs';
import { juntarRecado, recadoQueFica } from '../lib/recados.mjs';
import { FALTOU_PAGINA } from '../lib/conferir-nas-paginas.mjs';
import { fazerZip } from '../lib/zip.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Marca } from '../lib/marca.mjs';
import { Fotos } from '../lib/fotos.mjs';
import { ExecutionLimiter } from '../lib/execution.mjs';
import { digital } from '../lib/pagina-de-slides.mjs';
import { gravarInteiro } from '../lib/gravar.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { limparSlide } from '../lib/carrossel.mjs';
import { criarCarrossel } from '../lib/ficha.mjs';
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
      const d = digital(s, { estilo, fixos, posicao: posicoes[i], total }), defeitos = r.defeitos?.(s) || [], caixa = r.caixa?.(s) ?? null;
      gravarInteiro(path.join(pastaSaida, `${d}.png`), s.tipo === 'capa' ? 'capa' : s.id); gravarInteiro(path.join(pastaSaida, `${d}.json`), JSON.stringify({ defeitos }));
      return { id: s.id, digital: d, defeitos, caixa };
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

// ---- images from the internet
const WA = 'web-aaaaaaaaaaaa', WB = 'web-bbbbbbbbbbbb', WC = 'web-cccccccccccc';
// As `baixarImagem` leaves it: the file in the folder and the answer.
const baixada = (pasta, ref, resto) => { fs.mkdirSync(path.join(pasta, 'imagens'), { recursive: true }); fs.writeFileSync(path.join(pasta, 'imagens', `${ref}.jpg`), ref); return { arquivo: `${ref}.jpg`, largura: 1600, altura: 900, pagina: `https://x.example/${ref}`, titulo: 'T', ...resto }; };
const daWebNaPasta = pasta => fs.readdirSync(path.join(pasta, 'imagens')).filter(n => n.startsWith('web-')).map(n => n[4]).join('');
test('imagem da internet: guardada com a origem, vira a imagem do slide e sai dele', async t => {
  const { cs, pasta } = await montar(t); assert.equal(cs.guardarDaWeb(id, baixada(pasta, WA)), WA); assert.deepEqual(cs.ler(id).daWeb[WA], { arquivo: `${WA}.jpg`, largura: 1600, altura: 900, pagina: `https://x.example/${WA}`, titulo: 'T' });
  cs.guardar(id, c => { c.slides[1].opcoes = [WA]; }); await cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: WA }); assert.deepEqual(cs.ler(id).slides[1].imagem, { arquivo: `${WA}.jpg`, fotoId: WA, largura: 1600, altura: 900 }); assert.equal(cs.pendente(id), false);
  await cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: null }); assert.equal(daWebNaPasta(pasta), 'a', 'ainda é uma opção do slide'); cs.guardar(id, c => { c.slides[1].opcoes = []; }); cs.limpar(id); assert.equal(daWebNaPasta(pasta), ''); assert.deepEqual(cs.ler(id).daWeb, {}, 'nem a referência fica');
  assert.throws(() => cs.guardarDaWeb(id, { ...baixada(pasta, WA), arquivo: '../../x.jpg' }), /imagem/i);
});
test('referência que ninguém guardou, ou com o arquivo apagado na mão, é recusada com a frase', async t => {
  const { cs, pasta } = await montar(t); await assert.rejects(cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: WA }), /imagem não existe mais/); cs.guardarDaWeb(id, baixada(pasta, WA)); fs.rmSync(path.join(pasta, 'imagens', `${WA}.jpg`)); await assert.rejects(cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: WA }), /imagem não existe mais/);
  for (const foto of ['web-../x', 'constructor', '__proto__', {}, 3]) await assert.rejects(cs.mudar(id, { tipo: 'imagem', slide: 's2', foto }), /não existe mais/);
});
test('imagem do slide apagada na mão: a pronta continua valendo; se precisar refazer, a frase diz qual slide e o que fazer', async t => {
  const { cs, pasta } = await montar(t); cs.guardarDaWeb(id, baixada(pasta, WA)); await cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: WA }); fs.rmSync(path.join(pasta, 'imagens', `${WA}.jpg`)); assert.equal(cs.arquivos(id).length, 5); await cs.mudar(id, troca('x', 's1'));
  await assert.rejects(cs.mudar(id, troca()), /slide 2/); assert.match(cs.erroDasImagens(id), /não está mais no computador.*Escolha outra/); await cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: null }); assert.equal(cs.erroDasImagens(id), null); assert.equal(cs.pendente(id), false);
});
test('a limpeza mantém o que está na imagem, nas opções e nas candidatas de agora e do Desfazer', async t => {
  const { cs, pasta } = await montar(t); for (const r of [WA, WB, WC]) cs.guardarDaWeb(id, baixada(pasta, r)); baixada(pasta, 'web-dddddddddddd'); fs.writeFileSync(path.join(pasta, 'imagens', 'web-eeeeeeeeeeee.jpg.parcial'), 'x');
  cs.guardar(id, c => { c.slides[0].imagem = cs.imagemPraSlide(id, WA); c.slides[1].opcoes = [WB]; c.candidatas = { s3: [WC, 'f1'] }; }); await cs.atualizar(id); assert.equal(daWebNaPasta(pasta), 'abc', 'o que ficou de um download pela metade sai');
  cs.guardarAntes(id, 'pedido', postagem); cs.guardar(id, c => { c.slides[0].imagem = null; c.slides[1].opcoes = []; c.candidatas = {}; }); await cs.atualizar(id); assert.equal(daWebNaPasta(pasta), 'abc');
  const vezes = cs.renderizar.vezes.length; cs.desfazer(id); await cs.atualizar(id); assert.equal(cs.renderizar.vezes.length, vezes); assert.equal(cs.ler(id).slides[0].imagem.fotoId, WA); assert.deepEqual(Object.keys(cs.ler(id).daWeb), [WA, WB, WC]); assert.equal(daWebNaPasta(pasta), 'abc');
});
test('enquanto as imagens são baixadas a limpeza espera; depois, leva o que ninguém pegou', async t => {
  const { cs, pasta } = await montar(t); await cs.semLimpar(id, async () => { baixada(pasta, WA); await cs.mudar(id, troca()); assert.equal(daWebNaPasta(pasta), 'a'); }); cs.limpar(id); assert.equal(daWebNaPasta(pasta), '');
  await assert.rejects(cs.semLimpar(id, async () => { baixada(pasta, WA); throw new Error('parou'); }), /parou/); cs.limpar(id); assert.equal(daWebNaPasta(pasta), '');
});
test('dois downloads juntos no mesmo carrossel: a limpeza espera o último', async t => {
  const { cs, pasta } = await montar(t); let soltar; const longo = cs.semLimpar(id, async () => { baixada(pasta, WA); await new Promise(r => { soltar = r; }); }); await cs.semLimpar(id, async () => {}); cs.limpar(id); assert.equal(daWebNaPasta(pasta), 'a'); soltar(); await longo; cs.limpar(id); assert.equal(daWebNaPasta(pasta), '');
});
test('o espaço da imagem em cada slide sai de uma rodada só, sem deixar nada que pareça slide pronto', async t => {
  const { cs, pasta, renderizar } = await montar(t), antes = cs.ler(id), noDisco = () => fs.readdirSync(pasta, { recursive: true }).sort(), arquivos = noDisco(), vezes = renderizar.vezes.length; let vistos;
  cs.guardar(id, c => { c.slides[2].desenho = '<svg/>'; }); renderizar.caixa = s => { (vistos ||= []).push(s); return s.tipo === 'frase' ? null : [900, s.tipo === 'capa' ? 700 : 500]; };
  assert.deepEqual(await cs.caixas(id, ['s1', 's2', 's3', 's77']), { s1: [900, 700], s2: [900, 500], s3: null }); assert.equal(renderizar.vezes.length, vezes + 1); assert.deepEqual(renderizar.vezes.at(-1), ['s1', 's2', 's3']);
  assert.ok(vistos.every(s => s.imagem.arquivo === 'teste.png' && !s.desenho)); assert.deepEqual(noDisco(), arquivos); assert.deepEqual(cs.ler(id).slides.map(s => s.imagem), antes.slides.map(s => s.imagem));
  renderizar.erro = 'caiu'; await assert.rejects(cs.caixas(id, ['s1']), /caiu/); assert.deepEqual(noDisco(), arquivos); assert.deepEqual(await cs.caixas(id, []), {});
});
test('carrossel da 0.8.0, sem imagens da internet nem candidatas, abre, muda e ganha a primeira', async t => {
  const { cs, pasta } = await montar(t), { daWeb, candidatas, ...velho } = cs.ler(id); assert.deepEqual([daWeb, candidatas], [{}, {}]); fs.writeFileSync(path.join(pasta, 'carrossel.json'), JSON.stringify(velho)); cs.limpar(id); assert.equal(cs.pendente(id), false);
  await cs.mudar(id, troca()); cs.guardarDaWeb(id, baixada(pasta, WA)); await cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: WA }); assert.equal(cs.ler(id).slides[1].imagem.fotoId, WA);
});

// ---- the Tweet
const T = 'tw', RETRATO = cor => fazerPNG(12, 12, () => cor);
async function comTweet(t) {
  const m = await montar(t), { cs, dir, store } = m, p = path.join(dir, 'retrato'); fs.writeFileSync(p, RETRATO([1, 2, 3])); cs.marca.guardarFoto(p); fs.mkdirSync(store.pasta(T));
  cs.criar(T, { de: 'tema', texto: 'x', objetivo: 'ensinar', chamada: { para: 'seguir', palavra: '' }, visual: 'tweet' }); cs.guardar(T, c => { c.slides = cs.comIds(c, ['Um **caso**', 'Dois', 'Três'].map(texto => ({ tipo: 'tweet', campos: { texto } }))); }); await cs.atualizar(T);
  return { ...m, pastaT: path.join(store.pasta(T), 'carrossel') };
}
test('Tweet: tira as imagens sem estilo nenhum, com a cópia da foto, do nome e do @', async t => {
  const { cs, pastaT } = await comTweet(t), c = cs.ler(T); assert.equal(c.visual, 'tweet'); assert.equal(c.estilo, null); assert.equal(cs.pendente(T), false); assert.equal(cs.arquivos(T).length, 3);
  assert.deepEqual([c.fixos.nome, c.fixos.arroba, c.fixos.logo, c.fixos.recorte], [PERFIL.nome, '@ana.ia', null, { x: 50, y: 50, zoom: 1 }]); assert.match(c.fixos.foto, /^retrato-[0-9a-f]{12}\.png$/); assert.deepEqual(fs.readdirSync(path.join(pastaT, 'imagens')), [c.fixos.foto], 'a limpeza não leva a foto');
  assert.equal(cs.texto(T).includes('**'), false); assert.equal(cs.resumo(T).slides, 3);
});
test('trocar a foto ou o nome na marca não mexe num Tweet feito; mudar um slide continua com os de antes', async t => {
  const { cs, dir, store } = await comTweet(t), antes = cs.arquivos(T), p = path.join(dir, 'outra'); fs.writeFileSync(p, RETRATO([200, 2, 3])); cs.marca.guardarFoto(p); cs.marca.salvar({ nomeNoTweet: 'Outro' }); salvarPerfil(store.cerebroDir, { ...PERFIL, instagram: 'outro' });
  assert.deepEqual(cs.arquivos(T), antes); const foto = cs.ler(T).fixos.foto; await cs.mudar(T, { tipo: 'texto', slide: 's2', campos: { texto: 'Dois\n\n\nmudou' } }); assert.equal(cs.ler(T).slides[1].campos.texto, 'Dois\n\nmudou'); assert.deepEqual([cs.ler(T).fixos.foto, cs.ler(T).fixos.nome], [foto, PERFIL.nome]);
});
test('Tweet: o primeiro slide se move e sai, o novo nasce Tweet, antes da chamada', async t => {
  const { cs, renderizar } = await comTweet(t), vezes = renderizar.vezes.length; await cs.mudar(T, { tipo: 'mover', slide: 's1', para: 2 }); assert.deepEqual(cs.ler(T).slides.map(s => s.id), ['s2', 's3', 's1']); assert.equal(renderizar.vezes.length, vezes, 'mudar de lugar não refaz imagem');
  await cs.mudar(T, { tipo: 'tirar', slide: 's2' }); await cs.mudar(T, { tipo: 'novo' }); assert.deepEqual(cs.ler(T).slides.map(s => [s.id, s.tipo]), [['s3', 'tweet'], ['s4', 'tweet'], ['s1', 'tweet']]); assert.match(cs.avisos(T).s4[0].motivo, /Falta o texto: Texto/);
});
test('Tweet: as duas imagens ficam guardadas enquanto o slide ou o Desfazer usam; sem a primeira, a segunda sobe', async t => {
  const { cs, pastaT, dir, fotos } = await comTweet(t), png = path.join(dir, 'y.png'), naPasta = () => fs.readdirSync(path.join(pastaT, 'imagens')).filter(n => n.startsWith('foto-')).length; fs.writeFileSync(png, fazerPNG(30, 20, () => [7, 7, 7])); fotos.guardar(png, 'b.png');
  const a = cs.imagemPraSlide(T, 'f1'), b = cs.imagemPraSlide(T, 'f2'); cs.guardar(T, c => { c.slides[0] = limparSlide({ ...c.slides[0], imagem: a, segunda: b, ajustes: { enquadramentoDaSegunda: { x: 80 } } }, 's1'); }); await cs.atualizar(T); assert.equal(naPasta(), 2);
  cs.guardarAntes(T, 'pedido', postagem); await cs.mudar(T, { tipo: 'imagem', slide: 's1', foto: null }); const s = cs.ler(T).slides[0]; assert.deepEqual([s.imagem.fotoId, s.segunda, s.ajustes.enquadramento.x], ['f2', null, 80]); assert.equal(naPasta(), 2);
  await cs.mudar(T, { tipo: 'imagem', slide: 's1', foto: null }); assert.equal(cs.ler(T).slides[0].imagem, null); cs.desfazer(T); assert.equal(cs.ler(T).slides[0].segunda.fotoId, 'f2'); assert.equal(cs.pendente(T), false);
});
test('Tweet: as duas imagens podem ser da internet, e a limpeza cuida das duas', async t => {
  const { cs, pastaT, renderizar } = await comTweet(t); for (const r of [WA, WB, WC]) cs.guardarDaWeb(T, baixada(pastaT, r)); const [a, b] = [WA, WB].map(r => cs.imagemPraSlide(T, r));
  cs.guardar(T, c => { c.slides[0] = limparSlide({ ...c.slides[0], imagem: a, segunda: b }, 's1'); }); await cs.atualizar(T); assert.equal(daWebNaPasta(pastaT), 'ab'); assert.deepEqual(Object.keys(cs.ler(T).daWeb), [WA, WB]);
  await cs.mudar(T, { tipo: 'imagem', slide: 's1', foto: null }); assert.equal(cs.ler(T).slides[0].imagem.fotoId, WB); assert.equal(daWebNaPasta(pastaT), 'b');
  cs.guardar(T, c => { c.slides[0].segunda = b; }); renderizar.caixa = s => (s.segunda ? null : [500, 640]); assert.deepEqual(await cs.caixas(T, ['s1']), { s1: [500, 640] });
});
test('Tweet: o aviso de tamanho conta letras com e sem imagem, e o estilo próprio não entra', async t => {
  const { cs } = await comTweet(t); await cs.mudar(T, { tipo: 'texto', slide: 's2', campos: { texto: 'a '.repeat(150) } }); assert.equal(cs.avisos(T).s2, undefined);
  await cs.mudar(T, { tipo: 'imagem', slide: 's2', foto: 'f1' }); assert.match(cs.avisos(T).s2[0].motivo, /passou 59 letras do que cabe com imagem/); await cs.mudar(T, { tipo: 'texto', slide: 's3', campos: { texto: 'a'.repeat(401) } }); assert.match(cs.avisos(T).s3[0].motivo, /passou 1 letra do que cabe no slide/);
  await assert.rejects(cs.mudar(T, { tipo: 'estilo', estilo: 'e1' }), /visual fixo/); assert.equal(cs.ler(T).estilo, null);
});
test('Tweet só no visual Tweet, e os oito só no estilo próprio', async t => {
  const { cs } = await comTweet(t); cs.guardar(T, c => assert.throws(() => cs.comIds(c, [{ tipo: 'capa', campos: { titulo: 'a' } }]), /tipo de slide/i)); cs.guardar(id, c => assert.throws(() => cs.comIds(c, [{ tipo: 'tweet', campos: { texto: 'a' } }]), /tipo de slide/i));
});
test('carrossel da 0.8.0, sem o campo visual, continua no estilo dele', async t => {
  const { cs, pasta } = await montar(t), arq = path.join(pasta, 'carrossel.json'), { visual, ...velho } = cs.ler(id); assert.equal(visual, 'estilo'); velho.fixos = { arroba: velho.fixos.arroba, logo: null }; fs.writeFileSync(arq, JSON.stringify(velho));
  assert.equal(cs.pendente(id), false, 'nenhuma imagem é refeita'); await cs.mudar(id, troca()); assert.equal(cs.ler(id).slides[1].campos.titulo, 'Outro'); await assert.rejects(cs.mudar(id, { tipo: 'mover', slide: 's1', para: 2 }), /capa/);
});
test('virar Tweet recomeça do zero: sem slides, fatos nem passos feitos, com o pedido e o retrato de agora', async t => {
  const { cs, dir, renderizar } = await montar(t), p = path.join(dir, 'retrato'), antes = cs.ler(id), vezes = renderizar.vezes.length; fs.writeFileSync(p, RETRATO([1, 2, 3])); cs.marca.guardarFoto(p); cs.guardarFatos(id, { achou: false, fatos: [], historia: '', motivo: 'nao-achou' }); cs.guardar(id, c => { c.feito = ['encurtar', 'arte']; c.recado = 'x'; });
  const c = cs.virarTweet(id); assert.deepEqual([c.visual, c.estilo, c.slides, c.feito, c.recado, c.proximo], ['tweet', null, [], [], null, antes.proximo]); assert.deepEqual([c.de, c.objetivo, c.chamada, cs.origem(id)], [antes.de, antes.objetivo, antes.chamada, 'Organizar a semana']); assert.equal(cs.fatos(id), null); assert.ok(c.revisao > antes.revisao);
  assert.match(c.fixos.foto, /^retrato-/); assert.equal(c.fixos.nome, PERFIL.nome); assert.equal(c.fixos.logo, null); assert.equal(renderizar.vezes.length, vezes); cs.guardar(id, x => { x.slides = cs.comIds(x, [{ tipo: 'tweet', campos: { texto: 'Um' } }]); }); await cs.atualizar(id); assert.equal(cs.ler(id).slides[0].id, 's6');
});
test('o visual do pedido só é lembrado depois do carrossel criado, e não conseguir lembrar não perde o carrossel', async t => {
  t.mock.method(console, 'error', () => {}); const { cs, store } = await montar(t), pedido = { de: 'tema', texto: 'x', tema: 'x', objetivo: 'ensinar', chamada: { para: 'seguir', palavra: '' } }; assert.equal(cs.marca.ler().ultimoVisual, null); assert.equal(cs.ler(cs.novo(pedido).id).visual, 'estilo'); assert.equal(cs.marca.ler().ultimoVisual, 'estilo');
  t.mock.method(store, 'salvar', () => { throw new Error('disco cheio'); }, { times: 1 }); assert.throws(() => cs.novo({ ...pedido, visual: 'tweet' }), /disco/); assert.equal(cs.marca.ler().ultimoVisual, 'estilo');
  cs.marca.guardarVisual = () => { throw new Error('preso'); }; assert.equal(cs.ler(cs.novo({ ...pedido, visual: 'tweet' }).id).visual, 'tweet');
});
test('converter: numa gravação só, com as marcas de cada visual e as imagens em uso como candidatas do slide que fala da mesma coisa', async t => {
  const { cs, pastaT, desenhista } = await comTweet(t); for (const r of [WA, WB, WC]) cs.guardarDaWeb(T, baixada(pastaT, r)); const imagem = r => cs.imagemPraSlide(T, r); cs.guardar(T, c => { Object.assign(c.slides[0], { imagem: imagem(WA), segunda: imagem(WB) }); c.slides[1].imagem = imagem('f1'); c.slides[2].imagem = imagem(WC); c.semFonte = { s1: { texto: 'x', quais: ['1'] } }; }); await cs.atualizar(T); cs.guardarAntes(T, 'visual', postagem);
  const { revisao } = cs.ler(T), s = (tipo, campos) => ({ tipo, campos }), c = cs.converter(T, { visual: 'estilo', estilo: desenhista.aprovado('e1'), slides: [s('capa', { titulo: 'A' }), s('frase', { frase: 'B' }), s('chamada', { titulo: 'C', acao: 'D' })], origens: [['s3'], ['s1', 's2'], []], convertido: 'texto', medicao: { chamadas: 2, ms: 1 } });
  assert.equal(c.revisao, revisao + 1); assert.deepEqual([c.visual, c.estilo.id, c.fixos.arroba, 'nome' in c.fixos, c.convertido, c.legendasDe, c.feito, c.semFonte], ['estilo', 'e1', '@ana.ia', false, 'texto', null, [], {}]); assert.deepEqual(c.slides.map(x => [x.id, x.imagem]), [['s4', null], ['s5', null], ['s6', null]]); assert.deepEqual(c.candidatas, { s4: [WC], s5: [WA, WB, 'f1'] }); assert.deepEqual(Object.keys(c.deAntes).sort(), ['f1', WA, WB, WC].sort()); await cs.atualizar(T); assert.equal(daWebNaPasta(pastaT), 'abc');
  cs.desfazer(T); assert.equal(cs.pendente(T), false); assert.equal(cs.ler(T).visual, 'tweet'); assert.equal(cs.ler(T).slides[0].segunda.fotoId, WB); assert.throws(() => cs.converter(T, { visual: 'estilo', estilo: desenhista.aprovado('e1'), slides: [{ tipo: 'tweet', campos: { texto: 'x' } }], origens: [[]] }), /tipo de slide/i); assert.equal(cs.ler(T).visual, 'tweet', 'recusou: nada foi gravado');
});
test('as histórias já contadas só crescem: o Desfazer devolve os fatos e não esquece a que saiu', async t => {
  const { cs } = await comTweet(t), f = historia => ({ achou: true, historia, fatos: [{ fato: historia, link: 'https://x.example/', pagina: 'x' }], motivo: null }); assert.deepEqual(cs.historiasContadas(T), []);
  cs.guardarFatos(T, f('A')); cs.guardarAntes(T, 'historia', postagem); cs.guardarFatos(T, f('B')); assert.deepEqual(cs.historiasContadas(T), ['A', 'B']); cs.desfazer(T); assert.equal(cs.fatos(T).historia, 'A'); assert.deepEqual(cs.fatos(T).anteriores, ['B']); cs.guardarFatos(T, f('C')); assert.deepEqual(cs.fatos(T).anteriores, ['B', 'A']);
  cs.gravarFatos(T, null); cs.guardarAntes(T, 'historia', postagem); cs.guardarFatos(T, f('D')); cs.desfazer(T); assert.equal(cs.fatos(T), null, 'nunca apurado'); assert.deepEqual(cs.historiasContadas(T), ['D']);
});
test('as histórias que este carrossel já teve levam o nome de quem é, também depois de trocar e de desfazer', async t => {
  const { cs } = await comTweet(t), f = (quem, historia) => ({ achou: true, quem, historia, fatos: [], motivo: null }), A = 'Adrielle Oliveira: A begônia morreu.', B = 'Terry Richardson: A orquídea floriu.';
  cs.guardarFatos(T, f('Adrielle Oliveira, de Campo Grande', 'A begônia morreu.')); assert.deepEqual(cs.historiasContadas(T), [A]); assert.deepEqual(cs.guardarFatos(T, f('Adrielle Oliveira, de Campo Grande', 'A begônia morreu.')).anteriores, []); cs.guardarAntes(T, 'historia', postagem); cs.guardarFatos(T, f('Terry Richardson', 'A orquídea floriu.')); assert.deepEqual(cs.fatos(T).anteriores, [A]); cs.desfazer(T); assert.deepEqual(cs.historiasContadas(T), [B, A]);
  cs.gravarFatos(T, { ...cs.fatos(T), anteriores: ['A begônia morreu.'] }); assert.deepEqual(cs.historiasContadas(T), [A], 'a lista de antes não tinha o nome');
});
test('as histórias dos outros carrosséis: quem e uma linha, a mais nova primeiro, no máximo 30; recusado, sem história ou quebrado não entra', async t => {
  const { cs } = await comTweet(t), { store } = cs, outro = (nome, criadaEm, f, etapa) => { store.salvar({ ...criarCarrossel({ id: nome, tema: 'x' }), criadaEm, ...(etapa && { etapa }) }); cs.criar(nome, { de: 'tema', texto: 'x', objetivo: 'ensinar', chamada: { para: 'seguir' }, visual: 'tweet' }); if (f) cs.gravarFatos(nome, { achou: true, fatos: [], ...f }); };
  const nova = (nome, ...r) => { fs.mkdirSync(store.pasta(nome), { recursive: true }); outro(nome, ...r); }; assert.deepEqual(cs.historiasDosOutros(T), []);
  nova('o1', 1, { quem: 'Adrielle Oliveira, que estava em home office', historia: 'A begônia morreu duas vezes.' }); nova('o2', 2, { quem: 'uma confeiteira', historia: 'Uma confeiteira trocou o balcão.' }); nova('o3', 3, { historia: 'Sem dizer quem.' }); nova('o4', 4, { achou: false, historia: '' }); nova('o5', 5, { quem: 'Zé', historia: 'Recusada.' }, 'cancelado'); nova('o6', 6, null); nova('o7', 7, { historia: 'x' }); fs.writeFileSync(cs.pasta('o7', 'apuracao.json'), '{');
  cs.guardarFatos(T, { achou: true, historia: 'A deste.', fatos: [], motivo: null }); assert.deepEqual(cs.historiasDosOutros(T), ['Sem dizer quem.', 'Uma confeiteira trocou o balcão.', 'Adrielle Oliveira: A begônia morreu duas vezes.']); for (let i = 10; i < 45; i++) nova(`p${i}`, i, { historia: `H${i}` }); const l = cs.historiasDosOutros(T); assert.equal(l.length, 30); assert.equal(l[0], 'H44');
});
test('converter pra Tweet: a imagem do último slide passa pro anterior, porque a chamada não ganha imagem', async t => {
  const { cs, pasta } = await montar(t); cs.guardarDaWeb(id, baixada(pasta, WA)); cs.guardar(id, c => { c.slides[4].imagem = cs.imagemPraSlide(id, WA); c.slides[3].imagem = cs.imagemPraSlide(id, 'f1'); });
  const c = cs.converter(id, { visual: 'tweet', slides: ['Um', 'Dois', 'Três'].map(texto => ({ tipo: 'tweet', campos: { texto } })), origens: [['s1'], ['s2'], ['s4', 's5']], convertido: 'x', medicao: {} }); assert.deepEqual(c.candidatas, { s7: ['f1', WA] });
});
test('foto apagada da coleção depois de aproveitada continua valendo pela cópia, enquanto alguém usa', async t => {
  const { cs, fotos, desenhista, pastaT } = await comTweet(t), noDisco = () => fs.readdirSync(path.join(pastaT, 'imagens')).filter(n => n.startsWith('foto-')).length; await cs.mudar(T, { tipo: 'imagem', slide: 's2', foto: 'f1' });
  cs.converter(T, { visual: 'estilo', estilo: desenhista.aprovado('e1'), slides: [{ tipo: 'capa', campos: { titulo: 'A' } }, { tipo: 'frase', campos: { frase: 'B' } }], origens: [['s1'], ['s2']], convertido: '', medicao: {} }); fotos.excluir('f1'); await cs.atualizar(T); assert.equal(noDisco(), 1);
  assert.equal(cs.imagemPraSlide(T, 'f1').fotoId, 'f1'); for (const x of ['f2', 'constructor', {}]) assert.throws(() => cs.imagemPraSlide(T, x), /não existe mais/); cs.guardar(T, c => { c.candidatas = {}; }); cs.limpar(T); assert.equal(noDisco(), 0); assert.throws(() => cs.imagemPraSlide(T, 'f1'), /não existe mais/);
});
test('o Desfazer de antes fica de lado enquanto outra história é procurada, e volta se nada mudou', async t => {
  const { cs, antes, pasta, store } = await montar(t), guardado = path.join(pasta, 'antes-de-lado.json'); cs.guardarDaWeb(id, baixada(pasta, WA)); await cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: WA }); cs.guardarAntes(id, 'estilo', postagem); await cs.mudar(id, { tipo: 'imagem', slide: 's2', foto: null }); await cs.mudar(id, troca());
  cs.guardarAntes(id, 'historia', { legenda: 'Depois' }); assert.ok(fs.existsSync(guardado)); await cs.mudar(id, troca('x', 's1')); assert.equal(daWebNaPasta(pasta), 'a', 'a limpeza conta o que está de lado');
  assert.equal(cs.ficouComoEstava(id, 'r').desfazer, true); assert.equal(fs.existsSync(guardado), false); const r = cs.desfazer(id); assert.equal(r.motivo, 'estilo'); assert.deepEqual(r.postagem, postagem); assert.deepEqual(textos(r.carrossel), antes); assert.equal(r.carrossel.slides[1].imagem.fotoId, WA); assert.equal(cs.pendente(id), false); assert.equal(cs.resumo(id).desfazer, false);
  cs.guardarAntes(id, 'historia', postagem); assert.equal(fs.existsSync(guardado), false, 'não havia nada'); assert.equal(cs.ficouComoEstava(id, 'r').desfazer, false);
  cs.guardarAntes(id, 'estilo', postagem); cs.guardarAntes(id, 'historia', postagem); assert.equal(cs.desfazer(id).motivo, 'historia'); assert.equal(cs.resumo(id).desfazer, true, 'desfez o pedido que parou: o passo de antes ainda vale'); assert.equal(cs.desfazer(id).motivo, 'estilo');
  cs.guardarAntes(id, 'estilo', postagem); cs.guardarAntes(id, 'historia', postagem); cs.guardarAntes(id, 'pedido', postagem); assert.equal(fs.existsSync(guardado), false, 'outro pedido: um passo só');
});
test('número digitado à mão fica anotado; o que já estava no texto, não', async t => {
  const { cs } = await comTweet(t), mudar = texto => cs.mudar(T, { tipo: 'texto', slide: 's2', campos: { texto } }); cs.guardar(T, c => { c.slides[1].campos.texto = 'Foram **480** bolos'; });
  await mudar('Foram **480** bolos lindos'); assert.deepEqual(cs.ler(T).digitados, []); await mudar('Foram **480** bolos, 37 tortas e 480% a mais, por R$ 90'); assert.deepEqual(cs.ler(T).digitados, ['37 tortas', '480%', 'R$ 90']); await mudar('Mais de 300'); assert.equal(cs.ler(T).digitados.at(-1), '300');
});
test('digitados: o que só passou pela digitação sai, o que o aluno tirou também; o que a IA reescreveu e o que ele pediu por escrito ficam', async t => {
  const { cs } = await comTweet(t), mudar = (texto, slide = 's2') => cs.aplicar(T, { tipo: 'texto', slide, campos: { texto } }).digitados;
  for (const x of ['Foram 1', 'Foram 15', 'Foram 150', 'Foram 1500', 'Foram 1500 pessoas']) mudar(x); assert.deepEqual(cs.ler(T).digitados, ['1500']); assert.deepEqual(mudar('Foram **1.500** pessoas mesmo'), ['1500'], 'o mesmo número, escrito de outro jeito');
  assert.deepEqual(mudar('E 1500 aqui', 's3'), ['1500']); assert.deepEqual(mudar('Ninguém'), ['1500'], 'ainda está em outro slide'); assert.deepEqual(mudar('Ninguém', 's3'), []);
  mudar('Foram 40%'); assert.deepEqual(mudar('Foram 40 pessoas'), ['40 pessoas'], 'porcentagem é outro número'); mudar('Por 1 real'); assert.deepEqual(cs.ler(T).digitados, ['R$ 1']); assert.deepEqual(mudar('De graça'), []);
  mudar('Foram 77 bolos'); cs.guardar(T, c => { c.slides[1].campos.texto = 'A IA tirou'; c.numerosDoPedido = ['88 bolos']; }); assert.deepEqual(mudar('Outra coisa'), ['77 bolos']); mudar('Agora 88 bolos e 99 tortas'); assert.deepEqual(mudar('Nada'), ['77 bolos']); assert.deepEqual(cs.ler(T).numerosDoPedido, ['88 bolos']);
  mudar('Com 66 bolos'); assert.deepEqual(cs.aplicar(T, { tipo: 'tirar', slide: 's2' }).digitados, ['77 bolos']);
});
test('Tweet: link colado num par tem que aguentar o quadro em pé, e não só ter 500 px de largura', async t => {
  const { cs, pastaT } = await comTweet(t); for (const r of [WA, WB]) cs.guardarDaWeb(T, baixada(pastaT, r)); cs.guardar(T, c => { c.slides[0].imagem = cs.imagemPraSlide(T, WA); }); const por = (lugar, resto) => cs.porBaixada(T, 's1', lugar, baixada(pastaT, WC, resto), cs.noLugar(cs.ler(T), 's1', lugar));
  assert.throws(() => por(1, { largura: 640, altura: 360 }), { codigo: 'pequena' }); assert.equal(por(1, { largura: 640, altura: 480 }).slides[0].segunda.fotoId, WC);
  cs.guardar(T, c => { c.slides[0].segunda = cs.imagemPraSlide(T, WB); }); assert.throws(() => por(0, { largura: 750, altura: 393 }), { codigo: 'pequena' }, 'a primeira de um par também');
});
test('Tweet: o lembrete de foto sai quando o dono muda o texto daquele slide', async t => {
  const { cs } = await comTweet(t); cs.guardar(T, c => { for (const s of c.slides) s.fotoSua = 'o kit'; }); const { texto } = cs.ler(T).slides[0].campos;
  await cs.mudar(T, { tipo: 'texto', slide: 's1', campos: { texto } }); assert.equal(cs.ler(T).slides[0].fotoSua, 'o kit', 'salvou sem mudar nada'); await cs.mudar(T, { tipo: 'texto', slide: 's1', campos: { texto: 'Outro assunto' } }); assert.deepEqual(cs.ler(T).slides.map(s => s.fotoSua ?? null), [null, 'o kit', 'o kit']);
});
test('cada recado fica numa linha, pra tela mostrar um por um; tirar o das legendas não deixa linha vazia', async t => {
  const { cs } = await comTweet(t), SEM = 'Desta vez não consegui conferir as legendas. Leia cada uma antes de aprovar.', recado = () => cs.ler(T).recado; cs.guardar(T, c => { c.recado = null; juntarRecado(c, 'Um. Dois.'); juntarRecado(c, FALTOU_PAGINA); juntarRecado(c, 'Um. Dois.'); });
  cs.recadoDasLegendas(T, SEM); assert.deepEqual(recado().split('\n'), ['Um. Dois.', FALTOU_PAGINA, SEM]); assert.equal(recadoQueFica(recado()), `${FALTOU_PAGINA}\n${SEM}`); cs.guardar(T, c => juntarRecado(c, 'Três.')); cs.recadoDasLegendas(T, null); assert.deepEqual(recado().split('\n'), ['Um. Dois.', FALTOU_PAGINA, 'Três.']);
});
test('recado com número acompanha o slide dele: muda com a ordem, sai com o slide ou quando a resposta entra', async t => {
  const { cs } = await comTweet(t), R = n => `O texto não responde direto à pergunta do tema. Se você tem essa resposta, ponha no slide ${n}.`, F = n => `Uma foto sua saiu das opções do slide ${n}, onde só cabem 3. Pra usar de novo, escolha nas suas fotos ou mande outra vez.`, M = q => `Conferi a história nas páginas e mudei o texto ${q}`, por = (...l) => cs.guardar(T, c => { c.recado = l.join('\n'); });
  const VARIOS = q => `${M(`dos slides ${q}`)}. Se você tinha corrigido algum deles à mão, veja se continua certo.`, UM = n => `${M(`do slide ${n}`)}. Se você tinha corrigido esse texto à mão, veja se continua certo.`, faz = m => (cs.aplicar(T, m).recado || '').split('\n');
  por('Solto.', R(2), F(3), VARIOS('1 e 2')); assert.deepEqual(faz({ tipo: 'mover', slide: 's2', para: 0 }), ['Solto.', R(1), F(3), VARIOS('1 e 2')]); assert.deepEqual(faz({ tipo: 'novo', depois: 's2' }), ['Solto.', R(1), F(4), VARIOS('1 e 3')]);
  assert.deepEqual(faz({ tipo: 'texto', slide: 's1', campos: { texto: 'Um caso, outro' } }).length, 4, 'outro slide'); assert.deepEqual(faz({ tipo: 'texto', slide: 's2', campos: { texto: '**Dois**.' } })[1], R(1), 'um ponto não é resposta'); assert.deepEqual(faz({ tipo: 'texto', slide: 's2', campos: { texto: 'Dois dias' } }), ['Solto.', F(4), VARIOS('1 e 3')]);
  assert.deepEqual(faz({ tipo: 'tirar', slide: 's1' }), ['Solto.', F(3), UM(1)]); por(R(3)); assert.equal(cs.aplicar(T, { tipo: 'tirar', slide: 's3' }).recado, null, 'sem linha vazia');
});
test('imagem posta à mão tira o "não achei" e o da capa; tirar uma não', async t => {
  const { cs, pastaT } = await comTweet(t), NAO = 'Não achei uma imagem boa pra isso. Tente descrever de outro jeito ou', CAPA = 'O primeiro slide ficou sem imagem, e é ela que mais faz alguém parar pra ler. Você pode pôr uma foto sua antes de aprovar.', por = () => cs.guardar(T, c => { c.slides[0].imagem = null; c.recado = [`${NAO} cole um link.`, CAPA, `${NAO} mande uma foto sua.`, 'Fica.'].join('\n'); }); cs.guardarDaWeb(T, baixada(pastaT, WA));
  por(); assert.equal(cs.aplicar(T, { tipo: 'imagem', slide: 's2', foto: WA }).recado, `${CAPA}\nFica.`); por(); assert.equal(cs.aplicar(T, { tipo: 'imagem', slide: 's2', foto: null }).recado.split('\n').length, 4); assert.equal(cs.aplicar(T, { tipo: 'imagem', slide: 's1', foto: WA }).recado, 'Fica.');
  por(); assert.equal(cs.porBaixada(T, 's3', 0, baixada(pastaT, WB), cs.noLugar(cs.ler(T), 's3', 0)).recado, `${CAPA}\nFica.`, 'colada por link');
});
test('texto de um campo que o slide não tem mais é recusado, em vez de sumir calado', async t => {
  const { cs } = await montar(t); assert.throws(() => cs.aplicar(id, { tipo: 'texto', slide: 's2', campos: { frase: 'x' } }), { status: 404 }); assert.throws(() => cs.aplicar(id, { tipo: 'texto', slide: 'nada', campos: { titulo: 'x' } }), { status: 404 });
});
test('refazer uma legenda só não apaga o aviso das outras duas', async t => {
  const { cs } = await comTweet(t), SEM = 'Desta vez não consegui conferir as legendas. Leia cada uma antes de aprovar.', recado = () => cs.ler(T).recado; cs.recadoDasLegendas(T, SEM); assert.equal(recado(), SEM);
  cs.recadoDasLegendas(T, null, { uma: true }); assert.equal(recado(), SEM); cs.recadoDasLegendas(T, SEM, { uma: true }); assert.equal(recado(), SEM, 'uma vez só'); cs.recadoDasLegendas(T, null); assert.equal(recado(), null);
});
test('link colado no lugar de um par: a foto do aluno que era opção não perde a vaga; a quarta gera recado', async t => {
  const { cs, pastaT, dir, fotos } = await comTweet(t); for (const r of [WA, WB]) cs.guardarDaWeb(T, baixada(pastaT, r)); const colar = (ref, lugar) => cs.porBaixada(T, 's1', lugar, baixada(pastaT, ref), cs.noLugar(cs.ler(T), 's1', lugar)).slides[0];
  cs.guardar(T, c => { Object.assign(c.slides[0], { imagem: cs.imagemPraSlide(T, WA), segunda: cs.imagemPraSlide(T, WB), opcoes: [WA, WB, 'f1'] }); }); assert.deepEqual(colar(WC, 1).opcoes, [WC, WA, 'f1']); assert.equal(cs.ler(T).recado, null);
  for (const n of [2, 3, 4]) { const p = path.join(dir, `z${n}.png`); fs.writeFileSync(p, fazerPNG(30, 20, () => [n * 30, 7, 7])); fotos.guardar(p, `${n}.png`); } cs.guardar(T, c => { Object.assign(c.slides[0], { imagem: cs.imagemPraSlide(T, 'f4'), segunda: null, opcoes: ['f1', 'f2', 'f3'] }); }); assert.deepEqual(colar(WC, 0).opcoes, ['f4', 'f1', 'f2']); assert.match(cs.ler(T).recado, /Uma foto sua saiu das opções do slide 1/);
});
test('foto trocada à mão, que era opção e saiu da coleção, ainda pode voltar', async t => {
  const { cs, fotos } = await comTweet(t); cs.guardar(T, c => { Object.assign(c.slides[0], { imagem: cs.imagemPraSlide(T, 'f1'), opcoes: ['f1'] }); }); await cs.atualizar(T); fotos.excluir('f1'); await cs.mudar(T, { tipo: 'imagem', slide: 's1', foto: null }); assert.deepEqual(cs.ler(T).slides[0].opcoes, ['f1']); await cs.mudar(T, { tipo: 'imagem', slide: 's1', foto: 'f1' }); assert.equal(cs.ler(T).slides[0].imagem.fotoId, 'f1');
});
test('trocar o visual: a foto de um slide que não foi dito em "de" nenhum vai junto, como opção', async t => {
  const { cs, desenhista } = await comTweet(t); cs.guardar(T, c => { c.slides[1].imagem = cs.imagemPraSlide(T, 'f1'); }); const [a, , z] = cs.ler(T).slides.map(s => s.id), c = cs.converter(T, { visual: 'estilo', estilo: desenhista.aprovado('e1'), slides: [{ tipo: 'capa', campos: { titulo: 'C' } }, { tipo: 'frase', campos: { frase: 'x' } }, { tipo: 'chamada', campos: { titulo: 'F', acao: 'Siga' } }], origens: [[a], [a], [z]], convertido: 'x', medicao: { chamadas: 0, ms: 0 } });
  assert.deepEqual(c.candidatas, { [c.slides[1].id]: ['f1'] }); assert.deepEqual(c.soOpcoes, ['f1']); assert.equal(c.deAntes.f1.fotoId, 'f1');
});
test('escrever de novo do zero só leva adiante a foto que já saiu da coleção; trocar o visual leva todas', async t => {
  const { cs, desenhista, fotos, dir } = await comTweet(t), p = path.join(dir, 'k.png'); fs.writeFileSync(p, fazerPNG(30, 20, () => [5, 5, 5])); fotos.guardar(p, 'k.png'); cs.guardar(T, c => { c.slides[0].imagem = cs.imagemPraSlide(T, 'f1'); c.slides[1].imagem = cs.imagemPraSlide(T, 'f2'); }); fotos.excluir('f2');
  const novos = ['Um', 'Dois', 'Três'].map(texto => ({ tipo: 'tweet', campos: { texto } })), c = structuredClone(cs.ler(T)), velhos = c.slides.map(s => s.id); cs.reescrever(T, c, novos); assert.deepEqual(c.candidatas, { [c.slides[1].id]: ['f2'] }); assert.deepEqual(c.soOpcoes, ['f2']);
  const v = cs.converter(T, { visual: 'estilo', estilo: desenhista.aprovado('e1'), slides: [{ tipo: 'capa', campos: { titulo: 'C' } }, { tipo: 'frase', campos: { frase: 'x' } }, { tipo: 'chamada', campos: { titulo: 'F', acao: 'Siga' } }], origens: velhos.map(x => [x]), convertido: 'x', medicao: { chamadas: 0, ms: 0 } }); assert.deepEqual(Object.values(v.candidatas), [['f1'], ['f2']]);
});

test('dispensar o lembrete da foto: some só daquele slide, e a imagem não se refaz', async t => {
  const { cs } = await comTweet(t); cs.guardar(T, c => { for (const s of c.slides) s.fotoSua = 'o kit'; }); const antes = cs.imagens(T).map(i => i.digital);
  await cs.mudar(T, { tipo: 'dispensar-foto', slide: 's2' }); const { slides } = cs.ler(T); assert.equal('fotoSua' in slides[1], false); assert.equal(slides[0].fotoSua, 'o kit'); assert.deepEqual(cs.imagens(T).map(i => i.digital), antes);
  assert.throws(() => cs.aplicar(T, { tipo: 'dispensar-foto', slide: 's99' }), /não existe mais/);
});
test('o resumo diz o que o Desfazer desfaz', async t => {
  const { cs } = await comTweet(t); assert.equal(cs.resumo(T).desfaz, null); for (const motivo of ['pedido', 'visual', 'historia']) { cs.guardarAntes(T, motivo, null); assert.equal(cs.resumo(T).desfaz, motivo); }
  cs.tirarAntes(T); assert.equal(cs.resumo(T).desfaz, 'visual', 'a outra história não deu em nada: volta a valer o passo de antes');
});
