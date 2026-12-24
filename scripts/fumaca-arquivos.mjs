// Smoke test of choosing a file: while the window of the system is open the state goes on being read and the screen is redrawn. The file
// chosen still arrives, at what was clicked and nowhere else, and when that is gone the person is told. Fake Claude and renderer, temp data
// folder, real Chrome/Edge. One page for each field, side by side.
import fs from 'node:fs';
import path from 'node:path';
import { escreverPNG } from '../lib/png.mjs';
import { FONTES } from '../lib/pagina-de-slides.mjs';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { abrir, abrirNaSala, escolherArquivo, estiloPronto, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('arquivos'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4')); process.env.OFC_TEST_MP4 = MP4;
const { app, novaPagina, ok, ate, url, terminar } = await abrir({ dados });
app.carrosseis.renderizar = app.desenhista.runners.renderizar = renderFalso();
const { store, por, roteiro } = fichasDeTeste(app, dados, MP4, '{}'), { chamar, captar, clicarDuasVezes } = ferramentas({ nome: 'arquivos', store, ok, ate, url });
const imagem = path.join(dados, 'mesa.png'); fs.writeFileSync(imagem, escreverPNG(1200, 1500, (x, y) => [40 + (x >> 4), 90 + (y >> 5), 120]));
const gravacao = nome => ({ name: nome, mimeType: 'video/mp4', buffer: Buffer.from('x') }), E = '#sec-edicao', P = '#sec-postagem', R = '#sec-roteiro';
const campo = (sala, texto) => `${sala} :is(button, label):text-is("${texto}")`; // what the person sees and clicks
const aviso = (p, t) => p.waitForFunction(x => new RegExp(x).test(document.querySelector('#aviso:not([hidden])')?.textContent || ''), t, { timeout: 6000 });
// Clicks, redraws the field for real while the chooser is open (`mexer` changes something it shows) and only then chooses.
async function comRedesenho(p, onde, mexer, arquivos) {
  await escolherArquivo(p, onde, async () => { await p.evaluate(b => { window.__era = b; }, await p.$(onde)); await mexer(); await p.evaluate(() => window.ESC.lerEstado()); await p.waitForFunction(() => !window.__era.isConnected, null, { timeout: 8000 }); return arquivos; });
}
const ate2 = async (cond, msg) => { for (let i = 0; i < 60; i++) { if (await cond()) return ok(true, msg); await new Promise(r => setTimeout(r, 100)); } ok(false, msg); };
const parte = async (nome, fn) => { const p = await novaPagina(); try { await p.goto(url); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await fn(p); } catch (e) { ok(false, `parou em "${nome}": ${String(e.message).split(/\r?\n/)[0]}`); await captar(p, `erro-${nome}`).catch(() => {}); } };

const G = Object.fromEntries(['um', 'dois', 'tres', 'quatro', 'cinco', 'duplo'].map(n => [n, por(`Pra gravar ${n}`, 'aguardando-gravacao', { roteiro })]));
const brutoDe = id => { const f = store.carregar(id); return f.etapa !== 'aguardando-gravacao' || f.trabalhando ? fs.readdirSync(store.pasta(id)).join() : ''; }, mudarRoteiro = id => store.salvar({ ...store.carregar(id), roteiro: { ...roteiro, titulo: `Outro título ${Date.now()}` } });
estiloPronto(app, 'Caderno');

async function marca(p) {
  let cor = 0; const outraCor = async () => { await chamar('api/marca', { cores: [`#11223${cor++}`], fonte: null }); app.desenhista.giro++; }, daMarca = async () => (await fetch(`${url}api/marca`)).json();
  await abrirNaSala(p, 'edicao', 'carrossel'); await p.waitForSelector(campo(E, 'Mandar o logo'));
  await comRedesenho(p, campo(E, 'Mandar o logo'), outraCor, imagem); await ate2(async () => !!(await daMarca()).logo, 'logo: a tela se redesenhou com a escolha aberta, e o arquivo chegou');
  await comRedesenho(p, campo(E, 'Usar a minha fonte'), outraCor, FONTES[0].arquivo); await ate2(async () => (await daMarca()).fonte === 'minha', 'fonte própria: também');
  await comRedesenho(p, campo(E, 'Mandar fotos'), outraCor, [imagem]); await ate2(() => app.fotos.lista().length === 1, 'fotos: também');
}
async function estilo(p) {
  await abrirNaSala(p, 'edicao', 'estilos'); let n = 0; const b = app.estilista.banco;
  await comRedesenho(p, campo(E, 'Mandar o arquivo'), async () => { const q = b.criarPedido({ link: `https://www.instagram.com/reel/${n++}/`, nome: null }); b.mudarPedido(q.id, { estado: 'erro', erro: 'Esse vídeo pede login.' }); app.estilista.giro++; }, MP4);
  await ate2(() => b.ler().pedidos.some(x => x.arquivo) || b.ler().estilos.length > 0, 'vídeo de referência de um estilo: também');
}
async function gravar(p) {
  await abrirNaSala(p, 'roteiro', G.um); await comRedesenho(p, campo(R, 'Enviar gravação'), () => mudarRoteiro(G.um), gravacao('um.mp4')); await ate2(() => !!brutoDe(G.um), 'gravação de um roteiro: também');
  // Another script takes its place on the screen: the file goes to the one that was clicked.
  await abrirNaSala(p, 'roteiro', G.dois); await escolherArquivo(p, campo(R, 'Enviar gravação'), async () => { await p.click(`${R} [data-pasta="${G.tres}"]`); await p.waitForSelector(`${R} [data-id="${G.tres}"]`); return gravacao('dois.mp4'); });
  await ate2(() => !!brutoDe(G.dois), 'com outro roteiro na tela, a gravação vai pro que foi clicado'); ok(!brutoDe(G.tres), 'e não pro que está aberto');
  // It left the room meanwhile.
  await abrirNaSala(p, 'roteiro', G.quatro); let chegou = 0; p.on('request', r => { if (/\/bruto$/.test(r.url())) chegou++; });
  await escolherArquivo(p, campo(R, 'Enviar gravação'), async () => { store.salvar({ ...store.carregar(G.quatro), etapa: 'cancelado', canceladoDe: 'editando' }); await p.evaluate(() => window.ESC.lerEstado()); await p.click(`${R} [data-pasta="${G.cinco}"]`); await p.waitForSelector(`${R} [data-id="${G.cinco}"]`); return gravacao('quatro.mp4'); });
  await ate(aviso(p, 'Pra gravar quatro.*não foi enviad'), 'o roteiro saiu da sala: a pessoa fica sabendo que o arquivo não foi'); ok(chegou === 0 && !brutoDe(G.cinco), 'e ele não vai pra outro');
}
async function slide(p) {
  const { id } = await chamar('api/carrosseis', { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'seguir' } }), ver = async () => (await fetch(`${url}api/carrosseis/${id}`)).json();
  await p.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa === 'aprovacao-pacote', id, { timeout: 40_000 }); await abrirNaSala(p, 'postagem', id); await p.waitForSelector(`${P} .tira [data-slide]`);
  const irPro = async n => { await p.click(`${P} .tira [data-slide] >> nth=${n - 1}`); await p.waitForFunction(x => new RegExp(`${x} de `).test(document.querySelector('#sec-postagem .slide-atual').innerText), n); }, ids = (await ver()).slides.map(x => x.id), foto = async n => (await ver()).slides.find(x => x.id === ids[n - 1])?.foto || null, texto = campo(P, 'Mandar uma foto');
  const titulo = t => chamar(`api/carrosseis/${id}/mudar`, { tipo: 'texto', slide: ids[0], campos: { titulo: t } });
  await irPro(1); await comRedesenho(p, texto, () => titulo('Outro título'), imagem); await ate2(async () => !!await foto(1), 'foto de um slide: também');
  await irPro(3); const antes = await foto(5); await escolherArquivo(p, texto, async () => { await irPro(5); return imagem; }); await ate2(async () => !!await foto(3), 'com outro slide na tela, a foto vai pro que foi clicado'); ok(await foto(5) === antes, 'e não pro que está aberto');
  const quantas = app.fotos.lista().length; await irPro(4); await escolherArquivo(p, texto, async () => { await chamar(`api/carrosseis/${id}/mudar`, { tipo: 'tirar', slide: ids[3] }); await p.waitForFunction(() => document.querySelectorAll('#sec-postagem .tira [data-slide]').length === 5, null, { timeout: 8000 }); return imagem; });
  await ate(aviso(p, 'slide.*não foi enviad'), 'o slide saiu do carrossel: a pessoa fica sabendo'); const fotos = await Promise.all([1, 3, 5].map(foto)); await p.waitForTimeout(500); ok(app.fotos.lista().length === quantas && JSON.stringify(await Promise.all([1, 3, 5].map(foto))) === JSON.stringify(fotos), 'e nenhum outro fica com a foto');
}
// Two clicks of a hurried hand ask for one window; each key, for one.
async function cliques(p) {
  const abertas = []; p.on('filechooser', f => abertas.push(f)); const quantas = async fn => { abertas.length = 0; await fn(); await p.waitForTimeout(500); return abertas.length; };
  const conferir = async (nome, s) => { await p.waitForSelector(s);
    for (const ms of [40, 300]) { const n = await quantas(() => clicarDuasVezes(p, s, ms)); ok(n === 1, `${nome}: dois cliques (${ms} ms) abrem uma escolha só (${n})`); }
    for (const tecla of ['Enter', 'Space']) { const n = await quantas(async () => { await p.focus(s); await p.keyboard.press(tecla); }); ok(n === 1, `${nome}: ${tecla} abre uma (${n})`); } };
  await conferir('Já gravei', '#ja-gravei');
  await abrirNaSala(p, 'edicao'); await conferir('Mandar gravação, na Edição', `${E} [data-foco="mandar-gravacao"]`);
  await abrirNaSala(p, 'edicao', 'carrossel'); await conferir('Mandar fotos', campo(E, 'Mandar fotos')); await conferir('Mandar o logo', `${E} [data-arquivo="logo"]`);
  await abrirNaSala(p, 'roteiro', G.duplo); const enviar = campo(R, 'Enviar gravação'); await conferir('Enviar gravação', enviar);
  // Two windows at once should not happen; if it does, the first one still has who listens.
  await quantas(async () => { await p.click(enviar); await p.waitForTimeout(700); await p.click(enviar); }); ok(abertas.length === 2 && await abertas[0].element().evaluate(i => i.isConnected), 'uma escolha nova não tira da página a que ainda pode estar aberta');
  await abertas[0].setFiles(gravacao('duplo.mp4')); await ate2(() => !!brutoDe(G.duplo), 'e o arquivo escolhido nela chega'); ok(await p.evaluate(() => document.querySelectorAll('body > input[type=file]:not([id])').length) > 0, 'as outras seguem esperando');
}
await Promise.all([parte('marca', marca), parte('cliques', cliques), parte('estilo', estilo), parte('gravar', gravar), parte('slide', slide)]);
await terminar();
