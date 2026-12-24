// What the smoke tests share: a server with a temporary data folder and the fake programs (nothing of the student's is read
// or written, nothing goes to the network), a real Chrome/Edge through playwright-core (no download) and the list of checks.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';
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
// Goes to a room the way a person does: its badge on the scene or, with the window already open, the shortcut on top of it.
// `item` (the id of a video or carousel): on to it, from wherever the room opened.
export async function abrirNaSala(page, sala, item = null) {
  const aberta = await page.evaluate(() => document.querySelector('#sala.aberta')?.dataset.sala || null), sec = `#sec-${sala}`;
  if (!aberta) await page.click(`.badge[data-sala="${sala}"] .b-title`); else if (aberta !== sala) await page.click(`#sala-topo [data-sala="${sala}"]`);
  await page.waitForSelector(sec, { state: 'visible' });
  // On the screen: what it is or, for a folder, the side that shows it.
  const naLista = `${sec} [data-pasta="${item}"]`, naTela = ([s, i]) => { const ve = c => !!c?.checkVisibility(); return ve(document.querySelector(`${s} [data-id="${i}"]`)) || (ve(document.querySelector(`${s} .lado-detalhe`)) && !!document.querySelector(`${s} [data-pasta="${i}"].aqui`)); };
  if (!item || await page.evaluate(naTela, [sec, item])) return;
  if (!await page.locator(naLista).first().isVisible() && await page.locator(`${sec} .voltar`).first().isVisible()) await page.click(`${sec} .voltar`);
  await page.click(naLista); await page.waitForFunction(naTela, [sec, item]);
}
export const fecharASala = async page => { if (await page.locator('#sala.aberta').count()) await page.click('#sala-fechar'); };
// `jaEntrou`: someone who already went through the first visit. `baixarImagem`: where the images of the carousels come from; without one, every site refuses.
export async function abrir({ dados, jaEntrou = true, baixarImagem = async () => { throw new RecusaDeImagem('recusado'); }, viewport = { width: 1440, height: 900 } }) {
  for (const f of ['reels-com-broll', 'reels-de-negocio']) for (const a of ['SKILL.md', 'formato.md']) { fs.mkdirSync(path.join(dados, 'skills', f), { recursive: true }); fs.writeFileSync(path.join(dados, 'skills', f, a), `# ${f}`); }
  const instrucao = path.join(dados, 'skills', MOTOR, 'referencias'); fs.mkdirSync(instrucao, { recursive: true }); fs.writeFileSync(path.join(instrucao, 'estilo-de-carrossel.md'), '# estilo');
  const config = loadConfig({ OFC_DATA: dados, OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina'), OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: falso('claude-falso.mjs'), OFC_YTDLP_COMMAND: process.execPath, OFC_YTDLP_PREFIX_ARGS: falso('ytdlp-falso.mjs') });
  if (jaEntrou) { salvarPerfil(path.join(dados, 'cerebro'), PERFIL); new BancoDeIdeias(dados).salvarPastas([{ nome: 'Vendas', sobre: '' }]); marcarGuiaVisto(dados); }
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), painelScript: path.resolve('tests/fixtures/painel-falso.mjs'), intervaloCaixa: 0,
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
