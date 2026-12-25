// Smoke test of a carousel style that starts from a carousel the student admires: where to start from, the prints (chosen, dropped, refused,
// taken away), the links of the profile, the draft left halfway and thrown away, and the drawing. `--capturas=pasta` leaves the pictures there, in
// the two modes. Fake Claude and renderer, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { escreverPNG } from '../lib/png.mjs';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { PERFIL } from '../tests/fixtures/perfil.mjs';
import { abrir, abrirNaSala, captura, capturas, escolherArquivo, estiloPronto, fecharASala, ferramentas, pastaTemporaria } from './comum.mjs';

const dados = pastaTemporaria('prints'), { app, page: p, ok, esperar, ate, url, terminar } = await abrir({ dados });
app.desenhista.runners.renderizar = renderFalso(); app.carrosseis.renderizar = renderFalso();
const LINKS = ['https://www.instagram.com/p/ABC123/', 'https://www.instagram.com/p/DEF456/?img_index=2'];
salvarPerfil(path.join(dados, 'cerebro'), { ...PERFIL, referencias: { ...PERFIL.referencias, carrossel: [...LINKS, '@capas.boas'] } });
const { chamar, foco, visivel } = ferramentas({ nome: 'prints', store: app.caixa.store, ok, ate, url }), fotografar = capturas(p, 'fumaca-prints'), captar = async nome => { await p.evaluate(() => { document.querySelector('#aviso').hidden = true; }); await fotografar(nome); }, E = '#sec-edicao', D = `${E} .lado-detalhe`;
const lerEstilos = () => app.desenhista.estado().estilos, juntando = () => lerEstilos().filter(e => e.rascunho?.estado === 'juntando');
const texto = () => p.innerText(D), quantos = n => p.waitForFunction(k => document.querySelectorAll('#sec-edicao .print img').length === k, n), CRIAR = `${E} .barra-do-post button:text-is("Criar meu estilo")`, MANDAR = `${E} button[data-arquivo="prints"]`;
const irPraPasta = async () => { await abrirNaSala(p, 'edicao'); await p.waitForTimeout(620); await p.click(`${E} .pasta[data-pasta="carrossel"]`); await p.waitForSelector(`${D} .nome-pasta:text-is("Estilos de carrossel")`); };
const numerosNaTela = () => p.locator(`${E} .print i`).allTextContents(), imagens = () => p.locator(`${E} .print img`).evaluateAll(l => l.map(i => Number(/prints\/(\d+)/.exec(i.src)[1])));
const fortes = () => p.locator(`${E} button.forte`).evaluateAll(l => l.filter(c => c.checkVisibility()).map(c => c.textContent));

// Prints as people take them: the slide alone, the whole screen of a phone, and what cannot be used.
const papel = [246, 240, 228], tinta = [38, 52, 46], laranja = [226, 122, 62], arq = n => path.join(dados, n);
const slide = (nome, fundo, cor, w = 540, h = 675) => { fs.writeFileSync(arq(nome), escreverPNG(w, h, (x, y) => (y > h * .16 && y < h * .24 && x > w * .1 && x < w * .8 ? cor : y > h * .28 && y < h * .33 && x > w * .1 && x < w * .6 ? cor : Math.hypot(x - w * .68, y - h * .68) < w * .2 ? laranja : fundo))); return arq(nome); };
const P = Array.from({ length: 11 }, (_, i) => slide(`print ${i + 1}.png`, i % 2 ? tinta : papel, i % 2 ? papel : tinta)), celular = slide('tela do celular.png', papel, tinta, 390, 844);
const pdf = arq('carrossel.pdf'), heic = arq('IMG_2031.HEIC'); fs.writeFileSync(pdf, '%PDF-1.4 teste'); fs.writeFileSync(heic, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(200)]));
const inteiroNaVista = s => p.evaluate(q => { const b = document.querySelector(`#sec-edicao ${q}`).getBoundingClientRect(), r = document.querySelector('#sec-edicao .rolagem').getBoundingClientRect(); return b.top >= r.top - 1 && b.bottom <= r.bottom + 1; }, s);
// At the pace of a person: the next print takes the place of the one that goes, and a click there right away is held as a double click.
const tirar = async lista => { for (const x of lista) { const k = await p.locator(`${E} .print img`).count(); await p.click(`${E} [data-tirar-print="${x}"]`); await quantos(k - 1); await p.waitForTimeout(620); } };
// Files dragged from a folder of the computer.
async function soltar(arquivos, onde = '.area-de-prints') {
  const dt = await p.evaluateHandle(l => { const d = new DataTransfer(); for (const { nome, b } of l) d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], nome)); return d; }, arquivos.map(a => ({ nome: path.basename(a), b: fs.readFileSync(a).toString('base64') })));
  await p.dispatchEvent(`${E} ${onde}`, 'dragover', { dataTransfer: dt }); const recado = await visivel(p, '#soltar') && await p.innerText('#soltar'); await p.dispatchEvent('#soltar', 'drop', { dataTransfer: dt }); return recado;
}

