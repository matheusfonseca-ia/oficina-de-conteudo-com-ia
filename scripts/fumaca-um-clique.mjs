// Smoke test of one click that lands right after a reading of the state changed what is on the screen: in the gallery, in the window of
// a style and on the list of the room it never starts an edit nobody chose. Also the players that fail late, the refusal that has to be
// read and where the notice shows. Fake Claude, temp data folder, real Chrome/Edge. The rest is in scripts/fumaca-galeria.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { TAMANHOS, abrir, abrirNaSala, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('clique'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4')); process.env.OFC_TEST_MP4 = MP4;
const contexto = JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao: 'vertical', duracao: 60 }], formatos: ['reels-com-broll'], estilosVisuais: [], preferencias: null });
const { app, page: p, ok, ate, url, terminar } = await abrir({ dados });
const { store, escolhas, por } = fichasDeTeste(app, dados, MP4, contexto), { captar, visivel, caixa } = ferramentas({ nome: 'clique', store, ok, ate, url });
const E = '#sec-edicao', J = '#ver-estilo', ve = f => `${J} [data-ve="${f}"]`, item = id => `${ve('usar')}[data-video="${id}"]`, TODOS = `${E} [data-acao-lista="estilo-pra-todos"]`;
let dia = 9;
// A finished video, each one newer than the one before, with a style of its own.
function pronto(tema, efeitos) {
  const id = por(tema, 'concluido'), quando = new Date(Date.now() - --dia * 864e5), arq = n => path.join(store.pasta(id), 'edit', n);
  fs.writeFileSync(arq('escolhas.json'), JSON.stringify({ ...escolhas, respostas: { ...escolhas.respostas, efeitos } })); fs.utimesSync(arq('final.mp4'), quando, quando); return id;
}
const espera = tema => por(tema, 'escolhas-edicao'), sair = (id, etapa = 'cancelado') => store.salvar({ ...store.carregar(id), etapa, canceladoDe: 'escolhas-edicao' });
const pedidos = []; p.on('request', r => { if (r.url().endsWith('/api/galeria/usar')) pedidos.push(r.postDataJSON().videos); });
const parar = () => p.waitForTimeout(700), abrirCartao = async nome => { await parar(); await p.click(`${E} .lado-detalhe .estilo:has(b:text-is("${nome}"))`); await p.waitForSelector(`${J}.aberta`); await parar(); };
// The mouse is over `alvo` when a reading brings `mudar`: the click comes right after it. → what was asked to the server.
async function logoDepois(alvo, mudar, chegou, arg) {
  const c = await caixa(p, alvo), x = c.x + c.width / 2, y = c.y + c.height / 2; await p.mouse.move(x, y); await parar(); pedidos.length = 0;
  mudar(); await p.waitForFunction(chegou, arg, { polling: 'raf' }); await p.mouse.click(x, y); await p.waitForTimeout(900); return { x, y, pedidos: JSON.stringify(pedidos) };
}
const temVideos = ([s, n]) => document.querySelector(s)?.innerText.includes(`(${n})`), topo = s => caixa(p, s).then(c => Math.round(c.y)), lista = () => p.locator(`${J} .em-qual button b`).allInnerTexts();
let passo = 'abrir';
try {
  pronto('Vídeo da loja', 'Os do estilo'); pronto('Vídeo da obra', 'Nenhum'); const um = espera('Primeira gravação');
  await p.goto(url); await p.waitForFunction(() => window.ESC?.ultimoEstado); await abrirNaSala(p, 'edicao', 'estilos');

  passo = 'de um pra dois esperando'; await abrirCartao('Vídeo da loja'); let dois;
  { const r = await logoDepois(ve('usar'), () => { dois = espera('Segunda gravação'); }, temVideos, [J, 2]); ok(r.pedidos === '[]' && await visivel(p, J), `chegou a segunda gravação com o mouse em Usar este estilo: o clique não começa nada (${r.pedidos})`); await captar(p, 'dois'); }
  ok(await visivel(p, item(um)) && await p.locator(ve('usar')).count() === 1, 'o botão continua sendo o da primeira');
  { const a = await caixa(p, ve('todos')), b = await caixa(p, ve('usar')); ok(a.x + a.width < b.x, 'e Usar em todos fica no lugar dele, longe do outro'); }
  await p.click(ve('usar')); await p.waitForSelector(`${J}.aberta`, { state: 'detached' }); await p.waitForTimeout(300); ok(JSON.stringify(pedidos) === JSON.stringify([[um]]), `depois, o clique usa só na primeira (${JSON.stringify(pedidos)})`);

  passo = 'de dois pra três'; const tres = espera('Terceira gravação'); await p.waitForSelector(`${E} [data-pasta="${tres}"]`); await abrirNaSala(p, 'edicao', 'estilos'); await abrirCartao('Vídeo da loja'); const antes = await lista(); let quatro;
  { const r = await logoDepois(ve('todos'), () => { quatro = espera('Quarta gravação'); }, temVideos, [J, 3]); ok(r.pedidos === '[]' && await visivel(p, J), `Usar em todos passou de 2 pra 3 com o mouse nele: o clique não começa nada (${r.pedidos})`); }
  ok(antes.length === 2 && JSON.stringify(await lista()) === JSON.stringify([...antes, 'Quarta gravação']), `a gravação nova entra no fim da lista (${await lista()})`);

  passo = 'um vídeo sai da lista'; { const [a, b] = await p.locator(ve('usar')).evaluateAll(l => l.map(x => x.dataset.video)), onde = await topo(item(b)), sai = i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa === 'cancelado';
    const r = await logoDepois(item(a), () => sair(a), sai, a); ok(r.pedidos === '[]' && await visivel(p, J), `o primeiro da lista saiu com o mouse nele: o clique não vai pro seguinte (${r.pedidos})`);
    ok(await visivel(p, `${item(a)}:disabled:has-text("Cancelado")`) && await topo(item(b)) === onde, 'ele fica no lugar, desligado e com o motivo, e os outros não se mexem'); await captar(p, 'saiu');
    await p.mouse.click(r.x, r.y); await p.waitForTimeout(300); ok(!pedidos.length, 'e continua sem fazer nada depois'); ok(await p.innerText(ve('todos')) === 'Usar em todos (2)', 'Usar em todos conta só quem espera');
    await p.click(ve('todos')); await p.waitForSelector(`${J}.aberta`, { state: 'detached' }); ok(pedidos.length === 1 && !pedidos[0].includes(a) && pedidos[0].length === 2, `e manda só os que estavam na tela (${JSON.stringify(pedidos)})`); }

  passo = 'o vídeo do botão sai'; const cinco = espera('Quinta gravação'); await p.waitForSelector(`${E} [data-pasta="${cinco}"]`); await abrirNaSala(p, 'edicao', 'estilos'); await abrirCartao('Vídeo da loja'); sair(cinco);
  await ate(p.waitForFunction(() => /“Quinta gravação”.*(Cancelado|cancelado)/s.test(document.querySelector('#ver-estilo-pe').innerText) && !document.querySelector('#ver-estilo [data-ve="usar"]:not(:disabled)'), null, { timeout: 5000 }), 'o único que esperava saiu: a janela diz isso, sem botão pra usar'); await p.keyboard.press('Escape');

  passo = 'os cartões recarregam'; await abrirNaSala(p, 'edicao', 'estilos'); const primeiro = `${E} .lado-detalhe .estilo >> nth=1`; // the one with the badge does not move
  await logoDepois(primeiro, () => pronto('Vídeo mais novo', 'Completos'), () => document.querySelectorAll('#sec-edicao .lado-detalhe .estilo b')[1]?.innerText === 'Vídeo mais novo'); ok(!(await visivel(p, J)), 'a galeria mudou debaixo do mouse: o clique não abre outro estilo');
  await p.click(primeiro); await ate(p.waitForSelector(`${J}.aberta`, { timeout: 3000 }), 'e o clique seguinte abre'); await p.keyboard.press('Escape');

  passo = 'o botão da sala'; const seis = espera('Sexta gravação'); espera('Sétima gravação'); await p.waitForSelector(TODOS); await abrirNaSala(p, 'edicao', seis); await parar(); espera('Oitava gravação'); await p.waitForFunction(temVideos, [TODOS, 3], { polling: 'raf' });
  { const c = await caixa(p, TODOS); await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2); await p.waitForTimeout(400); ok(!(await visivel(p, `${E} .pasta.aqui[data-pasta="estilos"]`)), '"Usar um estilo em todos" acabou de mudar de número: o clique não conta'); await parar(); await p.click(TODOS); ok(await visivel(p, `${E} .pasta.aqui[data-pasta="estilos"]`), 'e o seguinte leva pros Estilos'); }

  passo = 'pelo teclado'; for (const [tecla, tema] of [['Enter', 'Décima gravação'], ['Space', 'Décima primeira']]) {
    await abrirNaSala(p, 'edicao', 'estilos'); await abrirCartao('Vídeo da loja'); const n = await p.locator(ve('usar')).count(); await p.focus(ve('todos')); await parar(); pedidos.length = 0;
    const chegou = espera(tema); await p.waitForFunction(temVideos, [J, n + 1], { polling: 'raf' }); await p.keyboard.press(tecla); await p.waitForTimeout(500);
    ok(!pedidos.length && await visivel(p, J), `${tecla} logo depois da mudança não começa nada (${JSON.stringify(pedidos)})`); ok(await p.evaluate(s => document.activeElement?.matches(s), ve('todos')), 'e o foco continua no mesmo botão');
    // The one with the focus goes away: the keyboard goes on inside the window, on a button that uses nothing.
    await p.focus(item(chegou)); sair(chegou); await p.waitForFunction(s => document.querySelector(s)?.disabled, item(chegou)); await p.waitForTimeout(60); ok(await p.evaluate(() => document.activeElement?.id) === 'ver-estilo-fechar', 'o vídeo com o foco saiu da lista: o foco vai pro Fechar, e não some'); await p.keyboard.press('Escape');
  }
  // The key that comes with time counts. It fails on the server, so that nobody leaves the list.
  await abrirCartao('Vídeo da loja'); await p.route('**/api/galeria/usar', x => x.fulfill({ status: 500, json: { erro: 'De propósito.' } })); const primeiroDaLista = ve('usar'); await p.focus(primeiroDaLista); pedidos.length = 0; await p.keyboard.press('Enter'); await ate(p.waitForSelector(`${J} .erro:has-text("De propósito")`, { timeout: 4000 }), 'com calma, o Enter vale'); ok(pedidos.length === 1 && await p.evaluate(() => document.activeElement?.matches('#ver-estilo [data-ve="usar"]')), `uma vez só, e o foco volta pro botão depois do erro (${JSON.stringify(pedidos)})`); await p.unroute('**/api/galeria/usar'); await p.keyboard.press('Escape');
  // A reading that changes nothing takes nobody's click: right after it, the first one counts.
  passo = 'leitura sem novidade'; const logoAposLer = () => p.evaluate(async () => { const era = window.ESC.ultimoEstado; while (window.ESC.ultimoEstado === era) await new Promise(requestAnimationFrame); }); let abriram = 0;
  for (let i = 0; i < 4; i++) { const c = await caixa(p, primeiro); await p.mouse.move(c.x + 20, c.y + 20); await logoAposLer(); await p.mouse.click(c.x + 20, c.y + 20); if (await p.waitForSelector(`${J}.aberta`, { timeout: 500 }).then(() => true, () => false)) abriram++; await p.keyboard.press('Escape'); await parar(); } ok(abriram === 4, `logo depois de uma leitura sem novidade, o primeiro clique vale sempre (${abriram} de 4)`);

  passo = 'erro atrasado'; const seguro = s => p.evaluate(x => { window.__velho = document.querySelector(x); }, `${s} video`), atrasado = async (s, msg) => { await p.waitForSelector(`${s} video`); ok(await p.evaluate(x => { const agora = document.querySelector(`${x} video`), outro = agora !== window.__velho; window.__velho.dispatchEvent(new Event('error')); return outro && agora.isConnected; }, s), msg); };
  await abrirCartao('Vídeo da loja'); await seguro(`${J}-video`); await p.keyboard.press('Escape'); await abrirCartao('Vídeo da obra'); await atrasado(`${J}-video`, 'o erro atrasado do vídeo de antes não apaga o de agora: estilo'); await p.keyboard.press('Escape'); await fecharASala(p);
  await p.click('[data-acao-lista="historico"]'); await p.waitForSelector('#hist-video video'); await seguro('#hist-video'); await p.click('#hist-lista .item:not(.aqui)'); await p.waitForFunction(() => document.querySelector('#hist-video video') !== window.__velho); await atrasado('#hist-video', 'nem em Prontos'); await p.keyboard.press('Escape');
  const previas = ['Prévia A', 'Prévia B'].map(t => por(t, 'aprovacao-video', {}, { previa: true })), verPrevia = async id => { await abrirNaSala(p, 'edicao', id); await p.click(`${E} [data-id="${id}"] [data-acao="previa"]`); await p.waitForSelector('#previa-video video'); };
  await p.waitForSelector(`#lista [data-item="${previas[1]}"]`); await verPrevia(previas[0]); await seguro('#previa-video'); await p.keyboard.press('Escape'); await verPrevia(previas[1]); await atrasado('#previa-video', 'nem na prévia'); await p.keyboard.press('Escape');

  passo = 'recusa'; await abrirNaSala(p, 'edicao', seis); await abrirCartao('Vídeo da loja'); await p.waitForFunction(() => { const v = window.ESC.ultimoEstado; if (window.__e && window.__e !== v) return true; window.__e = v; return false; }, null, { polling: 'raf' }); sair(seis); await p.click(ve('usar'));
  await p.waitForSelector(`${J}.aberta`, { state: 'detached' }); await p.waitForTimeout(400); ok(await visivel(p, '#aviso') && /não está esperando/.test(await p.innerText('#aviso')), 'recusado porque começou em outro lugar: a janela fecha e o motivo continua na tela');

  passo = 'o aviso'; const nova = espera('Nona gravação'); await p.waitForSelector(`${E} [data-pasta="${nova}"]`); await abrirNaSala(p, 'edicao', nova);
  const livre = async (barra, onde) => { for (const [w, h] of [...TAMANHOS, [1440, 789], [1440, 860], [1920, 950]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150); const r = await p.evaluate(b => { const a = document.querySelector('#aviso'); a.innerHTML = '<span>Estilo “Cortes secos com letra amarela e fundo escuro” pronto pra usar.</span><button type="button">Ver</button>'; a.hidden = false; const x = a.getBoundingClientRect(), y = document.querySelector(b).getBoundingClientRect(); a.hidden = true; return [Math.round(x.bottom), Math.round(y.top)]; }, barra); ok(r[0] <= r[1], `${onde} em ${w}x${h}: o aviso fica acima da faixa de baixo (${r})`); } await p.setViewportSize({ width: 1440, height: 900 }); };
  await livre(`${E} .barra-do-post`, 'na sala'); await abrirCartao('Vídeo da loja'); await livre(`${J}-pe`, 'no estilo'); await p.evaluate(() => document.querySelector('#ver-estilo').classList.add('deitado')); await livre(`${J}-pe`, 'no estilo deitado');
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await captar(p, 'erro').catch(() => {}); }
await terminar();
