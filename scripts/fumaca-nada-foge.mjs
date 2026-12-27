// Smoke test of what may not run away from the hand: the scroll, while the page is drawn again by itself, and the button under the second click
// of a double click. Also what the column says about a room that works without a video, and the page left open during an update.
// The carousel, the ideas and the lessons are put on the disk. Fake Claude, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { escreverPNG } from '../lib/png.mjs';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { abrir, abrirNaSala, clicarNoEstilo, estiloPronto, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('foge'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
const contexto = JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao: 'vertical', duracao: 60 }], formatos: ['reels-com-broll'], estilosVisuais: [], preferencias: null });
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_CONTEXTO: contexto });
const { app, page, novaPagina, ok, ate, url, terminar } = await abrir({ dados, viewport: { width: 1280, height: 720 } });
app.carrosseis.renderizar = app.desenhista.runners.renderizar = renderFalso();
const { store, escolhas, postagem, leitura, por } = fichasDeTeste(app, dados, MP4, contexto), { captar, chamar, PRESSAS, clicarDuasVezes, doisCliques, caixa, visivel } = ferramentas({ nome: 'foge', store, ok, ate, url });
let buscar = null; app.pesquisador.runners.ideias = () => new Promise(r => { buscar = () => r({ ideias: [], aviso: null }); });

// ---- on the disk ----
const palavras = 'comece sempre com um número que surpreende e mostre logo o resultado antes de explicar o passo a passo inteiro '.repeat(4);
const licoes = [60, 100, 130, 190, 260].map(n => por(`Lição ${n}`, 'concluido', { postagem, analise: { proxima: null, leituras: [leitura('48h', { aprendizado: palavras.slice(0, n), decisao: null })] } }));
const mudada = por('Lição pra mudar', 'concluido', { postagem, analise: { proxima: null, leituras: [leitura('48h', { aprendizado: 'Mostre o resultado antes.', decisao: null })] } });
const legenda = por('Legenda pra mudar', 'aprovacao-pacote', { postagem }), galeria = por('Gravação um', 'escolhas-edicao'), previa = por('Pra aprovar', 'aprovacao-video', {}, { previa: true });
for (let i = 0; i < 8; i++) fs.writeFileSync(path.join(store.pasta(por(`Pronto ${i}`, 'concluido')), 'edit', 'escolhas.json'), JSON.stringify({ ...escolhas, respostas: { ...escolhas.respostas, musica: `m${i}` } }));
const banco = app.pesquisador.banco; banco.salvarPastas([...banco.pastas(), { nome: 'Bastidores', sobre: '' }, { nome: 'Escrever', sobre: '' }]);
const [vendas, bastidores, escrever] = banco.pastas().map(p => p.id), ideias = (pastaId, ...titulos) => banco.entregar(banco.criarPedido({ tipo: 'ideias', pastaId, texto: 'x' }).id, titulos.map(titulo => ({ pastaId, titulo, abertura: 'Você ainda faz isso?', porQueDeuCerto: 'Erro comum.', porQueServe: 'O público vive isso.', referencia: null })));
ideias(vendas, 'Uma', 'Duas', 'Três', 'Quatro'); ideias(bastidores, ...Array.from({ length: 9 }, (_, i) => `Bastidor ${i + 1}`)); ideias(escrever, 'Primeira ideia', 'Segunda ideia', 'Terceira ideia'); // each part in a folder of its own: who sees the ideas first changes what the window says
{ const arq = path.join(dados, 'foto.png'); fs.writeFileSync(arq, escreverPNG(400, 500, () => [250, 250, 250])); for (const n of ['a', 'b', 'c']) await fetch(`${url}api/fotos`, { method: 'POST', headers: { 'x-oficina': '1', 'content-type': 'application/octet-stream', 'x-nome-arquivo': `${n}.png` }, body: fs.readFileSync(arq) }); }
await chamar('api/marca', { cores: ['#111111', '#222222', '#333333'], fonte: null }); await chamar('api/videos/pronto-7/salvar-estilo', { nome: 'Meu jeito' });

// ---- the pages ----
const entrar = async p => { await p.goto(url); await p.waitForFunction(() => window.ESC?.ultimoEstado); await p.evaluate(() => { window.ESC.cena.visible = false; }); };
// Where something is, where its column is and how far it was scrolled. `s`: a selector; without it, what has the focus.
const onde = (p, s = null) => p.evaluate(x => { const c = x ? [...document.querySelectorAll(x)].find(e => e.checkVisibility()) : document.activeElement; let r = c?.parentElement; while (r && !/auto|scroll/.test(getComputedStyle(r).overflowY)) r = r.parentElement; if (!r) return { nada: c?.tagName };
  const a = c.getBoundingClientRect(), k = r.getBoundingClientRect(); return { y: Math.round(a.top), topo: Math.round(r.scrollTop), vista: a.top >= k.top - 1 && a.bottom <= k.bottom + 1 }; }, s);
const parado = (a, b) => Math.abs(a.y - b.y) <= 2, dito = (a, b) => `(${JSON.stringify(a)} e ${JSON.stringify(b)})`;
const rolar = (p, s, topo) => p.evaluate(([x, t]) => { [...document.querySelectorAll(x)].find(e => e.checkVisibility()).scrollTop = t; }, [s, topo]), semFoco = p => p.evaluate(() => document.activeElement.blur());
const PEDIDO = '#sec-pesquisa .lado-detalhe .pedido', BASTIDOR = '#sec-pesquisa .lado-detalhe';

