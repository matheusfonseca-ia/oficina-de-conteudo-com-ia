// What the smoke tests share: a server with a temporary data folder and the fake programs (nothing of the student's is read
// or written, nothing goes to the network), a real Chrome/Edge through playwright-core (no download) and the list of checks.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { criarCarrossel, criarFicha } from '../lib/ficha.mjs';
import { criarServidor } from '../serve.mjs';
import { loadConfig, MOTOR } from '../config.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { BancoDeIdeias } from '../lib/banco-de-ideias.mjs';
import { TIPOS } from '../lib/carrossel.mjs';
import { RecusaDeImagem } from '../lib/baixar-imagem.mjs';
import { paginaDoJornal } from '../tests/fixtures/paginas.mjs';
import { escreverPNG } from '../lib/png.mjs';
import { marcarGuiaVisto } from '../lib/inicio.mjs';
import { PERFIL } from '../tests/fixtures/perfil.mjs';

const falso = nome => JSON.stringify([path.resolve('tests/fixtures', nome)]);
export const pastaTemporaria = nome => fs.mkdtempSync(path.join(os.tmpdir(), `ofc-${nome}-`));
export const captura = nome => path.join(os.tmpdir(), `oficina-${nome}.png`);
// A real 3 s vertical video (FFmpeg): the previews and the player need one.
export function videoDeTeste(arq, fonte = 'testsrc') {
  if (spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `${fonte}=size=360x640:rate=10`, '-t', '3', '-pix_fmt', 'yuv420p', arq]).status !== 0) { console.error('Precisa do FFmpeg pro teste de fumaça.'); process.exit(1); }
  return arq;
}
// A carousel style already approved, without drawing it. `cores`: changes in the first combination.
export function estiloPronto(app, nome, cores = {}) {
  const banco = app.desenhista.banco, { id } = banco.novo({ nome, nomeDele: true, versao: 1, rascunho: null }), pasta = banco.pastaDaVersao(id, 1), arq = path.join(pasta, 'estilo.json');
  fs.cpSync(path.resolve('tests/fixtures/estilo-de-carrossel'), pasta, { recursive: true }); const e = JSON.parse(fs.readFileSync(arq, 'utf8')); Object.assign(e.combinacoes[0], cores); fs.writeFileSync(arq, JSON.stringify(e));
  fs.mkdirSync(path.join(pasta, 'exemplos')); for (const tipo of Object.keys(TIPOS)) fs.writeFileSync(path.join(pasta, 'exemplos', `${tipo}.png`), escreverPNG(4, 5, () => [200, 190, 170]));
  banco.mudar(b => { b.padrao ||= id; }); app.desenhista.giro++; return id;
}
// The pictures of a smoke test: in the temporary folder or, with `--capturas=pasta`, there and in the two modes. → captar(nome)
export function capturas(p, prefixo) {
  const pasta = process.argv.find(a => a.startsWith('--capturas='))?.slice(11); if (pasta) fs.mkdirSync(pasta, { recursive: true });
  const tema = claro => p.evaluate(c => window.ESC.tema(c), claro);
  return async nome => {
    if (!pasta) return void await p.screenshot({ path: captura(`${prefixo}-${nome}`) });
    await p.mouse.move(2, 2);
    for (const modo of ['escuro', 'claro']) { await tema(modo === 'claro'); await p.waitForTimeout(250); await p.screenshot({ path: path.join(pasta, `${nome}-${modo}.png`) }); } await tema(false);
  };
}
// Goes to a room the way a person does: its badge on the scene or, with the window already open, the shortcut on top of it.
// `item` (the id of a video or carousel): on to it, from wherever the room opened.
export async function abrirNaSala(page, sala, item = null) {
  const aberta = await page.evaluate(() => document.querySelector('#sala.aberta')?.dataset.sala || null), sec = `#sec-${sala}`;
  if (!aberta) await page.click(`.badge[data-sala="${sala}"] .b-title`); else if (aberta !== sala) await page.click(`#sala-topo [data-sala="${sala}"]`);
  await page.waitForSelector(sec, { state: 'visible' });
  // On the screen: what it is or, for a folder, the side that shows it.
  const naLista = `${sec} [data-pasta="${item}"]`, naTela = ([s, i]) => { const ve = c => !!c?.checkVisibility(); return ve(document.querySelector(`${s} [data-id="${i}"]`)) || (ve(document.querySelector(`${s} .lado-detalhe`)) && !!document.querySelector(`${s} [data-pasta="${i}"].aqui`)); };
  if (!item || await page.evaluate(naTela, [sec, item])) return;
  // Twice: the scripts to choose may arrive in the middle of it and take the window, with the list out of the way.
  const trazerALista = async () => { if (!await page.locator(naLista).first().isVisible() && await page.locator(`${sec} .voltar`).first().isVisible()) await page.click(`${sec} .voltar`); };
  await trazerALista();
  // The list rolls by itself to show what is going to be clicked, so this may be the same point of the click before: in less than 600 ms that is a
  // double click, which the room holds (src/cliques.js).
  await page.waitForTimeout(620); await trazerALista(); await page.click(naLista); await page.waitForFunction(naTela, [sec, item]);
}
// "Publicar agora" asks before it goes (src/acoes.js), and the question rests before it answers. → what it said
export async function dizerQueSim(p) { const q = p.locator('#conferir.aberta:has-text("Publicar agora?")'); await q.waitFor(); const t = (await q.innerText()).replace(/\s+/g, ' ').trim(); await p.waitForTimeout(650); await p.click('#conferir-sim'); return t; }
// What was written and not sent outlives the page loaded again: a part that begins from nothing takes it away first.
export const semRascunhos = p => p.evaluate(() => sessionStorage.clear()).catch(() => {});
export const fecharASala = async page => { if (await page.locator('#sala.aberta').count()) await page.click('#sala-fechar'); };
// Clicks on `onde` and chooses in the window of the system, like a person. `arquivos`: what to choose or a function, for what happens while that window is open.
export async function escolherArquivo(p, onde, arquivos) {
  const [escolha] = await Promise.all([p.waitForEvent('filechooser', { timeout: 10_000 }), p.click(onde)]);
  await escolha.setFiles(typeof arquivos === 'function' ? await arquivos() : arquivos);
}
// Opens a style of the gallery, or uses one, like a person: a click that comes right after the screen changed by itself does not count
// (telaQueMuda in src/cliques.js), and then they click again.
// `apareceu`: a selector that says it worked. Without it: the window opened or, for a button of its own, closed (or tells how it went).
export async function clicarNoEstilo(p, botao, apareceu = null) {
  const feito = () => p.waitForFunction(([a, s]) => { if (s) return !!document.querySelector(s)?.checkVisibility(); const j = document.querySelector('#ver-estilo'); return a ? j.classList.contains('aberta') : !j.classList.contains('aberta') || !!j.querySelector('.o-que-deu'); }, [!botao.startsWith('#ver-estilo'), apareceu], { timeout: 750 }).then(() => true, () => false);
  for (let i = 0; i < 12; i++) { await p.click(botao, { timeout: 5000 }).catch(() => {}); if (await feito()) return; }
  throw new Error(`o clique não valeu: ${botao}`);
}
// A day in the last week of a month: the boss never invites to align the strategy then, so a smoke test shows the same column on any day of the year.
export const DIA_SEM_CONVITE = () => new Date(2026, 11, 28, 12);
// `jaEntrou`: someone who already went through the first visit. `baixarImagem`: where the images of the carousels come from; without one, every site refuses.
// `agora`: the date the strategy of the month goes by.
export async function abrir({ dados, jaEntrou = true, agora = DIA_SEM_CONVITE, baixarImagem = async () => { throw new RecusaDeImagem('recusado'); }, viewport = { width: 1440, height: 900 } }) {
  for (const f of ['reels-com-broll', 'reels-de-negocio']) for (const a of ['SKILL.md', 'formato.md']) { fs.mkdirSync(path.join(dados, 'skills', f), { recursive: true }); fs.writeFileSync(path.join(dados, 'skills', f, a), `# ${f}`); }
  const instrucao = path.join(dados, 'skills', MOTOR, 'referencias'); fs.mkdirSync(instrucao, { recursive: true }); fs.copyFileSync(path.resolve('motor', MOTOR, 'referencias/estilo-de-carrossel.md'), path.join(instrucao, 'estilo-de-carrossel.md'));
  const config = loadConfig({ OFC_DATA: dados, OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina'), OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: falso('claude-falso.mjs'), OFC_YTDLP_COMMAND: process.execPath, OFC_YTDLP_PREFIX_ARGS: falso('ytdlp-falso.mjs') });
  if (jaEntrou) { salvarPerfil(path.join(dados, 'cerebro'), PERFIL); new BancoDeIdeias(dados).salvarPastas([{ nome: 'Vendas', sobre: '' }]); marcarGuiaVisto(dados); }
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), painelScript: path.resolve('tests/fixtures/painel-falso.mjs'), intervaloCaixa: 0, agora,
    runners: { previa: async ({ pastaVideo }) => { fs.copyFileSync(process.env.OFC_TEST_MP4, path.join(pastaVideo, 'edit', 'previa.mp4')); }, baixarImagem, baixarPagina: paginaDoJornal } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  app.iniciar();
  let browser;
  for (const channel of ['chrome', 'msedge']) { try { browser = await chromium.launch({ channel }); break; } catch {} }
  if (!browser) { console.error('Precisa do Chrome ou do Edge instalado pro teste de fumaça.'); process.exit(1); }
  const contexto = await browser.newContext({ viewport }), erros = [], checks = [], ok = (cond, msg) => checks.push([cond, msg]);
  // Another page of the same Oficina, for what can be checked side by side.
  const novaPagina = async () => {
    const p = await contexto.newPage(); p.setDefaultTimeout(15000);
    p.on('pageerror', e => erros.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION_REFUSED/.test(m.text())) erros.push(m.text()); });
    return p;
  };
  const page = await novaPagina();
  // page.waitForFunction does not wait for an async function: it takes the promise as "yes". This one does.
  const esperar = async (fn, arg, tempo = 30_000) => { const fim = Date.now() + tempo; while (!await page.evaluate(fn, arg).catch(() => false)) { if (Date.now() > fim) throw new Error(`Não aconteceu em ${tempo / 1000} s: ${String(fn).slice(0, 90)}`); await page.waitForTimeout(60); } };
  return { app, page, novaPagina, ok, esperar, url: `http://127.0.0.1:${app.server.address().port}/`,
    // The step that waits for something: a timeout becomes a check with its name, and the test goes on.
    ate: (promessa, msg) => promessa.then(() => ok(true, msg), () => ok(false, msg)),
    async terminar() {
      await browser.close(); await app.fechar(); fs.rmSync(dados, { recursive: true, force: true });
      ok(erros.length === 0, 'sem erros no console: ' + erros.join(' | '));
      for (const [c, m] of checks) console.log(c ? '✓' : '✗', m);
      process.exit(checks.every(([c]) => c) ? 0 : 1);
    } };
}

