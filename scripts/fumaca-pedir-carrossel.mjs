// Smoke test of asking for a carousel in one of the two looks: the choice, the profile photo asked for right there and its crop, what the
// person receives, "Sua marca" with the photo and the name, the carousel that waits for a style and goes on as a Tweet, and everything
// that was typed still there after an error, an Esc or a change of mind. `--capturas=pasta` leaves the pictures there, in the two modes.
// Fake Claude and renderer, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { escreverPNG } from '../lib/png.mjs';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { abrir, abrirNaSala, captura, escolherArquivo, estiloPronto, fecharASala, ferramentas, pastaTemporaria } from './comum.mjs';

const pastaDasCapturas = process.argv.find(a => a.startsWith('--capturas='))?.slice(11); if (pastaDasCapturas) fs.mkdirSync(pastaDasCapturas, { recursive: true });
const dados = pastaTemporaria('pedir'), { app, page: p, ok, esperar, ate, url, terminar } = await abrir({ dados });
app.desenhista.runners.renderizar = renderFalso(); app.carrosseis.renderizar = renderFalso();
const store = app.caixa.store, { chamar, foco, visivel } = ferramentas({ nome: 'pedir', store, ok, ate, url });
const J = '#pedir-carrossel', E = '#sec-edicao', RECADO_DO_ESTILO = 'Você cria o seu na sala de Edição, e o carrossel espera por ele.';
const tema = claro => p.evaluate(c => window.ESC.tema(c), claro);
async function captar(nome) {
  if (!pastaDasCapturas) return void await p.screenshot({ path: captura(`fumaca-pedir-${nome}`) });
  await p.mouse.move(2, 2);
  for (const modo of ['escuro', 'claro']) { await tema(modo === 'claro'); await p.waitForTimeout(250); await p.screenshot({ path: path.join(pastaDasCapturas, `${nome}-${modo}.png`) }); } await tema(false);
}
// Somebody at the top of a tall photo: the centre crop cuts the face.
const pele = [236, 196, 160], camisa = [46, 110, 100], parede = [214, 206, 190], cabelo = [70, 48, 36];
const retrato = path.join(dados, 'eu.png'), quadrada = path.join(dados, 'quadrada.png'), heic = path.join(dados, 'praia.jpg');
fs.writeFileSync(retrato, escreverPNG(800, 1200, (x, y) => { const d = Math.hypot(x - 400, y - 330); return d < 150 ? pele : d < 190 && y < 340 ? cabelo : Math.hypot((x - 400) / 1.1, y - 860) < 330 ? camisa : parede; }));
fs.writeFileSync(quadrada, escreverPNG(400, 400, x => [x >> 1, 120, 90])); fs.writeFileSync(heic, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(200)]));
const marca = () => p.evaluate(async () => (await fetch('/api/marca')).json()), daMarca = teste => esperar(async t => new Function('m', `return ${t}`)(await (await fetch('/api/marca')).json()), teste, 8000);
const abrirJanela = async () => { await p.click('#novo-carrossel'); await p.waitForSelector(`${J}.aberta`); }, fechada = () => p.waitForSelector(J, { state: 'hidden' });
const marcada = v => p.isChecked(`${J} [data-visual="${v}"]`), escolher = v => p.click(`${J} label:has([data-visual="${v}"])`), criado = async nome => { await esperar(n => window.ESC.ultimoEstado.videos.some(v => v.tema === n), nome); return p.evaluate(n => window.ESC.ultimoEstado.videos.find(v => v.tema === n).id, nome); };
const recorte = raiz => p.locator(`${raiz} [data-enquadrar] img`).evaluate(i => ({ onde: i.style.objectPosition, zoom: i.style.transform }));
const naVista = s => p.evaluate(q => { const b = document.querySelector(q).getBoundingClientRect(), c = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!c?.closest(q); }, s);
const arrastar = async (raiz, dx, dy) => { await p.locator(`${raiz} [data-enquadrar]`).scrollIntoViewIfNeeded(); const c = await p.locator(`${raiz} [data-enquadrar]`).boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 4 }); };

