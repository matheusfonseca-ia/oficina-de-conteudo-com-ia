// Smoke test of the videos: boots the server with a temp data folder and the fake Claude, opens the page in a real
// Chrome/Edge (playwright-core, no download), checks the scene and the panel, saves a screenshot.
// The first visit (onboarding, guide), the ideas and the model scripts are in scripts/fumaca-inicio.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { abrir, abrirNaSala, captura, dizerQueSim, fecharASala, pastaTemporaria, videoDeTeste } from './comum.mjs';
import { iniciarPostForMeFalso, CHAVE_PFM } from '../tests/fixtures/postforme-falso.mjs';

const dados = pastaTemporaria('fumaca');
process.env.OFC_TEST_MP4 = videoDeTeste(path.join(dados, 'teste.mp4')); // what the fake Claude exports
// Post for Me falso (o servidor só o chama depois que a chave é conectada) e o relógio e os prazos da Análise em segundos:
// tudo isso é lido quando o servidor sobe, então fica antes do criarServidor.
// O segundo falso não devolve resultado ('processando'): é como o Post for Me de verdade trata um post agendado pra amanhã.
const pfm = await iniciarPostForMeFalso();
const pfmAgendado = await iniciarPostForMeFalso({ modo: 'processando' });
process.env.OFC_POSTFORME_URL = pfm.base;
process.env.OFC_RELOGIO_MS = '500'; process.env.OFC_PRAZO_48H_MS = '2000'; process.env.OFC_PRAZO_7D_MS = '4000';
const { app, page, ok, ate, url, terminar } = await abrir({ dados, viewport: { width: 1600, height: 1000 } });
const saida = captura('fumaca');
try {
await page.goto(url); await page.waitForFunction(() => window.ESC && Object.keys(window.ESC.salas).length === 5, null, { timeout: 15000 });
ok(await page.evaluate(() => Object.keys(window.ESC.salas).join(',')) === 'pesquisa,roteiro,edicao,postagem,analise', 'cinco salas na ordem');
ok(await page.locator('#onboarding').isHidden() && await page.locator('#guia').isHidden(), 'com o perfil pronto e o guia visto, abre direto no painel');
ok(await page.evaluate(() => Object.keys(window.ESC.portas).length) === 5, 'uma passarela por sala até o Cérebro');
fs.writeFileSync(path.join(app.caixa.store.caixaDir, 'aula.mp4'), 'x'); app.caixa.varrer(); app.caixa.varrer();
await page.waitForFunction(() => window.ESC.ultimoEstado?.videos?.[0]?.etapa === 'escolhas-edicao', null, { timeout: 15000 });
ok(await page.evaluate(() => window.ESC.salas.edicao.estado) === 'esperando', 'robô da Edição esperando você');
ok(await page.evaluate(() => Object.values(window.ESC.salas).every(s => s.estado !== 'inativa')), 'as cinco salas ligadas');
ok(await page.evaluate(() => !!window.ESC.salas.postagem.decor.getObjectByName('antena')), 'antena na Postagem');
await page.waitForSelector('.badge[data-sala="edicao"]');
ok(await page.locator('.badge').count() === 5, 'cinco placas de sala');
ok((await page.locator('.badge[data-sala="analise"]').innerText()).includes('Ligue as suas redes'), 'placa da Análise pede pra ligar as redes');
// Conexões: a room card opens the boss window on the Conexões tab; a wrong key shows the error.
await page.click('.badge[data-sala="postagem"] [data-acao="conectar"]');
await page.waitForSelector('#cerebro.aberta #conexoes:not([hidden])', { timeout: 5000 }).then(() => ok(true, 'aba Conexões abre pela placa da Postagem'), () => ok(false, 'aba Conexões abre pela placa da Postagem'));
ok(await page.locator('#sala.aberta').count() === 0, 'e o botão da placa não abre a sala');
ok(await page.locator('#conexoes .conexao').evaluateAll(l => l.filter(c => c.checkVisibility()).map(c => c.dataset.servico).join()) === 'zernio,postForMe', 'nas conexões, o Zernio primeiro e o Post for Me embaixo');
await page.fill('#conexoes [data-servico="postForMe"] input', 'chave-errada-1234567');
await page.click('#conexoes [data-servico="postForMe"] [data-con="conectar"]');
await page.waitForFunction(() => /não funcionou/.test(document.querySelector('#conexoes-erro').textContent), null, { timeout: 5000 })
  .then(() => ok(true, 'conectar com chave errada mostra o erro'), () => ok(false, 'conectar com chave errada mostra o erro'));
pfm.chamadas.length = 0;
await page.click('#conexoes-fechar');
const id = await page.evaluate(() => window.ESC.ultimoEstado.videos[0].id);
const daEdicao = i => `#sec-edicao [data-id="${i}"]`, botaoDoPainel = `${daEdicao(id)} [data-acao="painel"]`;
await abrirNaSala(page, 'edicao', id);
// What a repaint does to the button that opened a window: the same button, another node.
const redesenhar = s => page.evaluate(x => { const b = document.querySelector(x); b.replaceWith(b.cloneNode(true)); }, s);
const focoVolta = (s, msg) => ate(page.waitForFunction(x => document.activeElement?.matches(x), s, { timeout: 3000 }), msg);
process.env.OFC_TEST_PAINEL_MS = '60000'; // this first panel only ends with Fechar
await page.click(botaoDoPainel); await page.waitForSelector('#modal iframe[src="http://localhost:4517/"]');
await page.waitForTimeout(1800); // past the reading of the state that follows the click
ok(await page.evaluate(() => !!document.activeElement?.closest('#modal')), 'o foco fica dentro do painel de escolhas');
await page.keyboard.press('Escape'); ok(await page.locator('#modal.aberto').count() === 1, 'Esc não fecha o painel de escolhas');
await redesenhar(botaoDoPainel); await page.click('#modal-fechar');
await focoVolta(botaoDoPainel, 'fechar o painel devolve o foco pro botão, mesmo redesenhado');
process.env.OFC_TEST_PAINEL_MS = '2500'; // long enough to be seen on a busy computer
await page.click(botaoDoPainel); await page.waitForSelector('#modal iframe[src="http://localhost:4517/"]'); delete process.env.OFC_TEST_PAINEL_MS;
await page.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa === 'aprovacao-video', id, { timeout: 15000 });
await page.waitForTimeout(2000);
ok(await page.locator('#modal.aberto').count() === 0, 'modal do painel fecha quando as escolhas chegam');
// The preview: made by itself, it plays inside the Oficina and no other tab opens.
{
  let abas = 0; page.on('popup', () => { abas++; });
  await page.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.previaEm, id, { timeout: 15000 });
  ok((await page.locator('#aviso').innerText()).includes('pronto pra você assistir'), 'aviso de que a prévia ficou pronta');
  await page.click(`${daEdicao(id)} [data-acao="previa"]`); await page.waitForSelector('#previa.aberta video');
  await ate(page.waitForFunction(() => document.querySelector('#previa video')?.readyState >= 2, null, { timeout: 10000 }), 'a prévia carrega na janela');
  await page.evaluate(() => { const v = document.querySelector('#previa video'); v.muted = true; window.__v = v; return v.play(); });
  await page.waitForTimeout(2000);
  ok(await page.evaluate(() => window.__v.isConnected && window.__v.currentTime > 0.5), 'a prévia toca e a leitura do estado não interrompe');
  await page.click('#previa [data-acao="revisar"]'); ok((await page.locator('#aviso').innerText()).includes('Escreva o que mudar'), 'pedir ajuste vazio avisa e não manda');
  await page.screenshot({ path: saida.replace('.png', '-previa.png') });
  await page.fill('#previa textarea', 'legenda maior');
  await page.click('#previa [data-acao="revisar"]');
  await ate(page.waitForSelector('#previa:not(.aberta)', { state: 'attached', timeout: 10000 }), 'pedir ajuste fecha a prévia');
  await page.waitForFunction(i => { const v = window.ESC.ultimoEstado.videos.find(x => x.id === i); return v.etapa === 'aprovacao-video' && v.previaEm && !v.trabalhando; }, id, { timeout: 20000 });
  await page.click(`${daEdicao(id)} [data-acao="previa"]`); await page.waitForSelector('#previa.aberta video');
  ok(await page.locator('#previa textarea').inputValue() === '', 'depois do ajuste, prévia nova e campo limpo');
  await page.keyboard.press('Escape'); ok(await page.locator('#previa.aberta').count() === 0, 'Esc fecha a prévia'); ok(abas === 0, 'nenhuma aba do Studio abre');
}
// Cursor do campo de ajuste sobrevive ao repinte da sala (um recado novo da Edição repinta o vídeo que está aberto).
const campo = `${daEdicao(id)} textarea[data-campo="revisao"]`, arqEstado = path.join(app.caixa.store.pasta(id), 'edit', 'estado.json');
await page.click(`${daEdicao(id)} [data-modificar]`); await page.click(campo); await page.keyboard.type('mais curta e direta');
await page.evaluate(s => document.querySelector(s).setSelectionRange(5, 10), campo);
fs.writeFileSync(arqEstado, JSON.stringify({ ...JSON.parse(fs.readFileSync(arqEstado, 'utf8')), mensagem: 'Recado novo da Edição' }));
fs.writeFileSync(path.join(app.caixa.store.caixaDir, 'outra.mp4'), 'x'); app.caixa.varrer(); app.caixa.varrer();
await page.waitForFunction(() => window.ESC.ultimoEstado.videos.some(v => v.id.includes('outra') && v.etapa === 'escolhas-edicao') && document.querySelectorAll('#lista [data-item]').length === 2 && /Recado novo/.test(document.querySelector('#sec-edicao').innerText), null, { timeout: 15000 });
await page.waitForTimeout(500);
const sel = await page.evaluate(s => { const t = document.querySelector(s); return { foco: document.activeElement === t, ini: t.selectionStart, fim: t.selectionEnd, valor: t.value }; }, campo);
ok(sel.foco && sel.ini === 5 && sel.fim === 10 && sel.valor === 'mais curta e direta', `cursor do campo de ajuste fica no lugar depois do repinte (${JSON.stringify(sel)})`);
await page.click(`${daEdicao(id)} [data-desistir]`); await page.click(`${daEdicao(id)} [data-acao="aprovar"]`);
await page.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa === 'aprovacao-pacote', id, { timeout: 90000 });
await page.waitForTimeout(2000);
await page.waitForTimeout(1000); await abrirNaSala(page, 'postagem', id);
ok((await page.locator(`#sec-postagem [data-id="${id}"]`).innerText()).includes('Legenda de teste'), 'legenda aparece pra aprovar');
ok(await page.locator(`#sec-postagem [data-id="${id}"] a.botao:has-text("Baixar vídeo")`).count() === 1, 'Baixar vídeo já aparece na aprovação do post');
ok(await page.locator('#fechado').isHidden(), 'aviso de Oficina fechada escondido enquanto ele responde');
await page.waitForTimeout(1000);
await page.screenshot({ path: saida }); await fecharASala(page);
// One layer at a time: Prontos with the question of "Editar de novo" over it. The focus stays inside and comes back.
{
  const foco = s => page.evaluate(x => !!document.activeElement?.matches(x), s), aberta = async s => await page.locator(`${s}.aberta`).count() === 1;
  await page.click('[data-acao-lista="historico"]'); await page.waitForSelector('#historico.aberta');
  ok(await foco('#hist-fechar'), 'abrir Prontos põe o foco dentro dele');
  await page.keyboard.press('Shift+Tab'); ok(await foco('#historico *'), 'Shift+Tab no primeiro botão continua dentro da janela');
  await page.keyboard.press('Tab'); ok(await foco('#hist-fechar'), 'Tab no último volta pro primeiro');
  await page.click('#hist-dados [data-acao="editar-de-novo"]'); await page.waitForSelector('#outra-versao.aberta');
  await page.keyboard.press('Escape'); ok(!await aberta('#outra-versao') && await aberta('#historico'), 'o primeiro Esc fecha só a pergunta');
  await ate(page.waitForFunction(() => document.activeElement?.matches('#hist-dados [data-acao="editar-de-novo"]'), null, { timeout: 3000 }), 'o foco volta pro botão que abriu a pergunta');
  await page.keyboard.press('Escape'); ok(!await aberta('#historico'), 'o segundo Esc fecha Prontos');
  ok(await foco('[data-acao-lista="historico"]'), 'e o foco volta pra quem abriu Prontos');
  // The opener was redrawn, or is still disabled: the focus finds it anyway.
  const prontos = '[data-acao-lista="historico"]';
  await page.click(prontos); await redesenhar(prontos); await page.keyboard.press('Escape');
  await focoVolta(prontos, 'o foco volta pro botão redesenhado');
  await page.click(prontos); await page.evaluate(s => { document.querySelector(s).disabled = true; }, prontos); await page.keyboard.press('Escape');
  await page.waitForTimeout(300); await page.evaluate(s => { document.querySelector(s).disabled = false; }, prontos);
  await focoVolta(prontos, 'o foco volta quando o botão é ligado de novo');
  await page.click(prontos); await page.focus('#hist-lista .item'); await page.evaluate(() => document.querySelector('#novo-carrossel').click());
  await redesenhar('#hist-lista .item'); await page.keyboard.press('Escape');
  await focoVolta('#hist-lista .item[data-foco]', 'o item redesenhado é achado pelo data-foco');
  await page.keyboard.press('Escape');
  // A window that opens under another one does not take the focus; it gets it when the upper one closes.
  await page.click('#novo-carrossel'); await page.evaluate(() => document.querySelector('#ver-duvidas').click());
  ok(await foco('#pedir-carrossel *'), 'a janela que abre por baixo não rouba o foco');
  await page.keyboard.press('Escape'); ok(!await aberta('#pedir-carrossel') && await foco('#duvidas *'), 'fechada a de cima, o foco vai pra que sobrou');
  await page.keyboard.press('Escape'); ok(!await aberta('#duvidas'), 'e o Esc seguinte fecha ela');
  await focoVolta('#novo-carrossel', 'o foco termina em quem abriu a primeira');
}
// The frequent questions.
await page.click('#ver-duvidas'); await page.waitForSelector('#duvidas.aberta');
ok(await page.locator('#duvidas details').count() >= 12 && await page.locator('#duvidas details[open]').count() === 0, 'Dúvidas abre a lista de perguntas');
await page.locator('#duvidas summary').nth(0).click(); await page.click('#duvidas summary:has-text("sem login")');
ok(await page.locator('#duvidas details[open]').count() === 1 && (await page.locator('#duvidas details[open]').innerText()).includes('claude auth login'), 'uma resposta aberta por vez');
await page.screenshot({ path: saida.replace('.png', '-duvidas.png') });
await page.keyboard.press('Escape'); ok(await page.locator('#duvidas.aberta').count() === 0, 'Esc fecha as dúvidas');
await page.keyboard.press('l');
ok(await page.evaluate(() => document.body.classList.contains('limpo')), 'tecla L liga o modo limpo');
await page.waitForTimeout(500);
await page.screenshot({ path: saida.replace('.png', '-limpo.png') });
await page.keyboard.press('l');
// ---- "Cancelar a edição" with the room really working (a fake Claude that never answers): the child dies, the video goes to Cancelados and comes back.
{
  const pid = path.join(dados, 'lento.pid'), estado = i => page.evaluate(x => { const v = window.ESC.ultimoEstado.videos.find(y => y.id === x); return { etapa: v?.etapa, trabalhando: v?.trabalhando }; }, i);
  const vivo = n => { try { process.kill(n, 0); return true; } catch { return false; } };
  process.env.OFC_TEST_MODO = 'lento'; process.env.OFC_TEST_PID = pid;
  fs.writeFileSync(path.join(app.caixa.store.caixaDir, 'desisti.mp4'), 'x'); app.caixa.varrer(); app.caixa.varrer();
  await page.waitForFunction(() => window.ESC.ultimoEstado.videos.some(v => v.id.includes('desisti') && v.trabalhando), null, { timeout: 15000 });
  const alvo = await page.evaluate(() => window.ESC.ultimoEstado.videos.find(v => v.id.includes('desisti')).id), cartao = daEdicao(alvo);
  for (let i = 0; i < 50 && !fs.existsSync(pid); i++) await page.waitForTimeout(100);
  const filho = Number(fs.readFileSync(pid, 'utf8'));
  await abrirNaSala(page, 'edicao', alvo); await page.screenshot({ path: saida.replace('.png', '-editando.png') });
  page.once('dialog', d => d.dismiss());
  await page.click(`${cartao} [data-acao="cancelar-edicao"]`); await page.waitForTimeout(300);
  ok((await estado(alvo)).etapa === 'bruto-recebido' && vivo(filho), 'desistir de cancelar não muda nada');
  page.once('dialog', d => d.accept());
  await page.click(`${cartao} [data-acao="cancelar-edicao"]`);
  await page.waitForFunction(x => { const v = window.ESC.ultimoEstado.videos.find(y => y.id === x); return v.etapa === 'cancelado' && !v.trabalhando; }, alvo, { timeout: 15000 });
  ok(!vivo(filho), 'cancelar a edição para o agente na hora');
  await fecharASala(page); await page.waitForSelector('#lista [data-chave="cancelados"]');
  ok((await page.locator('#lista [data-chave="cancelados"]').innerText()).toLowerCase().includes('cancelados (1)'), 'vídeo cancelado vai pra Cancelados');
  delete process.env.OFC_TEST_MODO; delete process.env.OFC_TEST_PID;
  await page.click('#lista [data-chave="cancelados"]');
  await page.waitForTimeout(400); await page.screenshot({ path: saida.replace('.png', '-cancelado.png') });
  await page.click(`${cartao} [data-acao="voltar-pra-edicao"]`);
  await page.waitForFunction(x => window.ESC.ultimoEstado.videos.find(y => y.id === x).etapa === 'escolhas-edicao', alvo, { timeout: 15000 })
    .then(() => ok(true, 'voltar pra edição continua de onde parou'), () => ok(false, 'voltar pra edição continua de onde parou'));
  // Out of the way of the next checks (they count the videos).
  page.once('dialog', d => d.accept());
  await page.click(`${cartao} [data-acao="cancelar-edicao"]`);
  await page.waitForFunction(x => window.ESC.ultimoEstado.videos.find(y => y.id === x).etapa === 'cancelado', alvo, { timeout: 15000 });
}
// ---- Sem o Post for Me: "Aprovar" leva a ficha a pronto-pra-postar e "Já postei" conclui (não existe leitura de números).
// Na sala Postagem: três legendas, uma por vez. A que está na tela é a escolhida.
const post = '#sec-postagem', etapaDe = (i, etapa) => page.waitForFunction(([x, e]) => window.ESC.ultimoEstado.videos.find(v => v.id === x)?.etapa === e, [i, etapa], { timeout: 15000 });
await abrirNaSala(page, 'postagem', id);
await page.waitForSelector(`${post} .ideia`);
ok(await page.locator(`${post} .numeros-ideias button`).count() === 3, 'a Postagem mostra três legendas');
await page.click(`${post} [data-post="recusar"]`);
await ate(page.waitForSelector(`${post} summary:has-text("Recusadas (1)")`), 'legenda recusada vai pra Recusadas');
await page.click(`${post} summary:has-text("Recusadas")`); await page.click(`${post} [data-post="recuperar"]`);
await ate(page.waitForFunction(() => document.querySelectorAll('#sec-postagem .numeros-ideias button').length === 3), 'e volta de lá');
await page.click(`${post} .numeros-ideias button:nth-child(3)`); await page.click(`${post} [data-modificar]`);
await page.fill(`${post} .mudanca textarea`, 'mais curta'); await page.click(`${post} [data-post="modificar"]`);
await ate(page.waitForFunction(() => /Legenda refeita/.test(document.querySelector('#sec-postagem .ideia')?.innerText) && !document.querySelector('#sec-postagem .trabalho')), 'modificar refaz só aquela legenda');
{ const o = await page.evaluate(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).postagem.opcoes.map(x => x.legenda), id); ok(o[0] === 'Legenda de teste' && o[2] === 'Legenda refeita', 'as outras duas continuam iguais: ' + o.join(' | ')); }
await page.click(`${post} .numeros-ideias button:nth-child(2)`); await page.waitForTimeout(300);
await page.screenshot({ path: captura('fumaca-legendas') });
await page.click(`${post} [data-acao="aprovar"]`); await etapaDe(id, 'pronto-pra-postar');
ok(await page.evaluate(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).postagem.legenda, id) === 'Legenda que conta a história', 'aprovar fica com a legenda que estava na tela');
await page.click(`${post} [data-acao="postado"]`);
await ate(etapaDe(id, 'concluido'), 'Postar na mão leva pra pronto-pra-postar e Já postei conclui');
ok(pfm.chamadas.length === 0, 'sem chave, nada chama o Post for Me');