// ---- fumaca-lugares and fumaca-janelas ----
// Fichas written on the disk at the step each check needs, so that nothing waits for a whole edit. `por(tema, etapa, mais)` → the id.
export function fichasDeTeste(app, dados, MP4, contexto) {
  const store = app.caixa.store;
  const escolhas = { versao: 1, caminho: 'formato-pronto', video: 'bruto.mp4', audios: [], formato: { id: 'reels-com-broll', nome: 'Reels com B-roll' }, estiloVisual: { id: 'claro', nome: 'Claro' }, respostas: { musica: 'A do estilo', efeitos: 'Os do estilo', corDestaque: 'A do estilo', corMarca: null, aplicarAjustesFixos: true, cortes: null, broll: null }, resumo: [['Formato', 'Reels com B-roll'], ['Estilo visual', 'Claro']], observacoes: null, imagensEnviadas: [], brollEnviados: [], exportacao: { nome: 'Full HD' } };
  const roteiro = { titulo: 'Três erros', gancho: 'Você ainda erra nisso?', desenvolvimento: ['Primeiro erro', 'Segundo erro'], cta: 'Comenta EU', duracaoSegundos: 40 };
  // The same idea by three angles: spread in a ficha, there is one to choose.
  const tres = { roteiros: ['historia', 'passos', 'contraria'].map((angulo, i) => ({ angulo, roteiro: { ...roteiro, titulo: `Jeito ${i + 1}`, gancho: `Você ainda erra nisso ${i + 1}?` } })) };
  const referencias = [{ titulo: 'Referência A', url: 'https://example.com/a', criador: '@a', porQueFuncionou: 'Gancho forte' }, { titulo: 'Referência B', url: 'https://example.com/b', criador: '@b', porQueFuncionou: 'História' }];
  const opcao = (numero, legenda) => ({ numero, angulo: 'Direto', titulo: 'T', legenda, hashtags: ['#a'], recusada: false });
  const postagem = { opcoes: [opcao(1, 'Legenda um'), opcao(2, 'Legenda dois')], escolhida: 0, titulo: 'T', legenda: 'Legenda um', hashtags: ['#a'], horario: '2099-01-01T18:00:00-03:00', motivoHorario: 'fim de tarde' };
  const conta = (status, mais = {}) => ({ plataforma: 'youtube', usuario: 'Teste', status, postId: 'sp_99', idNaRede: null, link: null, erro: null, ...mais });
  const publicacao = (contas, mais = {}) => ({ pedido: { contas: [], quando: '2099-01-01T21:00:00.000Z' }, tentativas: 1, postIds: ['sp_99'], contas, pendentes: [], publicadoEm: null, erro: null, servico: 'zernio', ...mais });
  const falha = (sala, mensagem = 'Deu errado de propósito.') => ({ sala, mensagem, em: Date.now() });
  const leitura = (marco, mais = {}) => ({ marco, em: new Date().toISOString(), numeros: { total: { visualizacoes: 1200 } }, resumo: 'Foi bem.', funcionou: ['Gancho'], melhorar: ['Final'], nota: 4, links: {}, ...mais });
  const FEITO = ['postagem', 'aprovacao-pacote', 'pronto-pra-postar', 'publicando', 'agendado', 'aguardando-numeros', 'analise', 'concluido'];
  let n = 0;
  function por(tema, etapa, mais = {}, { previa = false, escolhido = false } = {}) {
    const id = tema.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-'), agora = Date.now() - 1e6 + 1000 * ++n;
    const f = mais.tipo === 'carrossel' ? criarCarrossel({ id, tema, agora }) : criarFicha({ id, porta: 'ideia', tema, agora }), edit = path.join(store.pasta(id), 'edit');
    fs.mkdirSync(edit, { recursive: true }); fs.writeFileSync(path.join(store.pasta(id), 'bruto.mp4'), 'gravação'); fs.writeFileSync(path.join(edit, 'painel-contexto.json'), contexto);
    if (previa) fs.copyFileSync(MP4, path.join(edit, 'previa.mp4'));
    if (FEITO.includes(etapa) && !mais.tipo) { fs.copyFileSync(MP4, path.join(edit, 'final.mp4')); fs.writeFileSync(path.join(edit, 'escolhas.json'), JSON.stringify(escolhas)); fs.writeFileSync(path.join(edit, 'resumo.md'), 'Tema'); }
    if (escolhido) fs.writeFileSync(path.join(edit, 'escolhas.json'), JSON.stringify(escolhas));
    f.historico.push({ em: agora, etapa, nota: 'posta aqui pelo teste' });
    store.salvar({ ...f, bruto: 'bruto.mp4', etapa, ...mais }); return id;
  }
  return { store, escolhas, roteiro, tres, referencias, opcao, postagem, conta, publicacao, falha, leitura, por };
}
export const TAMANHOS = [[1440, 900], [1366, 650], [1280, 720], [960, 800], [800, 700]];
// What the checks do on a page (`p`) and how they look at it.
export function ferramentas({ nome, store, ok, ate, url }) {
  const captar = (p, qual) => p.screenshot({ path: captura(`fumaca-${nome}-${qual}`) });
  const nota = async (id, texto) => { for (let i = 0; i < 150; i++) { if (store.carregar(id)?.historico.some(h => h.nota === texto)) return; await new Promise(r => setTimeout(r, 100)); } throw new Error(`"${texto}" não aconteceu em ${id}`); };
  const chamar = async (caminho, corpo = {}) => { const r = await fetch(url + caminho, { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(corpo) }), b = await r.json(); if (!r.ok) throw new Error(b.erro); return b; };
  const etapaNaTela = (p, id, ...etapas) => p.waitForFunction(([i, e]) => e.includes(window.ESC.ultimoEstado?.videos.find(v => v.id === i)?.etapa), [id, etapas], { timeout: 30_000 });
  const acao = (sala, nome) => `#sec-${sala} [data-acao="${nome}"]`, visivel = (p, s) => p.locator(s).first().isVisible();
  // Opens the item in its room and clicks: the button exists there. `fez` says that it worked.
  async function clicar(p, sala, id, nome, fez, antes = null) { await abrirNaSala(p, sala, id); await antes?.(); await p.click(acao(sala, nome)); await ate(fez(), `${nome}: ${sala}`); }
  // One notice at a time, and here the other pages make theirs: this one is clicked as soon as it shows up. Asked for before the action.
  const noAviso = (p, texto) => p.evaluate(t => { window.__clicou = new Promise(ok => { const el = document.querySelector('#aviso'), o = new MutationObserver(() => { if (el.hidden || !el.textContent.includes(t)) return; o.disconnect(); el.querySelector('button').click(); ok(true); }); o.observe(el, { attributes: true, childList: true }); }); }, texto);
  const aceitar = p => p.once('dialog', d => d.accept());
  // Where the focus is, for who only has the keyboard.
  const foco = (p, s) => p.waitForFunction(x => !!document.activeElement?.matches(x) && document.activeElement.checkVisibility(), s, { timeout: 4000 });
  const aberta = p => p.evaluate(() => document.querySelector('#sala.aberta')?.dataset.sala || null);
  const caixa = (p, s) => p.locator(s).first().boundingBox();
  const COLUNAS = '#sala-corpo, #sala-corpo .lado-lista, #sala-corpo .lado-detalhe, #sala-corpo .rolagem';
  // Nothing wider than its column: neither for who scrolls nor cut at the edge of the window. The bar that only moves runs past the end of its
  // own box, which hides it, for a part of each turn.
  const cabe = async (p, msg) => ok(await p.evaluate(s => [...document.querySelectorAll(s)].every(c => c.scrollWidth <= c.clientWidth) && [...document.querySelectorAll('#sala-corpo :not(.barra b)')].filter(c => c.checkVisibility()).every(c => c.getBoundingClientRect().right <= document.querySelector('#sala-corpo').getBoundingClientRect().right + 1), COLUNAS), `${msg}: nada passa da largura`);
  // Read from the first to the last line: nothing between the text and its column hides a piece of it, and the end can be scrolled to.
  const inteiro = (p, sala, s) => p.evaluate(([sec, alvo]) => {
    const texto = document.querySelector(`${sec} ${alvo}`), rola = texto.closest('.rolagem') || texto.closest('.lado-detalhe');
    const cortam = [...texto.querySelectorAll('*'), ...(function* () { for (let c = texto; c !== rola; c = c.parentElement) yield c; })()].filter(c => getComputedStyle(c).overflowY !== 'visible' && c.scrollHeight > c.clientHeight + 1);
    const antes = rola.scrollTop; rola.scrollTop = 1e6; const fim = texto.getBoundingClientRect().bottom <= rola.getBoundingClientRect().bottom + 1; rola.scrollTop = antes; return !cortam.length && fim && /auto|scroll/.test(getComputedStyle(rola).overflowY);
  }, [`#sec-${sala}`, s]);
  // Where the right side of the Postagem ends there is a bar with the one thing to do now: always in view, over nothing.
  async function conferirBarra(p, nome, onde) {
    const r = await p.evaluate(() => {
      const cx = s => document.querySelector(`#sec-postagem ${s}`)?.getBoundingClientRect(), b = cx('.barra-do-post button.forte'), barra = cx('.barra-do-post'), rola = cx('.rolagem'), janela = document.querySelector('.sala-caixa').getBoundingClientRect();
      if (!b?.width || !rola) return null;
      const campo = document.querySelector('#sec-postagem [data-outras] textarea'); let foco = true; if (campo) { campo.focus(); foco = campo.getBoundingClientRect().bottom <= barra.top + 1; campo.blur(); }
      document.querySelector('#sec-postagem .rolagem').scrollTop = 0;
      return { vista: b.top >= janela.top && b.bottom <= janela.bottom && b.left >= janela.left && b.right <= janela.right, cobre: rola.bottom > barra.top + 1, foco, fortes: [...document.querySelectorAll('#sec-postagem .forte')].filter(x => x.checkVisibility()).length };
    });
    ok(!!r && r.vista && !r.cobre && r.foco && r.fortes === 1, `${nome} ${onde}: o botão principal fica à vista, é o único forte e não cobre nada (${JSON.stringify(r)})`);
  }
  // Two clicks on the same point, the way a person double clicks: whatever is under the mouse gets the second one.
  // The interval is written on the clicks: a busy page answers the first one late, and the second would only be sent after that.
  async function doisCliques(p, x, y, intervalo, noMeio = null) { // `noMeio`: what to look at between the two
    const cdp = await p.context().newCDPSession(p), t = Date.now(), manda = (type, clickCount, depois) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount, timestamp: (t + depois) / 1000 });
    await p.mouse.move(x, y); await manda('mousePressed', 1, 0); await manda('mouseReleased', 1, 0); await p.waitForTimeout(intervalo); await noMeio?.(); await manda('mousePressed', 2, intervalo); await manda('mouseReleased', 2, intervalo); await cdp.detach();
  }
  // The times between the two clicks of a person, from the quickest to the slowest one a computer still takes as a double click.
  const PRESSAS = [80, 150, 250, 400];
  async function clicarDuasVezes(p, s, intervalo) { await p.locator(s).first().click({ trial: true }); const c = await caixa(p, s); await doisCliques(p, c.x + c.width / 2, c.y + c.height / 2, intervalo); }
  const passo = async (parte, fn, p) => { try { await semRascunhos(p); await p.goto(url); await p.waitForSelector('#lista [data-abrir]'); await fn(p); } catch (e) { ok(false, `parou em "${parte}": ${String(e.message || e).split(/\r?\n/)[0]}`); await captar(p, `erro-${parte}`).catch(() => {}); } };
  return { captar, nota, chamar, etapaNaTela, acao, visivel, clicar, noAviso, aceitar, foco, aberta, caixa, cabe, inteiro, conferirBarra, PRESSAS, clicarDuasVezes, doisCliques, passo };
}
