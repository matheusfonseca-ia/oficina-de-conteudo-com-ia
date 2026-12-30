// Smoke test of what moves on the scene: the room that lights up while it works, the card that goes from one room to the next, the party of what just got
// ready (once, never on a reload, never under a window), the robots, the sounds, the covers of the column and the numbers of the Análise. Also what may
// not happen: a reading of the state starting something again, anything moving for who asked for less motion, and anything left behind in the memory.
// `--partes=a,b` runs some; `--capturas=folder`. Fake Claude, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { abrir, abrirNaSala, fecharASala, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const arg = nome => process.argv.find(a => a.startsWith(`--${nome}=`))?.split('=').slice(1).join('='), partes = arg('partes')?.split(','), capturas = arg('capturas'); if (capturas) fs.mkdirSync(capturas, { recursive: true });
const dados = pastaTemporaria('visual'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4')); process.env.OFC_TEST_MP4 = MP4;
const { app, novaPagina, page, ok, ate, url, terminar } = await abrir({ dados });
const { store, por, roteiro, postagem, publicacao, conta, leitura } = fichasDeTeste(app, dados, MP4, '{}'); await page.close();
const views = (dia, v) => ({ postagem, publicacao: publicacao({ c: conta('publicado', { plataforma: 'instagram' }) }, { publicadoEm: `2026-12-${dia}T12:00:00.000Z` }), analise: { proxima: null, leituras: [leitura('48h', { numeros: { total: { visualizacoes: v, curtidas: v / 10 } } })] } });
const previa = por('Editado com prévia', 'aprovacao-video', {}, { previa: true }); por('Um roteiro', 'aprovacao-roteiro', { roteiro });
for (const [d, v] of [['01', 1000], ['02', 1200], ['03', 800]]) por(`Antes ${d}`, 'concluido', views(d, v)); const melhor = por('O melhor', 'concluido', views('10', 3200));

// `q.trabalhos`: videos that are being worked on, put in the readings of the page.
const TRABALHO = (id, etapa, mais = {}) => ({ id, tema: `Fazendo ${id}`, etapa, pular: [], historico: [], criadaEm: 1, erro: null, trabalhando: true, andamento: { progresso: 0.4, mensagem: 'Colocando as legendas', passos: [] }, tempo: { texto: 'Faltam uns 6 min' }, ...mais });
async function abrirPagina({ reduz = false, viewport = { width: 1440, height: 900 }, trabalhos = [] } = {}) {
  const q = await novaPagina(); await q.setViewportSize(viewport); if (reduz) await q.emulateMedia({ reducedMotion: 'reduce' }); q.trabalhos = trabalhos;
  await q.addInitScript(() => {
    const g = window.__gl = { texturas: 0, buffers: 0 }, P = WebGL2RenderingContext.prototype; for (const [n, k, d] of [['createTexture', 'texturas', 1], ['deleteTexture', 'texturas', -1], ['createBuffer', 'buffers', 1], ['deleteBuffer', 'buffers', -1]]) { const era = P[n]; P[n] = function (...a) { if (d > 0 || a[0]) g[k] += d; return era.apply(this, a); }; }
    window.__notas = 0; const nota = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__notas++; return nota.apply(this, a); };
  });
  await q.route('**/api/estado', async r => { const x = await r.fetch(), j = await x.json(); j.videos.push(...q.trabalhos); Object.assign(j.inicio, { convite: false, novidade: false }); await r.fulfill({ response: x, json: j }); }); await entrar(q); return q;
}
const entrar = async q => { await q.goto(url); await q.waitForFunction(() => !!window.ESC?.ultimoEstado && window.ESC.parada()); };
const efeitos = q => q.evaluate(() => window.ESC.efeitos.estado()), ler = q => q.evaluate(() => window.ESC.lerEstado());
const foto = (q, nome) => (capturas ? q.screenshot({ path: path.join(capturas, `${nome}.png`) }) : null);
const terminou = (id, etapa, mais = {}) => { fs.copyFileSync(MP4, path.join(store.pasta(id), 'edit', 'final.mp4')); store.salvar({ ...store.carregar(id), etapa, ...mais }); };
const parte = async (nome, fn) => { if (partes && !partes.includes(nome)) return; try { await fn(); } catch (e) { ok(false, `parou em "${nome}": ${String(e.message || e).split(/\r?\n/)[0]}`); } };