// ---- Conecta o Post for Me (falso) pela aba Conexões, pela placa da Análise.
await fecharASala(page); await page.click('.badge[data-sala="analise"] [data-acao="conectar"]');
await page.waitForSelector('#cerebro.aberta #conexoes:not([hidden])', { timeout: 5000 });
await page.fill('#conexoes [data-servico="postForMe"] input', CHAVE_PFM);
await page.click('#conexoes [data-servico="postForMe"] [data-con="conectar"]');
await page.waitForSelector('#conexoes [data-servico="postForMe"] .ligada:not([hidden])', { timeout: 5000 })
  .then(() => ok(true, 'conectar o Post for Me pela aba Conexões'), () => ok(false, 'conectar o Post for Me pela aba Conexões'));
await page.click('#conexoes-fechar');

// Daqui até o fim do vídeo 3: se algum passo estourar o tempo, vira um check com o nome do passo (e o resumo sai do mesmo jeito).
let passo = 'conectar o Post for Me';
try {
// Leva um vídeo da caixa de entrada até a aprovação do post (painel de escolhas, aprovar o vídeo e esperar a Postagem).
const conhecidos = new Set([id]);
const levarAteAprovacaoDoPost = async (arquivo, nome) => {
  passo = `${nome}: esperar o vídeo na fila da Edição`;
  if (arquivo) { fs.writeFileSync(path.join(app.caixa.store.caixaDir, arquivo), 'x'); app.caixa.varrer(); app.caixa.varrer(); }
  await page.waitForFunction(c => window.ESC.ultimoEstado.videos.some(v => !c.includes(v.id) && v.etapa === 'escolhas-edicao'), [...conhecidos], { timeout: 30000 });
  const novo = await page.evaluate(c => window.ESC.ultimoEstado.videos.find(v => !c.includes(v.id) && v.etapa === 'escolhas-edicao').id, [...conhecidos]);
  conhecidos.add(novo);
  passo = `${nome}: escolhas da edição e aprovar o vídeo`;
  await abrirNaSala(page, 'edicao', novo);
  await page.click(`${daEdicao(novo)} [data-acao="painel"]`);
  await page.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa === 'aprovacao-video', novo, { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('#modal.aberto'), null, { timeout: 10000 });
  await page.waitForTimeout(700); // the fake edit takes less than a double click (src/cliques.js), and both buttons are in the same place
  await page.click(`${daEdicao(novo)} [data-acao="aprovar"]`);
  passo = `${nome}: exportar e Postagem até a aprovação do post`;
  await page.waitForFunction(i => { const v = window.ESC.ultimoEstado.videos.find(x => x.id === i); return v?.etapa === 'aprovacao-pacote' && !v.trabalhando; }, novo, { timeout: 90000 });
  await abrirNaSala(page, 'postagem', novo);
  return novo;
};
const marcarRedes = async i => { for (const cx of await page.locator(`${post} [data-id="${i}"] .publicar input[data-conta]`).all()) await cx.check(); };

// ---- Segundo vídeo (o "outra.mp4" do teste do cursor, que já está na fila da Edição): as redes do Post for Me,
// publicar agora, os números de 48 horas e 7 dias e o Cérebro.
const id2 = await levarAteAprovacaoDoPost(null, 'vídeo 2');
passo = 'vídeo 2: publicar e esperar os números';
const bloco2 = `${post} [data-id="${id2}"] .publicar`;
await page.waitForFunction(b => document.querySelectorAll(`${b} input[data-conta]`).length === 3, bloco2, { timeout: 15000 })
  .then(() => ok(true, 'aprovação mostra as redes do Post for Me (3 caixinhas)'), () => ok(false, 'aprovação mostra as redes do Post for Me (3 caixinhas)'));
ok(await page.locator(`${bloco2} .aviso-rede:has-text("sem música")`).first().isVisible(), 'aprovação mostra o aviso do Instagram (Reels sem música)');
await marcarRedes(id2);
await page.click(`${post} [data-id="${id2}"] [data-acao="publicar"]`); await dizerQueSim(page);
// A página olha a cada 1,5 s: a Análise pode já ter lido os 48h quando ela olha, então vale qualquer etapa depois de publicado.
await page.waitForFunction(i => ['aguardando-numeros', 'analise', 'concluido'].includes(window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa), id2, { timeout: 15000 })
  .then(() => ok(pfm.posts.length === 1 && pfm.posts[0].social_accounts.length === 3, 'publicar agora leva a ficha a aguardar os números'), () => ok(false, 'publicar agora leva a ficha a aguardar os números'));
await page.waitForFunction(i => { const v = window.ESC.ultimoEstado.videos.find(x => x.id === i); return v?.etapa === 'concluido' && v.analise?.leituras.length === 2; }, id2, { timeout: 20000 }).catch(() => ok(false, 'vídeo 2 concluiu com as leituras de 48h e 7d (passou de 20 s)'));
passo = 'vídeo 2: relatório na sala Análise';
{
  const analise = '#sec-analise', funcionou = path.join(dados, 'cerebro', 'o-que-funcionou.md');
  await abrirNaSala(page, 'analise', id2);
  ok((await page.locator(`${analise} .numeros-ideias`).innerText()).replace(/\s+/g, ' ') === '48 horas 7 dias' && await page.locator(`${analise} .estrelas`).count() === 1 && await page.locator(`${analise} .placar div`).count() >= 3, 'os relatórios de 48h e 7d aparecem na sala Análise');
  ok(!fs.existsSync(funcionou), 'antes de você aprovar, o aprendizado não vai pro Cérebro');
  await page.screenshot({ path: captura('fumaca-analise') });
  await page.click(`${analise} [data-aprendizado="aprovar"]`);
  await ate(page.waitForSelector(`${analise} .aprendizado.ok`), 'aprovar o aprendizado');
  ok(fs.existsSync(funcionou) && fs.readFileSync(funcionou, 'utf8').includes('Comece com um número'), 'aprovado, o que funcionou vai pro Cérebro');
}

// ---- Terceiro vídeo: agenda pra amanhã e cancela. Daqui em diante o Post for Me falso é o que não devolve resultado
// (o de verdade só tem resultado de um post agendado na hora marcada).
process.env.OFC_POSTFORME_URL = pfmAgendado.base;
const id3 = await levarAteAprovacaoDoPost('terceiro.mp4', 'vídeo 3');
passo = 'vídeo 3: agendar e cancelar';
await page.waitForFunction(i => document.querySelectorAll(`#sec-postagem [data-id="${i}"] .publicar input[data-conta]`).length === 3, id3, { timeout: 15000 });
await marcarRedes(id3);
await page.locator(`${post} [data-id="${id3}"] input[data-quando="agendar"]`).check();
const amanha = new Date(); amanha.setDate(amanha.getDate() + 1);
const doisDig = n => String(n).padStart(2, '0');
await page.fill(`${post} [data-id="${id3}"] input[data-campo="quando"]`, `${amanha.getFullYear()}-${doisDig(amanha.getMonth() + 1)}-${doisDig(amanha.getDate())}T18:00`);
await page.click(`${post} [data-id="${id3}"] [data-acao="publicar"]`);
await page.waitForSelector(`${post} [data-id="${id3}"] [data-acao="cancelar-agendamento"]`, { timeout: 30000 });
const agendadoOk = (await page.locator(`${post} [data-id="${id3}"]`).innerText()).includes('Agendado pra') && !!pfmAgendado.posts[0]?.scheduled_at;
await page.click(`${post} [data-id="${id3}"] [data-acao="cancelar-agendamento"]`); await page.click('#conferir-sim');
await page.waitForFunction(i => { const v = window.ESC.ultimoEstado.videos.find(x => x.id === i); return v?.etapa === 'aprovacao-pacote' && !v.publicacao; }, id3, { timeout: 15000 })
  .then(() => ok(agendadoOk && pfmAgendado.chamadas.some(c => c.metodo === 'DELETE'), 'agendar e cancelar volta pra aprovação'), () => ok(false, 'agendar e cancelar volta pra aprovação'));
// Com o Post for Me conectado, o botão "Postar na mão" aprova sem publicar nada.
await page.locator(`${post} [data-id="${id3}"] button:has-text("Postar na mão")`).click();
await page.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa === 'pronto-pra-postar', id3, { timeout: 15000 })
  .then(() => ok(pfmAgendado.posts.length === 1, 'o botão Postar na mão leva pra pronto-pra-postar sem publicar'), () => ok(false, 'o botão Postar na mão leva pra pronto-pra-postar sem publicar'));
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); }
await app.fechar();
await page.waitForSelector('#fechado', { state: 'visible', timeout: 10000 }).then(() => ok(true, 'aviso aparece quando a Oficina fecha'), () => ok(false, 'aviso aparece quando a Oficina fecha'));
} catch (e) { ok(false, `parou: ${String(e.message).split(/\r?\n/)[0]}`); await page.screenshot({ path: captura('fumaca-erro') }).catch(() => {}); }
finally { await pfm.fechar(); await pfmAgendado.fechar(); }
console.log('captura:', saida);
await terminar();
