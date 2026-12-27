// Smoke test of the single stop of a carousel: changing the slides by hand and in writing, undoing, the captions, refusing and
// coming back, downloading, posting by hand and publishing. Fake Claude and Zernio, real HyperFrames, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { escreverPNG } from '../lib/png.mjs';
import { config as daConta, iniciar } from '../tests/fixtures/zernio-de-envios.mjs';
import { abrir, abrirNaSala, captura, dizerQueSim, escolherArquivo, estiloPronto, fecharASala, pastaTemporaria } from './comum.mjs';

const dados = pastaTemporaria('aprovacao'), zernio = await iniciar();
Object.assign(process.env, { OFC_ZERNIO_URL: zernio.base, OFC_ZERNIO_LOGIN_URL: zernio.z.login, OFC_RELOGIO_MS: '700', OFC_PRAZO_48H_MS: '1500', OFC_PRAZO_7D_MS: '4000' });
const { app, page, ok, esperar, ate, url, terminar } = await abrir({ dados, viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(60_000); // the pictures are really drawn: one took 14.5 s with the computer busy, and here they queue up
const P = '#sec-postagem', visivel = s => page.locator(s).first().isVisible(), captar = nome => page.screenshot({ path: captura(`fumaca-aprovacao-${nome}`) });
const chamar = async (caminho, corpo) => { const r = await fetch(url + caminho, corpo === undefined ? {} : { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(corpo) }), b = await r.json(); if (!r.ok) throw new Error(b.erro); return b; };
const etapaDe = (id, etapas, timeout = 90_000) => page.waitForFunction(([i, e]) => e.includes(window.ESC.ultimoEstado?.videos.find(v => v.id === i)?.etapa), [id, [etapas].flat()], { timeout });
const doServidor = () => chamar(`api/carrosseis/${id}`), imagem = () => page.getAttribute(`${P} .slide-atual img`, 'src');
const campo = nome => `${P} [data-campo-slide="${nome}"]`, irPro = n => page.click(`${P} .tira [data-slide] >> nth=${n - 1}`);
// The picture on screen is the one of the server and nothing is still coming out.
const assentar = () => esperar(async i => { const c = await (await fetch(`/api/carrosseis/${i}`)).json(), img = document.querySelector('#sec-postagem .slide-atual img'), b = document.querySelector('#sec-postagem [data-acao="aprovar"]'); return !c.pendente && b && !b.disabled && img?.complete && img.naturalWidth === 1080 && c.slides.some(s => img.src.includes(`v=${s.digital}`)); }, id, 90_000);
const lerZip = arq => { const b = fs.readFileSync(arq), nomes = []; let p = 0; const arquivos = {}; while (b.readUInt32LE(p) === 0x04034b50) { const t = b.readUInt32LE(p + 18), n = b.readUInt16LE(p + 26), x = b.readUInt16LE(p + 28), nome = b.toString('utf8', p + 30, p + 30 + n); nomes.push(nome); arquivos[nome] = b.subarray(p + 30 + n + x, p + 30 + n + x + t); p += 30 + n + x + t; } return { nomes, arquivos }; };
const foto = path.join(dados, 'mesa.png'); fs.writeFileSync(foto, escreverPNG(1200, 1500, (x, y) => [40 + (x >> 4), 90 + (y >> 5), 120]));
const novo = async texto => (await chamar('api/carrosseis', { de: 'tema', texto, objetivo: 'ensinar', chamada: { para: 'seguir' } })).id;
let passo = 'abrir', id;
try {
  await chamar('api/ideias').catch(() => {}); const outro = estiloPronto(app, 'Caderno'), noite = estiloPronto(app, 'Noite', { fundo: '#1c1a17', texto: '#f4efe4' }); void outro;
  id = await novo('Organizar a semana'); await page.goto(url); await page.waitForSelector('#novo-carrossel', { timeout: 5000 }); await etapaDe(id, 'aprovacao-pacote');
  await page.click(`#lista [data-item="${id}"]:has-text("Aprovar carrossel")`); await page.waitForSelector(`${P} .slide-atual img`, { timeout: 5000 }); await assentar();
  ok(await page.locator(`${P} .tira [data-slide]`).count() === 6, 'a tela mostra os seis slides'); ok(/1 de 6/.test(await page.innerText(`${P} .slide-atual`)), 'e começa na capa');
  ok(await visivel(`${P} .ideia:has-text("Legenda 01")`) && await page.locator(`${P} .numeros-ideias button`).count() === 3, 'com as três legendas embaixo');
  ok(await page.locator(`${P} [data-acao="aprovar"]`).count() === 1, 'e um botão de aprovar só'); await captar('1280');

  passo = 'texto à mão';
  let antes = await imagem(); await page.fill(campo('titulo'), 'Título corrigido');
  ok(await page.isDisabled(`${P} [data-acao="aprovar"]`), 'digitou, o aprovar desliga na hora');
  await page.waitForFunction(a => document.querySelector('#sec-postagem .slide-atual img')?.getAttribute('src') !== a, antes); await assentar(); ok(true, 'a imagem se refaz sozinha e o aprovar volta');
  await page.click(campo('titulo')); await page.keyboard.press('End'); await page.keyboard.type(' com espaço '); await page.waitForTimeout(2600); await page.keyboard.type('e mais');
  ok(await page.inputValue(campo('titulo')) === 'Título corrigido com espaço e mais', 'a leitura do estado não apaga o texto nem tira o cursor'); await assentar();
  await page.fill(campo('titulo'), 'Um título comprido demais pra caber aqui dentro desta capa, muito além do que o estilo aceita'); await page.waitForSelector(`${P} .aviso-do-slide:has-text("não coube")`); ok(true, 'texto que não cabe mostra o motivo em cima do slide');
  ok(await visivel(`${P} .conta-letras.passou`), 'e a contagem de letras acusa'); await page.fill(campo('titulo'), 'Título corrigido'); await assentar();
  await irPro(2); await page.waitForSelector(campo('itens')); await page.fill(campo('itens'), 'Primeiro <b>item</b>\nSegundo item'); await assentar();
  { const l = (await doServidor()).slides[1].campos.itens.join('|'); ok(l === 'Primeiro <b>item</b>|Segundo item', 'lista: um item por linha, e código vira texto: ' + l); }
  ok(await visivel(`${P} button:text-is("Refazer as legendas")`), 'mudou os slides, a tela oferece refazer as legendas');

  passo = 'ordem';
  const ids = async () => (await doServidor()).slides.map(s => s.id), ordem0 = await ids();
  await irPro(1); ok(!(await page.locator(`${P} [data-slide-acao="tirar"]:not(:disabled)`).count()), 'a capa não sai nem muda de lugar');
  await irPro(3); await page.click(`${P} [data-slide-acao="antes"]`); await assentar(); ok((await ids()).join() === [ordem0[0], ordem0[2], ordem0[1], ...ordem0.slice(3)].join(), 'dá pra mudar a ordem');
  ok(/2 de 6/.test(await page.innerText(`${P} .slide-atual`)), 'o slide que você moveu continua na tela');
  await irPro(5); await page.click(`${P} [data-slide-acao="tirar"]`); await assentar(); ok((await ids()).length === 6, 'tirar um slide com texto pergunta antes');
  page.once('dialog', d => d.accept()); await page.click(`${P} [data-slide-acao="tirar"]`); await assentar(); ok((await ids()).length === 5 && !(await ids()).includes(ordem0[4]), 'dá pra tirar um slide');
  await irPro(4); await page.selectOption(`${P} [data-novo-slide]`, 'frase'); await page.waitForSelector(campo('frase')); ok(/5 de 6/.test(await page.innerText(`${P} .slide-atual`)), 'o slide novo entra depois do que está na tela, e já abre');
  await page.waitForSelector(`${P} .aviso-do-slide:has-text("Falta o texto")`); await page.fill(campo('frase'), 'Semana boa começa no domingo.'); await assentar();

  passo = 'imagem';
  await irPro(1); antes = await imagem(); await escolherArquivo(page, `${P} [data-arquivo="foto-do-slide"]`, foto); await page.waitForFunction(a => document.querySelector('#sec-postagem .slide-atual img')?.getAttribute('src') !== a, antes); await assentar();
  ok((await doServidor()).slides[0].foto === 'f1' && (await chamar('api/fotos')).length === 1, 'arquivo novo entra nas suas fotos e já é usado');
  await page.click(`${P} [data-slide-acao="sem-imagem"]`); await assentar(); ok((await doServidor()).slides[0].foto === null, 'dá pra deixar sem imagem');
  await page.click(`${P} [data-ferramenta="fotos"]`); await page.click(`${P} .fotos-pra-escolher [data-usar-foto="f1"]`); await assentar(); ok((await doServidor()).slides[0].foto === 'f1', 'dá pra escolher uma foto da sua coleção');
  await captar('foto');

  passo = 'baixar';
  { const [d] = await Promise.all([page.waitForEvent('download'), page.click(`${P} [data-acao="baixar-slides"]`)]), z = lerZip(await d.path()), c = await doServidor(), pasta = app.carrosseis.pasta(id, 'slides');
    ok(z.nomes.join() === 'slide-01.png,slide-02.png,slide-03.png,slide-04.png,slide-05.png,slide-06.png,legenda.txt' && c.slides.every((s, i) => z.arquivos[`slide-0${i + 1}.png`].equals(fs.readFileSync(path.join(pasta, `${s.digital}.png`)))), 'o arquivo baixado tem a ordem da tela, sem o slide tirado'); }

  passo = 'pedido por escrito';
  await irPro(2); const textos = async () => (await doServidor()).slides.map(s => JSON.stringify(s.campos)), t0 = await textos(), legendas = () => app.caixa.store.carregar(id).postagem.opcoes.map(o => o.legenda).join('|'), l0 = legendas();
  await page.click(`${P} button:text-is("Modificar os slides")`); await page.fill(`${P} [data-rascunho^="pedido-"]`, 'deixa mais direto'); ok(await page.isChecked(`${P} [data-alcance="slide"]`), 'o pedido vale pro slide da tela');
  await page.click(`${P} button:text-is("Pedir a mudança")`); await page.waitForFunction(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).etapa !== 'aprovacao-pacote', id); ok(await visivel(`${P} .slide-atual img`) && await visivel(`${P} .trabalho`), 'enquanto muda, os slides continuam na tela');
  await etapaDe(id, 'aprovacao-pacote'); await assentar(); const t1 = await textos();
  ok(t1.every((t, i) => (i === 1 ? /Texto mudado/.test(t) : t === t0[i])) && legendas() === l0, 'só o slide citado muda, e as legendas ficam');
  await irPro(1); await page.fill(campo('titulo'), 'Mudei à mão depois'); await assentar(); let pergunta = ''; page.once('dialog', d => { pergunta = d.message(); d.dismiss(); }); await page.click(`${P} button:text-is("Desfazer")`); await page.waitForTimeout(400); await assentar();
  ok(/à mão/.test(pergunta) && /Mudei à mão depois/.test((await textos())[0]) && /Texto mudado/.test((await textos())[1]), 'Desfazer avisa que o que você mudou à mão também volta, e dá pra desistir');
  await irPro(2); page.once('dialog', d => d.accept()); await page.click(`${P} button:text-is("Desfazer")`); await page.waitForFunction(() => !/Texto mudado/.test(document.querySelector('#sec-postagem [data-campo-slide]')?.value || '')); await assentar(); ok((await textos()).join() === t0.join() && legendas() === l0, 'Desfazer devolve os slides');
  passo = 'limite do Claude no meio';
  process.env.OFC_TEST_MODO = 'limite'; await page.click(`${P} button:text-is("Modificar os slides")`); await page.fill(`${P} [data-rascunho^="pedido-"]`, 'mais curto'); await page.click(`${P} button:text-is("Pedir a mudança")`);
  await page.waitForSelector(`${P} .erro:has-text("limite de uso")`); ok(await visivel(`${P} button:text-is("Tentar de novo")`) && await visivel(`${P} button:text-is("Desfazer")`), 'se o Claude falhar, dá pra tentar de novo ou desfazer');
  delete process.env.OFC_TEST_MODO; await page.click(`${P} button:text-is("Desfazer")`); await etapaDe(id, 'aprovacao-pacote'); await assentar(); ok((await textos()).join() === t0.join() && legendas() === l0, 'e desfazer volta pra tela de aprovação, igual antes');

  passo = 'pedido que é do estilo';
  process.env.OFC_TEST_CARROSSEL = JSON.stringify({ MUDAR: { slides: [], arte: [], doEstilo: 'Fundo escuro é do estilo, não deste carrossel.' } });
  await page.click(`${P} button:text-is("Modificar os slides")`); await page.fill(`${P} [data-rascunho^="pedido-"]`, 'fundo escuro'); await page.click(`${P} button:text-is("Pedir a mudança")`);
  await page.waitForSelector(`${P} .aviso-sala:has-text("Fundo escuro é do estilo")`); delete process.env.OFC_TEST_CARROSSEL; await assentar(); ok((await textos()).join() === t0.join(), 'pedido que é do estilo não mexe nos slides e avisa');
  ok(await page.locator('#aviso').isHidden(), 'nenhum aviso de "está pronto" na frente de quem já está olhando');
  await page.click(`${P} button:text-is("Mudar o estilo")`); await page.waitForFunction(() => /^Caderno/.test(document.querySelector('#sec-edicao .slide-exemplo') ? document.querySelector('#sec-edicao h2, #sec-edicao h3').textContent : '')); ok(true, 'e o botão leva pro estilo dele');
  await abrirNaSala(page, 'postagem', id); await assentar();

  passo = 'trocar o estilo';
  antes = await imagem(); await page.selectOption(`${P} [data-trocar-estilo]`, noite); await page.waitForFunction(a => document.querySelector('#sec-postagem .slide-atual img')?.getAttribute('src') !== a, antes); await assentar(); ok((await doServidor()).estilo.nome === 'Noite' && (await textos()).join() === t0.join(), 'troca o estilo inteiro sem mexer nos textos');
  await page.click(`${P} button:text-is("Trocar o objetivo ou a chamada")`); ok(await page.isChecked('[data-objetivo="ensinar"]') && !(await visivel('#nc-tema')), 'trocar o objetivo abre a janela com o de agora'); await page.keyboard.press('Escape');

  passo = 'legendas';
  await page.click(`${P} [data-modificar="${id}/0"]`); await page.fill(`${P} .mudanca textarea`, 'mais curta'); await page.click(`${P} [data-post="modificar"]`); await etapaDe(id, 'postagem').catch(() => {}); await etapaDe(id, 'aprovacao-pacote'); await assentar(); ok((await textos()).join() === t0.join(), 'mudar uma legenda não mexe nos slides');
  await page.click(`${P} button:text-is("Refazer as legendas")`); await page.waitForFunction(i => { const v = window.ESC.ultimoEstado.videos.find(x => x.id === i); return v.etapa === 'aprovacao-pacote' && !v.carrossel.legendasVelhas; }, id); await assentar(); ok(!(await visivel(`${P} button:text-is("Refazer as legendas")`)), 'legendas novas, o botão some');

  passo = 'digitou e clicou na legenda em seguida';
  { await irPro(1); const titulo = await page.inputValue(campo('titulo')); process.env.OFC_TEST_MODO = 'limite'; await page.click(`${P} [data-modificar^="${id}/"]:visible`); await page.fill(`${P} .mudanca textarea`, 'mais curta'); await page.fill(campo('titulo'), 'Digitado na última hora');
    await page.click(`${P} [data-post="modificar"]`); await page.waitForSelector(`${P} .erro:has-text("limite de uso")`); await page.waitForTimeout(900); delete process.env.OFC_TEST_MODO; await page.click(`${P} button:text-is("Tentar de novo")`); await etapaDe(id, 'aprovacao-pacote'); await assentar(); ok(/Digitado na última hora/.test((await textos())[0]), 'o texto digitado antes de clicar na legenda não se perde');
    await page.fill(campo('titulo'), titulo); await assentar(); }

  passo = 'recusar e voltar';
  await page.click(`${P} button:text-is("Recusar o carrossel")`); await etapaDe(id, 'cancelado'); await fecharASala(page); await page.click('#lista [data-chave="cancelados"]:has-text("Cancelados (1)")'); await page.click('#sec-edicao button:text-is("Voltar pro carrossel")'); await etapaDe(id, 'aprovacao-pacote');
  await page.click('#sec-edicao .foi [data-abrir="postagem"]'); await assentar(); ok((await textos()).join() === t0.join(), 'recusado, volta de Cancelados pra mesma tela'); ok(await page.locator('#aviso').isHidden(), 'abriu o carrossel, o aviso dele sai da frente');
  passo = 'aprovar pra postar na mão';
  await page.click(`${P} button:text-is("Aprovar")`); await etapaDe(id, 'pronto-pra-postar'); await page.waitForSelector(`${P} button:text-is("Já postei")`); ok(/Baixe os slides, copie a legenda e poste\. Depois, avise aqui\./.test(await page.innerText(`${P} .barra-do-post`)), 'aprovado pra postar na mão, a barra diz o que fazer'); ok(!(await page.locator(`${P} [data-campo-slide]`).count()) && await visivel(`${P} .slide-atual img`), 'aprovado, os slides ficam só pra ver');
  await page.click(`${P} button:text-is("Voltar e mudar")`); await etapaDe(id, 'aprovacao-pacote'); await page.waitForSelector(campo('titulo')); ok(true, '"Voltar e mudar" reabre a aprovação'); await assentar();

  passo = 'o envio anterior no ar';
  { const loja = app.orquestrador.store, por_ = envioAnterior => loja.salvar({ ...loja.carregar(id), envioAnterior }); por_({ semResposta: false, em: 1, saiu: { em: new Date(Date.now() - 3600e3).toISOString(), redes: [{ plataforma: 'instagram', usuario: '@teste' }] }, registro: { nome: `${id}:1`, contas: {} } });
    await page.waitForSelector(`${P} .barra-do-post [data-acao="ja-saiu"]`); ok(!(await page.locator(`${P} [data-campo-slide]`).count()) && await visivel(`${P} .slide-atual img`) && !(await page.locator(`${P} .publicar, ${P} [data-acao="recusar-carrossel"]`).count()), 'o envio anterior saiu: os slides ficam só pra ver, com Já saiu');
    await page.waitForTimeout(700); await page.click(`${P} [data-acao="publicar-mesmo-assim"]`); await page.click('#conferir-sim'); await page.waitForSelector(campo('titulo')); ok(true, 'e Publicar mesmo assim reabre a aprovação'); por_(undefined); await page.evaluate(() => window.ESC.lerEstado()); await assentar(); }

  passo = 'duas páginas';
  { // The same carousel approved in another page before the title of this one was kept: back there, it is not the old title that goes out.
    const titulo = async () => (await doServidor()).slides[0].campos.titulo, era = await titulo(), sai = async () => { await chamar(`api/videos/${id}/evento`, { tipo: 'aprovou' }); await page.evaluate(() => window.ESC.lerEstado()); await page.waitForTimeout(1500); };
    await irPro(1); await page.fill(campo('titulo'), 'Título dela'); await sai(); ok(await titulo() === era, 'fora da aprovação, o título não é guardado'); await chamar(`api/videos/${id}/evento`, { tipo: 'voltar-pra-aprovacao' }); await etapaDe(id, 'aprovacao-pacote'); await esperar(async i => (await (await fetch(`/api/carrosseis/${i}`)).json()).slides[0].campos.titulo === 'Título dela', id, 10_000).then(() => ok(true, 'de volta, ele vai pro servidor'), () => ok(false, `de volta, ele vai pro servidor`));
    await assentar(); ok(await page.inputValue(campo('titulo')) === await titulo(), 'e a tela mostra o que está guardado');
    // Typed here with the cursor still in it, then changed in the other page: what is on the screen is what is kept.
    await chamar(`api/carrosseis/${id}/mudar`, { tipo: 'texto', slide: 's1', campos: { titulo: 'Mudado na outra' } }); await page.waitForTimeout(2200); await assentar(); ok(await page.inputValue(campo('titulo')) === 'Mudado na outra', `o último que escreveu é o que fica, e é o que se vê (${await page.inputValue(campo('titulo'))})`);
    const { slides } = await doServidor(), n = slides.findIndex(x => x.campos.itens); await irPro(n + 1); await page.fill(campo('itens'), 'Um item dela\nOutro item'); await chamar(`api/carrosseis/${id}/mudar`, { tipo: 'tirar', slide: slides[n].id }); await ate(page.waitForSelector(`${P} .sem-lugar:has-text("Outro item")`, { timeout: 8000 }), 'slide tirado na outra página: o texto dela aparece pra copiar'); await assentar(); await page.click(`${P} [data-slide-acao="fechar-sem-lugar"]`); }
  passo = 'publicar';
  fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify(daConta())); await page.waitForSelector(`${P} .publicar .rede`);
  ok(await page.isDisabled(`${P} .rede:has-text("YouTube") input`) && /não recebe carrossel/.test(await page.innerText(`${P} .publicar`)), 'rede que não recebe carrossel fica desligada, com o motivo'); ok(/sem música/.test(await page.innerText(`${P} .publicar`)), 'o Instagram avisa que sai sem música');
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); ok(await page.evaluate(() => { const p = document.querySelector('.sala-caixa').getBoundingClientRect(), c = document.querySelector('#sala-corpo'); return p.left >= 0 && p.right <= innerWidth && c.scrollWidth <= c.clientWidth; }), 'no celular nada sai pra fora da tela'); await captar('390');
  await page.evaluate(() => { document.querySelector('#sala-corpo').scrollTop = 1e6; }); await captar('390-fim'); await page.setViewportSize({ width: 1280, height: 800 }); await captar('publicar');
  for (const rede of ['TikTok', 'Instagram']) await page.check(`${P} .rede:has-text("${rede}") input`);
  await page.click(`${P} button:text-is("Publicar")`); { const q = await dizerQueSim(page); ok(/Vai sair agora no TikTok \(@teste\) e no Instagram \(@teste\)\./.test(q), `a pergunta diz onde vai sair (${q})`); } await etapaDe(id, ['aguardando-numeros', 'analise', 'concluido']);
  ok(zernio.posts.length === 1 && zernio.posts[0].media.length === 5 && zernio.posts[0].media.map(m => Number(m.url.split('_').pop())).every((n, i, l) => !i || n > l[i - 1]), 'sai um post só, com as cinco imagens na ordem');
  await etapaDe(id, 'concluido'); ok((await page.evaluate(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).analise.leituras.map(l => l.marco).join(), id)) === '48h,7d', 'e a Análise lê os números de 48 horas e de 7 dias');
} catch (e) { ok(false, `parou em "${passo}": ${String(e.message).split(/\r?\n/)[0]}`); await captar('erro').catch(() => {}); }
await zernio.fechar(); await terminar();