await parte('luz', async () => {
  const q = await abrirPagina({ trabalhos: [TRABALHO('j1', 'editando')] }); await q.waitForFunction(() => window.ESC.efeitos.estado().brilho.salas.edicao.nivel === 1);
  const { brilho } = await efeitos(q), s = brilho.salas; ok(brilho.luzes && s.edicao.corre && s.edicao.led > 1, 'a sala que trabalha fica acesa, com a luz correndo, mesmo com um vídeo esperando a pessoa nela'); ok(['pesquisa', 'postagem', 'analise'].every(k => s[k].nivel === 0 && s[k].led < 0.4), 'as paradas ficam apagadas, com o LED mais fraco'); ok(s.roteiro.nivel === 0 && s.roteiro.led > 0.7, 'a que só espera a pessoa fica com o LED aceso e sem luz correndo');
  const tv = () => q.evaluate(() => { const t = window.ESC.salas.edicao.tela; return { diz: JSON.stringify(t.mostrando()), vivo: t.vivo(), foto: t.canvas.toDataURL().length + t.canvas.toDataURL().slice(-3000) }; });
  const a = await tv(); await q.waitForTimeout(300); const b = await tv(); ok(a.vivo && a.foto !== b.foto && a.diz === b.diz && /Fazendo j1.*Colocando as legendas.*0\.4.*Faltam uns 6 min/.test(a.diz), 'o monitor se mexe e continua dizendo o vídeo, o passo e quanto falta');
  const antes = (await efeitos(q)).brilho.salas.edicao.t; q.trabalhos[0].andamento.progresso = 0.5; await ler(q); await ler(q); const depois = (await efeitos(q)).brilho.salas.edicao; ok(depois.t > antes && depois.nivel === 1, 'uma leitura do estado não recomeça a luz'); await foto(q, 'luz');
  // The covers: while the bar moves, the picture next to it stays the same element.
  const linha = `.linha[data-item="${previa}"]`; await q.waitForFunction(l => document.querySelector(`${l} .mini img`)?.naturalWidth > 0, linha); ok(true, 'quem só tem a prévia já mostra a capa na coluna');
  await q.evaluate(() => { for (const c of document.querySelectorAll('#lista .mini')) c.dataset.eu = '1'; }); q.trabalhos[0].andamento.progresso = 0.6; q.trabalhos[0].tempo.texto = 'Faltam uns 4 min'; await ler(q);
  ok(await q.evaluate(() => /uns 4 min/.test(document.querySelector('#lista').innerText) && [...document.querySelectorAll('#lista .mini')].every(c => c.dataset.eu)), 'a barra anda e nenhuma capa é desenhada de novo');
  const alturas = await q.evaluate(() => [...document.querySelectorAll('.linha.espera')].map(c => Math.round(c.getBoundingClientRect().height))); ok(alturas.every(h => h <= 67), `com a capa, a linha não fica mais alta do que era (${alturas})`); ok(await q.evaluate(() => [...document.querySelectorAll('.linha:has(.mini)')].every(l => l.querySelector('.mini svg'))), 'quem não tem capa mostra o desenho na cor da sala');
  q.trabalhos = []; await ler(q); await q.waitForFunction(() => { const b = window.ESC.efeitos.estado().brilho; return b.salas.edicao.nivel === 0 && !b.luzes; }); ok(true, 'acabou o trabalho, ela apaga'); await q.close();
});

