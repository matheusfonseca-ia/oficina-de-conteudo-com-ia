// Smoke test of the final screen of a Tweet: one text with its bold and its count, none, one or two images (another option, a photo, a link, a
// search, the point that is not cut), the reminder of a photo of one's own, where it all came from, the warnings and the task before approving,
// another story and the other look, each with its undo. `--capturas=pasta` leaves the pictures there, in the two modes, with the slides really
// drawn; without it the renderer is fake. Fake Claude and downloads, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { RecusaDeImagem } from '../lib/baixar-imagem.mjs';
import { escreverPNG } from '../lib/png.mjs';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { CHAVE_PFM, iniciarPostForMeFalso } from '../tests/fixtures/postforme-falso.mjs';
import { abrir, abrirNaSala, captura, escolherArquivo, estiloPronto, fecharASala, ferramentas, pastaTemporaria } from './comum.mjs';

const pastaDasCapturas = process.argv.find(a => a.startsWith('--capturas='))?.slice(11); if (pastaDasCapturas) fs.mkdirSync(pastaDasCapturas, { recursive: true });
const so = process.argv.find(a => a.startsWith('--partes='))?.slice(9).split(',');
// ---- the internet: the first letter of the host says which picture, or which refusal ----
const cena = (w, h, ceu, chao, x0) => escreverPNG(w, h, (x, y) => (Math.hypot(x - w * x0, y - h * 0.42) < h * 0.2 ? [246, 214, 120] : y > h * 0.62 ? chao.map(c => c - ((x >> 5) % 2) * 14) : ceu.map(c => Math.min(255, c + Math.round(y / h * 60)))));
const FOTOS = { a: [1280, 860, [90, 120, 170], [120, 82, 60], 0.3], b: [1200, 900, [70, 130, 110], [60, 70, 90], 0.75], c: [1000, 1200, [170, 110, 100], [90, 60, 70], 0.5], d: [1400, 900, [120, 90, 160], [70, 60, 80], 0.2] }, prontas = {};
let segura = null; const pedidos = [];
async function baixarImagem({ endereco, pasta, larguraMinima, signal }) {
  signal?.throwIfAborted(); const { hostname } = new URL(endereco), letra = hostname.replace('www.', '')[0], caso = { p: 'pequena', s: 'sem-imagem', r: 'recusado' }[letra]; pedidos.push({ endereco, larguraMinima });
  if (segura) await segura.espera; if (caso) throw new RecusaDeImagem(caso);
  const [largura, altura, ...resto] = FOTOS[letra], arquivo = `web-${letra.repeat(12)}.png`; fs.mkdirSync(pasta, { recursive: true }); fs.writeFileSync(path.join(pasta, arquivo), prontas[letra] ||= cena(largura, altura, ...resto));
  return { arquivo, largura, altura, pagina: endereco, titulo: `Reportagem “${letra}” <b>sobre</b> a confeitaria` };
}
const W = l => `web-${l.repeat(12)}`, de = l => `https://${l}.example.com/materia`;

const pfm = await iniciarPostForMeFalso(); process.env.OFC_POSTFORME_URL = pfm.base;
const dados = pastaTemporaria('tweet'), { app, page: p, ok, esperar, ate, url, terminar } = await abrir({ dados, baixarImagem }); p.setDefaultTimeout(pastaDasCapturas ? 60_000 : 12_000);
if (!pastaDasCapturas) app.desenhista.runners.renderizar = app.carrosseis.renderizar = renderFalso();
const store = app.caixa.store, cs = app.carrosseis, { chamar, clicarDuasVezes, foco, visivel } = ferramentas({ nome: 'tweet', store, ok, ate, url }), P = '#sec-postagem', J = '#conferir';
const ver = s => visivel(p, s), texto = s => p.innerText(s), tema = claro => p.evaluate(c => window.ESC.tema(c), claro), quantos = s => p.locator(s).count();
async function captar(nome) {
  if (!pastaDasCapturas) return void await p.screenshot({ path: captura(`fumaca-tweet-${nome}`) });
  await p.mouse.move(2, 2);
  for (const modo of ['escuro', 'claro']) { await tema(modo === 'claro'); await p.waitForTimeout(250); await p.screenshot({ path: path.join(pastaDasCapturas, `${nome}-${modo}.png`) }); } await tema(false);
}
const RESPOSTAS = { BUSCAR: { slides: [{ id: 's1', mostra: 'a confeitaria', enderecos: [de('a'), de('b')] }, { id: 's3', mostra: 'o caderno', enderecos: [de('c')] }], fotoSua: [{ id: 's5', oque: 'o seu caderno de pedidos' }] },
  ARTE: { slides: [{ id: 's1', imagens: [W('a')], opcoes: [W('b')] }, { id: 's3', imagens: [W('c')] }] }, CONFERIR: { problemas: [{ slide: 's2', frase: 'no balcão', oQueAPaginaDiz: '', gravidade: 'não achei' }], naoAbriu: [] }, CORRIGIR: { slides: [] }, ESCOLHER: { slides: [] } };
