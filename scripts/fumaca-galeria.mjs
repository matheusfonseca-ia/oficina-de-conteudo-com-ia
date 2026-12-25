// Smoke test of the gallery "Usar o estilo de um vídeo anterior": what each card shows, the window where the style is watched before it
// is used, "Usar em todos", what does not fit, hiding one, and two quick clicks, which never start an edit nobody asked for. At the end,
// the engine's own panel, with and without the word of the Oficina. Fake Claude, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MOTOR } from '../config.mjs';
import { TAMANHOS, abrir, abrirNaSala, clicarNoEstilo, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('galeria'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
const contexto = (orientacao, mais = {}) => JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao, duracao: 60 }], formatos: ['reels-com-broll', 'reels-de-negocio'], estilosVisuais: [], preferencias: null, ...mais });
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_PAINEL_MS: '60000' });
const { app, page: p, novaPagina, ok, ate, url, terminar } = await abrir({ dados });
const { store, escolhas, por } = fichasDeTeste(app, dados, MP4, contexto('vertical'));
const { captar, acao, visivel, foco, caixa, cabe, doisCliques, etapaNaTela } = ferramentas({ nome: 'galeria', store, ok, ate, url });
const E = '#sec-edicao', J = '#ver-estilo', ve = f => `${J} [data-ve="${f}"]`, edit = (id, n) => path.join(store.pasta(id), 'edit', n);
const NEGOCIO = { ...escolhas, formato: { id: 'reels-de-negocio', nome: 'Reels de Negócio' }, estiloVisual: { id: 'pixelado', nome: 'Pixelado' }, resumo: [['Formato', 'Reels de Negócio'], ['Estilo visual', 'Pixelado']] };
let dia = 0;
// A finished video. `gosto`: what was asked on the review. `muda`: what makes its style another one.
function pronto(tema, { base = escolhas, muda = null, gosto = '', cores = null } = {}) {
  const id = por(tema, 'concluido'), quando = new Date(Date.now() - ++dia * 864e5), w = (n, t) => fs.writeFileSync(edit(id, n), t);
  w('escolhas.json', JSON.stringify({ ...base, respostas: { ...base.respostas, ...muda } })); if (gosto) w('plano.md', `- **[gosto]** ${gosto}`); if (cores) w('cores.json', JSON.stringify(cores)); fs.utimesSync(edit(id, 'final.mp4'), quando, quando); return id;
}
const ultima = (e, mais = {}) => fs.writeFileSync(path.join(dados, 'ultimas-escolhas.json'), JSON.stringify({ escolhas: e, orientacao: 'vertical', resumo: `${e.formato.nome} + ${e.estiloVisual.nome}`, salvoEm: new Date().toISOString(), videoId: 'x', ...mais }));
const cartao = nome => `${E} .lado-detalhe .estilo:has(b:text-is("${nome}"))`, abrirCartao = async nome => { await clicarNoEstilo(p, cartao(nome)); };
const nomes = () => p.locator(`${E} .lado-detalhe .estilo b`).allInnerTexts(), etapa = id => store.carregar(id).etapa, comecou = id => store.carregar(id).historico.filter(h => ['estilo salvo', 'escolhas prontas'].includes(h.nota)).length;
const pedidos = []; p.on('request', r => { if (r.url().endsWith('/api/galeria/usar')) pedidos.push(r.postDataJSON()); });
// The server answers in a moment: slow enough here for the second click to arrive before it.
await p.route('**/api/galeria/usar', async r => { await new Promise(x => setTimeout(x, 450)); await r.continue(); });
const parar = () => p.waitForTimeout(700); // longer than the time in which two clicks are one
let passo = 'sem nada na galeria';
try {
  const novo = por('Gravação nova', 'escolhas-edicao'); await p.goto(url); await p.waitForFunction(() => window.ESC?.ultimoEstado); await abrirNaSala(p, 'edicao', novo);
  await ate(p.waitForSelector(`${E} [data-id="${novo}"] [data-novo-estilo]`), 'sem estilo nenhum, convida a colar o link de um vídeo');
  ok(await p.locator(`${E} .barra-do-post .forte`).innerText() === 'Escolher do zero' && !(await p.locator(`${E} .galeria`).count()), 'e abre em Escolher do zero, o botão forte');

  passo = 'os cartões';
  const cores = { fundo: '#102030', destaque: '#F7C948', texto: '#FFFFFF' };
  const loja = pronto('3 automações pra loja', { base: NEGOCIO, gosto: 'Legenda 10% maior. Frase acumulando: 54 → 65 px.', cores }); pronto('Vendas de março', { base: NEGOCIO }); const semArquivo = pronto('Cliente indeciso', { muda: { musica: 'Sem música' } }), soCores = pronto('Bastidores', { muda: { efeitos: 'Nenhum' }, cores });
  pronto('Formato que sumiu', { base: { ...escolhas, formato: { id: 'cards-em-orbita', nome: 'Cards em Órbita' } } }); fs.copyFileSync(path.resolve('tests/fixtures/ponto.png'), edit(semArquivo, 'miniatura.jpg')); fs.rmSync(edit(semArquivo, 'final.mp4')); fs.rmSync(edit(soCores, 'final.mp4'));
  ultima(NEGOCIO); await ate(p.waitForFunction(() => document.querySelectorAll('#sec-edicao .lado-detalhe .estilo').length === 4), 'os vídeos exportados entram sozinhos, um cartão por estilo');
  ok((await nomes())[0] === '3 automações pra loja' && await p.locator(`${E} .estilo`).first().locator('.ultimo').innerText() === 'Último', `o primeiro leva o selo Último (${await nomes()})`); ok(/Usado em 2 vídeos/.test(await p.innerText(cartao('3 automações pra loja'))), 'e diz em quantos vídeos foi usado');
  ok((await nomes()).at(-1) === 'Formato que sumiu' && await visivel(p, `${E} .estilo.apagado .motivo:has-text("não está instalado")`), 'o que não serve fica no fim, apagado, com o motivo');
  ok(await p.locator(`${cartao('3 automações pra loja')} img`).count() === 1 && await p.locator(`${cartao('Cliente indeciso')} img`).count() === 1 && await p.locator(`${cartao('Bastidores')} .amostra`).count() === 1, 'cada um mostra a imagem do vídeo ou, sem ela, as cores');
  for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(200); await cabe(p, `galeria em ${w}x${h}`);
    ok(await p.evaluate(() => { const r = document.querySelector('#sec-edicao .rolagem').getBoundingClientRect(), b = document.querySelector('#sec-edicao .estilo b').getBoundingClientRect(), z = document.querySelector('#sec-edicao [data-acao="painel"]'), j = document.querySelector('.sala-caixa').getBoundingClientRect(); return b.bottom <= r.bottom && z.checkVisibility() && z.getBoundingClientRect().bottom <= j.bottom && z.getBoundingClientRect().top >= r.bottom; }), `galeria em ${w}x${h}: dá pra ler o nome dos primeiros sem rolar, e Escolher do zero fica à vista`); }
  await p.setViewportSize({ width: 1440, height: 900 }); await captar(p, 'cartoes');

  passo = 'ver um estilo';
  await abrirCartao('3 automações pra loja'); await ate(p.waitForFunction(() => { const v = document.querySelector('#ver-estilo-video video'); return v && !v.paused && v.currentTime > 0; }, null, { timeout: 5000 }), 'clicar no cartão toca o vídeo'); const texto = await p.innerText(`${J}-dados`);
  ok(/Reels de Negócio/.test(texto) && /Pixelado/.test(texto) && /Legenda 10% maior…/.test(texto) && !/65 px/.test(texto) && await p.locator(`${J} .cores span`).count() === 3, 'e mostra formato, visual, cores e o que ele sempre faz, sem as notas técnicas'); ok(etapa(novo) === 'escolhas-edicao', 'ver não começa nada');
  ok(!(await p.locator(ve('esconder')).count()), 'o Último não tem "Não mostrar este"'); ok(await p.locator(`${J} .forte`).allInnerTexts().then(l => l.join()) === 'Usar este estilo' && /Gravação nova/.test(await p.innerText(`${J}-pe`)), 'o botão forte é Usar este estilo, e diz em qual vídeo');
  await p.evaluate(() => { const v = document.querySelector('#ver-estilo-video video'); v.muted = true; v.loop = true; v.dataset.eu = '1'; window.__pausas = 0; v.addEventListener('pause', () => window.__pausas++); return v.play(); }); await p.waitForTimeout(3300);
  ok(await p.evaluate(() => { const v = document.querySelector('#ver-estilo-video video'); return v.dataset.eu === '1' && !v.paused && !window.__pausas; }), 'a tela se atualiza sem parar o vídeo');
  for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(120); ok(await p.evaluate(() => { const j = document.querySelector('#ver-estilo .caixa').getBoundingClientRect(), dentro = s => { const r = document.querySelector(s).getBoundingClientRect(); return r.width > 0 && r.left >= j.left && r.right <= j.right && r.top >= j.top && r.bottom <= j.bottom; }; return j.top >= 0 && j.bottom <= innerHeight && dentro('#ver-estilo-video video') && dentro('#ver-estilo [data-ve="usar"]') && document.querySelector('#ver-estilo-dados').scrollWidth <= document.querySelector('#ver-estilo-dados').clientWidth; }), `a janela em ${w}x${h}: o vídeo inteiro e o botão à vista`); }
  await p.setViewportSize({ width: 1440, height: 900 }); await p.keyboard.press('Escape'); ok(!(await visivel(p, J)) && await visivel(p, E), 'o Esc fecha só o estilo'); await ate(foco(p, '[data-foco="estilo-video:' + loja + '"]'), 'e o foco volta pro cartão');
  await abrirCartao('Cliente indeciso'); ok(await p.locator(`${J}-video img`).count() === 1 && /não está mais na pasta/.test(await p.innerText(`${J}-video`)) && await visivel(p, ve('usar')), 'vídeo sem o arquivo: mostra a imagem, diz por quê e ainda dá pra usar'); await p.keyboard.press('Escape');
  await abrirCartao('Bastidores'); ok(await p.locator(`${J}-video .amostra`).count() === 1, 'sem imagem: mostra as cores'); await p.keyboard.press('Escape');
  await abrirCartao('Formato que sumiu'); ok(await visivel(p, `${J} .nao-serve:has-text("não está instalado")`) && !(await p.locator(`${ve('usar')}, ${ve('todos')}`).count()), 'o que não serve abre com o motivo e sem botão de usar');
  passo = 'não mostrar este'; await p.click(ve('esconder')); await ate(p.waitForSelector(cartao('Formato que sumiu'), { state: 'detached' }), '"Não mostrar este" some com o cartão'); await ate(p.waitForFunction(() => !document.querySelector('#ver-estilo.aberta'), null, { timeout: 5000 }), 'a janela dele fecha'); ok(!!store.carregar('formato-que-sumiu') && fs.existsSync(edit('formato-que-sumiu', 'final.mp4')), 'e o vídeo continua');

  // Whatever shows up under the mouse gets the second click: here the buttons are put right there.
  passo = 'dois cliques no cartão'; const outro = por('Outra gravação', 'escolhas-edicao'); await p.waitForSelector(`${E} [data-pasta="${outro}"]`); await parar();
  const embaixo = async (alvo, de) => { const c = await caixa(p, de), x = c.x + c.width / 2, y = c.y + Math.min(40, c.height / 2); await p.evaluate(([s, l, t]) => document.head.insertAdjacentHTML('beforeend', `<style id="por-cima">${s} { position: fixed !important; z-index: 99; left: ${l - 60}px; top: ${t - 20}px; }</style>`), [alvo, x, y]); return [x, y]; }, tirar = () => p.evaluate(() => document.querySelector('#por-cima')?.remove());
  // On the window, before the page decides whose click it is (src/cliques.js).
  await p.evaluate(() => { window.__alvos = []; addEventListener('click', e => { const d = e.target.closest('button')?.dataset; window.__alvos.push(d?.ve || d?.acao || (d?.verEstilo ? 'cartao' : '')); }, true); });
  const alvos = () => p.evaluate(() => window.__alvos.splice(0).join());
  for (const [faz, ms] of [['usar', 60], ['usar', 350], ['todos', 150], ['esconder', 150]]) { const de = cartao('Cliente indeciso'), [x, y] = await embaixo(ve(faz), de); await doisCliques(p, x, y, ms); await parar(); const quem = await alvos(); await tirar();
    ok(quem === `cartao,${faz}` && await visivel(p, J) && !pedidos.length && etapa(novo) === 'escolhas-edicao' && etapa(outro) === 'escolhas-edicao' && (await nomes()).includes('Cliente indeciso'), `dois cliques no cartão (${ms} ms) com "${faz}" embaixo do mouse: só abre (${quem})`); await p.keyboard.press('Escape'); await parar(); }
  await p.focus(cartao('Cliente indeciso')); await p.keyboard.down('Enter'); await p.waitForSelector(`${J}.aberta`); await p.focus(ve('usar')); for (let i = 0; i < 4; i++) await p.keyboard.down('Enter'); await p.keyboard.up('Enter'); await p.waitForTimeout(300); ok(!pedidos.length && await visivel(p, J), 'Enter segurado no cartão também só abre'); await p.keyboard.press('Escape');

  for (const [de, faz] of [[acao('edicao', 'painel'), 'painel'], [cartao('Cliente indeciso'), 'cartao']]) { await abrirCartao('3 automações pra loja'); const [x, y] = await embaixo(`${J}-fechar`, de); await parar(); await alvos(); await doisCliques(p, x, y, 200); await parar(); const quem = await alvos(); await tirar(); ok(quem === `,${faz}` && !(await visivel(p, J)) && !(await visivel(p, '#modal')), `dois cliques em Fechar com "${faz}" embaixo: só fecha (${quem})`); }

  passo = 'usar'; await parar(); await abrirCartao('Cliente indeciso'); await parar(); { const c = await caixa(p, ve('usar')); await doisCliques(p, c.x + c.width / 2, c.y + c.height / 2, 90); }
  await ate(p.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).etapa !== 'escolhas-edicao', novo), '"Usar este estilo" começa a edição'); await parar(); ok(pedidos.length === 1 && JSON.stringify(pedidos[0].videos) === JSON.stringify([novo]) && comecou(novo) === 1 && etapa(outro) === 'escolhas-edicao', `e dois cliques nele começam uma só, no vídeo certo (${JSON.stringify(pedidos)})`);
  ok(JSON.parse(fs.readFileSync(edit(novo, 'escolhas.json'), 'utf8')).respostas.musica === 'Sem música', 'com o estilo escolhido'); ok(!(await visivel(p, J)) && !(await visivel(p, '#modal')), 'a janela fecha e nada mais abre'); await etapaNaTela(p, novo, 'aprovacao-video');

  passo = 'o último, sem vídeo pronto'; const deLonge = { ...escolhas, estiloVisual: { id: 'claro', nome: 'Claro' }, respostas: { ...escolhas.respostas, musica: 'Outro clima: calma' } }; ultima(deLonge); await abrirNaSala(p, 'edicao', outro);
  await ate(p.waitForSelector(`${cartao('Reels com B-roll + Claro')} .ultimo`), 'a última escolha aparece com o nome do formato e do visual'); ok(/Ainda sem vídeo pronto/.test(await p.innerText(cartao('Reels com B-roll + Claro'))), 'e diz que ainda não tem vídeo'); await abrirCartao('Reels com B-roll + Claro'); ok(!(await p.locator(ve('esconder')).count()) && !(await p.locator(`${J}-video video`).count()), 'também sem "Não mostrar este"'); await p.keyboard.press('Escape');

  passo = 'usar em todos'; const terceira = por('Terceira gravação', 'escolhas-edicao'), deitada = por('Aula gravada deitada', 'escolhas-edicao'); fs.writeFileSync(edit(deitada, 'painel-contexto.json'), contexto('horizontal')); await p.waitForSelector(`${E} [data-acao-lista="estilo-pra-todos"]:has-text("(3)")`); pedidos.length = 0; await parar();
  await abrirCartao('3 automações pra loja'); ok(await p.innerText(ve('todos')) === 'Usar em todos (3)', 'com três esperando, oferece Usar em todos (3)'); await captar(p, 'tres'); await parar(); { const c = await caixa(p, ve('todos')); await doisCliques(p, c.x + c.width / 2, c.y + c.height / 2, 120); }
  await ate(p.waitForSelector(`${J} .o-que-deu li:has-text("Aula gravada deitada"):has-text("horizontal")`), 'aplica, e lista o que não aceitou, com o motivo'); await parar(); ok(pedidos.length === 1 && await p.locator(`${J} .o-que-deu li`).count() === 1 && comecou(outro) === 1 && comecou(terceira) === 1 && etapa(deitada) === 'escolhas-edicao', 'uma vez só em cada um, e quem não aceitou continua esperando'); await captar(p, 'resultado');
  await p.click(ve('entendi')); ok(!(await visivel(p, J)), 'Entendi fecha'); await etapaNaTela(p, terceira, 'aprovacao-video'); await etapaNaTela(p, outro, 'aprovacao-video');

  // Closed while the answer is on its way: who did not take it is still said.
  passo = 'fechar no meio'; const sexta = por('Sexta gravação', 'escolhas-edicao'); await abrirNaSala(p, 'edicao', sexta); await parar(); await abrirCartao('3 automações pra loja'); await parar(); await p.click(ve('todos')); await p.keyboard.press('Escape'); await ate(p.waitForSelector('#aviso:has-text("1 vídeo não aceitou")', { timeout: 5000 }), 'fechou antes da resposta: o aviso diz que um não aceitou'); ok(comecou(sexta) === 1 && etapa(deitada) === 'escolhas-edicao', 'e o outro começou'); await etapaNaTela(p, sexta, 'aprovacao-video');

  passo = 'Estilos'; const a = por('Quarta gravação', 'escolhas-edicao'), b = por('Quinta gravação', 'escolhas-edicao'); await p.waitForSelector(`${E} [data-pasta="${b}"]`); await abrirNaSala(p, 'edicao', 'estilos'); pedidos.length = 0; await parar();
  await abrirCartao('Bastidores'); ok(await p.locator(`${J} .em-qual button`).count() === 3 && !(await p.locator(`${J} .forte`).count()), 'fora da escolha, pergunta em qual vídeo usar'); await parar(); { const c = await caixa(p, `${ve('usar')}[data-video="${a}"]`); await doisCliques(p, c.x + c.width / 2, c.y + c.height / 2, 200); }
  await etapaNaTela(p, a, 'aprovacao-video'); ok(pedidos.length === 1 && comecou(a) === 1 && etapa(b) === 'escolhas-edicao' && etapa(deitada) === 'escolhas-edicao', 'dois cliques num vídeo da lista usam só nele'); await ate(p.waitForSelector(`${E} .lado-detalhe [data-id="${a}"]`), 'e a sala vai pra ele');
  await abrirNaSala(p, 'edicao', 'estilos'); await parar(); await abrirCartao('3 automações pra loja'); await p.evaluate(() => { document.querySelector('#ver-estilo-video video').dataset.eu = '2'; }); await p.click(ve('guardar')); await p.fill('#estilo-nome', 'Jeito calmo'); await p.keyboard.press('Enter'); await ate(p.waitForSelector(`${J}-titulo:text-is("Jeito calmo")`), 'guardar um que entrou sozinho dá um nome a ele'); ok(await p.evaluate(() => document.querySelector('#ver-estilo-video video')?.dataset.eu === '2'), 'sem recomeçar o vídeo'); await p.waitForSelector(ve('mudar'), { timeout: 5000 }).catch(() => {}); /* its rules come in an answer apart */ ok(await visivel(p, ve('mudar')) && await visivel(p, ve('excluir')) && !(await p.locator(ve('esconder')).count()), 'e ele passa a ter regras pra mudar e excluir');

  passo = 'as outras janelas';
  await p.keyboard.press('Escape'); await abrirCartao('Jeito calmo'); await p.evaluate(() => document.querySelector('#lista [data-chave^="video:"]').click()); await ate(p.waitForFunction(() => !document.querySelector('#ver-estilo.aberta') && !document.querySelector('#ver-estilo-video video')), 'ir pra uma sala fecha o estilo e o vídeo dele'); await fecharASala(p);
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await captar(p, 'erro').catch(() => {}); }