await parte('viagem', async () => {
  const q = await abrirPagina();
  for (const [width, height] of [[1440, 900], [1280, 720], [960, 800]]) {
    await q.setViewportSize({ width, height }); await q.waitForTimeout(500);
    const ruins = await q.evaluate(async () => { // every way there is, one at a time and quickly
      const E = window.ESC, salas = Object.keys(E.salas), V = E.salas.edicao.centro.constructor, ruins = [], px = E.view.zoom * innerHeight / 84;
      for (const de of salas) for (const para of salas) if (de !== para) { E.pacotes.aoMudar('t', de, para); for (let i = 0; i < 40; i++) { E.pacotes.tick(performance.now(), 0.095); const [v] = E.pacotes.estado(); if (!v) break; const [x, y] = E.toScreen(new V(...v.em)), b = document.querySelector('.do-chefe').getBoundingClientRect(); if (x + 2.4 * px > b.left && x - 2.4 * px < b.right && y + 4 * px > b.top && y - 4 * px < b.bottom) { ruins.push(`${de}-${para} em ${v.t.toFixed(2)}`); break; } } while (E.pacotes.estado().length) E.pacotes.tick(performance.now(), 1); }
      return ruins; }); ok(!ruins.length, `${width}x${height}: em nenhum dos 20 caminhos o cartão passa atrás do botão do chefe (${ruins})`);
  }
  await q.setViewportSize({ width: 1440, height: 900 }); const id = por('Vai mudar de sala', 'exportando'); await ler(q); await q.waitForTimeout(300); terminou(id, 'aprovacao-pacote', { postagem }); await ler(q);
  const v = await q.evaluate(() => window.ESC.pacotes.estado()); ok(v.length === 1 && v[0].de === 'edicao' && v[0].para === 'postagem', `o vídeo que mudou de sala viaja (${JSON.stringify(v.map(x => [x.de, x.para]))})`); await q.waitForTimeout(900); await foto(q, 'viagem'); const t = await q.evaluate(() => window.ESC.pacotes.estado()[0].t); await ler(q); ok((await q.evaluate(() => window.ESC.pacotes.estado())).length === 1 && await q.evaluate(() => window.ESC.pacotes.estado()[0].t) >= t, 'e uma leitura do estado não recomeça a viagem'); await q.close();
});

await parte('festa', async () => {
  const q = await abrirPagina(), id = por('Ficou pronto agora', 'exportando'), outro = por('Pronto com a janela aberta', 'exportando'); await ler(q); await ler(q); ok((await efeitos(q)).festa.soma === 0, 'ao abrir, nenhuma festa pelo que já estava pronto');
  terminou(id, 'aprovacao-pacote', { postagem }); await ler(q); await q.waitForSelector('.festa'); const texto = await q.innerText('.festa'); ok(/Vídeo pronto!\s*Ficou pronto agora/.test(texto) && await q.evaluate(() => window.ESC.salas.edicao.pose === 'cheer'), `vídeo exportado: a festa diz qual, e o robô pula (${texto.replace(/\s+/g, ' ')})`);
  ok(/Ficou pronto agora.*ficou pronto/.test(await q.innerText('#aviso')), 'com o aviso de sempre embaixo'); await q.waitForTimeout(700); await foto(q, 'festa'); await q.evaluate(() => document.querySelector('#ver-tema').click()); await ler(q); await q.waitForTimeout(200); await q.evaluate(() => document.querySelector('#ver-tema').click());
  const caixa = await q.evaluate(() => { const r = document.querySelector('.festa').getBoundingClientRect(), p = document.querySelector('#painel').getBoundingClientRect(), a = document.querySelector('#aviso').getBoundingClientRect(); return r.left >= 0 && r.right <= p.left && r.bottom <= innerHeight && r.bottom <= a.top; }); ok(caixa, 'inteira na tela, sem cobrir a coluna nem o aviso');
  await q.waitForSelector('.festa', { state: 'detached', timeout: 6000 }); const { festa } = await efeitos(q); ok(festa.soma === 1 && !festa.sala && await q.evaluate(() => window.ESC.salas.edicao.pose !== 'cheer'), 'uma festa só, e o robô volta ao que fazia');
  await q.reload(); await q.waitForFunction(() => !!window.ESC?.ultimoEstado); await ler(q); await q.waitForTimeout(400); ok((await efeitos(q)).festa.soma === 0 && !await q.locator('.festa').count(), 'recarregar não comemora de novo');
  await abrirNaSala(q, 'roteiro'); terminou(outro, 'aprovacao-pacote', { postagem }); await ler(q); await q.waitForSelector('#aviso:not([hidden])'); await q.waitForTimeout(300); ok(!await q.locator('.festa').count(), 'com uma janela aberta, só o aviso'); await fecharASala(q); await ler(q); await q.waitForTimeout(500); ok(!await q.locator('.festa').count(), 'e ela não aparece atrasada quando a janela fecha');
  await q.evaluate(() => { for (let i = 0; i < 3; i++) window.ESC.efeitos.festejar({ sala: 'postagem', frase: 'Post publicado!', nome: `Post ${i}` }); }); await q.waitForSelector('.festa'); ok(await q.locator('.festa').count() === 1 && (await efeitos(q)).festa.naFila === 2, 'várias de uma vez: uma por vez, em fila'); await abrirNaSala(q, 'roteiro'); await q.waitForSelector('.festa', { state: 'detached' }); ok((await efeitos(q)).festa.naFila === 0, 'abrir uma sala no meio acaba com elas'); await q.close();
});

