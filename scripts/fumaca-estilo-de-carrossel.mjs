// Smoke test of the student's own carousel style: the brand, the photos, the eight example slides, asking for a change and
// approving. Fake Claude, real HyperFrames for the examples (fumaca-carrossel.mjs runs the 48 test slides for real), temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { FONTES } from '../lib/pagina-de-slides.mjs';
import { escreverPNG } from '../lib/png.mjs';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { abrir, abrirNaSala, captura, pastaTemporaria } from './comum.mjs';

const dados = pastaTemporaria('estilo');
const { app, page, ok, esperar, ate, url, terminar } = await abrir({ dados });
const E = '#sec-edicao', visivel = s => page.locator(s).first().isVisible(), captar = nome => page.screenshot({ path: captura(`fumaca-estilo-${nome}`) });
const criarCarrossel = texto => fetch(url + 'api/carrosseis', { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify({ de: 'tema', texto, objetivo: 'ensinar', chamada: { para: 'seguir' } }) });
const etapaDe = (tema, etapa, timeout = 60_000) => page.waitForFunction(([t, e]) => window.ESC.ultimoEstado?.videos.find(v => v.tema === t)?.etapa === e, [tema, etapa], { timeout });
const marcaSalva = teste => esperar(async t => new Function('m', `return ${t}`)(await (await fetch('/api/marca')).json()), teste);
const foto = path.join(dados, 'mesa.png'), heic = path.join(dados, 'praia.jpg'), logo = path.join(dados, 'logo.png');
fs.writeFileSync(foto, escreverPNG(1200, 1500, (x, y) => [40 + (x >> 4), 90 + (y >> 5), 120])); fs.writeFileSync(logo, escreverPNG(200, 80, () => [200, 60, 30]));
fs.writeFileSync(heic, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(200)]));
const deVerdade = app.desenhista.runners.renderizar, rapido = renderFalso({ esperar: 2500 });
app.desenhista.runners.renderizar = a => (a.slides.length > 8 ? rapido(a) : deVerdade(a));
let passo = 'abrir';
try {
  await page.goto(url); await page.waitForSelector('#novo-carrossel', { timeout: 5000 });
  await criarCarrossel('Organizar a semana'); await etapaDe('Organizar a semana', 'esperando-estilo');
  passo = 'do carrossel que espera pro estilo';
  await abrirNaSala(page, 'edicao'); await page.click(`${E} [data-acao="estilo-de-carrossel"]`); await page.waitForSelector(`${E} .nome-pasta:text-is("Estilos de carrossel")`);
  ok(true, 'o carrossel que espera leva pros estilos de carrossel');
  ok(await visivel(`${E} .pasta.espera:has-text("Organizar a semana")`), 'a Edição mostra o carrossel esperando');
  await page.click(`${E} .pasta:has-text("Organizar a semana")`); ok(await visivel(`${E} button:text-is("Cancelar este carrossel")`), 'dá pra abrir ele e cancelar por ali');
  await page.click(`${E} button:text-is("Criar o meu estilo")`); await page.waitForSelector(`${E} .nome-pasta:text-is("Estilos de carrossel")`);

  // ---- The brand saves itself
  passo = 'marca';
  await page.click(`${E} [data-carrossel="nova-cor"]`); await page.fill(`${E} [data-cor-texto="0"]`, 'azul'); await page.press(`${E} [data-cor-texto="0"]`, 'Enter');
  await page.waitForSelector('#aviso:has-text("#1A2B3C")'); ok(await page.inputValue(`${E} [data-cor-texto="0"]`) === 'azul', 'cor escrita errada recebe aviso e não some');
  await page.fill(`${E} [data-cor-texto="0"]`, '#B3361B'); await page.press(`${E} [data-cor-texto="0"]`, 'Tab'); await marcaSalva('m.cores[0] === "#b3361b"');
  for (const [i, cor] of ['#112233', '#ddeeff', '#445566'].entries()) { await page.click(`${E} [data-carrossel="nova-cor"]`); await page.fill(`${E} [data-cor="${i + 1}"]`, cor); await marcaSalva(`m.cores.length === ${i + 2}`); await page.waitForSelector(`${E} [data-cor="${i + 1}"][value="${cor}"]`); }
  ok(!(await page.locator(`${E} [data-carrossel="nova-cor"]`).count()), 'até quatro cores');
  await page.click(`${E} [data-tirar-cor="2"]`); await marcaSalva('m.cores.join() === "#b3361b,#112233,#445566"'); ok(true, 'dá pra tirar uma cor');
  await page.click(`${E} label:has([data-fonte="playfair"])`); await marcaSalva('m.fonte === "playfair"'); await page.waitForSelector(`${E} [data-fonte="playfair"][checked]`); // the attribute comes with the repaint: before it, a file would go to a field about to be replaced
  ok(await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some(f => /ofc-playfair/.test(f.family) && f.status === 'loaded'); }), 'cada fonte aparece desenhada com ela mesma');
  await page.setInputFiles(`${E} [data-arquivo-fonte]`, FONTES[0].arquivo); await marcaSalva('m.fonte === "minha"'); await ate(page.waitForSelector(`${E} [data-fonte="minha"]:checked`), 'mandou a própria fonte, ela fica escolhida');
  await page.setInputFiles(`${E} [data-arquivo-logo]`, logo); await ate(page.waitForSelector(`${E} .logo-da-marca`), 'o logo aparece');
  await page.setInputFiles(`${E} [data-arquivo-logo]`, heic); await ate(page.waitForSelector('#aviso:has-text("JPG, PNG ou WEBP")'), 'logo em formato errado diz qual serve');
  await captar('marca');

  passo = 'fotos';
  await page.setInputFiles(`${E} [data-arquivos-fotos]`, [heic, foto]); await page.waitForSelector(`${E} .fotos [data-foto]`);
  ok(/praia\.jpg.*iPhone.*JPG/s.test(await page.innerText(`${E} .fotos-recusadas`)), 'foto do iPhone (HEIC) é recusada com o motivo, e as outras entram');
  await page.click(`${E} .fotos [data-foto]`); await page.waitForFunction(() => /Mesa/.test(document.querySelector('#sec-edicao .foto-aberta textarea')?.value || ''));
  ok(true, 'a descrição que o Claude fez aparece pra corrigir');
  await page.fill(`${E} .foto-aberta textarea`, 'Minha mesa com o caderno aberto'); await page.waitForTimeout(1800); ok(await page.inputValue(`${E} .foto-aberta textarea`) === 'Minha mesa com o caderno aberto', 'a leitura do estado não apaga o que você digita');
  await page.click(`${E} [data-carrossel="descrever"]`); await esperar(async () => (await (await fetch('/api/fotos')).json())[0].descricao === 'Minha mesa com o caderno aberto'); ok(true, 'a descrição corrigida fica guardada');
  await captar('fotos');
  app.fotos.config.motor = 'codex';
  app.fotos.giro++; await page.waitForTimeout(1800); await page.click(`${E} [data-pasta="carrossel"]`);
  ok(await visivel(`${E} :text("não enxerga")`), 'com um agente que não enxerga, a Oficina pede a descrição pra você'); app.fotos.config.motor = 'claude'; app.fotos.giro++;

  // ---- Creating, asking for a change, approving
  passo = 'criar o estilo';
  await page.click(`${E} button:text-is("Criar meu estilo")`); await page.waitForSelector(`${E} .trabalho`);
  await ate(page.waitForSelector(`${E} .trabalho:has-text("Testando os slides")`), 'enquanto desenha, diz o passo');
  await page.waitForSelector(`${E} .slide-exemplo`, { timeout: 60_000 });
  ok(await page.locator(`${E} .numeros-ideias button`).count() === 8, 'são oito slides de exemplo');
  const vistos = new Set();
  for (let i = 0; i < 8; i++) { if (i) await page.click(`${E} [aria-label="Próxima"]`); await page.waitForFunction(() => { const x = document.querySelector('#sec-edicao .slide-exemplo'); return x.complete && x.naturalWidth === 1080 && x.naturalHeight === 1350; }); vistos.add(await page.getAttribute(`${E} .slide-exemplo`, 'src')); }
  ok(vistos.size === 8, 'as setas passam pelas oito imagens');
  ok(Number(await page.textContent('#sala-topo [data-sala="edicao"] .conta')) >= 1 && await page.locator('#lista [data-chave="estilo-de-carrossel"]').count() === 1, 'a sala Edição e a coluna avisam que tem estilo pra ver');
  await captar('exemplos');
  passo = 'aprovar';
  await page.click(`${E} button:text-is("Aprovar")`);
  await etapaDe('Organizar a semana', 'aprovacao-pacote'); ok(true, 'aprovou o estilo, o carrossel que esperava segue sozinho');
  passo = 'pedir mudança';
  // The drawing and the measuring for real already ran above: this second time is about the screen.
  app.desenhista.runners.renderizar = async ({ slides, pastaSaida }) => { fs.mkdirSync(pastaSaida, { recursive: true }); await page.waitForTimeout(400); return slides.map((x, i) => { const arquivo = path.join(pastaSaida, `falso-${i}.png`); fs.copyFileSync(foto, arquivo); return { ...x, digital: `falso-${i}`, arquivo, defeitos: [] }; }); };
  await page.click(`${E} button:text-is("Pedir mudança")`); await page.fill(`${E} .mudanca textarea`, 'fundo mais escuro'); await page.click(`${E} .mudanca button.forte`); await page.waitForSelector(`${E} .trabalho`);
  ok(await visivel(`${E} .slide-exemplo`) && /continua valendo/.test(await page.innerText(E)) && (await page.evaluate(() => window.ESC.ultimoEstado.estilosDeCarrossel.aprovados)) === 1, 'enquanto muda, o aprovado continua valendo');
  await page.waitForSelector(`${E} button:text-is("Aprovar")`, { timeout: 60_000 }); ok(/fundo mais escuro/.test(await page.innerText(E)), 'a versão nova lembra o que você pediu');
  page.once('dialog', d => d.accept()); await page.click(`${E} button:text-is("Recusar")`); await page.waitForSelector(`${E} button:text-is("Pedir mudança")`); ok(await visivel(`${E} .slide-exemplo`), 'recusou a mudança, volta o aprovado');
  passo = 'excluir';
  page.once('dialog', d => { ok(/continuam/.test(d.message()), 'excluir avisa que os carrosséis feitos continuam'); d.accept(); });
  await page.click(`${E} button:text-is("Excluir")`); await ate(page.waitForSelector(`${E} button:text-is("Criar meu estilo")`), 'excluído, dá pra criar outro');
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await captar('erro').catch(() => {}); }
await terminar();