// ---- the engine's own panel, the real one ----
async function painel(nome, ctx) {
  const pasta = path.join(dados, nome), script = path.join(dados, 'skills', MOTOR, 'painel', 'servidor.mjs'); fs.mkdirSync(path.join(pasta, 'edit'), { recursive: true }); fs.writeFileSync(path.join(pasta, 'bruto.mp4'), 'x'); fs.writeFileSync(path.join(pasta, 'edit', 'painel-contexto.json'), ctx);
  const filho = spawn(process.execPath, [script, '--contexto', 'edit/painel-contexto.json', '--saida', 'edit/escolhas.json', '--sem-navegador'], { cwd: pasta, stdio: ['ignore', 'pipe', 'inherit'] }), q = await novaPagina();
  try {
    const endereco = await new Promise((r, falha) => { let t = ''; filho.stdout.on('data', d => { t += d; const m = /PAINEL_ABERTO (\S+)/.exec(t); if (m) r(m[1]); }); filho.on('close', () => falha(new Error('o painel não abriu'))); });
    await q.goto(endereco); await q.waitForSelector('#etapa-modo'); await q.screenshot({ path: path.join(process.env.OFC_TELAS || dados, `${nome}.png`) });
    return await q.evaluate(() => ({ modos: [...document.querySelectorAll('#etapa-modo [data-valor], #etapa-modo button')].map(b => b.textContent.replace(/\s+/g, ' ').trim()), avisos: document.querySelectorAll('#etapa-modo .aviso').length }));
  } finally { filho.kill(); await q.close(); }
}
try {
  fs.cpSync(path.resolve('motor', MOTOR), path.join(dados, 'skills', MOTOR), { recursive: true });
  const prefs = formato => ({ preferencias: { resumo: [['Formato', 'Reels com B-roll']], formato, estiloVisual: 'original' } });
  // The context that the Oficina leaves right before it opens the panel.
  const pela = por('Pelo painel', 'escolhas-edicao'); fs.writeFileSync(edit(pela, 'painel-contexto.json'), contexto('vertical', prefs('reels-com-broll'))); await fetch(`${url}api/videos/${pela}/painel`, { method: 'POST', headers: { 'x-oficina': '1' } }); await fetch(`${url}api/videos/${pela}/fechar-painel`, { method: 'POST', headers: { 'x-oficina': '1' } });
  const daOficina = await painel('painel-da-oficina', fs.readFileSync(edit(pela, 'painel-contexto.json'), 'utf8')), daMaquina = await painel('painel-da-maquina', contexto('vertical', prefs('reels-com-broll')));
  const recomenda = l => l.filter(t => /Recomendado/.test(t)).join(' | ');
  ok(!daOficina.modos.some(t => /Repetir/.test(t)) && /Com um formato pronto/.test(recomenda(daOficina.modos)), `o painel aberto pela Oficina não oferece repetir e recomenda um formato pronto (${recomenda(daOficina.modos)})`);
  ok(daMaquina.modos.some(t => /Repetir o último vídeo/.test(t)) && /Repetir/.test(recomenda(daMaquina.modos)), `o da Máquina continua oferecendo e recomendando repetir (${recomenda(daMaquina.modos)})`);
  const [semFormatoO, semFormatoM] = [await painel('sem-formato-oficina', contexto('vertical', { ...prefs('capa-de-revista'), semRepetir: true })), await painel('sem-formato-maquina', contexto('vertical', prefs('capa-de-revista')))]; ok(!semFormatoO.avisos && semFormatoM.avisos === 1, 'e o aviso do formato do último, que explica por que não dá pra repetir, só existe na Máquina');
} catch (e) { ok(false, `painel: ${String(e.message).split(/\r?\n/)[0]}`); }
await terminar();