await parte('memoria', async () => {
  const q = await abrirPagina(), rodada = async n => { await q.evaluate(async n => { const E = window.ESC, quadro = () => new Promise(requestAnimationFrame); for (let i = 0; i < n; i++) { E.pacotes.aoMudar('t', 'edicao', 'postagem'); E.pacotes.aoMudar('t', 'pesquisa', 'roteiro', { tipo: 'Carrossel' }); for (let j = 0; j < 4; j++) { E.pacotes.tick(performance.now(), 0.7); await quadro(); } while (E.pacotes.estado().length) E.pacotes.tick(performance.now(), 1); } }, n); };
  const conta = () => q.evaluate(() => { let n = 0; window.ESC.cena.traverse(() => n++); return { ...window.__gl, n, hud: document.querySelector('#hud').childElementCount }; });
  await rodada(2); await q.evaluate(() => window.ESC.efeitos.festejar({ sala: 'edicao', frase: 'Vídeo pronto!', nome: 'x' })); await q.waitForSelector('.festa'); await q.waitForSelector('.festa', { state: 'detached' }); await q.waitForTimeout(100); const antes = await conta();
  await rodada(25); for (let i = 0; i < 3; i++) { await q.evaluate(() => window.ESC.efeitos.festejar({ sala: 'edicao', frase: 'Vídeo pronto!', nome: 'x' })); await q.waitForSelector('.festa'); await q.waitForSelector('.festa', { state: 'detached' }); } await q.waitForTimeout(100); const depois = await conta(); ok(JSON.stringify(antes) === JSON.stringify(depois), `50 viagens e 3 festas depois, nada fica na placa de vídeo, na cena nem na página (${JSON.stringify(antes)} → ${JSON.stringify(depois)})`); await q.close();
});

await parte('calmo', async () => {
  const q = await abrirPagina({ reduz: true, trabalhos: [TRABALHO('j1', 'editando')] }); await q.waitForFunction(() => window.ESC.efeitos.estado().brilho.salas.edicao.nivel === 1); const { brilho } = await efeitos(q); ok(!brilho.salas.edicao.corre && brilho.luzes, 'quem pediu menos movimento vê a sala acesa, sem luz correndo');
  await q.waitForTimeout(1500); const fotos = () => q.evaluate(() => JSON.stringify([window.ESC.salas.edicao.tela.canvas.toDataURL(), ...Object.values(window.ESC.salas).map(s => { const u = s.robo.userData; return [s.robo.position.toArray(), s.robo.rotation.y, u.shL.rotation.x, u.shR.rotation.z, u.headG.rotation.x].flat().map(n => n.toFixed(3)); })])); const a = await fotos(); await q.waitForTimeout(1200); ok(a === await fotos(), 'os robôs e o monitor ficam parados');
  await q.evaluate(() => { window.ESC.pacotes.aoMudar('t', 'edicao', 'postagem'); window.ESC.efeitos.festejar({ sala: 'edicao', frase: 'Vídeo pronto!', nome: 'x' }); }); await q.waitForTimeout(300); ok(!(await q.evaluate(() => window.ESC.pacotes.estado())).length && !await q.locator('.festa').count(), 'sem viagem e sem festa'); await foto(q, 'calmo'); await q.close();
  const l = await abrirPagina({ trabalhos: [TRABALHO('j1', 'editando')] }); await l.evaluate(() => window.ESC.efeitos.forcarLeve(true)); await l.waitForFunction(() => window.ESC.efeitos.estado().brilho.salas.edicao.nivel === 1); const e = await efeitos(l); ok(e.leve && !e.brilho.luzes && !e.brilho.salas.edicao.corre && e.brilho.salas.edicao.nivel === 1, 'num computador que não acompanha, a sala continua acesa com menos efeitos');
  await l.evaluate(() => window.ESC.efeitos.festejar({ sala: 'edicao', frase: 'Vídeo pronto!', nome: 'x' })); await l.waitForSelector('.festa'); ok(true, 'e a festa ainda acontece, menor'); await l.close();
});