const responde = (mais = {}) => { process.env.OFC_TEST_CARROSSEL = JSON.stringify({ ...RESPOSTAS, ...mais }); };
const NADA = { BUSCAR: { slides: [] }, ARTE: { slides: [] }, CONFERIR: { problemas: [], naoAbriu: [] } };
let id; const doServidor = () => p.evaluate(async i => (await fetch(`/api/carrosseis/${i}`)).json(), id), slide = async n => (await doServidor()).slides[n - 1];
const naAprovacao = i => esperar(x => { const v = window.ESC.ultimoEstado?.videos.find(y => y.id === x); return v?.etapa === 'aprovacao-pacote' && !v.trabalhando; }, i, 120_000);
// The picture on the screen is the one of now, and what is locked while something is saved or drawn is free again.
const assentar = () => esperar(async i => { const c = await (await fetch(`/api/carrosseis/${i}`)).json(), img = document.querySelector('#sec-postagem .slide-atual img'), b = document.querySelector('#sec-postagem [data-trava]'); return !c.pendente && b && !b.disabled && img?.complete && c.slides.some(s => img.src.includes(`v=${s.digital}`)); }, id, 90_000);
const criar = async (tema, corpo = {}) => { id = (await chamar('api/carrosseis', { de: 'tema', texto: tema, objetivo: 'ensinar', chamada: { para: 'seguir' }, visual: 'tweet', ...corpo })).id; await naAprovacao(id); await abrirNaSala(p, 'postagem', id); await p.waitForSelector(`${P} .slide-atual img`); await assentar(); return id; };
const irPro = async n => { await p.click(`${P} .tira [data-slide] >> nth=${n - 1}`); await p.waitForFunction(x => new RegExp(`Slide ${x} de`).test(document.querySelector('#sec-postagem .passar').textContent), n); };
const CAMPO = `${P} [data-campo-slide="texto"]`, conta = () => texto(`${P} .conta-letras`), acao = n => `${P} [data-slide-acao="${n}"]`, ferramenta = n => `${P} [data-ferramenta="${n}"]`, vaga = n => `${P} [data-vaga="${n}"]`, opcao = l => `${P} .imagens-do-slide [data-usar-foto="${W(l)}"]`;
const selecionar = (de, ate) => p.evaluate(([s, a, b]) => { const c = document.querySelector(s); c.focus(); c.setSelectionRange(a, b); }, [CAMPO, de, ate]), selecao = () => p.evaluate(s => { const c = document.querySelector(s); return document.activeElement === c ? c.value.slice(c.selectionStart, c.selectionEnd) : 'sem foco'; }, CAMPO);
// What the server of the next version answers: which slide is the task. Here it is put in the answers that the page gets.
let tarefa = null, enxerto = null;
await p.route(/\/api\/carrosseis\/[^/]+(\/(mudar|link|buscar|visual|historia|desfazer|pedir))?$/, async x => { try { const r = await x.fetch(), j = await r.json(); if (j.slides) { if (tarefa && j.slides.some(s => s.id === tarefa.slide)) j.tarefa = tarefa; enxerto?.(j); } await x.fulfill({ response: r, json: j }); } catch { await x.abort().catch(() => {}); } });
const relerPagina = async () => { await p.reload(); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await abrirNaSala(p, 'postagem', id); await p.waitForSelector(`${P} .slide-atual img`); await assentar(); };