const PARTES = {
  // ---- where to start from ----
  async deOnde() {
    await irPraPasta(); await p.click(`${E} button:text-is("Criar meu estilo")`); await p.waitForSelector(`${E} .partida`); const t = await texto();
    ok(t.includes('Da minha marca') && t.includes('De um carrossel que admiro'), 'criar pergunta de onde partir'); ok(!lerEstilos().length, 'e só perguntar não cria nada'); ok(/de 3 a 10 prints/.test(t), 'a segunda opção já diz o que vai ser pedido'); await captar('de-onde-partir');
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(250); const l = await p.locator(`${E} .partida`).evaluateAll(b => b.map(x => x.getBoundingClientRect()).map(r => [Math.round(r.left), Math.round(r.width)])); ok(l.length === 2 && l[0][0] === l[1][0] && l[0][1] > 280, `390x844: uma opção embaixo da outra (${JSON.stringify(l)})`); await captar('de-onde-partir-390'); await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(250);
    app.desenhista.config.motor = 'codex'; app.desenhista.giro++; await p.waitForSelector(`${E} .partida:disabled`); ok((await p.innerText(`${E} .partida:disabled`)).includes('De um carrossel que admiro') && (await texto()).includes('O agente que você usa não enxerga imagens.') && await p.locator(`${E} .partida:enabled`).count() === 1, 'com um agente que não enxerga, só a segunda fica desligada, com o motivo'); await captar('de-onde-sem-enxergar');
    app.desenhista.config.motor = 'claude'; app.desenhista.giro++; await p.waitForSelector(`${E} .partida:disabled`, { state: 'detached' });
    { const caixas = [], ver = d => { caixas.push(d.message()); d.dismiss(); }; p.on('dialog', ver); await soltar(P.slice(0, 3), '.partidas'); await ate(p.waitForSelector('#aviso:has-text("solte os prints lá")', { timeout: 4000 }), 'prints soltos antes de escolher: um aviso diz aonde ir'); await p.waitForTimeout(300); ok(!caixas.length, `e nenhuma caixa de erro (${caixas.length})`); p.off('dialog', ver); }
    await p.click(`${E} .voltar.dentro`); await p.waitForSelector(`${D} .nome-pasta:text-is("Estilos de carrossel")`); ok(true, 'Voltar leva de volta pros estilos');
  },
  // ---- nothing sent yet ----
  async vazio() {
    await p.click(`${E} button:text-is("Criar meu estilo")`); await p.click(`${E} .partida:has-text("De um carrossel que admiro")`); await p.waitForSelector(MANDAR); const t = await texto();
    ok(await p.isDisabled(CRIAR) && /Faltam 3 prints/.test(await p.innerText(`${E} .barra-do-post`)), 'sem print nenhum, "Criar meu estilo" fica desligado e diz quantos faltam'); ok(await p.locator(`${E} .vaga-de-print`).count() === 3, 'com os três lugares vazios à vista'); { const c = await p.locator(`${E} .vaga-de-print`).first().boundingBox(); ok(Math.abs(c.width / c.height - 0.8) < 0.02, `do tamanho de um print (${Math.round(c.width)}x${Math.round(c.height)})`); } ok((await fortes()).join() === await p.innerText(MANDAR), `o botão principal é mandar os prints (${await fortes()})`);
    ok(['logo', '@', 'fotos', 'rosto', 'texto'].every(x => new RegExp(`nunca[^.]*${x}`).test(t)), 'uma frase diz o que nunca é copiado');
    const links = await p.locator(`${E} .lado-detalhe a[target="_blank"]`).evaluateAll(l => l.map(a => [a.getAttribute('href'), a.rel])); ok(JSON.stringify(links) === JSON.stringify(LINKS.map(l => [l, 'noopener noreferrer'])), `os links de Design de carrossel do perfil, em outra aba (${JSON.stringify(links)})`); ok(t.includes('@capas.boas') && /tire (os|um) print/i.test(t), 'o que não é link aparece só escrito, e a tela diz pra abrir e tirar os prints'); await captar('prints-0');
    await p.click(`${E} .voltar.dentro`); await p.waitForSelector(`${D} .nome-pasta:text-is("Estilos de carrossel")`); ok(/Faltam os prints/.test(await texto()) && !/Aprovado/.test(await texto()), 'na lista, ele diz "Faltam os prints", e não "Aprovado"'); await captar('lista-faltam-os-prints');
    ok(!/outro estilo/i.test(await texto()), 'e, sem nenhum estilo pronto, a tela não fala em "outro estilo"'); await p.click(`${E} [data-carrossel="criar"]`); await p.click(`${E} .partida:has-text("De um carrossel que admiro")`); await p.waitForSelector(MANDAR); ok(lerEstilos().length === 1, 'escolher de novo sem ter mandado nada continua o mesmo, em vez de deixar vários vazios');
  },
  // ---- sending, looking, taking away ----
  async mandar() {
    await escolherArquivo(p, MANDAR, [P[0], celular]); await quantos(2); await p.waitForFunction(() => /Falta 1 print/.test(document.querySelector('#sec-edicao .barra-do-post').innerText)); ok(await p.isDisabled(CRIAR) && await p.locator(`${E} .vaga-de-print`).count() === 1, 'dois de uma vez: falta 1, e ainda não dá pra criar'); await ate(p.waitForFunction(() => [...document.querySelectorAll('#sec-edicao .print img')].every(i => i.complete && i.naturalWidth)), 'e as miniaturas aparecem'); await captar('prints-2');
    // One that cannot be used in the middle of the others.
    await escolherArquivo(p, MANDAR, [P[1], pdf, P[2], heic, P[3]]); await quantos(5); await p.waitForSelector(`${E} .fotos-recusadas`); const r = await p.innerText(`${E} .fotos-recusadas`); ok(/carrossel\.pdf.*JPG, PNG ou WEBP/s.test(r) && /IMG_2031\.HEIC.*iPhone/s.test(r), `recusado no meio de vários: diz qual e por quê (${r.replace(/\n/g, ' ')})`); ok((await imagens()).join() === '1,2,3,4,5' && (await numerosNaTela()).join() === '1,2,3,4,5', 'e os outros entram, na ordem'); await p.waitForSelector(`${CRIAR}:enabled`); ok(await inteiroNaVista('.fotos-recusadas'), 'o recado aparece inteiro, sem rolar'); await captar('prints-com-recusado');
    ok(await p.isEnabled(CRIAR) && (await fortes()).join() === 'Criar meu estilo', `com 3 ou mais, criar liga e vira o botão principal (${await fortes()})`);
    await p.click(`${E} [data-tirar-print="2"]`); await quantos(4); ok((await imagens()).join() === '1,3,4,5' && (await numerosNaTela()).join() === '1,2,3,4', 'tirou um: os outros ficam, e a conta segue 1, 2, 3, 4'); await ate(foco(p, MANDAR), 'e o teclado continua dali');
    ok(await soltar([P[4], pdf]) === 'Solte os prints aqui', 'arrastando, a tela diz onde soltar'); await quantos(5); await p.waitForSelector(`${E} .fotos-recusadas`); ok(!/HEIC/.test(await p.innerText(`${E} .fotos-recusadas`)) && !(await p.evaluate(() => window.ESC.ultimoEstado.videos.length)), 'arrastar manda pra cá, e não vira vídeo'); await p.waitForTimeout(1700);
    // One of them never gets an answer: the page gives up on it after a while (here, a short one) and goes on.
    { const limites = await p.evaluateHandle(() => { const l = [], era = AbortSignal.timeout; AbortSignal.timeout = ms => { l.push(ms); return era.call(AbortSignal, 700); }; l.voltar = () => { AbortSignal.timeout = era; }; return l; });
      let k = 0; const muda = x => (++k === 1 ? undefined : x.continue()); await p.route('**/prints', muda); await escolherArquivo(p, MANDAR, [P[9], P[10]]); await ate(p.waitForFunction(() => document.querySelectorAll('#sec-edicao .print img').length === 6 && /print 10\.png.*Não consegui enviar\. Mande de novo\./s.test(document.querySelector('#sec-edicao .fotos-recusadas')?.innerText), null, { timeout: 6000 }), 'um envio que nunca responde: a tela desiste dele, diz qual, e o seguinte entra'); ok(await p.isEnabled(CRIAR), 'e criar volta a ligar'); ok((await limites.evaluate(l => l.join())).split(',').every(ms => ms === '60000'), 'o limite de cada um é de 60 s');
      await p.unroute('**/prints'); await limites.evaluate(l => l.voltar()); await tirar((await imagens()).slice(-1)); }
    { const gravacao = arq('aula.mp4'); fs.writeFileSync(gravacao, 'video'); let foram = 0; const contar = q => { if (q.method() === 'POST' && /prints$|upload$/.test(q.url())) foram++; }; p.on('request', contar); await soltar([gravacao, pdf]); await ate(p.waitForFunction(() => /aula\.mp4.*Isso é um vídeo\. Aqui entram só os prints; a gravação vai em Mandar gravação\./s.test(document.querySelector('#sec-edicao .fotos-recusadas')?.innerText), null, { timeout: 4000 }), 'uma gravação solta ali: diz onde ela vai'); await p.waitForSelector(`${E} .fotos-recusadas:has-text("carrossel.pdf")`); ok(foram === 1, `sem mandar o vídeo (${foram} envio)`); p.off('request', contar); ok(/Mande o print em JPG/.test(await p.innerText(`${E} .fotos-recusadas`)) && !/foto/i.test(await p.innerText(`${E} .fotos-recusadas`)), 'e as recusas daqui falam de print, e não de foto'); }
    // The sending drops for one of them.
    let n = 0; await p.route('**/prints', x => (++n === 1 ? x.abort() : x.continue())); await escolherArquivo(p, MANDAR, [P[5], P[6]]); await quantos(6); await p.waitForFunction(() => /print 6\.png.*Não consegui enviar/s.test(document.querySelector('#sec-edicao .fotos-recusadas')?.innerText)); ok(true, 'o envio de um caiu: ele diz qual, e o seguinte entra'); await p.unroute('**/prints');
    await escolherArquivo(p, MANDAR, [P[5]]); await quantos(7); ok(!(await visivel(p, `${E} .fotos-recusadas`)), 'mandou de novo: o recado sai'); await captar('prints-7');
    await escolherArquivo(p, MANDAR, P.slice(6, 11)); await quantos(10); await p.waitForSelector(`${E} .fotos-recusadas`); ok(/print 10\.png.*print 11\.png/s.test(await p.innerText(`${E} .fotos-recusadas`)) && /máximo/.test(await p.innerText(`${E} .fotos-recusadas`)) && juntando()[0].prints.length === 10, 'passou de 10: os que cabem entram, e diz quais ficaram de fora'); ok(!(await visivel(p, MANDAR)) && await p.isEnabled(CRIAR), 'com 10, não pede mais'); await captar('prints-10');
    // Two more in a row while the first is still going up.
    await tirar((await imagens()).slice(-3));
    let abre; const segura = new Promise(k => { abre = k; }); await p.route('**/prints', async x => { await segura; await x.continue().catch(() => {}); }); await soltar([P[7]]); await p.waitForFunction(() => /Enviando/.test(document.querySelector('#sec-edicao .barra-do-post').innerText)); ok(await p.isDisabled(CRIAR), 'enquanto um print sobe, criar espera: ele não fica pra trás'); await soltar([P[8]]); abre(); await quantos(9); ok(true, 'e o que foi solto no meio do envio também entra'); await p.unroute('**/prints');
  },
  // ---- left halfway ----
  async reabrir() {
    await tirar((await imagens()).slice(2));
    await p.reload(); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); ok(!await p.evaluate(() => window.ESC.ultimoEstado.estilosDeCarrossel.total) && !(await p.locator('#lista [data-chave*="estilo-de-carrossel"]').count()), 'começado, ele não conta como coisa esperando você');
    await abrirNaSala(p, 'edicao'); ok(/2 prints/.test(await p.innerText(`${E} .pasta[data-pasta="carrossel"]`)), 'a sala lembra que tem um pela metade'); await irPraPasta(); await captar('lista-com-rascunho'); ok((await fortes()).join() === 'Continuar', `e o botão principal é continuar (${await fortes()})`);
    await p.click(`${E} button:text-is("Continuar")`); await quantos(2); ok(/Falta 1 print/.test(await texto() + await p.innerText(`${E} .barra-do-post`)), 'reaberto, está onde parou'); await captar('rascunho-reaberto');
    // Two ways into it: from a carousel that waits for a style, and from the window that asks for one.
    await fecharASala(p); await p.click('#novo-carrossel'); await p.click('#pedir-carrossel label:has([data-visual="estilo"])'); ok(await visivel(p, '#nc-sem-estilo'), 'na janela de carrossel, ele não vale como estilo'); await p.keyboard.press('Escape');
    const id = (await chamar('api/carrosseis', { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'seguir' } })).id; await esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa === 'esperando-estilo', id); await abrirNaSala(p, 'edicao', id); await p.click(`${E} button:text-is("Criar o meu estilo")`); await quantos(2); ok(true, 'e o carrossel que espera um estilo leva até ele'); return id;
  },
  // ---- thrown away ----
  async cancelar() {
    const id = juntando()[0].id, pasta = path.join(dados, 'estilos-carrossel', id); let disse = ''; p.once('dialog', d => { disse = d.message(); d.dismiss(); }); await p.click(`${E} button:text-is("Cancelar este estilo")`); await p.waitForTimeout(200); ok(/prints/.test(disse) && juntando().length === 1, 'Cancelar pergunta antes, e dizer não deixa tudo como está');
    // The server does not take it while a print is going up: nothing is thrown away, and the print gets in.
    { let abre; const segura = new Promise(k => { abre = k; }); await p.route('**/prints', async x => { await segura; await x.continue().catch(() => {}); }); await p.route('**/recusar', x => x.fulfill({ status: 500, json: { erro: 'Caiu no meio.' } })); await soltar([P[4], P[5]]); await p.waitForFunction(() => /Enviando/.test(document.querySelector('#sec-edicao .barra-do-post').innerText)); p.once('dialog', d => d.accept()); await p.click(`${E} button:text-is("Cancelar este estilo")`); await p.waitForSelector('#aviso:has-text("Caiu no meio.")'); abre(); await ate(p.waitForFunction(() => document.querySelectorAll('#sec-edicao .print img').length === 4, null, { timeout: 5000 }), 'o cancelamento falhou: os prints que estavam subindo entram do mesmo jeito'); await p.unroute('**/prints'); await p.unroute('**/recusar'); }
    // Two left halfway: Continuar goes to the one with more prints, also when the other is newer.
    { const outro = (await chamar('api/estilos-de-carrossel', { de: 'referencia' })).id; await fetch(`${url}api/estilos-de-carrossel/${outro}/prints`, { method: 'POST', headers: { 'x-oficina': '1' }, body: fs.readFileSync(P[0]) }); await irPraPasta(); await p.waitForFunction(() => document.querySelectorAll('#sec-edicao .lado-detalhe .pasta').length === 2); await p.click(`${E} button:text-is("Continuar")`); await ate(quantos(4), 'com dois começados, Continuar abre o que tem mais prints'); await fetch(`${url}api/estilos-de-carrossel/${outro}`, { method: 'DELETE', headers: { 'x-oficina': '1' } }); await p.waitForTimeout(1700); }
    p.once('dialog', d => d.accept()); await p.click(`${E} button:text-is("Cancelar este estilo")`); await p.waitForSelector(`${D} .nome-pasta:text-is("Estilos de carrossel")`); ok(!lerEstilos().length && !fs.existsSync(pasta), 'dizer sim joga fora, com os prints'); await ate(p.waitForSelector(`${E} button:text-is("Criar meu estilo")`), 'e dá pra começar de novo');
  },
  // ---- drawing, approving and asking for a change, as in the other styles ----
  async desenhar(carrossel) {
    await chamar('api/marca', { cores: ['#b3361b'] }); await p.click(`${E} button:text-is("Criar meu estilo")`); await p.click(`${E} .partida:has-text("De um carrossel que admiro")`); await p.waitForSelector(MANDAR); await ate(p.waitForFunction(() => /cores.*sua marca/i.test(document.querySelector('#sec-edicao .lado-detalhe').innerText)), 'com cores na marca, diz que são elas que valem');
    await escolherArquivo(p, MANDAR, P.slice(0, 3)); await quantos(3); await p.waitForSelector(`${CRIAR}:enabled`); await p.click(CRIAR); await p.waitForSelector(`${E} .slide-exemplo`, { timeout: 60_000 }); const e = lerEstilos()[0]; ok(e.prints.length === 3 && e.rascunho.estado === 'pra-ver', 'criar manda pra Edição, e os oito slides chegam pra ver');
    await p.click(`${E} button:text-is("Aprovar")`); await esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa === 'aprovacao-pacote', carrossel, 60_000); ok(true, 'aprovado, o carrossel que esperava segue');
    await p.click(`${E} button:text-is("Pedir mudança")`); await p.fill(`${E} .mudanca textarea`, 'fundo mais escuro'); await p.click(`${E} .mudanca button.forte`); await p.waitForSelector(`${E} button:text-is("Aprovar")`, { timeout: 60_000 }); ok(/fundo mais escuro/.test(await texto()), 'pedir mudança funciona igual'); await p.click(`${E} button:text-is("Aprovar")`); await p.waitForSelector(`${E} button:text-is("Excluir")`);
    // Another one left halfway next to the approved ones: it cannot be chosen for a carousel.
    estiloPronto(app, 'Caderno'); await irPraPasta(); await p.click(`${E} button:text-is("Criar outro estilo")`); await p.click(`${E} .partida:has-text("De um carrossel que admiro")`); await escolherArquivo(p, MANDAR, [P[0]]); await quantos(1); await abrirNaSala(p, 'postagem', carrossel); await p.waitForSelector('#sec-postagem [data-trocar-estilo]'); const lista = await p.innerText('#sec-postagem [data-trocar-estilo]'); ok(/Caderno/.test(lista) && !/admiro/.test(lista) && juntando().length === 1, `um começado não aparece pra escolher num carrossel (${lista.replace(/\n/g, ', ')})`);
  },
  // ---- low and narrow windows ----
  async tamanhos() {
    await irPraPasta(); await p.click(`${D} .pasta:has-text("1 print")`); await quantos(1); await escolherArquivo(p, MANDAR, [...P.slice(1, 5), pdf]); await quantos(5); await p.waitForSelector(`${E} .fotos-recusadas`);
    // Something refused with the prints rolled down: what was said about it comes into view.
    await p.setViewportSize({ width: 1366, height: 650 }); await p.waitForTimeout(250); await p.evaluate(() => { document.querySelector('#sec-edicao .rolagem').scrollTop = 1e6; }); await escolherArquivo(p, MANDAR, [heic]); await p.waitForSelector(`${E} .fotos-recusadas:has-text("HEIC")`); await p.waitForTimeout(150); ok(await inteiroNaVista('.fotos-recusadas'), 'janela baixa, no fim dos prints: a recusa aparece à vista'); await captar('recusado-janela-baixa');
    for (const [w, h, nome] of [[1366, 650, 'baixa'], [390, 780, 'estreita'], [1440, 900, '']]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250); const r = await p.evaluate(() => { const c = document.querySelector('#sec-edicao .rolagem'), l = [...document.querySelectorAll('#sec-edicao .barra-do-post button')].map(b => b.getBoundingClientRect()); return { largura: c.scrollWidth <= c.clientWidth, botoes: l.filter(b => b.bottom <= innerHeight && b.top > 0 && b.left >= 0 && b.right <= innerWidth).length, altura: c.clientHeight }; }); ok(r.largura && r.botoes === 2, `${w}x${h}: nada passa da largura, e mandar e criar estão à vista (${JSON.stringify(r)})`); if (nome) await captar(`prints-janela-${nome}`); else await captar('prints-5');
    }
    app.desenhista.config.motor = 'opencode'; app.desenhista.giro++; await p.waitForFunction(() => /não enxerga imagens/.test(document.querySelector('#sec-edicao .barra-do-post').innerText)); ok(await p.isDisabled(CRIAR) && await visivel(p, `${E} button:text-is("Cancelar este estilo")`), 'começado com o Claude e aberto com outro agente: diz por que não dá, e ainda dá pra cancelar'); app.desenhista.config.motor = 'claude'; app.desenhista.giro++;
  },
};
let passo = 'abrir';
try {
  await p.goto(url); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); const rodar = (nome, ...mais) => { passo = nome; return PARTES[nome](...mais); };
  await rodar('deOnde'); await rodar('vazio'); await rodar('mandar'); const carrossel = await rodar('reabrir'); await rodar('cancelar'); await rodar('desenhar', carrossel); await rodar('tamanhos');
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await p.screenshot({ path: captura('fumaca-prints-erro') }).catch(() => {}); }
await terminar();