const PARTES = {
  // ---- the first time: no style, no photo ----
  async primeira() {
    await abrirJanela(); ok(await marcada('tweet'), 'na primeira vez, sem estilo aprovado, vem marcado Tweet');
    const texto = await p.innerText(`${J} #nc-visuais`); ok(texto.includes('Uma história contada em tweets, com a sua foto e o seu nome.') && texto.includes('Slides desenhados com a sua marca.'), 'as duas opções, com as frases'); ok(texto.includes(RECADO_DO_ESTILO), 'sem estilo aprovado, a linha do Meu estilo avisa');
    ok(/Ana Souza/.test(await p.innerText('#nc-mini-tweet')) && /@ana\.ia/.test(await p.innerText('#nc-mini-tweet')), 'a miniatura do Tweet tem o nome e o @ da pessoa'); ok(await p.innerText('#nc-mini-tweet .retrato') === 'A', 'e, sem foto, a primeira letra');
    ok(await p.evaluate(() => [...document.querySelectorAll('#nc-visuais img')].every(i => i.src.startsWith(location.origin))), 'nenhuma imagem de fora');
    ok(await p.evaluate(() => document.activeElement.id === 'nc-tema'), 'o foco já está no tema'); ok(await p.evaluate(() => document.querySelector('#nc-visuais').compareDocumentPosition(document.querySelector('#nc-tema')) & Node.DOCUMENT_POSITION_FOLLOWING), 'e o visual vem antes');
    ok(!(await visivel(p, '#nc-entrega')), 'em "seguir o perfil", não pergunta o que a pessoa recebe'); await captar('janela-tweet-sem-foto');
    await escolher('estilo'); ok(!(await visivel(p, '#nc-foto')), 'em Meu estilo, não pede a foto'); await captar('janela-meu-estilo-sem-estilo'); await escolher('tweet');
  },
  async foto() {
    await p.fill('#nc-tema', 'Organizar a semana'); await p.click('[data-objetivo="contato"]'); await p.fill('#nc-palavra', 'GUIA'); await p.fill('#nc-entrega', 'o PDF com o passo a passo');
    const tudo = async () => await p.inputValue('#nc-tema') === 'Organizar a semana' && await p.inputValue('#nc-palavra') === 'GUIA' && await p.inputValue('#nc-entrega') === 'o PDF com o passo a passo' && await p.isChecked('[data-objetivo="contato"]') && await marcada('tweet');
    await p.click('#nc-criar'); ok(/foto/.test(await p.innerText('#nc-erro')) && await visivel(p, J), 'criar sem ter respondido sobre a foto: a janela diz o que falta'); await ate(foco(p, `${J} [data-arquivo="foto-de-perfil"]`), 'e o foco vai pro botão da foto'); await captar('janela-falta-a-foto');
    await escolherArquivo(p, `${J} [data-arquivo="foto-de-perfil"]`, heic); await ate(p.waitForSelector(`${J} #nc-foto .erro:has-text("HEIC")`), 'foto em formato errado: o motivo aparece ali mesmo'); ok(await tudo(), 'e o que foi digitado continua lá'); await captar('janela-foto-recusada');
    await p.route('**/api/marca/foto', x => x.abort()); await escolherArquivo(p, `${J} [data-arquivo="foto-de-perfil"]`, retrato); await ate(p.waitForFunction(() => /Não consegui enviar/.test(document.querySelector('#nc-foto .erro')?.textContent)), 'o envio caiu: diz isso em português'); ok(await tudo(), 'e nada do que foi digitado se perde'); await p.unroute('**/api/marca/foto');
    await escolherArquivo(p, `${J} [data-arquivo="foto-de-perfil"]`, retrato); await ate(p.waitForSelector(`${J} [data-enquadrar] img`), 'mandou a foto: ela aparece num círculo pra ajustar'); ok(!(await visivel(p, `${J} [data-sem-foto]`)) && !(await p.innerText('#nc-erro')), 'e o pedido de foto sai');
    await p.waitForFunction(() => document.querySelector('#nc-foto [data-enquadrar] img')?.naturalWidth); ok(await visivel(p, '#nc-mini-tweet .retrato img'), 'a miniatura já é com ela');
    const antes = await recorte(J); await arrastar(J, 0, 30); const durante = await recorte(J); ok(antes.onde === '50% 50%' && durante.onde !== antes.onde && parseFloat(durante.onde.split(' ')[1]) < 50, `arrastar muda o recorte na hora (${antes.onde} e ${durante.onde})`); ok(await p.locator('#nc-mini-tweet .retrato img').evaluate(i => i.style.objectPosition) === durante.onde, 'e a miniatura acompanha'); await p.mouse.up();
    await p.locator(`${J} [data-aproximar]`).focus(); for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowRight'); ok((await recorte(J)).zoom === 'scale(1.2)', `aproximar pelo teclado muda na hora (${(await recorte(J)).zoom})`);
    await p.focus(`${J} [data-enquadrar]`); const x = (await recorte(J)).onde; await p.keyboard.press('ArrowRight'); ok((await recorte(J)).onde !== x, 'as setas do teclado mudam o lugar'); await captar('janela-recorte');
    { const r = await recorte(J); await daMarca(`m.foto?.zoom === 1.2 && m.foto.x + "% " + m.foto.y + "%" === ${JSON.stringify(r.onde)}`); ok(true, 'e o recorte fica guardado sozinho'); }
    // The last touch and Criar right after: the carousel gets the crop that is on the screen.
    await p.focus(`${J} [data-enquadrar]`); await p.keyboard.press('ArrowDown'); const r = await recorte(J); await p.click('#nc-criar'); await fechada(); const id = await criado('Organizar a semana'), c = app.carrosseis.ler(id);
    ok(c.visual === 'tweet' && !!c.fixos.foto && `${c.fixos.recorte.x}% ${c.fixos.recorte.y}%` === r.onde && c.fixos.nome === 'Ana Souza', 'o carrossel nasce no visual Tweet, com a foto e o último recorte'); ok(c.chamada.palavra === 'GUIA' && c.chamada.entrega === 'o PDF com o passo a passo', 'e com o que a pessoa recebe');
    await esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).etapa === 'aprovacao-pacote', id, 60_000); ok(!store.carregar(id).historico.some(h => h.etapa === 'esperando-estilo'), 'ele vai até a aprovação sem esperar estilo nenhum');
    return id;
  },
  // ---- the final screen opens with a Tweet, and the call goes back whole ----
  async telaFinal(id) {
    const P = '#sec-postagem', chamada = () => app.carrosseis.ler(id).chamada; await p.click(`#lista [data-item="${id}"]`); await ate(p.waitForSelector(`${P} .slide-atual img`), 'um Tweet abre na tela final'); ok(/1 de \d+ · Tweet/.test(await p.innerText(`${P} .passar`)) && await visivel(p, `${P} [data-campo-slide="texto"]`), 'com o texto do slide'); ok(!(await visivel(p, `${P} [data-trocar-estilo]`)), 'e sem a lista de estilos, que não vale num Tweet');
    const trocar = `${P} button:text-is("Trocar o objetivo ou a chamada")`; await p.click(trocar); ok(!(await visivel(p, '#nc-visuais')) && !(await visivel(p, '#nc-foto')) && !(await visivel(p, '#nc-tema')), 'trocar o objetivo abre a mesma janela sem o visual'); ok(await p.inputValue('#nc-entrega') === 'o PDF com o passo a passo' && await p.inputValue('#nc-palavra') === 'GUIA', 'com o que a pessoa recebe já preenchido'); await captar('trocar-o-objetivo');
    await p.click('[data-chamada="direct"]'); ok(await p.inputValue('#nc-entrega') === 'o PDF com o passo a passo' && !(await visivel(p, '#nc-palavra')), 'mudou o tipo: o texto continua no campo'); await p.click('[data-chamada="salvar"]'); ok(await visivel(p, '#nc-entrega') && await p.inputValue('#nc-entrega') === 'o PDF com o passo a passo', 'mesmo num tipo que não pergunta, um texto já escrito fica à vista, pra manter ou apagar');
    await p.click('[data-chamada="comentar"]'); await p.fill('#nc-entrega', 'a planilha pronta'); await p.keyboard.press('Escape'); await fechada(); await p.click(trocar); ok(await p.inputValue('#nc-entrega') === 'a planilha pronta', 'fechou sem querer: o que foi escrito volta'); ok(await p.isChecked('[data-objetivo="contato"]'), 'e o objetivo marcado é o do carrossel');
    await p.route('**/objetivo', x => x.fulfill({ status: 500, json: { erro: 'Caiu no meio.' } })); await p.click('#nc-criar'); await p.waitForSelector('#nc-erro:has-text("Caiu no meio.")'); ok(await p.inputValue('#nc-entrega') === 'a planilha pronta', 'o envio falhou: o texto fica'); await p.unroute('**/objetivo');
    await p.fill('#nc-palavra', 'PLANILHA'); await p.click('#nc-criar'); await fechada(); ok(chamada().palavra === 'PLANILHA' && chamada().entrega === 'a planilha pronta', 'e vai junto ao refazer'); await esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).etapa === 'aprovacao-pacote', id, 60_000);
    await p.waitForSelector(`${P} button:text-is("Trocar o objetivo ou a chamada")`); await esperar(() => /PLANILHA/.test(document.querySelector('#sec-postagem').innerText)); await p.click(trocar); ok(await p.inputValue('#nc-entrega') === 'a planilha pronta' && await p.inputValue('#nc-palavra') === 'PLANILHA', 'reaberta, a janela mostra o que valeu');
    // Only looked at: nothing is kept, and after Desfazer the window shows, and sends, what the carousel has then.
    const cancelar = async () => { await p.click(`${J} [data-cancelar]`); await fechada(); }; await cancelar(); p.once('dialog', d => d.accept()); await p.click(`${P} button:text-is("Desfazer")`); await esperar(() => /GUIA/.test(document.querySelector('#sec-postagem .linha-do-conjunto:last-child').innerText)); await p.waitForTimeout(700); await p.click(trocar);
    ok(await p.inputValue('#nc-entrega') === 'o PDF com o passo a passo' && await p.inputValue('#nc-palavra') === 'GUIA', `abriu só pra olhar e depois desfez: a janela mostra a chamada de antes, e não a desfeita (${await p.inputValue('#nc-palavra')}, ${await p.inputValue('#nc-entrega')})`);
    await p.click('[data-objetivo="vender"]'); await p.click('[data-chamada="direct"]'); await cancelar(); await p.click(trocar); ok(await p.isChecked('[data-objetivo="vender"]') && await p.isChecked('[data-chamada="direct"]') && await p.inputValue('#nc-entrega') === 'o PDF com o passo a passo', 'fechou sem querer: o objetivo e a chamada escolhidos também voltam');
    await p.click('[data-objetivo="contato"]'); await p.click('[data-chamada="comentar"]'); await cancelar(); await fecharASala(p);
  },
  // ---- what the person receives, by kind of call ----
  async entrega() {
    await abrirJanela(); ok(await p.inputValue('#nc-entrega') === '' && !(await visivel(p, '#nc-foto [data-arquivo]')), 'outra janela começa sem o texto do último, e não pede de novo a foto que já tem');
    const exemplos = []; for (const c of ['comentar', 'direct', 'bio']) { await p.click(`[data-chamada="${c}"]`); exemplos.push(await p.getAttribute('#nc-entrega', 'placeholder')); ok(await visivel(p, '#nc-entrega') && /O que a pessoa recebe\?/.test(await p.innerText('#nc-da-entrega')) && /sem prometer nada/.test(await p.innerText('#nc-da-entrega')), `${c}: pergunta o que a pessoa recebe, e diz o que acontece sem isso`); } ok(new Set(exemplos).size === 3 && exemplos.every(x => /^Ex\.: /.test(x)), `um exemplo pra cada (${exemplos.join(' | ')})`);
    for (const c of ['seguir', 'salvar']) { await p.click(`[data-chamada="${c}"]`); ok(!(await visivel(p, '#nc-entrega')), `${c}: não pergunta`); }
    // Changing the look, the source and the call in the middle; then Esc.
    await p.click('[data-chamada="direct"]'); await p.fill('#nc-tema', 'Tema pela metade'); await p.fill('#nc-entrega', 'um orçamento\nno mesmo dia'); await p.click('[data-de="texto"]'); await p.fill('#nc-texto', 'Texto colado'); await escolher('estilo'); await escolher('tweet'); await escolher('estilo'); await p.keyboard.press('Escape'); await fechada(); await abrirJanela();
    ok(await p.inputValue('#nc-texto') === 'Texto colado' && await p.inputValue('#nc-tema') === 'Tema pela metade' && await p.inputValue('#nc-entrega') === 'um orçamento\nno mesmo dia' && await marcada('estilo') && await p.isChecked('[data-chamada="direct"]'), 'trocar tudo no meio e fechar com Esc não perde nada, nem o visual escolhido');
    await captar('janela-completa'); await p.click('#nc-criar'); await fechada(); const id = await criado('Texto colado'); ok(app.carrosseis.ler(id).visual === 'estilo' && app.carrosseis.ler(id).chamada.entrega === 'um orçamento\nno mesmo dia', 'e Meu estilo é o que vai');
    await abrirJanela(); ok(await marcada('estilo'), 'a próxima vem com o último visual usado'); await p.keyboard.press('Escape'); await fechada();
    await p.reload(); await p.waitForSelector('#lista [data-abrir]'); await abrirJanela(); await p.click('[data-chamada="comentar"]'); await ate(p.waitForFunction(() => document.querySelector('#nc-palavra').value === 'PLANILHA', null, { timeout: 3000 }), 'página recém-carregada: a palavra do último já vem na primeira abertura'); await p.keyboard.press('Escape'); await fechada(); return id;
  },
  // A page left open during an update does not reload over what was written in a closed window.
  async recarga() {
    let versao = null; const rota = async x => { try { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, versao: versao || j.versao } }); } catch { await x.abort().catch(() => {}); } }; await p.route('**/api/estado', rota); await p.waitForTimeout(1700); await p.evaluate(() => { window.__minha = true; });
    await abrirJanela(); await p.click('[data-chamada="direct"]'); await p.fill('#nc-entrega', 'só isto'); await p.keyboard.press('Escape'); await fechada(); versao = 'outra'; await ate(p.waitForSelector('#aviso:has-text("A Oficina foi atualizada")', { timeout: 6000 }), 'só o que a pessoa recebe, escrito numa janela fechada, também segura a recarga'); ok(await p.evaluate(() => window.__minha === true), 'e a página continua');
    await abrirJanela(); ok(await p.inputValue('#nc-entrega') === 'só isto', 'com o texto lá'); await p.fill('#nc-entrega', ''); await Promise.all([p.waitForEvent('load', { timeout: 9000 }), p.keyboard.press('Escape')]); ok(true, 'apagou, ela recarrega sozinha'); versao = null; await p.waitForTimeout(1700); await p.unroute('**/api/estado', rota); await p.goto(url); await p.waitForSelector('#lista [data-abrir]');
  },
  // ---- the carousel that waits for a style ----
  async esperando(id) {
    await esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).etapa === 'esperando-estilo', id, 60_000); await chamar('api/marca', { foto: { x: 50, y: 10, zoom: 1 } });
    await abrirNaSala(p, 'edicao', id); const b = `${E} [data-acao="virar-tweet"]`; ok(await p.innerText(b) === 'Fazer no visual Tweet' && await visivel(p, `${E} button:text-is("Criar o meu estilo")`), 'quem espera um estilo pode criar o seu ou fazer no visual Tweet'); ok(await p.locator(`${E} .forte`).evaluateAll(l => l.filter(c => c.checkVisibility()).length) === 1, 'com um botão principal só'); await captar('esperando-estilo');
    await fetch(`${url}api/marca/foto`, { method: 'DELETE', headers: { 'x-oficina': '1' } }); await p.reload(); await p.waitForSelector('#lista [data-abrir]'); await abrirNaSala(p, 'edicao', id); ok(/primeira letra/.test(await p.innerText(`${E} .lado-detalhe`)) && await visivel(p, `${E} [data-arquivo="foto-de-perfil"]`), 'sem foto, dá pra mandar ali mesmo'); await captar('esperando-estilo-sem-foto');
    await escolherArquivo(p, `${E} [data-arquivo="foto-de-perfil"]`, retrato); await ate(p.waitForSelector(`${E} [data-enquadrar] img`), 'e ajustar o recorte ali mesmo'); await p.waitForFunction(() => document.querySelector('#sec-edicao [data-enquadrar] img')?.naturalWidth); await arrastar(E, 0, 25); await p.mouse.up(); const r = await recorte(E); await captar('esperando-estilo-com-recorte');
    await p.click(b); await esperar(i => ['roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote'].includes(window.ESC.ultimoEstado.videos.find(v => v.id === i).etapa), id); const c = app.carrosseis.ler(id); ok(c.visual === 'tweet' && `${c.fixos.recorte?.x}% ${c.fixos.recorte?.y}%` === r.onde && !!c.fixos.foto, 'ele segue como Tweet, com a foto e o recorte da tela'); ok(c.chamada.entrega === 'um orçamento\nno mesmo dia', 'e com a chamada de antes');
    await ate(esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).etapa === 'aprovacao-pacote', id, 60_000), 'até a aprovação, sem estilo nenhum'); await fecharASala(p);
  },
  // ---- "Sua marca" ----
  async suaMarca() {
    await abrirNaSala(p, 'edicao', 'carrossel'); const M = `${E} .marca`; await p.waitForSelector(`${M} [data-enquadrar] img`); await p.waitForFunction(() => document.querySelector('#sec-edicao .marca [data-enquadrar] img')?.naturalWidth); ok(await p.inputValue(`${M} [data-nome-no-tweet]`) === 'Ana Souza', 'o nome no tweet vem do perfil');
    { const l = await p.locator(`${M} [data-arquivo="logo"]`).boundingBox(), f = await p.locator(`${M} [data-enquadrar]`).boundingBox(); ok(f.x > l.x + l.width || l.x > f.x + f.width, 'a foto fica ao lado do logo'); } await p.locator(`${M} [data-nome-no-tweet]`).scrollIntoViewIfNeeded(); await captar('sua-marca');
    await arrastar(M, 0, -20); await p.waitForTimeout(1800); const meio = await recorte(M); await p.mouse.move(700, 100); await p.mouse.up(); ok(meio.onde !== '50% 50%', 'arrastar muda o recorte'); { const r = await recorte(M); await daMarca(`m.foto.y + "%" === ${JSON.stringify(r.onde.split(' ')[1])}`); ok(true, 'e ele fica guardado'); }
    await p.waitForTimeout(400); await p.fill(`${M} [data-nome-no-tweet]`, 'Loja da Ana'); await p.waitForTimeout(1800); ok(await p.inputValue(`${M} [data-nome-no-tweet]`) === 'Loja da Ana', 'a leitura do estado não apaga o nome digitado'); await p.press(`${M} [data-nome-no-tweet]`, 'Enter'); await daMarca('m.nomeNoTweet === "Loja da Ana"'); ok(true, 'o nome trocado fica guardado');
    await p.route('**/api/marca', x => (x.request().method() === 'POST' ? x.fulfill({ status: 500, json: { erro: 'Caiu no meio.' } }) : x.continue())); await p.fill(`${M} [data-nome-no-tweet]`, 'Outro nome'); await p.press(`${M} [data-nome-no-tweet]`, 'Tab'); await p.waitForSelector('#aviso:has-text("Caiu no meio.")'); await p.waitForTimeout(1700); ok(await p.inputValue(`${M} [data-nome-no-tweet]`) === 'Outro nome', 'o envio falhou: o nome digitado fica'); await p.unroute('**/api/marca');
    await p.fill(`${M} [data-nome-no-tweet]`, ''); await p.press(`${M} [data-nome-no-tweet]`, 'Tab'); await daMarca('m.nomeNoTweet === ""'); await ate(p.waitForFunction(() => document.querySelector('#sec-edicao [data-nome-no-tweet]').value === 'Ana Souza', null, { timeout: 4000 }), 'apagou: volta o nome do perfil');
    await escolherArquivo(p, `${M} [data-arquivo="foto-de-perfil"]`, quadrada); await ate(p.waitForFunction(() => /Aproxime/.test(document.querySelector('#sec-edicao .marca [data-dica-do-recorte]')?.textContent)), 'foto quadrada: a dica diz pra aproximar antes de arrastar');
    await p.click(`${M} [data-carrossel="tirar-foto"]`); await ate(p.waitForSelector(`${M} [data-enquadrar]`, { state: 'detached' }), 'dá pra tirar a foto'); ok((await marca()).foto === null, 'e ela sai de verdade'); await captar('sua-marca-sem-foto'); await fecharASala(p);
  },
  // ---- with a style, from an idea, and without a photo ----
  async comEstilo() {
    estiloPronto(app, 'Caderno'); await esperar(() => window.ESC.ultimoEstado.estilosDeCarrossel.aprovados === 1); await abrirJanela(); ok(!(await visivel(p, '#nc-sem-estilo')), 'com um estilo aprovado, o aviso sai'); await ate(p.waitForFunction(() => { const i = document.querySelector('#nc-mini-estilo img'); return i?.complete && i.naturalWidth > 0; }, null, { timeout: 5000 }), 'e a miniatura é o estilo da pessoa'); await captar('janela-meu-estilo'); await p.keyboard.press('Escape'); await fechada();
    const banco = app.pesquisador.banco, pastaId = banco.pastas()[0].id; banco.entregar(banco.criarPedido({ tipo: 'ideias', pastaId, texto: 'x' }).id, [{ pastaId, titulo: 'Cobrar sem medo', abertura: 'Você cobra pouco?', porQueDeuCerto: 'b', porQueServe: 'c', referencia: null, objetivo: 'vender' }]);
    const abrirDaIdeia = async () => { await p.click('#sec-pesquisa button:text-is("Fazer carrossel")'); await p.waitForSelector(`${J}.aberta`); }; await p.waitForSelector('#lista [data-chave="ideias"]'); await abrirNaSala(p, 'pesquisa'); await abrirDaIdeia(); ok(await marcada('tweet') && await p.isChecked('[data-objetivo="vender"]') && !(await visivel(p, '#nc-tema')), 'da ideia, a janela também tem o visual, com o último usado'); await captar('janela-da-ideia');
    await p.fill('#nc-entrega', 'a aula grátis'); await p.keyboard.press('Escape'); await fechada(); await abrirDaIdeia(); ok(await p.inputValue('#nc-entrega') === 'a aula grátis', 'fechou sem querer: o texto da ideia volta');
    // The idea is refused: what was written for it does not hold the page any more, and is still there if it comes back.
    { let versao = null; const rota = async x => { try { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, versao: versao || j.versao } }); } catch { await x.abort().catch(() => {}); } }; await p.route('**/api/estado', rota); await p.waitForTimeout(1700);
      await p.keyboard.press('Escape'); await fechada(); await p.click('#sec-pesquisa [data-ideia="recusar"]'); await p.click('#aviso button:text-is("Desfazer")'); await abrirDaIdeia(); ok(await p.inputValue('#nc-entrega') === 'a aula grátis', 'recusou a ideia e desfez: o texto dela continua lá'); await p.keyboard.press('Escape'); await fechada(); await p.waitForTimeout(700);
      await p.click('#sec-pesquisa [data-ideia="recusar"]'); await p.waitForSelector('#sec-pesquisa [data-ideia="recusar"]', { state: 'detached' }); await p.evaluate(() => { window.__minha = true; }); versao = 'outra'; await ate(p.waitForFunction(() => !window.__minha, null, { timeout: 6000 }), 'ideia recusada: o texto dela não segura a página depois de uma atualização'); versao = null; await p.unroute('**/api/estado', rota); await p.goto(url); await p.waitForSelector('#lista [data-abrir]');
      await chamar(`api/ideias/${banco.ler().ideias.find(i => i.titulo === 'Cobrar sem medo').id}/recuperar`); await abrirNaSala(p, 'pesquisa'); await p.click(`#sec-pesquisa [data-pasta="pasta:${pastaId}"]`).catch(() => {}); await abrirDaIdeia(); await p.fill('#nc-entrega', 'a aula grátis'); }
    await p.click(`${J} [data-sem-foto]`); ok(await visivel(p, J) && /primeira letra/.test(await p.innerText('#nc-foto')) && await visivel(p, `${J} [data-arquivo="foto-de-perfil"]`), '"Seguir sem foto" explica o que vai no lugar, e ainda dá pra mandar'); await captar('janela-seguir-sem-foto'); await p.click('#nc-criar'); await fechada(); const id = await criado('Cobrar sem medo'), c = app.carrosseis.ler(id); ok(c.visual === 'tweet' && c.fixos.foto === null && c.chamada.entrega === 'a aula grátis', 'a ideia vira um Tweet, sem foto e com a entrega'); await fecharASala(p);
    await p.reload(); await p.waitForSelector('#lista [data-abrir]'); await abrirJanela(); await p.fill('#nc-tema', 'Dir'); await p.click('#nc-criar'); await p.fill('#nc-tema', 'Direto'); await p.click(`${J} [data-sem-foto]`); ok(await visivel(p, J), 'mexeu no texto depois de clicar em criar: "Seguir sem foto" não cria sozinho'); await p.keyboard.press('Escape'); await fechada();
    await p.reload(); await p.waitForSelector('#lista [data-abrir]'); await abrirJanela(); await p.fill('#nc-tema', 'Direto'); await p.click('#nc-criar'); await p.click(`${J} [data-sem-foto]`); await fechada(); ok(app.carrosseis.ler(await criado('Direto')).visual === 'tweet', 'quem já tinha clicado em criar segue direto, sem clicar de novo');
  },
  // ---- the look already marked, clicked before the brand gets here ----
  async marcaDevagar() {
    await fetch(`${url}api/marca/foto`, { method: 'DELETE', headers: { 'x-oficina': '1' } }); app.marca.guardarVisual('estilo'); let soltar; const espera = new Promise(k => { soltar = k; }), rotas = ['**/api/marca', '**/api/estilos-de-carrossel']; for (const r of rotas) await p.route(r, async x => { await espera; await x.continue().catch(() => {}); });
    await p.reload(); await p.waitForSelector('#lista [data-abrir]'); await abrirJanela(); ok(await marcada('tweet'), 'sem saber ainda o último usado, vem marcado Tweet'); await escolher('tweet'); soltar(); await p.waitForTimeout(900); ok(await marcada('tweet'), 'quem clicou no que já estava marcado escolheu: a marcação não pula quando a marca chega'); await p.keyboard.press('Escape'); await fechada(); for (const r of rotas) await p.unroute(r);
  },
  // ---- 1440x900: nothing that is asked stays cut behind the buttons ----
  async cabe() {
    await p.reload(); await p.waitForSelector('#lista [data-abrir]'); await abrirJanela(); await p.click('[data-chamada="comentar"]'); const inteiro = async onde => { await p.locator(`${J} .caixa`).evaluate(c => { c.scrollTop = 0; }); const r = await p.evaluate(() => Math.round(document.querySelector('#pedir-carrossel .caixa > .acoes').getBoundingClientRect().top - document.querySelector('#nc-entrega').getBoundingClientRect().bottom)); ok(r >= 0, `1440x900, ${onde}: “O que a pessoa recebe?” aparece inteiro, sem rolar (${r})`); };
    await p.evaluate(() => { document.querySelector('#nc-sem-estilo').hidden = false; }); // the tallest cards
    await escolher('estilo'); for (const de of ['tema', 'texto']) { await p.click(`[data-de="${de}"]`); await p.evaluate(() => { document.querySelector('#nc-sem-estilo').hidden = false; }); await inteiro(`Meu estilo, ${de}`); }
    await escolher('tweet'); for (const de of ['tema', 'texto']) { await p.click(`[data-de="${de}"]`); await p.evaluate(() => { document.querySelector('#nc-sem-estilo').hidden = false; }); await inteiro(`Tweet sem foto, ${de}`); }
    await escolherArquivo(p, `${J} [data-arquivo="foto-de-perfil"]`, retrato); await p.waitForSelector(`${J} [data-enquadrar] img`); for (const de of ['tema', 'texto']) { await p.click(`[data-de="${de}"]`); await p.evaluate(() => { document.querySelector('#nc-sem-estilo').hidden = false; }); await inteiro(`recorte aberto, ${de}`); if (de === 'texto') await captar('janela-mais-cheia'); }
    // in a narrow window the button must not take the room of the control
    for (const w of [390, 480]) { await p.setViewportSize({ width: w, height: 780 }); await p.waitForTimeout(150); const largura = await p.locator(`${J} [data-aproximar]`).evaluate(i => Math.round(i.getBoundingClientRect().width)); ok(largura >= 80, `${w}px de largura, recorte aberto: dá pra arrastar o Aproximar (${largura}px)`); }
    await p.setViewportSize({ width: 1440, height: 900 }); await p.click('[data-de="tema"]'); await p.keyboard.press('Escape'); await fechada(); await fetch(`${url}api/marca/foto`, { method: 'DELETE', headers: { 'x-oficina': '1' } });
  },
  // ---- what was written for a carousel only holds the page while it waits for the approval ----
  async dono(id) {
    let versao = null; const rota = async x => { try { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, versao: versao || j.versao } }); } catch { await x.abort().catch(() => {}); } }; await p.route('**/api/estado', rota); await p.reload(); await p.waitForSelector('#lista [data-abrir]'); await p.waitForTimeout(1700);
    await p.click(`#lista [data-item="${id}"]`); await p.click('#sec-postagem button:text-is("Trocar o objetivo ou a chamada")'); await p.fill('#nc-entrega', 'pela metade'); await p.click(`${J} [data-cancelar]`); await fechada(); await fecharASala(p); await p.evaluate(() => { window.__minha = true; }); versao = 'outra'; await p.waitForTimeout(3500); ok(await p.evaluate(() => window.__minha === true), 'texto escrito pra um carrossel que espera a aprovação segura a página');
    await chamar(`api/videos/${id}/evento`, { tipo: 'recusou-carrossel' }); await ate(p.waitForFunction(() => !window.__minha, null, { timeout: 8000 }), 'recusado o carrossel, não segura mais'); versao = null; await p.unroute('**/api/estado', rota); await p.goto(url); await p.waitForSelector('#lista [data-abrir]');
  },
  // ---- by keyboard, and with little height ----
  async tamanhos() {
    await p.reload(); await p.waitForSelector('#lista [data-abrir]'); await abrirJanela(); await p.click('[data-chamada="comentar"]'); await p.focus(`${J} [data-visual="tweet"]`); await p.keyboard.press('ArrowRight'); ok(await marcada('estilo'), 'as setas trocam o visual'); await p.keyboard.press('ArrowLeft');
    for (const [w, h] of [[1440, 900], [1366, 650], [1280, 600], [800, 560], [390, 780]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150); await p.locator(`${J} .caixa`).evaluate(c => { c.scrollTop = 0; });
      const r = await p.evaluate(() => { const c = document.querySelector('#pedir-carrossel .caixa'), q = c.getBoundingClientRect(), pe = document.querySelector('#pedir-carrossel .caixa > .acoes').getBoundingClientRect(), t = document.querySelector('#nc-tema').getBoundingClientRect(); return { largura: c.scrollWidth <= c.clientWidth && q.left >= 0 && q.right <= innerWidth, tema: t.bottom <= pe.top + 1, rola: c.scrollHeight - c.clientHeight }; });
      ok(r.largura && await naVista('#nc-criar'), `${w}x${h}: nada passa da largura e o botão está à vista`); if (w > 500) ok(r.tema, `${w}x${h}: ao abrir, o visual e o tema aparecem sem rolar (${JSON.stringify(r)})`); if (h === 900) { await escolher('estilo'); const sobra = await p.locator(`${J} .caixa`).evaluate(c => c.scrollHeight - c.clientHeight); ok(sobra === 0, `${w}x${h}: sem nada pra responder sobre a foto, a janela inteira cabe sem rolar (${sobra})`); await escolher('tweet'); }
      await p.click('[data-chamada="seguir"]'); await p.click('[data-chamada="comentar"]'); ok(await naVista('#nc-palavra') && await naVista('#nc-entrega') && await naVista('#nc-sem-entrega'), `${w}x${h}: escolheu a chamada, o que ela pergunta fica à vista`); if (w === 1366) await captar('janela-baixa-chamada');
      await p.locator(`${J} .caixa`).evaluate(c => { c.scrollTop = 0; }); if (w === 1366) await captar('janela-baixa'); if (w === 390) await captar('janela-estreita');
    }
    await p.setViewportSize({ width: 1440, height: 900 }); await p.keyboard.press('Escape'); await ate(foco(p, '#novo-carrossel'), 'Esc fecha e o foco volta pra quem abriu');
  },
};
let passo = 'abrir';
try {
  await p.goto(url); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); const rodar = (nome, ...mais) => { passo = nome; return PARTES[nome](...mais); };
  await rodar('primeira'); const pronto = await rodar('foto'); await rodar('telaFinal', pronto); const espera = await rodar('entrega'); await rodar('recarga'); await rodar('esperando', espera); await rodar('suaMarca'); await rodar('comEstilo'); await rodar('marcaDevagar'); await rodar('cabe'); await rodar('dono', pronto); await rodar('tamanhos');
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await p.screenshot({ path: captura('fumaca-pedir-erro') }).catch(() => {}); }
await terminar();
