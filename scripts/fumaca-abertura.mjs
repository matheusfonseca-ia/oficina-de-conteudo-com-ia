// Smoke test of the welcome: only on the very first visit, one room after the other, a click or a key goes on to the first question, and it never comes back.
// Fake Claude, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { abrir, pastaTemporaria } from './comum.mjs';

const arg = nome => process.argv.find(a => a.startsWith(`--${nome}=`))?.split('=').slice(1).join('='), capturas = arg('capturas'); if (capturas) fs.mkdirSync(capturas, { recursive: true });
const dados = pastaTemporaria('abertura'), { novaPagina, page: p, ok, url, terminar } = await abrir({ dados, jaEntrou: false }), inicio = path.join(dados, 'inicio.json');
const deNovo = () => fs.rmSync(inicio, { force: true }), comeca = async q => { await q.goto(url); await q.waitForSelector('#abertura'); }, foto = (q, n) => (capturas ? q.screenshot({ path: path.join(capturas, `abertura-${n}.png`) }) : null);
const vistas = q => q.evaluate(() => Object.values(window.ESC.salas).filter(s => s.decor.visible && s.estacao.visible && s.robo.visible).length), chegou = q => q.waitForSelector('#onboarding:not([hidden])', { timeout: 8000 });
let passo = 'inteira';
try {
  // Looked at in the moment it shows up: with the computer busy, by the time this script asks the first room may be on already.
  await p.addInitScript(() => new MutationObserver((_, o) => { if (!document.querySelector('#abertura')) return; o.disconnect(); window.__comeco = [document.querySelector('#onboarding').hidden, Object.values(window.ESC.salas).filter(s => s.robo.visible).length]; }).observe(document, { childList: true, subtree: true }));
  await comeca(p); const t0 = Date.now(); ok(await p.evaluate(() => window.__comeco[0] && window.__comeco[1] === 0), 'na primeira visita, começa com as salas apagadas, antes de qualquer pergunta'); await foto(p, '1');
  await p.waitForFunction(() => Object.values(window.ESC.salas).filter(s => s.robo.visible).length === 3); await p.waitForTimeout(250); await foto(p, '2'); await p.waitForFunction(() => /pronta/.test(document.querySelector('#abertura b')?.textContent)); ok(await vistas(p) === 5, 'uma por uma, até as cinco'); await p.waitForTimeout(500); await foto(p, '3'); ok(!/oficina/i.test(await p.innerText('#abertura')), 'sem o nome do produto');
  await chegou(p); const durou = Date.now() - t0; ok(durou < 6800 && !await p.locator('#abertura').count(), `acaba sozinha e o chefe começa a conversa (${durou} ms)`); ok(await p.evaluate(() => !document.body.classList.contains('abertura') && document.body.classList.contains('palco')), 'no palco de sempre'); await p.waitForFunction(() => window.ESC.focada() === 'cerebro' && window.ESC.parada()); ok(true, 'com a câmera no chefe');
  passo = 'uma vez só'; await p.reload(); await chegou(p); ok(!await p.locator('#abertura').count() && await vistas(p) === 5, 'recarregar no meio das perguntas não traz a abertura de volta');
  for (const [como, fazer] of [['um clique', q => q.mouse.click(1190, 860)], ['uma tecla', q => q.keyboard.press('Enter')], ['dois cliques rápidos', q => q.mouse.dblclick(1190, 860)]]) {
    passo = como; deNovo(); const q = await novaPagina(); await comeca(q); await q.waitForTimeout(900); const t = Date.now(); await fazer(q); await chegou(q); ok(Date.now() - t < 1500 && await vistas(q) === 5, `${como} pula, com as salas inteiras`);
    await q.waitForTimeout(400); ok(await q.evaluate(() => document.querySelector('#onb-telas .tela.atual') === document.querySelector('#onb-telas .tela') && !document.querySelector('#onb-erro').textContent), `${como} não responde a primeira pergunta`); await q.close();
  }
  passo = 'menos movimento'; deNovo(); const c = await novaPagina(); await c.emulateMedia({ reducedMotion: 'reduce' }); await c.goto(url); await chegou(c); ok(!await c.locator('#abertura').count(), 'quem pediu menos movimento vai direto pra conversa'); await c.close();
  passo = 'claro'; fs.writeFileSync(inicio, '{"tema":"claro"}'); const k = await novaPagina(); await comeca(k); await k.waitForTimeout(3300); await foto(k, 'claro'); await k.keyboard.press('Escape'); await chegou(k); ok(true, 'no modo claro também'); await k.close();
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message || e).split(/\r?\n/)[0]}`); }
await terminar();
