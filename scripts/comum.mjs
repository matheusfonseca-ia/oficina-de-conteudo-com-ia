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
// `jaEntrou`: someone who already went through the first visit.
export async function abrir({ dados, jaEntrou = true, viewport = { width: 1440, height: 900 } }) {
  for (const f of ['reels-com-broll', 'reels-de-negocio']) for (const a of ['SKILL.md', 'formato.md']) { fs.mkdirSync(path.join(dados, 'skills', f), { recursive: true }); fs.writeFileSync(path.join(dados, 'skills', f, a), `# ${f}`); }
  const instrucao = path.join(dados, 'skills', MOTOR, 'referencias'); fs.mkdirSync(instrucao, { recursive: true }); fs.writeFileSync(path.join(instrucao, 'estilo-de-carrossel.md'), '# estilo');
  const config = loadConfig({ OFC_DATA: dados, OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina'), OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: falso('claude-falso.mjs'), OFC_YTDLP_COMMAND: process.execPath, OFC_YTDLP_PREFIX_ARGS: falso('ytdlp-falso.mjs') });
  if (jaEntrou) { salvarPerfil(path.join(dados, 'cerebro'), PERFIL); new BancoDeIdeias(dados).salvarPastas([{ nome: 'Vendas', sobre: '' }]); marcarGuiaVisto(dados); }
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), painelScript: path.resolve('tests/fixtures/painel-falso.mjs'), intervaloCaixa: 0,
    runners: { previa: async ({ pastaVideo }) => { fs.copyFileSync(process.env.OFC_TEST_MP4, path.join(pastaVideo, 'edit', 'previa.mp4')); } } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  app.iniciar();
  let browser;
  for (const channel of ['chrome', 'msedge']) { try { browser = await chromium.launch({ channel }); break; } catch {} }
  if (!browser) { console.error('Precisa do Chrome ou do Edge instalado pro teste de fumaça.'); process.exit(1); }
  const page = await browser.newPage({ viewport }); page.setDefaultTimeout(15000);
  const erros = [], checks = [], ok = (cond, msg) => checks.push([cond, msg]);
  page.on('pageerror', e => erros.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION_REFUSED/.test(m.text())) erros.push(m.text()); });
  // page.waitForFunction does not wait for an async function: it takes the promise as "yes". This one does.
  const esperar = async (fn, arg, tempo = 30_000) => { const fim = Date.now() + tempo; while (!await page.evaluate(fn, arg).catch(() => false)) { if (Date.now() > fim) throw new Error(`Não aconteceu em ${tempo / 1000} s: ${String(fn).slice(0, 90)}`); await page.waitForTimeout(60); } };
  return { app, page, ok, esperar, url: `http://127.0.0.1:${app.server.address().port}/`,
    // The step that waits for something: a timeout becomes a check with its name, and the test goes on.
    ate: (promessa, msg) => promessa.then(() => ok(true, msg), () => ok(false, msg)),
    async terminar() {
      await browser.close(); await app.fechar(); fs.rmSync(dados, { recursive: true, force: true });
      ok(erros.length === 0, 'sem erros no console: ' + erros.join(' | '));
      for (const [c, m] of checks) console.log(c ? '✓' : '✗', m);
      process.exit(checks.every(([c]) => c) ? 0 : 1);
    } };
}
