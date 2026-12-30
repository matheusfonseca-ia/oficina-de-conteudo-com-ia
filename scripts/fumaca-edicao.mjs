// Smoke test of the window of Edição: what is being done now, with the steps and how long is left, the three numbers, the queue, the
// button of the moment always in view and the TV on the scene. The fake Claude goes through an edit saying what this script tells it
// to (OFC_TEST_ANDAR). Temp data folder, real Chrome/Edge. Every action of the room is in scripts/fumaca-lugares.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { TAMANHOS, abrir, abrirNaSala, clicarNoEstilo, estiloPronto, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('edicao'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4')), ANDAR = path.join(dados, 'andar.json');
const contexto = JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao: 'vertical', duracao: 60 }], formatos: ['reels-com-broll'], estilosVisuais: [{ id: 'claro', nome: 'Claro', resumo: '', origem: 'maquina' }], preferencias: null });
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_CONTEXTO: contexto, OFC_TEST_ANDAR: ANDAR });
const { app, page: p, ok, ate, url, terminar } = await abrir({ dados });
const render = renderFalso(); app.carrosseis.renderizar = app.desenhista.runners.renderizar = render;
const { store, escolhas, por } = fichasDeTeste(app, dados, MP4, contexto);
const { captar, chamar, etapaNaTela, acao, visivel, aceitar, foco, caixa, cabe } = ferramentas({ nome: 'edicao', store, ok, ate, url });
fs.writeFileSync(path.join(dados, 'ultimas-escolhas.json'), JSON.stringify({ escolhas, orientacao: 'vertical', resumo: 'Reels com B-roll + Claro', salvoEm: new Date().toISOString(), videoId: 'x' }));

