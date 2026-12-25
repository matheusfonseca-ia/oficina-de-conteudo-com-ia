// Smoke test of the light and the dark mode: the button, what stays as it was when it changes (the video playing, the text, the windows, the
// room in focus), the colours of the scene there and back, nothing created on the way, and the page that already opens in the mode chosen.
// Fake Claude, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { abrir, abrirNaSala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('tema'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4')); process.env.OFC_TEST_MP4 = MP4;
const { app, page: p, novaPagina, ok, ate, url, terminar } = await abrir({ dados });
const { store, por, roteiro } = fichasDeTeste(app, dados, MP4, '{}'), { captar, foco } = ferramentas({ nome: 'tema', store, ok, ate, url });
const quieta = q => q.waitForFunction(() => window.ESC.parada()), pronta = async q => { await q.goto(url); await q.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(q); };
const trocar = q => q.evaluate(() => document.querySelector('#ver-tema').click()); // under a window the mouse does not get there
const claro = q => q.evaluate(() => document.body.classList.contains('claro')), texto = q => q.innerText('#ver-tema');
// Every material of the scene and its colour; `partes`: the ones that change with the mode.
const cena = q => q.evaluate(() => { const todos = {}, partes = {}; window.ESC.cena.traverse(o => { for (const m of [o.material].flat()) if (m) todos[m.uuid] = [m.color, m.emissive].flatMap(c => (c ? c.toArray() : [])).concat(o.userData.dept === 'domo' ? [] : m.opacity); // the dome pulses by itself
    if (o.isMesh && o.userData.part) (partes[o.userData.part] ||= []).push(`#${o.material.color.getHexString()}`); }); return { todos, partes }; });
