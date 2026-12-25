// Smoke test of what comes after a video is ready: the history (preview, caption), the saved editing styles (from a video of
// the student and from a link), "Editar de novo" and the video that becomes a carousel. `--capturas=pasta` leaves the pictures of this last one
// there, in the two modes. Fake Claude, renderer and yt-dlp, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { abrir, captura, capturas, clicarNoEstilo, fecharASala, pastaTemporaria, videoDeTeste } from './comum.mjs';
import { criarCarrossel, criarFicha } from '../lib/ficha.mjs';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';

const dados = pastaTemporaria('historico');
process.env.OFC_TEST_MP4 = videoDeTeste(path.join(dados, 'teste.mp4'), 'testsrc2');
process.env.OFC_TEST_CONTEXTO = JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao: 'vertical' }], formatos: ['reels-com-broll', 'reels-de-negocio'], estilosVisuais: [{ id: 'claro', nome: 'Claro', resumo: '', origem: 'maquina' }], preferencias: null });
const { app, page, ok, ate, url, terminar } = await abrir({ dados });
const store = app.caixa.store, escolhas = { versao: 1, caminho: 'formato-pronto', video: 'bruto.mp4', audios: [], formato: { id: 'reels-com-broll', nome: 'Reels com B-roll' }, estiloVisual: { id: 'claro', nome: 'Claro' }, respostas: { musica: 'A do estilo', efeitos: 'Os do estilo', corDestaque: 'A do estilo', corMarca: null, aplicarAjustesFixos: true, cortes: null, broll: null }, resumo: [['Formato', 'Reels com B-roll'], ['Estilo visual', 'Claro']], observacoes: null, imagensEnviadas: [], brollEnviados: [], exportacao: { nome: 'Full HD' } };
// Two finished videos, as the Oficina leaves them.
for (const [n, tema] of [[1, 'Primeiro vídeo'], [2, 'Segundo vídeo']]) {
  const id = `2026-01-0${n}-video`, pasta = store.pasta(id), w = (a, t) => { fs.mkdirSync(path.dirname(path.join(pasta, a)), { recursive: true }); fs.writeFileSync(path.join(pasta, a), t); };
  w('bruto.mp4', 'gravação'); w('edit/resumo.md', 'Tema'); w('edit/plano.md', '# Plano\n- **[gosto]** Legenda 10% maior\n'); w('edit/escolhas.json', JSON.stringify(escolhas)); w('edit/painel-contexto.json', process.env.OFC_TEST_CONTEXTO); w('edit/cores.json', '{"destaque":"#D9822B"}');
  fs.copyFileSync(process.env.OFC_TEST_MP4, path.join(pasta, 'edit/final.mp4')); fs.utimesSync(path.join(pasta, 'edit/final.mp4'), 1767000000 + n, 1767000000 + n);
  const legenda = `Legenda do ${tema.toLowerCase()}`;
  store.salvar({ ...criarFicha({ id, porta: 'bruto', tema, bruto: 'bruto.mp4' }), etapa: 'concluido', edicao: { sessao: 's' },
    postagem: { opcoes: [{ numero: 1, angulo: '', titulo: 'T', legenda, hashtags: ['#a', '#b'], recusada: false }], escolhida: 0, titulo: 'T', legenda, hashtags: ['#a', '#b'], horario: '2099-01-01T18:00:00-03:00', motivoHorario: '' } });
}
await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
const visivel = s => page.locator(s).isVisible(), etapaDe = (parte, etapa) => page.waitForFunction(([p, e]) => window.ESC.ultimoEstado.videos.find(v => v.tema === p)?.etapa === e, [parte, etapa]);
const legendaCopiada = () => page.evaluate(() => navigator.clipboard.readText());
let passo = 'abrir';
try {
  await page.goto(url);
  passo = 'histórico';
  await page.click('#lista [data-acao-lista="historico"]:has-text("Prontos (2)")'); await page.waitForSelector('#hist-lista .item');
  ok(await page.locator('#hist-lista .item img').count() === 2, 'os vídeos prontos aparecem em Prontos, com imagem');
  await page.click('#hist-lista .item >> nth=1');
  await page.waitForSelector('#historico.aberta video');
  ok((await page.textContent('#hist-dados h2')) === 'Primeiro vídeo', 'clicar num vídeo pronto abre ele no histórico');
  await ate(page.waitForFunction(() => document.querySelector('#hist-video video')?.readyState >= 2 && Math.round(document.querySelector('#hist-video video').duration) === 3), 'a prévia do vídeo carrega');
  ok(await page.evaluate(async () => { const v = document.querySelector('#hist-video video'); v.muted = true; v.currentTime = 2; await new Promise(r => v.addEventListener('seeked', r, { once: true })); await v.play(); window.PLAYER = v; return Math.abs(v.currentTime - 2) < 0.5; }), 'dá pra tocar e pular pra qualquer ponto');
  await page.click('#hist-dados [data-acao="copiar"]');
  await ate(page.waitForSelector('#hist-dados button:has-text("Copiada!")'), 'o botão confirma a cópia');
  ok(await legendaCopiada() === 'Legenda do primeiro vídeo\n\n#a #b', 'copiar a legenda de um vídeo concluído: ' + JSON.stringify(await legendaCopiada()));
  await page.waitForTimeout(3500);
  ok(await page.evaluate(() => window.PLAYER.isConnected), 'a tela se atualiza sem reiniciar o vídeo que está tocando');
  await page.click('#hist-lista .item >> nth=0');
  await ate(page.waitForFunction(() => document.querySelector('#hist-dados h2').textContent === 'Segundo vídeo' && !window.PLAYER.isConnected), 'dá pra trocar de vídeo pela lista');
  await page.screenshot({ path: captura('fumaca-historico') });
  await page.keyboard.press('Escape'); ok(!(await visivel('#historico')), 'Esc fecha o histórico');

  passo = 'guardar o estilo de um vídeo';
  await page.click('[data-acao-lista="historico"]'); await page.click('#hist-dados [data-acao="salvar-estilo"]');
  await page.keyboard.press('Escape'); ok(await visivel('#historico') && !(await visivel('#guardar-estilo')), 'desistir de guardar volta pro histórico');
  await page.click('#hist-dados [data-acao="salvar-estilo"]'); await page.fill('#estilo-nome', 'Meu jeito'); await page.keyboard.press('Enter');
  await ate(page.waitForSelector('#hist-dados button:has-text("Atualizar o estilo guardado")'), 'guardar o estilo de um vídeo pronto');
  await page.click('#aviso button');
  await ate(page.waitForSelector('#ver-estilo.aberta #ver-estilo-titulo:text-is("Meu jeito")'), 'o aviso leva até o estilo, na sala Edição');
  ok(!(await visivel('#historico')) && await visivel('#sec-edicao .nome-pasta:text-is("Estilos de vídeo")'), 'o histórico sai da frente');
  ok(/Legenda 10% maior/.test(await page.innerText('#ver-estilo-dados')), 'o estilo traz os ajustes de gosto pedidos no vídeo');
  await page.click('#ver-estilo [data-ve="mudar"]'); await page.fill('#ver-estilo .mudanca textarea', 'Legenda bem grande\nSem música. Nem no final.'); await page.click('#ver-estilo [data-ve="salvar"]');
  await ate(page.waitForSelector('#ver-estilo li:has-text("Sem música")'), 'dá pra mudar as regras do estilo'); ok(/Sem música\. Nem no final\./.test(await page.innerText('#ver-estilo-dados')), 'e a que o aluno escreveu aparece inteira');
  await page.keyboard.press('Escape'); ok(await page.locator('#sec-edicao .estilo').count() === 1 && /Meu jeito/.test(await page.innerText('#sec-edicao .estilo')), 'os dois vídeos com as mesmas escolhas são um cartão só, com o nome que você deu');

  passo = 'estilo de um link';
  await page.fill('#sec-edicao [data-rascunho="estilo-link"]', 'não é link'); await page.click('#sec-edicao [data-novo-estilo] button.forte');
  await ate(page.waitForSelector('#aviso:has-text("link")'), 'texto que não é link recebe aviso');
  process.env.OFC_TEST_YTDLP = 'login';
  await page.fill('#sec-edicao [data-rascunho="estilo-link"]', 'https://www.instagram.com/reel/ABC/'); await page.click('#sec-edicao [data-novo-estilo] button.forte');
  await ate(page.waitForSelector('#sec-edicao .pedido .erro:has-text("login")'), 'vídeo que não dá pra baixar explica o que fazer');
  delete process.env.OFC_TEST_YTDLP;
  await page.click('#sec-edicao [data-pedido="tentar"]');
  await ate(page.waitForSelector('#sec-edicao .estilo:has-text("Cortes secos") img'), 'tentar de novo aprende o estilo do link, que entra na galeria com a imagem da referência');
  await clicarNoEstilo(page, '#sec-edicao .estilo:has-text("Cortes secos")'); await page.waitForSelector('#ver-estilo.aberta');
  ok(/Corte a cada 2 segundos/.test(await page.innerText('#ver-estilo-dados')) && await page.locator('#ver-estilo .cores span').count() === 3 && await page.locator('#ver-estilo-video img').count() === 1 && /instagram\.com\/reel\/ABC/.test(await page.innerText('#ver-estilo-dados')), 'e a janela dele mostra a imagem, as cores, as regras e de onde veio');
  ok(!(await page.locator('#ver-estilo [data-ve="usar"], #ver-estilo [data-ve="todos"]').count()), 'sem gravação esperando, não tem onde usar');
  await page.screenshot({ path: captura('fumaca-estilo') });

  passo = 'usar o estilo num vídeo novo';
  fs.writeFileSync(path.join(store.caixaDir, 'novo.mp4'), 'x'); app.caixa.varrer(); app.caixa.varrer();
  await etapaDe('novo', 'escolhas-edicao'); await page.waitForSelector('#ver-estilo [data-ve="usar"]'); ok(/novo/.test(await page.innerText('#ver-estilo-pe')), 'a gravação chegou com a janela aberta: agora dá pra usar nela'); await clicarNoEstilo(page, '#ver-estilo [data-ve="usar"]'); await etapaDe('novo', 'aprovacao-video');
  { const v = await page.evaluate(() => window.ESC.ultimoEstado.videos.find(x => x.tema === 'novo')), e = JSON.parse(fs.readFileSync(path.join(store.pasta(v.id), 'edit/escolhas.json'), 'utf8'));
    ok(v.estiloUsado?.nome === 'Cortes secos' && /Corte a cada 2 segundos/.test(e.observacoes), 'a edição começa com o formato, o visual e as regras do estilo'); }
  await ate(page.waitForSelector('#sec-edicao h3:has-text("Vídeo editado")'), 'e o vídeo editado espera na sala Edição');

  passo = 'editar de novo: mudar uma coisa';
  await fecharASala(page); await page.click('[data-acao-lista="historico"]'); await page.click('#hist-lista .item:has-text("Primeiro vídeo")');
  await page.click('#hist-dados [data-acao="editar-de-novo"]'); await page.click('#versao-pedir');
  ok(await page.textContent('#versao-aviso') === 'Escreva o que mudar.', 'sem dizer o que mudar, não começa');
  await page.screenshot({ path: captura('fumaca-editar-de-novo') });
  await page.fill('#versao-texto', 'legenda maior'); await page.click('#versao-pedir');
  await etapaDe('Primeiro vídeo (versão 2)', 'aprovacao-video');
  ok(!(await visivel('#historico')) && await visivel('#sec-edicao h3:has-text("Vídeo editado")'), 'a versão nova é editada e espera na sala Edição');
  await page.click('#sec-edicao [data-acao="aprovar"]'); await etapaDe('Primeiro vídeo (versão 2)', 'aprovacao-pacote');
  ok(await page.evaluate(() => window.ESC.ultimoEstado.videos.find(v => v.tema === 'Primeiro vídeo (versão 2)').postagem.legenda) === 'Legenda do primeiro vídeo', 'a legenda que já existia vai junto');
  await fecharASala(page); await page.click('[data-acao-lista="historico"]');
  ok(await page.locator('#hist-lista .item').count() === 3, 'as duas versões ficam no histórico');
  await page.click('#hist-lista .item:has(b:text-is("Primeiro vídeo"))');
  await ate(page.waitForFunction(() => document.querySelector('#hist-video video')?.readyState >= 2), 'a versão antiga continua tocando');
  await page.click('#hist-dados [data-acao="copiar"]'); ok((await legendaCopiada()).startsWith('Legenda do primeiro vídeo'), 'e com a legenda dela');

  passo = 'editar de novo: outro jeito';
  await page.click('#hist-dados [data-acao="editar-de-novo"]'); await page.click('#versao-refazer');
  await etapaDe('Primeiro vídeo (versão 3)', 'escolhas-edicao');
  await ate(page.waitForSelector('#sec-edicao .barra-do-post [data-acao="painel"]'), 'de outro jeito: volta pra gravação e pede formato e estilo');
  await ate(page.waitForFunction(() => document.querySelectorAll('#sec-edicao .lado-detalhe .estilo').length === 2), 'com os estilos ali mesmo');
  await page.screenshot({ path: captura('fumaca-escolher') });
  await page.click('#sec-edicao [data-pasta="estilos"]'); await clicarNoEstilo(page, '#sec-edicao .estilo:has-text("Cortes secos")');
  page.once('dialog', d => d.accept()); await page.click('#ver-estilo [data-ve="excluir"]');
  await ate(page.waitForSelector('#ver-estilo-pe .erro:has-text("está sendo editado com esse estilo")'), 'não deixa excluir um estilo que está em uso');
  // ---- a video that becomes a carousel ----
  passo = 'fazer carrossel de um vídeo';
  app.carrosseis.renderizar = renderFalso(); await page.keyboard.press('Escape'); await fecharASala(page);
  const J = '#pedir-carrossel', H = '#hist-dados', fotografar = capturas(page, 'fumaca-historico'), captar = async nome => { await page.evaluate(() => { document.querySelector('#aviso').hidden = true; }); await fotografar(nome); }, fechada = () => page.waitForSelector(J, { state: 'hidden' }), falas = { 'Vídeo falado': 'Eu perdia a segunda inteira arrumando a agenda. Aí comecei a separar vinte minutos no domingo.', 'Outro falado': 'Cobrar bem começa por dizer o preço primeiro.' };
  const guardar = (tema, etapa, mais = {}) => { // one more in Prontos, `dias` after the others
    const id = tema.normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase(), edit = path.join(store.pasta(id), 'edit'); fs.mkdirSync(edit, { recursive: true });
    if (!mais.tipo) fs.copyFileSync(process.env.OFC_TEST_MP4, path.join(edit, 'final.mp4')); if (falas[tema]) fs.writeFileSync(path.join(edit, 'transcricao.md'), falas[tema]);
    store.salvar({ ...(mais.tipo ? criarCarrossel({ id, tema }) : criarFicha({ id, porta: 'bruto', tema, bruto: 'bruto.mp4' })), etapa, ...mais }); return id;
  };
  // The engine leaves the MP4 there before it checks it: it is only ready when the export ends.
  { const id = guardar('Vídeo no forno', 'exportando'), S = '#aviso:has-text("“Vídeo no forno” ficou pronto")'; await page.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.exportadoEm, id); await page.waitForTimeout(1700); ok(!(await page.locator(S).count()), 'o MP4 já está lá, mas a exportação não acabou: ainda não avisa'); store.salvar({ ...store.carregar(id), etapa: 'concluido' }); await ate(page.waitForSelector(S, { timeout: 5000 }), 'acabou, e aí sim o aviso aparece'); }
  const falado = guardar('Vídeo falado', 'concluido'), outro = guardar('Outro falado', 'concluido'), mudo = guardar('Vídeo mudo', 'concluido'), saindo = guardar('Vídeo saindo', 'exportando'), slides = guardar('Carrossel pronto', 'concluido', { tipo: 'carrossel' });
  await page.waitForFunction(id => window.ESC.ultimoEstado.videos.some(v => v.id === id), slides); await page.click('[data-acao-lista="historico"]');
  const ver = async id => { await page.click(`#hist-lista [data-ver="${id}"]`); await page.waitForSelector(`${H} [data-id="${id}"]`, { state: 'attached' }); }, botao = `${H} button:text-is("Fazer carrossel")`;
  const abrirDo = async id => { await ver(id); await page.click(botao); await page.waitForSelector(`${J}.aberta`); };
  await ver(mudo); ok(await page.isDisabled(botao) && (await page.innerText(H)).includes('Não achei a fala deste vídeo.'), 'vídeo sem fala guardada: "Fazer carrossel" fica desligado, com o motivo'); await captar('prontos-botao-desligado');
  await ver(saindo); ok(await page.isDisabled(botao) && (await page.innerText(H)).includes('Espere a exportação deste vídeo terminar.'), 'exportando: desligado, e diz pra esperar'); store.salvar({ ...store.carregar(saindo), etapa: 'concluido' }); // before anything wakes the room up
  await ver(slides); ok(!(await page.locator(botao).count()), 'um carrossel em Prontos não tem o botão');
  await ver(falado); ok(await page.isEnabled(botao) && !/Não achei a fala|Espere a exportação/.test(await page.innerText(H)), 'vídeo com fala: ligado, sem recado'); await captar('prontos-botao-ligado');
  await page.focus(botao); await page.keyboard.press('Enter'); await page.waitForSelector(`${J}.aberta`);
  ok((await page.innerText(`${J} #nc-do-video`)).includes('Vídeo falado') && !(await visivel('#nc-tema')) && !(await visivel('#nc-texto')), 'a janela mostra o nome do vídeo no lugar do tema, e ele não é um campo');
  ok(/Qual parte ou assunto do vídeo\?/.test(await page.innerText(`${J} #nc-do-video`)) && /Opcional/.test(await page.innerText(`${J} #nc-do-video`)) && /vazio.*o Roteiro escolhe a ideia mais forte/i.test(await page.innerText('#nc-sem-assunto')), 'pergunta a parte do vídeo, diz que é opcional e o que acontece sem ela');
  ok(await visivel('#nc-visuais') && await visivel('#nc-objetivos') && await visivel('#nc-chamadas'), 'e tem o visual, o objetivo e a chamada'); await captar('janela-do-video');
  // What was written for one video stays with it.
  await page.fill('#nc-assunto', 'só a parte do domingo'); await page.click('[data-chamada="direct"]'); await page.fill('#nc-entrega', 'a agenda pronta'); await page.keyboard.press('Escape'); await fechada(); ok(await visivel('#historico'), 'Esc fecha só a janela: Prontos continua'); await ate(page.waitForFunction(() => document.activeElement?.textContent === 'Fazer carrossel', null, { timeout: 4000 }), 'e o foco volta pro botão');
  await abrirDo(outro); ok(await page.inputValue('#nc-assunto') === '' && await page.inputValue('#nc-entrega') === '' && !(await page.isChecked('[data-chamada="direct"]')) && (await page.innerText('#nc-do-video')).includes('Outro falado'), 'o que foi digitado pra um vídeo não aparece em outro'); await page.keyboard.press('Escape'); await fechada();
  await page.keyboard.press('Escape'); await page.click('#novo-carrossel'); await page.waitForSelector(`${J}.aberta`); ok(await visivel('#nc-tema') && !(await visivel('#nc-do-video')) && await page.inputValue('#nc-tema') === '', 'nem no carrossel novo, que continua com o tema'); await page.keyboard.press('Escape'); await fechada();
  { let versao = null; const rota = async x => { try { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, versao: versao || j.versao } }); } catch { await x.abort().catch(() => {}); } }; await page.route('**/api/estado', rota); await page.waitForTimeout(1700); await page.waitForSelector('#aviso', { state: 'hidden', timeout: 12_000 }); /* one notice at a time */ await page.evaluate(() => { window.__minha = true; }); versao = 'outra';
    await ate(page.waitForSelector('#aviso:has-text("A Oficina foi atualizada")', { timeout: 6000 }), 'a Oficina atualizada com a página aberta: a parte do vídeo escrita numa janela fechada segura a recarga'); ok(await page.evaluate(() => window.__minha === true), 'e a página continua'); versao = null; await page.unroute('**/api/estado', rota); }
  await page.click('[data-acao-lista="historico"]'); await abrirDo(falado); ok(await page.inputValue('#nc-assunto') === 'só a parte do domingo' && await page.inputValue('#nc-entrega') === 'a agenda pronta' && await page.isChecked('[data-chamada="direct"]'), 'de volta ao primeiro, está tudo lá');
  await page.click(`${J} label:has([data-visual="tweet"])`); await page.click(`${J} [data-sem-foto]`);
  await page.route('**/api/carrosseis', x => x.fulfill({ status: 409, json: { erro: 'Espere a exportação deste vídeo terminar.' } })); await page.click('#nc-criar'); await ate(page.waitForSelector('#nc-erro:has-text("Espere a exportação")'), 'recusou: o motivo aparece na janela'); ok(await page.inputValue('#nc-assunto') === 'só a parte do domingo', 'e o que foi escrito fica'); await page.unroute('**/api/carrosseis');
  await page.click('#nc-criar'); await fechada(); await page.click('#aviso button:text-is("Ver o carrossel")'); await ate(page.waitForSelector('#sala.aberta', { state: 'visible' }), 'criado, o aviso leva até o carrossel'); ok(!(await visivel('#historico')), 'e Prontos sai da frente'); await fecharASala(page); await page.click('[data-acao-lista="historico"]');
  const feitos = () => page.evaluate(id => window.ESC.ultimoEstado.videos.filter(v => v.videoId === id).map(v => v.id), falado); await page.waitForFunction(id => window.ESC.ultimoEstado.videos.some(v => v.videoId === id), falado); const [um] = await feitos(), c = app.carrosseis.ler(um);
  ok(c.assunto === 'só a parte do domingo' && c.visual === 'tweet' && c.chamada.para === 'direct' && c.chamada.entrega === 'a agenda pronta', 'o carrossel nasce com a parte do vídeo, o visual e a chamada'); ok(/arrumando a agenda/.test(fs.readFileSync(path.join(store.pasta(um), 'carrossel', 'origem.txt'), 'utf8')), 'e com a fala dele');
  await abrirDo(falado); ok(await page.inputValue('#nc-assunto') === '', 'criado, a janela do vídeo volta vazia'); await page.click('#nc-criar'); await fechada(); await page.waitForFunction(id => window.ESC.ultimoEstado.videos.filter(v => v.videoId === id).length === 2, falado); ok(true, 'o mesmo vídeo vira dois carrosséis, o segundo sem dizer a parte');
  await page.waitForFunction(id => { const l = window.ESC.ultimoEstado.videos.filter(v => v.videoId === id); return l.length === 2 && l.every(v => v.etapa === 'aprovacao-pacote'); }, falado, { timeout: 60_000 }); ok(true, 'e os dois chegam na aprovação');
  // ---- a low window and a narrow one ----
  for (const [w, h, nome] of [[1440, 900, ''], [1366, 650, 'baixa'], [390, 780, 'estreita']]) { await page.setViewportSize({ width: w, height: h }); await page.waitForSelector('#aviso', { state: 'hidden', timeout: 12_000 }); /* a notice takes some of the window for its 7 s */ await abrirDo(falado); const r = await page.evaluate(() => { const c = document.querySelector('#pedir-carrossel .caixa'), pe = c.querySelector(':scope > .acoes').getBoundingClientRect(), a = document.querySelector('#nc-assunto').getBoundingClientRect(); return { cabe: c.scrollWidth <= c.clientWidth, campo: a.bottom <= pe.top + 1, botao: pe.bottom <= innerHeight }; }); ok(r.cabe && r.botao && (w < 500 || r.campo), `${w}x${h}: nada passa da largura, e o campo do vídeo e o botão estão à vista (${JSON.stringify(r)})`); if (nome) await captar(`janela-do-video-${nome}`); else { await page.click('[data-chamada="comentar"]'); await page.locator(`${J} .caixa`).evaluate(c => { c.scrollTop = 0; }); const s = await page.evaluate(() => Math.round(document.querySelector('#pedir-carrossel .caixa > .acoes').getBoundingClientRect().top - document.querySelector('#nc-entrega').getBoundingClientRect().bottom)); ok(s >= 0, `${w}x${h}: “O que a pessoa recebe?” aparece inteiro, sem rolar (${s})`); } await page.keyboard.press('Escape'); await fechada(); }
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await page.screenshot({ path: captura('fumaca-historico-erro') }).catch(() => {}); }
await terminar();