const E = '#sec-edicao', agora = `${E} .agora-na-sala`, texto = s => p.locator(s).first().innerText().then(t => t.replace(/\s+/g, ' ').trim());
const andar = o => fs.writeFileSync(ANDAR, JSON.stringify({ passos: ['transcricao', 'cortes', 'graficos', 'legendas', 'conferencia'], ...o }));
const passos = () => p.evaluate(() => [...document.querySelectorAll('#sec-edicao .passos:not(.seis) li')].map(l => `${l.textContent.replace(/[^\p{L}]/gu, '')}:${l.className}`).join(' '));
const numeros = () => p.locator(`${agora} .tres-numeros p`).allInnerTexts().then(l => l.map(t => t.replace(/\s+/g, ' ').trim()).join(' | '));
const naTela = (t, s = agora) => p.waitForFunction(([x, y]) => document.querySelector(x)?.innerText.replace(/\s+/g, ' ').includes(y), [s, t], { timeout: 8000 });
const fortes = () => p.evaluate(() => [...document.querySelectorAll('#sec-edicao .forte')].filter(x => x.checkVisibility()).map(x => x.textContent.trim()).join(' + '));
const tv = () => p.evaluate(() => window.ESC.salas.edicao.tela.tex.version);
// What is on the scene: the texts the TV was asked to draw.
const daTv = () => p.evaluate(() => JSON.stringify(window.ESC.salas.edicao.tela.mostrando()));
const amostras = (...ms) => { app.orquestrador.cronometro.feitas.edicao = ms.map(n => ({ ms: n, gravacaoSeg: 60, em: Date.now() })); };
let passo = 'sala vazia';
try {
  await p.goto(url); await p.waitForFunction(() => window.ESC?.ultimoEstado); await abrirNaSala(p, 'edicao');
  await ate(naTela('Mande uma gravação'), 'sem nada em andamento, diz pra mandar uma gravação');
  ok(await numeros() === '– editados no mês | – na fila | – min por vídeo', `sem dado, os três números são um traço (${await numeros()})`);
  ok(await fortes() === 'Mandar gravação', `e o botão é o único forte (${await fortes()})`);
  { const [f] = await Promise.all([p.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null), p.click(`${agora} button:text-is("Mandar gravação")`)]); ok(!!f, 'o botão abre a escolha do arquivo'); }

  passo = 'o motor de outra versão'; let motor = `O motor de edição instalado neste computador é de outra versão da Oficina. Rode o instalador dela:\n  bash '/Users/ana/oficina/instalar.sh'`;
  await p.route('**/api/estado', async x => { const j = await (await x.fetch()).json(); if (motor) j.checagem.aviso = motor; await x.fulfill({ json: j }); }); await ate(p.waitForSelector('#sala-reparo.leve', { state: 'visible', timeout: 5000 }), 'motor de outra versão: a sala avisa no topo');
  { const t = await texto('#sala-reparo'), faixa = await caixa(p, '#sala-reparo'), corpo = await caixa(p, '#sala-corpo'); ok(/A edição continua funcionando.*bash '\/Users\/ana\/oficina\/instalar\.sh' Copiar Conferir de novo$/.test(t), `com o que rodar (${t})`); ok(await fortes() === 'Mandar gravação' && faixa.y + faixa.height <= corpo.y + 1, 'sem cobrir nada nem tomar o lugar do botão da sala'); await captar(p, 'motor'); }
  motor = null; await ate(p.waitForSelector('#sala-reparo', { state: 'hidden', timeout: 5000 }), 'atualizado, o aviso some'); await p.unroute('**/api/estado');

  passo = 'um estilo que falhou'; const nadaPedido = async () => !/Você não precisa fazer nada|Mande uma gravação/.test(await texto(E));
  const pedido = app.estilista.banco.criarPedido({ link: 'https://www.instagram.com/reel/XYZ/', nome: 'Estilo quebrado' }); app.estilista.banco.mudarPedido(pedido.id, { estado: 'erro', erro: 'Não deu pra baixar.' }); app.estilista.giro++;
  await ate(p.waitForSelector(`${E} .pedido .erro`, { state: 'visible', timeout: 5000 }), 'com a sala aberta, o estilo de vídeo que falhou aparece sozinho'); ok(await nadaPedido() && !(await fortes()).includes('Mandar gravação'), 'e a sala não diz que não tem nada pra fazer');
  if (await visivel(p, `${E} [data-pedido="dispensar"]`)) await p.click(`${E} [data-pedido="dispensar"]`); else { app.estilista.banco.tirarPedido(pedido.id); app.estilista.giro++; }

  passo = 'a primeira edição';
  andar({ passo: 'graficos', progresso: 0.42, mensagem: 'Colocando os gráficos na tela' });
  const id = por('3 automações pra loja', 'escolhas-edicao'), outro = por('Bastidores da obra', 'escolhas-edicao');
  await p.waitForSelector(`${E} [data-pasta="${id}"]`); await ate(naTela('Mandar gravação'), 'com algo esperando, ainda dá pra mandar outra gravação'); await abrirNaSala(p, 'edicao', id);
  await p.waitForSelector(`${E} .estilo`); ok(await fortes() === '' && await visivel(p, acao('edicao', 'painel')), `esperando a escolha, os cartões vêm primeiro e Escolher do zero fica à vista (${await fortes()})`);
  const ultimo = async () => { await clicarNoEstilo(p, `${E} .estilo:has(.ultimo)`); await clicarNoEstilo(p, '#ver-estilo [data-ve="usar"]'); }; await ultimo(); await ate(naTela('Colocando os gráficos na tela'), 'começou: o Agora mostra a mensagem'); await captar(p, 'primeira');
  ok(/3 automações pra loja/.test(await texto(agora)), 'e o nome do vídeo'); ok(await passos() === 'Transcrição:falta Cortes:falta Gráficos:agora Legendas:falta Conferência:falta', `os passos, com o atual marcado, sem o que o formato não usa e sem ✓ no que o motor não fez (${await passos()})`);
  ok(await p.locator(`${agora} .barra b`).getAttribute('style') === 'width:42%', 'e a barra'); ok(/Sua primeira edição medida: depois dela eu consigo estimar/.test(await texto(agora)), 'sem amostra, diz por que não mostra o tempo');
  ok(await daTv() === JSON.stringify({ titulo: '3 automações pra loja', linha: 'Colocando os gráficos na tela', progresso: 0.42, tempo: null }), `a TV da cena mostra o mesmo (${await daTv()})`);

  passo = 'o Agora anda sem mexer no resto';
  await abrirNaSala(p, 'edicao', 'estilos'); await p.fill(`${E} [data-rascunho="estilo-link"]`, 'https://www.inst'); await p.evaluate(() => { document.querySelector('#sec-edicao [data-rascunho="estilo-link"]').dataset.eu = '1'; });
  andar({ passo: 'legendas', progresso: 0.6, mensagem: 'Colocando as legendas' }); await naTela('Colocando as legendas');
  ok(await p.evaluate(() => { const c = document.activeElement; return c.dataset.eu === '1' && c.value === 'https://www.inst'; }), 'a barra andou e o campo que você está digitando é o mesmo');
  andar({ passo: 'graficos', progresso: 0.5, mensagem: 'Corrigindo um gráfico' }); await naTela('Corrigindo um gráfico'); ok(/Cortes:falta Gráficos:agora Legendas:feito/.test(await passos()), `o motor voltou um passo: é ele que está sendo feito, e o outro fica com ✓ (${await passos()})`);
  andar({ passo: 'legendas', progresso: 0.6, mensagem: 'Voltando pras legendas' }); await naTela('Voltando pras legendas'); ok(/Gráficos:feito Legendas:agora/.test(await passos()), 'e de volta');
  await p.evaluate(() => { window.__diz = window.ESC.salas.edicao.tela.mostrando(); }); await p.waitForTimeout(3300); ok(await p.evaluate(() => window.__diz === window.ESC.salas.edicao.tela.mostrando()), 'duas leituras iguais não escrevem na TV de novo: só a onda dela se mexe');

  passo = 'a primeira transcrição, que baixa o modelo'; // some minutes: the sentence of the engine (modo-escritorio.md) has to be read whole
  { const BAIXANDO = 'Baixando o modelo que transcreve a fala (só na primeira vez)'; andar({ passo: 'transcricao', passos: undefined, progresso: 0.02, mensagem: BAIXANDO }); await p.waitForFunction(m => window.ESC.ultimoEstado.videos.some(v => v.andamento?.mensagem === m), BAIXANDO, { timeout: 8000 });
    for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150); const r = await p.evaluate(s => { const l = [...document.querySelectorAll(`${s} :is(.mensagem, .curto)`)].filter(x => x.checkVisibility()); return l.map(x => [x.textContent, x.scrollWidth <= x.clientWidth]); }, agora); ok(r.some(([t, cabe]) => t.startsWith(BAIXANDO) && cabe), `baixando o modelo, em ${w}x${h}: a frase inteira (${JSON.stringify(r)})`); }
    await p.setViewportSize({ width: 1440, height: 900 }); ok(JSON.parse(await daTv()).linha === BAIXANDO, 'e na TV da sala'); andar({ passo: 'legendas', progresso: 0.6, mensagem: 'Voltando pras legendas' }); await naTela('Voltando pras legendas'); }

  passo = 'com o tempo';
  amostras(22 * 60e3, 22 * 60e3); await ate(naTela('Faltam uns 9 min'), 'com amostras, diz quanto falta: a parte que a barra ainda não andou, contando do ponto mais longe'); ok(!/primeira edição/.test(await texto(agora)), 'e a frase da primeira edição some');
  ok(JSON.parse(await daTv()).tempo === 'Faltam uns 9 min', 'a TV também'); ok(/22 min por vídeo/.test(await numeros()), `o tempo médio em palavras (${await numeros()})`);
  amostras(1); await ate(naTela('Está demorando mais que o costume'), 'passou do estimado: diz que está demorando'); amostras(22 * 60e3, 22 * 60e3);

  passo = 'vídeo e carrossel ao mesmo tempo';
  estiloPronto(app, 'Caderno'); render.esperar = 60_000; const slides = (await chamar('api/carrosseis', { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'seguir' } })).id;
  await etapaNaTela(p, slides, 'montando-carrossel'); await ate(p.waitForFunction(() => document.querySelectorAll('#sec-edicao .fazendo').length === 2, null, { timeout: 8000 }), 'os dois aparecem no Agora'); ok(/3 automações pra loja.*Organizar a semana/.test(await texto(agora)), 'o vídeo primeiro');
  ok(!/0%/.test(await p.locator(`${agora} .fazendo`).nth(1).innerHTML()) && await p.locator(`${agora} .fazendo`).nth(1).locator('.passos, .primeira').count() === 0, 'o carrossel mostra só mensagem e barra, sem fingir que está em zero');

  passo = 'a fila'; const outros = [outro, por('Aula de acabamento', 'escolhas-edicao')];
  await clicarNoEstilo(p, `${E} [data-acao-lista="estilo-pra-todos"]`, `${E} .pasta.aqui[data-pasta="estilos"]`); await clicarNoEstilo(p, `${E} .estilo:has(.ultimo)`); await clicarNoEstilo(p, '#ver-estilo [data-ve="todos"]'); await p.waitForFunction(() => window.ESC.ultimoEstado.edicao.naFila === 2);
  ok(/2 na fila/.test(await numeros()), 'o número da fila'); const daFila = await p.evaluate(() => { const g = [...document.querySelectorAll('#sec-edicao .lado-lista .grupo')].find(x => /na fila/i.test(x.textContent)); return [...g.nextElementSibling.querySelectorAll('[data-pasta]')].map(b => b.dataset.pasta).sort().join(); });
  ok(daFila === [...outros].sort().join(), `a fila tem só quem espera a vez (${daFila})`);
  await p.click(`${agora} [data-pasta="${id}"]`); ok(await visivel(p, `${E} .lado-detalhe [data-id="${id}"] [data-acao="cancelar-edicao"]`), 'clicar no vídeo do Agora abre ele, com o cancelar'); await ate(foco(p, `${agora} [data-pasta="${id}"]`), 'e o foco continua nele');
  // Nothing of a video waits, but a style does: it became ready with the room open, and then there are two things.
  await fecharASala(p); await abrirNaSala(p, 'edicao'); ok(/Você não precisa fazer nada agora/.test(await texto(E)), 'só trabalhando, diz que não precisa fazer nada');
  const caderno = app.desenhista.banco.ler().estilos[0].id, rascunho = r => { app.desenhista.banco.mudarEstilo(caderno, { rascunho: r }); app.desenhista.giro++; };
  rascunho({ versao: 1, base: 1, estado: 'pra-ver', pedido: null, erro: null, sessao: null, feitas: 0 }); await ate(p.waitForSelector(`${E} [data-carrossel="aprovar"]`, { state: 'visible', timeout: 5000 }), 'com a sala aberta, o estilo de carrossel pra aprovar aparece sozinho'); ok(await nadaPedido(), 'e a sala para de dizer que não precisa fazer nada');
  const outroPedido = app.estilista.banco.criarPedido({ link: 'https://www.instagram.com/reel/ZYX/', nome: 'Outro quebrado' }); app.estilista.banco.mudarPedido(outroPedido.id, { estado: 'erro', erro: 'Não deu pra baixar.' }); app.estilista.giro++; await p.waitForFunction(() => window.ESC.ultimoEstado.estilos.comErro === 1);
  // The card goes straight to the first (scripts/fumaca-convite.mjs); the room itself, by the key or by its floor, says how many.
  await fecharASala(p); await p.keyboard.press('3'); await ate(naTela('2 esperam você', E), 'duas coisas que não são vídeo: diz quantas esperam'); if (await visivel(p, `${E} .nada-aberto .forte`)) await p.click(`${E} .nada-aberto .forte`); ok(await visivel(p, `${E} .pedido .erro`), 'e o botão leva pra primeira');
  rascunho(null); await abrirNaSala(p, 'edicao', 'estilos'); await p.click(`${E} [data-pedido="dispensar"]`);
  // Two carousel styles to approve and nothing else: neither is opened for the student.
  const noite = estiloPronto(app, 'Noite'), praVer = { versao: 1, base: 1, estado: 'pra-ver', pedido: null, erro: null, sessao: null, feitas: 0 }; app.desenhista.banco.mudarEstilo(noite, { rascunho: praVer }); rascunho(praVer); await p.waitForFunction(() => window.ESC.ultimoEstado.estilosDeCarrossel.praVer === 2);
  await fecharASala(p); await abrirNaSala(p, 'edicao'); await ate(naTela('2 esperam você', E), 'dois estilos de carrossel pra aprovar: diz que são dois, sem abrir o primeiro'); if (await visivel(p, `${E} .nada-aberto .forte`)) await p.click(`${E} .nada-aberto .forte`); ok(await visivel(p, `${E} [data-carrossel="aprovar"]`), 'e o botão leva pro primeiro');
  app.desenhista.banco.mudarEstilo(noite, { rascunho: null }); rascunho(null);
  const segundo = (await chamar('api/carrosseis', { de: 'tema', texto: 'Dicas de medida', objetivo: 'ensinar', chamada: { para: 'seguir' } })).id; await p.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa === 'montando-carrossel' && window.ESC.ultimoEstado.videos.find(v => v.id === i).naFila, segundo);
  ok(/Na fila/.test(await texto(`${E} .lado-lista [data-pasta="${segundo}"]`)), 'carrossel esperando a vez diz que está na fila'); aceitar(p); await p.click(`${E} [data-pasta="${segundo}"]`); await p.click(`${E} .lado-detalhe [data-acao="cancelar-edicao"]`); await etapaNaTela(p, segundo, 'cancelado'); await p.click(`${agora} [data-pasta="${id}"]`);
  for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(120); await cabe(p, `trabalhando em ${w}x${h}`); const a = await caixa(p, agora), j = await caixa(p, '.sala-caixa'); ok(a.height < j.height * 0.5 && await visivel(p, `${agora} .quanto-falta`), `em ${w}x${h} o Agora deixa lugar pro resto e o tempo aparece`); }
  await p.setViewportSize({ width: 1440, height: 900 }); aceitar(p); await p.click(`${agora} [data-pasta="${slides}"]`); await p.click(`${E} .lado-detalhe [data-acao="cancelar-edicao"]`); await etapaNaTela(p, slides, 'cancelado'); render.esperar = 0;

  passo = 'pronto pra assistir'; await p.click(`${agora} [data-pasta="${id}"]`); fs.rmSync(ANDAR);
  await ate(p.waitForSelector(`${E} [data-id="${id}"] .post-midia video`, { timeout: 20_000 }), 'terminou com ele aberto: o vídeo aparece ali mesmo pra assistir'); await p.waitForFunction(() => window.ESC.ultimoEstado.edicao.medidas >= 5); // the three of here were measured
  ok(await fortes() === 'Aprovar e exportar', `e o botão forte é só ele (${await fortes()})`);
  passo = 'o Agora anda com a prévia tocando'; andar({ passo: 'cortes', progresso: 0.3, mensagem: 'Cortando as pausas' }); const terceiro = por('Visita na casa do cliente', 'escolhas-edicao'); await chamar('api/galeria/usar', { cartao: 'ultima', videos: [terceiro] }); await naTela('Cortando as pausas');
  await p.click(`${E} [data-modificar]`); await p.locator(`${E} [data-campo="revisao"]`).pressSequentially('legenda mai'); await p.evaluate(() => { const v = document.querySelector('#sec-edicao .post-midia video'); v.dataset.eu = '1'; v.muted = true; v.loop = true; window.__pausas = 0; v.addEventListener('pause', () => window.__pausas++); return v.play(); });
  andar({ passo: 'legendas', progresso: 0.7, mensagem: 'Colocando as legendas' }); await naTela('Colocando as legendas');
  ok(await p.evaluate(() => { const v = document.querySelector('#sec-edicao .post-midia video'); return v.dataset.eu === '1' && !v.paused && !window.__pausas; }), 'a barra andou e a prévia continua tocando');
  await p.keyboard.type('or'); ok(await p.inputValue(`${E} [data-campo="revisao"]`) === 'legenda maior', 'e o ajuste que você está escrevendo continua lá, com o cursor no lugar');
  await p.click(`${E} [data-desistir]`); fs.rmSync(ANDAR); await etapaNaTela(p, terceiro, 'aprovacao-video');

  passo = 'ajuste'; andar({ passo: 'legendas', progresso: 0.5, mensagem: 'Aumentando a legenda' });
  await p.click(`${E} [data-modificar]`); await p.fill(`${E} [data-campo="revisao"]`, 'legenda maior'); ok(await fortes() === 'Pedir a mudança', `pedindo uma mudança, o forte é o pedido (${await fortes()})`); amostras(); await p.click(acao('edicao', 'revisar'));
  await ate(naTela('Aumentando a legenda'), 'o ajuste mostra a mensagem'); ok(await p.locator(`${agora} .passos, ${agora} .primeira`).count() === 0 && await p.locator(`${agora} .barra`).count() === 1, 'e a barra, sem passos nem a frase da primeira edição');
  fs.rmSync(ANDAR); await p.waitForSelector(`${E} [data-id="${id}"] .post-midia video`, { timeout: 20_000 });
  await p.click(acao('edicao', 'aprovar')); await etapaNaTela(p, id, 'aprovacao-pacote'); await ate(naTela('1 editado no mês'), 'exportado, conta 1 editado no mês'); ok(/– na fila \| – min por vídeo/.test(await numeros()), `e o que não tem dado continua com o traço (${await numeros()})`);
  await captar(p, 'fim');
  // The estimate goes on to the moment the student can watch: so does the first measurement.
  passo = 'a prévia da primeira edição'; amostras(); const previa = app.orquestrador.runners.previa; let soltar; app.orquestrador.runners.previa = async a => { await new Promise(r => { soltar = r; }); return previa(a); };
  const primeiro = por('Primeiro vídeo de todos', 'escolhas-edicao'); await chamar('api/galeria/usar', { cartao: (await (await fetch(`${url}api/galeria`)).json()).cartoes.find(c => c.ultimo).id, videos: [primeiro] }); await naTela('Montando a prévia'); ok(/Sua primeira edição medida: depois dela eu consigo estimar/.test(await texto(agora)), 'montando a prévia da primeira edição, a frase continua'); soltar(); await p.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.previaEm, primeiro);
  amostras(); await chamar(`api/videos/${primeiro}/evento`, { tipo: 'revisar', texto: 'maior' }); await naTela('Montando a prévia'); await p.waitForTimeout(200); ok(!/Sua primeira edição medida/.test(await texto(agora)), 'na prévia de um ajuste, não'); soltar(); await p.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.previaEm, primeiro); await fecharASala(p);
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await captar(p, 'erro').catch(() => {}); }
fs.rmSync(ANDAR, { force: true }); await terminar();