// The same materials with the same colours. The fade of a focus never ends to the last decimal.
const igual = (a, b) => { const k = Object.keys(a.todos); return k.length === Object.keys(b.todos).length && k.every(m => b.todos[m]?.length === a.todos[m].length && a.todos[m].every((x, i) => Math.abs(x - b.todos[m][i]) < 0.002)); };
const apagada = q => q.waitForFunction(() => { const cor = () => { let c = ''; window.ESC.cena.traverse(o => { if (o.isMesh && o.userData.part) c += o.material.color.toArray().map(x => x.toFixed(4)).join(); }); return c; }, agora = cor(), antes = window.__cor; window.__cor = agora; return agora === antes; }, null, { polling: 400 }); // the fade ended
const gl = q => q.evaluate(() => JSON.stringify(window.__gl));
await p.addInitScript(() => {
  window.__gl = {}; for (const n of ['createTexture', 'createProgram', 'createBuffer', 'createFramebuffer']) { const era = WebGL2RenderingContext.prototype[n]; window.__gl[n] = 0; WebGL2RenderingContext.prototype[n] = function () { window.__gl[n]++; return era.call(this); }; }
});
const id = por('Editado com prévia', 'aprovacao-video', {}, { previa: true }); por('Um roteiro', 'aprovacao-roteiro', { roteiro });
let passo = 'abrir';
try {
  const doNavegador = () => p.evaluate(() => ['#nc-visuais input', '#sala-corpo'].map(s => getComputedStyle(document.querySelector(s)).colorScheme).join()); await pronta(p); ok(await doNavegador() === 'dark,dark', `no escuro, bolinha, data e barra de rolagem do navegador também são escuras: a opção que ninguém marcou não parece marcada (${await doNavegador()})`); ok(!await claro(p) && await texto(p) === 'Modo claro', 'abre no escuro, e o botão oferece o modo claro');
  const escura = await cena(p); await p.click('#ver-tema'); const clara = await cena(p);
  ok(await doNavegador() === 'light,light', 'e no claro, claras'); ok(await claro(p) && await texto(p) === 'Modo escuro', 'um clique e a tela fica clara, com o botão ao contrário');
  ok(['plinth', 'floor', 'walkway'].every(k => escura.partes[k].length >= 5 && escura.partes[k].every((c, i) => c !== clara.partes[k][i])) && new Set(clara.partes.floor).size === 6, `ilhas, pisos e passarelas mudam, cada piso com a cor da sua sala (${clara.partes.floor})`);
  ok(await p.evaluate(() => { const c = window.ESC.salas.edicao.tela.canvas, d = c.getContext('2d').getImageData(4, c.height - 4, 1, 1).data; return d[0] + d[1] + d[2] < 120; }), 'a TV continua escura'); await captar(p, 'geral-claro');
  await p.focus('#ver-tema'); await p.keyboard.press('Enter'); ok(!await claro(p) && igual(await cena(p), escura), 'pelo teclado também, e a cena volta exatamente como era'); await foco(p, '#ver-tema').then(() => ok(true, 'com o foco no mesmo botão'), () => ok(false, 'com o foco no mesmo botão'));

  passo = 'sala em foco';
  await p.evaluate(() => window.ESC.entrar('edicao')); await quieta(p); await apagada(p); const noFoco = await cena(p), criados = await gl(p);
  await trocar(p); await apagada(p); const focoClaro = await cena(p); ok(!igual(focoClaro, noFoco) && await p.evaluate(() => window.ESC.focada()) === 'edicao' && await p.locator('#vignette.on').count() === 1, 'com uma sala em foco, troca sem sair dela');
  ok(focoClaro.partes.floor.filter((c, i) => c === clara.partes.floor[i]).length === 1, 'só ela fica com a cor inteira: as outras continuam apagadas'); await captar(p, 'foco-claro');
  // The antenna of the Postagem changes its own glow (src/painel.js), also while it is out of focus: the mist over it stays the same.
  const antena = await p.evaluate(async () => { const a = window.ESC.salas.postagem.decor.getObjectByName('antena'), l = []; for (const n of [0.2, 1.6, 2.4]) { a.material.emissiveIntensity = n; await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); l.push(a.material.emissive.g * a.material.emissiveIntensity); } a.material.emissiveIntensity = 0.2; return l; });
  ok(antena.every(x => Math.abs(x - 0.74) < 0.06), `a antena muda de brilho fora de foco e a névoa não (${antena.map(x => x.toFixed(2))})`);
  for (let i = 0; i < 19; i++) { await trocar(p); await p.waitForTimeout(25); } await apagada(p);
  ok(igual(await cena(p), noFoco), 'vinte trocas depois, os mesmos materiais com as mesmas cores'); ok(await gl(p) === criados, `e nada novo na placa de vídeo (${criados})`);
  await trocar(p); await p.evaluate(() => window.ESC.visaoGeral()); await quieta(p); await apagada(p); ok(igual(await cena(p), clara), 'trocou com a sala em foco e saiu: a cena clara fica inteira, sem cor do outro modo');
  await p.evaluate(() => window.ESC.entrar('roteiro')); await p.waitForTimeout(120); await trocar(p); await p.waitForTimeout(60); await p.evaluate(() => window.ESC.visaoGeral()); await quieta(p); await apagada(p); ok(igual(await cena(p), escura), 'e no meio do escurecimento também');

  // Out of focus is towards the page. The wall of the Edição gets no sun: seen from the boss, it was the heaviest thing on the light screen.
  await trocar(p); await p.evaluate(() => window.ESC.entrar('cerebro')); await quieta(p); await apagada(p);
  const parede = async () => { const foto = (await p.screenshot()).toString('base64'); return p.evaluate(async src => {
    let muro = null; window.ESC.salas.edicao.decor.traverse(o => { if (!o.isMesh) return; o.geometry.computeBoundingBox(); const t = o.geometry.boundingBox; if (!muro && t.max.x - t.min.x > 13.5) muro = o; });
    const V = window.ESC.salas.edicao.centro.constructor, t = muro.geometry.boundingBox, [x, y] = window.ESC.toScreen(muro.localToWorld(new V(t.min.x + 1, t.max.y * 0.9, t.max.z))), i = new Image(); i.src = `data:image/png;base64,${src}`; await i.decode();
    const c = document.createElement('canvas'); c.width = innerWidth; c.height = innerHeight; const k = c.getContext('2d'); k.drawImage(i, 0, 0, innerWidth, innerHeight); return [...k.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3); }, foto); };
  const noClaro = await parede(); ok(Math.min(...noClaro) > 200, `no claro, a sala fora de foco fica quase da cor da página (${noClaro})`); await captar(p, 'chefe-claro');
  await trocar(p); await apagada(p); const noEscuro = await parede(); ok(Math.max(...noEscuro) < 90, `e no escuro ela escurece (${noEscuro})`); await p.evaluate(() => window.ESC.visaoGeral()); await quieta(p); await apagada(p);

  passo = 'prévia tocando';
  await abrirNaSala(p, 'edicao', id); await p.click('#sec-edicao [data-acao="previa"]'); await p.waitForSelector('#previa.aberta video'); await p.fill('#previa textarea', 'legenda maior'); await p.evaluate(() => { document.querySelector('#previa textarea').setSelectionRange(3, 7); });
  await p.waitForFunction(() => document.querySelector('#previa video').readyState >= 3); // its own loading is over
  await p.evaluate(async () => { const v = document.querySelector('#previa video'); v.muted = v.loop = true; v.dataset.eu = 'sim'; window.__parou = 0; for (const e of ['pause', 'emptied', 'loadstart']) v.addEventListener(e, () => window.__parou++); await v.play(); document.querySelector('#sala .rolagem').scrollTop = 40; });
  const rolou = await p.evaluate(() => document.querySelector('#sala .rolagem').scrollTop); await p.waitForTimeout(300);
  const t = await p.evaluate(() => { const v = document.querySelector('#previa video'), antes = v.currentTime; window.__parou = 0; document.querySelector('#ver-tema').click(); return [antes, v.currentTime]; }); ok(Math.abs(t[1] - t[0]) < 0.3, `trocar não volta o vídeo (${t})`);
  await p.waitForTimeout(1900); // past a reading of the state
  const r = await p.evaluate(() => { const v = document.querySelector('#previa video'), c = document.activeElement; return { video: v.dataset.eu === 'sim' && !v.paused && !window.__parou, paradas: window.__parou, em: v.currentTime, texto: document.querySelector('#previa textarea').value, foco: c.closest('#previa') ? `${c.tagName} ${c.selectionStart}-${c.selectionEnd}` : null, sala: document.querySelector('#sala.aberta')?.dataset.sala, janela: !!document.querySelector('#previa.aberta'), rolou: document.querySelector('#sala .rolagem').scrollTop }; });
  ok(r.video, 'a prévia segue tocando, no mesmo player'); ok(r.texto === 'legenda maior' && r.foco === 'TEXTAREA 3-7', `o texto, o foco e a seleção ficam (${JSON.stringify(r)})`); ok(r.janela && r.sala === 'edicao' && r.rolou === rolou, 'as janelas abertas e a rolagem também'); ok(await claro(p), 'e a tela está clara'); await captar(p, 'previa-claro');
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');

  passo = 'guardar';
  await p.waitForFunction(async () => (await (await fetch('/api/estado')).json()).inicio.tema === 'claro'); ok(JSON.parse(fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8')).tema === 'claro', 'a escolha fica guardada no computador');
  // The very first picture of the page, with the styles and before any script of ours: already light.
  const olho = () => { new MutationObserver((_, o) => { if (!document.body) return; o.disconnect(); window.__primeira = [document.body.className, getComputedStyle(document.body).backgroundImage]; }).observe(document, { childList: true, subtree: true }); };
  await p.addInitScript(olho); await pronta(p); const primeira = await p.evaluate(() => window.__primeira); ok(/\bclaro\b/.test(primeira[0]) && primeira[1].includes('253, 255, 248') && (await cena(p)).partes.floor.join() === clara.partes.floor.join(), `recarregar mantém, já na primeira imagem (${primeira[0]})`); ok(await texto(p) === 'Modo escuro', 'com o botão certo');
  let outro; for (const channel of ['chrome', 'msedge']) { try { outro = await chromium.launch({ channel }); break; } catch {} }
  try { const q = await outro.newPage(); await q.goto(url); ok(await claro(q), 'em outro navegador também abre claro'); } finally { await outro.close(); }
  await Promise.all([trocar(p), trocar(p), trocar(p)]); await p.waitForTimeout(500); ok(!await claro(p) && JSON.parse(fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8')).tema === 'escuro', 'cliques seguidos: vale o último');

  passo = 'sem servidor';
  const q = await novaPagina(); await pronta(q); await q.route('**/api/tema', x => x.abort()); await q.click('#ver-tema'); ok(await claro(q), 'se não der pra guardar, a tela troca mesmo assim'); await ate(q.waitForFunction(() => /guardar o modo/.test(document.querySelector('#aviso:not([hidden])')?.textContent)), 'e avisa');
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await captar(p, 'erro').catch(() => {}); }
await terminar();
