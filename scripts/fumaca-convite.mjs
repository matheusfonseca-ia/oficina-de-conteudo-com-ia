// Smoke test of the office that invites to click: the balloon until the first room opens, what a click on the scene opens, the cards, the
// mouse, the keyboard and who asked for less motion. Fake Claude, temp data folder, real Chrome/Edge. The invitation comes first, alone
// (opening a room ends it for good); then independent pages run side by side.
import fs from 'node:fs';
import path from 'node:path';
import { abrir, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('convite'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_CONTEXTO: '{}' });
const { app, page, novaPagina, ok, ate, url, terminar } = await abrir({ dados });
const { store, roteiro, postagem, falha, por } = fichasDeTeste(app, dados, MP4, '{}');
const { captar, visivel, aberta, foco } = ferramentas({ nome: 'convite', store, ok, ate, url });
const TELAS = [[1440, 900], [1280, 720], [1024, 700]];
const contorno = p => p.evaluate(() => window.ESC.contorno.estado());
const chamando = p => p.evaluate(() => [...document.querySelectorAll('.badge.chama')].map(b => b.dataset.sala).join());
const quieta = p => p.waitForFunction(() => { const v = JSON.stringify([window.ESC.view.target, window.ESC.view.zoom]), igual = window.__v === v; window.__v = v; return igual; }, null, { polling: 150 }); // the camera stopped
const pronta = async p => { await p.goto(url); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(p); };
// Whose card the balloon touches with its tip, and if it is clear of everything else that can be clicked.
const balao = p => p.evaluate(() => {
  const el = document.querySelector('#convite'); if (!el.checkVisibility()) return null;
  const c = el.firstChild.getBoundingClientRect(), ponta = c.left + c.width / 2 + parseFloat(el.style.getPropertyValue('--seta')), acima = el.classList.contains('acima');
  const placas = [...document.querySelectorAll('.badge')].map(b => [b.dataset.sala, b.getBoundingClientRect()]), cobre = r => c.left < r.right && c.right > r.left && c.top < r.bottom && c.bottom > r.top;
  return { sala: placas.find(([, r]) => ponta > r.left && ponta < r.right && Math.abs(acima ? r.top - c.bottom : c.top - r.bottom) < 26)?.[0], inteiro: c.left >= 0 && c.top >= 0 && c.right <= innerWidth && c.bottom <= innerHeight,
    livre: !placas.some(([, r]) => cobre(r)) && !['#painel', '#zoomCtl', '#ajuda'].some(s => cobre(document.querySelector(s).getBoundingClientRect())), texto: el.innerText };
});
// The centre, on the screen, of something of a room: { tv, movel, piso, robo }, or the boss.
const lugar = (p, sala, que) => p.evaluate(([k, q]) => {
  const E = window.ESC, s = E.salas[k], V = s.centro.constructor, meio = o => { o.geometry.computeBoundingBox(); return o.geometry.boundingBox.getCenter(new V()).applyMatrix4(o.matrixWorld); };
  const malhas = g => { const l = []; g.traverse(o => { if (o.isMesh) l.push(o); }); return l; };
  const ponto = { tv: () => meio(malhas(s.estacao).find(o => [o.material].flat().some(m => m.map === s.tela.tex))), movel: () => meio(malhas(s.decor.children.find(c => c.userData.mobilia))[0]), piso: () => s.centro.clone().add(new V(3, 0.2, 10)), robo: () => s.robo.position.clone().add(new V(0, 4, 0)) }[q]();
  return E.toScreen(ponto);
}, [sala, que]);
const noMundo = (p, x, y, z) => p.evaluate(c => { const V = window.ESC.salas.edicao.centro.constructor; return window.ESC.toScreen(new V(...c)); }, [x, y, z]);
const naCena = (p, [x, y]) => p.evaluate(([a, b]) => document.elementFromPoint(a, b)?.id === 'scene', [x, y]);

