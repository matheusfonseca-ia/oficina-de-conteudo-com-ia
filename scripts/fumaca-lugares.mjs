// Smoke test of where everything went: each room opens its own window and every action the old tabs had is there and works; the
// column is only the way in. The fichas are written on the disk, one for each action, so nothing waits for a whole edit. Fake
// Claude, Post for Me and renderer, temp data folder, real Chrome/Edge. Independent pages run side by side.
import fs from 'node:fs';
import path from 'node:path';
import { criarCarrossel, criarFicha } from '../lib/ficha.mjs';
import { salaDoVideo } from '../lib/esperando.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { escreverPNG } from '../lib/png.mjs';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { PERFIL } from '../tests/fixtures/perfil.mjs';
import { CHAVE_PFM, iniciarPostForMeFalso } from '../tests/fixtures/postforme-falso.mjs';
import { abrir, abrirNaSala, captura, estiloPronto, fecharASala, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('lugares'), pfm = await iniciarPostForMeFalso({ modo: 'processando' });
const contexto = JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao: 'vertical' }], formatos: ['reels-com-broll', 'reels-de-negocio'], estilosVisuais: [{ id: 'claro', nome: 'Claro', resumo: '', origem: 'maquina' }], preferencias: null });
const MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_CONTEXTO: contexto, OFC_POSTFORME_URL: pfm.base, OFC_TEST_PAINEL_MS: '60000' });
const { app, page: primeira, novaPagina, ok, ate, url, terminar } = await abrir({ dados });
await primeira.context().grantPermissions(['clipboard-read', 'clipboard-write']);
salvarPerfil(path.join(dados, 'cerebro'), { ...PERFIL, referencias: { ...PERFIL.referencias, edicao: ['https://www.instagram.com/reel/SUGESTAO/'] } });
const imagem = path.join(dados, 'imagem.png'); fs.writeFileSync(imagem, escreverPNG(400, 500, () => [40, 90, 120]));
const store = app.caixa.store, captar = (p, nome) => p.screenshot({ path: captura(`fumaca-lugares-${nome}`) });

// ---- one ficha for each action ----
const escolhas = { versao: 1, caminho: 'formato-pronto', video: 'bruto.mp4', audios: [], formato: { id: 'reels-com-broll', nome: 'Reels com B-roll' }, estiloVisual: { id: 'claro', nome: 'Claro' }, respostas: { musica: 'A do estilo', efeitos: 'Os do estilo', corDestaque: 'A do estilo', corMarca: null, aplicarAjustesFixos: true, cortes: null, broll: null }, resumo: [['Formato', 'Reels com B-roll'], ['Estilo visual', 'Claro']], observacoes: null, imagensEnviadas: [], brollEnviados: [], exportacao: { nome: 'Full HD' } };
const roteiro = { titulo: 'Três erros', gancho: 'Você ainda erra nisso?', desenvolvimento: ['Primeiro erro', 'Segundo erro'], cta: 'Comenta EU', duracaoSegundos: 40 };
const referencias = [{ titulo: 'Referência A', url: 'https://example.com/a', criador: '@a', porQueFuncionou: 'Gancho forte' }, { titulo: 'Referência B', url: 'https://example.com/b', criador: '@b', porQueFuncionou: 'História' }];
const opcao = (numero, legenda) => ({ numero, angulo: 'Direto', titulo: 'T', legenda, hashtags: ['#a'], recusada: false });
const postagem = { opcoes: [opcao(1, 'Legenda um'), opcao(2, 'Legenda dois')], escolhida: 0, titulo: 'T', legenda: 'Legenda um', hashtags: ['#a'], horario: '2099-01-01T18:00:00-03:00', motivoHorario: 'fim de tarde' };
const conta = (status, mais = {}) => ({ plataforma: 'youtube', usuario: 'Teste', status, postId: 'sp_99', idNaRede: null, link: null, erro: null, ...mais });
const publicacao = (contas, mais = {}) => ({ pedido: { contas: [], quando: '2099-01-01T21:00:00.000Z' }, tentativas: 1, postIds: ['sp_99'], contas, pendentes: [], publicadoEm: null, erro: null, ...mais });
const falha = (sala, mensagem = 'Deu errado de propósito.') => ({ sala, mensagem, em: Date.now() });
const leitura = (marco, mais = {}) => ({ marco, em: new Date().toISOString(), numeros: { total: { visualizacoes: 1200 } }, resumo: 'Foi bem.', funcionou: ['Gancho'], melhorar: ['Final'], nota: 4, links: {}, ...mais });
const FEITO = ['postagem', 'aprovacao-pacote', 'pronto-pra-postar', 'publicando', 'agendado', 'aguardando-numeros', 'analise', 'concluido'];
let n = 0;
function por(tema, etapa, mais = {}, { previa = false, escolhido = false } = {}) {
  const id = tema.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-'), agora = Date.now() - 1e6 + 1000 * ++n;
  const f = mais.tipo === 'carrossel' ? criarCarrossel({ id, tema, agora }) : criarFicha({ id, porta: 'ideia', tema, agora }), edit = path.join(store.pasta(id), 'edit');
  fs.mkdirSync(edit, { recursive: true }); fs.writeFileSync(path.join(store.pasta(id), 'bruto.mp4'), 'gravação'); fs.writeFileSync(path.join(edit, 'painel-contexto.json'), contexto);
  if (previa) fs.copyFileSync(MP4, path.join(edit, 'previa.mp4'));
  if (FEITO.includes(etapa) && !mais.tipo) { fs.copyFileSync(MP4, path.join(edit, 'final.mp4')); fs.writeFileSync(path.join(edit, 'escolhas.json'), JSON.stringify(escolhas)); fs.writeFileSync(path.join(edit, 'resumo.md'), 'Tema'); }
  if (escolhido) fs.writeFileSync(path.join(edit, 'escolhas.json'), JSON.stringify(escolhas));
  f.historico.push({ em: agora, etapa, nota: 'posta aqui pelo teste' });
  store.salvar({ ...f, bruto: 'bruto.mp4', etapa, ...mais }); return id;
}
const V = {
  referencia: por('Escolher referência', 'escolha-referencia', { pesquisa: { referencias } }), semReferencia: por('Seguir sem referência', 'escolha-referencia', { pesquisa: { referencias } }),
  outras: por('Buscar outras referências', 'escolha-referencia', { pesquisa: { referencias } }), semPesquisa: por('Pesquisa que falhou', 'pesquisa', { erro: falha('pesquisa') }), pesquisaDeNovo: por('Pesquisa de novo', 'pesquisa', { erro: falha('pesquisa') }),
  longo: por('Roteiro comprido pra ler', 'aprovacao-roteiro', { roteiro: { ...roteiro, desenvolvimento: [...Array.from({ length: 9 }, (_, i) => `Bloco ${i + 1}: ${'explica com calma o que a pessoa faz de errado e mostra o jeito certo, com um exemplo do dia a dia. '.repeat(2)}`), 'Último bloco do roteiro'] } }),
  aprovar: por('Roteiro pra aprovar', 'aprovacao-roteiro', { roteiro }), estilo: por('Roteiro que vira estilo', 'aprovacao-roteiro', { roteiro }), ajuste: por('Roteiro com ajuste', 'aprovacao-roteiro', { roteiro }), gravar: por('Esperando gravar', 'aguardando-gravacao', { roteiro }),
  painel: por('Escolher na hora', 'escolhas-edicao'), mesmas: por('As mesmas do último', 'escolhas-edicao'), todosA: por('Em todos A', 'escolhas-edicao'), todosB: por('Em todos B', 'escolhas-edicao'),
  previa: por('Editado com prévia', 'aprovacao-video', {}, { previa: true }), semPrevia: por('Editado sem prévia', 'aprovacao-video'), cancelar: por('Editado pra cancelar', 'aprovacao-video', {}, { previa: true }), quebrou: por('Edição que falhou', 'editando', { erro: falha('edicao') }),
  direto: por('Vai direto pra Prontos', 'aprovacao-video', { pular: ['postagem', 'analise'] }, { previa: true, escolhido: true }), roteiroQuebrou: por('Roteiro que falhou', 'roteiro', { erro: falha('roteiro') }),
  slidesQuebrados: por('Slides que falharam', 'montando-carrossel', { tipo: 'carrossel', bruto: null, postagem, erro: falha('edicao') }),
  slides: por('Carrossel sem estilo', 'esperando-estilo', { tipo: 'carrossel', bruto: null }),
  legenda: por('Post pra aprovar', 'aprovacao-pacote', { postagem }), envio: por('Envio que falhou', 'publicando', { postagem, erro: falha('postagem'), publicacao: publicacao({ spc_yt: conta('enviando', { postId: null }) }, { postIds: [] }) }),
  longa: por('Legenda comprida pra aprovar', 'aprovacao-pacote', { postagem: { ...postagem, opcoes: [opcao(1, 'Uma linha da legenda que conta a história inteira.\n\n'.repeat(14)), opcao(2, 'Legenda dois')] } }), paraPostar: por('Falta só postar', 'pronto-pra-postar', { postagem }), fica: por('Fica na Pesquisa', 'escolha-referencia', { pesquisa: { referencias } }),
  dupla: por('Dois cliques', 'aprovacao-pacote', { postagem }), duplaLenta: por('Dois cliques com calma', 'aprovacao-pacote', { postagem }), teclado: por('Enter segurado', 'aprovacao-pacote', { postagem }), semPressa: por('Dois cliques na prévia', 'aprovacao-video', {}, { previa: true }),
  publicar: por('Post pra publicar', 'aprovacao-pacote', { postagem }), agendado: por('Post agendado', 'agendado', { postagem, publicacao: publicacao({ spc_yt: conta('esperando') }) }),
  redeA: por('Rede que falhou', 'aguardando-numeros', { postagem, analise: { proxima: null, leituras: [] }, publicacao: publicacao({ spc_yt: conta('falhou', { erro: 'Vídeo curto' }), spc_ig: conta('publicado', { plataforma: 'instagram', link: 'https://example.com/ig' }) }, { publicadoEm: new Date().toISOString() }) }),
  redeB: por('Outra rede que falhou', 'aguardando-numeros', { postagem, analise: { proxima: null, leituras: [] }, publicacao: publicacao({ spc_yt: conta('falhou'), spc_ig: conta('publicado', { plataforma: 'instagram' }) }, { publicadoEm: new Date().toISOString() }) }),
  numeros: por('Post com relatório', 'concluido', { postagem, analise: { proxima: null, leituras: [leitura('48h'), leitura('7d', { aprendizado: 'Comece com um número.', decisao: null })] } }),
  leitura: por('Leitura que falhou', 'analise', { postagem, erro: falha('analise'), analise: { proxima: '7d', leituras: [] } }),
  pronto: por('Vídeo pronto', 'concluido', { postagem }),
};
for (let i = 0; i < 3; i++) por(`Pular a postagem ${['pesquisa', 'roteiro', 'edição'][i]}`, ['escolha-referencia', 'aguardando-gravacao', 'escolhas-edicao'][i], { pesquisa: { referencias }, roteiro });
fs.writeFileSync(path.join(dados, 'ultimas-escolhas.json'), JSON.stringify({ escolhas, orientacao: 'vertical', resumo: 'Reels com B-roll + Claro', salvoEm: new Date().toISOString(), videoId: 'x' }));
{ const pasta = path.join(dados, 'cerebro', 'resumos'); fs.mkdirSync(pasta, { recursive: true }); fs.writeFileSync(path.join(pasta, '2026-12-14.md'), '# Resumo da semana de 14/12\n\nGanchos com número foram melhor.'); fs.writeFileSync(path.join(pasta, 'ultimo.json'), '{"semana":"2026-12-14"}'); }
// Ideas, scripts and requests that wait without being a video.
const banco = app.pesquisador.banco, pastaId = banco.pastas()[0].id;
banco.entregar(banco.criarPedido({ tipo: 'ideias', pastaId, texto: 'x' }).id, [{ pastaId, titulo: 'Ideia nova da pasta', abertura: 'a', porQueDeuCerto: 'b', porQueServe: 'c', referencia: null }]);
banco.mudarPedido(banco.criarPedido({ tipo: 'ideias', pastaId: null, texto: 'pesquisa quebrada' }).id, { estado: 'erro', erro: 'A internet caiu.' });
banco.mudarPedido(banco.criarPedido({ tipo: 'ideias', pastaId: null, texto: 'essa não quero mais' }).id, { estado: 'erro', erro: 'A internet caiu.' });
{ const p = app.estilista.banco.criarPedido({ link: 'https://www.instagram.com/reel/XYZ/', nome: 'Estilo quebrado' }); app.estilista.banco.mudarPedido(p.id, { estado: 'erro', erro: 'Não deu pra baixar.' }); }
// A folder of its own, for the ideas side by side: three already seen, one of them with a mistake from before it became a carousel.
const { id: autoridade } = banco.salvarPastas([...banco.pastas(), { nome: 'Autoridade' }])[1], daAutoridade = titulo => ({ pastaId: autoridade, titulo, abertura: 'Você ainda faz isso?', porQueDeuCerto: 'Fala de um erro que todo mundo comete.', porQueServe: 'O seu público vive isso.', referencia: null, vista: true });
{ const [a, b, c] = banco.entregar(banco.criarPedido({ tipo: 'ideias', pastaId: autoridade, texto: 'x' }).id, ['Primeira do lado', 'Segunda do lado', 'Virou carrossel com erro'].map(daAutoridade)); void a; void b;
  banco.mudarIdeia(c.id, { status: 'aprovada', destinos: { video: null, carrossel: 'x' }, erro: { trabalho: 'roteiro', mensagem: 'O roteiro não saiu.' } }); }
