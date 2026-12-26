// Smoke test of the office that invites to click: the balloon until the first room opens, what a click on the scene opens, the cards, the
// mouse, the keyboard and who asked for less motion. Fake Claude, temp data folder, real Chrome/Edge. The invitation comes first, alone
// (opening a room ends it for good); then independent pages run side by side.
import fs from 'node:fs';
import path from 'node:path';
import { checarFerramentas } from '../lib/checagem.mjs';
import { resumoDasSalas } from '../lib/resumo.mjs';
import { carregarSalas } from '../lib/salas.mjs';
import { abrir, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('convite'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_CONTEXTO: '{}' });
const { app, page, novaPagina, ok, ate, url, terminar } = await abrir({ dados });
const { store, roteiro, postagem, falha, por } = fichasDeTeste(app, dados, MP4, '{}');
const { captar, visivel, aberta, foco } = ferramentas({ nome: 'convite', store, ok, ate, url });
const TELAS = [[1440, 900], [1280, 720], [1024, 700]];
const contorno = p => p.evaluate(() => window.ESC.contorno.estado());
const chamando = p => p.evaluate(() => [...document.querySelectorAll('.badge.chama')].map(b => b.dataset.sala).join());
const quieta = p => p.waitForFunction(() => window.ESC.parada()); // the camera stopped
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
  // Looking around: with its card out of the view, the balloon would float over nothing.
  const placaVista = () => p.evaluate(() => document.querySelector('.badge[data-sala="edicao"]').checkVisibility({ visibilityProperty: true })), acompanha = async (visto, msg) => { await p.waitForTimeout(150); const v = [await placaVista(), !!(await balao(p))]; ok(v[0] === visto && v[1] === visto, `${msg} (${v})`); };
  await p.mouse.move(700, 800); await p.mouse.down(); await p.mouse.move(700, 440, { steps: 6 }); await p.mouse.move(1080, 440, { steps: 6 }); await p.mouse.move(1080, 800, { steps: 6 }); await p.mouse.up(); await p.mouse.move(400, 800); await p.mouse.down(); await p.mouse.move(700, 800, { steps: 6 }); await p.mouse.up(); await acompanha(false, 'arrastando até a placa sair, o balão sai junto'); await p.click('#zHome'); await p.waitForTimeout(100); await quieta(p); await acompanha(true, 'e volta com ela');
  await p.mouse.move(60, 60); for (let i = 0; i < 8; i++) { await p.mouse.wheel(0, -120); await p.waitForTimeout(30); } await acompanha(false, 'no zoom também'); await p.click('#zHome'); await p.waitForTimeout(100); await quieta(p);
  await p.click('#ver-guia'); await some('durante o guia não tem balão nem contorno'); await p.keyboard.press('Escape'); await ate(p.waitForSelector('#convite', { state: 'visible' }), 'e ele volta depois');
  await p.click('#ver-duvidas'); await some('com uma janela aberta também não'); await p.keyboard.press('Escape'); await p.waitForSelector('#convite', { state: 'visible' });
  await p.keyboard.press('l'); await some('nem com as placas escondidas (L)'); await p.keyboard.press('l');
  const calma = await novaPagina(); await calma.emulateMedia({ reducedMotion: 'reduce' }); await pronta(calma); await calma.waitForSelector('#convite', { state: 'visible' });
  const vistos = []; for (let i = 0; i < 6; i++) { const x = await contorno(calma); vistos.push(`${x.sala} ${x.pulsando} ${x.nivel}`); await calma.waitForTimeout(150); } ok(vistos.every(v => v === 'edicao false 1'), `com menos movimento, o contorno fica aceso, sem pulsar (${vistos[0]})`); await calma.close();
  // Any way into a room ends it: here, the column.
  await p.click('#lista [data-abrir="roteiro"]'); ok(!(await visivel(p, '#convite')), 'abriu uma sala qualquer, o balão some'); await fecharASala(p); await quieta(p); ok(!(await visivel(p, '#convite')), 'e não volta quando ela fecha');
  await pronta(p); await p.waitForTimeout(300); ok(!(await visivel(p, '#convite')) && (await contorno(p)).sala === null, 'nem depois de recarregar'); ok(!!JSON.parse(fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8')).salaAbertaEm, 'fica guardado no computador');
  ok(await chamando(p) === 'edicao', 'depois do convite, só pulsa a placa do primeiro que espera');
  // With the keyboard: the balloon is gone when the room closes, so the focus goes to the card it pointed to.
  { const arq = path.join(dados, 'inicio.json'), { salaAbertaEm, ...d } = JSON.parse(fs.readFileSync(arq, 'utf8')); void salaAbertaEm; fs.writeFileSync(arq, JSON.stringify(d)); }
  await pronta(p); await p.waitForSelector('#convite', { state: 'visible' }); await p.focus('#convite'); await p.keyboard.press('Enter'); ok(await aberta(p) === 'edicao', 'Enter no balão abre a sala'); await p.keyboard.press('Escape'); await ate(foco(p, '.badge[data-sala="edicao"] .b-abrir'), 'e fechar põe o foco no botão da placa dela'); await quieta(p);
}

// ---- side by side ----
async function cliques(p) {
  for (const [sala, partes] of [['analise', ['tv', 'movel', 'piso', 'robo']], ['roteiro', ['tv', 'movel', 'piso']], ['postagem', ['tv', 'piso']]]) for (const que of partes) {
    await quieta(p); const onde = await lugar(p, sala, que); await p.mouse.move(...onde); await p.mouse.down(); await p.mouse.up();
    ok(await naCena(p, onde) || await aberta(p) === sala, `${sala}: o ponto da ${que} está na cena`); ok(await aberta(p) === sala, `clicar em ${que} abre a sala (${sala})`); await fecharASala(p);
  }
  await quieta(p); const [x, y] = await lugar(p, 'analise', 'piso');
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 20, y, { steps: 4 }); await p.mouse.move(x + 40, y, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(150); ok(await aberta(p) === null, 'arrastar 40 px começando numa sala não abre nada'); await p.click('#zHome'); await p.waitForTimeout(100); await quieta(p);
  { const alvo = () => p.evaluate(() => window.ESC.view.target.x), antes = await alvo(); await p.mouse.move(700, 860); await p.mouse.down(); await p.mouse.up(); await p.mouse.down({ clickCount: 2 }); await p.mouse.move(520, 860, { steps: 6 }); await p.mouse.up({ clickCount: 2 }); await p.waitForTimeout(150); ok(Math.abs(await alvo() - antes) > 1, 'clicar e arrastar logo em seguida também move a cena'); await p.click('#zHome'); await p.waitForTimeout(100); await quieta(p); }
  // The floor: between two rooms, and on a walkway halfway to the boss.
  const entre = await p.evaluate(() => { const { pesquisa: a, analise: b } = window.ESC.salas; return a.centro.clone().add(b.centro).multiplyScalar(0.5).toArray(); });
  for (const [nome, ponto] of [['entre duas salas', entre], ['na frente de tudo', [34, 0, 34]]]) { const q = await noMundo(p, ...ponto); ok(await naCena(p, q), `o chão ${nome} está à vista`); await p.mouse.click(...q); await p.waitForTimeout(80); ok(await aberta(p) === null && await p.evaluate(() => window.ESC.focada()) === null, `clicar no chão ${nome} não abre nada`); }
}
async function placas(p) {
  await p.click('.badge[data-sala="roteiro"] .b-abrir'); ok(await visivel(p, '#sec-roteiro [data-id="roteiro-novo"] [data-acao="aprovar"]'), 'com dois esperando, a placa abre no primeiro, o que ela diz'); await fecharASala(p); await quieta(p);
  // A card in front of another room: there is no such place from where the office opens, so the card is moved there for the click.
  const alvo = await lugar(p, 'pesquisa', 'piso'); await p.evaluate(([x, y]) => { const el = document.querySelector('.badge[data-sala="analise"]'), t = document.querySelector('.badge[data-sala="analise"] .b-title').getBoundingClientRect(); el.style.margin = `${y - t.top - 5}px 0 0 ${x - t.left - 20}px`; }, alvo);
  await p.waitForTimeout(80); ok(await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.badge')?.dataset.sala, alvo) === 'analise', 'a placa da Análise está na frente do piso da Pesquisa'); await p.mouse.click(...alvo); ok(await aberta(p) === 'analise', 'clicar numa placa que está por cima de outra sala abre a sala da placa');
  await p.evaluate(() => { document.querySelector('.badge[data-sala="analise"]').style.margin = ''; }); await fecharASala(p); await quieta(p);
  // More than 4 px between pressing and letting go is a drag, also on a card, on a name and on the boss's button.
  const JANELA = '#sala.aberta, #cerebro.aberta';
  for (const [nome, s] of [['título da placa', '.badge[data-sala="edicao"] .b-title'], ['botão da placa', '.badge[data-sala="edicao"] .b-abrir'], ['nome do robô', '.pill[data-sala="edicao"]'], ['botão do chefe', '.pill[data-sala="cerebro"]']]) {
    if (nome === 'nome do robô') { await p.evaluate(() => { const { view, salas: { edicao: { centro: c } } } = window.ESC; view.zoom = 1.6; view.target.set(c.x + 4, 0, c.z - 4); }); await p.waitForTimeout(100); } // in the whole office only the cards say the names
    const c = await p.locator(s).boundingBox(), y = c.y + c.height / 2, puxar = async dx => { await p.mouse.move(c.x + 12, y); await p.mouse.down(); await p.mouse.move(c.x + 12 + dx, y, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(120); return p.locator(JANELA).count(); };
    ok(await puxar(12) === 0, `arrastar 12 px no ${nome} não abre nada`); ok(await puxar(2) === 1, `e com a mão tremendo 2 px, abre (${nome})`); await p.keyboard.press('Escape'); await p.evaluate(() => window.ESC.visaoGeral()); await p.waitForTimeout(100); await quieta(p);
  }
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
    const E = window.ESC, V = E.salas.edicao.centro.constructor, placas = [...document.querySelectorAll('.badge')].filter(b => b.checkVisibility({ visibilityProperty: true })).map(b => ({ sala: b.dataset.sala, r: b.getBoundingClientRect(), letra: parseFloat(getComputedStyle(b.querySelector('.b-abrir')).fontSize) * b.getBoundingClientRect().width / parseFloat(getComputedStyle(b).width), corta: ['.b-abrir', '.b-title'].some(c => b.querySelector(c).scrollWidth > b.querySelector(c).clientWidth) }));
    // How much of a room (its floor and the two walls at the back) is under the card of another one, in %.
    const cobre = {}, bate = [], N = 24;
    for (const [k, { L }] of Object.entries(E.ilhas)) {
      if (k === 'cerebro') continue;
      const pontos = []; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const u = (i / N - 0.5) * L.w, v = (j / N - 0.5) * L.d; pontos.push([u, 0, v]); if (j <= N / 3) { pontos.push([u, j / (N / 3) * 7, -L.d / 2]); pontos.push([-L.w / 2, j / (N / 3) * 7, u]); } }
      const tela = pontos.map(([x, y, z]) => E.toScreen(new V(L.pos[0] + x, y, L.pos[1] + z))).filter(([x, y]) => x >= 0 && y >= 0 && y <= innerHeight && x <= innerWidth - 346);
      for (const { sala, r } of placas) if (sala !== k && tela.length > 60) { const n = Math.round(100 * tela.filter(([x, y]) => x > r.left && x < r.right && y > r.top && y < r.bottom).length / tela.length); if (n) cobre[`${sala} sobre ${k}`] = n; }
    }
    const bateEm = (a, c) => a.left < c.right && a.right > c.left && a.top < c.bottom && a.bottom > c.top;
    for (const x of placas) for (const o of placas) if (o.sala > x.sala && bateEm(x.r, o.r)) bate.push(`${x.sala} e ${o.sala}`);
    const chefe = document.querySelector('.do-chefe'), nomes = [...document.querySelectorAll('.pill:not(.do-chefe)')].filter(n => n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && bateEm(n.getBoundingClientRect(), chefe.getBoundingClientRect())).map(n => n.dataset.sala);
    // A room whose middle is on the screen has its way in, with its name, next to it (or on it).
    const semEntrada = Object.entries(E.ilhas).filter(([k]) => k !== 'cerebro').filter(([k, { L }]) => {
      const [x, y] = E.toScreen(new V(L.pos[0], 0, L.pos[1])); if (x < 0 || y < 0 || x > innerWidth - 346 || y > innerHeight) return false;
      const minha = placas.find(q => q.sala === k); if (!minha || !(+getComputedStyle(E.placas[k]).opacity > 0.9)) return true;
      const cantos = [-1, 1].flatMap(i => [-1, 1].map(j => E.toScreen(new V(L.pos[0] + i * L.w / 2, 0, L.pos[1] + j * L.d / 2)))), xs = cantos.map(c => c[0]), ys = cantos.map(c => c[1]), { r } = minha;
      return Math.max(Math.min(...xs) - r.right, r.left - Math.max(...xs), Math.min(...ys) - r.bottom, r.top - Math.max(...ys)) > 60 || !E.placas[k].querySelector('.b-title').innerText.trim();
    }).map(([k]) => k);
    return { semEntrada, noChao: innerWidth < 900 ? 0 : document.querySelectorAll('.badge.minima').length, letra: Math.min(...placas.map(x => x.letra)), chefe: parseFloat(getComputedStyle(chefe).fontSize), corta: placas.some(x => x.corta), quantas: placas.length, cobre, bate, nomes };
  });
  const pior = x => Math.max(0, ...Object.values(x.cobre));
  for (const [width, height] of [...TELAS, [1366, 650], [1440, 789], [960, 800], [800, 700]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(150); await quieta(p);
    const longe = await olhar(); ok(longe.quantas === 5 && !longe.noChao && longe.letra > 11.99 && longe.chefe >= 12 && !longe.corta && pior(longe) === 0 && !longe.bate.length && !longe.nomes.length, `${width}x${height}: cinco placas, botão com 12 px ou mais, sem cobrir outra sala, outra placa nem um nome (${JSON.stringify(longe)})`); await captar(p, `tamanho-${width}x${height}`);
    // Close, a card is held at the edge of the screen: it may take a corner of what is there. From the middle, over each room and halfway
    // there, where two cards share the screen.
    // The first one is the zoom of the whole office, only dragged.
    const [meio, inteiro] = await p.evaluate(() => [window.ESC.view.target.toArray(), window.ESC.view.zoom]);
    for (const z of [inteiro, 1.2, 1.4, 1.8, 2.5]) {
      const vistos = []; for (const [sala, quanto] of [['pesquisa', 0], ...['pesquisa', 'roteiro', 'edicao', 'postagem', 'analise'].flatMap(k => [[k, 0.5], [k, 1]])]) { await p.evaluate(([v, k, t, m]) => { const { view, salas: { [k]: { centro: c } } } = window.ESC; view.zoom = v; view.target.set(m[0] + (c.x + 4 - m[0]) * t, 0, m[2] + (c.z - 4 - m[2]) * t); }, [z, sala, quanto, meio]); await p.waitForTimeout(60); vistos.push([`${sala} ${quanto}`, await olhar()]); }
      const n = Math.max(...vistos.map(([, v]) => pior(v))), limite = z !== inteiro ? 2 : width < 900 ? 10 : 5; // from afar a card is as big as a room
      ok(n <= limite && vistos.every(([, v]) => v.letra > 11.99 && !v.corta && !v.bate.length && (z === inteiro || !v.semEntrada.length)), `${width}x${height}, zoom ${+z.toFixed(2)}: ${z === inteiro ? 'só arrastando' : 'toda sala à vista tem nome e botão, legíveis, e'} as placas não se cobrem e tomam no máximo ${limite}% de outra sala (${n}%: ${JSON.stringify(vistos.filter(([, v]) => pior(v) || v.bate.length || v.semEntrada.length || v.corta).map(([k, v]) => [k, v.cobre, v.bate, v.semEntrada, v.corta]))})`);
    }
    await p.click('#zHome'); await p.waitForTimeout(100); await quieta(p);
    // The "+" of the page, as a person presses it. While it flies, no card of a room that is out of the view shows up.
    await p.evaluate(() => { window.__piscou = new Set(); if (window.__olha) return; window.__olha = true; window.ESC.aoTick(() => { if (window.ESC.focada()) return; for (const [k, b] of Object.entries(window.ESC.placas)) { const [x, y] = window.ESC.toScreen(window.ESC.salas[k].centro); if ((x < -13 || y < -13 || x > innerWidth - 333 || y > innerHeight + 13) && /* a card leaves 12 px after the middle of its room does (tickLOD) */ b.checkVisibility({ visibilityProperty: true, opacityProperty: true })) window.__piscou.add(k); } }); });
    const mais = []; for (let i = 0; i < 4; i++) { await p.click('#zIn'); await p.waitForTimeout(60); await quieta(p); await p.waitForTimeout(40); const v = await olhar(); mais.push([v.quantas, v.semEntrada, v.bate, pior(v)]); }
    ok(mais.every(m => !m[1].length && !m[2].length && m[3] <= 2) && mais[1][0] > 0, `${width}x${height}: apertar + quatro vezes não deixa sala à vista sem placa (${JSON.stringify(mais)})`);
    await p.click('#zHome'); await p.waitForTimeout(100); await quieta(p); const piscou = await p.evaluate(() => [...window.__piscou]); ok(!piscou.length, `${width}x${height}: no zoom, nenhuma placa de sala fora da tela pisca (${piscou})`);
  }
}
// Looking around from afar: a room whose middle is behind the zoom buttons, or almost under the column, still has its card. And on the line
// where a card goes away, a hand that trembles does not make it blink.
async function beiradas(p) {
  for (const [width, height] of [[1440, 900], [1280, 720]]) {
    await p.setViewportSize({ width, height }); await pronta(p);
    const r = await p.evaluate(async () => {
      const E = window.ESC, { view } = E, V = E.salas.edicao.centro.constructor, R = new V(1, 0, -1).normalize(), F = new V(1, 0, 1).normalize(), quadro = () => new Promise(requestAnimationFrame), inicio = view.zoom, sem = [], coluna = innerWidth - 346;
      // Puts the middle of a room on a point of the screen.
      const levar = async (k, z, x, y) => { const c = E.salas[k].centro, px = z * innerHeight / 84, sobe = 0.92 / Math.hypot(1, 0.92, 1); view.zoom = z; view.target.copy(c).addScaledVector(R, (innerWidth / 2 - x) / px).addScaledVector(F, (innerHeight / 2 - y) / px / sobe); await quadro(); await quadro(); const [a, b] = E.toScreen(c); if (Math.hypot(a - x, b - y) > 2) throw new Error('fora do lugar'); return E.placas[k].checkVisibility({ visibilityProperty: true }); };
      const botoes = document.querySelector('#zoomCtl').getBoundingClientRect(), pontos = [[coluna - 3, innerHeight * 0.5], [coluna - 18, innerHeight * 0.3], [coluna - 18, innerHeight * 0.65], [botoes.left + 21, botoes.top + 10], [botoes.left + 21, botoes.bottom - 21], [botoes.left - 10, botoes.top + 60], [coluna - 3, innerHeight - 140], [coluna - 18, innerHeight - 90]];
      for (const z of [inicio, (inicio + 1) / 2, 1]) for (const k of ['edicao', 'roteiro', 'analise']) for (const [x, y] of pontos) { await levar(k, z, coluna / 2, innerHeight / 2); if (!await levar(k, z, x, y)) sem.push(`${k} em ${Math.round(x)},${Math.round(y)}, zoom ${z.toFixed(2)}`); }
      let vezes = 0, antes = await levar('edicao', 1, coluna - 8, innerHeight / 2); for (let i = 0; i < 40; i++) { const agora = await levar('edicao', 1, coluna - 8 + i * 0.8 + (i % 2 ? 4 : -4), innerHeight / 2); if (agora !== antes) vezes++; antes = agora; }
      return { sem, vezes, saiu: !antes };
    });
    ok(!r.sem.length, `${width}x${height}: atrás dos botões de zoom ou encostada na coluna, a sala continua com a placa (${r.sem})`); ok(r.vezes === 1 && r.saiu, `${width}x${height}: saindo devagar, com a mão tremendo, a placa some uma vez só (${r.vezes})`);
  }
}
// The key of Post for Me was refused: the rooms that need it say so, at every size.
async function reconectar(p) {
  let recusada = true; await p.route('**/api/estado', async x => { const j = await (await x.fetch()).json(); j.conexoes = { ...j.conexoes, postForMe: true }; j.servicoAtivo = 'postForMe'; j.avisos = { postForMe: recusada ? 'reconectar' : null }; await x.fulfill({ json: j }); });
  for (const [width, height] of [[1440, 900], [800, 700]]) {
    recusada = true; await p.setViewportSize({ width, height }); await pronta(p);
    for (const [sala, tecla] of [['postagem', '4'], ['analise', '5']]) {
      const sinal = await p.evaluate(s => { const el = document.querySelector(`.badge[data-sala="${s}"]`); return [...el.querySelectorAll('.b-aviso, .aviso-sala')].filter(c => c.checkVisibility()).map(c => c.title || c.innerText).join(' | '); }, sala);
      ok(/Reconecte o Post for Me/.test(sinal), `${width}: a placa (${sala}) dá sinal de que é pra reconectar (${sinal})`);
      await p.keyboard.press(tecla); await ate(p.waitForSelector('#sala-reparo:has-text("Reconecte o Post for Me")', { state: 'visible', timeout: 4000 }), `${width}: a janela (${sala}) pede pra reconectar o Post for Me`); await captar(p, `reconectar-${sala}-${width}`);
      if (await visivel(p, '#sala-reparo button')) await p.click('#sala-reparo button'); await ate(p.waitForSelector('#cerebro.aberta #conexoes:not([hidden])', { timeout: 4000 }), 'e o botão leva pras Conexões'); await p.keyboard.press('Escape'); await fecharASala(p); await quieta(p);
    }
    await p.keyboard.press('3'); ok(!(await visivel(p, '#sala-reparo')), 'na Edição ele não aparece'); await p.keyboard.press('4'); recusada = false; await ate(p.waitForSelector('#sala-reparo', { state: 'hidden' }), 'chave nova aceita, o aviso some');
  }
  await p.unrouteAll({ behavior: 'wait' });
}
// A reading of the state asked for before the last one may arrive after it: the screen does not go back.
async function leituraAtrasada(p) {
  let soltar = null, presas = 0; await p.route('**/api/estado', async x => { const r = await x.fetch(), j = await r.json(), minha = presas++; j.videos = j.videos.map(v => (v.id === 'editado-pra-ver' ? { ...v, tema: minha ? 'Nome novo' : 'Nome velho' } : v)); if (!minha) await new Promise(k => { soltar = k; }); await x.fulfill({ json: j }); });
  while (!soltar) await p.waitForTimeout(20); await p.evaluate(() => window.ESC.lerEstado()); const antes = await p.innerText('#lista'); soltar(); await p.waitForTimeout(250); const depois = await p.innerText('#lista');
  ok(antes.includes('Nome novo') && depois.includes('Nome novo') && !depois.includes('Nome velho'), 'uma leitura atrasada do estado não traz de volta o que já mudou'); await p.unrouteAll({ behavior: 'wait' });
}
// The window changes size while the camera is still on its way back.
async function noMeioDoVoo(p) {
  const onde = () => p.evaluate(() => [window.ESC.view.zoom, ...window.ESC.view.target.toArray()].map(n => +n.toFixed(2)).join()), certo = {};
  for (const [width, height] of [[1440, 900], [800, 700]]) { await p.setViewportSize({ width, height }); await pronta(p); certo[width] = await onde(); }
  for (const [de, width, height] of [[[800, 700], 1440, 900], [[1440, 900], 800, 700]]) {
    await p.setViewportSize({ width: de[0], height: de[1] }); await quieta(p); await p.keyboard.press('3'); await p.waitForTimeout(1100); await p.keyboard.press('Escape'); await p.waitForTimeout(120); await p.setViewportSize({ width, height }); await p.waitForTimeout(900); await quieta(p);
    const v = await onde(), n = await p.evaluate(() => [...document.querySelectorAll('.badge')].filter(b => b.checkVisibility({ visibilityProperty: true })).length); ok(v === certo[width] && n === 5, `mudar pra ${width}x${height} no meio da volta enquadra o escritório no tamanho novo (${v} | ${certo[width]}, ${n} placas)`);
  }
}
// What to do about a program that is missing can be read whole, in the window of the Edição; the card only says which one it is.
async function programaFaltando(p) {
  const exec = quais => cmd => ({ ok: !quais.includes(cmd), naoAchou: quais.includes(cmd) }), nada = path.join(dados, 'nada'), tudo = quais => checarFerramentas({ exec: exec(quais), skillsDir: nada, maquinaDir: nada, windows: true });
  const todas = [['claude'], ['ffmpeg'], ['ffprobe'], ['python3', 'python'], ['hyperframes'], []].map(tudo), maior = todas.reduce((a, b) => (b.mensagem.length > a.mensagem.length ? b : a)), doMotor = { ok: false, mensagem: 'Rode de novo o instalador da Oficina (instalar.ps1 no Windows, instalar.sh no Mac).', itens: [{ nome: 'Motor da Oficina', ok: false }] };
  let falta = maior, instalado = null; await p.route('**/api/estado', async x => { const j = await (await x.fetch()).json(); j.checagem = falta; if (!falta.ok) Object.assign(j.salas.find(s => s.chave === 'edicao'), { fazendo: resumoDasSalas(carregarSalas(), [], falta).find(s => s.chave === 'edicao').fazendo }); await x.fulfill({ json: j }); });
  await p.route('**/api/checagem', x => { falta = instalado || falta; return x.fulfill({ json: falta }); }); // only looking again finds what was installed
  const claude = todas[0], placa = '.badge[data-sala="edicao"]', bloco = '#sala-reparo';
  ok(claude.mensagem === maior.mensagem || maior.mensagem.length >= claude.mensagem.length, `a mensagem mais comprida tem ${maior.mensagem.length} letras`);
  for (const [width, height] of [[1440, 900], [1280, 720], [800, 700]]) for (const c of new Set([maior, claude, todas[4], todas[5], doMotor])) {
    falta = c; const nome = c.itens.find(i => !i.ok).nome; await p.setViewportSize({ width, height }); await p.waitForFunction(() => document.querySelector('.badge[data-sala="edicao"]').classList.contains('minima') === innerWidth < 900); await p.evaluate(() => window.ESC.lerEstado()); await quieta(p); // the cards follow the window at the next frame
    const b = await p.evaluate(s => { const el = document.querySelector(`${s} .b-status`); return { texto: el.innerText, corta: el.scrollHeight > el.clientHeight + 1, mostra: el.checkVisibility(), botao: document.querySelector(`${s} .b-abrir`).innerText }; }, placa);
    ok((width < 900 ? !b.mostra : b.mostra && b.texto === `Falta: ${nome}` && !b.corta), `${width}: a placa diz só qual é (${JSON.stringify(b)})`);
    await p.click(`${placa} .b-abrir`); await p.waitForSelector(bloco, { state: 'visible' });
    const j = await p.evaluate(s => { const el = document.querySelector(s), t = el.querySelector('p'), r = el.getBoundingClientRect(), cx = document.querySelector('.sala-caixa').getBoundingClientRect(); return { texto: t.innerText, corta: t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1, dentro: r.top >= cx.top && r.bottom <= cx.bottom && r.right <= cx.right, letra: parseFloat(getComputedStyle(t).fontSize), corpo: document.querySelector('#sala-corpo').clientHeight }; }, bloco);
    ok(j.texto === c.mensagem && !j.corta && j.dentro && j.letra >= 14 && j.corpo > 200, `${width}: na janela da Edição dá pra ler a instrução inteira (${nome}: ${JSON.stringify(j)})`);
    if (c === maior) await captar(p, `falta-${width}`); await fecharASala(p); await quieta(p);
  }
  await p.setViewportSize({ width: 1440, height: 900 }); await p.keyboard.press('2'); ok(!(await visivel(p, bloco)), 'nas outras salas ele não aparece'); await p.click('#sala-topo [data-sala="edicao"]');
  const pediu = p.waitForRequest('**/api/checagem'); await p.click(`${bloco} button`); await ate(pediu, 'Conferir de novo confere'); await ate(p.waitForSelector(`${bloco} :text("Ainda falta")`), 'e diz quando ainda falta');
  instalado = { ok: true, mensagem: null, itens: [] }; await p.click(`${bloco} button`); await ate(p.waitForSelector(bloco, { state: 'hidden' }), 'instalado, o aviso some'); await ate(foco(p, '#sala *'), 'e o foco continua dentro da janela');
  await p.unrouteAll({ behavior: 'wait' });
}
// The scene and the cards follow the list of what waits, not the step.
async function deAcordo(p) {
  { const id = por('Marcado pra um dia', 'pronto-pra-postar', { postagem }), avisos = async dataPlanejada => { store.salvar({ ...store.carregar(id), dataPlanejada }); await p.evaluate(() => window.ESC.lerEstado()); return p.evaluate(() => window.avisosDaHora.length); }, dia = n => new Date(Date.now() + n * 86_400_000).toISOString();
    await p.evaluate(() => { window.avisosDaHora = []; window.Notification = class { static permission = 'granted'; constructor(titulo, { body }) { if (body === 'Marcado pra um dia') window.avisosDaHora.push(titulo); } }; });
    const [vem, foi, outro, mais] = [dia(1), dia(-1), dia(-2), dia(-3)], r = []; for (const d of [vem, foi, foi, vem, foi, outro, mais]) r.push(await avisos(d)); ok(r.join() === '0,1,1,1,1,2,3', `na mão, o lembrete vem no dia marcado, uma vez, e de novo se o dia mudar (${r})`); store.salvar({ ...store.carregar(id), etapa: 'concluido' }); await p.evaluate(() => window.ESC.lerEstado()); }
  store.salvar({ ...store.carregar('post-pra-escolher'), etapa: 'pronto-pra-postar', postagem: { ...postagem, horario: '2020-01-01T18:00:00-03:00' } }); await p.waitForFunction(() => /Hora de postar/.test(document.querySelector('#lista').innerText));
  { const c = (await p.innerText('#lista [data-item="post-pra-escolher"] .falta')).trim(), b = await p.innerText('.badge[data-sala="postagem"] .b-abrir'); ok(b === `${c} ›`, `na hora de postar, a coluna e a placa dizem o mesmo ("${c}", "${b}")`);
    await p.keyboard.press('4'); const naSala = (await p.innerText('#sec-postagem')).match(/Hora de postar.?/g) || []; ok(naSala.length > 0 && naSala.every(t => t.trim() === c), `e a janela também (${JSON.stringify(naSala)})`); await fecharASala(p); await quieta(p); }
  const id = por('Slides que falharam', 'montando-carrossel', { tipo: 'carrossel', bruto: null, postagem, erro: falha('edicao') }); store.salvar({ ...store.carregar('post-pra-escolher'), etapa: 'concluido' }); store.salvar({ ...store.carregar('editado-pra-ver'), etapa: 'concluido' });
  const placa = '.badge[data-sala="postagem"] .b-abrir'; await ate(p.waitForFunction(s => document.querySelector(s).textContent === 'Resolver ›', placa), 'carrossel que falhou mudando os slides chama na Postagem');
  const r = await p.evaluate(() => Object.fromEntries(Object.entries(window.ESC.salas).map(([k, s]) => [k, [s.estado, !!document.querySelector(`.badge[data-sala="${k}"] .b-aviso`)].join()])));
  ok(r.postagem === 'problema,true' && r.edicao === 'ocioso,false', `e a Edição, onde ele parou, fica quieta: robô e placa (${JSON.stringify(r)})`);
  await p.click(placa); ok(await visivel(p, `#sec-postagem [data-id="${id}"] .erro`), 'a placa leva pra ele'); await fecharASala(p);
}

// The opening view, with the balloon on each of the five rooms: whole, on its card and over no other one. The server is left as it is: what
// waits is taken out of what it answers.
async function balaoNasCinco(p) {
  const quem = { roteiro: por('Só o roteiro', 'aprovacao-roteiro', { roteiro }), edicao: por('Só o estilo', 'escolhas-edicao'), postagem: por('Só postar', 'pronto-pra-postar', { postagem }), analise: por('Só o aprendizado', 'concluido', { postagem, analise: { proxima: null, leituras: [{ marco: '48h', em: new Date().toISOString(), numeros: { total: {} }, resumo: 'Foi bem.', funcionou: [], melhorar: [], nota: 4, links: {}, aprendizado: 'Comece com um número.', decisao: null }] } }) };
  let sala = 'pesquisa'; await p.route('**/api/estado', async x => { const j = await (await x.fetch()).json(); j.videos = j.videos.filter(v => v.id === quem[sala]); j.ideias = { ...j.ideias, novas: {}, erros: {}, ideiasComErro: {} }; j.resumo = null; j.inicio.convite = true; await x.fulfill({ json: j }); });
  for (const [width, height] of [[800, 700], [1024, 700], [1280, 720], [1440, 900]]) for (sala of ['pesquisa', 'roteiro', 'edicao', 'postagem', 'analise']) {
    await p.setViewportSize({ width, height }); await p.evaluate(() => window.ESC.lerEstado()); await quieta(p); await p.waitForTimeout(80); const b = await balao(p);
    ok(b?.sala === sala && b.inteiro && b.livre, `${width}x${height}: o balão na placa da ${sala}, inteiro e sem cobrir outra (${JSON.stringify(b)})`); if (width === 800) await captar(p, `balao-800-${sala}`);
  }
  await p.unrouteAll({ behavior: 'ignoreErrors' });
}

const so = process.argv[2]?.split(',');
const parte = async (nome, fn, p) => { try { await pronta(p); await fn(p); } catch (e) { ok(false, `parou em "${nome}": ${String(e.message || e).split(/\r?\n/)[0]}`); await captar(p, `erro-${nome}`).catch(() => {}); } };
if (!so || so.includes('convite')) await parte('convite', convite, page);
await Promise.all([['cliques', cliques], ['placas', placas], ['mouse', mouse], ['menosMovimento', menosMovimento], ['tamanhos', tamanhos], ['beiradas', beiradas], ['reconectar', reconectar], ['noMeioDoVoo', noMeioDoVoo], ['leituraAtrasada', leituraAtrasada], ['programaFaltando', programaFaltando]].filter(([nome]) => !so || so.includes(nome)).map(async ([nome, fn]) => { const p = await novaPagina(); await parte(nome, fn, p); await p.close(); }));
if (!so || so.includes('deAcordo')) await parte('deAcordo', deAcordo, page);
if (!so || so.includes('balaoNasCinco')) { const p = await novaPagina(); await parte('balaoNasCinco', balaoNasCinco, p); await p.close(); } // last: its videos would be waiting in the others too
await terminar();
