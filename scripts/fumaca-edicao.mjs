// Smoke test of the window of Edição: what is being done now, with the steps and how long is left, the three numbers, the queue, the
// button of the moment always in view and the TV on the scene. The fake Claude goes through an edit saying what this script tells it
// to (OFC_TEST_ANDAR). Temp data folder, real Chrome/Edge. Every action of the room is in scripts/fumaca-lugares.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { TAMANHOS, abrir, abrirNaSala, estiloPronto, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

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
const passos = () => p.evaluate(() => [...document.querySelectorAll('#sec-edicao .passos li')].map(l => `${l.textContent.replace(/[^\p{L}]/gu, '')}:${l.className}`).join(' '));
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

  passo = 'a primeira edição';
  andar({ passo: 'graficos', progresso: 0.42, mensagem: 'Colocando os gráficos na tela' });
  const id = por('3 automações pra loja', 'escolhas-edicao'), outro = por('Bastidores da obra', 'escolhas-edicao');
  await p.waitForSelector(`${E} [data-pasta="${id}"]`); await ate(naTela('Mandar gravação'), 'com algo esperando, ainda dá pra mandar outra gravação'); await abrirNaSala(p, 'edicao', id);
  ok(await fortes() === 'Escolher formato e estilo', `esperando a escolha, o botão forte é só ele (${await fortes()})`);
  await p.click(acao('edicao', 'mesmas')); await ate(naTela('Colocando os gráficos na tela'), 'começou: o Agora mostra a mensagem'); await captar(p, 'primeira');
  ok(/3 automações pra loja/.test(await texto(agora)), 'e o nome do vídeo'); ok(await passos() === 'Transcrição:feito Cortes:feito Gráficos:agora Legendas:falta Conferência:falta', `os passos, com o atual marcado e sem o que o formato não usa (${await passos()})`);
  ok(await p.locator(`${agora} .barra b`).getAttribute('style') === 'width:42%', 'e a barra'); ok(/Sua primeira edição medida: depois dela eu consigo estimar/.test(await texto(agora)), 'sem amostra, diz por que não mostra o tempo');
  ok(await daTv() === JSON.stringify({ titulo: '3 automações pra loja', linha: 'Colocando os gráficos na tela', progresso: 0.42, tempo: null }), `a TV da cena mostra o mesmo (${await daTv()})`);

  passo = 'o Agora anda sem mexer no resto';
  await abrirNaSala(p, 'edicao', 'estilos'); await p.fill(`${E} [data-rascunho="estilo-link"]`, 'https://www.inst'); await p.evaluate(() => { document.querySelector('#sec-edicao [data-rascunho="estilo-link"]').dataset.eu = '1'; });
  andar({ passo: 'legendas', progresso: 0.6, mensagem: 'Colocando as legendas' }); await naTela('Colocando as legendas');
  ok(await p.evaluate(() => { const c = document.activeElement; return c.dataset.eu === '1' && c.value === 'https://www.inst'; }), 'a barra andou e o campo que você está digitando é o mesmo');
  andar({ passo: 'cortes', progresso: 0.62, mensagem: 'Corrigindo um corte' }); await naTela('Corrigindo um corte'); ok(/Gráficos:feito Legendas:agora/.test(await passos()), 'o motor voltou um passo: a mensagem muda e as marcas ficam');
  { const antes = await tv(); await p.waitForTimeout(3300); ok(await tv() === antes, 'duas leituras iguais não redesenham a TV'); }

  passo = 'com o tempo';
  amostras(9 * 60e3, 8.5 * 60e3); await ate(naTela('Faltam uns 9 min'), 'com amostras, diz quanto falta'); ok(!/primeira edição/.test(await texto(agora)), 'e a frase da primeira edição some');
  ok(JSON.parse(await daTv()).tempo === 'Faltam uns 9 min', 'a TV também'); ok(/9 min por vídeo/.test(await numeros()), `o tempo médio em palavras (${await numeros()})`);
  amostras(1); await ate(naTela('Está demorando mais que o costume'), 'passou do estimado: diz que está demorando'); amostras(9 * 60e3, 8.5 * 60e3);

  passo = 'vídeo e carrossel ao mesmo tempo';
  estiloPronto(app, 'Caderno'); render.esperar = 60_000; const slides = (await chamar('api/carrosseis', { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'seguir' } })).id;
  await etapaNaTela(p, slides, 'montando-carrossel'); await ate(p.waitForFunction(() => document.querySelectorAll('#sec-edicao .fazendo').length === 2, null, { timeout: 8000 }), 'os dois aparecem no Agora'); ok(/3 automações pra loja.*Organizar a semana/.test(await texto(agora)), 'o vídeo primeiro');
  ok(!/0%/.test(await p.locator(`${agora} .fazendo`).nth(1).innerHTML()) && await p.locator(`${agora} .fazendo`).nth(1).locator('.passos, .primeira').count() === 0, 'o carrossel mostra só mensagem e barra, sem fingir que está em zero');

  passo = 'a fila'; const outros = [outro, por('Aula de acabamento', 'escolhas-edicao')];
  await p.waitForSelector(`${E} [data-acao-lista="mesmas-todos"]`); await p.click(`${E} [data-acao-lista="mesmas-todos"]`); await p.waitForFunction(() => window.ESC.ultimoEstado.edicao.naFila === 2);
  ok(/2 na fila/.test(await numeros()), 'o número da fila'); const daFila = await p.evaluate(() => { const g = [...document.querySelectorAll('#sec-edicao .lado-lista .grupo')].find(x => /na fila/i.test(x.textContent)); return [...g.nextElementSibling.querySelectorAll('[data-pasta]')].map(b => b.dataset.pasta).sort().join(); });
  ok(daFila === [...outros].sort().join(), `a fila tem só quem espera a vez (${daFila})`);
  await p.click(`${agora} [data-pasta="${id}"]`); ok(await visivel(p, `${E} .lado-detalhe [data-id="${id}"] [data-acao="cancelar-edicao"]`), 'clicar no vídeo do Agora abre ele, com o cancelar'); await ate(foco(p, `${agora} [data-pasta="${id}"]`), 'e o foco continua nele');
  for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(120); await cabe(p, `trabalhando em ${w}x${h}`); const a = await caixa(p, agora), j = await caixa(p, '.sala-caixa'); ok(a.height < j.height * 0.5 && await visivel(p, `${agora} .quanto-falta`), `em ${w}x${h} o Agora deixa lugar pro resto e o tempo aparece`); }
  await p.setViewportSize({ width: 1440, height: 900 }); aceitar(p); await p.click(`${agora} [data-pasta="${slides}"]`); await p.click(`${E} .lado-detalhe [data-acao="cancelar-edicao"]`); await etapaNaTela(p, slides, 'cancelado'); render.esperar = 0;

  passo = 'pronto pra assistir'; await p.click(`${agora} [data-pasta="${id}"]`); fs.rmSync(ANDAR);
  await ate(p.waitForSelector(`${E} [data-id="${id}"] .post-midia video`, { timeout: 20_000 }), 'terminou com ele aberto: o vídeo aparece ali mesmo pra assistir'); await p.waitForFunction(() => window.ESC.ultimoEstado.edicao.medidas >= 5); // the three of here were measured
  ok(await fortes() === 'Aprovar e exportar', `e o botão forte é só ele (${await fortes()})`);
  for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(120); await cabe(p, `assistir em ${w}x${h}`);
    const r = await p.evaluate(() => { const c = s => document.querySelector(`#sec-edicao ${s}`).getBoundingClientRect(), j = document.querySelector('.sala-caixa').getBoundingClientRect(), b = c('.barra-do-post button.forte'), v = c('.post-midia video'), rola = c('.rolagem'); return { barra: b.bottom <= j.bottom && b.right <= j.right && b.top >= rola.bottom - 1, video: v.height >= 200 && v.top >= rola.top && v.bottom <= rola.bottom }; });
    ok(r.barra && r.video, `em ${w}x${h} o vídeo inteiro e o botão ficam à vista (${JSON.stringify(r)})`); }
  await p.setViewportSize({ width: 1440, height: 900 });

  passo = 'ajuste'; andar({ passo: 'legendas', progresso: 0.5, mensagem: 'Aumentando a legenda' });
  await p.click(`${E} [data-modificar]`); await p.fill(`${E} [data-campo="revisao"]`, 'legenda maior'); ok(await fortes() === 'Pedir a mudança', `pedindo uma mudança, o forte é o pedido (${await fortes()})`); amostras(); await p.click(acao('edicao', 'revisar'));
  await ate(naTela('Aumentando a legenda'), 'o ajuste mostra a mensagem'); ok(await p.locator(`${agora} .passos, ${agora} .primeira`).count() === 0 && await p.locator(`${agora} .barra`).count() === 1, 'e a barra, sem passos nem a frase da primeira edição');
  fs.rmSync(ANDAR); await p.waitForSelector(`${E} [data-id="${id}"] .post-midia video`, { timeout: 20_000 });
  await p.click(acao('edicao', 'aprovar')); await etapaNaTela(p, id, 'aprovacao-pacote'); await ate(naTela('1 editado no mês'), 'exportado, conta 1 editado no mês'); ok(/– na fila \| – min por vídeo/.test(await numeros()), `e o que não tem dado continua com o traço (${await numeros()})`);
  await captar(p, 'fim'); await fecharASala(p);
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await captar(p, 'erro').catch(() => {}); }
fs.rmSync(ANDAR, { force: true }); await terminar();
