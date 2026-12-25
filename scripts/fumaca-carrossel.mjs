// Smoke test of the carousels: from the window that asks for one to the finished slides. Fake Claude, real HyperFrames (it
// draws and measures every slide), temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { RecusaDeImagem } from '../lib/baixar-imagem.mjs';
import { escreverPNG } from '../lib/png.mjs';
import { abrir, abrirNaSala, captura, fecharASala, pastaTemporaria } from './comum.mjs';

const dados = pastaTemporaria('carrossel'), registro = path.join(dados, 'pedidos.jsonl');
// The search finds two pages for the cover: one gives a picture, the other refuses. Nothing goes to the internet.
const WEB = 'web-0123456789ab', PAGINA = 'https://marca.example/agenda';
Object.assign(process.env, { OFC_TEST_LOG: registro, OFC_TEST_CARROSSEL: JSON.stringify({ BUSCAR: { slides: [{ id: 's1', mostra: 'a agenda', enderecos: ['https://fechado.example/', PAGINA] }] } }) });
const baixarImagem = async ({ endereco, pasta }) => {
  if (endereco !== PAGINA) throw new RecusaDeImagem('recusado');
  fs.writeFileSync(path.join(pasta, `${WEB}.png`), escreverPNG(1200, 1500, (x, y) => [40 + (x >> 4), 90 + (y >> 5), 120])); return { arquivo: `${WEB}.png`, largura: 1200, altura: 1500, pagina: PAGINA, titulo: 'A agenda' };
};
const { app, page, ok, ate, url, terminar } = await abrir({ dados, baixarImagem });
const visivel = s => page.locator(s).first().isVisible(), captar = nome => page.screenshot({ path: captura(`fumaca-carrossel-${nome}`) });
const chamar = async (caminho, corpo = {}) => { const r = await fetch(url + caminho, { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(corpo) }), b = await r.json(); if (!r.ok) throw new Error(b.erro); return b; };
const etapaDe = (tema, etapa, timeout = 150_000) => page.waitForFunction(([t, e]) => window.ESC.ultimoEstado.videos.find(v => v.tema === t)?.etapa === e, [tema, etapa], { timeout });
const cartao = tema => `#lista .linha:has(b:text-is("${tema}"))`, idDe = tema => page.evaluate(t => window.ESC.ultimoEstado.videos.find(v => v.tema === t).id, tema);
let passo = 'abrir';
try {
  await page.goto(url); await page.waitForSelector('#novo-carrossel', { timeout: 5000 });
  ok(!(await page.locator('#painel [role="tab"], #painel form, #painel textarea').count()), 'a coluna não tem abas nem formulários');

  // ---- The window: a theme or a pasted text, the goal and where the call to action leads
  passo = 'janela do carrossel novo';
  await page.click('#novo-carrossel');
  ok(await page.isChecked('[data-objetivo="ensinar"]') && await page.isChecked('[data-chamada="seguir"]'), 'a janela abre em ensinar, com seguir o perfil'); await page.click('[data-visual="estilo"]'); // the other look has its own smoke test, fumaca-pedir-carrossel.mjs
  ok(!(await visivel('#nc-palavra')), 'sem "comentar uma palavra", não pede a palavra');
  await page.click('[data-objetivo="vender"]'); ok(await page.isChecked('[data-chamada="bio"]'), 'vender já vem com o link da bio');
  await page.click('[data-objetivo="contato"]'); ok(await page.isChecked('[data-chamada="comentar"]'), 'gerar contato já vem com "comentar uma palavra"');
  await page.click('#nc-criar'); ok(/tema/.test(await page.innerText('#nc-erro')), 'sem tema, a janela diz o que falta');
  await page.fill('#nc-tema', 'Organizar a semana');
  await page.click('#nc-criar'); ok(/palavra/.test(await page.innerText('#nc-erro')), 'sem a palavra, a janela diz o que falta');
  await page.fill('#nc-palavra', 'GUIA'); await captar('janela');
  await page.click('[data-chamada="direct"]'); await page.click('[data-objetivo="ensinar"]');
  ok(await page.isChecked('[data-chamada="direct"]'), 'a chamada que você escolheu não muda quando troca o objetivo');
  await page.click('[data-chamada="comentar"]');
  passo = 'envio que falha';
  await page.route('**/api/carrosseis', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"erro":"Caiu no meio."}' }));
  await page.click('#nc-criar'); await page.waitForSelector('#nc-erro:has-text("Caiu no meio.")');
  ok(await page.inputValue('#nc-tema') === 'Organizar a semana' && await page.inputValue('#nc-palavra') === 'GUIA', 'o envio falhou: a janela fica aberta com tudo o que foi digitado');
  await page.keyboard.press('Escape'); ok(!(await visivel('#pedir-carrossel')), 'Esc fecha a janela');
  await page.click('#novo-carrossel'); ok(await page.inputValue('#nc-tema') === 'Organizar a semana' && await page.isChecked('[data-chamada="comentar"]') && await page.inputValue('#nc-palavra') === 'GUIA', 'fechar sem querer não perde o tema nem as escolhas');
  await page.unroute('**/api/carrosseis');
  passo = 'criar do tema';
  await page.click('#nc-criar'); await page.waitForSelector('#pedir-carrossel', { state: 'hidden' });
  await etapaDe('Organizar a semana', 'esperando-estilo'); await page.waitForSelector(`${cartao('Organizar a semana')}:has-text("Criar estilo")`);
  ok(await visivel(`${cartao('Organizar a semana')} .selo-ideia:text-is("Carrossel")`), 'o cartão tem o selo Carrossel');
  ok(await visivel('#lista .linha.espera:has(b:text-is("Organizar a semana"))'), 'sem estilo aprovado, ele espera você');
  await page.click(cartao('Organizar a semana')); ok(/Crie o seu estilo de carrossel/.test(await page.innerText('#sec-edicao')), 'e abre na Edição, que pede o estilo'); ok(!(await visivel('[data-acao="pular-postagem"]')), 'carrossel não oferece pular a postagem'); await fecharASala(page);
  await page.click('#novo-carrossel'); ok(await page.inputValue('#nc-tema') === '', 'depois de criado, a janela abre limpa');
  await page.click('[data-chamada="comentar"]'); ok(await page.inputValue('#nc-palavra') === 'GUIA', 'e lembra a palavra do último');
  passo = 'criar de um texto colado';
  await page.click('[data-de="texto"]'); ok(!(await visivel('#nc-tema')) && await visivel('#nc-texto'), 'dá pra colar um texto no lugar do tema');
  {
    // A whole article: the field grows up to half of the window and scrolls, and the button is still there, in every size of window.
    const LONGO = `Um artigo inteiro ${'é só uma ação '.repeat(4300)}`.trim(), altura = () => page.locator('#nc-texto').evaluate(c => c.getBoundingClientRect().height), antes = await altura();
    for (const [w, h] of [[800, 560], [1366, 650], [1440, 900]]) {
      await page.setViewportSize({ width: w, height: h }); await page.fill('#nc-texto', ''); await page.fill('#nc-texto', LONGO); await page.locator('#pedir-carrossel .caixa').evaluate(c => { c.scrollTop = 0; });
      const r = await page.evaluate(() => { const c = document.querySelector('#nc-texto'), b = document.querySelector('#nc-criar').getBoundingClientRect(); return { campo: c.getBoundingClientRect().height, rola: c.scrollHeight > c.clientHeight, naVista: document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.id === 'nc-criar' }; });
      ok(Math.abs(r.campo - h / 2) <= 1 && r.campo > antes && r.rola && r.naVista, `${w}x${h}: colar 60 mil letras faz o campo crescer até meia janela, e o botão continua à vista (${JSON.stringify(r)})`); if (h === 900) await captar('texto-longo');
    }
    await page.click('#nc-criar'); await page.waitForSelector('#pedir-carrossel', { state: 'hidden' }); await ate(page.waitForSelector('#aviso:has-text("minutos.")', { timeout: 4000 }), 'criado, a tela diz quanto costuma levar e que avisa'); await page.waitForSelector('#lista .linha b:has-text("Um artigo inteiro")');
    const id = await page.evaluate(() => window.ESC.ultimoEstado.videos.find(v => v.tema.startsWith('Um artigo')).id), texto = await page.locator('#lista .linha b', { hasText: 'Um artigo inteiro' }).innerText();
    ok(app.carrosseis.ler(id).texto === LONGO || app.carrosseis.origem(id) === LONGO, 'e o texto é guardado inteiro'); ok(texto.length <= 91 && texto.endsWith('…'), `o cartão mostra só o começo: ${texto}`);
    await page.click('#novo-carrossel'); await page.click('[data-de="tema"]'); await page.fill('#nc-tema', `Tema comprido ${LONGO}`); await page.click('#nc-criar'); await page.waitForSelector('#pedir-carrossel', { state: 'hidden' });
    await page.click('#lista .linha:has(b:has-text("Tema comprido"))'); await page.waitForSelector('#sala.aberta .nome-inteiro');
    ok((await page.innerText('#sala.aberta .nome-pasta')).length <= 201 && await page.innerText('#sala.aberta .nome-inteiro') === `Tema comprido ${LONGO}`, 'aberto, o tema aparece inteiro, numa caixa que rola'); await captar('tema-longo'); await fecharASala(page);
    await page.click('#novo-carrossel'); await page.click('[data-de="texto"]');
  }
  await page.fill('#nc-texto', '<b>Como cobrar</b>\n\nSem vergonha nenhuma.'); await page.click('#nc-criar'); await page.waitForSelector('#pedir-carrossel', { state: 'hidden' });
  await ate(page.waitForSelector(cartao('<b>Como cobrar</b>')), 'o texto colado vira carrossel, e o que tem nele aparece como texto');
  passo = 'cancelar e voltar';
  page.once('dialog', d => { ok(/carrossel/.test(d.message()) && !/vídeo/.test(d.message()), 'a pergunta de cancelar fala de carrossel'); d.accept(); });
  await etapaDe('<b>Como cobrar</b>', 'esperando-estilo'); await page.click(cartao('<b>Como cobrar</b>')); await page.click('#sec-edicao [data-acao="cancelar-edicao"]'); await etapaDe('<b>Como cobrar</b>', 'cancelado');
  await fecharASala(page); await page.waitForSelector('#lista [data-chave="cancelados"]:has-text("Cancelados (1)")');

  // ---- An idea becomes a video and a carousel
  passo = 'uma ideia vira os dois';
  const banco = app.pesquisador.banco, pastaId = banco.pastas()[0].id, pedido = banco.criarPedido({ tipo: 'ideias', pastaId, texto: 'x' });
  banco.entregar(pedido.id, [{ pastaId, titulo: 'Cobrar sem medo', abertura: 'Você cobra pouco?', porQueDeuCerto: 'b', porQueServe: 'c', referencia: null, objetivo: 'vender' }]);
  await page.waitForSelector('#lista [data-chave="ideias"]'); await abrirNaSala(page, 'pesquisa'); await page.waitForSelector('#sec-pesquisa .ideia');
  ok(await visivel('#sec-pesquisa button:text-is("Fazer vídeo")') && await visivel('#sec-pesquisa button:text-is("Fazer carrossel")'), 'a ideia tem Fazer vídeo e Fazer carrossel');
  await captar('ideia');
  await page.click('#sec-pesquisa button:text-is("Fazer carrossel")');
  ok(await page.isChecked('[data-objetivo="vender"]') && !(await visivel('#nc-tema')) && !(await visivel('[data-de="texto"]')), 'da ideia, a janela abre com o objetivo sugerido e não pede tema');
  await page.click('#nc-criar'); await page.waitForSelector('#sec-pesquisa button:text-is("Ver o carrossel")');
  await ate(page.waitForSelector('#aviso:visible button:text-is("Ver o carrossel")', { timeout: 5000 }), 'o aviso leva até o carrossel'); ok(/virou carrossel\..* minutos?\./.test(await page.innerText('#aviso span')), `e diz quanto costuma levar (${await page.innerText('#aviso span')})`);
  ok(await visivel('#sec-pesquisa button:text-is("Fazer vídeo")') && await visivel('#sec-pesquisa .selo-ideia:text-is("Virou carrossel")'), 'virou carrossel e ainda dá pra fazer o vídeo');
  await page.click('#sec-pesquisa button:text-is("Fazer vídeo")'); await page.waitForSelector('#sec-pesquisa button:text-is("Ver o vídeo")');
  ok(await visivel('#sec-pesquisa .selo-ideia:text-is("Em produção")') && await visivel('#sec-pesquisa button:text-is("Ver o carrossel")') && await visivel('#sec-pesquisa button:text-is("Ver o vídeo")'), 'a mesma ideia vira os dois, e fica Em produção até o vídeo existir');
  await page.click('#sec-pesquisa button:text-is("Ver o carrossel")'); await page.waitForSelector('#sala-corpo section:visible .nome-pasta:text-is("Cobrar sem medo")');
  await fecharASala(page); await ate(page.waitForSelector(`${cartao('Cobrar sem medo')} .selo-ideia:text-is("Vídeo")`), 'o cartão do vídeo tem o selo Vídeo'); // it comes with the next reading of the state

  // ---- With a style, it goes on by itself up to the approval; then it is in Prontos
  passo = 'com o estilo aprovado, monta sozinho';
  const { id: estilo } = await chamar('api/estilos-de-carrossel');
  await app.desenhista.esperarOcioso(); await chamar(`api/estilos-de-carrossel/${estilo}/aprovar`);
  await etapaDe('Organizar a semana', 'aprovacao-pacote'); await page.click(`${cartao('Organizar a semana')}:has-text("Aprovar carrossel")`);
  await ate(page.waitForSelector('#sec-postagem .slide-atual img'), 'o cartão leva pros slides');
  await ate(page.waitForFunction(() => { const i = document.querySelector('#sec-postagem .pasta .mini img'); return i?.complete && i.naturalWidth === 1080; }), 'na lista, ele mostra a capa');
  {
    const c = app.carrosseis.ler(await idDe('Organizar a semana')), pasta = app.carrosseis.pasta(await idDe('Organizar a semana')), pedidos = fs.readFileSync(registro, 'utf8').trim().split('\n').map(l => JSON.parse(l).entrada), pedido = m => pedidos.find(p => p.startsWith(`CARROSSEL: ${m}`)) || '';
    ok(c.slides[0].imagem?.fotoId === WEB && c.daWeb[WEB]?.pagina === PAGINA, 'a capa ganhou a imagem da internet, com a página de onde veio');
    ok(/^- s1: \d{3,4} × \d{3,4} px, /m.test(pedido('BUSCAR')) && pedido('ARTE').includes(`./imagens/${WEB}.png`), 'a busca soube o espaço de cada slide e a arte recebeu a imagem pra abrir');
    ok(!fs.existsSync(path.join(pasta, '.caixas')) && fs.readdirSync(path.join(pasta, 'slides')).length === 12 && !Object.keys(app.carrosseis.avisos(await idDe('Organizar a semana'))).includes('s1'), 'medir o espaço não deixou sobras, e a capa saiu sem defeito');
    ok(await visivel('#sec-postagem [data-slide-acao="sem-imagem"]') && await page.getAttribute('#sec-postagem [data-slide-acao="sem-imagem"]', 'aria-pressed') === 'false', 'a tela de hoje abre normalmente com ela');
  }
  await captar('conteudos'); await fecharASala(page);
  passo = 'prontos';
  const id = await idDe('Organizar a semana');
  ok(!(await visivel('#lista [data-acao-lista="historico"]')), 'antes de aprovar, não está em Prontos');
  for (const tipo of ['aprovou', 'postado']) await chamar(`api/videos/${id}/evento`, { tipo });
  await page.click('#lista [data-acao-lista="historico"]:has-text("Prontos (1)")'); await page.waitForSelector('#hist-video .slides-prontos img');
  ok(await visivel('#hist-titulo:text-is("Prontos")') && /6 slides/.test(await page.innerText('#hist-dados')), 'em Prontos ele aparece com os slides');
  const slide = () => page.getAttribute('#hist-video .slides-prontos img', 'src'), capa = await slide();
  await page.click('#hist-video [aria-label="Próximo slide"]'); ok(await slide() !== capa && /2 de 6/.test(await page.innerText('#hist-video')), 'as setas passam os slides');
  await page.waitForTimeout(2000); ok(/2 de 6/.test(await page.innerText('#hist-video')), 'a leitura do estado não volta pro começo');
  for (const [s, nome] of [['[data-acao="salvar-estilo"]', 'guardar o estilo de edição'], ['[data-acao="editar-de-novo"]', 'editar de novo'], ['.sem-video', 'aviso de arquivo sumido']]) ok(!(await page.locator(`#historico ${s}`).count()), `carrossel pronto não tem ${nome}`);
  ok((await page.innerText('#hist-dados .legenda')).includes('Legenda de teste'), 'a legenda está lá');
  { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#hist-dados a.botao[download]')]), zip = fs.readFileSync(await d.path()); ok(d.suggestedFilename().endsWith('.zip') && zip.includes('slide-06.png'), 'Baixar traz os seis slides num arquivo só'); }
  await captar('prontos');
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await captar('erro').catch(() => {}); }
await terminar();