const render = renderFalso(); app.carrosseis.renderizar = app.desenhista.runners.renderizar = render;
const previaDeVerdade = app.orquestrador.runners.previa; let quebrar = true;
app.orquestrador.runners.previa = a => { if (quebrar && a.pastaVideo.endsWith(V.semPrevia)) throw new Error('sem prévia, de propósito'); return previaDeVerdade(a); };

// ---- what the checks share ----
const nota = async (id, texto) => { for (let i = 0; i < 150; i++) { if (store.carregar(id)?.historico.some(h => h.nota === texto)) return; await new Promise(r => setTimeout(r, 100)); } throw new Error(`"${texto}" não aconteceu em ${id}`); };
const chamar = async (caminho, corpo = {}) => { const r = await fetch(url + caminho, { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(corpo) }), b = await r.json(); if (!r.ok) throw new Error(b.erro); return b; };
const etapaNaTela = (p, id, ...etapas) => p.waitForFunction(([i, e]) => e.includes(window.ESC.ultimoEstado?.videos.find(v => v.id === i)?.etapa), [id, etapas], { timeout: 30_000 });
const acao = (sala, nome) => `#sec-${sala} [data-acao="${nome}"]`, visivel = (p, s) => p.locator(s).first().isVisible();
// Opens the item in its room and clicks: the button exists there. `fez` says that it worked.
async function clicar(p, sala, id, nome, fez, antes = null) { await abrirNaSala(p, sala, id); await antes?.(); await p.click(acao(sala, nome)); await ate(fez(), `${nome}: ${sala}`); }
// One notice at a time, and here the other pages make theirs: this one is clicked as soon as it shows up. Asked for before the action.
const noAviso = (p, texto) => p.evaluate(t => { window.__clicou = new Promise(ok => { const el = document.querySelector('#aviso'), o = new MutationObserver(() => { if (el.hidden || !el.textContent.includes(t)) return; o.disconnect(); el.querySelector('button').click(); ok(true); }); o.observe(el, { attributes: true, childList: true }); }); }, texto);
const aceitar = p => p.once('dialog', d => d.accept());
// Where the focus is, for who only has the keyboard.
const foco = (p, s) => p.waitForFunction(x => !!document.activeElement?.matches(x) && document.activeElement.checkVisibility(), s, { timeout: 4000 });
const aberta = p => p.evaluate(() => document.querySelector('#sala.aberta')?.dataset.sala || null);