// ---- the invitation ----
async function convite(p) {
  await p.waitForSelector('#convite', { state: 'visible' });
  let b = await balao(p); ok(b.sala === 'pesquisa' && b.texto === 'Clique numa sala pra entrar', `sem nada esperando, o balão aponta pra Pesquisa (${JSON.stringify(b)})`);
  const c = await contorno(p); ok(c.sala === 'pesquisa' && c.pulsando, 'e o contorno dela pulsa');
  por('Editado pra ver', 'aprovacao-video', {}, { previa: true }); por('Roteiro novo', 'aprovacao-roteiro', { roteiro }); por('Outro roteiro', 'aprovacao-roteiro', { roteiro }); por('Post pra escolher', 'aprovacao-pacote', { postagem });
  await ate(p.waitForFunction(() => window.ESC.contorno.estado().sala === 'edicao'), 'quando algo espera, o convite passa pra sala do primeiro da lista');
  for (const [width, height] of [...TELAS, [1366, 650], [960, 800]]) {
    await p.setViewportSize({ width, height }); await quieta(p); await p.waitForTimeout(100); b = await balao(p);
    ok(b?.sala === 'edicao' && b.inteiro && b.livre, `${width}x${height}: o balão aponta pra placa da Edição, inteiro e sem cobrir nada (${JSON.stringify(b)})`); await captar(p, `balao-${width}`);
  }
  await p.setViewportSize({ width: 1440, height: 900 }); ok(await chamando(p) === '', 'com o convite na tela, nenhuma placa pulsa');
  const some = async msg => { await ate(p.waitForFunction(() => !document.querySelector('#convite').checkVisibility() && !window.ESC.contorno.estado().sala), msg); };
  await p.click('#ver-guia'); await some('durante o guia não tem balão nem contorno'); await p.keyboard.press('Escape'); await ate(p.waitForSelector('#convite', { state: 'visible' }), 'e ele volta depois');
  await p.click('#ver-duvidas'); await some('com uma janela aberta também não'); await p.keyboard.press('Escape'); await p.waitForSelector('#convite', { state: 'visible' });
  await p.keyboard.press('l'); await some('nem com as placas escondidas (L)'); await p.keyboard.press('l');
  const calma = await novaPagina(); await calma.emulateMedia({ reducedMotion: 'reduce' }); await pronta(calma); await calma.waitForSelector('#convite', { state: 'visible' });
  const vistos = []; for (let i = 0; i < 6; i++) { const x = await contorno(calma); vistos.push(`${x.sala} ${x.pulsando} ${x.nivel}`); await calma.waitForTimeout(150); } ok(vistos.every(v => v === 'edicao false 1'), `com menos movimento, o contorno fica aceso, sem pulsar (${vistos[0]})`); await calma.close();
  // Any way into a room ends it: here, the column.
  await p.click('#lista [data-abrir="roteiro"]'); ok(!(await visivel(p, '#convite')), 'abriu uma sala qualquer, o balão some'); await fecharASala(p); await quieta(p); ok(!(await visivel(p, '#convite')), 'e não volta quando ela fecha');
  await pronta(p); await p.waitForTimeout(300); ok(!(await visivel(p, '#convite')) && (await contorno(p)).sala === null, 'nem depois de recarregar'); ok(!!JSON.parse(fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8')).salaAbertaEm, 'fica guardado no computador');
  ok(await chamando(p) === 'edicao', 'depois do convite, só pulsa a placa do primeiro que espera');
}

// ---- side by side ----
async function cliques(p) {
  for (const [sala, partes] of [['analise', ['tv', 'movel', 'piso', 'robo']], ['roteiro', ['tv', 'movel', 'piso']], ['postagem', ['tv', 'piso']]]) for (const que of partes) {
    await quieta(p); const onde = await lugar(p, sala, que); await p.mouse.move(...onde); await p.mouse.down(); await p.mouse.up();
    ok(await naCena(p, onde) || await aberta(p) === sala, `${sala}: o ponto da ${que} está na cena`); ok(await aberta(p) === sala, `clicar em ${que} abre a sala (${sala})`); await fecharASala(p);
  }
  await quieta(p); const [x, y] = await lugar(p, 'analise', 'piso');
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 20, y, { steps: 4 }); await p.mouse.move(x + 40, y, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(150); ok(await aberta(p) === null, 'arrastar 40 px começando numa sala não abre nada'); await p.click('#zHome'); await p.waitForTimeout(100); await quieta(p);
  // The floor: between two rooms, and on a walkway halfway to the boss.
  const entre = await p.evaluate(() => { const { pesquisa: a, analise: b } = window.ESC.salas; return a.centro.clone().add(b.centro).multiplyScalar(0.5).toArray(); });
  for (const [nome, ponto] of [['entre duas salas', entre], ['na frente de tudo', [34, 0, 34]]]) { const q = await noMundo(p, ...ponto); ok(await naCena(p, q), `o chão ${nome} está à vista`); await p.mouse.click(...q); await p.waitForTimeout(80); ok(await aberta(p) === null && await p.evaluate(() => window.ESC.focada()) === null, `clicar no chão ${nome} não abre nada`); }
}
async function placas(p) {
  await p.click('.badge[data-sala="roteiro"] .b-abrir'); ok(await visivel(p, '#sec-roteiro [data-id="roteiro-novo"] [data-acao="aprovar"]'), 'com dois esperando, a placa abre no primeiro, o que ela diz'); await fecharASala(p); await quieta(p);
  // A card over another room: the scene is dragged until the Análise is almost out, with its card held at the edge, over the Pesquisa.
  const [fim] = await p.evaluate(() => window.ESC.toScreen(window.ESC.salas.analise.centro)); await p.mouse.move(700, 800); await p.mouse.down(); await p.mouse.move(700 - fim + 14, 800, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(150);
  const sobre = await p.evaluate(() => {
    const E = window.ESC, V = E.salas.edicao.centro.constructor, { L } = E.ilhas.pesquisa;
    for (let i = -11; i <= 11; i += 0.5) for (let j = -11; j <= 11; j += 0.5) { const [x, y] = E.toScreen(new V(L.pos[0] + i, 0.2, L.pos[1] + j)); if (document.elementFromPoint(x, y)?.closest('.badge[data-sala="analise"]')) return [x, y]; }
    return null;
  });
  if (sobre) { await p.mouse.click(...sobre); ok(await aberta(p) === 'analise', 'clicar numa placa que está por cima de outra sala abre a sala da placa'); } else ok(false, 'não deu pra pôr a placa por cima de outra sala');
  await fecharASala(p); await quieta(p);
  // The keyboard: each card has one stop, a real button that says where it goes, and a new reading leaves it alone.
  const botao = '.badge[data-sala="postagem"] .b-abrir'; await p.focus('.badge[data-sala="edicao"] .b-abrir'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await ate(foco(p, botao), 'Tab vai de uma placa pra outra pelos botões dela');
  ok(await p.getAttribute(botao, 'aria-label') === 'Postagem: Escolher legenda, Post pra escolher' && await p.innerText(botao) === 'Escolher legenda ›', 'o botão diz o que falta e em quê');
  await p.evaluate(s => { window.__botao = document.querySelector(s); }, botao); store.salvar({ ...store.carregar('post-pra-escolher'), etapa: 'pronto-pra-postar' }); await p.waitForFunction(s => document.querySelector(s).textContent === 'Postar ›', botao); ok(await p.evaluate(() => document.activeElement === window.__botao), 'a leitura nova troca o texto e o foco continua no botão');
  await p.keyboard.press('Enter'); ok(await aberta(p) === 'postagem', 'Enter no botão abre a sala'); await p.keyboard.press('Escape'); await ate(foco(p, botao), 'e fechar devolve o foco pra ele');
  await quieta(p); await p.keyboard.press('Enter'); await p.click('#sala-topo [data-sala="roteiro"]'); await quieta(p); await p.keyboard.press('Escape'); await ate(foco(p, botao), 'mesmo fechando em outra sala, de onde a placa não estava à vista'); await quieta(p);
  // The boss.
  const chefe = '.pill[data-sala="cerebro"]'; ok(/^★?\s*Falar com o chefe ›$/.test((await p.innerText(chefe)).trim()), 'o nome do chefe diz "Falar com o chefe ›"');
  await quieta(p); await p.focus(chefe); await p.keyboard.press('Enter'); await ate(p.waitForSelector('#cerebro.aberta'), 'Enter nele abre a janela do chefe'); await p.keyboard.press('Escape'); await p.click('#overviewBtn'); await p.waitForTimeout(100); await quieta(p);
  await p.mouse.click(...await noMundo(p, 0, 9, 0)); await ate(p.waitForSelector('#cerebro.aberta'), 'clicar no domo também'); ok(await aberta(p) === null, 'e nenhuma sala abre junto');
}
async function mouse(p) {
  const estado = () => p.evaluate(() => ({ dica: document.querySelector('#dica').hidden ? null : document.querySelector('#dica').innerText, mao: document.querySelector('#scene').style.cursor, sala: window.ESC.contorno.estado().sala, pulsa: window.ESC.contorno.estado().pulsando }));
  const em = async (q, espera, msg) => { await p.mouse.move(...q); await p.waitForTimeout(120); const e = await estado(); ok(JSON.stringify(e) === JSON.stringify(espera), `${msg} (${JSON.stringify(e)})`); };
  const nada = { dica: null, mao: '', sala: null, pulsa: false };
  await em(await lugar(p, 'edicao', 'piso'), { dica: 'Abrir Edição', mao: 'pointer', sala: 'edicao', pulsa: false }, 'o mouse numa sala acende o contorno, vira mãozinha e diz "Abrir Edição"'); await captar(p, 'mouse');
  await em(await noMundo(p, 34, 0, 34), nada, 'e no chão apaga tudo');
  await em(await noMundo(p, 0, 9, 0), { dica: 'Falar com o chefe', mao: 'pointer', sala: 'cerebro', pulsa: false }, 'no domo, é o chefe');
  const c = await p.locator('.badge[data-sala="postagem"] .b-title').boundingBox(); await em([c.x + 4, c.y + 4], { ...nada, sala: 'postagem' }, 'na placa, acende a sala dela, sem repetir o que o botão já diz');
  // Nothing is looked up while the mouse stands still.
  const [x, y] = await lugar(p, 'analise', 'piso'); await p.mouse.move(x, y); await p.waitForTimeout(150);
  const buscas = await p.evaluate(async ([a, b]) => {
    const V = window.ESC.salas.analise.centro.constructor.prototype, era = V.unproject, quadros = async (n, fn) => { let vezes = 0; V.unproject = function (c) { vezes++; return era.call(this, c); }; for (let i = 0; i < n; i++) { fn?.(i); await new Promise(requestAnimationFrame); } V.unproject = era; return vezes; }; // every search of the scene starts there
    const manda = i => { for (let j = 0; j < 8; j++) document.querySelector('#scene').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: a + i % 9, clientY: b + j % 3 })); };
    return [await quadros(30), await quadros(30, manda)];
  }, [x, y]);
  ok(buscas[0] === 0 && buscas[1] > 0 && buscas[1] <= 31, `com o mouse parado nada é procurado; mexendo, no máximo uma vez por quadro (${buscas})`);
  await p.mouse.down(); await p.mouse.move(700, 760, { steps: 5 }); await p.waitForTimeout(80); { const e = await estado(); ok(e.dica === null && e.sala === null, 'arrastando, nenhuma sala acende'); } await p.mouse.up();
  await p.click('#zHome'); await p.waitForTimeout(100); await quieta(p); await p.mouse.click(...await lugar(p, 'analise', 'piso')); await p.waitForTimeout(200); { const e = await estado(); ok(await aberta(p) === 'analise' && e.dica === null && e.sala === null, 'com a janela aberta, também não'); }
}
async function menosMovimento(p) {
  await p.emulateMedia({ reducedMotion: 'reduce' }); await pronta(p); const q = await lugar(p, 'analise', 'piso'), antes = await p.evaluate(() => window.ESC.view.zoom);
  const zooms = await p.evaluate(async ([x, y]) => { const el = document.querySelector('#scene'), vistos = [], quadro = () => new Promise(requestAnimationFrame); let foi = false; const clicar = () => { for (const t of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: y })); }; await new Promise(r => window.ESC.aoTick(() => { if (!foi) { foi = true; requestAnimationFrame(() => { clicar(); r(); }); } })); /* the click comes right before the scene draws, in the same frame */ for (let i = 0; i < 20; i++) { await quadro(); vistos.push(+window.ESC.view.zoom.toFixed(3)); } return [...new Set(vistos)]; }, q);
  ok(await aberta(p) === 'analise' && zooms.at(-1) === 2.5 && zooms.every(z => z === 2.5 || z === +antes.toFixed(3)), `com menos movimento a janela abre sem voo de câmera (${zooms})`);
}
// Every size, from afar and close: the button can be read, no card covers a room that is not its own, nor another card.
async function tamanhos(p) {
  const olhar = () => p.evaluate(() => {
    const E = window.ESC, V = E.salas.edicao.centro.constructor, placas = [...document.querySelectorAll('.badge')].filter(b => b.checkVisibility({ visibilityProperty: true })).map(b => ({ sala: b.dataset.sala, r: b.getBoundingClientRect(), letra: parseFloat(getComputedStyle(b.querySelector('.b-abrir')).fontSize) * b.getBoundingClientRect().width / b.offsetWidth, corta: b.querySelector('.b-abrir').scrollWidth > b.querySelector('.b-abrir').clientWidth }));
    const cobre = [], bate = [];
    for (const { sala, r } of placas) {
      for (const [k, { L }] of Object.entries(E.ilhas)) if (k !== sala && k !== 'cerebro') for (let i = -1; i <= 1; i += 0.25) for (let j = -1; j <= 1; j += 0.25) { const [x, y] = E.toScreen(new V(L.pos[0] + i * L.w / 2, 0, L.pos[1] + j * L.d / 2)); if (x > r.left && x < r.right && y > r.top && y < r.bottom) { cobre.push(`${sala} sobre ${k}`); i = j = 2; } }
      for (const o of placas) if (o.sala > sala && r.left < o.r.right && r.right > o.r.left && r.top < o.r.bottom && r.bottom > o.r.top) bate.push(`${sala} e ${o.sala}`);
    }
    return { letra: Math.min(...placas.map(x => x.letra)), chefe: parseFloat(getComputedStyle(document.querySelector('.do-chefe')).fontSize), corta: placas.some(x => x.corta), quantas: placas.length, cobre, bate };
  });
  for (const [width, height] of [...TELAS, [1366, 650], [1440, 789], [960, 800]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(150); await quieta(p);
    const longe = await olhar(); ok(longe.quantas === 5 && longe.letra > 11.99 && longe.chefe >= 12 && !longe.corta && !longe.cobre.length && !longe.bate.length, `${width}x${height}: cinco placas, botão com 12 px ou mais, sem cobrir outra sala nem outra placa (${JSON.stringify(longe)})`);
    for (const z of [1.4, 2.5]) { await p.evaluate(v => { window.ESC.view.zoom = v; }, z); await p.waitForTimeout(80); const perto = await olhar(); ok(perto.letra > 11.99 && !perto.cobre.length && !perto.bate.length, `${width}x${height}, zoom ${z}: o botão continua legível e as placas não cobrem outra sala (${JSON.stringify(perto)})`); }
    await p.click('#zHome'); await p.waitForTimeout(100);
  }
}
// The scene and the cards follow the list of what waits, not the step.
async function deAcordo(p) {
  const id = por('Slides que falharam', 'montando-carrossel', { tipo: 'carrossel', bruto: null, postagem, erro: falha('edicao') }); store.salvar({ ...store.carregar('post-pra-escolher'), etapa: 'concluido' }); store.salvar({ ...store.carregar('editado-pra-ver'), etapa: 'concluido' });
  const placa = '.badge[data-sala="postagem"] .b-abrir'; await ate(p.waitForFunction(s => document.querySelector(s).textContent === 'Resolver ›', placa), 'carrossel que falhou mudando os slides chama na Postagem');
  const r = await p.evaluate(() => Object.fromEntries(Object.entries(window.ESC.salas).map(([k, s]) => [k, [s.estado, !!document.querySelector(`.badge[data-sala="${k}"] .b-aviso`)].join()])));
  ok(r.postagem === 'problema,true' && r.edicao === 'ocioso,false', `e a Edição, onde ele parou, fica quieta: robô e placa (${JSON.stringify(r)})`);
  await p.click(placa); ok(await visivel(p, `#sec-postagem [data-id="${id}"] .erro`), 'a placa leva pra ele'); await fecharASala(p);
}

const parte = async (nome, fn, p) => { try { await pronta(p); await fn(p); } catch (e) { ok(false, `parou em "${nome}": ${String(e.message || e).split(/\r?\n/)[0]}`); await captar(p, `erro-${nome}`).catch(() => {}); } };
await parte('convite', convite, page);
await Promise.all([['cliques', cliques], ['placas', placas], ['mouse', mouse], ['menosMovimento', menosMovimento], ['tamanhos', tamanhos]].map(async ([nome, fn]) => { const p = await novaPagina(); await parte(nome, fn, p); await p.close(); }));
await parte('deAcordo', deAcordo, page);
await terminar();