await parte('sons', async () => {
  const q = await abrirPagina(), id = por('Toca quando pronto', 'exportando'), notas = () => q.evaluate(() => window.__notas), botao = () => q.innerText('#ver-som'); await ler(q); ok(await botao() === 'Ligar os sons', 'os sons começam desligados');
  terminou(id, 'aprovacao-pacote', { postagem }); await ler(q); await q.waitForTimeout(300); ok(await notas() === 0, 'desligados, nada toca'); await q.click('#ver-som'); await q.waitForFunction(() => window.__notas === 4); ok(await botao() === 'Desligar os sons', 'ligar toca uma amostra, e o botão oferece desligar');
  await q.waitForFunction(async () => (await (await fetch('/api/estado')).json()).inicio.som === true); await q.waitForTimeout(1300); por('Passou a esperar', 'aprovacao-roteiro', { roteiro }); await ler(q); ok(await notas() === 6, 'algo passou a esperar: o som de espera'); await ler(q); await q.waitForTimeout(1300); await ler(q); ok(await notas() === 6, 'uma vez só');
  await q.reload(); await q.waitForFunction(() => !!window.ESC?.ultimoEstado); ok(await botao() === 'Desligar os sons' && await notas() === 0, 'recarregar mantém a escolha e não toca nada'); await q.click('#ver-som'); await q.waitForFunction(async () => (await (await fetch('/api/estado')).json()).inicio.som === false); ok(await botao() === 'Ligar os sons', 'e desliga'); await q.close();
});

await parte('numeros', async () => {
  const q = await abrirPagina(), P = '#sec-analise .placar b'; await q.evaluate(() => { window.__visto = []; new MutationObserver(() => { const b = document.querySelector('#sec-analise .placar b.contando'); if (b) window.__visto.push(b.dataset.mostra); }).observe(document.querySelector('#sec-analise'), { childList: true, subtree: true, attributes: true, attributeFilter: ['data-mostra'] }); });
  await abrirNaSala(q, 'analise', melhor); ok(await q.innerText(P) === '3.200', 'o texto é o número de verdade desde o começo'); await q.waitForFunction(p => window.__visto.length && !document.querySelector(p).matches('.contando'), P); const vistos = (await q.evaluate(() => window.__visto)).map(n => +n.replace('.', '')); ok(vistos.length > 5 && vistos[0] < 1000 && vistos.every((n, i) => !i || n >= vistos[i - 1]), `os números sobem até o que são (${vistos.length} passos)`);
  const faixa = await q.innerText('#sec-analise .foi-bem'); ok(/^3,2x\s*acima da média dos seus posts\s*Média de 1\.000 visualizações nos 3 vídeos de antes, também com 48 horas$/.test(faixa), `a faixa com a conta de verdade (${faixa.replace(/\s+/g, ' ')})`); ok(await q.locator('#sec-analise .placar svg').count() === 2 && await q.locator('#sec-analise .seta-da-media.sobe').count() === 2, 'com gráfico e seta em cada número que tem histórico'); await foto(q, 'numeros');
  await q.evaluate(() => { window.__visto = []; }); await ler(q); await ler(q); await q.waitForTimeout(300); ok(!(await q.evaluate(() => window.__visto)).length, 'uma leitura do estado não conta de novo');
  await abrirNaSala(q, 'analise', 'antes-02'); await q.waitForTimeout(1000); ok(!await q.locator('#sec-analise .foi-bem').count() && !await q.locator('#sec-analise .placar svg').count() && await q.innerText(P) === '1.200', 'sem três posts antes dele: só os números, sem faixa, gráfico nem seta'); await q.close();
});
await terminar();
