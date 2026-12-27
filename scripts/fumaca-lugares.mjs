// Smoke test of where everything went: each room opens its own window and every action the old tabs had is there and works; the
// column is only the way in. The fichas are written on the disk, one for each action, so nothing waits for a whole edit. Fake
// Claude, Zernio and renderer, temp data folder, real Chrome/Edge. Independent pages run side by side. How the windows are laid
// out, and publishing, are in scripts/fumaca-janelas.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { salaDoVideo } from '../lib/esperando.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { escreverPNG } from '../lib/png.mjs';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { PERFIL } from '../tests/fixtures/perfil.mjs';
import { iniciar } from '../tests/fixtures/zernio-de-envios.mjs';
import { TAMANHOS, abrir, abrirNaSala, clicarNoEstilo, escolherArquivo, estiloPronto, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('lugares'), zernio = await iniciar({ modo: 'processando' });
const contexto = JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao: 'vertical' }], formatos: ['reels-com-broll', 'reels-de-negocio'], estilosVisuais: [{ id: 'claro', nome: 'Claro', resumo: '', origem: 'maquina' }], preferencias: null });
const MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_CONTEXTO: contexto, OFC_ZERNIO_URL: zernio.base, OFC_ZERNIO_LOGIN_URL: zernio.z.login, OFC_TEST_PAINEL_MS: '60000' });
const { app, page: primeira, novaPagina, ok, ate, url, terminar } = await abrir({ dados });
await primeira.context().grantPermissions(['clipboard-read', 'clipboard-write']);
salvarPerfil(path.join(dados, 'cerebro'), { ...PERFIL, referencias: { ...PERFIL.referencias, edicao: ['https://www.instagram.com/reel/SUGESTAO/'] } });
const imagem = path.join(dados, 'imagem.png'); fs.writeFileSync(imagem, escreverPNG(400, 500, () => [40, 90, 120]));
const { store, escolhas, roteiro, tres, referencias, opcao, postagem, conta, publicacao, falha, leitura, por } = fichasDeTeste(app, dados, MP4, contexto);
const { captar, nota, chamar, etapaNaTela, acao, visivel, clicar, noAviso, aceitar, foco, aberta, caixa, conferirBarra, clicarDuasVezes, doisCliques, passo } = ferramentas({ nome: 'lugares', store, ok, ate, url });

// ---- one ficha for each action ----
const V = {
  referencia: por('Escolher referência', 'escolha-referencia', { pesquisa: { referencias } }), semReferencia: por('Seguir sem referência', 'escolha-referencia', { pesquisa: { referencias } }),
  outras: por('Buscar outras referências', 'escolha-referencia', { pesquisa: { referencias } }), semPesquisa: por('Pesquisa que falhou', 'pesquisa', { erro: falha('pesquisa') }), pesquisaDeNovo: por('Pesquisa de novo', 'pesquisa', { erro: falha('pesquisa') }),
  aprovar: por('Roteiro pra aprovar', 'aprovacao-roteiro', { roteiro }), estilo: por('Roteiro que vira estilo', 'aprovacao-roteiro', { roteiro }), ajuste: por('Roteiro com ajuste', 'aprovacao-roteiro', { roteiro }), gravar: por('Esperando gravar', 'aguardando-gravacao', { roteiro }), tres: por('Três jeitos', 'aprovacao-roteiro', tres), umDosTres: por('Ajuste em um dos três', 'aprovacao-roteiro', tres), umSo: por('Quero outros ângulos', 'aprovacao-roteiro', { roteiro }),
  desistir: por('Desistir dos outros', 'roteiro', { roteiro, maisAngulos: true, angulosDe: 'aprovacao-roteiro', erro: falha('roteiro') }),
  painel: por('Escolher na hora', 'escolhas-edicao'), mesmas: por('As mesmas do último', 'escolhas-edicao'), todosA: por('Em todos A', 'escolhas-edicao'), todosB: por('Em todos B', 'escolhas-edicao'),
  previa: por('Editado com prévia', 'aprovacao-video', {}, { previa: true }), semPrevia: por('Editado sem prévia', 'aprovacao-video'), cancelar: por('Editado pra cancelar', 'aprovacao-video', {}, { previa: true }), quebrou: por('Edição que falhou', 'editando', { erro: falha('edicao') }),
  direto: por('Vai direto pra Prontos', 'aprovacao-video', { pular: ['postagem', 'analise'] }, { previa: true, escolhido: true }), roteiroQuebrou: por('Roteiro que falhou', 'roteiro', { erro: falha('roteiro') }), semSaida: por('Carrossel que não cabe', 'roteiro', { tipo: 'carrossel', bruto: null, erro: falha('roteiro', 'Esse texto passou do que a IA consegue ler de uma vez.') }),
  slidesQuebrados: por('Slides que falharam', 'montando-carrossel', { tipo: 'carrossel', bruto: null, postagem, erro: falha('edicao') }),
  slides: por('Carrossel sem estilo', 'esperando-estilo', { tipo: 'carrossel', bruto: null }),
  legenda: por('Post pra aprovar', 'aprovacao-pacote', { postagem }), envio: por('Envio que falhou', 'publicando', { postagem, erro: falha('postagem'), publicacao: publicacao({ spc_yt: conta('enviando', { postId: null }) }, { postIds: [] }) }),
  dupla: por('Dois cliques', 'aprovacao-pacote', { postagem }), duplaLenta: por('Dois cliques com calma', 'aprovacao-pacote', { postagem }), teclado: por('Enter segurado', 'aprovacao-pacote', { postagem }), semPressa: por('Dois cliques na prévia', 'aprovacao-video', {}, { previa: true }),
  agendado: por('Post agendado', 'agendado', { postagem, publicacao: publicacao({ spc_yt: conta('esperando') }) }),
  numeros: por('Post com relatório', 'concluido', { postagem, analise: { proxima: null, leituras: [leitura('48h'), leitura('7d', { aprendizado: 'Comece com um número.', decisao: null })] } }),
  leitura: por('Leitura que falhou', 'analise', { postagem, erro: falha('analise'), analise: { proxima: '7d', leituras: [] } }),
  pronto: por('Vídeo pronto', 'concluido', { postagem }),
};
for (let i = 0; i < 3; i++) por(`Pular a postagem ${['pesquisa', 'roteiro', 'edição'][i]}`, ['escolha-referencia', 'aguardando-gravacao', 'escolhas-edicao'][i], { pesquisa: { referencias }, roteiro });
fs.writeFileSync(path.join(dados, 'ultimas-escolhas.json'), JSON.stringify({ escolhas, orientacao: 'vertical', resumo: 'Reels com B-roll + Claro', salvoEm: new Date().toISOString(), videoId: 'x' }));
{ const pasta = path.join(dados, 'cerebro', 'resumos'); fs.mkdirSync(pasta, { recursive: true }); fs.writeFileSync(path.join(pasta, '2026-12-14.md'), '# Resumo da semana de 14/12\n\nGanchos com número foram melhor.'); fs.writeFileSync(path.join(pasta, 'ultimo.json'), '{"semana":"2026-12-14"}'); }
// Ideas, scripts and requests that wait without being a video.
const banco = app.pesquisador.banco, pastaId = banco.pastas()[0].id;
banco.entregar(banco.criarPedido({ tipo: 'ideias', pastaId, texto: 'x' }).id, [{ pastaId, titulo: 'Ideia nova da pasta', abertura: 'a', porQueDeuCerto: 'b', porQueServe: 'c', referencia: null },
  { pastaId, titulo: 'Ideia com sinal', abertura: 'a', porQueDeuCerto: 'b', porQueServe: 'c', sinal: 'Copiado em <b>outros</b> perfis', referencia: { titulo: 'Post', url: 'https://example.com/a', criador: '@a', views: null, vezesAMedia: null }, vista: true }]);
