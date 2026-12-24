import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { digital, lerEstilo, montarPagina } from '../lib/pagina-de-slides.mjs';
import { contrasteEm, lerPNG } from '../lib/png.mjs';
import { defeitosDe, FOLGA_DA_WEB } from '../lib/medir-slides.mjs';
import { renderizar } from '../lib/render-slides.mjs';
import { limparSlide, TIPOS } from '../lib/carrossel.mjs';
import { ESTILO_DO_TWEET } from '../lib/desenho-do-tweet.mjs';
import { testarEstilo } from '../lib/testar-estilo.mjs';
import { chamarHyperframes } from '../lib/checagem.mjs';
import { fazerPNG } from './fixtures/png.mjs';

const PASTA = path.join(import.meta.dirname, 'fixtures', 'estilo-de-carrossel');
const { estilo, recusados } = lerEstilo(PASTA);
const tmp = t => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-slides-')); t.after(() => fs.rmSync(p, { recursive: true, force: true })); return p; };
const fixos = { arroba: '@ana.teste', logo: null };
const montar = (slides, extra = {}) => montarPagina({ estilo, slides, fixos, posicoes: slides.map((_, i) => i + 1), total: slides.length, ...extra });
const pagina = (campos, extra = {}) => montar([limparSlide({ tipo: 'capa', campos, ...extra }, 's1')]);
const paginaDaLista = itens => montar([limparSlide({ tipo: 'lista', campos: { titulo: 'a', itens } }, 's1')]);