const PARTES = {
  async texto() {
    responde(); await criar('Vender bolo por encomenda');
    ok(await quantos(`${P} [data-campo-slide]`) === 1 && /Texto do slide 1/.test(await texto(`${P} .do-texto`)) && !/capa/i.test(await texto(P)), 'um campo só, e ninguém fala em capa'); ok(!(await quantos(`${P} [data-trocar-estilo]`)), 'a lista de estilos não aparece num Tweet'); await captar('uma-imagem');
    await irPro(4); await p.fill(CAMPO, 'Primeiro parágrafo com três palavras.\n\nSegundo parágrafo.'); ok(await conta() === '57 de 400', `o contador vai até 400 sem imagem (${await conta()})`);
    await selecionar(9, 18); await p.click(acao('negrito')); ok(await p.inputValue(CAMPO) === 'Primeiro **parágrafo** com três palavras.\n\nSegundo parágrafo.' && await selecao() === 'parágrafo', `Negrito marca a seleção, e ela continua lá (${await selecao()})`); ok(await conta() === '57 de 400', 'os ** não contam');
    ok(await p.getAttribute(acao('negrito'), 'aria-pressed') === 'true', 'o botão diz que ali já é negrito'); await p.click(acao('negrito')); ok(await p.inputValue(CAMPO) === 'Primeiro parágrafo com três palavras.\n\nSegundo parágrafo.' && await selecao() === 'parágrafo', 'clicado de novo, desmarca, sem perder o cursor');
    await p.keyboard.press('ControlOrMeta+b'); ok(/\*\*parágrafo\*\*/.test(await p.inputValue(CAMPO)), 'o atalho do teclado faz o mesmo'); await p.keyboard.press('ControlOrMeta+z'); ok(!/\*\*/.test(await p.inputValue(CAMPO)), 'e desfazer do teclado volta'); await p.keyboard.press('ControlOrMeta+b');
    await p.waitForTimeout(2600); ok(await selecao() === 'parágrafo', 'a leitura do estado não tira a seleção'); await assentar(); ok((await slide(4)).campos.texto === 'Primeiro **parágrafo** com três palavras.\n\nSegundo parágrafo.', 'e os parágrafos e o negrito ficam guardados');
    // Saving makes the picture, the warnings and the captions change around the text: the field she is in stays the same one, with its undo.
    await p.evaluate(s => { document.querySelector(s).dataset.eu = '1'; }, CAMPO); { const n = (await p.inputValue(CAMPO)).length; await selecionar(n, n); } await p.keyboard.type(' E mais uma frase, bem comprida' + '!'.repeat(330)); await assentar(); await p.waitForSelector(`${P} .do-texto .aviso-do-slide`); await p.waitForTimeout(1700); ok(await p.evaluate(s => document.querySelector(s).dataset.eu === '1' && document.activeElement === document.querySelector(s), CAMPO), 'salvou e avisou, e o campo em que ela escreve continua o mesmo');
    { const n = (await p.inputValue(CAMPO)).length; await p.keyboard.press('ControlOrMeta+z'); const v = await p.inputValue(CAMPO); ok(v.length < n && v.startsWith('Primeiro **parágrafo**'), `então o desfazer do teclado ainda volta o que ela escreveu (${n} e ${v.length} letras)`); } await assentar();
    await p.fill(CAMPO, 'a'.repeat(300)); await assentar(); ok(!(await ver(`${P} .conta-letras.passou`)), '300 letras cabem sem imagem'); await p.click(ferramenta('link')); await p.fill(`${P} [data-no-slide="link"] input`, 'd.example.com/materia'); await p.keyboard.press('Enter'); await esperar(() => /de 240/.test(document.querySelector('#sec-postagem .conta-letras').textContent), null); await assentar();
    ok(await ver(`${P} .conta-letras.passou`) && await conta() === '300 de 240' && (await slide(4)).campos.texto.length === 300, 'entrou uma imagem: cabem 240, a tela avisa e nada é cortado'); ok(/passou 60 letras/.test(await texto(`${P} .do-texto .aviso-do-slide`)), 'com o motivo em cima do texto'); await captar('texto-nao-coube');
    await p.click(acao('sem-imagem')); await assentar(); ok(/de 400/.test(await conta()), 'tirou a imagem, volta pra 400'); await p.fill(CAMPO, 'Em um ano, foram **300 bolos** por encomenda.'); await assentar();
  },
  async ordem() {
    const ids = async () => (await doServidor()).slides.map(s => s.id), antes = await ids(); await irPro(1); ok(!(await p.isDisabled(acao('depois'))) && await p.isDisabled(acao('antes')) && !(await p.isDisabled(acao('tirar'))), 'o primeiro slide também pode mudar de lugar e sair');
    await p.click(acao('depois')); await assentar(); ok((await ids()).join() === [antes[1], antes[0], ...antes.slice(2)].join() && /Slide 2 de 6/.test(await texto(`${P} .passar`)), 'e continua na tela no lugar novo'); await p.click(acao('antes')); await assentar();
    await irPro(6); ok(!(await quantos(`${P} [data-novo-slide]`)), 'slide novo não pergunta o tipo'); await p.click(acao('novo')); await p.waitForFunction(() => /Slide 7 de 7/.test(document.querySelector('#sec-postagem .passar').textContent)); ok(await p.inputValue(CAMPO) === '', 'e nasce vazio, já na tela'); await ate(foco(p, CAMPO), 'com o cursor no texto'); ok(/está sem texto/.test(await texto(`${P} .do-texto`)), 'com o aviso de que falta o texto'); await captar('slide-novo');
    p.once('dialog', d => { ok(false, 'slide vazio sai sem perguntar'); d.accept(); }); await p.click(acao('tirar')); await assentar(); p.removeAllListeners('dialog'); ok((await ids()).join() === antes.join(), 'tirar o vazio não pergunta nada');
  },
  async imagens() {
    await irPro(1); ok(await ver(`${vaga(0)} img`) && await ver(`${opcao('b')} img`), 'a imagem do slide e cada opção da internet aparecem em miniatura'); ok(await p.locator(`${opcao('b')} img`).evaluate(i => i.complete && i.naturalWidth === 1200), 'e a miniatura abre');
    await p.click(opcao('b')); await assentar(); ok((await slide(1)).foto === W('b') && !(await doServidor()).desfazer, 'clicar troca a imagem, sem o Claude');
    await p.click(vaga(1)); await p.click(opcao('a')); await assentar(); { const s = await slide(1); ok(s.foto === W('b') && s.segunda?.foto === W('a'), 'a segunda imagem entra do lado'); } ok(await quantos(`${P} [data-vaga]`) === 2, 'duas imagens, duas vagas');
    await p.locator(`${P} [data-ponto] img`).evaluate(i => i.decode()); await p.locator(`${P} [data-ponto]`).scrollIntoViewIfNeeded(); { const c = await p.locator(`${P} [data-ponto] img`).boundingBox(); await p.mouse.click(c.x + c.width * 0.25, c.y + c.height * 0.5); } await assentar(); { const { x, y } = (await slide(1)).segunda.enquadramento; ok(Math.abs(x - 25) <= 2 && Math.abs(y - 50) <= 2, `num par, o ponto que não pode ser cortado se escolhe na foto (${x}, ${y})`); }
    await p.focus(`${P} [data-ponto]`); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await assentar(); { const { x } = (await slide(1)).segunda.enquadramento; ok(x > 28, `e pelo teclado (${x})`); } await ate(foco(p, `${P} [data-ponto]`), 'sem perder o foco'); await captar('duas-imagens');
    await p.click(vaga(0)); await p.click(acao('sem-imagem')); await assentar(); { const s = await slide(1); ok(s.foto === W('a') && !s.segunda && s.enquadramento.x > 28, 'tirar a primeira deixa a segunda no lugar, com o ponto dela'); }
    const arq = path.join(dados, 'mesa.png'); fs.writeFileSync(arq, cena(1100, 1400, [200, 190, 170], [120, 100, 80], 0.6)); await escolherArquivo(p, `${P} [data-arquivo="foto-do-slide"]`, arq); await esperar(async i => (await (await fetch(`/api/carrosseis/${i}`)).json()).slides[0].foto === 'f1', id); await assentar(); ok(true, 'arquivo novo entra no slide e nas fotos dele');
    await p.click(vaga(1)); await p.click(opcao('b')); await assentar(); await p.click(ferramenta('fotos')); await p.click(`${P} .fotos-pra-escolher [data-usar-foto="f1"]`); await ate(p.waitForSelector('#aviso:has-text("já está neste slide")'), 'a mesma foto nos dois lugares é recusada, com o motivo'); await p.click(vaga(1)); await p.click(acao('sem-imagem')); await assentar();
  },
  async link() {
    await irPro(1); const antes = (await slide(1)).foto; await p.click(vaga(0)); await p.click(ferramenta('link')); await ate(foco(p, `${P} [data-no-slide="link"] input`), 'Colar um link abre o campo, com o cursor nele'); const L = `${P} [data-no-slide="link"]`;
    for (const [endereco, frase] of [['pequena.example.com/x', 'pequena demais'], ['sem.example.com', 'Não achei imagem'], ['recusa.example.com', 'não deixou baixar']]) { await p.fill(`${L} input`, endereco); await p.click(`${L} button.usar`); await p.waitForSelector(`${L} .erro:has-text("${frase}")`); ok(await p.inputValue(`${L} input`) === endereco, `recusa ali mesmo, com o link no lugar: ${frase}`); }
    ok((await slide(1)).foto === antes, 'e nada muda no slide'); await captar('link-recusado');
    await p.waitForTimeout(2000); ok(await p.inputValue(`${L} input`) === 'recusa.example.com' && await ver(`${L} .erro`), 'a leitura do estado não apaga o link nem a recusa');
    let soltar; segura = { espera: new Promise(r => { soltar = r; }) }; await p.fill(`${L} input`, 'c.example.com/materia'); await p.keyboard.press('Enter'); await p.waitForSelector(`${L} :text("Baixando")`); ok(await p.isDisabled(`${P} [data-acao="aprovar"]`), 'enquanto baixa, não dá pra aprovar'); await irPro(2); await p.fill(CAMPO, 'Escrevi **isto** durante o download.'); segura = null; soltar(); await esperar(async i => (await (await fetch(`/api/carrosseis/${i}`)).json()).slides[0].foto === `web-${'c'.repeat(12)}`, id); await assentar();
    ok(pedidos.at(-1).endereco === 'https://c.example.com/materia', 'o https:// é completado'); ok((await slide(2)).campos.texto === 'Escrevi **isto** durante o download.' && /Slide 2 de/.test(await texto(`${P} .passar`)), 'e o que foi escrito em outro slide enquanto isso não se perde'); await irPro(1); ok(!(await ver(L)), 'deu certo, o campo fecha');
  },
  async buscar() {
    await irPro(4); await p.click(ferramenta('buscar')); const B = `${P} [data-no-slide="buscar"]`; ok(/Usa o Claude/.test(await texto(B)) && /desfazer/i.test(await texto(B)), 'Buscar outra diz que gasta o Claude e que dá pra desfazer'); await p.click(`${B} button.usar`); await p.waitForSelector(`${B} .erro`); ok(/Escreva o que você quer ver/.test(await texto(`${B} .erro`)), 'e pede o que ele quer ver'); await captar('buscar-outra');
    const antes = await doServidor(), legendas = JSON.stringify(store.carregar(id).postagem); responde({ BUSCAR: { slides: [{ id: 's4', mostra: 'x', enderecos: [de('d')] }] }, ARTE: { slides: [{ id: 's4', imagens: [W('d')], opcoes: [] }] } });
    let soltar; segura = { espera: new Promise(r => { soltar = r; }) }; await p.fill(`${B} :is(input, textarea)`, 'uma bancada cheia de bolos'); await p.click(`${B} button.usar`); await p.waitForSelector(`${P} .trabalho:has-text("Buscando imagens")`); ok(/slide 4/i.test(await texto(`${P} .andando`)) && /Slide 4 de/.test(await texto(`${P} .passar`)), 'mostra o andamento, e em qual slide'); await captar('buscando'); segura = null; soltar(); await naAprovacao(id); await assentar();
    const c = await doServidor(); ok(c.slides[3].foto === W('d') && c.slides.every((s, i) => i === 3 || s.digital === antes.slides[i].digital) && JSON.stringify(store.carregar(id).postagem) === legendas, 'só aquele slide muda, e as legendas ficam');
    ok(await ver(`${P} [data-acao="desfazer-carrossel"]:has-text("Desfazer a busca de imagem")`), 'Desfazer diz o que desfaz'); p.once('dialog', d => d.accept()); await p.click(`${P} [data-acao="desfazer-carrossel"]`); await esperar(async i => (await (await fetch(`/api/carrosseis/${i}`)).json()).slides[3].foto === null, id); await assentar(); ok(true, 'e volta');
    // Nothing found, twice in a row: having read the message of the first time does not hide the one of the second.
    responde(NADA); for (const vez of ['a primeira', 'a segunda']) { await irPro(4); if (!await ver(B)) await p.click(ferramenta('buscar')); await p.fill(`${B} textarea`, `outra coisa, ${vez}`); await p.click(`${B} button.usar`); await p.waitForSelector(`${P} .andando`); await naAprovacao(id); await assentar(); await ate(p.waitForSelector(`${P} .recado-geral:has-text("Não achei uma imagem boa")`, { timeout: 4000 }), `busca sem resultado: a tela diz, ${vez} vez`); if (await ver(acao('li-o-recado'))) await p.click(acao('li-o-recado')); }
    responde();
  },
  async fotoSua() {
    await irPro(5); const F = `${P} .foto-sua`; ok(/Aqui cabe uma foto sua: o seu caderno de pedidos/.test(await texto(F)), 'o slide que pede uma foto do dono diz qual'); await p.locator(`${P} .do-texto`).evaluate(c => { c.closest('.rolagem').scrollTop = 0; }); await captar('foto-sua');
    await p.click(acao('dispensar-foto')); await p.waitForSelector(F, { state: 'detached' }); await relerPagina(); await irPro(5); ok(!(await quantos(F)), 'dispensado, não volta nem recarregando'); cs.guardar(id, c => { c.slides[4].fotoSua = 'o seu caderno de pedidos'; }); await relerPagina(); await irPro(5);
    await escolherArquivo(p, `${F} [data-arquivo]`, path.join(dados, 'mesa.png')); await p.waitForSelector(F, { state: 'detached' }); await assentar(); ok(/^f\d/.test((await slide(5)).foto), 'mandou a foto ali mesmo: ela entra e o lembrete sai');
  },
  async veio() {
    const V = `${P} [data-dobra="veio"]`; ok(await ver(`${V} summary`) && !(await p.locator(V).evaluate(d => d.open)), 'De onde veio começa recolhido'); await p.click(`${V} summary`); await p.waitForTimeout(1800); ok(await p.locator(V).evaluate(d => d.open), 'e continua aberto quando a tela é lida de novo');
    const t = await texto(V), links = await p.locator(`${V} a`).evaluateAll(l => l.map(a => [a.getAttribute('href'), a.target, a.rel])); ok(/trocou o balcão pela encomenda/.test(t) && /vendia bolo no balcão em 2019/.test(t), 'a história e os fatos');
    ok(links.some(l => l[0] === 'https://jornal.example.com/confeiteira-1') && links.some(l => l[0] === de('c')) && links.every(l => /^https?:/.test(l[0]) && l[1] === '_blank' && l[2] === 'noopener noreferrer'), `cada fato e cada imagem com a página, em outra aba (${links.length})`); ok(/<b>sobre<\/b>/.test(t), 'o título que vem de fora é só texto'); await p.locator(V).scrollIntoViewIfNeeded(); await captar('de-onde-veio');
    enxerto = j => { j.fatos = [{ fato: 'Fato <img src=x onerror=alert(1)>', link: 'javascript:alert(1)', pagina: 'P' }]; for (const r of Object.values(j.daWeb)) r.pagina = 'javascript:alert(2)'; }; await relerPagina(); ok(!(await p.locator(`${P} a[href^="javascript"], ${V} img`).count()), 'endereço que não é http(s) não vira link, e código vira texto'); enxerto = null; await relerPagina();
  },
  async avisos() {
    cs.guardar(id, c => { const s = c.slides[2]; c.naoAchei = { [s.id]: { texto: s.campos.texto, frases: ['cada encomenda num caderno'] } }; }); await relerPagina(); await irPro(4); await p.fill(CAMPO, 'b'.repeat(420)); await assentar();
    const A = `${P} .conferir-antes`, com = (await doServidor()).slides.flatMap((s, i) => (s.avisos.length ? [i + 1] : [])); ok(com.length === 2, `há avisos em dois slides (${com})`); ok(com.join() === (await p.locator(`${A} [data-slide]`).allInnerTexts()).map(t => t.match(/\d+/)[0]).join(), 'a tela diz quais, sem precisar procurar'); await p.click(`${A} [data-slide] >> nth=0`); ok(new RegExp(`Slide ${com[0]} de`).test(await texto(`${P} .passar`)) && /Não achei isto na fonte/.test(await texto(`${P} .aviso-do-slide`)), 'e o clique leva ao slide, com o motivo'); await captar('avisos');
    { const onde = async () => (await p.locator(`${P} .passar .seta >> nth=1`).boundingBox()).y, y = []; for (const n of [2, 3, 4, 5]) { await irPro(n); y.push(await onde()); } ok(new Set(y).size === 1, `as setas não saem do lugar de um slide pro outro, com ou sem aviso (${y})`); await irPro(com[0]); }
    const B = `${P} [data-acao="aprovar"]`; await p.click(B); await p.waitForSelector(`${J}.aberta`); const t = await texto(J); ok(/2 slides/.test(t) && com.every(n => new RegExp(`Slide ${n}\\b`).test(t)) && store.carregar(id).etapa === 'aprovacao-pacote', 'aprovar com aviso pergunta antes, e diz quantos e em quais slides'); await captar('confirmar-avisos');
    await p.keyboard.press('Escape'); await p.waitForSelector(J, { state: 'hidden' }); await ate(foco(p, B), 'Esc desiste, e o foco volta pro botão'); await p.waitForTimeout(700); await clicarDuasVezes(p, B, 180); await p.waitForTimeout(300); ok(await ver(`${J}.aberta`) && store.carregar(id).etapa === 'aprovacao-pacote', 'dois cliques em Aprovar: a janela abre e fica, sem aprovar'); await p.keyboard.press('Escape').catch(() => {}); await p.waitForSelector(J, { state: 'hidden' }); await p.waitForTimeout(700); await p.click(B); await p.click(`${J} [data-ir-pro-slide] >> nth=1`); await p.waitForSelector(J, { state: 'hidden' }); ok(new RegExp(`Slide ${com[1]} de`).test(await texto(`${P} .passar`)) && store.carregar(id).etapa === 'aprovacao-pacote', 'dali dá pra ir no slide sem aprovar');
  },
  async tarefa() {
    const FRASE = 'Hoje, anote cada pedido num caderno só.'; tarefa = { slide: (await slide(5)).id, frase: FRASE }; await relerPagina(); await irPro(5); const T = `${P} .da-tarefa`; ok((await texto(T)).startsWith('Você é quem entende do assunto. Confira se é isso mesmo que você recomenda:') && (await texto(T)).includes(FRASE), 'no slide da tarefa, o que o post manda fazer'); ok((await p.locator(`${T} a`).evaluateAll(l => l.map(a => a.href))).some(h => h.startsWith('https://jornal.example.com/')), 'com o link das páginas'); await captar('tarefa'); await irPro(1); ok(!(await quantos(T)), 'só naquele slide');
    await p.click(`${P} [data-acao="aprovar"]`); await p.waitForSelector(`${J}.aberta`); const t = await texto(J); ok(t.includes('É isso mesmo que você recomenda? Dá pra fazer hoje?') && t.includes(FRASE), 'ao aprovar, pergunta as duas coisas'); await captar('confirmar-tarefa');
    await p.click(`${J} button.forte`); await esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).etapa === 'pronto-pra-postar', id); ok(true, 'e, conferido, aprova'); await p.waitForTimeout(700); await p.click(`${P} [data-acao="voltar-pra-aprovacao"]`); await naAprovacao(id); await assentar(); tarefa = null;
  },
  async historia() {
    enxerto = j => { j.recado = 'A história é parecida com o tema, mas não é igual. Se não servir, use Contar outra história.'; }; await relerPagina(); ok(await ver(`${P} .recado-geral [data-slide-acao="outra-historia"]`), 'o recado que fala em outra história traz o botão do lado'); await captar('recado-com-outra-historia'); enxerto = null;
    const antes = (await doServidor()).slides[0].campos.texto; await p.click(`${P} .recado-geral [data-slide-acao="outra-historia"]`); await p.waitForSelector(`${J}.aberta`); const t = await texto(J); ok(/Claude/.test(t) && /10 minutos/.test(t) && /desfazer/i.test(t), 'a confirmação diz que usa o Claude, quanto leva e que dá pra desfazer'); await p.fill(`${J} textarea`, 'a do sapateiro da minha rua'); await captar('confirmar-outra-historia');
    await p.keyboard.press('Escape'); await relerSemRecarregar(); await abrirDobra(); await p.click(`${P} [data-dobra="refazer"] [data-slide-acao="outra-historia"]`); ok(await p.inputValue(`${J} textarea`) === 'a do sapateiro da minha rua', 'desistir não perde a dica');
    const trava = path.join(dados, 'espera'); fs.writeFileSync(trava, ''); process.env.OFC_TEST_ESPERAR = JSON.stringify({ APURAR: trava }); responde({ ...NADA, BUSCAR: RESPOSTAS.BUSCAR }); await p.click(`${J} button.forte`); await p.waitForSelector(`${P} .trabalho:has-text("Apurando a história")`); ok(store.carregar(id).outraHistoria?.dica === 'a do sapateiro da minha rua', 'a dica vai junto'); ok(await ver(`${P} .slide-atual img`), 'e os slides de agora continuam na tela'); await captar('apurando');
    fs.rmSync(trava); delete process.env.OFC_TEST_ESPERAR; await naAprovacao(id); await assentar(); ok(/sapateiro/.test((await doServidor()).slides[0].campos.texto) && (await p.inputValue(CAMPO)).includes('sapateiro'), 'outra história, e o texto novo na tela');
    ok(await ver(`${P} [data-acao="desfazer-carrossel"]:has-text("Desfazer a troca de história")`), 'Desfazer diz que é da história'); p.once('dialog', d => d.accept()); await p.click(`${P} [data-acao="desfazer-carrossel"]`); await esperar(async ([i, t0]) => (await (await fetch(`/api/carrosseis/${i}`)).json()).slides[0].campos.texto === t0, [id, antes]); await assentar(); ok(true, 'e devolve a de antes');
  },
  async visual() {
    await abrirDobra(); const T = `${P} [data-slide-acao="trocar-visual"]`; ok(await p.isDisabled(T) && /Crie o seu estilo primeiro/.test(await texto(`${P} [data-dobra="refazer"]`)), 'sem estilo aprovado, Trocar o visual fica desligado, com o motivo'); await p.locator(T).scrollIntoViewIfNeeded(); await captar('trocar-visual-desligado');
    estiloPronto(app, 'Caderno'); await esperar(() => !!window.ESC.ultimoEstado.estilosDeCarrossel.aprovados, null); await p.waitForSelector(`${T}:not(:disabled)`); await p.click(T); await p.waitForSelector(`${J}.aberta`); const t = await texto(J); ok(/Claude/.test(t) && /5 a 8 minutos/.test(t) && /desfazer/i.test(t), 'com um, pergunta antes: Claude, tempo e desfazer'); await captar('confirmar-visual'); responde(NADA); await p.click(`${J} button.forte`);
    await esperar(async i => (await (await fetch(`/api/carrosseis/${i}`)).json()).visual === 'estilo', id, 60_000); await naAprovacao(id); await assentar(); ok(await quantos(`${P} [data-trocar-estilo]`) === 1 && await ver(`${P} [data-campo-slide="titulo"]`), 'vira Meu estilo, com os campos e a lista de estilos dele'); ok(await ver(ferramenta('link')) && await ver(ferramenta('buscar')), 'e Colar um link e Buscar outra também estão lá'); ok(await ver(`${P} [data-dobra="veio"]`), 'De onde veio continua'); await captar('meu-estilo');
    await p.click(ferramenta('link')); await p.fill(`${P} [data-no-slide="link"] input`, 'b.example.com'); await p.keyboard.press('Enter'); await p.waitForSelector(`${opcao('b')}[aria-pressed="true"]`); await assentar(); ok((await slide(1)).foto === W('b'), 'colar um link em Meu estilo põe a imagem no slide'); await captar('meu-estilo-com-link');
    ok(await ver(`${P} [data-acao="desfazer-carrossel"]:has-text("Desfazer a troca de visual")`), 'Desfazer diz que é do visual'); p.once('dialog', d => d.accept()); await p.click(`${P} [data-acao="desfazer-carrossel"]`); await p.waitForSelector(CAMPO); await assentar(); ok((await doServidor()).visual === 'tweet', 'e o Tweet volta inteiro');
  },
  // Pasted text: the story and the task are the owner's, so nobody asks whether he recommends it.
  async colado() {
    responde(NADA); await criar('', { de: 'texto', texto: 'Eu vendia bolo no balcão.\n\nHoje vendo por encomenda.' }); tarefa = { slide: (await slide(5)).id, frase: 'Anote os pedidos.' }; await relerPagina(); await irPro(5); ok(!(await quantos(`${P} .da-tarefa`)) && !(await quantos(acao('outra-historia'))), 'num texto colado não há tarefa pra conferir nem outra história');
    for (const [i, s] of (await doServidor()).slides.entries()) if (s.avisos.length) { await irPro(i + 1); await p.fill(CAMPO, `Slide ${['um', 'dois', 'três', 'quatro', 'cinco', 'seis'][i]}, do meu jeito.`); await assentar(); }
    ok(!(await doServidor()).slides.some(s => s.avisos.length), 'sem nenhum aviso nos slides');
    ok(/ficou sem imagem/.test(await texto(`${P} .recado-geral`)), 'o recado da capa sem imagem está à vista'); await p.click(`${P} [data-acao="aprovar"]`); await p.waitForSelector(`${J}.aberta`); ok(/ficou sem imagem/.test(await texto(J)), 'quem não disse que leu o recado vê ele ao aprovar'); await p.keyboard.press('Escape'); await p.waitForTimeout(700); await p.click(acao('li-o-recado')); await p.waitForSelector(`${P} .recado-geral`, { state: 'detached' }); await p.click(`${P} [data-acao="aprovar"]`); await esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).etapa === 'pronto-pra-postar', id); ok(!(await ver(J)), 'lido o recado e sem aviso, aprovar é um clique só'); tarefa = null;
  },
  // From the request to the approval: every step has its words in the column, in the room and on its TV.
  async andamento() {
    await fecharASala(p); await p.evaluate(() => { window.__tv = {}; for (const [k, s] of Object.entries(window.ESC.salas)) { const era = s.tela.desenhar.bind(s.tela); s.tela.desenhar = d => { window.__tv[k] = d.linha; return era(d); }; } });
    const trava = n => path.join(dados, `espera-${n}`), CHAMADAS = { APURAR: ['Apurando a história', 'roteiro'], CONFERIR: ['Conferindo a história nas páginas', 'roteiro'], BUSCAR: ['Buscando imagens', 'edicao'] }; for (const n of Object.keys(CHAMADAS)) fs.writeFileSync(trava(n), '');
    process.env.OFC_TEST_ESPERAR = JSON.stringify(Object.fromEntries(Object.keys(CHAMADAS).map(n => [n, trava(n)]))); responde({ CONFERIR: { problemas: [], naoAbriu: [] } }); id = (await chamar('api/carrosseis', { de: 'tema', texto: 'O andamento', objetivo: 'ensinar', chamada: { para: 'seguir' }, visual: 'tweet' })).id;
    for (const [n, [frase, sala]] of Object.entries(CHAMADAS)) {
      await ate(p.waitForSelector(`#lista [data-chave="andando:${id}"]:has-text("${frase}")`), `coluna: ${frase}`); await ate(p.waitForFunction(([s, f]) => window.__tv[s]?.includes(f), [sala, frase]), `TV: ${frase}`);
      await p.click(`#lista [data-chave="andando:${id}"]`); await ate(p.waitForSelector(`#sec-${sala}:has-text("${frase}")`), `sala: ${frase}`); await captar(`andamento-${n.toLowerCase()}`); await fecharASala(p); fs.rmSync(trava(n));
    }
    delete process.env.OFC_TEST_ESPERAR; await naAprovacao(id);
  },
  async janelaBaixa() {
    await abrirNaSala(p, 'postagem', id); await assentar(); await irPro(1);
    for (const [w, h] of [[1280, 620], [1024, 700], [390, 844]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300); ok(await p.evaluate(() => { const c = document.querySelector('#sala-corpo'), b = document.querySelector('#sec-postagem .barra-do-post button.forte').getBoundingClientRect(); return c.scrollWidth <= c.clientWidth && b.top >= 0 && b.bottom <= innerHeight && [...document.querySelectorAll('#sec-postagem *')].filter(x => x.checkVisibility()).every(x => x.getBoundingClientRect().right <= innerWidth + 1); }), `${w}x${h}: nada passa da largura, e Aprovar fica à vista`); await captar(`janela-${w}x${h}`); }
    await p.setViewportSize({ width: 1440, height: 900 });
  },
  // Through Post for Me the same question comes before anything leaves, and what goes is what was ticked when she clicked.
  async publicar() {
    cs.guardar(id, c => { const s = c.slides[1]; c.naoAchei = { [s.id]: { texto: s.campos.texto, frases: ['no balcão'] } }; }); await chamar('api/conexoes', { servico: 'postForMe', chave: CHAVE_PFM }); await relerPagina(); await p.waitForSelector(`${P} .publicar .rede`); await p.check(`${P} .rede:has-text("Instagram") input`);
    const B = `${P} [data-acao="publicar"]`; await p.click(B); await p.waitForSelector(`${J}.aberta`); ok(/Antes de publicar/.test(await texto(J)) && /Um slide tem aviso/.test(await texto(J)) && await texto('#conferir-sim') === 'Publicar assim mesmo' && !pfm.posts.length, 'publicar com aviso também pergunta antes, e nada sai ainda'); await captar('confirmar-publicar'); await p.click('#conferir-nao'); await p.waitForTimeout(700); ok(!pfm.posts.length && store.carregar(id).etapa === 'aprovacao-pacote', 'Voltar não publica');
    await p.click(B); await p.waitForSelector(`${J}.aberta`); await p.click('#conferir-sim'); await esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).etapa !== 'aprovacao-pacote', id); for (let i = 0; i < 100 && !pfm.posts.length; i++) await p.waitForTimeout(100); ok(pfm.posts.length === 1 && pfm.posts[0].media.length === 6, 'confirmou: sai um post só, com os seis slides');
  },
};
async function relerSemRecarregar() { await p.evaluate(() => window.ESC.lerEstado()); }
async function abrirDobra() { const D = `${P} [data-dobra="refazer"]`; await p.waitForSelector(D); if (!await p.locator(D).evaluate(d => d.open)) await p.click(`${D} > summary`); }

await p.goto(url); await p.waitForSelector('#novo-carrossel');
for (const [nome, parte] of Object.entries(PARTES)) if (!so || so.includes(nome)) {
  try { await parte(); } catch (e) { ok(false, `parou em "${nome}": ${String(e.message).split(/\r?\n/).slice(0, 2).join(' ')} ${String(e.stack).match(/fumaca-tweet\.mjs:\d+:\d+/)?.[0] || ''}`); await p.screenshot({ path: captura(`fumaca-tweet-erro-${nome}`) }).catch(() => {}); segura = null; enxerto = null; tarefa = null; delete process.env.OFC_TEST_ESPERAR; break; }
}
await pfm.fechar(); await terminar();
