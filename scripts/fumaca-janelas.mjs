// Smoke test of how the windows are laid out: the two columns of the rooms at every size, the main button of the Postagem always in
// view, the player, what a failure leaves on the screen and publishing. Fake Claude, Zernio and renderer, temp
// data folder, real Chrome/Edge. What each room does is in scripts/fumaca-lugares.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { config as daConta, iniciar } from '../tests/fixtures/zernio-de-envios.mjs';
import { abrir, abrirNaSala, dizerQueSim, estiloPronto, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, TAMANHOS, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('janelas'), zernio = await iniciar({ modo: 'processando' }), MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
const contexto = JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao: 'vertical' }], formatos: ['reels-com-broll'], estilosVisuais: [{ id: 'claro', nome: 'Claro', resumo: '', origem: 'maquina' }], preferencias: null });
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_CONTEXTO: contexto, OFC_ZERNIO_URL: zernio.base, OFC_ZERNIO_LOGIN_URL: zernio.z.login });
const { app, page, novaPagina, ok, ate, url, terminar } = await abrir({ dados });
app.carrosseis.renderizar = app.desenhista.runners.renderizar = renderFalso();
const { store, roteiro, tres, referencias, opcao, postagem, conta, publicacao, leitura, por } = fichasDeTeste(app, dados, MP4, contexto);
const { captar, nota, chamar, etapaNaTela, acao, visivel, clicar, aceitar, foco, caixa, cabe, inteiro, conferirBarra, doisCliques, passo } = ferramentas({ nome: 'janelas', store, ok, ate, url });
const V = {
  longo: por('Roteiro comprido pra ler', 'aprovacao-roteiro', { roteiro: { ...roteiro, desenvolvimento: [...Array.from({ length: 9 }, (_, i) => `Bloco ${i + 1}: ${'explica com calma o que a pessoa faz de errado e mostra o jeito certo, com um exemplo do dia a dia. '.repeat(2)}`), 'Último bloco do roteiro'] } }),
  longa: por('Legenda comprida pra aprovar', 'aprovacao-pacote', { postagem: { ...postagem, opcoes: [opcao(1, 'Uma linha da legenda que conta a história inteira.\n\n'.repeat(14)), opcao(2, 'Legenda dois')] } }),
  paraPostar: por('Falta só postar', 'pronto-pra-postar', { postagem }),
  fica: por('Fica na Pesquisa', 'escolha-referencia', { pesquisa: { referencias } }),
  publicar: por('Post pra publicar', 'aprovacao-pacote', { postagem }),
  duasRedes: por('Duas redes que falharam', 'aguardando-numeros', { postagem, analise: { proxima: null, leituras: [] }, publicacao: publicacao({ spc_yt: conta('falhou'), spc_ig: conta('falhou', { plataforma: 'instagram' }) }, { publicadoEm: new Date().toISOString() }) }),
  redeA: por('Rede que falhou', 'aguardando-numeros', { postagem, analise: { proxima: null, leituras: [] }, publicacao: publicacao({ spc_yt: conta('falhou', { erro: 'Vídeo curto' }), spc_ig: conta('publicado', { plataforma: 'instagram', link: 'https://example.com/ig' }) }, { publicadoEm: new Date().toISOString() }) }),
  redeB: por('Outra rede que falhou', 'aguardando-numeros', { postagem, analise: { proxima: null, leituras: [] }, publicacao: publicacao({ spc_yt: conta('falhou'), spc_ig: conta('publicado', { plataforma: 'instagram' }) }, { publicadoEm: new Date().toISOString() }) }),
  agendado: por('Post agendado', 'agendado', { postagem, publicacao: publicacao({ spc_yt: conta('esperando') }) }),
  numeros: por('Post com relatório', 'concluido', { postagem, analise: { proxima: null, leituras: [leitura('48h'), leitura('7d', { aprendizado: 'Comece com um número.', decisao: null })] } }),
  pronto: por('Vídeo pronto', 'concluido', { postagem }),
};
por('Outro roteiro', 'aprovacao-roteiro', { roteiro }); por('Pra gravar', 'aguardando-gravacao', { roteiro }); por('Escolher o estilo', 'escolhas-edicao'); por('Editado', 'aprovacao-video', {}, { previa: true }); por('Outra referência', 'escolha-referencia', { pesquisa: { referencias } });
const banco = app.pesquisador.banco;
// A folder of its own, for the ideas side by side: three already seen, one of them with a mistake from before it became a carousel.
const { id: autoridade } = banco.salvarPastas([...banco.pastas(), { nome: 'Autoridade' }])[1], daAutoridade = titulo => ({ pastaId: autoridade, titulo, abertura: 'Você ainda faz isso?', porQueDeuCerto: 'Fala de um erro que todo mundo comete.', porQueServe: 'O seu público vive isso.', referencia: null, vista: true });
{ const [a, b, c] = banco.entregar(banco.criarPedido({ tipo: 'ideias', pastaId: autoridade, texto: 'x' }).id, ['Primeira do lado', 'Segunda do lado', 'Virou carrossel com erro'].map(daAutoridade)); void a; void b;
  banco.mudarIdeia(c.id, { status: 'aprovada', destinos: { video: null, carrossel: 'x' }, erro: { trabalho: 'roteiro', mensagem: 'O roteiro não saiu.' } }); }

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
  // What is on the right stays as it is when the list changes: the video does not start again and what she reads does not move, also with less above it.
  await fecharASala(p); await p.setViewportSize({ width: 1280, height: 600 }); await abrirNaSala(p, 'postagem', V.agendado); // low enough to have where to scroll when the piece above gets shorter
  await p.evaluate(async () => { const v = document.querySelector('#sec-postagem video'); v.muted = true; v.loop = true; v.dataset.eu = '1'; await v.play(); const d = document.querySelector('#sec-postagem .rolagem'); d.scrollTop = 1e6; window.__rolagem = d.scrollTop; window.__legenda = () => Math.round(document.querySelector('#sec-postagem .texto-post').getBoundingClientRect().top); window.__estava = window.__legenda(); });
  por('Chegou com o vídeo tocando', 'pronto-pra-postar', { postagem }); await p.waitForSelector('#sec-postagem .lado-lista :text("Chegou com o vídeo tocando")');
  store.salvar({ ...store.carregar(V.agendado), etapa: 'pronto-pra-postar', publicacao: null }); await p.waitForSelector('#sec-postagem [data-acao="postado"]');
  ok(await p.evaluate(() => { const v = document.querySelector('#sec-postagem video'); return v.dataset.eu === '1' && !v.paused && window.__rolagem > 0 && Math.abs(window.__legenda() - window.__estava) <= 1; }), 'a lista e a etapa mudaram: o vídeo continua tocando e o que ela lê fica no lugar'); await p.setViewportSize({ width: 1280, height: 720 });
  store.salvar({ ...store.carregar(V.agendado), etapa: 'agendado', publicacao: publicacao({ spc_yt: conta('esperando') }) }); await p.click('#sala-fechar'); ok(await p.evaluate(() => [...document.querySelectorAll('#sec-postagem video')].every(v => v.paused)), 'fechar a janela para o vídeo');
  // No sound without a picture: going to the list of the narrow window, or another window on top.
  const tocar = () => p.evaluate(async () => { const v = document.querySelector('#sec-postagem video'); v.muted = true; v.loop = true; await v.play(); }), parou = () => p.waitForFunction(() => document.querySelector('#sec-postagem video')?.paused ?? true, null, { timeout: 2500 });
  await p.setViewportSize({ width: 800, height: 700 }); await abrirNaSala(p, 'postagem', V.agendado); await tocar(); await p.click('#sec-postagem .voltar'); await ate(parou(), 'Voltar pra lista para o vídeo');
  await abrirNaSala(p, 'postagem', V.longa); await tocar(); await p.click(acao('postagem', 'abrir-conexoes')); await p.waitForSelector('#cerebro.aberta'); await ate(parou(), 'abrir o chefe por cima para o vídeo'); await p.keyboard.press('Escape');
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
// Signed in to Zernio.
async function comAsRedes(p) {
  fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify(daConta()));
  // The networks do not load: it asks again by itself, without hurry, and posting by hand is not what the screen pushes. Who took that way can come back.
  { const id = por('Sem as redes', 'aprovacao-pacote', { postagem }), forte = () => p.locator('#sec-postagem .forte:visible').allInnerTexts().then(l => l.join()); let pediu = [], falha = true; await p.route('**/api/redes', async x => { pediu.push(Date.now()); if (falha) return x.fulfill({ status: 502, json: { erro: 'O Zernio está instável agora. Tente de novo daqui a pouco.' } }); await x.continue(); });
    await p.reload(); await p.click(`#lista [data-item="${id}"]`); await p.waitForSelector('#sec-postagem .publicar .erro:has-text("instável")'); ok(await forte() === 'Tentar de novo' && await p.locator('#sec-postagem .publicar button:text-is("Postar na mão")').count() === 1, `as redes não carregaram: Tentar de novo é o botão forte, e Postar na mão fica discreto (${await forte()})`); ok(/As suas redes não carregaram\./.test(await p.innerText('#sec-postagem .barra-do-post')), 'e a barra diz por quê'); await captar(p, 'redes-nao-carregaram'); await p.setViewportSize({ width: 800, height: 700 }); await conferirBarra(p, 'post sem as redes', 'em 800x700'); await captar(p, 'redes-nao-carregaram-800'); await p.setViewportSize({ width: 1440, height: 900 });
    const n = pediu.length; await p.waitForTimeout(3000); ok(pediu.length === n, 'e não fica martelando'); await p.waitForTimeout(4500); ok(pediu.length === n + 1 && await visivel(p, '#sec-postagem .publicar .erro'), `uns 5 segundos depois, pede de novo sozinha, sem piscar (${pediu.length - n})`);
    await p.click('#sec-postagem .publicar button:text-is("Postar na mão")'); await etapaNaTela(p, id, 'pronto-pra-postar'); await p.waitForTimeout(700); await p.click('#sec-postagem button:text-is("Voltar e mudar")'); await ate(etapaNaTela(p, id, 'aprovacao-pacote'), 'foi pra Postar na mão: Voltar e mudar traz de volta, no vídeo também'); await p.waitForSelector('#sec-postagem .publicar .erro'); await p.waitForTimeout(700);
    falha = false; await p.unrouteAll({ behavior: 'wait' }); await p.route('**/api/redes', async x => { await new Promise(r => setTimeout(r, 2600)); await x.continue(); }); await p.click('#sec-postagem .barra-do-post button:text-is("Tentar de novo")');
    // An impatient click on "Tentar de novo" may land just as the button becomes the one that publishes.
    ok(await p.waitForFunction(() => { const b = document.querySelector('#sec-postagem .barra-do-post [data-acao="publicar"]'); return b && { espera: b.ariaDisabled === 'true' }; }).then(async r => (await r.jsonValue()).espera), 'Tentar de novo carregou: o botão de publicar espera um instante antes de responder'); await ate(p.waitForSelector('#sec-postagem .publicar input[data-conta]'), 'Tentar de novo carrega as redes'); await p.unrouteAll({ behavior: 'wait' }); fs.rmSync(store.pasta(id), { recursive: true, force: true }); await p.evaluate(() => window.ESC.lerEstado()); }
  // Two networks failed: solved the first one, the button of the second moves up under the mouse. It is another decision.
  await abrirNaSala(p, 'postagem', V.duasRedes); { const c = await caixa(p, acao('postagem', 'postar-na-mao')), x = c.x + c.width / 2, y = c.y + c.height * 0.88; await doisCliques(p, x, y, 250, async () =>
    ok(await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-acao="postar-na-mao"]')?.dataset.conta, [x, y]) === 'spc_ig', 'o botão da outra rede sobe pra baixo do mouse')); await p.waitForTimeout(700); }
  { const { spc_yt: a, spc_ig: b } = store.carregar(V.duasRedes).publicacao.contas; ok(a.status === 'manual' && b.status === 'falhou', `dois cliques numa rede que falhou não resolvem a outra (${a.status}, ${b.status})`); }
  await p.click(acao('postagem', 'postar-na-mao')); await ate((async () => { for (let i = 0; i < 50; i++) { if (store.carregar(V.duasRedes).publicacao.contas.spc_ig.status === 'manual') return; await p.waitForTimeout(100); } throw 0; })(), 'e um clique de verdade resolve a segunda');
  // The networks finished loading: nobody could have been clicking there, so the button answers at once.
  await p.route('**/api/redes', async x => { await new Promise(r => setTimeout(r, 1500)); await x.continue(); }); await p.reload(); await p.click(`#lista [data-item="${V.publicar}"]`); await p.waitForSelector('#sec-postagem .barra-do-post button:text-is("Carregando suas redes…")');
  ok(await p.waitForFunction(() => { const b = document.querySelector('#sec-postagem .barra-do-post [data-acao="publicar"]'); return b && { espera: b.ariaDisabled === 'true' }; }).then(async r => !(await r.jsonValue()).espera), 'carregadas as redes, o botão responde na hora'); await p.unrouteAll({ behavior: 'wait' });
  await abrirNaSala(p, 'postagem', V.publicar); await p.waitForSelector('#sec-postagem .publicar input[data-conta]');
  { const aviso = '#sec-postagem .aviso-sala:has-text("Pode haver um envio antigo")', marcar = async envioAnterior => { store.salvar({ ...store.carregar(V.publicar), envioAnterior }); await p.evaluate(() => window.ESC.lerEstado()); return visivel(p, aviso); };
    const r = [await marcar({ semResposta: true, servico: 'zernio' }), (await p.innerText(aviso)).trim(), await p.getAttribute(`${aviso} a`, 'href'), await marcar({ semResposta: false }), await marcar(undefined)];
    ok(r.join('|') === 'true|Pode haver um envio antigo no Zernio. A Oficina está conferindo. Antes de postar na mão, veja lá se ele ficou agendado.|https://zernio.com|false|false', `envio que ficou sem resposta avisa na aprovação, com o link, e só ele (${JSON.stringify(r)})`); }
  for (const [w, h] of TAMANHOS) { await p.setViewportSize({ width: w, height: h }); await conferirBarra(p, 'post pra publicar', `em ${w}x${h}`); }
  await p.click('#sec-postagem .barra-do-post button:text-is("Escolher onde postar")'); ok(await p.evaluate(() => { const r = document.activeElement.getBoundingClientRect(), c = document.querySelector('#sec-postagem .rolagem').getBoundingClientRect(); return document.activeElement.matches('.publicar input[data-conta]') && r.top >= c.top && r.bottom <= c.bottom; }) && store.carregar(V.publicar).etapa === 'aprovacao-pacote', 'sem rede marcada, o botão leva até "Onde postar" e não publica'); await p.setViewportSize({ width: 1440, height: 900 }); await p.check('#sec-postagem .publicar .rede:has-text("YouTube") input'); ok(await visivel(p, '#sec-postagem .barra-do-post button:text-is("Publicar")'), 'marcada a rede, o botão publica');
  await p.check('#sec-postagem [data-quando="agendar"]'); await p.fill('#sec-postagem [data-campo="quando"]', ''); await p.click('#sec-postagem .barra-do-post button:text-is("Escolher dia e hora")'); ok(await p.evaluate(() => document.activeElement.matches('[data-campo="quando"]')) && store.carregar(V.publicar).etapa === 'aprovacao-pacote', 'agendar sem hora leva até o campo da hora');
  await p.fill('#sec-postagem [data-campo="quando"]', '2020-01-01T10:00'); ok(await visivel(p, '#sec-postagem .barra-do-post button:text-is("Escolher outro horário")'), 'com a data no passado, o botão pede outra'); await p.click('#sec-postagem .barra-do-post button'); ok(await p.evaluate(() => document.activeElement.matches('[data-campo="quando"]')) && store.carregar(V.publicar).etapa === 'aprovacao-pacote', 'e leva até ela'); await p.check('#sec-postagem [data-quando="agora"]'); await captar(p, 'postagem');
  await clicar(p, 'postagem', V.publicar, 'publicar', async () => { await dizerQueSim(p); await nota(V.publicar, 'aprovado pra publicar'); });
  // A carousel that no connected network takes, and one whose pictures failed.
  if (!app.desenhista.banco.ler().estilos.some(e => e.versao)) estiloPronto(app, 'Caderno');
  await p.route('**/api/redes', async x => { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, contas: j.contas.filter(c => c.plataforma === 'youtube') } }); });
  const { id } = await chamar('api/carrosseis', { de: 'tema', texto: 'Só no YouTube', objetivo: 'ensinar', chamada: { para: 'seguir' } }); await etapaNaTela(p, id, 'aprovacao-pacote'); await abrirNaSala(p, 'postagem', id); await p.waitForSelector('#sec-postagem .rede.desligada');
  ok(await visivel(p, '#sec-postagem .barra-do-post button:text-is("Postar na mão")') && await p.locator('#sec-postagem button:text-is("Postar na mão")').count() === 1, 'nenhuma rede aceita o carrossel: o botão principal é Postar na mão');
  await p.route(`**/api/carrosseis/${id}`, async x => { const j = await (await x.fetch()).json(); await x.fulfill({ json: { ...j, erro: 'As imagens não saíram.', pendente: true, revisao: j.revisao + 1 } }); }); await p.reload(); await p.click(`#lista [data-item="${id}"]`); await p.waitForSelector(acao('postagem', 'refazer-imagens')); await p.waitForTimeout(300);
  ok(await p.evaluate(() => [...document.querySelectorAll('#sec-postagem .forte')].filter(x => x.checkVisibility()).map(x => x.textContent).join()) === 'Tentar de novo', 'imagens que falharam: só o Tentar de novo é forte'); await p.unrouteAll({ behavior: 'wait' });
  await clicar(p, 'postagem', V.agendado, 'cancelar-agendamento', async () => { await p.click('#conferir-sim'); await nota(V.agendado, 'agendamento cancelado'); });
  await clicar(p, 'postagem', V.redeA, 'tentar-rede', () => nota(V.redeA, 'tentar de novo numa rede')); await clicar(p, 'postagem', V.redeB, 'postar-na-mao', () => nota(V.redeB, 'postado na mão'));
  // The hour is gone. One network: asks first, and says that it is now; "não" sends nothing.
  { const ontem = new Date(Date.now() - 86_400_000).toISOString(), contas = [{ id: 'spc_yt', plataforma: 'youtube', usuario: 'Teste' }], id = por('Rede com a hora passada', 'aguardando-numeros', { postagem, analise: { proxima: null, leituras: [] }, publicacao: publicacao({ spc_yt: conta('falhou'), spc_ig: conta('publicado', { plataforma: 'instagram' }) }, { pedido: { contas, quando: ontem }, publicadoEm: ontem }) });
    const mandou = [], ver = r => { if (r.method() === 'POST' && r.url().includes(`${id}/evento`)) mandou.push(r.postDataJSON()); }; p.on('request', ver); let disse = ''; await abrirNaSala(p, 'postagem', id);
    p.once('dialog', d => { disse = d.message(); d.dismiss(); }); await p.click(acao('postagem', 'tentar-rede')); await p.waitForTimeout(700); ok(/Vai publicar agora\./.test(disse) && !mandou.length && store.carregar(id).etapa === 'aguardando-numeros', `rede com a hora passada: pergunta antes, e "não" deixa como estava (${disse})`);
    aceitar(p); await p.click(acao('postagem', 'tentar-rede')); await ate(nota(id, 'enviado'), 'e "sim" publica na hora'); ok(mandou.length === 1 && mandou[0].agora === true && zernio.publicadosNaHora.includes(zernio.posts.at(-1).id), 'com a confirmação junto do pedido'); p.off('request', ver);
    // The whole post: nothing to try again, only another hour to choose.
    const todo = por('Post com a hora passada', 'publicando', { postagem, erro: { sala: 'postagem', mensagem: 'A hora marcada já passou. Volte pra aprovação e escolha outra.', em: Date.now() }, publicacao: publicacao({ spc_yt: conta('enviando', { postId: null }) }, { pedido: { contas, quando: ontem }, postIds: [], pendentes: ['spc_yt'] }) });
    await abrirNaSala(p, 'postagem', todo); await p.waitForSelector('#sec-postagem .erro:has-text("A hora marcada já passou")'); ok(!(await visivel(p, acao('postagem', 'tentar'))) && await p.locator('#sec-postagem .forte:visible').allInnerTexts().then(l => l.join()) === 'Voltar pra aprovação', 'post com a hora passada: um botão só, Voltar pra aprovação'); await captar(p, 'hora-passou');
    await p.click(acao('postagem', 'voltar-pra-aprovacao')); await etapaNaTela(p, todo, 'aprovacao-pacote'); await p.waitForSelector('#sec-postagem .publicar input[data-conta]'); await p.check('#sec-postagem .publicar .rede:has-text("YouTube") input');
    ok(await visivel(p, '#sec-postagem .erro:text-is("A hora marcada já passou. Escolha outra.")') && await visivel(p, '#sec-postagem .barra-do-post button:text-is("Escolher outro horário")') && await p.isChecked('#sec-postagem [data-quando="agendar"]'), 'e na aprovação ela escolhe outra, com Agendar já marcado'); await captar(p, 'hora-passou-aprovacao'); }
}
// Every room, with everything it has.
async function salas(p) {
  for (const [w, h] of [[1440, 900], [800, 700]]) { await p.setViewportSize({ width: w, height: h }); for (const s of ['pesquisa', 'roteiro', 'edicao', 'postagem', 'analise']) { await abrirNaSala(p, s); await p.waitForTimeout(150); await captar(p, `${s}-${w}`); await cabe(p, `${s} em ${w}x${h}`); } await fecharASala(p); await captar(p, `coluna-${w}`); }
}
// Names of 60 thousand letters with no space to break the line at: the column, the lists and the titles only have the start of them.
async function compridos(p) {
  const nome = `Comprido${'é'.repeat(60_000)}`, vai = (etapa, mais, opcoes) => { const id = por(`Comprido ${etapa}`, etapa, mais, opcoes); store.salvar({ ...store.carregar(id), tema: nome }); return id; };
  const pastaLonga = banco.salvarPastas([...banco.pastas(), { nome, sobre: nome }]).at(-1).id, FEITO = { postagem, analise: { proxima: null, leituras: [leitura('7d', { aprendizado: nome, decisao: null })] } };
  const itens = [['pesquisa', vai('escolha-referencia', { pesquisa: { referencias } })], ['pesquisa', `pasta:${pastaLonga}`], ['roteiro', vai('aprovacao-roteiro', { roteiro })], ['edicao', vai('escolhas-edicao')], ['edicao', vai('aprovacao-video', {}, { previa: true })], ['postagem', vai('aprovacao-pacote', { postagem })], ['analise', vai('concluido', FEITO)], ['roteiro', (id => { store.salvar({ ...store.carregar(id), tema: nome }); return id; })(por('Comprido entre três', 'aprovacao-roteiro', tres))]];
  await p.reload(); await p.waitForSelector('#lista [data-abrir]:has-text("Comprido")');
  for (const [w, h] of [[1440, 900], [800, 700]]) {
    await p.setViewportSize({ width: w, height: h });
    ok(await p.evaluate(() => { const c = document.querySelector('#painel'); return c.scrollWidth <= c.clientWidth && [...document.querySelectorAll('#lista b')].every(b => b.textContent.length <= 91); }), `coluna em ${w}x${h}: os nomes compridos mostram só o começo`);
    for (const [sala, id] of itens) {
      await abrirNaSala(p, sala, id); await p.waitForTimeout(120); await cabe(p, `${sala}, ${id.slice(0, 26)} em ${w}x${h}`);
      const r = await p.evaluate(s => { const t = document.querySelector(`${s} .nome-pasta`), i = document.querySelector(`${s} .nome-inteiro`); return { titulo: t.textContent.length, inteiro: i?.textContent.length, alto: i?.getBoundingClientRect().height ?? 0 }; }, `#sec-${sala}`);
      ok(r.titulo <= 201 && r.inteiro === nome.length && r.alto <= 150, `${sala}, ${id.slice(0, 26)} em ${w}x${h}: o título tem o começo e a caixa tem tudo (${JSON.stringify(r)})`);
    }
    await captar(p, `comprido-${w}`); await fecharASala(p);
  }
  // Low window: the title is in one line and the whole name in a small box, without taking the player or the button out of sight.
  const [, editado] = itens[4];
  for (const [w, h] of [[1366, 600], [800, 600]]) {
    await p.setViewportSize({ width: w, height: h }); await abrirNaSala(p, 'edicao', editado); await p.waitForTimeout(400); await cabe(p, `edicao em ${w}x${h}`);
    const r = await p.evaluate(() => { const c = s => document.querySelector(`#sec-edicao ${s}`), q = s => c(s).getBoundingClientRect(), rola = q('.rolagem'), i = c('.nome-inteiro'), v = q('.nome-inteiro'), dentro = x => x.top >= rola.top - 1 && x.bottom <= rola.bottom + 1;
      return { baixa: document.querySelector('#sec-edicao').classList.contains('pouca-altura'), caixa: Math.round(v.height), rola: i.scrollHeight > i.clientHeight, caixaAVista: dentro(v), verMaior: dentro(q('[data-acao="previa"]')), botao: q('.barra-do-post button.forte').bottom <= document.querySelector('.sala-caixa').getBoundingClientRect().bottom }; });
    ok(r.baixa && r.caixa >= 30 && r.caixa <= 60 && r.rola && r.caixaAVista && r.verMaior && r.botao, `edicao em ${w}x${h}: o nome inteiro cabe numa caixa menor, com Ver maior e o botão à vista (${JSON.stringify(r)})`); await captar(p, `comprido-baixa-${w}`); await fecharASala(p);
  }
  // Two versions of the same long title: what tells them apart is on the screen wherever a list shows them.
  const titulo = 'Como uma dona de salão de bairro parou de perder cliente só porque passou a confirmar o horário na véspera', versoes = [titulo, `${titulo} (versão 2)`];
  versoes.forEach((tema, i) => { for (const [etapa, mais, opcoes] of [['aprovacao-video', {}, { previa: true }], ['concluido', { postagem }]]) { const id = por(`Versão ${i} ${etapa}`, etapa, mais, opcoes); store.salvar({ ...store.carregar(id), tema }); } });
  { const e = JSON.parse(fs.readFileSync(path.join(store.pasta('versao-1-concluido'), 'edit', 'escolhas.json'), 'utf8')); fs.writeFileSync(path.join(store.pasta('versao-1-concluido'), 'edit', 'escolhas.json'), JSON.stringify({ ...e, respostas: { ...e.respostas, musica: 'Sem música' } })); } // another style, so that both have a card
  await p.reload(); await p.waitForSelector('#lista [data-abrir]:has-text("(versão 2)")');
  const oFimAparece = async (onde, s) => { await p.locator(s, { hasText: '(versão 2)' }).first().scrollIntoViewIfNeeded(); const r = await p.evaluate(sel => [...document.querySelectorAll(sel)].filter(b => b.checkVisibility() && b.textContent.includes('(versão 2)')).map(b => { const t = b.firstChild, f = document.createRange(); f.setStart(t, t.data.lastIndexOf('(versão 2)')); f.setEnd(t, t.data.length); const a = f.getBoundingClientRect(), c = b.getBoundingClientRect(); return a.height > 0 && a.bottom <= c.bottom + 2 && a.right <= c.right + 1; }), s); ok(r.length > 0 && r.every(Boolean), `${onde}: dá pra ver qual é a versão 2 (${r})`); };
  for (const [w, h] of [[1440, 900], [960, 800], [800, 700]]) {
    await p.setViewportSize({ width: w, height: h }); await oFimAparece(`coluna em ${w}x${h}`, '#lista b'); await abrirNaSala(p, 'edicao'); if (await visivel(p, '#sec-edicao .voltar')) await p.click('#sec-edicao .voltar'); await oFimAparece(`lista da Edição em ${w}x${h}`, '#sec-edicao .pasta b'); await abrirNaSala(p, 'edicao', itens[3][1]); await oFimAparece(`galeria em ${w}x${h}`, '#sec-edicao .estilo b'); await captar(p, `versoes-${w}`); await fecharASala(p);
    await p.click('[data-acao-lista="historico"]'); await oFimAparece(`Prontos em ${w}x${h}`, '#hist-lista b'); await p.click('#hist-fechar');
  }
}

const partes = { largas, salas }, so = process.argv[2]?.split(',');
await Promise.all(Object.entries(partes).filter(([k]) => !so || so.includes(k)).map(async ([k, fn]) => passo(k, fn, await novaPagina())));
if (!so || so.includes('redes')) await passo('redes', comAsRedes, page);
if (!so || so.includes('compridos')) await passo('compridos', compridos, await novaPagina()); // alone and last: the long names would be in every list
await zernio.fechar(); await terminar();