test('o estilo de exemplo está inteiro', () => { assert.deepEqual(recusados, []); assert.deepEqual(Object.keys(estilo.moldes).sort(), Object.keys(TIPOS).sort()); assert.equal(estilo.dados.limites.capa.titulo, 60); });
test('estilo com problema diz qual é', t => {
  const p = tmp(t); fs.cpSync(PASTA, p, { recursive: true });
  const dados = JSON.parse(fs.readFileSync(path.join(p, 'estilo.json'), 'utf8'));
  fs.writeFileSync(path.join(p, 'estilo.json'), JSON.stringify({ ...dados, fonteTitulo: 'comic', combinacoes: [{ nome: 'x', fundo: 'azul' }], exemplos: { capa: { titulo: '' } } }));
  fs.rmSync(path.join(p, 'frase.html')); fs.appendFileSync(path.join(p, 'estilo.css'), '.a{position:fixed}');
  const r = lerEstilo(p).recusados.join('\n');
  for (const re of [/fonteTitulo/, /combinacoes/, /frase\.html/, /estilo\.css: .*position/, /exemplos.*capa.*titulo/, /exemplos.*lista/]) assert.match(r, re);
  fs.writeFileSync(path.join(p, 'estilo.json'), '{'); assert.match(lerEstilo(p).recusados.join(), /estilo\.json/);
});
test('texto do aluno entra como texto', () => {
  const { html } = pagina({ titulo: '<script>x</script> 🚀 & "aspas"' });
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt; 🚀 &amp;/);
  assert.match(html, /Content-Security-Policy" content="default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:"/);
  assert.match(html, /data-no-timeline/); assert.doesNotMatch(html, /Emoji"/); // a named emoji font costs 15 s per run
});
test('campo opcional vazio some; lista repete o molde do item', () => {
  assert.doesNotMatch(pagina({ titulo: 'a', apoio: '' }).html, /data-campo="apoio"/);
  assert.match(pagina({ titulo: 'a', apoio: 'b' }).html, /data-campo="apoio"[^>]*>b</);
  const { html } = paginaDaLista(['a', 'b', 'c']); assert.equal(html.match(/data-item/g).length, 6); // each slide goes in twice
  assert.match(html, /data-fixo="ordem">3</);
});
test('imagem, desenho e nenhum dos dois', () => {
  assert.doesNotMatch(pagina({ titulo: 'a' }).html, /<div[^>]*data-visual/);
  const imagem = { arquivo: 'foto-1.jpg', largura: 2000, altura: 1500 };
  const com = pagina({ titulo: 'a' }, { imagem, ajustes: { enquadramento: { x: 20, y: 80, zoom: 1.5 } } });
  assert.match(com.html, /<img[^>]*object-position:20% 80%;transform:scale\(1.5\);transform-origin:20% 80%/); assert.ok(com.arquivos.some(a => a.nome === 'imagem-foto-1.jpg'));
  const des = pagina({ titulo: 'a' }, { desenho: '<svg viewBox="0 0 9 9"><defs><clipPath id="c"><rect width="9" height="9"/></clipPath></defs><circle r="4" clip-path="url(#c)" onclick="x"/></svg>' }).html;
  assert.equal(new Set([...des.matchAll(/ id="([\w-]*c)"/g)].map(m => m[1])).size, 2); assert.doesNotMatch(des, /onclick/);
});
test('ajustes: cor do estilo, tamanho e alinhamento', () => {
  const { html } = pagina({ titulo: 'a', apoio: 'b' }, { ajustes: { cor: 1, titulo: 'maior', texto: 'menor', alinhamento: 'centro' } });
  assert.match(html, /--cor-fundo:#1c1a17/); assert.match(html, /data-campo="titulo" data-tamanho="1.15"/); assert.match(html, /data-campo="apoio" data-tamanho="0.85"/); assert.match(html, /quadro capa sem-visual alinhar-centro/);
  assert.match(pagina({ titulo: 'a' }, { ajustes: { cor: 3 } }).html, /--cor-fundo:#f4efe4/); // that style only has two
});

const slide = limparSlide({ tipo: 'capa', campos: { titulo: 'a' } }, 's1'), ctx = { estilo, fixos, posicao: 1, total: 8 };
test('a digital muda com texto, ajuste, imagem, posição e versão do estilo, e só com isso', t => {
  const p = tmp(t); fs.cpSync(PASTA, p, { recursive: true }); assert.equal(digital(slide, { ...ctx, estilo: lerEstilo(p).estilo }), digital(slide, ctx), 'a mesma versão em outra pasta é a mesma imagem');
  fs.appendFileSync(path.join(p, 'estilo.css'), '.capa{top:1px}');
  const logo = path.join(p, 'logo.png'); fs.writeFileSync(logo, 'x'); const comLogo = digital(slide, { ...ctx, fixos: { ...fixos, logo } }); fs.writeFileSync(logo, 'y');
  const base = digital(slide, ctx), imagem = { arquivo: 'f.jpg', largura: 1, altura: 1 };
  const outros = [[limparSlide({ ...slide, campos: { titulo: 'b' } }, 's1'), ctx], [limparSlide({ ...slide, ajustes: { cor: 1 } }, 's1'), ctx], [{ ...slide, imagem }, ctx], [{ ...slide, desenho: '<svg/>' }, ctx],
    [slide, { ...ctx, posicao: 2 }], [slide, { ...ctx, total: 7 }], [slide, { ...ctx, estilo: lerEstilo(p).estilo }], [slide, { ...ctx, fixos: { arroba: '@b', logo: null } }], [slide, { ...ctx, fixos: { ...fixos, logo } }]].map(a => digital(...a));
  assert.equal(new Set([base, comLogo, ...outros]).size, outros.length + 2);
  assert.equal(digital({ ...slide, opcoes: ['f9'], id: 'outro' }, ctx), base); assert.match(base, /^[0-9a-f]{16}$/);
});

const liso = c => lerPNG(fazerPNG(200, 100, () => [c, c, c]));
const cinza35 = liso(135); // about 3.6 : 1 against white letters
const medida = ({ px = 64, cor = [255, 255, 255, 1], ...resto } = {}) => ({ slide: 0, tipo: 'capa', textos: [{ campo: 'titulo', indice: null, px, cor, linhas: [[10, 10, 150, 40]], cortado: false }], visual: null, ...resto });
test('PNG: os cinco filtros voltam os mesmos pontos', () => {
  const cor = (x, y) => [(x * 7 + y) % 256, (x * y) % 256, (y * 13) % 256], base = lerPNG(fazerPNG(31, 17, cor));
  assert.deepEqual([...base.dados.subarray(0, 3)], cor(0, 0));
  for (const filtro of [1, 2, 3, 4]) assert.deepEqual(lerPNG(fazerPNG(31, 17, cor, { filtro })).dados, base.dados);
  assert.throws(() => lerPNG(Buffer.from('oi')), /PNG/);
});
test('contraste: o pedaço ruim do fundo manda, um ponto solto não', () => {
  assert.ok(Math.abs(contrasteEm(liso(0), [0, 0, 200, 100], [255, 255, 255, 1]) - 21) < 0.01);
  const metade = lerPNG(fazerPNG(200, 100, x => (x < 40 ? [240, 240, 240] : [0, 0, 0]))); assert.ok(contrasteEm(metade, [0, 0, 200, 100], [255, 255, 255, 1]) < 1.3);
  const ponto = lerPNG(fazerPNG(200, 100, (x, y) => (x < 4 && y < 4 ? [255, 255, 255] : [0, 0, 0]))); assert.ok(contrasteEm(ponto, [0, 0, 200, 100], [255, 255, 255, 1]) > 20);
  assert.ok(contrasteEm(liso(0), [0, 0, 200, 100], [255, 255, 255, 0.3]) < 3); // see-through letters count as what is seen
  assert.equal(contrasteEm(liso(0), [900, 900, 10, 10], [255, 255, 255, 1]), null);
});
test('letra grande aceita 3:1, a comum exige 4,5:1', () => {
  const razao = contrasteEm(cinza35, [0, 0, 200, 100], [255, 255, 255, 1]); assert.ok(razao > 3 && razao < 4.5, String(razao));
  assert.deepEqual(defeitosDe(medida({ px: 64 }), cinza35).map(d => d.codigo), []);
  assert.deepEqual(defeitosDe(medida({ px: 63 }), cinza35).map(d => d.codigo), ['contraste']);
});
test('cada defeito com a frase que o aluno lê', () => {
  const um = (m, re, codigo) => { const d = defeitosDe(m, liso(0)); assert.deepEqual(d.map(x => x.codigo), [codigo]); assert.match(d[0].motivo, re); };
  const t = (extra, i = 0) => ({ campo: 'titulo', indice: null, px: 64, cor: [255, 255, 255, 1], linhas: [[10, 10 + i, 150, 40]], cortado: false, ...extra });
  um(medida({ textos: [t({ cortado: true })] }), /^O título não coube no slide\.$/, 'cortado');
  um(medida({ textos: [t({ px: 31 })] }), /^O título ficou com letra pequena demais/, 'letra-pequena');
  um(medida({ textos: [t({}), t({ campo: 'apoio' }, 30)] }), /^O título e o apoio estão um em cima do outro\.$/, 'sobreposto');
  assert.deepEqual(defeitosDe(medida({ textos: [t({}), t({ campo: 'apoio' }, 37)] }), liso(0)), []); // 3 px is not on top
  assert.deepEqual(defeitosDe(medida({ textos: [t({ linhas: [[10, 10, 90, 40], [10, 30, 90, 40]] })] }), liso(0)), []); // lines of the same text
  um(medida({ textos: [t({ campo: 'itens', indice: 0 }), t({ campo: 'itens', indice: 1 }, 20)] }), /itens da lista.*um em cima do outro/, 'sobreposto');
  const v = extra => medida({ visual: { de: 'imagem', caixa: [500, 500], natural: [900, 900], escala: 1, esticado: false, ...extra } });
  assert.deepEqual(defeitosDe(v({}), liso(0)), []);
  um(v({ esticado: true }), /imagem ficou esticada/, 'imagem-esticada'); um(v({ escala: 2 }), /imagem é pequena/, 'imagem-pequena'); um(v({ caixa: [500, 40] }), /quase não aparece/, 'imagem-pequena');
});
test('imagem que não abriu no slide é defeito, com a frase dela', () => {
  // What the page reports for a damaged file: natural 0, and a scale that JSON cannot write.
  const quebrada = { de: 'imagem', caixa: [900, 600], natural: [0, 0], escala: null, esticado: false }, boa = { ...quebrada, natural: [900, 600], escala: 1 }, de = m => defeitosDe(medida(m), liso(0)).map(d => [d.codigo, d.campo, d.motivo]);
  assert.deepEqual(de({ visual: quebrada }), [['imagem-quebrada', 'visual', 'A imagem não abriu: o arquivo parece estragado. Escolha outra.']]); assert.deepEqual(de({ visual: boa, segunda: quebrada }), [['imagem-quebrada', 'segunda', 'A segunda imagem não abriu: o arquivo parece estragado. Escolha outra.']]);
});
test('nitidez: a imagem da internet pode crescer 20%, a foto do aluno 2%, cada uma pela sua origem', () => {
  const v = escala => ({ de: 'imagem', caixa: [900, 600], natural: [800, 600], escala, esticado: false }), de = (m, folgas) => defeitosDe(medida(m), liso(0), null, {}, folgas).map(d => d.campo);
  assert.equal(FOLGA_DA_WEB, 1.2); assert.deepEqual(de({ visual: v(1.15) }), ['visual']); assert.deepEqual(de({ visual: v(1.15) }, { folga: FOLGA_DA_WEB }), []); assert.deepEqual(de({ visual: v(1.2) }, { folga: FOLGA_DA_WEB }), []); assert.deepEqual(de({ visual: v(1.21) }, { folga: FOLGA_DA_WEB }), ['visual']);
  const par = { visual: v(1.15), segunda: v(1.15) }; assert.deepEqual(de(par), ['visual', 'segunda']); assert.deepEqual(de(par, { folga: FOLGA_DA_WEB }), ['segunda']); assert.deepEqual(de(par, { folgaDaSegunda: FOLGA_DA_WEB }), ['visual']); assert.deepEqual(de(par, { folga: FOLGA_DA_WEB, folgaDaSegunda: FOLGA_DA_WEB }), []);
});
test('texto do slide que o estilo não mostra é avisado, campo por campo', () => {
  const de = (campos, textos) => defeitosDe(medida({ textos }), liso(0), null, campos), t = (campo, indice = null, y = 10) => ({ campo, indice, px: 40, cor: [255, 255, 255, 1], linhas: [[10, y, 150, 20]], cortado: false });
  assert.deepEqual(de({ titulo: 'A', apoio: 'B' }, [t('titulo')]), [{ codigo: 'sumiu', campo: 'apoio', motivo: 'O apoio não aparece no slide.' }]);
  assert.deepEqual(de({ titulo: 'A', itens: ['a', 'b'] }, [t('titulo'), t('itens', 0, 50)]).map(d => d.motivo), ['Um item da lista não aparece no slide.']);
  assert.deepEqual(de({ titulo: 'A', apoio: '', itens: [] }, [t('titulo')]), []);
});
test('texto que existe mas não aparece na foto é avisado', () => {
  const sem = liso(0), com = liso(0); assert.match(defeitosDe(medida(), sem, com)[0].motivo, /escondido/);
  const escrito = lerPNG(fazerPNG(200, 100, (x, y) => (y > 20 && y < 30 && x < 100 ? [255, 255, 255] : [0, 0, 0]))); assert.deepEqual(defeitosDe(medida(), sem, escrito), []);
});

// A fake HyperFrames: writes the pictures it was asked for and answers the measures of the page.
function hyperframesFalso({ some = () => false, semMedida = () => false, extra = () => ({}) } = {}) {
  const pedidos = []; let vez = 0;
  const chamar = async (args, { cwd }) => {
    const slides = [...fs.readFileSync(path.join(cwd, 'index.html'), 'utf8').matchAll(/data-slide="(\d+)"/g)].map(m => Number(m[1]));
    if (args[0] === 'check') return { status: 1, stdout: 'nota\n' + JSON.stringify({ ok: false, runtime: { findings: [{ message: 'outra coisa' }, ...slides.filter(n => !semMedida(n, vez)).map(n => ({ severity: 'error', message: 'OFC-MEDIDA ' + JSON.stringify({ ...medida(), ...extra(n), slide: n }) }))] } }) };
    vez++; const tempos = args[args.indexOf('--at') + 1].split(','); pedidos.push({ slides: slides.length, args });
    const fotos = path.join(cwd, args[args.indexOf('-o') + 1]); fs.mkdirSync(fotos, { recursive: true });
    tempos.forEach((s, i) => { if (!some(i >> 1, vez)) fs.writeFileSync(path.join(fotos, `at-${s}s.png`), fazerPNG(200, 100, (x, y) => (i % 2 === 0 && y > 20 && y < 30 ? [255, 255, 255] : [0, 0, 0]))); });
    return { status: 0, stdout: JSON.stringify({ ok: true, frames: [] }) };
  };
  return { chamar, pedidos };
}
const tres = ['a', 'b', 'c'].map((titulo, i) => limparSlide({ tipo: 'capa', campos: { titulo } }, `s${i}`));
const args = pastaSaida => ({ estilo, slides: tres, fixos, posicoes: [1, 2, 3], total: 3, pastaSaida });
test('renderizar grava a imagem e a medida com o nome da digital, e não refaz o que já existe', async t => {
  const p = tmp(t), { chamar, pedidos } = hyperframesFalso(), r = await renderizar({ ...args(p), chamar });
  assert.deepEqual(r.map(x => x.id), ['s0', 's1', 's2']); assert.equal(r[1].digital, digital(tres[1], { ...ctx, posicao: 2, total: 3 })); assert.deepEqual(r[0].defeitos, []);
  assert.deepEqual(fs.readdirSync(p).sort(), r.flatMap(x => [`${x.digital}.json`, `${x.digital}.png`]).sort());
  const opcoes = pedidos[0].args.join(' '); assert.match(opcoes, /^snapshot \. --at 0\.5,1\.5,2\.5,3\.5,4\.5,5\.5 --no-end --keep -o fotos --json$/);
  assert.deepEqual(await renderizar({ ...args(p), chamar }), r); assert.equal(pedidos.length, 1);
  await renderizar({ ...args(p), slides: [tres[0], limparSlide({ tipo: 'capa', campos: { titulo: 'novo' } }, 's1'), tres[2]], chamar }); assert.equal(pedidos[1].slides, 1);
});
test('renderizar diz e guarda o espaço que o estilo dá pra imagem; medida guardada pela 0.8.0 não diz', async t => {
  const p = tmp(t), visual = { de: 'imagem', caixa: [900, 612.5], natural: [900, 900], escala: 1, esticado: false }, { chamar, pedidos } = hyperframesFalso({ extra: n => (n ? {} : { visual }) }), r = await renderizar({ ...args(p), chamar });
  assert.deepEqual(r.map(x => x.caixa), [[900, 612.5], null, null]); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(p, `${r[0].digital}.json`), 'utf8')), { defeitos: [], caixa: [900, 612.5] }); assert.deepEqual(await renderizar({ ...args(p), chamar }), r);
  fs.writeFileSync(path.join(p, `${r[0].digital}.json`), '{"defeitos":[]}'); assert.equal((await renderizar({ ...args(p), chamar }))[0].caixa, null); assert.equal(pedidos.length, 1);
});
test('cada imagem do slide é conferida pela origem dela: da internet ou do aluno', async t => {
  const p = tmp(t), escalada = { de: 'imagem', caixa: [920, 600], natural: [800, 600], escala: 1.15, esticado: false }, im = arquivo => ({ arquivo, largura: 800, altura: 600 }), WEB = 'web-0123456789ab.jpg', FOTO = 'foto-0123456789ab.jpg'; for (const n of [WEB, FOTO]) fs.writeFileSync(path.join(p, n), 'x');
  const de = async (imagem, segunda = null) => { const s = limparSlide({ tipo: segunda ? 'tweet' : 'capa', campos: { titulo: 'a', texto: '' }, imagem: im(imagem), segunda: segunda && im(segunda) }, 's1'), { chamar } = hyperframesFalso({ extra: () => ({ visual: escalada, segunda: segunda && escalada }) });
    const [r] = await renderizar({ estilo: segunda ? ESTILO_DO_TWEET : estilo, slides: [s], fixos: { ...fixos, nome: 'a' }, posicoes: [1], total: 1, pastaSaida: path.join(p, 's'), pastaImagens: p, chamar }); return r.defeitos.map(d => d.campo); };
  assert.deepEqual(await de(WEB), []); assert.deepEqual(await de(FOTO), ['visual']); assert.deepEqual(await de(WEB, FOTO), ['segunda']); assert.deepEqual(await de(FOTO, WEB), ['visual']);
});
test('slide que não saiu é tentado mais uma vez, sozinho; depois é erro', async t => {
  const p = tmp(t), um = hyperframesFalso({ some: (i, vez) => vez === 1 && i === 1 }), r = await renderizar({ ...args(p), chamar: um.chamar });
  assert.deepEqual(um.pedidos.map(x => x.slides), [3, 1]); assert.equal(r.length, 3);
  const q = tmp(t), semMedida = hyperframesFalso({ semMedida: (n, vez) => n === 2 || vez === 2 });
  await assert.rejects(renderizar({ ...args(q), chamar: semMedida.chamar }), /slide 3/); assert.deepEqual(semMedida.pedidos.map(x => x.slides), [3, 1]);
  assert.ok(!fs.existsSync(path.join(q, '.montar')));
});
test('campo preenchido que a página não mediu chega marcado no slide', async t => {
  const r = await renderizar({ ...args(tmp(t)), slides: [limparSlide({ tipo: 'capa', campos: { titulo: 'a', apoio: 'some' } }, 's0'), tres[1], tres[2]], chamar: hyperframesFalso().chamar });
  assert.deepEqual(r.map(x => x.defeitos.map(d => d.codigo)), [['sumiu'], [], []]);
});
test('HyperFrames sem resposta legível', async t => {
  await assert.rejects(renderizar({ ...args(tmp(t)), chamar: async () => ({ status: 1, stdout: 'Unknown command' }) }), /Rode de novo o instalador da Oficina/);
});
test('parar no meio não deixa sobra', async t => {
  const p = tmp(t), ctrl = new AbortController(), motivo = new Error('Parado.');
  await assert.rejects(renderizar({ ...args(p), signal: ctrl.signal, chamar: async () => { ctrl.abort(motivo); return { status: 0, stdout: '{}' }; } }), e => e === motivo); assert.deepEqual(fs.readdirSync(p), []);
});
test('usa a cópia do HyperFrames que já foi baixada, mesmo quando saiu versão nova', t => {
  const cache = tmp(t), antes = process.env.npm_config_cache; t.after(() => { if (antes === undefined) delete process.env.npm_config_cache; else process.env.npm_config_cache = antes; });
  process.env.npm_config_cache = cache;
  const por = (dir, version, bin = { hyperframes: './bin/h.mjs' }) => { const p = path.join(cache, '_npx', dir, 'node_modules', 'hyperframes'); fs.mkdirSync(path.join(p, 'bin'), { recursive: true }); fs.writeFileSync(path.join(p, 'package.json'), JSON.stringify({ version, bin })); fs.writeFileSync(path.join(p, 'bin', 'h.mjs'), ''); return path.join(p, 'bin', 'h.mjs'); };
  assert.match(JSON.stringify(chamarHyperframes(['--version'])), /--no-install/);
  por('a', '0.9.12'); const nova = por('b', '0.10.4'); por('c', '9.0.0', {});
  const c = chamarHyperframes(['check', '.']); assert.equal(c.cmd, process.execPath); assert.deepEqual(c.args, [nova, 'check', '.']);
});