banco.mudarPedido(banco.criarPedido({ tipo: 'ideias', pastaId: null, texto: 'pesquisa quebrada' }).id, { estado: 'erro', erro: 'A internet caiu.' });
banco.mudarPedido(banco.criarPedido({ tipo: 'ideias', pastaId: null, texto: 'essa não quero mais' }).id, { estado: 'erro', erro: 'A internet caiu.' });
{ const p = app.estilista.banco.criarPedido({ link: 'https://www.instagram.com/reel/XYZ/', nome: 'Estilo quebrado' }); app.estilista.banco.mudarPedido(p.id, { estado: 'erro', erro: 'Não deu pra baixar.' }); }
const render = renderFalso(); app.carrosseis.renderizar = app.desenhista.runners.renderizar = render;
const previaDeVerdade = app.orquestrador.runners.previa; let quebrar = true;
app.orquestrador.runners.previa = a => { if (quebrar && a.pastaVideo.endsWith(V.semPrevia)) throw new Error('sem prévia, de propósito'); return previaDeVerdade(a); };

async function pesquisa(p) {
  await clicar(p, 'pesquisa', V.referencia, 'referencia', () => nota(V.referencia, 'referência escolhida'));
  await ate(p.waitForSelector('#sec-pesquisa :text("Foi pro Roteiro")'), 'escolhida a referência, a janela continua na Pesquisa e diz pra onde o vídeo foi');
  await clicar(p, 'pesquisa', V.semReferencia, 'sem-referencia', () => nota(V.semReferencia, 'sem referência'));
  await clicar(p, 'pesquisa', V.outras, 'revisar', () => nota(V.outras, 'revisar'), () => p.fill('#sec-pesquisa [data-campo="revisao"]', 'mais humor'));
  await clicar(p, 'pesquisa', V.semPesquisa, 'pular-pesquisa', () => nota(V.semPesquisa, 'sala pulada'), async () => ok(await visivel(p, '#sec-pesquisa .erro:has-text("de propósito")'), 'o erro aparece com o motivo'));
  await clicar(p, 'pesquisa', V.pesquisaDeNovo, 'tentar', () => nota(V.pesquisaDeNovo, 'tentar de novo'));
  aceitar(p); await clicar(p, 'pesquisa', 'pular-a-postagem-pesquisa', 'pular-postagem', async () => { for (let i = 0; i < 100 && !store.carregar('pular-a-postagem-pesquisa').pular.includes('postagem'); i++) await p.waitForTimeout(50); if (!store.carregar('pular-a-postagem-pesquisa').pular.includes('postagem')) throw 0; });
  // The column takes to what waits without being a video.
  await fecharASala(p); await p.click('#lista [data-chave="ideias"]'); ok(await visivel(p, '#sec-pesquisa .ideia:has-text("Ideia nova da pasta")'), 'ideia nova na coluna abre a pasta dela');
  await fecharASala(p); await p.click('#lista [data-chave="erro-pesquisa"]'); ok(await visivel(p, '#sec-pesquisa .pedido .erro:has-text("internet caiu")'), 'pesquisa que falhou abre onde dá pra tentar de novo'); await captar(p, 'pesquisa');
  // The idea bank: folders, connection, requests, one idea.
  await p.click('#sec-pesquisa .pedido:has-text("não quero mais") [data-pedido="dispensar"]'); await ate(p.waitForFunction(() => !/não quero mais/.test(document.querySelector('#sec-pesquisa').innerText)), 'data-pedido dispensar: pesquisa');
  await p.click('#sec-pesquisa .pedido:has-text("pesquisa quebrada") [data-pedido="tentar"]'); await ate(p.waitForFunction(() => !document.querySelector('#sec-pesquisa .pedido .erro')), 'data-pedido tentar: pesquisa');
  await p.click('#sec-pesquisa [data-editar-pastas]'); await ate(p.waitForSelector('#cerebro.aberta #pastas-form:not([hidden])'), 'data-editar-pastas: pesquisa'); await p.keyboard.press('Escape');
  ok(await aberta(p) === 'pesquisa' && !await p.locator('#sec-pesquisa .busca .link').count(), 'fechar o chefe volta pra sala, que não oferece ligar nada');
  const id = banco.ler().ideias.find(i => i.titulo === 'Ideia nova da pasta').id; banco.mudarIdeia(id, { erro: { trabalho: 'roteiro', mensagem: 'O roteiro não saiu.' } });
  await fecharASala(p); await p.click('#lista [data-chave="erro-ideias"]'); ok(await visivel(p, `#sec-pesquisa .ideia[data-id="${id}"] .erro`), 'ideia que deu errado abre nela'); await p.click('#sec-pesquisa [data-ideia="de-novo"]'); await ate(p.waitForSelector('#leitura.aberta, #aviso:has-text("está pronto")'), 'data-ideia de-novo: pesquisa'); await p.keyboard.press('Escape');
  await abrirNaSala(p, 'pesquisa', `pasta:${pastaId}`);
  { const c = await p.locator('#sec-pesquisa .ideia:has-text("Ideia com sinal")').innerText(); ok(c.includes('Sinal: Copiado em <b>outros</b> perfis') && !/views|a média/.test(c), `a ideia diz o sinal que a busca viu, como texto e sem número (${c.replace(/\s+/g, ' ').slice(0, 160)})`); }
  const cartao = `#sec-pesquisa .ideia[data-id="${id}"]`; await ate(p.waitForSelector(cartao), 'a ideia está na grade da pasta'); ok(!/Sinal/.test(await p.locator(cartao).innerText()), 'e sem sinal nada aparece no lugar'); for (const b of ['modificar', 'cancelar-mudanca', 'modificar']) { await p.waitForTimeout(620); await p.click(`${cartao} [data-ideia="${b}"]`); } // one stands where the other was: sooner, it is a double click
  await p.fill(`#sec-pesquisa [data-rascunho="modificar-${id}"]`, 'mais curta'); await p.click('#sec-pesquisa [data-ideia="mandar-mudanca"]'); await ate(p.waitForSelector('#sec-pesquisa .ideia:has-text("Ideia refeita")'), 'data-ideia modificar, cancelar e mandar: pesquisa');
  await p.click(`${cartao} [data-ideia="aprovar"]`); await p.click(`${cartao} [data-ideia="video"]`); await ate(p.waitForSelector('#sec-roteiro .lado-detalhe:has-text("Ideia refeita")', { state: 'visible' }), /* the title, until the three scripts arrive, and then the line under it */ 'data-ideia video ("Ver o vídeo"): abre a sala dele'); await abrirNaSala(p, 'pesquisa');
  // The keyboard follows: into a folder, back to the same one, and from a room to another by the shortcut.
  const daPasta = `#sec-pesquisa [data-pasta="pasta:${pastaId}"]`; await p.focus(daPasta); await p.keyboard.press('Enter'); await ate(foco(p, `${daPasta}.aqui`), 'abrir uma pasta pelo teclado mantém o foco nela, na lista');
  await p.setViewportSize({ width: 800, height: 700 }); await p.click('#sec-pesquisa .voltar'); await p.focus(daPasta); await p.keyboard.press('Enter'); await ate(foco(p, '#sec-pesquisa .voltar'), 'na janela estreita, abrir uma pasta pelo teclado põe o foco no Voltar');
  await p.keyboard.press('Enter'); await ate(foco(p, daPasta), 'e voltar devolve o foco pra pasta'); await p.setViewportSize({ width: 1440, height: 900 }); await p.click('#sala-topo [data-sala="analise"]'); await ate(foco(p, '#sala *'), 'trocar de sala pelo atalho mantém o foco dentro da janela');
  // "Tenho uma ideia": straight to a video, in the Roteiro; with the search, the Pesquisa opens.
  await fecharASala(p); await p.click('#tenho-ideia'); await p.fill('#ideia-tema', 'Ideia que já é vídeo'); await p.check('#ideia-pular'); await p.click('#ideia-enviar'); await ate(p.waitForSelector('#lista .linha:has-text("Ideia que já é vídeo")'), 'Tenho uma ideia, sem pesquisa: aparece na coluna'); ok(await aberta(p) === 'roteiro', 'e o Roteiro abre nela'); await fecharASala(p);
  await p.click('#tenho-ideia'); await p.fill('#ideia-tema', 'cobrar melhor'); await p.uncheck('#ideia-pular'); await p.click('#ideia-enviar'); await ate(p.waitForSelector('#sec-pesquisa .nova-pesquisa', { state: 'visible' }), 'Tenho uma ideia, com pesquisa: abre a Pesquisa');
}
async function escritorio(p) {
  // The button of a badge does its own thing and does not open the room.
  await p.route('**/api/estado', async x => { const j = await (await x.fetch()).json(); j.checagem.ok = false; await x.fulfill({ json: j }); });
  const conferir = p.waitForRequest('**/api/checagem'); await p.click('.badge[data-sala="edicao"] [data-acao="checar"]'); await ate(conferir, 'checar: placa da Edição'); ok(await aberta(p) === null, 'e não abre a sala'); await p.unrouteAll({ behavior: 'wait' });
  // The boss is not a room: his line in the column, whatever it says, opens the Estratégia tab, and so does he while he waits.
  for (const [estado, chave, falta] of [['convite', 'estrategia', 'Escolher do que falar'], ['pronta', 'estrategia-pronta', 'Aprovar plano'], ['erro', 'erro-estrategia', 'Resolver'], ['pensando', 'estrategia-pensando', 'O chefe está montando o plano']]) {
    await p.route('**/api/estado', async x => { const j = await (await x.fetch()).json(); j.estrategia[estado] = estado === 'convite' ? '2027-01' : true; await x.fulfill({ json: j }); }); const linha = `#lista [data-abrir="chefe"][data-chave="${chave}"]`; await p.waitForSelector(linha);
    ok((await p.innerText(linha)).includes(falta), `chefe na coluna: ${falta}`); await p.click(linha); await ate(p.waitForSelector('#cerebro.aberta #estrategia:not([hidden])'), `${chave}: a linha abre a aba Estratégia`); ok(await aberta(p) === null, 'e nenhuma sala'); await p.keyboard.press('Escape');
    if (estado === 'convite') { await p.click('.do-chefe'); await ate(p.waitForSelector('#cerebro.aberta #estrategia:not([hidden])'), 'esperando, o chefe abre na Estratégia'); await p.keyboard.press('Escape'); await p.evaluate(() => window.ESC.visaoGeral()); }
    await p.unrouteAll({ behavior: 'wait' });
  }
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
  await clicar(p, 'roteiro', V.roteiroQuebrou, 'tentar', () => nota(V.roteiroQuebrou, 'tentar de novo')); await p.waitForSelector(`#sec-roteiro [data-id="${V.roteiroQuebrou}"] .angulos`); // they take the place of the list when they arrive
  await clicar(p, 'roteiro', V.aprovar, 'aprovar', () => nota(V.aprovar, 'aprovado'));
  // The angles: how they look and everything that may go wrong is in scripts/fumaca-angulos.mjs.
  await clicar(p, 'roteiro', V.tres, 'aprovar', () => nota(V.tres, 'aprovado')); await p.waitForSelector('#sec-roteiro .outros-angulos summary'); await p.click('#sec-roteiro .outros-angulos summary'); await p.waitForTimeout(620); await clicar(p, 'roteiro', V.tres, 'trocar-angulo', () => nota(V.tres, 'trocou o ângulo'));
  await noAviso(p, 'virou outro vídeo'); await p.waitForTimeout(620); await p.click(acao('roteiro', 'gravar-tambem')); await ate(p.waitForSelector('#sec-roteiro .nome-pasta:has-text("Três jeitos (")'), 'gravar-tambem: roteiro, e o aviso leva pro outro vídeo'); await abrirNaSala(p, 'roteiro', V.tres); if (!await visivel(p, acao('roteiro', 'ver-video'))) await p.click('#sec-roteiro .outros-angulos summary'); await p.waitForTimeout(620); await p.click(acao('roteiro', 'ver-video')); await ate(p.waitForSelector('#sec-roteiro .nome-pasta:has-text("Três jeitos (")'), 'ver-video: roteiro');
  await abrirNaSala(p, 'roteiro', V.umDosTres); await p.click('#sec-roteiro .angulo[data-parte="passos"] [data-modificar]'); await p.keyboard.type('mais curto'); await p.click(acao('roteiro', 'revisar')); await ate(nota(V.umDosTres, 'revisar'), 'revisar um dos três: roteiro'); await p.waitForSelector('#sec-roteiro .angulo[data-parte="passos"]:has-text("Mudado agora")'); // the list leaves when they come back
  await p.waitForTimeout(620); await clicar(p, 'roteiro', V.umSo, 'mais-angulos', () => nota(V.umSo, 'mais ângulos')); await p.waitForSelector(`#sec-roteiro [data-id="${V.umSo}"] .angulos`); await clicar(p, 'roteiro', V.desistir, 'desistir-dos-angulos', () => nota(V.desistir, 'ficou com o que tinha'));
  // An error that always comes back has a way out, with the same question and the same "Desfazer" of the others.
  await abrirNaSala(p, 'roteiro', V.semSaida); p.once('dialog', d => d.dismiss()); await p.click(acao('roteiro', 'descartar-carrossel')); await p.waitForTimeout(300); ok(store.carregar(V.semSaida).etapa === 'roteiro', 'descartar pergunta antes: dizer não deixa como estava');
  await noAviso(p, 'Carrossel descartado'); aceitar(p); await p.click(acao('roteiro', 'descartar-carrossel')); await ate(nota(V.semSaida, 'carrossel recusado'), 'descartar-carrossel: roteiro'); await ate(nota(V.semSaida, 'voltou pra edição'), 'e o Desfazer do aviso traz ele de volta');
  await ate(p.waitForSelector(`#sec-roteiro [data-id="${V.semSaida}"] .erro:has-text("passou do que a IA")`), 'parado no mesmo erro, sem gastar outra tentativa'); aceitar(p); await p.click(acao('roteiro', 'descartar-carrossel')); await ate(p.waitForSelector('#sec-roteiro :text("Foi pra Cancelados")'), 'descartado de novo, a janela diz que foi pra Cancelados');
  await noAviso(p, 'Ele virou modelo'); await clicar(p, 'roteiro', V.estilo, 'aprovar-estilo', () => nota(V.estilo, 'aprovado')); await ate(p.waitForSelector('#sec-roteiro .lado-detalhe:has(.modelo) .folha:has-text("Três erros")', { state: 'visible' }), 'o aviso leva pros roteiros-modelo, na mesma sala');
  await p.click('#sec-roteiro [data-modelo="ler"]'); await ate(p.waitForSelector('#leitura.aberta'), 'data-modelo ler: roteiro'); await p.keyboard.press('Escape'); aceitar(p); await p.click('#sec-roteiro [data-modelo="tirar"]'); await ate(p.waitForSelector('#sec-roteiro .modelo', { state: 'detached' }), 'data-modelo tirar: roteiro');
  aceitar(p); await clicar(p, 'roteiro', 'pular-a-postagem-roteiro', 'pular-postagem', () => p.waitForFunction(() => window.ESC.ultimoEstado.videos.find(v => v.id === 'pular-a-postagem-roteiro').pular.includes('postagem')));
  { const outra = banco.ler().ideias.find(i => i.titulo === 'Ideia com sinal').id; banco.mudarIdeia(outra, { roteiro, erro: { trabalho: 'angulos', mensagem: 'Os roteiros não saíram.' } }); await abrirNaSala(p, 'pesquisa', `pasta:${pastaId}`); await p.click(`#sec-pesquisa .ideia[data-id="${outra}"] [data-ideia="de-novo"]`); await ate(p.waitForSelector(`#sec-pesquisa .ideia[data-id="${outra}"] [data-ideia="ler"]:text-is("Ver os 3 roteiros")`), 'data-ideia de-novo pede os outros ângulos: pesquisa'); if (await visivel(p, '#leitura')) await p.keyboard.press('Escape'); await abrirNaSala(p, 'roteiro'); }
  await captar(p, 'roteiro');
  await abrirNaSala(p, 'roteiro', V.gravar); await escolherArquivo(p, '#sec-roteiro [data-arquivo="gravacao"]', { name: 'gravei.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') }); await ate(nota(V.gravar, 'bruto recebido'), 'enviar-bruto: roteiro');
  // A file dropped with the window open.
  await p.evaluate(() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'solto na tela.mp4', { type: 'video/mp4' })); document.querySelector('#sala-corpo').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); });
  await p.click('#destino button:text-is("É um vídeo novo")'); await ate(p.waitForFunction(() => window.ESC.ultimoEstado.videos.some(v => /solto/.test(v.id))), 'soltar um arquivo com a janela aberta funciona'); ok(await aberta(p) === 'roteiro', 'e a janela continua aberta');
}
async function edicao(p) {
  await abrirNaSala(p, 'edicao', V.painel); await p.click(acao('edicao', 'painel')); await ate(p.waitForSelector('#modal.aberto'), 'painel: edicao'); await p.click('#modal-fechar'); ok(await aberta(p) === 'edicao', 'fechar o painel volta pra sala');
  // A saved style first, for "estilos" to have where to go.
  await fecharASala(p); await p.click('[data-acao-lista="historico"]'); await p.click('#hist-lista .item:has-text("Vídeo pronto")'); await p.click('#hist-dados [data-acao="editar-de-novo"]'); await ate(p.waitForSelector('#outra-versao.aberta'), 'editar-de-novo: Prontos'); await p.keyboard.press('Escape');
  await noAviso(p, 'guardado'); await p.click('#hist-dados [data-acao="salvar-estilo"]'); await p.fill('#estilo-nome', 'Meu jeito'); await p.keyboard.press('Enter');
  await ate(p.waitForSelector('#ver-estilo.aberta #ver-estilo-titulo:text-is("Meu jeito")'), 'o aviso do estilo leva pra sala Edição, com ele aberto'); ok(!(await visivel(p, '#historico')) && await aberta(p) === 'edicao', 'e Prontos sai da frente'); await p.keyboard.press('Escape');
  await fecharASala(p); await p.click('[data-acao-lista="historico"]'); await p.click('#hist-lista .item:has-text("Vídeo pronto")'); await ate(p.waitForSelector('#hist-dados button:has-text("Atualizar o estilo guardado")'), 'salvar-estilo: Prontos'); await p.keyboard.press('Escape');
  await abrirNaSala(p, 'edicao', 'estilos');
  const meu = '#sec-edicao .estilo:has(b:text-is("Meu jeito"))', ve = f => `#ver-estilo [data-ve="${f}"]`, abrirMeu = async () => { await clicarNoEstilo(p, meu); };
  await abrirMeu(); ok(/Usar em qual vídeo/.test(await p.innerText('#ver-estilo-dados')) && await visivel(p, `${ve('usar')}[data-video="${V.painel}"]`) && await visivel(p, ve('todos')), 'com várias gravações esperando, o estilo pergunta em qual usar'); await p.keyboard.press('Escape'); ok(!(await visivel(p, '#ver-estilo')) && await aberta(p) === 'edicao', 'desistir de usar: o Esc fecha só o estilo');
  await abrirMeu(); await clicarNoEstilo(p, ve('mudar'), '#ver-estilo .mudanca'); await p.fill('#ver-estilo .mudanca input', 'Nome pela metade'); await p.click('#ver-estilo-fechar'); await fecharASala(p); await abrirNaSala(p, 'edicao', 'estilos'); await abrirMeu(); ok(await p.inputValue('#ver-estilo .mudanca input') === 'Nome pela metade', 'o estilo que você estava mudando continua aberto quando reabre a sala'); await p.click(ve('desistir')); await p.keyboard.press('Escape');
  await p.click('#sec-edicao [data-sugestao]'); ok(/SUGESTAO/.test(await p.inputValue('#sec-edicao [data-rascunho="estilo-link"]')), 'data-sugestao: edicao');
  await escolherArquivo(p, '#sec-edicao [data-arquivo="estilo"]', MP4); await ate(p.waitForSelector('#sec-edicao .estilo:has-text("Cortes secos")', { timeout: 40_000 }), 'data-arquivo-estilo: edicao'); await clicarNoEstilo(p, '#sec-edicao .estilo:has-text("Cortes secos")'); await p.waitForSelector('#ver-estilo-dados:has-text("Um arquivo que você mandou")'); aceitar(p); await clicarNoEstilo(p, ve('excluir')); await ate(p.waitForSelector('#sec-edicao .estilo:has-text("Cortes secos")', { state: 'detached' }), 'excluir um estilo: edicao');
  await abrirNaSala(p, 'edicao', V.painel); await ate(p.waitForSelector(`#sec-edicao [data-id="${V.painel}"] .titulo-da-galeria:text-is("Usar o estilo de um vídeo anterior")`), 'escolher o estilo abre na galeria'); await abrirMeu(); await clicarNoEstilo(p, ve('usar')); await ate(nota(V.painel, 'estilo salvo'), 'usar um estilo guardado no vídeo');
  aceitar(p); await clicar(p, 'edicao', 'pular-a-postagem-edicao', 'pular-postagem', () => p.waitForFunction(() => window.ESC.ultimoEstado.videos.find(v => v.id === 'pular-a-postagem-edicao').pular.includes('postagem')));
  await abrirNaSala(p, 'edicao', V.mesmas); await clicarNoEstilo(p, `#sec-edicao [data-id="${V.mesmas}"] .estilo:has(.ultimo)`); await clicarNoEstilo(p, ve('usar')); await ate(nota(V.mesmas, 'estilo salvo'), 'repetir o último: o cartão "Último"');
  await clicarNoEstilo(p, '#sec-edicao [data-acao-lista="estilo-pra-todos"]', '#sec-edicao .pasta.aqui[data-pasta="estilos"]'); await abrirMeu(); await clicarNoEstilo(p, ve('todos')); await ate(Promise.all([nota(V.todosA, 'estilo salvo'), nota(V.todosB, 'estilo salvo')]), 'um estilo em todos: edicao'); await p.waitForFunction(() => !document.querySelector('#ver-estilo [disabled]')); if (await visivel(p, '#ver-estilo')) await p.click('#ver-estilo-fechar');
  // A preview that opens with its "Aprovar e exportar" right over the button that opened it (at the sizes of today they do not cross, so it is put there).
  await abrirNaSala(p, 'edicao', V.semPressa); await p.waitForSelector('#aviso', { state: 'hidden' }); { const a = await caixa(p, acao('edicao', 'previa')), x = a.x + a.width / 2, y = a.y + a.height / 2; await p.evaluate(([x, y]) => document.head.insertAdjacentHTML('beforeend', `<style id="por-cima">#previa [data-acao="aprovar"] { position: fixed; left: ${x - 60}px; top: ${y - 18}px; }</style>`), [x, y]);
    await p.evaluate(() => { window.__alvos = []; document.addEventListener('click', e => window.__alvos.push(e.target.closest('button')?.dataset.acao), true); });
    await doisCliques(p, x, y, 150); ok(await p.evaluate(() => window.__alvos.join()) === 'previa,aprovar', 'o segundo clique caiu no Aprovar da prévia'); }
  await p.waitForSelector('#previa.aberta video'); await p.waitForTimeout(700); ok(store.carregar(V.semPressa).etapa === 'aprovacao-video', 'dois cliques em Ver maior não aprovam o vídeo'); await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelector('#por-cima').remove());
  await abrirNaSala(p, 'edicao', V.previa); await p.click(acao('edicao', 'previa')); await ate(p.waitForSelector('#previa.aberta video'), 'previa: edicao'); await p.keyboard.press('Escape'); ok(await aberta(p) === 'edicao' && !(await visivel(p, '#previa')), 'o Esc fecha só a prévia');
  await clicar(p, 'edicao', V.previa, 'editar-de-novo', () => p.waitForSelector('#outra-versao.aberta')); await p.keyboard.press('Escape');
  await abrirNaSala(p, 'edicao', V.previa); await p.click('#sec-edicao [data-modificar]'); await p.fill('#sec-edicao [data-campo="revisao"]', 'legenda maior'); await p.click(acao('edicao', 'revisar')); await ate(nota(V.previa, 'revisar'), 'revisar: edicao');
  await p.waitForFunction(i => { const v = window.ESC.ultimoEstado.videos.find(x => x.id === i); return v.etapa === 'aprovacao-video' && v.previaEm && !v.trabalhando; }, V.previa);
  // The open item leaves the room by itself: the window stays, says where it went and takes there.
  await p.click(acao('edicao', 'aprovar')); await ate(p.waitForSelector('#sec-edicao :text("Foi pra Postagem")', { timeout: 30_000 }), 'aprovar: edicao, e a janela diz "Foi pra Postagem"'); ok(await aberta(p) === 'edicao', 'a janela aberta continua na mesma sala'); await captar(p, 'foi-pra');
  await p.click('#sec-edicao .foi [data-abrir="postagem"]'); ok(await visivel(p, `#sec-postagem [data-id="${V.previa}"]`), 'e o botão leva até ele');
  await p.waitForFunction(i => { const v = window.ESC.ultimoEstado.videos.find(x => x.id === i); return !v.trabalhando && !v.previaEm; }, V.semPrevia); quebrar = false;
  await clicar(p, 'edicao', V.semPrevia, 'montar-previa', () => p.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).previaEm, V.semPrevia, { timeout: 20_000 }));
  await abrirNaSala(p, 'edicao', V.cancelar); aceitar(p); await p.click('#sec-edicao button.link[data-acao="cancelar-edicao"], #sec-edicao .decisao [data-acao="cancelar-edicao"]'); await ate(nota(V.cancelar, 'edição cancelada'), 'cancelar-edicao: edicao');
  await fecharASala(p); ok(/Cancelados \(\d\)/.test(await p.innerText('#lista [data-chave="cancelados"]')), 'Cancelados fica na coluna, com a conta'); await p.click('#lista [data-chave="cancelados"]');
  await p.click(`#sec-edicao [data-id="${V.cancelar}"] [data-acao="voltar-pra-edicao"]`); await ate(nota(V.cancelar, 'voltou pra edição'), 'voltar-pra-edicao: Cancelados, na janela da Edição');
  // The open video ends in Prontos; from there, the notice of the style goes back to the room that is already under it.
  await abrirNaSala(p, 'edicao', V.direto); await p.click(acao('edicao', 'aprovar')); await p.click('#sec-edicao button:text-is("Ver em Prontos")'); await p.waitForSelector('#historico.aberta'); await noAviso(p, 'guardado'); await p.click('#hist-dados [data-acao="salvar-estilo"]'); await p.fill('#estilo-nome', 'Direto da sala'); await p.keyboard.press('Enter');
  await ate(p.waitForFunction(() => !document.querySelector('#historico.aberta') && /Direto da sala/.test(document.querySelector('#ver-estilo.aberta')?.innerText)), 'com a Edição já aberta por baixo, o "Ver" do estilo tira Prontos da frente'); await p.keyboard.press('Escape');
  await clicar(p, 'edicao', V.quebrou, 'tentar', () => nota(V.quebrou, 'tentar de novo'));
  await fecharASala(p); await p.click('#lista [data-chave="erro-estilo"]'); ok(await visivel(p, '#sec-edicao .pedido [data-pedido="tentar"]') && await p.evaluate(() => { const r = document.querySelector('#sec-edicao .pedido .erro').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }), 'estilo que falhou abre onde dá pra tentar de novo'); await captar(p, 'edicao');
  await p.click('#sec-edicao .pedido [data-pedido="dispensar"]'); await ate(p.waitForSelector('#sec-edicao .pedido', { state: 'detached' }), 'data-pedido dispensar: edicao');
}
async function carrossel(p) {
  await clicar(p, 'edicao', V.slides, 'estilo-de-carrossel', () => p.waitForSelector('#sec-edicao .nome-pasta:text-is("Estilos de carrossel")'));
  aceitar(p); await clicar(p, 'edicao', V.slides, 'cancelar-edicao', () => nota(V.slides, 'edição cancelada')); await p.click(acao('edicao', 'voltar-pra-edicao')); await nota(V.slides, 'voltou pra edição'); aceitar(p); await etapaNaTela(p, V.slides, 'esperando-estilo'); await p.click(acao('edicao', 'cancelar-edicao')); await etapaNaTela(p, V.slides, 'cancelado');
  estiloPronto(app, 'Caderno'); temEstilo.resolve();
  const { id } = await chamar('api/carrosseis', { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'seguir' } }); await etapaNaTela(p, id, 'aprovacao-pacote');
  await fecharASala(p); await p.click(`#lista [data-item="${id}"]`); await p.waitForSelector('#sec-postagem .slide-atual img'); ok(await p.locator('#sec-postagem .tira [data-slide]').count() === 6, 'o carrossel na coluna abre direto nele, na Postagem'); { const lados = await p.waitForFunction(() => { const [f, t] = ['.moldura', '.ideia'].map(c => document.querySelector(`#sec-postagem ${c}`)?.getBoundingClientRect()); return f?.width && t?.width && { lado: f.right <= t.left }; }).then(r => r.jsonValue()); ok(lados.lado, 'os slides de um lado e as legendas do outro'); // measured in one go: the slides that just arrived redraw the room between two questions
    ok(await p.evaluate(() => { const y = c => document.querySelector(`#sec-postagem ${c}`).getBoundingClientRect().y; return y('.aprovacao-final') < y('[data-outras]'); }), 'a aprovação do carrossel vem antes de pedir outras legendas');
    for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await conferirBarra(p, 'carrossel', `em ${w}x${h}`); } await p.setViewportSize({ width: 1440, height: 900 }); } await captar(p, 'carrossel');
  const slides = () => app.carrosseis.ler(id).slides, ate2 = async (f, msg) => { for (let i = 0; i < 100 && !f(); i++) await p.waitForTimeout(100); ok(f(), msg); };
  { const ordem = slides().map(x => x.id); await p.click('#sec-postagem .tira [data-slide] >> nth=1'); await p.click('#sec-postagem [data-slide-acao="depois"]:enabled'); await ate2(() => slides()[2].id === ordem[1], 'data-slide-acao depois: postagem');
    app.carrosseis.guardar(id, c => { c.slides[2].desenho = '<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>'; }); await p.click('#sec-postagem [data-slide-acao="sem-imagem"]'); await ate2(() => !slides()[2].desenho, 'data-slide-acao sem-imagem tira o desenho'); await p.click('#sec-postagem [data-slide-acao="desenho"]'); await ate2(() => !!slides()[2].desenho, 'data-slide-acao desenho: postagem'); }
  { let caiu = true; await p.route(`**/api/carrosseis/${id}`, x => (caiu ? x.fulfill({ status: 500, json: { erro: 'Caiu.' } }) : x.continue())); await p.reload(); await p.click(`#lista [data-item="${id}"]`); await p.waitForSelector('#sec-postagem [data-slide-acao="abrir-de-novo"]'); caiu = false;
    ok(await p.evaluate(() => { const b = document.querySelector('#sec-postagem [data-slide-acao="abrir-de-novo"]'); b?.click(); return !!b; }), 'os slides que não abriram têm "Tentar de novo"'); await ate(p.waitForSelector('#sec-postagem .slide-atual img'), 'data-slide-acao abrir-de-novo: postagem'); await p.unrouteAll({ behavior: 'wait' }); }
  // A carousel whose slides are being made again can still be cancelled, working or stopped by an error.
  render.esperar = 20_000; await p.click('#sec-postagem button:text-is("Modificar os slides")'); await p.fill('#sec-postagem [data-rascunho^="pedido-"]', 'tudo mais curto'); await p.check('#sec-postagem [data-alcance="todos"]'); await p.click('#sec-postagem [data-slide-acao="pedir"]'); await nota(id, 'pedido nos slides'); ok(store.carregar(id).pedidoNosSlides?.slides === null, 'data-alcance todos: o pedido vale pro carrossel inteiro');
  await etapaNaTela(p, id, 'montando-carrossel'); await ate(p.waitForSelector(acao('postagem', 'cancelar-edicao'), { timeout: 4000 }), 'refazendo os slides, dá pra cancelar o carrossel'); aceitar(p); await p.click(acao('postagem', 'cancelar-edicao'), { timeout: 2000 }); await ate(nota(id, 'edição cancelada'), 'cancelar-edicao: postagem'); render.esperar = 0;
  await p.waitForSelector('#sec-postagem :text("Foi pra Cancelados")'); await p.click('#sec-postagem [data-abrir="edicao"]'); await p.click(acao('edicao', 'voltar-pra-edicao')); await p.click('#sec-edicao .foi [data-abrir="postagem"]'); await etapaNaTela(p, id, 'aprovacao-pacote');
  aceitar(p); await clicar(p, 'postagem', V.slidesQuebrados, 'cancelar-edicao', () => nota(V.slidesQuebrados, 'edição cancelada'), async () => ok(await visivel(p, acao('postagem', 'tentar')), 'slides que falharam: tentar de novo')); await abrirNaSala(p, 'postagem', id);
  await p.waitForSelector('#sec-postagem .barra-do-post [data-acao="aprovar"]:enabled'); await p.click('#sec-postagem button:text-is("Modificar os slides")'); await p.fill('#sec-postagem [data-rascunho^="pedido-"]', 'mais direto'); await p.click('#sec-postagem [data-slide-acao="pedir"]'); await nota(id, 'pedido nos slides'); await p.waitForSelector(`${acao('postagem', 'desfazer-carrossel')}:enabled`, { timeout: 30_000 });
  await etapaNaTela(p, id, 'aprovacao-pacote'); aceitar(p); await p.click(acao('postagem', 'desfazer-carrossel')); await ate(nota(id, 'desfeito'), 'desfazer-carrossel: postagem');
  await p.waitForSelector(`#sec-postagem .barra-do-post [data-acao="aprovar"]:enabled`); await clicarDuasVezes(p, '#sec-postagem .barra-do-post [data-acao="aprovar"]', 150); await etapaNaTela(p, id, 'pronto-pra-postar'); await p.waitForTimeout(700); ok(store.carregar(id).etapa === 'pronto-pra-postar', 'dois cliques em Aprovar não marcam o carrossel como postado'); await clicar(p, 'postagem', id, 'voltar-pra-aprovacao', () => nota(id, 'voltou pra aprovação'));
  await clicar(p, 'postagem', id, 'recusar-carrossel', () => nota(id, 'carrossel recusado')); await ate(p.waitForSelector('#sec-postagem :text("Foi pra Cancelados")'), 'recusado, a janela diz que foi pra Cancelados');
  // Back from Cancelados, approved, posted; in Prontos, a picture that is gone is made again.
  await p.click('#sec-postagem [data-abrir="edicao"]'); await p.click(acao('edicao', 'voltar-pra-edicao')); await ate(p.waitForSelector('#sec-edicao :text("Foi pra Postagem")'), 'voltou de Cancelados: diz que foi pra Postagem'); await p.click('#sec-edicao .foi [data-abrir="postagem"]');
  await p.click('#sec-postagem .barra-do-post [data-acao="aprovar"]:enabled'); await etapaNaTela(p, id, 'pronto-pra-postar'); { const [d] = await Promise.all([p.waitForEvent('download'), p.click(acao('postagem', 'baixar-slides'))]); ok(d.suggestedFilename().endsWith('.zip'), 'baixar-slides: postagem'); }
  await clicar(p, 'postagem', id, 'postado', () => nota(id, 'postado')); { const pasta = app.carrosseis.pasta(id, 'slides'); for (const a of fs.readdirSync(pasta)) fs.rmSync(path.join(pasta, a)); } await p.waitForFunction(i => !window.ESC.ultimoEstado.videos.find(v => v.id === i).capaEm, id);
  await fecharASala(p); await p.click('[data-acao-lista="historico"]'); await p.click(`#hist-lista [data-ver="${id}"]`); await p.click('#hist-video [data-acao="refazer-imagens"]'); await ate(p.waitForSelector('#hist-video .slides-prontos img', { timeout: 30_000 }), 'refazer-imagens: Prontos'); await p.keyboard.press('Escape');
}
// The styles of carousel and the photos: apart, as soon as the first carousel has the style it was waiting for (or that part is over,
// or was not asked for).
const temEstilo = Promise.withResolvers();
async function estilos(p) {
  await temEstilo.promise; if (!app.desenhista.banco.ler().estilos.length) estiloPronto(app, 'Caderno');
  const outro = estiloPronto(app, 'Noite'); await abrirNaSala(p, 'edicao'); await p.click('#sec-edicao [data-pasta="carrossel"]'); await p.click(`#sec-edicao [data-pasta="carrossel:${outro}"]`); await p.click('#sec-edicao [data-carrossel="padrao"]'); await ate(p.waitForSelector('#sec-edicao :text("É o padrão")'), 'data-carrossel padrao: edicao'); await p.click('#sec-edicao .voltar');
  await escolherArquivo(p, '#sec-edicao [data-arquivo="logo"]', imagem); await p.click('#sec-edicao [data-carrossel="tirar-logo"]'); await ate(p.waitForSelector('#sec-edicao .logo-da-marca', { state: 'detached' }), 'data-carrossel tirar-logo: edicao');
  await escolherArquivo(p, '#sec-edicao [data-arquivo="fotos"]', imagem); await p.waitForSelector('#sec-edicao .fotos [data-foto]'); for (let i = 0; i < 100 && !app.fotos.lista()[0].descricao; i++) await p.waitForTimeout(100); app.fotos.mudar(app.fotos.lista()[0].id, { descricao: null, erro: 'Não consegui olhar.' });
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
  await clicar(p, 'postagem', V.legenda, 'abrir-conexoes', () => p.waitForSelector('#cerebro.aberta #conexoes:not([hidden])')); await p.keyboard.press('Escape'); ok(await aberta(p) === 'postagem', 'fechar Conexões volta pra sala');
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
// The last thing that waited in a room. Alone at the end: the other pages have to be done with the state.
async function porUltimo(p) {
  await fecharASala(p); const esperam = () => p.evaluate(() => [...document.querySelectorAll('#lista .espera[data-abrir="roteiro"]')].map(b => b.dataset.item).filter(Boolean));
  for (const x of (await esperam()).slice(1)) store.salvar({ ...store.carregar(x), etapa: 'concluido', erro: null }); await p.waitForFunction(() => document.querySelectorAll('#lista .espera[data-abrir="roteiro"]').length === 1);
  const [id] = await esperam(); store.salvar({ ...store.carregar(id), etapa: 'aprovacao-roteiro', roteiro, roteiros: [], erro: null, pular: ['pesquisa'] }); await p.waitForTimeout(1700);
  await p.click('.badge[data-sala="roteiro"] .b-title'); ok(await visivel(p, `#sec-roteiro [data-id="${id}"] [data-acao="aprovar"]`), 'com um item só esperando, a placa abre direto nele');
  ok(await visivel(p, acao('roteiro', 'pular-postagem')), 'e com o Pular postagem'); aceitar(p); await p.click(acao('roteiro', 'pular-postagem')); await p.waitForTimeout(1700); ok(await p.locator('#sala-agora').isHidden(), 'enquanto algo espera, a janela não diz que acabou');
  await p.focus(acao('roteiro', 'aprovar')); store.salvar({ ...store.carregar(id), roteiro: { ...roteiro, titulo: 'Título que mudou' } }); await p.waitForSelector('#sec-roteiro :text("Título que mudou")'); await ate(foco(p, acao('roteiro', 'aprovar')), 'a tela se redesenha e o foco continua no mesmo botão');
  await p.focus('#sec-roteiro [data-campo="revisao"]'); store.salvar({ ...store.carregar(id), etapa: 'concluido' });
  await ate(p.waitForSelector('#sala-agora:has-text("Nada mais espera você aqui")', { state: 'visible' }), 'resolvido o último item da sala, a janela diz que acabou'); await ate(foco(p, '#sec-roteiro .foi [data-acao="assistir"]'), 'o vídeo saiu com o foco num campo dele: o foco vai pro botão que leva até ele');
  await captar(p, 'acabou'); ok(await aberta(p) === 'roteiro' && await p.evaluate(() => { const s = window.ESC.ultimoEstado.salas.find(x => x.chave === 'roteiro'), t = document.querySelector('#sala-agora').textContent; return s.estado === 'ocioso' ? /Esperando você, na coluna da direita\.$/.test(t) && !/Nada na sala/.test(t) : t.includes(s.texto); }), 'continua aberta e conta o que a sala faz agora ou, sem nada, onde aparece o próximo');
  // Seen is not solved: a new idea (or script) still waits for the decision.
  await fecharASala(p); for (const f of store.listar()) if (salaDoVideo(f) === 'pesquisa') store.salvar({ ...f, etapa: 'concluido', erro: null });
  banco.mudar(b => { b.pedidos = []; for (const i of b.ideias) Object.assign(i, { vista: true, erro: null, trabalho: null }); }); await p.waitForFunction(() => !document.querySelector('#lista [data-abrir="pesquisa"]'));
  for (const [sala, chave, pasta, tipo] of [['pesquisa', 'ideias', pastaId, 'ideias'], ['roteiro', 'roteiros', null, 'estilo']]) {
    banco.entregar(banco.criarPedido({ tipo, pastaId: pasta, texto: 'x' }).id, [{ pastaId: pasta, titulo: 'Chegou agora', abertura: 'a', porQueDeuCerto: 'b', porQueServe: 'c', referencia: null, ...(pasta ? {} : { origem: 'estilo', roteiro }) }]);
    await p.click(`#lista [data-chave="${chave}"]`); await p.waitForSelector(`#sec-${sala} .ideia:has-text("Chegou agora")`); await p.waitForFunction(k => window.ESC.ultimoEstado.ideias.novas[k] === 0, sala); await p.waitForTimeout(1700);
    ok(await p.locator('#sala-agora').isHidden(), `${sala}: abrir o que chegou de novo não é resolver`); await p.click(`#sec-${sala} .ideia:has-text("Chegou agora") [data-ideia="${sala === 'pesquisa' ? 'aprovar' : 'recusar'}"]`); await ate(p.waitForSelector('#sala-agora:has-text("Nada mais espera você aqui")', { state: 'visible', timeout: 5000 }), `${sala}: ${sala === 'pesquisa' ? 'aprovado' : 'recusado'} o que chegou, a janela diz que acabou`); await fecharASala(p);
    for (const f of store.listar()) if (f.tema === 'Chegou agora') store.salvar({ ...f, etapa: 'concluido', erro: null }); // approved, it waits in the Roteiro
  }
}

const partes = { pesquisa, escritorio, edicao, carrossel, estilos, postagem: postagemEAnalise }, so = process.argv[2]?.split(',');
if (so && !so.includes('carrossel')) temEstilo.resolve();
await Promise.all(Object.entries(partes).filter(([k]) => !so || so.includes(k)).map(async ([k, fn]) => { const p = await novaPagina(); try { await passo(k, fn, p); } finally { if (k === 'carrossel') temEstilo.resolve(); } await p.close(); })); // left open on a folder, a page goes on marking what arrives as seen
if (!so || so.includes('fim')) await passo('fim', porUltimo, primeira);
await zernio.fechar(); await terminar();