const PARTES = {
  // The slides take a moment to come: everything that is above the captions arrives with them.
  async slides(p, slides) {
    const abrirDevagar = async antes => { let soltar; const espera = new Promise(r => { soltar = r; }); await p.route(`**/api/carrosseis/${slides}`, async x => { await espera; await x.continue(); }); await entrar(p); await p.click(`#lista [data-item="${slides}"]`); await p.waitForSelector('#sec-postagem [data-acao="recusar-carrossel"]'); await p.waitForTimeout(400);
      await antes(); soltar(); await p.waitForSelector('#sec-postagem .campo-do-slide'); await p.waitForTimeout(400); await p.unroute(`**/api/carrosseis/${slides}`); };
    let a; const R = '#sec-postagem [data-acao="recusar-carrossel"]';
    await abrirDevagar(async () => { await p.focus('#sec-postagem [data-modificar]'); for (let i = 0; i < 8 && !await p.evaluate(s => document.activeElement.matches(s), R); i++) await p.keyboard.press('Tab'); a = await onde(p); });
    { const b = await onde(p); ok(await p.evaluate(s => document.activeElement.matches(s), R) && a.vista && b.vista && parado(a, b), `os slides chegam acima do botão com o foco: ele fica no lugar ${dito(a, b)}`); await captar(p, 'slides'); }
    // Read with the mouse, the focus on nothing: what is being read stays.
    await abrirDevagar(async () => { await semFoco(p); await p.hover(R); await rolar(p, '#sec-postagem .rolagem', 1e6); await p.waitForTimeout(100); a = await onde(p, R); });
    { const b = await onde(p, R); ok(a.topo > 0 && parado(a, b), `os slides chegam acima de quem lê com o mouse, sem foco: o que se lê fica no lugar ${dito(a, b)}`); }
    // The focus was left behind, out of sight: it does not pull the page.
    await abrirDevagar(async () => { await p.focus(R); await rolar(p, '#sec-postagem .rolagem', 0); await p.setViewportSize({ width: 1280, height: 480 }); await p.waitForTimeout(200); a = await onde(p, R); });
    { const b = await onde(p, R); ok(!a.vista && a.topo === 0 && b.topo === 0, `o foco ficou lá embaixo, fora da vista, e a pessoa está no começo: a página não vai atrás dele ${dito(a, b)}`); } await p.setViewportSize({ width: 1280, height: 720 });
  },
  // The two sides of the carousel share one scroll: what stays is what is under the mouse.
  async lados(p, slides) {
    let esquerda = false, direita = false, giro = 0; const mudar = async f => { f(); giro++; await p.waitForTimeout(3300); };
    await p.route(`**/api/carrosseis/${slides}`, async x => { try { const j = await (await x.fetch()).json(); if (esquerda) j.slides[0].avisos = [{ motivo: 'O título ficou comprido demais pra este slide. Encurte o texto ou troque o estilo, senão a letra sai pequena.' }]; j.recado = direita ? 'As fotos novas entraram em dois slides e o texto foi ajustado pra caber.' : null; await x.fulfill({ json: j }); } catch { await x.abort().catch(() => {}); } });
    await p.route('**/api/estado', async x => { try { const j = await (await x.fetch()).json(), v = j.videos.find(y => y.id === slides); if (v) v.imagens = { ...v.imagens, giro }; await x.fulfill({ json: j }); } catch { await x.abort().catch(() => {}); } });
    await entrar(p); await p.click(`#lista [data-item="${slides}"]`); await p.waitForSelector('#sec-postagem .campo-do-slide'); await p.waitForTimeout(1800); await semFoco(p);
    const TEXTO = '#sec-postagem .campo-do-slide:last-of-type textarea', TIRA = '#sec-postagem .tira', LADO = { direita: '#sec-postagem [data-parte="texto"]', esquerda: '#sec-postagem [data-parte="midia"]' }, em = async qual => { const c = await caixa(p, LADO[qual]); await p.mouse.move(c.x + c.width / 2, 400); await p.waitForTimeout(150); };
    await em('direita'); await p.mouse.wheel(0, 180); await p.waitForTimeout(400); let a = await onde(p, TEXTO), b;
    await mudar(() => { esquerda = true; }); b = await onde(p, TEXTO); ok(await visivel(p, '#sec-postagem .aviso-do-slide') && a.topo > 0 && parado(a, b), `lendo os textos, um aviso aparece no slide: o texto fica no lugar ${dito(a, b)}`);
    a = b; await mudar(() => { direita = true; }); b = await onde(p, TEXTO); ok(await visivel(p, '#sec-postagem .aviso-sala') && parado(a, b), `um recado aparece em cima dos textos: também ${dito(a, b)}`);
    // The mouse on what is about to go away: the rest of that side stays.
    await rolar(p, '#sec-postagem .rolagem', 60); const r = await caixa(p, '#sec-postagem .aviso-sala'); await p.mouse.move(r.x + 40, r.y + r.height - 6); await p.waitForTimeout(150); a = await onde(p, TEXTO); await mudar(() => { direita = false; }); b = await onde(p, TEXTO); ok(a.topo > 0 && b.topo > 0 && parado(a, b), `o recado some debaixo do mouse: os textos ficam ${dito(a, b)}`);
    await em('esquerda'); a = await onde(p, TIRA); await mudar(() => { direita = true; }); b = await onde(p, TIRA); ok(parado(a, b), `com o mouse nos slides, são eles que ficam ${dito(a, b)}`);
  },
  async leitura(p) {
    // The gallery, scrolled to the end, and another recording gets ready.
    await entrar(p); await abrirNaSala(p, 'edicao', galeria); await p.waitForFunction(() => document.querySelectorAll('#sec-edicao .lado-detalhe .estilo').length >= 8); await p.waitForTimeout(1600);
    await p.focus('#sec-edicao [data-acao="cancelar-edicao"]'); await p.keyboard.press('Tab'); await p.waitForTimeout(200); let a = await onde(p); por('Gravação dois', 'escolhas-edicao'); await p.waitForFunction(() => /nos 2 vídeos/.test(document.querySelector('#sec-edicao .lado-detalhe').innerText)); await p.waitForTimeout(300);
    let b = await onde(p); ok(a.topo > 0 && a.vista && b.vista && parado(a, b), `galeria rolada, outra gravação fica pronta: o botão com o foco continua à vista ${dito(a, b)}`);
    // The brand and the photos, with the mouse and no style yet: the main button is in the bar.
    await p.route('**/api/estilos-de-carrossel', async x => { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, estilos: [] } }); }); await entrar(p);
    await abrirNaSala(p, 'edicao', 'carrossel'); const foto = '#sec-edicao .grade-de-fotos button', fonte = p.locator('#sec-edicao .fonte').last(); await p.waitForSelector(foto); await p.waitForTimeout(600); await fonte.scrollIntoViewIfNeeded(); await p.waitForTimeout(100);
    a = await onde(p, '#sec-edicao .fontes'); await fonte.click(); await p.waitForTimeout(1900); b = await onde(p, '#sec-edicao .fontes'); ok(a.topo > 0 && parado(a, b), `escolher uma fonte não rola a página ${dito(a, b)}`);
    await p.locator(foto).first().scrollIntoViewIfNeeded(); await p.waitForTimeout(100); a = await onde(p, foto); await p.click(foto); await p.waitForSelector('.foto-aberta textarea'); await p.waitForTimeout(300); b = await onde(p, foto); ok(a.topo > 0 && parado(a, b), `clicar numa foto não rola a página ${dito(a, b)}`);
    // A piece above goes away, and comes, for who reads the ideas with the focus on nothing.
    const quebrado = banco.criarPedido({ tipo: 'ideias', pastaId: bastidores, texto: 'pesquisa quebrada' }); banco.mudarPedido(quebrado.id, { estado: 'erro', erro: 'A internet caiu.' });
    await abrirNaSala(p, 'pesquisa', `pasta:${bastidores}`); await p.waitForSelector(PEDIDO); await semFoco(p); const alvo = `${BASTIDOR} .ideia:has-text("Bastidor 8") h3`, meio = async () => { const c = p.locator(alvo); await c.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(150); }, ver = async () => { const c = await p.locator(alvo).boundingBox(); return { y: Math.round(c.y), topo: await p.evaluate(s => Math.round(document.querySelector(s).scrollTop), BASTIDOR) }; };
    await meio(); a = await ver(); banco.tirarPedido(quebrado.id); await p.waitForSelector(PEDIDO, { state: 'detached' }); await p.waitForTimeout(250); b = await ver(); ok(a.topo > 0 && b.topo < a.topo && parado(a, b), `um pedaço acima some: o que se lê fica no lugar ${dito(a, b)}`);
    const outro = banco.criarPedido({ tipo: 'ideias', pastaId: bastidores, texto: 'outra pesquisa quebrada' }); banco.mudarPedido(outro.id, { estado: 'erro', erro: 'A internet caiu.' }); await p.waitForSelector(PEDIDO); await p.waitForTimeout(250); a = b; b = await ver(); ok(b.topo > a.topo && parado(a, b), `um pedaço chega acima: também ${dito(a, b)}`);
    // The person is scrolling at that very moment: they get as far as they asked for, and no further.
    { const c = await caixa(p, BASTIDOR); await p.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await rolar(p, BASTIDOR, 260); await p.waitForTimeout(200); a = await ver(); await p.mouse.wheel(0, 200); banco.tirarPedido(outro.id); await p.evaluate(() => window.ESC.lerEstado()); await p.waitForSelector(PEDIDO, { state: 'detached' }); await p.waitForTimeout(700); b = await ver();
      ok(Math.abs(a.y - 200 - b.y) <= 3, `rolando na hora em que muda: a página anda só o que a pessoa pediu ${dito(a, b)}`); }
    // At the beginning there is nothing to hold: what is new shows up on top.
    await rolar(p, BASTIDOR, 0); const mais = banco.criarPedido({ tipo: 'ideias', pastaId: bastidores, texto: 'mais uma quebrada' }); banco.mudarPedido(mais.id, { estado: 'erro', erro: 'A internet caiu.' }); await p.waitForSelector(PEDIDO); await p.waitForTimeout(250); b = await ver(); ok(b.topo === 0, `no começo da página, ela continua no começo (${b.topo})`); banco.tirarPedido(mais.id);
  },
  // A double click only decides what was under the mouse when it began.
  async cliques(p) {
    await entrar(p);
    for (const id of licoes) { await abrirNaSala(p, 'analise', id); await p.waitForTimeout(650); await clicarDuasVezes(p, '#sec-analise .aprendizado [data-modificar]', 180); await p.waitForTimeout(400); const d = store.carregar(id).analise.leituras[0].decisao; ok(d === null && await visivel(p, '#sec-analise [data-rascunho^="aprendizado-"]'), `dois cliques em Modificar, ${store.carregar(id).tema}: só abre o campo (decisão: ${d})`); }
    await p.waitForTimeout(650); await p.click('#sec-analise [data-desistir]'); ok(await visivel(p, '#sec-analise .aprendizado [data-modificar]'), 'e o clique seguinte, com calma, vale');
    const recusadas = () => banco.ler().ideias.filter(i => i.status === 'recusada').map(i => i.titulo).join(), R = '#sec-pesquisa .ideias [data-ideia="recusar"]';
    await abrirNaSala(p, 'pesquisa', `pasta:${vendas}`); await p.waitForTimeout(650); await clicarDuasVezes(p, R, 220); await p.waitForTimeout(600); ok(recusadas() === 'Uma', `dois cliques em Recusar recusam uma ideia só (${recusadas()})`);
    await p.click(R); await p.waitForTimeout(500); ok(recusadas() === 'Uma,Duas', `e o clique seguinte recusa a outra (${recusadas()})`);
    // With the wheel in between, the other one was brought under the mouse on purpose.
    { await p.setViewportSize({ width: 1280, height: 480 }); await abrirNaSala(p, 'analise', licoes[0]); await p.waitForTimeout(650); const L = '#sec-analise .lado-lista', f = p.locator(`${L} .pasta`); await rolar(p, L, 0); const a = await f.nth(0).boundingBox(), b = await f.nth(1).boundingBox(), nome = await f.nth(1).locator('b').innerText();
      await doisCliques(p, a.x + 60, a.y + a.height / 2, 300, async () => { await p.mouse.wheel(0, Math.round(b.y - a.y)); await p.waitForTimeout(150); }); await p.waitForTimeout(400); ok(await p.innerText('#sec-analise .nome-pasta') === nome, `clicar, rolar e clicar em outro item da lista vale (${await p.innerText('#sec-analise .nome-pasta')})`); await p.setViewportSize({ width: 1280, height: 720 }); await abrirNaSala(p, 'pesquisa', `pasta:${vendas}`); }
    // A window that closes under the first click: the second one is not for the card that was behind it.
    { const c = await caixa(p, '#sec-pesquisa .ideias .ideia:nth-child(2) [data-ideia="aprovar"]'), x = c.x + c.width / 2, y = c.y + c.height / 2, antes = store.listar().length; await p.click('#sec-pesquisa .ideias [data-ideia="carrossel"]'); await p.waitForSelector('#pedir-carrossel.aberta'); await p.evaluate(([l, t]) => { document.querySelector('#pedir-carrossel [data-cancelar]').style.cssText = `position: fixed; left: ${l - 40}px; top: ${t - 15}px; width: 80px; height: 30px; z-index: 9`; }, [x, y]); await p.waitForTimeout(650);
      await doisCliques(p, x, y, 200); await p.waitForTimeout(600); ok(!await visivel(p, '#pedir-carrossel') && store.listar().length === antes, 'uma janela fecha em cima das ideias: o segundo clique não faz o vídeo da ideia de trás'); }
    // What is meant to be clicked fast goes on answering every click.
    const E = '#sec-edicao', qual = () => p.innerText(`${E} .ideia .de`), rapido = async (s, vezes) => { const c = await caixa(p, s); for (let i = 0; i < vezes; i++) { await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2); await p.waitForTimeout(70); } };
    await abrirNaSala(p, 'edicao', 'carrossel'); await p.click(`${E} .lado-detalhe [data-pasta^="carrossel:"]`); await p.waitForSelector(`${E} .slide-exemplo`); await p.waitForTimeout(650);
    await rapido(`${E} [data-foco="seta1"]`, 5); ok(await qual() === '6 de 8', `cinco cliques seguidos na seta andam cinco (${await qual()})`); await rapido(`${E} [data-foco="seta-1"]`, 2); ok(await qual() === '4 de 8', `e dois na outra voltam dois (${await qual()})`);
    for (const n of ['numero-lista', 'numero-capa']) if (!await p.locator(`${E} [data-foco="${n}"]`).count()) ok(false, `não achei ${n}`); await p.locator(`${E} .numeros-ideias button`).nth(6).click(); await p.locator(`${E} .numeros-ideias button`).nth(2).click(); await p.locator(`${E} .numeros-ideias button`).nth(4).click(); ok(await qual() === '5 de 8', `os números respondem um atrás do outro (${await qual()})`);
    // The next colour takes the place of the one that was taken away, and its × too.
    const cores = async () => (await (await fetch(`${url}api/marca`)).json()).cores.join(), X = `${E} [data-tirar-cor="0"]`; await abrirNaSala(p, 'edicao', 'carrossel'); if (await visivel(p, `${E} .voltar.dentro`)) await p.click(`${E} .voltar.dentro`); await p.waitForSelector(`${E} [data-tirar-cor="2"]`); await p.waitForTimeout(650);
    await clicarDuasVezes(p, X, 300); await p.waitForTimeout(900); ok(await cores() === '#222222,#333333', `dois cliques no × de uma cor tiram uma só (${await cores()})`); await p.click(X); await p.waitForTimeout(600); ok(await cores() === '#333333', `e o clique seguinte tira a outra (${await cores()})`);
    // The new list takes a moment: what is on the screen meanwhile is already what the × takes away.
    { await chamar('api/marca', { cores: ['#111111', '#222222', '#333333', '#444444'], fonte: null }); await entrar(p); await abrirNaSala(p, 'edicao', 'carrossel'); const x = i => `${E} [data-tirar-cor="${i}"]`; await p.waitForSelector(x(3)); await p.waitForTimeout(650); await p.locator(x(3)).scrollIntoViewIfNeeded(); const lista = '**/api/estilos-de-carrossel'; await p.route(lista, async r => { await new Promise(k => setTimeout(k, 600)); await r.continue().catch(() => {}); });
      await p.click(x(0)); await p.waitForTimeout(300); const linha = await p.locator(`${E} [data-cor-texto]`).evaluateAll(l => l.findIndex(c => c.value === '#333333')); await p.click(x(linha)); await p.waitForTimeout(1800); ok(await cores() === '#222222,#444444', `com a lista demorando, o × tira a cor da linha em que está (${await cores()})`); await p.unroute(lista); }
    // Twice the same Enter: the one that approved is gone, and so is the one that opened the window.
    await abrirNaSala(p, 'edicao', previa); await p.focus(`${E} [data-acao="previa"]`); await p.keyboard.press('Enter'); await p.waitForSelector('#previa.aberta'); await p.focus('#previa-dados [data-acao="aprovar"]'); await p.keyboard.press('Enter'); await p.waitForSelector('#previa.aberta', { state: 'detached' }); await p.waitForTimeout(150); const f = await p.evaluate(() => document.activeElement.className || document.activeElement.tagName); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => document.querySelector('#sala.aberta')?.dataset.sala) === 'edicao', `Enter de novo depois de Aprovar e exportar: a sala continua a mesma (foco em ${f})`); ok(await p.evaluate(() => document.querySelector('#sala').contains(document.activeElement)), 'e o teclado continua dentro dela');
  },
  // A button that opens a field, clicked twice: what she types next is all in the field, and presses nothing. And it is still there after the page is loaded again.
  async escrever(p) {
    const P = '#sec-pesquisa', IDEIA = `${P} .ideias .ideia:nth-child(3)`, FRASE = 'não quero falar disso', valor = s => p.inputValue(s), escolhido = () => p.evaluate(() => getSelection().toString()), recarregar = async () => { await p.reload(); await p.waitForFunction(() => window.ESC?.ultimoEstado); await p.evaluate(() => { window.ESC.cena.visible = false; }); };
    const CAMPOS = [['Tenho uma ideia', '#tenho-ideia', '#ideia-tema', '#ideia-cancelar', () => fecharASala(p)], ['Modificar, na ideia', `${IDEIA} [data-ideia="modificar"]`, `${IDEIA} textarea`, `${IDEIA} [data-ideia="cancelar-mudanca"]`, () => abrirNaSala(p, 'pesquisa', `pasta:${escrever}`)],
      ['Modificar, na legenda', '#sec-postagem [data-modificar]', '#sec-postagem .mudanca textarea', '#sec-postagem [data-desistir]', () => abrirNaSala(p, 'postagem', legenda)]];
    await entrar(p); for (const [nome, botao, campo, sair, chegar] of CAMPOS) {
      await chegar(); await p.waitForSelector(botao); await p.locator(botao).first().scrollIntoViewIfNeeded(); const ruins = [];
      for (const ms of PRESSAS) { await p.waitForTimeout(650); await clicarDuasVezes(p, botao, ms); await p.keyboard.type(FRASE); const v = await p.locator(campo).count() ? await valor(campo) : null, s = await escolhido(); if (v !== FRASE || s) ruins.push(`${ms} ms: ${v}${s && `, com “${s.slice(0, 20)}” escolhido`}`); if (v === null) continue; await p.fill(campo, ''); await p.click(sair); }
      ok(!ruins.length, `${nome}, com dois cliques: tudo que ela digita fica no campo (${ruins})`);
    }
    // Two clicks still choose a word where she writes.
    await fecharASala(p); await p.waitForTimeout(650); await p.click('#tenho-ideia'); await p.fill('#ideia-tema', 'palavra'); await p.waitForTimeout(650); await p.locator('#ideia-tema').dblclick({ position: { x: 30, y: 20 } }); await p.keyboard.type('outra'); ok(await valor('#ideia-tema') === 'outra', `dois cliques numa palavra do campo escolhem ela (${await valor('#ideia-tema')})`);
    // Loaded again, by an update or by F5.
    await p.fill('#ideia-tema', 'ideia pela metade'); await p.click('#ideia-cancelar'); await abrirNaSala(p, 'pesquisa', `pasta:${escrever}`); await p.fill('#busca-nova', 'pesquisa pela metade'); await p.waitForTimeout(650); await p.click(`${IDEIA} [data-ideia="modificar"]`); await p.keyboard.type('mudança pela metade');
    await recarregar(); await abrirNaSala(p, 'pesquisa', `pasta:${escrever}`); ok(await valor('#busca-nova') === 'pesquisa pela metade', 'recarregar a página não apaga a Pesquisa nova'); await p.click(`${IDEIA} [data-ideia="modificar"]`); ok(await valor(`${IDEIA} textarea`) === 'mudança pela metade', 'nem o que mudar na ideia'); await p.fill(`${IDEIA} textarea`, ''); await p.click(`${IDEIA} [data-ideia="cancelar-mudanca"]`);
    await fecharASala(p); await p.click('#tenho-ideia'); ok(await valor('#ideia-tema') === 'ideia pela metade', 'nem Tenho uma ideia'); await p.click('#ideia-enviar'); await p.waitForSelector('#sec-pesquisa', { state: 'visible' }); await recarregar(); await p.click('#tenho-ideia'); ok(await valor('#ideia-tema') === '', 'enviado, sai'); await p.keyboard.press('Escape');
    // Neither the address of the way back of a login (it has its code) nor the profile is ever left in the browser. The login is only said by the state: nothing goes to Zernio.
    await p.click('.do-chefe'); await p.waitForSelector('#cerebro.aberta [name="quem"]', { state: 'attached' }); await p.click('#cerebro [data-bloco="1"]'); await p.fill('#cerebro [name="quem"]', 'segredo do perfil'); p.once('dialog', d => d.accept()); await p.route('**/api/estado', async x => { const j = await (await x.fetch()).json(); j.loginDoZernio = { id: 'l1', situacao: 'esperando', endereco: 'http://127.0.0.1:9/', erro: null, naoEsta: null }; await x.fulfill({ json: j }); }); await p.click('#cerebro [data-aba="conexoes"]'); await p.click('#con-zernio details summary'); await p.fill('#con-zernio details input', 'http://127.0.0.1/zernio/volta?code=segredo-do-login');
    ok(!(await p.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }]))).includes('segredo'), 'o endereço do login e o perfil não ficam guardados no navegador'); await p.unroute('**/api/estado'); await p.keyboard.press('Escape');
    // A browser that keeps nothing.
    await p.addInitScript(() => Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('negado', 'SecurityError'); } })); await recarregar(); await p.click('#tenho-ideia'); await p.fill('#ideia-tema', 'sem guardar'); await p.click('#ideia-cancelar'); await p.click('#tenho-ideia'); ok(await valor('#ideia-tema') === 'sem guardar', 'sem poder guardar, a página funciona igual'); await p.fill('#ideia-tema', '');
  },
  // Any text to read can be chosen by words, or whole: only what began on a button, or is one now, does not turn blue.
  async palavras(p) {
    await entrar(p); const vezes = async (s, n) => { await p.waitForTimeout(650); await p.locator(s).first().scrollIntoViewIfNeeded(); await p.evaluate(() => getSelection().removeAllRanges()); await p.locator(s).first().click({ clickCount: n, position: { x: 8, y: 10 } }); return (await p.evaluate(() => getSelection().toString())).trim(); };
    const escolhe = async (s, onde) => { const duas = await vezes(s, 2), tres = await vezes(s, 3); ok(/^\S+$/.test(duas) && tres.length > duas.length && tres.includes(duas), `${onde}: dois cliques escolhem a palavra, e três o texto (${duas} | ${tres.slice(0, 30)})`); };
    await abrirNaSala(p, 'postagem', legenda); await escolhe('#sec-postagem .texto-post', 'a legenda, na Postagem');
    await abrirNaSala(p, 'pesquisa', `pasta:${escrever}`); for (const [s, onde] of [['h3', 'o título de uma ideia'], ['dd', 'o texto dela']]) await escolhe(`#sec-pesquisa .ideias .ideia ${s}`, onde); await fecharASala(p);
    await p.click('[data-acao-lista="historico"]'); await p.click(`#hist-lista [data-ver="${licoes[0]}"]`); for (const [s, onde] of [['h2', 'o título, em Prontos'], ['.legenda', 'a legenda, em Prontos']]) await escolhe(`#hist-dados ${s}`, onde); await p.keyboard.press('Escape');
    await p.click('#ver-duvidas'); await p.click('#duvidas summary'); await escolhe('#duvidas details[open] p', 'a resposta de uma dúvida'); await p.keyboard.press('Escape');
  },
  // A field that opens already filled, by the page and not by her: saved, given up or closed as it was, it does not hold the page of an updated Oficina.
  async preenchidos(p) {
    let versao = null, vezes = 0, n = 0; p.on('load', () => vezes++); await p.route('**/api/estado', async x => { try { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, versao: versao || j.versao } }); } catch { await x.abort().catch(() => {}); } });
    let nome = 'Meu jeito'; const J = '#ver-estilo', E = '#sec-edicao', A = '#sec-analise', atualizar = async onde => { const era = vezes; versao = `v${++n}`; for (let i = 0; i < 50 && vezes === era; i++) await p.waitForTimeout(100); ok(vezes === era + 1, `${onde}: a página recarrega sozinha`); if (vezes === era) await p.reload(); await p.evaluate(() => sessionStorage.clear()); await p.reload(); await p.waitForFunction(() => window.ESC?.ultimoEstado); await p.evaluate(() => { window.ESC.cena.visible = false; }); await p.waitForTimeout(300); };
    const abre = () => clicarNoEstilo(p, `${J} [data-ve="mudar"]`, `${J} .mudanca input`), desiste = () => clicarNoEstilo(p, `${J} [data-ve="desistir"]`, `${J} [data-ve="mudar"]`);
    const mudar = async () => { await abrirNaSala(p, 'edicao', 'estilos'); await p.waitForTimeout(700); await clicarNoEstilo(p, `${E} .lado-detalhe .estilo:has(b:text-is("${nome}"))`); await abre(); };
    const fechar = async () => { await p.keyboard.press('Escape'); await p.waitForSelector(`${J}.aberta`, { state: 'detached' }); await fecharASala(p); };
    await entrar(p); await mudar(); await desiste(); await fechar(); await atualizar('estilo, Mudar nome e regras e Cancelar');
    await mudar(); await p.fill(`${J} .mudanca input`, 'Outro nome'); await clicarNoEstilo(p, `${J} [data-ve="salvar"]`, `${J} [data-ve="mudar"]`); await p.waitForSelector(`${J}-titulo:text-is("Outro nome")`); await p.waitForSelector(`${J} .mudanca`, { state: 'detached' }); nome = 'Outro nome'; await fechar(); await atualizar('estilo, salvo');
    await mudar(); await fechar(); await atualizar('estilo, fechado sem mudar nada');
    await mudar(); await p.fill(`${J} .mudanca input`, 'Escrito e fechado'); await fechar(); { const era = vezes; versao = `v${++n}`; await ate(p.waitForSelector('#aviso:has-text("A Oficina foi atualizada")', { timeout: 6000 }), 'com um nome escrito e a janela fechada, ela pede'); ok(vezes === era, 'e não recarrega'); }
    await p.reload(); await p.waitForFunction(() => window.ESC?.ultimoEstado); await mudar(); ok(await p.inputValue(`${J} .mudanca input`) === 'Escrito e fechado', 'recarregada, o que ela escreveu volta pro campo'); await desiste(); await abre(); ok(await p.inputValue(`${J} .mudanca input`) === 'Outro nome', 'e Cancelar apaga: abre de novo com o nome guardado'); await desiste(); await fechar();
    const licao = async () => { await abrirNaSala(p, 'analise', mudada); await p.waitForTimeout(700); await p.click(`${A} .aprendizado [data-modificar]`); await p.waitForSelector(`${A} .aprendizado textarea`); };
    await licao(); await p.click(`${A} [data-desistir]`); await fecharASala(p); await atualizar('aprendizado, Modificar e Cancelar'); await licao(); await fecharASala(p); await atualizar('aprendizado, fechado sem mudar nada');
    await licao(); await p.fill(`${A} .aprendizado textarea`, 'mexido'); await p.click(`${A} [data-desistir]`); await p.waitForTimeout(650); await p.click(`${A} .aprendizado [data-modificar]`); ok(await p.inputValue(`${A} .aprendizado textarea`) === 'Mostre o resultado antes.', 'Cancelar apaga o que ela mudou no aprendizado'); await p.waitForTimeout(650);
    await p.click(`${A} [data-aprendizado="aprovar"]`); await p.waitForSelector(`${A} .aprendizado.ok`); await fecharASala(p); await atualizar('aprendizado, salvo');
  },
  // The Pesquisa works without any video. What the server answers is thinned, so that there is nothing else.
  async coluna(p) {
    let vazio = j => { j.videos = []; j.resumo = null; Object.assign(j.ideias, { novas: { pesquisa: 0, roteiro: 0 }, ideiasComErro: { pesquisa: 0, roteiro: 0 } }); }; await p.route('**/api/estado', async x => { try { const j = await (await x.fetch()).json(); vazio(j); await x.fulfill({ json: j }); } catch { await x.abort().catch(() => {}); } });
    await entrar(p); const lista = async () => (await p.innerText('#lista')).replace(/\s+/g, ' ').trim(), L = '#lista [data-chave="lista"][data-abrir="pesquisa"]'; ok(/^Nada por aqui ainda/.test(await lista()), `sem nada acontecendo, a coluna diz por onde começar (${await lista()})`);
    await chamar('api/pesquisas', { texto: 'como vender no WhatsApp' }); await ate(p.waitForSelector(L, { timeout: 5000 }), 'a Pesquisa trabalhando aparece na coluna'); ok(/^trabalhando pesquisa pesquisando ideias$/i.test(await lista()), `em Trabalhando, com a frase dela, e sem dizer que não tem nada (${await lista()})`); await captar(p, 'coluna');
    await p.click(L); await ate(p.waitForSelector('#sec-pesquisa .pedido:has-text("como vender no WhatsApp")', { timeout: 4000 }), 'e o clique abre a sala, com o pedido à vista'); ok((await p.innerText('#sec-pesquisa .nada-aberto')).replace(/\s+/g, ' ').startsWith('Procurando… Costuma levar cerca de um minuto.'), 'e o meio diz que está procurando, e quanto costuma levar'); await captar(p, 'procurando'); await fecharASala(p);
    vazio = j => { j.videos = j.videos.slice(0, 1).map(v => ({ ...v, etapa: 'editando', trabalhando: true, erro: null, analise: null })); j.salas.find(s => s.chave === 'edicao').fazendo = { estado: 'trabalhando', texto: 'Editando o vídeo' }; }; await p.waitForSelector('#lista [data-chave^="andando:"]'); ok(await p.locator('#lista [data-abrir="edicao"]').count() === 1, 'sala com vídeo na lista não ganha outra linha');
    buscar(); vazio = j => { j.videos = []; }; await ate(p.waitForSelector(L, { state: 'detached', timeout: 5000 }), 'terminou: a linha sai');
  },
  // The server is another one after an update, and this page asks for things that are not there any more.
  async atualizacao(p) {
    let versao = null, vezes = 0; p.on('load', () => vezes++); await p.route('**/api/estado', async x => { try { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, versao: versao || j.versao } }); } catch { await x.abort().catch(() => {}); } });
    await entrar(p); await p.waitForTimeout(1700); ok(vezes === 1, 'a mesma versão: a página fica'); versao = 'outra'; await p.waitForTimeout(5000); ok(vezes === 2, `outra versão: a página recarrega sozinha, uma vez só (${vezes - 1})`);
    const campo = '#busca-nova', A = '#aviso:has-text("A Oficina foi atualizada")'; await p.waitForFunction(() => window.ESC?.ultimoEstado); await abrirNaSala(p, 'pesquisa'); await p.fill(campo, 'ideia pela metade'); versao = 'mais outra'; await ate(p.waitForSelector(A, { timeout: 5000 }), 'com um texto pela metade, ela pede em vez de recarregar'); await captar(p, 'atualizada');
    await p.waitForTimeout(1700); ok(vezes === 2 && await p.inputValue(campo) === 'ideia pela metade', 'e o texto continua lá'); await p.waitForSelector(A, { state: 'hidden', timeout: 9000 }); await ate(p.waitForSelector(A, { timeout: 12000 }), 'o pedido volta enquanto a página for a de antes');
    await p.fill(campo, ''); await fecharASala(p); for (const [abre, tema, fecha] of [['#tenho-ideia', '#ideia-tema', '#ideia-cancelar'], ['#novo-carrossel', '#nc-tema', '#pedir-carrossel [data-cancelar]']]) { await p.click(abre); await p.fill(tema, 'pela metade'); await p.click(fecha); await p.waitForTimeout(3500); ok(vezes === 2 && await p.inputValue(tema) === 'pela metade', `texto deixado numa janela fechada (${tema}) também segura a página`); if (vezes > 2) break; await p.locator(tema).evaluate(c => { c.value = ''; c.dispatchEvent(new Event('input', { bubbles: true })); }); if (tema === '#ideia-tema') await p.evaluate(() => { document.querySelector('#nc-tema').value = 'segura'; }); }
    for (let i = 0; i < 80 && vezes < 3; i++) await p.waitForTimeout(100); ok(vezes === 3, `sem nada digitado, recarrega (${vezes - 1})`); await p.waitForFunction(() => window.ESC?.ultimoEstado); await abrirNaSala(p, 'pesquisa'); await p.fill(campo, 'outra ideia'); versao = 'a última'; await p.waitForSelector(A); await p.click('#aviso button'); await p.waitForTimeout(1500); ok(vezes === 4, 'e o botão recarrega na hora'); await p.waitForFunction(() => window.ESC?.ultimoEstado); await abrirNaSala(p, 'pesquisa'); ok(await p.inputValue(campo) === 'outra ideia', 'com o texto ainda no campo'); await p.fill(campo, '');
  },
  // Updated with the Oficina open: this page came from the disk, and who answers is still the 0.8.0, without what the new one needs.
  async servidorAntigo(p) {
    let antigo = true, vezes = 0; const F = '#desatualizada', erros = []; p.on('load', () => vezes++); p.on('pageerror', e => erros.push(e.message)); p.on('console', m => { if (/estado:/.test(m.text())) erros.push(m.text()); });
    await p.route('**/api/estado', async x => { try { const j = await (await x.fetch()).json(); if (antigo) { j.versao = '0.8.0'; for (const k of ['edicao', 'galeria', 'fotos', 'estilosDeCarrossel']) delete j[k]; } await x.fulfill({ json: j }); } catch { await x.abort().catch(() => {}); } });
    await p.goto(url); await ate(p.waitForSelector(F, { state: 'visible', timeout: 6000 }), 'página nova com o servidor antigo: a faixa aparece'); ok(/^Feche a Oficina e abra de novo pra terminar a atualização\./.test(await p.innerText(F)), 'e diz o que fazer'); await captar(p, 'desatualizada');
    await p.waitForTimeout(3300); await p.keyboard.press('1'); ok(await visivel(p, F) && !(await visivel(p, '#novo-carrossel')) && !(await visivel(p, '.badge')) && !erros.length && vezes === 1, `a faixa fica, sem nada pra clicar que o servidor antigo não entende, sem erro nem recarga (${erros} ${vezes})`);
    antigo = false; await ate(p.waitForSelector('#novo-carrossel', { state: 'visible', timeout: 8000 }), 'aberta de novo, a página volta a funcionar sozinha'); ok(!(await visivel(p, F)) && vezes === 2, 'sem a faixa, e recarregou uma vez');
  },
  // What she wrote in a window is not thrown away by a selection that ends out of the box, nor by Esc.
  async janelas(p) {
    await entrar(p); const perguntas = []; let resposta = 'dismiss'; p.on('dialog', d => { perguntas.push(d.message()); d[resposta](); }); const aberta = s => p.locator(`${s}.aberta`).count(), ficou = async s => { await p.waitForTimeout(250); return !!(await aberta(s)); };
    const soltarFora = async s => { const c = await p.locator(s).boundingBox(); await p.mouse.move(c.x + 60, c.y + 12); await p.mouse.down(); await p.mouse.move(6, 400, { steps: 4 }); await p.mouse.up(); };
    // "Editar de novo": it stays with its video until it is sent.
    const V = '#outra-versao', editar = async nome => { await p.click(`#hist-lista .item:has(b:text-is("${nome}"))`); await p.click('#hist-dados [data-acao="editar-de-novo"]'); await p.waitForSelector(`${V}.aberta`); };
    await p.click('[data-acao-lista="historico"]'); await editar('Pronto 0'); await p.fill('#versao-texto', 'legenda maior e sem música'); await soltarFora('#versao-texto'); ok(await ficou(V) && await p.inputValue('#versao-texto') === 'legenda maior e sem música', 'Editar de novo: selecionar o texto e soltar fora não fecha');
    await p.keyboard.press('Escape'); ok(!(await ficou(V)), 'Esc fecha'); await editar('Pronto 1'); ok(await p.inputValue('#versao-texto') === '', 'em outro vídeo o campo está vazio'); await p.mouse.click(6, 400); ok(!(await ficou(V)), 'clicar fora, de propósito, fecha'); await editar('Pronto 0'); ok(await p.inputValue('#versao-texto') === 'legenda maior e sem música', 'e no primeiro o texto continua lá');
    await p.click('#versao-pedir'); await p.waitForSelector('#sec-edicao', { state: 'visible' }); await fecharASala(p); await p.click('[data-acao-lista="historico"]'); await editar('Pronto 0'); ok(await p.inputValue('#versao-texto') === '', 'pedida a mudança, o campo volta vazio'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    await p.click('#novo-carrossel'); await p.fill('#nc-tema', 'um tema bem comprido pra selecionar'); await soltarFora('#nc-tema'); ok(await ficou('#pedir-carrossel'), 'Novo carrossel: soltar fora também não fecha'); await p.fill('#nc-tema', ''); await p.keyboard.press('Escape');
    // The boss: asks only when something changed.
    const C = '#cerebro', chefe = async () => { await p.click('.do-chefe'); await p.waitForSelector(`${C}.aberta [name="quem"]`, { state: 'attached' }); await p.waitForTimeout(100); }, quem = `${C} [name="quem"]`;
    await chefe(); await p.keyboard.press('Escape'); ok(!(await ficou(C)) && !perguntas.length, 'chefe: sem mudar nada, Esc fecha sem perguntar'); await chefe(); await p.click(`${C} [data-bloco="1"]`); const era = await p.inputValue(quem); await p.fill(quem, 'Agora eu faço outra coisa');
    await p.keyboard.press('Escape'); ok(await ficou(C) && await p.inputValue(quem) === 'Agora eu faço outra coisa' && /^Sair sem salvar\?/.test(perguntas[0] || ''), `mudou o perfil: Esc pergunta, e dizer não fica (${perguntas})`); await p.click(`${C} [data-aba="conexoes"]`); ok(perguntas.length === 2 && await visivel(p, quem), 'trocar de aba também pergunta'); await p.click('#cerebro-cancelar'); ok(perguntas.length === 3 && await ficou(C), 'e o Cancelar');
    await p.fill(quem, era); await p.click(`${C} [data-aba="pastas"]`); await p.waitForSelector('#pastas-editor .pasta-linha'); ok(perguntas.length === 3, 'voltou a ser como era: não pergunta'); await p.fill('#pastas-editor .pasta-sobre >> nth=0', 'casos de venda'); resposta = 'accept'; await p.keyboard.press('Escape'); ok(perguntas.length === 4 && !(await ficou(C)), 'Pastas: pergunta, e dizer sim sai');
    await chefe(); ok(await p.inputValue(quem) === era, 'o que não foi salvo não ficou'); await p.click(`${C} [data-bloco="1"]`); await p.fill(quem, `${era}!`); await p.click('#cerebro-salvar'); await p.waitForSelector(C, { state: 'hidden' }); ok(perguntas.length === 4, 'salvar não pergunta nada');
  },
  async slidesRapidos(p, slides) {
    await entrar(p); await abrirNaSala(p, 'postagem', slides); const S = '#sec-postagem'; await p.waitForSelector(`${S} .passar`); await p.waitForTimeout(700); await p.locator(`${S} [data-foco="slide1"]`).scrollIntoViewIfNeeded(); await p.waitForTimeout(100); const c = await caixa(p, `${S} [data-foco="slide1"]`); for (let i = 0; i < 3; i++) { await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2); await p.waitForTimeout(80); }
    const t = await p.innerText(`${S} .passar span`); ok(t.startsWith('4 de'), `slides: três cliques seguidos na seta andam três (${t})`);
  },
};
const partes = async (nome, p, ...mais) => { try { await PARTES[nome](p, ...mais); } catch (e) { ok(false, `parou em "${nome}": ${String(e.message).split(/\r?\n/)[0]}`); await captar(p, `erro-${nome}`).catch(() => {}); } };

estiloPronto(app, 'Caderno'); const { id: slides } = await chamar('api/carrosseis', { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'seguir' } });
for (let i = 0; i < 200 && store.carregar(slides)?.etapa !== 'aprovacao-pacote'; i++) await new Promise(r => setTimeout(r, 100));
await Promise.all([partes('slides', page, slides), novaPagina().then(p => partes('lados', p, slides)), novaPagina().then(p => partes('leitura', p)), novaPagina().then(async p => { await partes('coluna', p); await p.close(); }), novaPagina().then(async p => { await partes('atualizacao', p); await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.close(); await partes('servidorAntigo', await novaPagina()); await partes('janelas', await novaPagina()); }), novaPagina().then(async p => { await partes('cliques', p); await partes('slidesRapidos', p, slides); }), novaPagina().then(async p => { await partes('escrever', p); await p.close(); await partes('palavras', await novaPagina()); }), novaPagina().then(p => partes('preenchidos', p))]);
buscar?.(); await terminar();
