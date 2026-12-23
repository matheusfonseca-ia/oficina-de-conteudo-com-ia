// Smoke test of the first visit and of the ideas: onboarding → guide → search → scripts of every idea → approve one,
// keep the others → a script as a model. Fake Claude, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { criarServidor } from '../serve.mjs';
import { loadConfig } from '../config.mjs';

const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-inicio-'));
const config = loadConfig({ OFC_DATA: dados, OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([path.resolve('tests/fixtures/claude-falso.mjs')]) });
const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), painelScript: path.resolve('tests/fixtures/painel-falso.mjs'), intervaloCaixa: 0 });
await new Promise(r => app.server.listen(0, '127.0.0.1', r));
app.iniciar();
const url = `http://127.0.0.1:${app.server.address().port}/`;
let browser;
for (const channel of ['chrome', 'msedge']) { try { browser = await chromium.launch({ channel }); break; } catch {} }
if (!browser) { console.error('Precisa do Chrome ou do Edge instalado pro teste de fumaça.'); process.exit(1); }
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(15000);
const erros = []; page.on('pageerror', e => erros.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push(m.text()); });
const checks = [], ok = (cond, msg) => checks.push([cond, msg]);
const ideias = async () => (await (await fetch(url + 'api/ideias')).json());
const visivel = s => page.locator(s).isVisible();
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
  const seguir = () => page.click('#onb-seguir');
  passo = 'responder o onboarding';
  await campo('nome').fill('Ana'); await campo('email').fill('ana@exemplo.com'); await campo('instagram').fill('@ana.teste'); await seguir();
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
  const focos = [];
  for (let i = 0; i < 8; i++) {
    focos.push(await page.evaluate(() => window.ESC.focada()));
    await page.keyboard.press('Escape'); await page.mouse.click(60, 60);
    if (!(await visivel('#guia'))) break;
    if (i < 7) await page.click('#guia-seguir');
  }
  ok(focos.join(',') === 'cerebro,pesquisa,roteiro,edicao,capa,postagem,analise,', 'guia passa pelo chefe e pelas seis salas, e Esc não fecha: ' + focos.join(','));
  ok(!(await visivel('#guia-seguir')), 'último passo só tem "por onde começar"');
  await page.click('#guia-inicio [data-destino="ideias"]');
  ok(await visivel('#sec-ideias') && await visivel('#painel'), 'guia termina na aba Ideias');

  // ---- Search: three ideas, all of them kept
  passo = 'pesquisa';
  await page.fill('[data-rascunho="pesquisa"]', 'como vender marmita'); await page.keyboard.press('Enter');
  await page.waitForSelector('.pasta .conta');
  await page.click('.pasta:has(.conta)');
  ok(await page.locator('.numeros-ideias button').count() === 3, 'pesquisa traz três ideias na pasta');
  passo = 'roteiro de uma ideia, sem aprovar';
  await page.click('.seta[title="Próxima"]');
  await page.click('[data-ideia="roteiro"]');
  await page.waitForSelector('#leitura.aberta');
  ok((await page.textContent('#leitura-texto')).includes('Gancho de teste'), 'Ver roteiro escreve e abre o roteiro sem aprovar a ideia');
  await page.click('#leitura-fechar');
  passo = 'roteiro de todas';
  await page.click('[data-ideia="todas"]');
  for (let i = 0; i < 100 && !(await ideias()).ideias.every(x => x.roteiro); i++) await page.waitForTimeout(150);
  ok((await ideias()).ideias.every(x => x.roteiro && x.status === 'nova'), 'Escrever o roteiro de todas: as três têm roteiro');
  passo = 'aprovar uma ideia';
  await page.waitForSelector('.ideia [data-ideia="aprovar"]');
  await page.click('[data-ideia="aprovar"]');
  await page.waitForSelector('.selo-ideia.ok');
  { const b = await ideias(); ok(b.ideias.length === 3 && b.ideias.filter(i => i.status === 'aprovada').length === 1 && await page.locator('.numeros-ideias button').count() === 3, 'aprovar uma ideia não some com as outras'); }
  passo = 'recusar e recuperar';
  await page.click('.numeros-ideias button:not(.aqui)'); await page.click('[data-ideia="recusar"]');
  await page.waitForSelector('#sec-ideias summary:has-text("Recusadas (1)")');
  await page.click('#sec-ideias summary:has-text("Recusadas")'); await page.click('[data-ideia="recuperar"]');
  await page.waitForFunction(() => document.querySelectorAll('.numeros-ideias button').length === 3)
    .then(() => ok(true, 'recusada vai pra Recusadas e volta'), () => ok(false, 'recusada vai pra Recusadas e volta'));

  // ---- Numbers and text that come from outside
  passo = 'números e texto de fora';
  const pastaId = (await ideias()).pastas[1].id, pedido = app.pesquisador.banco.criarPedido({ tipo: 'ideias', pastaId, texto: 'x' });
  app.pesquisador.banco.entregar(pedido.id, [{ pastaId, titulo: '<img src=x onerror="window.INVADIU=1">', abertura: 'a', porQueDeuCerto: 'b', porQueServe: 'c',
    referencia: { titulo: 'Post', url: 'javascript:window.INVADIU=1', plataforma: 'instagram', criador: '@x', perfil: 'https://www.instagram.com/x/', views: 170000, vezesAMedia: 8.5 } }]);
  await page.click('[data-pasta-abrir=""]'); await page.click(`[data-pasta-abrir="${pastaId}"]:has(.conta)`);
  const cartao = await page.locator('.ideia').innerText();
  ok(/170\smil views, 8,5x a média/.test(cartao), 'cartão mostra as views e quantas vezes a média');
  ok(cartao.includes('<img src=x') && await page.locator('.ideia img, .ideia a[href^="javascript"]').count() === 0 && !(await page.evaluate(() => window.INVADIU)), 'texto de fora aparece como texto');

  // ---- A script as a model
  passo = 'aprovar o roteiro como estilo';
  await page.click('#secoes [data-secao="videos"]');
  await page.click('[data-acao="aprovar-estilo"]');
  await page.waitForFunction(() => window.ESC.ultimoEstado.videos[0]?.etapa === 'aguardando-gravacao');
  await page.click('#secoes [data-secao="roteiros"]');
  await page.click('.modelo button.forte');
  await page.waitForSelector('#sec-roteiros .ideia');
  ok(await page.locator('#sec-roteiros .numeros-ideias button').count() === 3, 'roteiro aprovado como estilo gera mais três');
  await page.click('#sec-roteiros [data-ideia="aprovar"]');
  await page.waitForFunction(() => window.ESC.ultimoEstado.videos.filter(v => v.etapa === 'aguardando-gravacao').length === 2)
    .then(() => ok(true, 'roteiro novo aprovado já espera a gravação'), () => ok(false, 'roteiro novo aprovado já espera a gravação'));

  // ---- The next visits
  passo = 'segunda visita';
  await page.reload(); await page.waitForSelector('#painel', { state: 'visible' }); await page.waitForTimeout(400);
  ok(!(await visivel('#onboarding')) && !(await visivel('#guia')), 'na segunda vez não abre onboarding nem guia');
  await page.click('#ver-guia'); await page.waitForSelector('#guia:not([hidden])');
  ok(await visivel('#guia-fechar'), 'Ver o guia mostra de novo, com Fechar');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#painel', { state: 'visible' }).then(() => ok(true, 'na repetição, Esc fecha o guia'), () => ok(false, 'na repetição, Esc fecha o guia'));
  passo = 'janela do chefe';
  await page.evaluate(() => dispatchEvent(new CustomEvent('abrir-chefe')));
  await page.waitForSelector('#cerebro.aberta #cerebro-perguntas [name="nome"]');
  await page.click('#cerebro-blocos [data-bloco="1"]'); await page.fill('#cerebro-perguntas [name="quem"]', ''); await page.click('#cerebro-blocos [data-bloco="3"]'); await page.click('#cerebro-salvar');
  ok(await page.textContent('#cerebro-erro') === 'Conte quem é você.' && await page.locator('#cerebro-perguntas [name="quem"]').isVisible(), 'na janela do chefe, resposta faltando leva até ela');
  await page.fill('#cerebro-perguntas [name="quem"]', 'Nutricionista e mãe'); await page.click('#cerebro-salvar');
  await page.waitForSelector('#cerebro:not(.aberta)', { state: 'attached' });
  ok(JSON.parse(fs.readFileSync(path.join(dados, 'cerebro', 'perfil.json'), 'utf8')).quem === 'Nutricionista e mãe', 'editar o perfil pelo chefe salva');
  await page.screenshot({ path: path.join(os.tmpdir(), 'oficina-fumaca-inicio.png') });
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await page.screenshot({ path: path.join(os.tmpdir(), 'oficina-fumaca-inicio.png') }).catch(() => {}); }
finally { await browser.close(); await app.fechar(); fs.rmSync(dados, { recursive: true, force: true }); }
ok(erros.length === 0, 'sem erros no console: ' + erros.join(' | '));
for (const [c, m] of checks) console.log(c ? '✓' : '✗', m);
process.exit(checks.every(([c]) => c) ? 0 : 1);