async function pesquisa(p) {
  await clicar(p, 'pesquisa', V.referencia, 'referencia', () => nota(V.referencia, 'referência escolhida'));
  await ate(p.waitForSelector('#sec-pesquisa :text("Foi pro Roteiro")'), 'escolhida a referência, a janela continua na Pesquisa e diz pra onde o vídeo foi');
  await clicar(p, 'pesquisa', V.semReferencia, 'sem-referencia', () => nota(V.semReferencia, 'sem referência'));
  await clicar(p, 'pesquisa', V.outras, 'revisar', () => nota(V.outras, 'revisar'), () => p.fill('#sec-pesquisa [data-campo="revisao"]', 'mais humor'));
  await clicar(p, 'pesquisa', V.semPesquisa, 'pular-pesquisa', () => nota(V.semPesquisa, 'sala pulada'), async () => ok(await visivel(p, '#sec-pesquisa .erro:has-text("de propósito")'), 'o erro aparece com o motivo'));
  await clicar(p, 'pesquisa', V.pesquisaDeNovo, 'tentar', () => nota(V.pesquisaDeNovo, 'tentar de novo'));
  await clicar(p, 'pesquisa', 'pular-a-postagem-pesquisa', 'pular-postagem', async () => { for (let i = 0; i < 100 && !store.carregar('pular-a-postagem-pesquisa').pular.includes('postagem'); i++) await p.waitForTimeout(50); if (!store.carregar('pular-a-postagem-pesquisa').pular.includes('postagem')) throw 0; });
  // The column takes to what waits without being a video.
  await fecharASala(p); await p.click('#lista [data-chave="ideias"]'); ok(await visivel(p, '#sec-pesquisa .ideia:has-text("Ideia nova da pasta")'), 'ideia nova na coluna abre a pasta dela');
  await fecharASala(p); await p.click('#lista [data-chave="erro-pesquisa"]'); ok(await visivel(p, '#sec-pesquisa .pedido .erro:has-text("internet caiu")'), 'pesquisa que falhou abre onde dá pra tentar de novo'); await captar(p, 'pesquisa');
  // The idea bank: folders, connection, requests, one idea.
  await p.click('#sec-pesquisa .pedido:has-text("não quero mais") [data-pedido="dispensar"]'); await ate(p.waitForFunction(() => !/não quero mais/.test(document.querySelector('#sec-pesquisa').innerText)), 'data-pedido dispensar: pesquisa');
  await p.click('#sec-pesquisa .pedido:has-text("pesquisa quebrada") [data-pedido="tentar"]'); await ate(p.waitForFunction(() => !document.querySelector('#sec-pesquisa .pedido .erro')), 'data-pedido tentar: pesquisa');
  await p.click('#sec-pesquisa [data-editar-pastas]'); await ate(p.waitForSelector('#cerebro.aberta #pastas-form:not([hidden])'), 'data-editar-pastas: pesquisa'); await p.keyboard.press('Escape');
  await p.click('#sec-pesquisa [data-ligar="apify"]'); await ate(p.waitForSelector('#cerebro.aberta #conexoes:not([hidden])'), 'data-ligar: pesquisa'); await p.keyboard.press('Escape'); ok(await aberta(p) === 'pesquisa', 'e fechar o chefe volta pra sala');
  const id = banco.ler().ideias.find(i => i.titulo === 'Ideia nova da pasta').id; banco.mudarIdeia(id, { erro: { trabalho: 'roteiro', mensagem: 'O roteiro não saiu.' } });
  await fecharASala(p); await p.click('#lista [data-chave="erro-ideias"]'); ok(await visivel(p, `#sec-pesquisa .ideia[data-id="${id}"] .erro`), 'ideia que deu errado abre nela'); await p.click('#sec-pesquisa [data-ideia="de-novo"]'); await ate(p.waitForSelector('#leitura.aberta, #aviso:has-text("está pronto")'), 'data-ideia de-novo: pesquisa'); await p.keyboard.press('Escape');
  await abrirNaSala(p, 'pesquisa', `pasta:${pastaId}`);
  const cartao = `#sec-pesquisa .ideia[data-id="${id}"]`; await ate(p.waitForSelector(cartao), 'a ideia está na grade da pasta'); await p.click(`${cartao} [data-ideia="modificar"]`); await p.click(`${cartao} [data-ideia="cancelar-mudanca"]`); await p.click(`${cartao} [data-ideia="modificar"]`);
  await p.fill(`#sec-pesquisa [data-rascunho="modificar-${id}"]`, 'mais curta'); await p.click('#sec-pesquisa [data-ideia="mandar-mudanca"]'); await ate(p.waitForSelector('#sec-pesquisa .ideia:has-text("Ideia refeita")'), 'data-ideia modificar, cancelar e mandar: pesquisa');
  await p.click(`${cartao} [data-ideia="aprovar"]`); await p.click(`${cartao} [data-ideia="video"]`); await ate(p.waitForSelector('#sec-roteiro .nome-pasta:has-text("Ideia refeita")', { state: 'visible' }), 'data-ideia video ("Ver o vídeo"): abre a sala dele'); await abrirNaSala(p, 'pesquisa');
  // The keyboard follows: into a folder, back to the same one, and from a room to another by the shortcut.
  const daPasta = `#sec-pesquisa [data-pasta="pasta:${pastaId}"]`; await p.focus(daPasta); await p.keyboard.press('Enter'); await ate(foco(p, `${daPasta}.aqui`), 'abrir uma pasta pelo teclado mantém o foco nela, na lista');
  await p.setViewportSize({ width: 800, height: 700 }); await p.click('#sec-pesquisa .voltar'); await p.focus(daPasta); await p.keyboard.press('Enter'); await ate(foco(p, '#sec-pesquisa .voltar'), 'na janela estreita, abrir uma pasta pelo teclado põe o foco no Voltar');
  await p.keyboard.press('Enter'); await ate(foco(p, daPasta), 'e voltar devolve o foco pra pasta'); await p.setViewportSize({ width: 1440, height: 900 }); await p.click('#sala-topo [data-sala="analise"]'); await ate(foco(p, '#sala *'), 'trocar de sala pelo atalho mantém o foco dentro da janela');
  // "Tenho uma ideia": straight to a video, only the column changes; with the search, the Pesquisa opens.
  await fecharASala(p); await p.click('#tenho-ideia'); await p.fill('#ideia-tema', 'Ideia que já é vídeo'); await p.check('#ideia-pular'); await p.click('#ideia-enviar'); await ate(p.waitForSelector('#lista .linha:has-text("Ideia que já é vídeo")'), 'Tenho uma ideia, sem pesquisa: aparece na coluna'); ok(await aberta(p) === null, 'e nenhuma janela abre sozinha');
  await p.click('#tenho-ideia'); await p.fill('#ideia-tema', 'cobrar melhor'); await p.uncheck('#ideia-pular'); await p.click('#ideia-enviar'); await ate(p.waitForSelector('#sec-pesquisa .nova-pesquisa', { state: 'visible' }), 'Tenho uma ideia, com pesquisa: abre a Pesquisa');
}
async function escritorio(p) {
  // The button of a badge does its own thing and does not open the room.
  await p.route('**/api/estado', async x => { const j = await (await x.fetch()).json(); j.checagem.ok = false; await x.fulfill({ json: j }); });
  const conferir = p.waitForRequest('**/api/checagem'); await p.click('.badge[data-sala="edicao"] [data-acao="checar"]'); await ate(conferir, 'checar: placa da Edição'); ok(await aberta(p) === null, 'e não abre a sala'); await p.unrouteAll({ behavior: 'wait' });
  // Typed text, the layers and the ways in and out of the window.
  await abrirNaSala(p, 'roteiro', V.ajuste); await p.click(acao('roteiro', 'ler')); await p.waitForSelector('#leitura.aberta'); ok((await p.innerText('#leitura-texto')).includes('Você ainda erra nisso?'), 'ler: roteiro');
  await p.keyboard.press('2'); await p.keyboard.press('3'); ok(await aberta(p) === 'roteiro', 'com outra janela por cima, as teclas 1 a 5 não trocam de sala');
  await p.keyboard.press('Escape'); ok(!(await visivel(p, '#leitura')) && await aberta(p) === 'roteiro', 'o Esc fecha só a leitura');
  const campo = '#sec-roteiro [data-campo="revisao"]'; await p.click(campo); await p.keyboard.type('mais curto, 3 frases'); await p.waitForTimeout(1800);
  ok(await p.inputValue(campo) === 'mais curto, 3 frases' && await aberta(p) === 'roteiro', 'digitar um número não troca de sala, e a leitura do estado não apaga o texto');
  await p.keyboard.press('Escape'); ok(await aberta(p) === null, 'o Esc seguinte fecha a sala'); await ate(p.waitForFunction(() => window.ESC.focada() === null), 'e a câmera volta pra visão geral');
  await abrirNaSala(p, 'roteiro', V.ajuste); ok(await p.inputValue(campo) === 'mais curto, 3 frases', 'texto digitado sobrevive a fechar e reabrir');
  await p.mouse.move(700, 450); { const c = await p.locator(campo).boundingBox(); await p.mouse.move(c.x + 20, c.y + 10); await p.mouse.down(); await p.mouse.move(8, 450); await p.mouse.up(); } ok(await aberta(p) === 'roteiro', 'selecionar texto e soltar o mouse fora não fecha a janela');
  await p.click(acao('roteiro', 'revisar')); await ate(nota(V.ajuste, 'revisar'), 'revisar: roteiro');
  await p.waitForTimeout(600); await p.mouse.click(8, 450); ok(await aberta(p) === null, 'clicar fora fecha');
  await p.waitForTimeout(900); { const [x, y] = await p.evaluate(() => { const c = window.ESC.salas.analise.centro.clone(); c.y = 0.3; c.z += 8; c.x += 8; return window.ESC.toScreen(c); }); await p.mouse.dblclick(x, y); } await p.waitForTimeout(300); ok(await aberta(p) === 'analise', 'clicar duas vezes numa sala abre ela e não fecha em seguida');
  await p.click('#sala-fechar'); await p.keyboard.press('4'); ok(await aberta(p) === 'postagem', 'a tecla 4 abre a Postagem'); await p.keyboard.press('5'); ok(await aberta(p) === 'analise', 'e a 5 troca pra Análise sem fechar');
  await p.keyboard.press('Escape'); await p.focus('.badge[data-sala="edicao"]'); await p.keyboard.press('Enter'); ok(await aberta(p) === 'edicao', 'Enter na placa abre a sala'); await p.keyboard.press('Escape');
  await ate(p.waitForFunction(() => document.activeElement?.matches('.badge[data-sala="edicao"]')), 'e fechar devolve o foco pra placa');
  await clicar(p, 'roteiro', V.roteiroQuebrou, 'tentar', () => nota(V.roteiroQuebrou, 'tentar de novo'));
  await clicar(p, 'roteiro', V.aprovar, 'aprovar', () => nota(V.aprovar, 'aprovado'));
  await noAviso(p, 'Ele virou modelo'); await clicar(p, 'roteiro', V.estilo, 'aprovar-estilo', () => nota(V.estilo, 'aprovado')); await ate(p.waitForSelector('#sec-roteiro .lado-detalhe:has(.modelo) .folha:has-text("Três erros")', { state: 'visible' }), 'o aviso leva pros roteiros-modelo, na mesma sala');
  await p.click('#sec-roteiro [data-modelo="ler"]'); await ate(p.waitForSelector('#leitura.aberta'), 'data-modelo ler: roteiro'); await p.keyboard.press('Escape'); aceitar(p); await p.click('#sec-roteiro [data-modelo="tirar"]'); await ate(p.waitForSelector('#sec-roteiro .modelo', { state: 'detached' }), 'data-modelo tirar: roteiro');
  await clicar(p, 'roteiro', 'pular-a-postagem-roteiro', 'pular-postagem', () => p.waitForFunction(() => window.ESC.ultimoEstado.videos.find(v => v.id === 'pular-a-postagem-roteiro').pular.includes('postagem')));
  await captar(p, 'roteiro');
  await abrirNaSala(p, 'roteiro', V.gravar); await p.setInputFiles(acao('roteiro', 'enviar-bruto'), { name: 'gravei.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') }); await ate(nota(V.gravar, 'bruto recebido'), 'enviar-bruto: roteiro');
  // A file dropped with the window open.
  await p.evaluate(() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'solto na tela.mp4', { type: 'video/mp4' })); document.querySelector('#sala-corpo').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); });
  await p.click('#destino button:text-is("É um vídeo novo")'); await ate(p.waitForFunction(() => window.ESC.ultimoEstado.videos.some(v => /solto/.test(v.id))), 'soltar um arquivo com a janela aberta funciona'); ok(await aberta(p) === 'roteiro', 'e a janela continua aberta');
}
async function edicao(p) {
  await abrirNaSala(p, 'edicao', V.painel); await p.click(acao('edicao', 'painel')); await ate(p.waitForSelector('#modal.aberto'), 'painel: edicao'); await p.click('#modal-fechar'); ok(await aberta(p) === 'edicao', 'fechar o painel volta pra sala');
  // A saved style first, for "estilos" to have where to go.
  await fecharASala(p); await p.click('[data-acao-lista="historico"]'); await p.click('#hist-lista .item:has-text("Vídeo pronto")'); await p.click('#hist-dados [data-acao="editar-de-novo"]'); await ate(p.waitForSelector('#outra-versao.aberta'), 'editar-de-novo: Prontos'); await p.keyboard.press('Escape');
  await noAviso(p, 'guardado'); await p.click('#hist-dados [data-acao="salvar-estilo"]'); await p.fill('#estilo-nome', 'Meu jeito'); await p.keyboard.press('Enter');
  await ate(p.waitForSelector('#sec-edicao .ideia:has-text("Meu jeito")', { state: 'visible' }), 'o aviso do estilo leva pra sala Edição'); ok(!(await visivel(p, '#historico')), 'e Prontos sai da frente');
  await fecharASala(p); await p.click('[data-acao-lista="historico"]'); await p.click('#hist-lista .item:has-text("Vídeo pronto")'); await ate(p.waitForSelector('#hist-dados button:has-text("Atualizar o estilo guardado")'), 'salvar-estilo: Prontos'); await p.keyboard.press('Escape');
  await abrirNaSala(p, 'edicao'); await p.click('#sec-edicao [data-pasta="de-video"]');
  await p.click('#sec-edicao [data-estilo="escolher"]'); await p.waitForSelector('#sec-edicao :text("Em qual vídeo?")'); await p.click('#sec-edicao [data-estilo="nao-usar"]'); ok(await visivel(p, '#sec-edicao [data-estilo="escolher"]'), 'data-estilo escolher e nao-usar: edicao');
  await p.click('#sec-edicao [data-modificar]'); await p.fill('#sec-edicao .mudanca input', 'Nome pela metade'); await fecharASala(p); await abrirNaSala(p, 'edicao'); await p.click('#sec-edicao [data-pasta="de-video"]'); ok(await p.inputValue('#sec-edicao .mudanca input') === 'Nome pela metade', 'o estilo que você estava mudando continua aberto quando reabre a sala'); await p.click('#sec-edicao [data-desistir]'); await p.click('#sec-edicao .voltar');
  await p.click('#sec-edicao [data-sugestao]'); ok(/SUGESTAO/.test(await p.inputValue('#sec-edicao [data-rascunho="estilo-link"]')), 'data-sugestao: edicao');
  await p.setInputFiles('#sec-edicao [data-arquivo-estilo]', MP4); await ate(p.waitForSelector('#sec-edicao [data-pasta="de-referencia"]', { timeout: 40_000 }), 'data-arquivo-estilo: edicao'); await p.click('#sec-edicao [data-pasta="de-referencia"]'); aceitar(p); await p.click('#sec-edicao [data-estilo="excluir"]'); await ate(p.waitForSelector('#sec-edicao [data-pasta="de-referencia"], #sec-edicao .capa-estilo', { state: 'detached' }), 'data-estilo excluir: edicao');
  await clicar(p, 'edicao', V.painel, 'estilos', () => p.waitForFunction(() => { const g = document.querySelector('#estilos-guardados'), c = document.querySelector('#sala-corpo').getBoundingClientRect(), r = g?.getBoundingClientRect(); return r && r.top >= c.top - 1 && r.top < c.bottom; }));
  await p.click('#sec-edicao [data-estilo="usar"]'); await ate(nota(V.painel, 'estilo salvo'), 'usar um estilo guardado no vídeo');
  await clicar(p, 'edicao', 'pular-a-postagem-edicao', 'pular-postagem', () => p.waitForFunction(() => window.ESC.ultimoEstado.videos.find(v => v.id === 'pular-a-postagem-edicao').pular.includes('postagem')));
  await clicar(p, 'edicao', V.mesmas, 'mesmas', () => nota(V.mesmas, 'escolhas prontas'));
  await p.click('#sec-edicao .voltar'); await p.click('#sec-edicao [data-acao-lista="mesmas-todos"]'); await ate(Promise.all([nota(V.todosA, 'escolhas prontas'), nota(V.todosB, 'escolhas prontas')]), 'mesmas-todos: edicao');
  // The preview opens with its "Aprovar e exportar" over part of the button that opened it.
  await abrirNaSala(p, 'edicao', V.semPressa); { const a = await caixa(p, acao('edicao', 'previa')); await p.click(acao('edicao', 'previa')); await p.waitForFunction(() => document.querySelector('#previa video')?.videoWidth); const b = await caixa(p, '#previa [data-acao="aprovar"]'); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
    const x = (Math.max(a.x, b.x) + Math.min(a.x + a.width, b.x + b.width)) / 2, y = (Math.max(a.y, b.y) + Math.min(a.y + a.height, b.y + b.height)) / 2; ok(x > a.x && x < a.x + a.width && y > a.y && y < a.y + a.height, 'os dois botões se cruzam nesse ponto'); await p.mouse.click(x, y); await p.waitForTimeout(150); await p.mouse.down({ clickCount: 2 }); await p.mouse.up({ clickCount: 2 }); }
  await p.waitForSelector('#previa.aberta video'); await p.waitForTimeout(700); ok(store.carregar(V.semPressa).etapa === 'aprovacao-video', 'dois cliques em Assistir a prévia não aprovam o vídeo'); await p.keyboard.press('Escape');
  await abrirNaSala(p, 'edicao', V.previa); await p.click(acao('edicao', 'previa')); await ate(p.waitForSelector('#previa.aberta video'), 'previa: edicao'); await p.keyboard.press('Escape'); ok(await aberta(p) === 'edicao' && !(await visivel(p, '#previa')), 'o Esc fecha só a prévia');
  await clicar(p, 'edicao', V.previa, 'editar-de-novo', () => p.waitForSelector('#outra-versao.aberta')); await p.keyboard.press('Escape');
  await abrirNaSala(p, 'edicao', V.previa); await p.click('#sec-edicao [data-modificar]'); await p.fill('#sec-edicao [data-campo="revisao"]', 'legenda maior'); await p.click(acao('edicao', 'revisar')); await ate(nota(V.previa, 'revisar'), 'revisar: edicao');
  await p.waitForFunction(i => { const v = window.ESC.ultimoEstado.videos.find(x => x.id === i); return v.etapa === 'aprovacao-video' && v.previaEm && !v.trabalhando; }, V.previa);
  // The open item leaves the room by itself: the window stays, says where it went and takes there.
  await p.click(acao('edicao', 'aprovar')); await ate(p.waitForSelector('#sec-edicao :text("Foi pra Postagem")', { timeout: 30_000 }), 'aprovar: edicao, e a janela diz "Foi pra Postagem"'); ok(await aberta(p) === 'edicao', 'a janela aberta continua na mesma sala'); await captar(p, 'foi-pra');
  await p.click('#sec-edicao [data-abrir="postagem"]'); ok(await visivel(p, `#sec-postagem [data-id="${V.previa}"]`), 'e o botão leva até ele');
  await p.waitForFunction(i => { const v = window.ESC.ultimoEstado.videos.find(x => x.id === i); return !v.trabalhando && !v.previaEm; }, V.semPrevia); quebrar = false;
  await clicar(p, 'edicao', V.semPrevia, 'montar-previa', () => p.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).previaEm, V.semPrevia, { timeout: 20_000 }));
  await abrirNaSala(p, 'edicao', V.cancelar); aceitar(p); await p.click('#sec-edicao button.link[data-acao="cancelar-edicao"], #sec-edicao .decisao [data-acao="cancelar-edicao"]'); await ate(nota(V.cancelar, 'edição cancelada'), 'cancelar-edicao: edicao');
  await fecharASala(p); ok(/Cancelados \(\d\)/.test(await p.innerText('#lista [data-chave="cancelados"]')), 'Cancelados fica na coluna, com a conta'); await p.click('#lista [data-chave="cancelados"]');
  await p.click(`#sec-edicao [data-id="${V.cancelar}"] [data-acao="voltar-pra-edicao"]`); await ate(nota(V.cancelar, 'voltou pra edição'), 'voltar-pra-edicao: Cancelados, na janela da Edição');
  // The open video ends in Prontos; from there, the notice of the style goes back to the room that is already under it.
  await abrirNaSala(p, 'edicao', V.direto); await p.click(acao('edicao', 'aprovar')); await p.click('#sec-edicao button:text-is("Ver em Prontos")'); await p.waitForSelector('#historico.aberta'); await noAviso(p, 'guardado'); await p.click('#hist-dados [data-acao="salvar-estilo"]'); await p.fill('#estilo-nome', 'Direto da sala'); await p.keyboard.press('Enter');
  await ate(p.waitForFunction(() => !document.querySelector('#historico.aberta') && /Direto da sala/.test(document.querySelector('#sec-edicao .ideia')?.innerText)), 'com a Edição já aberta por baixo, o "Ver" do estilo tira Prontos da frente');
  await clicar(p, 'edicao', V.quebrou, 'tentar', () => nota(V.quebrou, 'tentar de novo'));
  await fecharASala(p); await p.click('#lista [data-chave="erro-estilo"]'); ok(await visivel(p, '#sec-edicao .pedido [data-pedido="tentar"]') && await p.evaluate(() => { const r = document.querySelector('#sec-edicao .pedido .erro').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }), 'estilo que falhou abre onde dá pra tentar de novo'); await captar(p, 'edicao');
  await p.click('#sec-edicao .pedido [data-pedido="dispensar"]'); await ate(p.waitForSelector('#sec-edicao .pedido', { state: 'detached' }), 'data-pedido dispensar: edicao');
}
async function carrossel(p) {
  await clicar(p, 'edicao', V.slides, 'estilo-de-carrossel', () => p.waitForSelector('#sec-edicao .nome-pasta:text-is("Estilos de carrossel")'));
  aceitar(p); await clicar(p, 'edicao', V.slides, 'cancelar-edicao', () => nota(V.slides, 'edição cancelada')); await p.click(acao('edicao', 'voltar-pra-edicao')); await nota(V.slides, 'voltou pra edição'); aceitar(p); await etapaNaTela(p, V.slides, 'esperando-estilo'); await p.click(acao('edicao', 'cancelar-edicao')); await etapaNaTela(p, V.slides, 'cancelado');
  estiloPronto(app, 'Caderno');
  const { id } = await chamar('api/carrosseis', { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'seguir' } }); await etapaNaTela(p, id, 'aprovacao-pacote');
  await fecharASala(p); await p.click(`#lista [data-item="${id}"]`); await p.waitForSelector('#sec-postagem .slide-atual img'); ok(await p.locator('#sec-postagem .tira [data-slide]').count() === 6, 'o carrossel na coluna abre direto nele, na Postagem'); { const f = await caixa(p, '#sec-postagem .moldura'), t = await caixa(p, '#sec-postagem .ideia'); ok(f.x + f.width <= t.x, 'os slides de um lado e as legendas do outro');
    ok((await caixa(p, '#sec-postagem .aprovacao-final')).y < (await caixa(p, '#sec-postagem [data-outras]')).y, 'a aprovação do carrossel vem antes de pedir outras legendas');
    for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await conferirBarra(p, 'carrossel', `em ${w}x${h}`); } await p.setViewportSize({ width: 1440, height: 900 }); } await captar(p, 'carrossel');
  const slides = () => app.carrosseis.ler(id).slides, ate2 = async (f, msg) => { for (let i = 0; i < 100 && !f(); i++) await p.waitForTimeout(100); ok(f(), msg); };
  { const ordem = slides().map(x => x.id); await p.click('#sec-postagem .tira [data-slide] >> nth=1'); await p.click('#sec-postagem [data-slide-acao="depois"]:enabled'); await ate2(() => slides()[2].id === ordem[1], 'data-slide-acao depois: postagem');
    app.carrosseis.guardar(id, c => { c.slides[2].desenho = '<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>'; }); await p.click('#sec-postagem [data-slide-acao="sem-imagem"]'); await ate2(() => !slides()[2].desenho, 'data-slide-acao sem-imagem tira o desenho'); await p.click('#sec-postagem [data-slide-acao="desenho"]'); await ate2(() => !!slides()[2].desenho, 'data-slide-acao desenho: postagem'); }
  { let caiu = true; await p.route(`**/api/carrosseis/${id}`, x => (caiu ? x.fulfill({ status: 500, json: { erro: 'Caiu.' } }) : x.continue())); await p.reload(); await p.click(`#lista [data-item="${id}"]`); await p.waitForSelector('#sec-postagem [data-slide-acao="abrir-de-novo"]'); caiu = false;
    ok(await p.evaluate(() => { const b = document.querySelector('#sec-postagem [data-slide-acao="abrir-de-novo"]'); b?.click(); return !!b; }), 'os slides que não abriram têm "Tentar de novo"'); await ate(p.waitForSelector('#sec-postagem .slide-atual img'), 'data-slide-acao abrir-de-novo: postagem'); await p.unrouteAll({ behavior: 'wait' }); }
  // A carousel whose slides are being made again can still be cancelled, working or stopped by an error.
  render.esperar = 20_000; await p.click('#sec-postagem button:text-is("Modificar os slides")'); await p.fill('#sec-postagem [data-rascunho^="pedido-"]', 'tudo mais curto'); await p.check('#sec-postagem [data-alcance="todos"]'); await p.click('#sec-postagem [data-slide-acao="pedir"]'); await nota(id, 'pedido nos slides'); ok(store.carregar(id).pedidoNosSlides?.slides === null, 'data-alcance todos: o pedido vale pro carrossel inteiro');
  await etapaNaTela(p, id, 'montando-carrossel'); await ate(p.waitForSelector(acao('postagem', 'cancelar-edicao'), { timeout: 4000 }), 'refazendo os slides, dá pra cancelar o carrossel'); aceitar(p); await p.click(acao('postagem', 'cancelar-edicao'), { timeout: 2000 }); await ate(nota(id, 'edição cancelada'), 'cancelar-edicao: postagem'); render.esperar = 0;
  await p.waitForSelector('#sec-postagem :text("Foi pra Cancelados")'); await p.click('#sec-postagem [data-abrir="edicao"]'); await p.click(acao('edicao', 'voltar-pra-edicao')); await p.click('#sec-edicao [data-abrir="postagem"]'); await etapaNaTela(p, id, 'aprovacao-pacote');
  aceitar(p); await clicar(p, 'postagem', V.slidesQuebrados, 'cancelar-edicao', () => nota(V.slidesQuebrados, 'edição cancelada'), async () => ok(await visivel(p, acao('postagem', 'tentar')), 'slides que falharam: tentar de novo')); await abrirNaSala(p, 'postagem', id);
  await p.waitForSelector('#sec-postagem .barra-do-post [data-acao="aprovar"]:enabled'); await p.click('#sec-postagem button:text-is("Modificar os slides")'); await p.fill('#sec-postagem [data-rascunho^="pedido-"]', 'mais direto'); await p.click('#sec-postagem [data-slide-acao="pedir"]'); await nota(id, 'pedido nos slides'); await p.waitForSelector(`${acao('postagem', 'desfazer-carrossel')}:enabled`, { timeout: 30_000 });
  await etapaNaTela(p, id, 'aprovacao-pacote'); aceitar(p); await p.click(acao('postagem', 'desfazer-carrossel')); await ate(nota(id, 'desfeito'), 'desfazer-carrossel: postagem');
  await p.waitForSelector(`#sec-postagem .barra-do-post [data-acao="aprovar"]:enabled`); await clicarDuasVezes(p, '#sec-postagem .barra-do-post [data-acao="aprovar"]', 150); await etapaNaTela(p, id, 'pronto-pra-postar'); await p.waitForTimeout(700); ok(store.carregar(id).etapa === 'pronto-pra-postar', 'dois cliques em Aprovar não marcam o carrossel como postado'); await clicar(p, 'postagem', id, 'voltar-pra-aprovacao', () => nota(id, 'voltou pra aprovação'));
  await clicar(p, 'postagem', id, 'recusar-carrossel', () => nota(id, 'carrossel recusado')); await ate(p.waitForSelector('#sec-postagem :text("Foi pra Cancelados")'), 'recusado, a janela diz que foi pra Cancelados');
  // Back from Cancelados, approved, posted; in Prontos, a picture that is gone is made again.
  await p.click('#sec-postagem [data-abrir="edicao"]'); await p.click(acao('edicao', 'voltar-pra-edicao')); await ate(p.waitForSelector('#sec-edicao :text("Foi pra Postagem")'), 'voltou de Cancelados: diz que foi pra Postagem'); await p.click('#sec-edicao [data-abrir="postagem"]');
  await p.click('#sec-postagem .barra-do-post [data-acao="aprovar"]:enabled'); await etapaNaTela(p, id, 'pronto-pra-postar'); { const [d] = await Promise.all([p.waitForEvent('download'), p.click(acao('postagem', 'baixar-slides'))]); ok(d.suggestedFilename().endsWith('.zip'), 'baixar-slides: postagem'); }
  await clicar(p, 'postagem', id, 'postado', () => nota(id, 'postado')); { const pasta = app.carrosseis.pasta(id, 'slides'); for (const a of fs.readdirSync(pasta)) fs.rmSync(path.join(pasta, a)); } await p.waitForFunction(i => !window.ESC.ultimoEstado.videos.find(v => v.id === i).capaEm, id);
  await fecharASala(p); await p.click('[data-acao-lista="historico"]'); await p.click(`#hist-lista [data-ver="${id}"]`); await p.click('#hist-video [data-acao="refazer-imagens"]'); await ate(p.waitForSelector('#hist-video .slides-prontos img', { timeout: 30_000 }), 'refazer-imagens: Prontos'); await p.keyboard.press('Escape');
  // The styles of carousel and the photos.
  const outro = estiloPronto(app, 'Noite'); await abrirNaSala(p, 'edicao'); await p.click('#sec-edicao [data-pasta="carrossel"]'); await p.click(`#sec-edicao [data-pasta="carrossel:${outro}"]`); await p.click('#sec-edicao [data-carrossel="padrao"]'); await ate(p.waitForSelector('#sec-edicao :text("É o padrão")'), 'data-carrossel padrao: edicao'); await p.click('#sec-edicao .voltar');
  await p.setInputFiles('#sec-edicao [data-arquivo-logo]', imagem); await p.click('#sec-edicao [data-carrossel="tirar-logo"]'); await ate(p.waitForSelector('#sec-edicao .logo-da-marca', { state: 'detached' }), 'data-carrossel tirar-logo: edicao');
  await p.setInputFiles('#sec-edicao [data-arquivos-fotos]', imagem); await p.waitForSelector('#sec-edicao .fotos [data-foto]'); for (let i = 0; i < 100 && !app.fotos.lista()[0].descricao; i++) await p.waitForTimeout(100); app.fotos.mudar(app.fotos.lista()[0].id, { descricao: null, erro: 'Não consegui olhar.' });
  await p.click('#sec-edicao .fotos [data-foto]'); await p.click('#sec-edicao [data-carrossel="olhar-foto"]'); await ate(p.waitForFunction(() => /Mesa/.test(document.querySelector('#sec-edicao .foto-aberta textarea')?.value || '')), 'data-carrossel olhar-foto: edicao'); aceitar(p); await p.click('#sec-edicao [data-carrossel="excluir-foto"]'); await ate(p.waitForSelector('#sec-edicao .fotos [data-foto]', { state: 'detached' }), 'data-carrossel excluir-foto: edicao');
  app.desenhista.banco.mudarEstilo(outro, { rascunho: { versao: 2, base: 1, estado: 'erro', pedido: 'x', erro: 'O desenho falhou.', sessao: null, feitas: 0 } }); app.desenhista.giro++;
  await fecharASala(p); await p.click('#lista [data-chave="erro-estilo-de-carrossel"]'); ok(await visivel(p, '#sec-edicao .erro:has-text("O desenho falhou")'), 'estilo de carrossel que falhou abre nele'); await p.click('#sec-edicao [data-carrossel="tentar"]'); await ate(p.waitForFunction(() => !document.querySelector('#sec-edicao .erro')), 'data-carrossel tentar: edicao');
  aceitar(p); await p.click('#sec-edicao [data-carrossel="recusar"]'); await ate(p.waitForFunction(() => !document.querySelector('#sec-edicao [data-carrossel="recusar"]')), 'data-carrossel recusar: edicao');
  // The style ends while Prontos is over the Edição: the notice takes there.
  const emQue = estado => { app.desenhista.banco.mudarEstilo(outro, { rascunho: { versao: 1, base: 1, estado, pedido: null, erro: null, sessao: null, feitas: 0 } }); app.desenhista.giro++; };
  await p.click('#sec-edicao .voltar'); emQue('desenhando'); await p.waitForSelector('#sec-edicao .pasta:has-text("Na fila")'); await p.evaluate(() => document.querySelector('[data-acao-lista="historico"]').click()); await p.waitForSelector('#historico.aberta'); await noAviso(p, 'O estilo “'); emQue('pra-ver');
  await ate(p.waitForFunction(() => !document.querySelector('#historico.aberta') && !!document.querySelector('#sec-edicao [data-carrossel="aprovar"]')), 'o aviso do estilo de carrossel tira Prontos da frente e abre nele');
}
async function postagemEAnalise(p) {
  await abrirNaSala(p, 'postagem', V.legenda); await p.click(acao('postagem', 'copiar')); await ate(p.waitForSelector('#sec-postagem button:has-text("Copiada!")'), 'copiar: postagem');
  await clicar(p, 'postagem', V.legenda, 'conectar-pfm', () => p.waitForSelector('#cerebro.aberta #conexoes:not([hidden])')); await p.keyboard.press('Escape'); ok(await aberta(p) === 'postagem', 'fechar Conexões volta pra sala');
  await clicar(p, 'postagem', V.legenda, 'assistir', () => p.waitForSelector('#historico.aberta video')); await p.keyboard.press('Escape');
  await clicar(p, 'postagem', V.legenda, 'aprovar', () => nota(V.legenda, 'aprovado')); await clicar(p, 'postagem', V.legenda, 'postado', () => nota(V.legenda, 'postado'));
  await clicar(p, 'postagem', V.envio, 'tentar', () => nota(V.envio, 'tentar de novo')); await p.waitForSelector('#sec-postagem .erro'); await clicar(p, 'postagem', V.envio, 'voltar-pra-aprovacao', () => nota(V.envio, 'voltou pra aprovação'));
  await p.waitForSelector('#sec-postagem [data-outras]'); await p.fill('#sec-postagem [data-outras] textarea', 'mais engraçadas'); await p.click('#sec-postagem [data-outras] button'); await ate(nota(V.envio, 'revisar'), 'data-outras (pedir outras três): postagem');
  // "Aprovar" and "Já postei" take turns in the same place, and "Já postei" cannot be undone.
  for (const [k, ms] of [['dupla', 120], ['duplaLenta', 350]]) { await abrirNaSala(p, 'postagem', V[k]); await clicarDuasVezes(p, acao('postagem', 'aprovar'), ms); await nota(V[k], 'aprovado'); await p.waitForTimeout(900); ok(store.carregar(V[k]).etapa === 'pronto-pra-postar', `dois cliques em Aprovar (${ms} ms) não marcam como postado`); }
  await p.focus(acao('postagem', 'postado')); await p.click(acao('postagem', 'postado')); await ate(nota(V.duplaLenta, 'postado'), 'e um clique de verdade em Já postei funciona');
  await abrirNaSala(p, 'postagem', V.teclado); await p.focus(acao('postagem', 'aprovar')); await p.keyboard.down('Enter'); await p.waitForSelector(acao('postagem', 'postado')); await p.focus(acao('postagem', 'postado')); await p.waitForTimeout(800); await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.waitForTimeout(400); ok(store.carregar(V.teclado).etapa === 'pronto-pra-postar', 'Enter segurado em Aprovar também não'); await p.keyboard.up('Enter');
  await p.keyboard.press('Enter'); await ate(nota(V.teclado, 'postado'), 'e um Enter novo em Já postei funciona');
  // ---- Análise: solving the last thing that waited leaves the window open, saying what the room does now
  await abrirNaSala(p, 'analise'); await p.click('#sec-analise [data-conectar]'); await ate(p.waitForSelector('#cerebro.aberta #conexoes:not([hidden])'), 'data-conectar: analise'); await p.keyboard.press('Escape');
  await clicar(p, 'analise', V.leitura, 'tentar', () => nota(V.leitura, 'tentar de novo'));
  await fecharASala(p); await p.click('[data-acao-lista="historico"]'); await p.click('#hist-lista .item:has-text("Post com relatório")'); await p.click('#hist-dados [data-acao="relatorio"]'); await ate(p.waitForSelector(`#sec-analise [data-id="${V.numeros}"] .placar`, { state: 'visible' }), 'relatorio: Prontos leva pra janela da Análise'); await captar(p, 'analise');
  await p.click('#sec-analise [data-aprendizado="recusar"]'); await p.click('#sec-analise [data-aprendizado="recuperar"]'); await p.click('#sec-analise [data-modificar]'); await p.fill('#sec-analise .aprendizado textarea', 'Do meu jeito.');
  await p.click('#sec-analise [data-aprendizado="aprovar"]'); await ate(p.waitForSelector('#sec-analise .aprendizado.ok'), 'data-aprendizado recusar, recuperar, modificar e aprovar: analise');
  await fecharASala(p); await p.click('#lista [data-chave="resumo"]'); await ate(p.waitForSelector('#sec-analise .resumo-da-semana:has-text("Ganchos com número")'), 'o texto do resumo aparece na direita'); await ate(p.waitForSelector('#lista [data-chave="resumo"]', { state: 'detached' }), 'e lido, sai da coluna'); await p.click('#sec-analise [data-resumo]'); await p.waitForSelector('#leitura.aberta'); ok(/Ganchos com número/.test(await p.innerText('#leitura-texto')), 'o resumo da semana na coluna leva até ele'); await p.keyboard.press('Escape');
}
async function comPostForMe(p) {
  await chamar('api/conexoes', { servico: 'postForMe', chave: CHAVE_PFM });
  await abrirNaSala(p, 'postagem', V.publicar); await p.waitForSelector('#sec-postagem .publicar input[data-conta]');
  for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await conferirBarra(p, 'post pra publicar', `em ${w}x${h}`); }
  await p.click('#sec-postagem .barra-do-post button:text-is("Escolher onde postar")'); ok(await p.evaluate(() => { const r = document.activeElement.getBoundingClientRect(), c = document.querySelector('#sec-postagem .rolagem').getBoundingClientRect(); return document.activeElement.matches('.publicar input[data-conta]') && r.top >= c.top && r.bottom <= c.bottom; }) && store.carregar(V.publicar).etapa === 'aprovacao-pacote', 'sem rede marcada, o botão leva até "Onde postar" e não publica'); await p.setViewportSize({ width: 1440, height: 900 }); await p.check('#sec-postagem .publicar .rede:has-text("YouTube") input'); ok(await visivel(p, '#sec-postagem .barra-do-post button:text-is("Publicar")'), 'marcada a rede, o botão publica');
  await p.check('#sec-postagem [data-quando="agendar"]'); await p.fill('#sec-postagem [data-campo="quando"]', ''); await p.click('#sec-postagem .barra-do-post button:text-is("Escolher dia e hora")'); ok(await p.evaluate(() => document.activeElement.matches('[data-campo="quando"]')) && store.carregar(V.publicar).etapa === 'aprovacao-pacote', 'agendar sem hora leva até o campo da hora');
  await p.fill('#sec-postagem [data-campo="quando"]', '2020-01-01T10:00'); ok(await visivel(p, '#sec-postagem .barra-do-post button:text-is("Escolher dia e hora")'), 'com a data no passado, o botão pede outra'); await p.click('#sec-postagem .barra-do-post button'); ok(await p.evaluate(() => document.activeElement.matches('[data-campo="quando"]')) && store.carregar(V.publicar).etapa === 'aprovacao-pacote', 'e leva até ela'); await p.check('#sec-postagem [data-quando="agora"]'); await captar(p, 'postagem');
  await clicar(p, 'postagem', V.publicar, 'publicar', () => nota(V.publicar, 'aprovado pra publicar'));
  // A carousel that no connected network takes, and one whose pictures failed.
  if (!app.desenhista.banco.ler().estilos.some(e => e.versao)) estiloPronto(app, 'Caderno');
  await p.route('**/api/postforme/contas', async x => { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, contas: j.contas.filter(c => c.plataforma === 'youtube') } }); });
  const { id } = await chamar('api/carrosseis', { de: 'tema', texto: 'Só no YouTube', objetivo: 'ensinar', chamada: { para: 'seguir' } }); await etapaNaTela(p, id, 'aprovacao-pacote'); await abrirNaSala(p, 'postagem', id); await p.waitForSelector('#sec-postagem .rede.desligada');
  ok(await visivel(p, '#sec-postagem .barra-do-post button:text-is("Postar na mão")') && await p.locator('#sec-postagem button:text-is("Postar na mão")').count() === 1, 'nenhuma rede aceita o carrossel: o botão principal é Postar na mão');
  await p.route(`**/api/carrosseis/${id}`, async x => { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, erro: 'As imagens não saíram.', pendente: true, revisao: j.revisao + 1 } }); }); await p.reload(); await p.click(`#lista [data-item="${id}"]`); await p.waitForSelector(acao('postagem', 'refazer-imagens')); await p.waitForTimeout(300);
  ok(await p.evaluate(() => [...document.querySelectorAll('#sec-postagem .forte')].filter(x => x.checkVisibility()).map(x => x.textContent).join()) === 'Tentar de novo', 'imagens que falharam: só o Tentar de novo é forte'); await p.unrouteAll({ behavior: 'wait' });
  aceitar(p); await clicar(p, 'postagem', V.agendado, 'cancelar-agendamento', () => nota(V.agendado, 'agendamento cancelado'));
  await clicar(p, 'postagem', V.redeA, 'tentar-rede', () => nota(V.redeA, 'tentar de novo numa rede')); await clicar(p, 'postagem', V.redeB, 'postar-na-mao', () => nota(V.redeB, 'postado na mão'));
}
// The wide windows: the list on the left and what was chosen on the right; under 900 px, one of them at a time.
const caixa = (p, s) => p.locator(s).first().boundingBox();
const COLUNAS = '#sala-corpo, #sala-corpo .lado-lista, #sala-corpo .lado-detalhe, #sala-corpo .rolagem';
// Nothing wider than its column: neither for who scrolls nor cut at the edge of the window.
const cabe = async (p, msg) => ok(await p.evaluate(s => [...document.querySelectorAll(s)].every(c => c.scrollWidth <= c.clientWidth) && [...document.querySelectorAll('#sala-corpo *')].filter(c => c.checkVisibility()).every(c => c.getBoundingClientRect().right <= document.querySelector('#sala-corpo').getBoundingClientRect().right + 1), COLUNAS), `${msg}: nada passa da largura`);
// Read from the first to the last line: nothing between the text and its column hides a piece of it, and the end can be scrolled to.
const inteiro = (p, sala, s) => p.evaluate(([sec, alvo]) => {
  const texto = document.querySelector(`${sec} ${alvo}`), rola = texto.closest('.rolagem') || texto.closest('.lado-detalhe');
  const cortam = [...texto.querySelectorAll('*'), ...(function* () { for (let c = texto; c !== rola; c = c.parentElement) yield c; })()].filter(c => getComputedStyle(c).overflowY !== 'visible' && c.scrollHeight > c.clientHeight + 1);
  const antes = rola.scrollTop; rola.scrollTop = 1e6; const fim = texto.getBoundingClientRect().bottom <= rola.getBoundingClientRect().bottom + 1; rola.scrollTop = antes; return !cortam.length && fim && /auto|scroll/.test(getComputedStyle(rola).overflowY);
}, [`#sec-${sala}`, s]);
// Where the right side of the Postagem ends there is a bar with the one thing to do now: always in view, over nothing.
async function conferirBarra(p, nome, onde) {
  const r = await p.evaluate(() => {
    const cx = s => document.querySelector(`#sec-postagem ${s}`)?.getBoundingClientRect(), b = cx('.barra-do-post button.forte'), barra = cx('.barra-do-post'), rola = cx('.rolagem'), janela = document.querySelector('.sala-caixa').getBoundingClientRect();
    if (!b?.width || !rola) return null;
    const campo = document.querySelector('#sec-postagem [data-outras] textarea'); let foco = true; if (campo) { campo.focus(); foco = campo.getBoundingClientRect().bottom <= barra.top + 1; campo.blur(); }
    document.querySelector('#sec-postagem .rolagem').scrollTop = 0;
    return { vista: b.top >= janela.top && b.bottom <= janela.bottom && b.left >= janela.left && b.right <= janela.right, cobre: rola.bottom > barra.top + 1, foco, fortes: [...document.querySelectorAll('#sec-postagem .forte')].filter(x => x.checkVisibility()).length };
  });
  ok(!!r && r.vista && !r.cobre && r.foco && r.fortes === 1, `${nome} ${onde}: o botão principal fica à vista, é o único forte e não cobre nada (${JSON.stringify(r)})`);
}
// Two clicks on the same point, the way a person double clicks: whatever is under the mouse gets the second one.
async function clicarDuasVezes(p, s, intervalo) { await p.locator(s).first().click({ trial: true }); const c = await caixa(p, s), x = c.x + c.width / 2, y = c.y + c.height / 2; await p.mouse.click(x, y); await p.waitForTimeout(intervalo); await p.mouse.down({ clickCount: 2 }); await p.mouse.up({ clickCount: 2 }); }
const TAMANHOS = [[1440, 900], [1280, 720], [960, 800], [800, 700]];
async function largas(p) {
  // The other pages make notices all the time, and one of them may be over the row that is clicked here.
  await p.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>#aviso { display: none !important; }</style>'))); await p.reload(); await p.waitForSelector('#lista [data-abrir]');
  const soCom = async (...ids) => p.route('**/api/estado', async x => { const j = await (await x.fetch()).json(); if (ids.length) j.videos = j.videos.filter(v => ids.includes(v.id)); await x.fulfill({ json: j }); });
  for (const [w, h] of [[1440, 900], [960, 800], [800, 700]]) {
    const largo = w >= 900, onde = `em ${w}x${h}`; await fecharASala(p); await p.setViewportSize({ width: w, height: h });
    const ladoALado = async (sala, aberto = true) => { const [l, d] = await Promise.all(['.lado-lista', '.lado-detalhe'].map(s => caixa(p, `#sec-${sala} ${s}`)));
      const juntos = l && d && Math.abs(l.width - 280) <= 2 && l.x + l.width <= d.x + 1 && d.width > l.width && Math.abs(l.y - d.y) <= 1, so = c => c && c.width >= w - 40;
      ok(largo ? juntos : aberto ? !l && so(d) : so(l) && !d, `${sala} ${onde}: ${largo ? 'a lista e o item ao mesmo tempo' : aberto ? 'só o item' : 'só a lista'}`); };
    await abrirNaSala(p, 'pesquisa', `pasta:${autoridade}`); await ladoALado('pesquisa');
    const cartoes = await p.evaluate(() => [...document.querySelectorAll('#sec-pesquisa .ideia')].map(c => c.getBoundingClientRect()).map(r => [Math.round(r.top), Math.round(r.left)])); ok(cartoes.length === 3 && cartoes[0][0] === cartoes[1][0] && cartoes[0][1] !== cartoes[1][1], `pesquisa ${onde}: ideias lado a lado`);
    ok(!(await p.locator('#sec-pesquisa .ideia:has-text("Virou carrossel com erro") [data-ideia="de-novo"]').count()), 'ideia que já virou carrossel não oferece "Tentar de novo"'); await cabe(p, `pesquisa ${onde}`);
    await abrirNaSala(p, 'roteiro', V.longo); await ladoALado('roteiro'); await cabe(p, `roteiro ${onde}`);
    ok((await p.innerText('#sec-roteiro .folha')).includes('Último bloco do roteiro') && await inteiro(p, 'roteiro', '.folha'), `roteiro ${onde}: o texto inteiro, sem rolagem dentro de caixa`);
    { const f = await caixa(p, '#sec-roteiro .folha'), b = await caixa(p, acao('roteiro', 'aprovar')); ok(f.x + f.width <= b.x && b.y + b.height <= h, `roteiro ${onde}: Aprovar fica ao lado do texto, à vista`); }
    await abrirNaSala(p, 'postagem', V.agendado); await ladoALado('postagem'); await cabe(p, `postagem ${onde}`);
    { const v = await caixa(p, '#sec-postagem .post-midia'), t = await caixa(p, '#sec-postagem .texto-post'); ok(await p.locator('#sec-postagem .post-midia video').count() === 1 && v.x + v.width <= t.x && v.y < t.y + t.height && t.y < v.y + v.height, `postagem ${onde}: o vídeo ao lado da legenda`); }
    await abrirNaSala(p, 'analise', V.numeros); await ladoALado('analise'); await cabe(p, `analise ${onde}`); ok(await visivel(p, '#sec-analise .placar'), `analise ${onde}: o relatório aparece`);
    { const t = await caixa(p, '#sec-analise .relatorio'), l = await caixa(p, '#sec-analise .aprendizado'), c = await caixa(p, '#sec-analise .ficha.ideia'); ok(t.x + t.width <= l.x && Math.abs(t.y - l.y) < 20 && l.x + l.width <= c.x + c.width - 10, `analise ${onde}: o que decidir ao lado do relatório`); }
    if (!largo) {
      ok(await p.evaluate(() => { const r = document.querySelector('.sala-caixa').getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight; }), 'em 800 px a janela ocupa tudo');
      await p.click('#sec-analise .voltar'); await ladoALado('analise', false); await ate(foco(p, '#sec-analise .pasta'), 'e o Voltar devolve o foco pra lista'); 
      for (const s of ['pesquisa', 'roteiro', 'postagem', 'analise']) { await abrirNaSala(p, s); if (await visivel(p, `#sec-${s} .voltar`)) await p.click(`#sec-${s} .voltar`); await ladoALado(s, false); await cabe(p, `lista de ${s} ${onde}`); }
      await p.focus('#sec-analise .pasta'); await p.keyboard.press('Enter'); await ate(foco(p, '#sec-analise .voltar'), 'abrir pelo teclado põe o foco no Voltar');
    }
  }
  // What is on the right stays as it is when the list changes: the video does not start again and the scroll does not move.
  await fecharASala(p); await p.setViewportSize({ width: 1280, height: 720 }); await abrirNaSala(p, 'postagem', V.agendado);
  await p.evaluate(async () => { const v = document.querySelector('#sec-postagem video'); v.muted = true; v.loop = true; v.dataset.eu = '1'; await v.play(); const d = document.querySelector('#sec-postagem .rolagem'); d.scrollTop = 40; window.__rolagem = d.scrollTop; });
  por('Chegou com o vídeo tocando', 'pronto-pra-postar', { postagem }); await p.waitForSelector('#sec-postagem .lado-lista :text("Chegou com o vídeo tocando")');
  store.salvar({ ...store.carregar(V.agendado), etapa: 'pronto-pra-postar', publicacao: null }); await p.waitForSelector('#sec-postagem [data-acao="postado"]');
  ok(await p.evaluate(() => { const v = document.querySelector('#sec-postagem video'); return v.dataset.eu === '1' && !v.paused && document.querySelector('#sec-postagem .rolagem').scrollTop === window.__rolagem; }), 'a lista e a etapa mudaram: o vídeo continua tocando e a rolagem fica no lugar');
  store.salvar({ ...store.carregar(V.agendado), etapa: 'agendado', publicacao: publicacao({ spc_yt: conta('esperando') }) }); await p.click('#sala-fechar'); ok(await p.evaluate(() => [...document.querySelectorAll('#sec-postagem video')].every(v => v.paused)), 'fechar a janela para o vídeo');
  // No sound without a picture: going to the list of the narrow window, or another window on top.
  const tocar = () => p.evaluate(async () => { const v = document.querySelector('#sec-postagem video'); v.muted = true; v.loop = true; await v.play(); }), parou = () => p.waitForFunction(() => document.querySelector('#sec-postagem video')?.paused ?? true, null, { timeout: 2500 });
  await p.setViewportSize({ width: 800, height: 700 }); await abrirNaSala(p, 'postagem', V.agendado); await tocar(); await p.click('#sec-postagem .voltar'); await ate(parou(), 'Voltar pra lista para o vídeo');
  await abrirNaSala(p, 'postagem', V.longa); await tocar(); await p.click(acao('postagem', 'conectar-pfm')); await p.waitForSelector('#cerebro.aberta'); await ate(parou(), 'abrir o chefe por cima para o vídeo'); await p.keyboard.press('Escape');
  // A player that failed tries again when the post is opened again.
  await fecharASala(p); await p.route('**/assistir.mp4*', x => x.abort()); await abrirNaSala(p, 'postagem', V.longa); await p.evaluate(() => document.querySelector('#sec-postagem video')?.load()); await ate(p.waitForSelector('#sec-postagem .sem-video:has-text("não conseguiu tocar")', { state: 'visible' }), 'vídeo que não toca diz por quê'); await p.unroute('**/assistir.mp4*');
  await fecharASala(p); await p.click(`#lista [data-item="${V.longa}"]`); await ate(p.waitForFunction(() => { const v = document.querySelector('#sec-postagem video'); return v?.checkVisibility() && v.readyState > 0; }, null, { timeout: 5000 }), 'e reabrir o post tenta de novo');
  // The main thing to do, at every size.
  for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await abrirNaSala(p, 'postagem', V.longa); await conferirBarra(p, 'post pra aprovar', `em ${w}x${h}`); await abrirNaSala(p, 'postagem', V.paraPostar); await conferirBarra(p, 'post pra postar', `em ${w}x${h}`); }
  // Without the idea bank, the videos of the Pesquisa are still there, and it says what is missing.
  await fecharASala(p); await p.setViewportSize({ width: 1440, height: 900 }); await p.route('**/api/ideias', x => x.fulfill({ status: 500, json: { erro: 'Caiu.' } })); await p.reload(); await p.waitForSelector('#lista [data-abrir]'); await abrirNaSala(p, 'pesquisa');
  await ate(p.waitForSelector(`#sec-pesquisa [data-pasta="${V.fica}"]`, { state: 'visible', timeout: 4000 }), 'sem o banco de ideias, os vídeos da Pesquisa continuam lá'); await ate(p.waitForSelector('#sec-pesquisa :text("Não consegui abrir as suas pastas")', { timeout: 4000 }), 'e a sala diz que não abriu as pastas');
  await p.unrouteAll({ behavior: 'wait' }); await ate(p.waitForSelector(`#sec-pesquisa [data-pasta="pasta:${autoridade}"]`, { timeout: 5000 }), 'voltou a responder: as pastas aparecem sozinhas');
  // In the Roteiro, what was refused (or a request that failed) is reached in the narrow window even when there is nothing else.
  await fecharASala(p); await p.setViewportSize({ width: 800, height: 700 });
  await p.route('**/api/estado', async x => { const j = await (await x.fetch()).json(); j.videos = []; await x.fulfill({ json: j }); });
  await p.route('**/api/ideias', async x => { const j = await (await x.fetch()).json(); j.modelos = []; j.pedidos = [{ id: 'p1', tipo: 'estilo', modeloId: 'm', pastaId: null, texto: 'sobre preço', estado: 'erro', erro: 'O Claude parou.' }]; j.ideias = [{ id: 'i1', numero: 1, pastaId: null, titulo: 'Recusada sozinha', abertura: '', porQueDeuCerto: '', porQueServe: '', referencia: null, roteiro: null, status: 'recusada', vista: true, destinos: { video: null, carrossel: null }, trabalho: null, erro: null, criadaEm: 1 }]; await x.fulfill({ json: j }); });
  await p.reload(); await p.waitForFunction(() => window.ESC?.ultimoEstado?.videos.length === 0); await p.waitForTimeout(400); await abrirNaSala(p, 'roteiro'); await p.waitForTimeout(300);
  ok(await visivel(p, '#sec-roteiro .pedido .erro') && await visivel(p, '#sec-roteiro summary:has-text("Recusadas (1)")'), 'roteiro em 800 px: pedido com erro e Recusadas aparecem mesmo sem mais nada'); await fecharASala(p); await p.unrouteAll({ behavior: 'wait' }); await p.reload(); await p.waitForSelector('#lista [data-abrir]');
  // A room with a single item opens on it, also when it does not wait for the person.
  for (const w of [1440, 800]) { await p.setViewportSize({ width: w, height: 800 }); await soCom(V.pronto); await p.waitForFunction(() => window.ESC.ultimoEstado.videos.length === 1); await abrirNaSala(p, 'postagem'); ok(await visivel(p, `#sec-postagem [data-id="${V.pronto}"]`), `sala com um item só abre nele (${w} px)`); if (w === 800) { await p.click('#sec-postagem .voltar'); ok(await visivel(p, '#sec-postagem .lado-lista') && !(await visivel(p, '#sec-postagem .lado-detalhe')), 'e o Voltar mostra a lista'); } await fecharASala(p); await p.unrouteAll({ behavior: 'wait' }); }
}
// The last thing that waited in a room. Alone at the end: the other pages have to be done with the state.
async function porUltimo(p) {
  await fecharASala(p); const esperam = () => p.evaluate(() => [...document.querySelectorAll('#lista .espera[data-abrir="roteiro"]')].map(b => b.dataset.item).filter(Boolean));
  for (const x of (await esperam()).slice(1)) store.salvar({ ...store.carregar(x), etapa: 'concluido', erro: null }); await p.waitForFunction(() => document.querySelectorAll('#lista .espera[data-abrir="roteiro"]').length === 1);
  const [id] = await esperam(); store.salvar({ ...store.carregar(id), etapa: 'aprovacao-roteiro', roteiro, erro: null, pular: ['pesquisa'] }); await p.waitForTimeout(1700);
  await p.click('.badge[data-sala="roteiro"] .b-title'); ok(await visivel(p, `#sec-roteiro [data-id="${id}"] [data-acao="aprovar"]`), 'com um item só esperando, a placa abre direto nele');
  ok(await visivel(p, acao('roteiro', 'pular-postagem')), 'e com o Pular postagem'); await p.click(acao('roteiro', 'pular-postagem')); await p.waitForTimeout(1700); ok(await p.locator('#sala-agora').isHidden(), 'enquanto algo espera, a janela não diz que acabou');
  await p.focus(acao('roteiro', 'aprovar')); store.salvar({ ...store.carregar(id), roteiro: { ...roteiro, titulo: 'Título que mudou' } }); await p.waitForSelector('#sec-roteiro :text("Título que mudou")'); await ate(foco(p, acao('roteiro', 'aprovar')), 'a tela se redesenha e o foco continua no mesmo botão');
  await p.focus('#sec-roteiro [data-campo="revisao"]'); store.salvar({ ...store.carregar(id), etapa: 'concluido' });
  await ate(p.waitForSelector('#sala-agora:has-text("Nada mais espera você aqui")', { state: 'visible' }), 'resolvido o último item da sala, a janela diz que acabou'); await ate(foco(p, '#sec-roteiro .foi [data-acao="assistir"]'), 'o vídeo saiu com o foco num campo dele: o foco vai pro botão que leva até ele');
  await captar(p, 'acabou'); ok(await aberta(p) === 'roteiro' && await p.evaluate(() => document.querySelector('#sala-agora').textContent.includes(window.ESC.ultimoEstado.salas.find(s => s.chave === 'roteiro').texto)), 'continua aberta e conta o que a sala faz agora');
  // Seen is not solved: a new idea (or script) still waits for the decision.
  await fecharASala(p); for (const f of store.listar()) if (salaDoVideo(f) === 'pesquisa') store.salvar({ ...f, etapa: 'concluido', erro: null });
  banco.mudar(b => { b.pedidos = []; for (const i of b.ideias) Object.assign(i, { vista: true, erro: null, trabalho: null }); }); await p.waitForFunction(() => !document.querySelector('#lista [data-abrir="pesquisa"]'));
  for (const [sala, chave, pasta, tipo] of [['pesquisa', 'ideias', pastaId, 'ideias'], ['roteiro', 'roteiros', null, 'estilo']]) {
    banco.entregar(banco.criarPedido({ tipo, pastaId: pasta, texto: 'x' }).id, [{ pastaId: pasta, titulo: 'Chegou agora', abertura: 'a', porQueDeuCerto: 'b', porQueServe: 'c', referencia: null, ...(pasta ? {} : { origem: 'estilo', roteiro }) }]);
    await p.click(`#lista [data-chave="${chave}"]`); await p.waitForSelector(`#sec-${sala} .ideia:has-text("Chegou agora")`); await p.waitForFunction(k => window.ESC.ultimoEstado.ideias.novas[k] === 0, sala); await p.waitForTimeout(1700);
    ok(await p.locator('#sala-agora').isHidden(), `${sala}: abrir o que chegou de novo não é resolver`); await p.click(`#sec-${sala} .ideia:has-text("Chegou agora") [data-ideia="${sala === 'pesquisa' ? 'aprovar' : 'recusar'}"]`); await ate(p.waitForSelector('#sala-agora:has-text("Nada mais espera você aqui")', { state: 'visible', timeout: 5000 }), `${sala}: ${sala === 'pesquisa' ? 'aprovado' : 'recusado'} o que chegou, a janela diz que acabou`); await fecharASala(p);
    for (const f of store.listar()) if (f.tema === 'Chegou agora') store.salvar({ ...f, etapa: 'concluido', erro: null }); // approved, it waits in the Roteiro
  }
  for (const [w, h] of [[1440, 900], [800, 700]]) { await p.setViewportSize({ width: w, height: h }); for (const s of ['pesquisa', 'roteiro', 'edicao', 'postagem', 'analise']) { await abrirNaSala(p, s); await p.waitForTimeout(150); await captar(p, `${s}-${w}`); await cabe(p, `${s} em ${w}x${h}`); } await fecharASala(p); await captar(p, `coluna-${w}`); }
}

const passo = async (nome, fn, p) => { try { await p.goto(url); await p.waitForSelector('#lista [data-abrir]'); await fn(p); } catch (e) { ok(false, `parou em "${nome}": ${String(e.message || e).split(/\r?\n/)[0]}`); await captar(p, `erro-${nome}`).catch(() => {}); } };
const partes = { pesquisa, escritorio, edicao, carrossel, postagem: postagemEAnalise, largas }, so = process.argv[2]?.split(',');
await Promise.all(Object.entries(partes).filter(([k]) => !so || so.includes(k)).map(async ([k, fn]) => passo(k, fn, await novaPagina())));
if (!so || so.includes('pfm')) await passo('pfm', comPostForMe, primeira);
if (!so || so.includes('fim')) await passo('fim', porUltimo, primeira);
await pfm.fechar(); await terminar();