// ---- the Tweet
const DIGITAL_DA_080 = '54ff2b77c39729b2';
const doTweet = { arroba: '@ana.teste', logo: null, nome: 'Ana Teste', foto: null, recorte: null }, imagem = (arquivo, largura = 900, altura = 600) => ({ arquivo, largura, altura });
const tweet = (texto, resto = {}) => limparSlide({ tipo: 'tweet', campos: { texto }, ...resto }, 's1');
const paginaDoTweet = (s, fixosDele = doTweet) => montarPagina({ estilo: ESTILO_DO_TWEET, slides: [s], fixos: fixosDele, posicoes: [1], total: 3 });
test('Tweet: parágrafos, negrito e texto do aluno sempre como texto', () => {
  const { html } = paginaDoTweet(tweet('Oi **você** <b>x</b> & <script>\n\nfim'));
  assert.match(html, /data-campo="texto"><p>Oi <b>você<\/b> &lt;b&gt;x&lt;\/b&gt; &amp; &lt;script&gt;<\/p><p><\/p><p>fim<\/p><\/div>/); assert.match(html, /data-fixo="arroba">@ana\.teste</);
  assert.match(html, />Ana Teste</); assert.match(html, /#0f1419/); assert.match(html, /data-no-timeline/); assert.doesNotMatch(html, /Emoji"/); assert.doesNotMatch(html, /data-visual[ >]/);
  assert.doesNotMatch(html, /<[^>]*data-fixo="(?:posicao|total|logo)"/);
});
test('Tweet: nome e @ do aluno também entram como texto; sem foto, a primeira letra do nome', () => {
  const { html, arquivos } = paginaDoTweet(tweet('a'), { ...doTweet, nome: '<i>ana</i>' }); assert.match(html, /&lt;i&gt;ana&lt;\/i&gt;/); assert.match(html, /class="retrato letra">I</); assert.deepEqual(arquivos.map(a => a.nome), ['medidor.js', 'fonte-titulo.ttf', 'fonte-texto.ttf']);
  assert.match(paginaDoTweet(tweet('a'), { ...doTweet, nome: 'élio' }).html, /class="retrato letra">É</); assert.match(paginaDoTweet(tweet('a'), { ...doTweet, nome: '🚀' }).html, /class="retrato letra">🚀</);
  const com = paginaDoTweet(tweet('a'), { ...doTweet, foto: '/x/foto-1.jpg', recorte: { x: 10, y: 20, zoom: 2 } }); assert.ok(com.arquivos.some(a => a.de === '/x/foto-1.jpg' && a.nome === 'retrato.jpg')); assert.match(com.html, /<img src="retrato\.jpg"[^>]*object-position:10% 20%;transform:scale\(2\)/); assert.doesNotMatch(com.html, /retrato letra/);
});
test('Tweet: uma imagem vai inteira, duas vão lado a lado com o recorte de cada uma', () => {
  const uma = paginaDoTweet(tweet('a', { imagem: imagem('a.jpg'), ajustes: { enquadramento: { x: 10, zoom: 2 } } })); assert.match(uma.html, /data-encaixe="320 640" data-proporcao="1\.5"/); assert.match(uma.html, /object-position:50% 50%;transform:scale\(1\)/); assert.equal(uma.html.match(/<div[^>]*data-visual/g).length, 2);
  const duas = paginaDoTweet(tweet('a', { imagem: imagem('a.jpg'), segunda: imagem('b.png'), ajustes: { enquadramento: { x: 10 }, enquadramentoDaSegunda: { x: 90, zoom: 2 } } }));
  assert.match(duas.html, /data-encaixe="320 560"/); assert.doesNotMatch(duas.html, /data-proporcao/); assert.match(duas.html, /imagem-a\.jpg"[^>]*object-position:10% 50%[\s\S]*imagem-b\.png"[^>]*object-position:90% 50%;transform:scale\(2\)/); assert.ok(['imagem-a.jpg', 'imagem-b.png'].every(n => duas.arquivos.some(a => a.nome === n)));
});
test('a digital do Tweet muda com foto, nome, @, imagens e recortes, e só com o que aparece', t => {
  const p = tmp(t), um = path.join(p, 'a.png'), dois = path.join(p, 'b.png'); fs.writeFileSync(um, 'x'); fs.writeFileSync(dois, 'y');
  const de = (s, f = {}, resto = {}) => digital(s, { estilo: ESTILO_DO_TWEET, fixos: { ...doTweet, ...f }, posicao: 1, total: 8, ...resto }), par = { imagem: imagem('a.jpg'), segunda: imagem('b.jpg') }, s = tweet('a');
  const todas = [de(s), de(tweet('b')), de(s, { foto: um }), de(s, { foto: dois }), de(s, { foto: um, recorte: { x: 1, y: 1, zoom: 1 } }), de(s, { nome: 'B' }), de(s, { arroba: '@b' }), de(tweet('a', { imagem: imagem('a.jpg') })), de(tweet('a', par)), de(tweet('a', { ...par, segunda: imagem('c.jpg') })),
    de(tweet('a', { ...par, ajustes: { enquadramento: { x: 1 } } })), de(tweet('a', { ...par, ajustes: { enquadramentoDaSegunda: { x: 1 } } })), de(s, {}, { estilo: { ...ESTILO_DO_TWEET, versao: 'outra' } })];
  assert.equal(new Set(todas).size, todas.length); assert.equal(de(s, { foto: um, nomeDaFoto: 'foto-1.png' }), de(s, { foto: dois, nomeDaFoto: 'foto-1.png' }), 'com o nome da cópia, nem abre o arquivo');
  assert.equal(de(s, { logo: um }, { posicao: 3, total: 5 }), de(s), 'lugar, total e logo não aparecem num Tweet');
});
test('os carrosséis da 0.8.0 continuam com a mesma digital, com ou sem foto e nome na marca', () => {
  // Written down from the 0.8.0: if one of these changes, every finished carousel is drawn again.
  const e = { versao: 'v' }, s = limparSlide({ tipo: 'capa', campos: { titulo: 'a' }, imagem: imagem('f.jpg') }, 's1');
  assert.equal(digital(s, { estilo: e, fixos, posicao: 1, total: 8 }), DIGITAL_DA_080); assert.equal(digital(s, { estilo: e, fixos: { ...fixos, nome: 'Ana', foto: '/nao/existe.png', recorte: { x: 1, y: 1, zoom: 1 } }, posicao: 1, total: 8 }), DIGITAL_DA_080);
});
test('o estilo do Tweet: versão própria, limite próprio e fora dos oito', async t => {
  assert.match(ESTILO_DO_TWEET.versao, /^[0-9a-f]{16}$/); assert.deepEqual(ESTILO_DO_TWEET.dados.limites, { tweet: { texto: 400 } });
  const vistos = new Set(); await testarEstilo({ estilo, pastaSaida: tmp(t), renderizar: async ({ slides }) => slides.map(s => { vistos.add(s.tipo); return { defeitos: [] }; }) }); assert.deepEqual([...vistos].sort(), Object.keys(TIPOS).sort());
});
test('defeitos do Tweet, com a frase que o aluno lê', () => {
  const texto = (extra = {}) => ({ campo: 'texto', indice: null, px: 44, cor: [255, 255, 255, 1], linhas: [[10, 10, 150, 20]], cortado: false, ...extra }), v = (extra = {}) => ({ de: 'imagem', caixa: [900, 600], natural: [900, 600], escala: 1, esticado: false, ...extra });
  const de = (extra, campos = {}) => defeitosDe({ slide: 0, tipo: 'tweet', textos: [texto()], visual: null, segunda: null, sobra: 0, ...extra }, liso(0), null, campos).map(d => [d.codigo, d.campo, d.motivo]);
  assert.deepEqual(de({ textos: [texto(), texto({ campo: 'arroba', px: 28, linhas: [[10, 50, 90, 20]] })], visual: v() }), [], '@ de 28 px faz parte do visual');
  assert.deepEqual(de({ textos: [texto({ px: 28 })] }).map(d => d[0]), ['letra-pequena']);
  assert.deepEqual(de({ sobra: 40, visual: v(), textos: [texto({ cortado: true })] }), [['cortado', 'texto', 'O texto não coube com a imagem.']]); assert.deepEqual(de({ sobra: 40 }), [['cortado', 'texto', 'O texto não coube no slide.']]); assert.deepEqual(de({ sobra: 0.6, visual: v() }), []);
  assert.deepEqual(de({ visual: v({ caixa: [920, 263] }) }).map(d => d[0]), ['imagem-pequena']); assert.deepEqual(de({ visual: v({ caixa: [920, 320] }) }), []);
  assert.deepEqual(de({ visual: v(), segunda: v({ escala: 1.5 }) }), [['imagem-pequena', 'segunda', 'A segunda imagem é pequena pra esse espaço e vai sair sem nitidez.']]); assert.match(de({ visual: v({ escala: 1.5 }), segunda: v() })[0][2], /^A primeira imagem é pequena/);
  assert.deepEqual(de({}, { texto: 'a **b' }), [['negrito-aberto', 'texto', 'Tem um negrito que não fechou.']]); assert.deepEqual(de({}, { texto: 'a **b**' }), []);
  assert.deepEqual(defeitosDe(medida({ px: 28 }), liso(0)).map(d => d.codigo), ['letra-pequena'], 'nos oito tipos nada mudou');
});
test('Tweet enorme: só o que prova que não coube é desenhado; o texto guardado e a digital são os inteiros', () => {
  const de = texto => { const s = tweet(texto), { html } = paginaDoTweet(s), corpo = html.slice(html.indexOf('<body>')); return { s, corpo, linhas: corpo.match(/<p>/g).length / 2, negritos: (corpo.match(/<b>/g) || []).length / 2, demais: /class="texto demais"/.test(corpo) }; }; // each slide goes in twice
  const normal = de(Array(17).fill('**ab** c').join('\n')); assert.deepEqual([normal.linhas, normal.negritos, normal.demais], [17, 17, false]);
  const muitas = de(Array(20_000).fill('ab').join('\n')); assert.equal(muitas.linhas, 20); assert.equal(muitas.demais, true); assert.equal(muitas.s.campos.texto.length, 59_999);
  const pedacos = de('**a** b '.repeat(20_000)); assert.ok(pedacos.negritos <= 1000 && pedacos.demais, String(pedacos.negritos)); const reta = de('palavra '.repeat(20_000)); assert.ok(reta.corpo.length < 12_000 && reta.demais); const vazia = de('\u200b'.repeat(50_000) + 'fim'); assert.ok(vazia.demais, 'letra sem largura não esconde o corte');
  const [a, b] = ['x', 'y'].map(fim => digital(tweet('ab\n'.repeat(5000) + fim), { estilo: ESTILO_DO_TWEET, fixos: doTweet, posicao: 1, total: 1 })); assert.notEqual(a, b);
});
test('sem o arquivo da Inter, a Oficina ainda abre: a versão do Tweet só é calculada no primeiro uso', () => {
  const codigo = `import fs from 'node:fs'; const ler = fs.readFileSync; fs.readFileSync = (a, ...r) => { if (/Inter\\.ttf/.test(String(a))) throw new Error('sem a fonte'); return ler(a, ...r); };
    const { ESTILO_DO_TWEET: e } = await import(${JSON.stringify(new URL('../lib/desenho-do-tweet.mjs', import.meta.url).href)}); try { e.versao; } catch (x) { console.log(e.dados.nome, x.message); }`;
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', codigo], { encoding: 'utf8' }).trim(), 'Tweet sem a fonte');
});
test('mudar a conta do tamanho da imagem, no medidor, também refaz os Tweets', async t => {
  const ler = fs.readFileSync, outra = async muda => { t.mock.method(fs, 'readFileSync', (a, ...r) => { const d = ler(a, ...r); return muda && /medidor-de-slides\.js$/.test(String(a)) ? Buffer.concat([d, Buffer.from('//')]) : d; }); const { ESTILO_DO_TWEET: e } = await import(`../lib/desenho-do-tweet.mjs?${muda}`), v = e.versao; t.mock.restoreAll(); return v; };
  assert.equal(await outra(false), ESTILO_DO_TWEET.versao); assert.notEqual(await outra(true), ESTILO_DO_TWEET.versao);
});
