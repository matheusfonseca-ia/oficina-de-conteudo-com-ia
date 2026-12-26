// Smoke test of the first visit and of the ideas: onboarding → guide → search → scripts of every idea → approve one,
// keep the others → a script as a model. Fake Claude, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { abrir, abrirNaSala, captura, escolherArquivo, fecharASala, ferramentas, pastaTemporaria } from './comum.mjs';

const dados = pastaTemporaria('inicio');
const { app, page, ok, ate, url, terminar } = await abrir({ dados, jaEntrou: false });
const ideias = async () => (await (await fetch(url + 'api/ideias')).json());
const visivel = s => page.locator(s).isVisible(), { PRESSAS, clicarDuasVezes } = ferramentas({ nome: 'inicio', ok, ate, url });
let passo = 'abrir';
try {
  // ---- Onboarding: mandatory, one screen at a time
  await page.goto(url);
  await page.waitForSelector('#onboarding:not([hidden])');
  await page.click('#onb-seguir');
  ok(await page.textContent('#onb-erro') === 'Escreva o seu nome.', 'onboarding não avança sem o nome');
  await page.keyboard.press('Escape'); await page.mouse.click(60, 60);
  ok(await visivel('#onboarding') && !(await visivel('#painel')) && !(await visivel('#ver-guia')), 'onboarding não fecha com Esc nem com clique fora, e nada mais fica à mão');
  const campo = (nome, i = 0) => page.locator(`#onb-telas .tela.atual [name="${nome}"]`).nth(i);
  const seguir = async () => { await page.waitForTimeout(620); await page.click('#onb-seguir'); }; // less than that is a double click (src/cliques.js)
  passo = 'responder o onboarding';
  await campo('nome').fill('Ana'); await campo('email').fill('ana@exemplo.com'); await campo('instagram').fill('@ana.teste');
  // Two clicks on Continuar are one: the next question is not answered, nor skipped, before anyone reads it.
  { const tela = () => page.evaluate(() => [...document.querySelectorAll('#onb-telas .tela')].findIndex(t => t.classList.contains('atual'))), ruins = [];
    for (const ms of PRESSAS) { await page.waitForTimeout(620); await clicarDuasVezes(page, '#onb-seguir', ms); await page.waitForTimeout(100); const n = await tela(), erro = await page.textContent('#onb-erro'), noCampo = await page.evaluate(() => document.activeElement.name); if (n !== 1 || erro || noCampo !== 'quem') ruins.push(`${ms} ms: tela ${n}, "${erro}", ${noCampo}`); await page.waitForTimeout(620); await clicarDuasVezes(page, '#onb-voltar', ms); await page.waitForTimeout(100); if (await tela() !== 0) ruins.push(`Voltar, ${ms} ms: tela ${await tela()}`); }
    ok(!ruins.length, `dois cliques em Continuar, ou em Voltar, andam uma tela só, com o cursor no campo dela (${ruins})`); }
  await seguir();
  {
    const longo = 'Sou nutricionista e não paro de contar histórias. '.repeat(1200), antes = (await campo('quem').boundingBox()).height; await campo('quem').fill(longo); const c = await campo('quem').boundingBox(), b = await page.locator('#onb-seguir').boundingBox();
    ok(antes > 90 && Math.abs(c.height - 450) <= 1 && b.y + b.height <= 900 && await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [b.x + 20, b.y + 10]) === 'onb-seguir' && await campo('quem').inputValue() === longo, `60 mil letras numa pergunta: o campo cresce até meia tela e o Continuar segue à vista (${antes} → ${c.height})`);
  }
  await campo('quem').fill('Nutricionista'); await page.keyboard.press('Enter');
  await campo('empresa').fill('Consultoria'); await seguir();
  // Closing in the middle: the answers and the place are still there.
  await page.reload(); await page.waitForSelector('#onboarding:not([hidden])');
  ok(await campo('publico').isVisible() && await page.evaluate(() => document.querySelector('#onb-telas [name="quem"]').value) === 'Nutricionista', 'fechar no meio do onboarding continua de onde parou');
  await campo('publico').fill('Quem trabalha em escritório'); await seguir();
  await campo('porque').fill('Quero ajudar'); await seguir();
  for (const nome of ['fortes', 'fracos']) { for (let i = 0; i < 3; i++) await campo(nome, i).fill(`${nome} ${i + 1}`); await seguir(); }
  await page.locator('#onb-telas .tela.atual .opcao').nth(1).click(); await seguir();
  await campo('ref-pessoas').fill('@perfil.um'); await seguir();
  await page.locator('#onb-telas .tela.atual .opcao').first().click();
  await campo('esteira').fill('E-book e curso'); await campo('ticket').fill('R$ 497'); await campo('produtos').fill('Curso de marmita'); await seguir();
  passo = 'pastas sugeridas pelo chefe';
  await page.waitForSelector('#onb-pastas .pasta-linha');
  const perfil = JSON.parse(fs.readFileSync(path.join(dados, 'cerebro', 'perfil.json'), 'utf8')), texto = fs.readFileSync(path.join(dados, 'cerebro', 'perfil.md'), 'utf8');
  ok(perfil.versao === 2 && perfil.fortes.length === 3 && perfil.referencias.pessoas[0] === '@perfil.um' && perfil.negocio.ticket === 'R$ 497', 'onboarding salva o perfil inteiro');
  ok(!texto.includes('Ana') && !texto.includes('ana@exemplo.com') && texto.includes('Nutricionista'), 'nome e e-mail não vão no texto que a IA lê');
  await page.locator('#onb-pastas .pasta-nome').first().fill('Marmitas'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  ok(await visivel('#onb-pastas') && !(await visivel('#guia')), 'Enter no nome de uma pasta não encerra o onboarding');
  await seguir();

  // ---- Guide: opens by itself, mandatory, one close-up per room
  passo = 'guia';
  await page.waitForSelector('#guia:not([hidden])');
  ok((await ideias()).pastas[0].nome === 'Marmitas', 'a pasta editada foi salva');
  ok(!(await visivel('#guia-fechar')), 'guia da primeira vez não tem Fechar');
  const focos = [], ensina = [];
  for (let i = 0; i < 7; i++) {
    focos.push(await page.evaluate(() => window.ESC.focada())); ensina.push(/Depois do guia, clique na sala pra abrir\./.test(await page.innerText('#guia-corpo')));
    await page.keyboard.press('Escape'); await page.mouse.click(60, 60);
    if (!(await visivel('#guia'))) break;
    if (i < 6) { await page.waitForTimeout(620); await clicarDuasVezes(page, '#guia-seguir', PRESSAS[i % 4]); } // the last one would choose where to start
  }
  ok(focos.join(',') === 'cerebro,pesquisa,roteiro,edicao,postagem,analise,', 'guia passa pelo chefe e pelas cinco salas, e Esc não fecha: ' + focos.join(','));
  ok(ensina.join() === [false, true, true, true, true, true, false].join(), `cada sala do guia diz que ela abre com um clique (${ensina})`);
  ok(!(await visivel('#guia-seguir')), 'último passo só tem "por onde começar"');
  await page.click('#guia-inicio [data-destino="ideias"]');
  ok(await visivel('#sec-pesquisa') && await visivel('#painel'), 'guia termina na sala Pesquisa');
  // It was the guide that opened it: the invitation to click is still to be seen.
  ok(!(await visivel('#convite')), 'com a sala aberta, o convite espera'); await page.click('#sala-fechar'); await ate(page.waitForSelector('#convite', { state: 'visible' }), 'quem chega vê o convite pra clicar depois do guia');
  await page.click('#convite'); await ate(page.waitForSelector('#sec-pesquisa', { state: 'visible' }), 'e clicar nele abre a sala pra onde ele aponta');
  await abrirNaSala(page, 'edicao', 'carrossel'); await ate(page.waitForFunction(() => document.querySelector('#sec-edicao [data-nome-no-tweet]')?.value === 'Ana', null, { timeout: 4000 }), 'o nome que acabou de ser escrito no onboarding já é o do tweet, sem recarregar'); await abrirNaSala(page, 'pesquisa');

  // ---- Search: three ideas, all of them kept
  passo = 'pesquisa';
  await page.fill('[data-rascunho="pesquisa"]', 'como vender marmita'); await page.keyboard.press('Enter');
  await page.waitForSelector('.pasta .conta');
  await page.click('.pasta:has(.conta)');
  ok(await page.locator('#sec-pesquisa .ideia').count() === 3, 'pesquisa traz três ideias na pasta');
  passo = 'roteiro de uma ideia, sem aprovar';
  await page.click('#sec-pesquisa .ideia >> nth=1 >> [data-ideia="roteiro"]');
  await page.waitForSelector('#leitura.aberta');
  ok((await page.textContent('#leitura-texto')).includes('Gancho de teste'), 'Ver roteiro escreve e abre o roteiro sem aprovar a ideia');
  // With the reading window open, Esc closes it and the camera stays where it is; only the next one is the scene's.
  await page.evaluate(() => window.ESC.apresentar('edicao'));
  await page.keyboard.press('Escape');
  ok(!(await visivel('#leitura')) && await page.evaluate(() => window.ESC.focada()) === 'edicao', 'Esc fecha a leitura sem mexer na câmera');
  await page.keyboard.press('Escape'); ok(!(await visivel('#sala')) && await page.evaluate(() => window.ESC.focada()) === null, 'o Esc seguinte fecha a sala e a câmera volta');
  await page.evaluate(() => window.ESC.apresentar('edicao')); await page.keyboard.press('Escape'); ok(await page.evaluate(() => window.ESC.focada()) === null, 'sem janela aberta, o Esc é da cena');
  await page.evaluate(() => window.ESC.apresentar(null));
  passo = 'roteiro de todas';
  await abrirNaSala(page, 'pesquisa'); await page.click('#sec-pesquisa .pasta:has-text("3 ideias")');
  await page.click('[data-ideia="todas"]');
  for (let i = 0; i < 100 && !(await ideias()).ideias.every(x => x.roteiro); i++) await page.waitForTimeout(150);
  ok((await ideias()).ideias.every(x => x.roteiro && x.status === 'nova'), 'Escrever o roteiro de todas: as três têm roteiro');
  passo = 'aprovar uma ideia';
  await page.waitForSelector('.ideia [data-ideia="aprovar"]');
  await page.click('[data-ideia="aprovar"]');
  await ate(page.waitForSelector('#aviso:not([hidden]):has-text("Veja o roteiro e aprove.") button:text-is("Ver")'), 'Fazer vídeo com um roteiro só já escrito: diz o próximo passo, com Ver');
  await ate(page.waitForSelector('.selo-ideia.ok:text-is("Em produção")'), 'e a ideia fica Em produção, porque ainda não existe vídeo');
  { const b = await ideias(); ok(b.ideias.length === 3 && b.ideias.filter(i => i.status === 'aprovada').length === 1 && await page.locator('#sec-pesquisa .ideia').count() === 3, 'aprovar uma ideia não some com as outras'); }
  passo = 'recusar e recuperar';
  await page.click('[data-ideia="recusar"]');
  await page.waitForSelector('#sec-pesquisa summary:has-text("Recusadas (1)")');
  await page.click('#sec-pesquisa summary:has-text("Recusadas")'); await page.click('[data-ideia="recuperar"]');
  await page.waitForFunction(() => document.querySelectorAll('#sec-pesquisa .ideia').length === 3)
    .then(() => ok(true, 'recusada vai pra Recusadas e volta'), () => ok(false, 'recusada vai pra Recusadas e volta'));

  // ---- Numbers and text that come from outside
  passo = 'números e texto de fora';
  const pastaId = (await ideias()).pastas[1].id, pedido = app.pesquisador.banco.criarPedido({ tipo: 'ideias', pastaId, texto: 'x' });
  app.pesquisador.banco.entregar(pedido.id, [{ pastaId, titulo: '<img src=x onerror="window.INVADIU=1">', abertura: 'a', porQueDeuCerto: 'b', porQueServe: 'c',
    referencia: { titulo: 'Post', url: 'javascript:window.INVADIU=1', plataforma: 'instagram', criador: '@x', perfil: 'https://www.instagram.com/x/', views: 170000, vezesAMedia: 8.5 } }]);
  await page.click(`[data-pasta="pasta:${pastaId}"]:has(.conta)`);
  const cartao = await page.locator('.ideia').innerText();
  ok(/170\smil views, 8,5x a média/.test(cartao), 'cartão mostra as views e quantas vezes a média');
  ok(cartao.includes('<img src=x') && await page.locator('.ideia img, .ideia a[href^="javascript"]').count() === 0 && !(await page.evaluate(() => window.INVADIU)), 'texto de fora aparece como texto');

  // ---- A script as a model
  passo = 'aprovar o roteiro como estilo';
  await abrirNaSala(page, 'roteiro', await page.evaluate(() => window.ESC.ultimoEstado.videos[0].id));
  await page.click('[data-acao="aprovar-estilo"]');
  await page.waitForFunction(() => window.ESC.ultimoEstado.videos[0]?.etapa === 'aguardando-gravacao');
  await page.click('#sec-roteiro [data-pasta^="modelo:"]');
  await page.click('.modelo button.forte');
  await page.waitForSelector('#sec-roteiro [data-pasta^="ideia:"]');
  ok(await page.locator('#sec-roteiro [data-pasta^="ideia:"]').count() === 3, 'roteiro aprovado como estilo gera mais três');
  await page.click('#sec-roteiro [data-pasta^="ideia:"]'); await page.click('#sec-roteiro [data-ideia="aprovar"]');
  await page.waitForFunction(() => window.ESC.ultimoEstado.videos.filter(v => v.etapa === 'aguardando-gravacao').length === 2)
    .then(() => ok(true, 'roteiro novo aprovado já espera a gravação'), () => ok(false, 'roteiro novo aprovado já espera a gravação'));
  // The question of which video a recording belongs to waits for an answer: Esc does nothing.
  passo = 'de qual vídeo é';
  await fecharASala(page); await escolherArquivo(page, '#ja-gravei', { name: 'gravei.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') });
  await page.waitForSelector('#destino.aberta'); await page.keyboard.press('Escape');
  ok(await visivel('#destino'), 'Esc não fecha a pergunta de qual vídeo é a gravação');
  await page.click('#destino button:text-is("Cancelar")'); ok(!(await visivel('#destino')), 'Cancelar fecha');

  // ---- The next visits
  passo = 'segunda visita';
  await page.reload(); await page.waitForSelector('#painel', { state: 'visible' }); await page.waitForTimeout(400);
  ok(!(await visivel('#onboarding')) && !(await visivel('#guia')), 'na segunda vez não abre onboarding nem guia');
  await page.click('#ver-guia'); await page.waitForSelector('#guia:not([hidden])');
  ok(await visivel('#guia-fechar'), 'Ver o guia mostra de novo, com Fechar');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#painel', { state: 'visible' }).then(() => ok(true, 'na repetição, Esc fecha o guia'), () => ok(false, 'na repetição, Esc fecha o guia'));
  // ---- Someone who already used the Oficina before the rooms had windows
  passo = 'novidade';
  ok(!(await visivel('#novidade')), 'quem acabou de ver o guia não recebe a novidade');
  const VIU = { guiaVistoEm: '2026-11-20T10:00:00.000Z' }, chegar = async (inicio) => {
    fs.writeFileSync(path.join(dados, 'inicio.json'), JSON.stringify(inicio)); await page.reload(); await page.waitForSelector('#lista .linha, #lista .grupo');
  };
  const MUDOU = 'Novidades da Oficina', GANHOS = [/Entrar com o Zernio/, /^Calendário: em Postagem/m, /Três roteiros/, /Estratégia do mês/, /não usa mais o Apify/, /apagada deste computador/], oAviso = '#novidade:has(h3:text-is("' + MUDOU + '"))';
  for (const [de, inicio] of [['da 0.11.0', { ...VIU, novidade: '0.11.0', salaAbertaEm: VIU.guiaVistoEm }], ['da 0.9.0', { ...VIU, novidade: '0.9.0', salaAbertaEm: VIU.guiaVistoEm }], ['de uma versão mais antiga', VIU]]) {
    await chegar(inicio); await ate(page.waitForSelector(oAviso, { state: 'visible' }), `quem vem ${de} recebe o aviso da tela nova`);
    ok(!(await visivel('#guia')) && !(await visivel('#onboarding')), `quem vem ${de} não refaz onboarding nem guia`);
    const lido = await page.innerText('#novidade'); ok(GANHOS.every(g => g.test(lido)) && await page.locator('#novidade li').count() === 5, `quem vem ${de} lê o que mudou: ligar as redes, o calendário, os três roteiros, a estratégia, a Pesquisa sem Apify e a chave apagada (${GANHOS.filter(g => !g.test(lido))})`); ok(await page.locator('#painel [role="status"]:visible').count() === 1, `quem vem ${de} vê um aviso só`);
  }
  // In a small window, with the invitation to click there too.
  for (const [width, height] of [[1440, 900], [800, 700]]) {
    await page.setViewportSize({ width, height }); await ate(page.waitForSelector('#convite', { state: 'visible' }), `${width}x${height}: o convite aparece junto com o aviso`); await page.waitForFunction(() => window.ESC.parada());
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); // the balloon follows the scene: only the next frame puts it where it goes in this size
    const r = await page.evaluate(() => {
      const cx = s => document.querySelector(s).getBoundingClientRect(), col = cx('#painel'), av = cx('#novidade'), convite = cx('#convite'), portas = cx('.portas');
      return { dentro: av.left >= col.left && av.right <= col.right && av.bottom <= col.bottom, depois: av.top >= portas.bottom, lista: cx('#lista').top >= av.bottom, separado: convite.right <= col.left, comeco: cx('#lista').top < col.bottom - 40,
        inteiro: [...document.querySelectorAll('#novidade *')].every(e => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline') };
    });
    ok(Object.values(r).every(Boolean), `${width}x${height}: o aviso cabe na coluna, embaixo dos botões de começar, e não cobre nada (${JSON.stringify(r)})`);
  }
  passo = 'ver o guia pelo aviso';
  await page.click('#novidade button:text-is("Ver o guia")'); await page.waitForSelector('#guia:not([hidden])'); ok(await visivel('#guia-fechar'), 'Ver o guia, no aviso, abre o guia com Fechar');
  // Every step fits in that small window: nothing out of it, nothing cut.
  for (let i = 0; i < 7; i++) {
    const cabe = await page.evaluate(() => { const g = document.querySelector('#guia'), r = g.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && g.scrollHeight <= g.clientHeight && [...g.querySelectorAll('button')].filter(b => b.checkVisibility()).every(b => b.getBoundingClientRect().bottom <= r.bottom); });
    ok(cabe, `passo ${i + 1} do guia cabe em 800x700`); if (i < 6) { await page.waitForTimeout(620); await page.click('#guia-seguir'); }
  }
  await page.keyboard.press('Escape'); await page.waitForSelector('#painel', { state: 'visible' });
  ok(!(await visivel('#novidade')) && await page.evaluate(() => document.activeElement?.id) === 'ver-guia', 'fechado o guia, o aviso já foi, e o teclado continua no botão do guia');
  await page.reload(); await page.waitForSelector('#lista .linha, #lista .grupo'); await page.waitForTimeout(400); ok(!(await visivel('#novidade')) && !(await visivel('#guia')), 'e não volta');
  passo = 'entendi';
  await page.setViewportSize({ width: 1440, height: 900 }); await chegar({ ...VIU, novidade: '0.9.0' }); await page.waitForSelector(oAviso, { state: 'visible' }); await page.screenshot({ path: captura('fumaca-novidade') });
  const janelas = () => page.locator('.janela.aberta, #sala.aberta, #guia:not([hidden])').count(), naColuna = () => page.evaluate(() => !!document.activeElement?.closest('#painel'));
  await page.focus('#novidade button:text-is("Entendi")'); await page.keyboard.press('Enter'); ok(!(await visivel('#novidade')), 'Entendi fecha na hora'); ok(await naColuna(), 'e o teclado continua na coluna');
  for (const tecla of ['Enter', 'Space']) { await page.keyboard.press(tecla); await page.waitForTimeout(150); } ok(await janelas() === 0 && await naColuna(), `apertar de novo não abre nada (${await janelas()} janelas)`);
  await page.keyboard.press('Tab'); ok(await page.evaluate(() => document.activeElement?.id) === 'tenho-ideia', 'e o Tab segue pro primeiro botão da coluna');
  for (let i = 0; i < 100 && JSON.parse(fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8')).novidade === '0.9.0'; i++) await page.waitForTimeout(50);
  await page.reload(); await page.waitForSelector('#lista .linha, #lista .grupo'); await page.waitForTimeout(400); ok(!(await visivel('#novidade')), 'Entendi também vale pra sempre');
  await page.click('#ver-guia'); for (let i = 0; i < 6; i++) { await page.waitForTimeout(620); await page.click('#guia-seguir'); if (i === 2) { await page.waitForTimeout(500); await page.screenshot({ path: captura('fumaca-guia-edicao') }); } } await page.waitForTimeout(500); await page.screenshot({ path: captura('fumaca-guia-fim') });
  await page.click('#guia-inicio [data-destino="carrossel"]'); await ate(page.waitForSelector('#pedir-carrossel.aberta'), 'o guia também leva pro carrossel novo'); await page.keyboard.press('Escape');
  passo = 'dúvidas';
  await page.click('#ver-duvidas'); await page.waitForSelector('#duvidas.aberta');
  // [question, what the answer has to say]
  const NOVAS = [['Como programo os meus posts?', /Calendário.*Programar conteúdo/s], ['Marcar um dia publica sozinho?', /^Não\..*Agendar.*Hora de postar/s], ['Passou do dia e o post não saiu. O que eu faço?', /Mudar data.*Voltar pra aprovação/s], ['Por que aparecem três roteiros?', /Gravar este.*Gravar também/s], ['Preciso conferir o roteiro antes de gravar?', /rascunho.*voz alta/s], ['Como mudo o foco do meu conteúdo?', /Estratégia.*Aprovar o plano/s], ['Por que as ideias não mostram mais as views?', /Sinal/], ['Desisti de um vídeo antes de gravar. O que eu faço?', /Não quero mais este vídeo.*Voltar pro roteiro/s],
    ['Quanto posso escrever nos campos?', /65 de 400.*240 com imagem/s], ['Tweet ou Meu estilo: qual eu escolho?', /Fazer no visual Tweet/], ['De onde vem a história do Tweet?', /De onde veio.*Contar outra história/s], ['Posso usar qualquer imagem da internet?', /de quem fez.*De onde veio.*Buscar outra/s],
    ['Como faço um carrossel de um vídeo que já editei?', /Prontos.*Fazer carrossel/s], ['Como copio o jeito de um carrossel que eu gosto?', /De um carrossel que admiro.*3 a 10 prints/s], ['Quanto tempo leva e quanto gasta?', /5 a 12 minutos.*limite/s], ['Preciso conferir antes de postar?', /rascunho.*trocar um ou outro slide/s]];
  for (const [pergunta, diz] of NOVAS) {
    const q = page.locator('#duvidas summary', { hasText: pergunta }), tem = await q.count() === 1; if (tem) await q.click(); const resposta = tem ? await page.innerText('#duvidas details[open] p') : '';
    ok(diz.test(resposta), `Dúvidas responde “${pergunta}”`);
  }
  const perguntas = await page.locator('#duvidas summary').allInnerTexts(); ok(!perguntas.some(t => /primeiro carrossel demora/.test(t)), 'e não diz mais que o primeiro carrossel espera um estilo');
  await page.keyboard.press('Escape'); await page.waitForSelector('#duvidas', { state: 'hidden' });
  passo = 'janela do chefe';
  await page.evaluate(() => dispatchEvent(new CustomEvent('abrir-chefe')));
  await page.waitForSelector('#cerebro.aberta #cerebro-perguntas [name="nome"]');
  await page.click('#cerebro-blocos [data-bloco="1"]'); await page.fill('#cerebro-perguntas [name="quem"]', ''); await page.click('#cerebro-blocos [data-bloco="3"]'); await page.click('#cerebro-salvar');
  ok(await page.textContent('#cerebro-erro') === 'Conte quem é você.' && await page.locator('#cerebro-perguntas [name="quem"]').isVisible(), 'na janela do chefe, resposta faltando leva até ela');
  await page.fill('#cerebro-perguntas [name="quem"]', 'Nutricionista e mãe'); await page.click('#cerebro-salvar');
  await page.waitForSelector('#cerebro:not(.aberta)', { state: 'attached' });
  ok(JSON.parse(fs.readFileSync(path.join(dados, 'cerebro', 'perfil.json'), 'utf8')).quem === 'Nutricionista e mãe', 'editar o perfil pelo chefe salva');
  await page.screenshot({ path: captura('fumaca-inicio') });
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await page.screenshot({ path: captura('fumaca-inicio') }).catch(() => {}); }
await terminar();
