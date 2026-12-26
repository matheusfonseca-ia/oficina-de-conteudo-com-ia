// Smoke test of the screens with the editing on the student's computer (config.json, `edicao: "no-computador"`): linking it, the recordings that are there in the
// place of a file that goes up, a file dropped on the page, a video that waits for the computer, a change asked with it off, the preview that waits, the two
// versions different, no space on the server, turning it off, the phone, and the mode turned off and on with a video in the middle. The real server and the fake
// computer (tests/fixtures/computador-falso.mjs); the clock of the server is what is moved, so nobody waits a minute for a computer to be gone.
// `--partes=a,b` runs only those; `--capturas=pasta` leaves each screen there, in the two modes and three sizes. Temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { criarServidor } from '../serve.mjs';
import { ComputadorFalso } from '../tests/fixtures/computador-falso.mjs';
import { abrir, abrirNaSala, capturas, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, semRascunhos, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('computador'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
const contexto = JSON.stringify({ videos: [{ arquivo: 'bruto.mov', orientacao: 'vertical', duracao: 60 }], formatos: ['reels-com-broll'], estilosVisuais: [{ id: 'claro', nome: 'Claro', resumo: '', origem: 'maquina' }], preferencias: null });
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_CONTEXTO: contexto, OFC_TEST_PAINEL_MS: '60000' });
fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ edicao: 'no-computador' }));
const { app, page: p, ok, ate, esperar, url, terminar } = await abrir({ dados }), { store, por, roteiro } = fichasDeTeste(app, dados, MP4, contexto), { chamar, aceitar, etapaNaTela } = ferramentas({ nome: 'computador', store, ok, ate, url });
await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);

const H = 3600e3, NOS = [[1440, 900], [1024, 700], [390, 844]], COM_FOTO = process.argv.some(a => a.startsWith('--capturas=')), foto = capturas(p, 'fumaca-computador');
const tamanho = ([width, height]) => p.setViewportSize({ width, height }), lerDeNovo = () => p.evaluate(() => window.ESC.lerEstado());
const CAIXAS = '#painel, .janela.aberta .caixa, #gravacoes-corpo, #sala.aberta .sala-caixa, #sala-corpo, #sala-corpo .lado-detalhe, #sala-corpo .rolagem, #sala-reparo';
// Each screen in the three sizes: nothing wider than its box and, with --capturas, a picture. The notice at the bottom is of the step before.
async function tela(nome) {
  for (const t of NOS) {
    await tamanho(t); await p.evaluate(() => { document.querySelector('#aviso').hidden = true; }); await p.waitForTimeout(120);
    const passa = await p.evaluate(s => [...document.querySelectorAll(s)].filter(c => c.checkVisibility() && (c.scrollWidth > c.clientWidth + 1 || [...c.querySelectorAll('button, p, code, h2, h3, li, b')].some(x => x.checkVisibility() && x.getBoundingClientRect().right > c.getBoundingClientRect().right + 1))).map(c => c.id || c.className), CAIXAS);
    ok(!passa.length, `${nome} em ${t.join('x')}: nada passa da largura (${passa})`); if (COM_FOTO) await foto(`${nome}-${t[0]}`);
  }
  await tamanho(NOS[0]);
}
const texto = s => p.locator(s).first().innerText().then(t => t.replace(/\s+/g, ' ').trim()), diz = async (s, re, msg) => { const t = await texto(s).catch(e => String(e.message).split('\n')[0]); ok(re.test(t), `${msg} (${t.slice(0, 220)})`); };
const quantos = s => p.locator(s).count(), visivel = s => p.locator(s).first().isVisible(), C = '#con-computador', G = '#gravacoes', E = '#sec-edicao', DETALHE = `${E} .lado-detalhe`;

// ---- what must never happen: a recording going up, or the window of the system asking for one ----
const subiu = [], janelas = []; p.on('request', r => { if (r.method() === 'POST' && /\/api\/(upload|videos\/[^/]+\/bruto|estilos\/arquivo)$/.test(new URL(r.url()).pathname)) subiu.push(r.url()); }); p.on('filechooser', () => janelas.push(1));

// ---- the computer ----
let mais = 0; const c = app.computador; c.passou = () => performance.now() + mais;
const g = (id, nome, resto = {}) => ({ id, nome, tamanho: 4_200_000_000, duracao: 754, ...resto }), NOMES = 'Aula 3 <img src=x onerror=alert(1)>.MOV';
let mac = null;
async function ligar({ nome = 'Mac da Ana', ...resto } = {}) { mais += 2000; const { codigo } = await chamar('api/computador/codigo'); mac = new ComputadorFalso({ url, nome, mp4: fs.readFileSync(MP4), contexto: JSON.parse(contexto), ...resto }); const r = await mac.ligar(codigo, 20); if (r.status !== 200) throw new Error(`não ligou: ${JSON.stringify(r.corpo)}`); return mac; }
// Gone for three hours. It comes back with any call.
const sumir = () => { mais += 3 * H; c.ligacao.visto = Date.now() - 3 * H; c.bater(); return lerDeNovo(); };
const noMac = (id = 'g1') => ({ bruto: 'bruto.mov', brutoNoComputador: g(id, 'aula.MOV') }), acordar = () => { app.orquestrador.acordar(); return p.waitForTimeout(150).then(lerDeNovo); };
const emConexoes = async () => { if (await p.locator('#conexoes').isVisible()) return; await p.evaluate(() => dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes', servico: 'computador' } }))); await p.waitForSelector(`${C} p`); };
const limpo = async () => { // each part from nothing: no computer, no videos
  await mac?.parar(); c.desligar(); c.falta = null; c.salvar({ trabalhos: [], encerrados: [] });
  for (const f of store.listar()) { if (app.orquestrador.ocupado(f.id)) await chamar(`api/videos/${f.id}/evento`, { tipo: 'cancelou-edicao' }).catch(() => {}); } await new Promise(r => setTimeout(r, 60));
  for (const f of store.listar()) fs.rmSync(store.pasta(f.id), { recursive: true, force: true }); for (const n of fs.readdirSync(store.caixaDir)) fs.rmSync(path.join(store.caixaDir, n), { recursive: true, force: true });
};
const partes = process.argv.find(a => a.startsWith('--partes='))?.slice(9).split(',');
async function passo(nome, fn) {
  if (partes && !partes.includes(nome)) return;
  try { await limpo(); await semRascunhos(p); await tamanho(NOS[0]); await p.goto(url); await p.waitForFunction(() => !!window.ESC?.ultimoEstado && window.ESC.parada()); await fn(); }
  catch (e) { ok(false, `parou em "${nome}": ${String(e.message || e).split(/\r?\n/).slice(0, 3).join(' ')}`); await p.screenshot({ path: path.join(process.env.TMPDIR || '/tmp', `oficina-fumaca-computador-erro-${nome}.png`) }).catch(() => {}); }
}

await passo('primeira', async () => {
  await diz('#lista', /Esperando você.*Edição no seu computador Ligar o seu computador/i, 'sem computador, a coluna diz o que fazer primeiro'); await tela('01-coluna-sem-computador');
  await p.click('#ja-gravei'); await p.waitForSelector(`${G}.aberta`); await diz(`${G} .caixa`, /Falta ligar o seu computador/, 'Já gravei, sem computador: diz que falta ligar'); await tela('02-gravacoes-sem-computador');
  await p.click(`${G} [data-no-computador]`); await p.waitForSelector(`${C} .passos-pra-ligar`); ok(!await visivel(G), 'o botão troca aquela janela pela de Conexões'); await diz(C, /Seu computador.*node --disable-warning=ExperimentalWarning ajudante\.mjs.*Gerar o código/, 'o cartão traz o comando e o código, em ordem'); await tela('03-conexoes-sem-computador');
  ok(!await visivel('#con-computador .ok'), 'e não diz que está ligado'); await p.click('#conexoes-fechar'); await p.waitForFunction(() => window.ESC.parada());
  await abrirNaSala(p, 'edicao'); await diz('#sala-reparo', /Ligue o seu computador.*Ligar o computador/, 'a sala de Edição diz isso no topo'); await tela('04-edicao-sem-computador');
  await p.click('#sala-reparo button'); await p.waitForSelector(`${C} .passos-pra-ligar`); ok(true, 'e o botão leva até lá'); await p.keyboard.press('Escape'); await fecharASala(p);
});

await passo('ligar', async () => {
  await emConexoes(); await p.click(`${C} [data-copiar] >> nth=0`); ok(await p.evaluate(() => navigator.clipboard.readText()) === 'node --disable-warning=ExperimentalWarning ajudante.mjs', 'Copiar leva o comando inteiro'); ok(await texto(`${C} [data-copiar] >> nth=0`) === 'Copiado!', 'e diz que copiou');
  ok((await texto(`${C} .copiavel >> nth=1`)).includes(url.replace(/\/$/, '')), 'o endereço é o desta página');
  await p.click(`${C} [data-pc="codigo"]`); await p.waitForSelector(`${C} .codigo code`); const codigo = await texto(`${C} .codigo code`); ok(/^[A-Z2-9]{4} [A-Z2-9]{4}$/.test(codigo), `o código aparece em dois pedaços (${codigo})`); await tela('05-codigo');
  await p.waitForTimeout(1700); ok(await texto(`${C} .codigo code`) === codigo, 'e continua na tela com o estado lido de novo');
  // Over: the screen says so, instead of leaving a number that does not work.
  mais += 11 * 60_000; await lerDeNovo(); await diz(C, /O código de antes não vale mais.*Gerar outro código/, 'passados os 10 minutos, o código sai da tela');
  await p.click(`${C} [data-pc="codigo"]`); await p.waitForSelector(`${C} .codigo code`); mac = new ComputadorFalso({ url, nome: 'Mac <b>da Ana</b>' }); mais += 2000; const r = await mac.ligar(await texto(`${C} .codigo code`), 20); ok(r.status === 200, 'o código da tela, com o espaço, liga o computador');
  await p.waitForSelector(`${C} .ok`); await diz(C, /Ligado agora.*Mac <b>da Ana<\/b>.*Oficina de Conteudo\/Gravacoes.*vazia agora/, 'a tela muda sozinha, e o nome do computador é só texto'); await tela('06-ligado');
  await p.click(`${C} [data-pc="trocar"]`); await diz(C, /Quando o outro entrar, este sai sozinho.*Gerar o código.*Continuar com este computador/, 'ligar outro computador diz o que acontece com este'); await tela('07-trocar'); await p.click(`${C} [data-pc="deixar"]`); await p.waitForSelector(`${C} .ok`); ok(true, 'e dá pra desistir');
});

await passo('gravacoes', async () => {
  await ligar(); await lerDeNovo(); await p.click('#ja-gravei'); await p.waitForSelector(`${G}.aberta`); await diz(`${G} .caixa`, /Nenhuma gravação na pasta.*Oficina de Conteudo\/Gravacoes.*aperte Enter/, 'pasta vazia: diz onde pôr'); await tela('08-pasta-vazia');
  await p.click(`${G} [data-dobra="nao-apareceu"] summary`); await mac.gravacoes([g('g1', NOMES), g('g2', 'Um nome de gravação bem comprido, desses que a câmera e a pessoa vão somando no fim (final) (final 2).mp4', { tamanho: 38_000_000, duracao: null })]);
  await p.waitForSelector(`${G} [data-usar="g1"]`); ok(true, 'a gravação posta na pasta aparece sozinha, com a janela aberta'); ok(await p.locator(`${G} [data-dobra="nao-apareceu"]`).evaluate(d => d.open), 'e o que ela estava lendo continua aberto'); ok(!await quantos(`${G} li img`), 'o nome da gravação é só texto'); await diz(`${G} .gravacoes`, /12 min 34 s · 4,2 GB.*Usar esta.*38 MB/, 'com a duração e o tamanho'); await tela('09-gravacoes');
  await p.waitForTimeout(650); await p.click(`${G} [data-usar="g1"]`); await p.waitForFunction(() => !document.querySelector('#gravacoes.aberta')); const [v] = store.listar(); ok(v.brutoNoComputador?.id === 'g1' && v.bruto === 'bruto.mov', 'Usar esta cria o vídeo com a gravação de lá'); await diz('#aviso', /foi pra Edição\..*Ver/, 'e diz pra onde foi');
  await p.click('#ja-gravei'); await p.waitForSelector(`${G}.aberta`); ok(!await quantos(`${G} [data-usar="g1"]`) && await quantos(`${G} [data-usar="g2"]`) === 1, 'a que virou vídeo sai da lista'); await p.keyboard.press('Escape'); ok(!await visivel(G), 'Esc fecha'); ok(await p.evaluate(() => document.activeElement.id) === 'ja-gravei', 'e o teclado volta pro botão');
  // The choice of the format goes on opening on the page.
  mac.rodar(); await etapaNaTela(p, v.id, 'escolhas-edicao'); await abrirNaSala(p, 'edicao', v.id); await p.waitForSelector(`${E} [data-acao="painel"]:not(:disabled)`); await p.waitForTimeout(700); await p.click(`${E} [data-acao="painel"]`); await p.waitForSelector('#modal.aberto'); ok(true, 'a escolha do formato abre na página, como antes'); await p.click('#modal-fechar'); await mac.parar(); await fecharASala(p);
});

await passo('de-quem-e', async () => {
  await ligar(); await mac.gravacoes([g('g1', 'aula.MOV'), g('g2', 'outra.mp4')]); const id = por('Três erros no preço', 'aguardando-gravacao', { roteiro, bruto: null }); await lerDeNovo();
  await abrirNaSala(p, 'roteiro', id); await diz('#sec-roteiro .decidir', /ponha o arquivo na pasta de gravações do seu computador e escolha ele aqui\. Escolher a gravação/, 'o Roteiro diz o que fazer com a gravação'); await tela('10-roteiro');
  await p.click('#sec-roteiro [data-arquivo="gravacao"]'); await p.waitForSelector(`${G}.aberta`); await diz(`${G} .pra-qual`, /Pro vídeo “Três erros no preço”/, 'a janela diz pra qual vídeo é'); await p.waitForTimeout(650); await p.click(`${G} [data-usar="g1"]`); await p.waitForFunction(() => !document.querySelector('#gravacoes.aberta'));
  ok(store.carregar(id).brutoNoComputador?.id === 'g1' && store.listar().length === 1, 'a gravação vai pro vídeo do roteiro, e não pra um novo'); await fecharASala(p);
  const outro = por('Como cobrar', 'aguardando-gravacao', { roteiro, bruto: null }); await lerDeNovo(); await p.click('#ja-gravei'); await p.waitForSelector(`${G}.aberta`); await p.waitForTimeout(650); await p.click(`${G} [data-usar="g2"]`); await p.waitForSelector('#destino.aberta'); await diz('#destino', /De qual vídeo é esta gravação\? outra\.mp4 Como cobrar/, 'com um roteiro esperando, Já gravei pergunta de quem é');
  await p.click('#destino-lista button:has-text("Cancelar")'); ok(await visivel(G) && !store.carregar(outro).brutoNoComputador, 'Cancelar volta pra lista sem usar nada'); await p.waitForTimeout(650); await p.click(`${G} [data-usar="g2"]`); await p.click('#destino-lista button:has-text("Como cobrar")'); await p.waitForFunction(() => !document.querySelector('#gravacoes.aberta')); ok(store.carregar(outro).brutoNoComputador?.id === 'g2', 'e a escolha vale');
});

await passo('calendario', async () => {
  await ligar(); await mac.gravacoes([g('g1', 'aula.MOV')]); await lerDeNovo(); await abrirNaSala(p, 'postagem'); await p.click('#sala-modos [data-modo="calendario"]'); await p.click('#sec-postagem .cal-barra [data-programar]'); await p.waitForSelector('#programar.aberta'); await p.click('#programar [data-arquivo="gravacao-do-dia"]'); await p.waitForSelector(`${G}.aberta`); await tela('10b-do-calendario');
  await p.keyboard.press('Escape'); ok(await visivel('#programar') && !await visivel(G), 'desistir volta pra janela do dia'); await p.click('#programar [data-arquivo="gravacao-do-dia"]'); await p.waitForTimeout(650); await p.click(`${G} [data-usar="g1"]`); await p.waitForFunction(() => !document.querySelector('#programar.aberta') && !document.querySelector('#gravacoes.aberta')); ok(!!store.listar()[0]?.dataPlanejada && store.listar()[0].brutoNoComputador.id === 'g1', 'do calendário, a gravação vira vídeo já com o dia'); await fecharASala(p);
});

// A file dropped on the page: { name, size } without its bytes.
const soltar = nomes => p.evaluate(l => { const d = new DataTransfer(); for (const n of l) d.items.add(new File(['abc'], n, { type: 'video/mp4' })); const lugar = document.querySelector('#painel'); lugar.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: d })); const disse = document.querySelector('#soltar').textContent; lugar.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); return disse; }, nomes);
await passo('soltar', async () => {
  await ligar(); await mac.gravacoes([g('g1', 'aula.mp4', { tamanho: 3 })]); await lerDeNovo();
  ok(/A gravação fica no seu computador/.test(await soltar(['nova.mp4'])), 'arrastando um arquivo, a página já diz que ele não sobe'); await p.waitForSelector(`${G}.aberta`); await diz(`${G} [role="status"]`, /“nova\.mp4” não foi enviado.*pasta de gravações/, 'solto, diz que não foi enviado e onde pôr'); await tela('11-arquivo-solto');
  await soltar(['outra.mp4']); await diz(`${G} [role="status"]`, /“outra\.mp4” não foi enviado/, 'solto com a janela aberta, também'); await p.keyboard.press('Escape'); await soltar(['aula.mp4']); await diz(`${G} [role="status"]`, /Esta já está na pasta: clique em Usar esta/, 'o que já está na pasta é reconhecido'); await p.keyboard.press('Escape'); await soltar(['a.mp4', 'b.mp4']); await diz(`${G} [role="status"]`, /Os 2 arquivos não foram enviados/, 'e vários também');
});

await passo('esperando', async () => {
  await ligar(); await mac.gravacoes([g('g9', 'nova.MOV')]); const a = por('Minha aula de preço', 'exportando', noMac('g1')), b = por('Bolo de caneca', 'editando', { ...noMac('g2'), revisao: 'Letra maior\ne sem música' }); por('Começou antes', 'escolhas-edicao'); await acordar();
  // It took one, said how it was going, and went away.
  const t = (await mac.trabalho()).corpo; await mac.andar(t.id, { estado: { etapa: 'exportando', progresso: 0.4, mensagem: 'Renderizando' } }); await lerDeNovo(); await diz('#lista', /Trabalhando.*Renderizando/i, 'com ele ligado, a coluna mostra o trabalho'); ok(!/Abrir a edição/.test(await texto('#lista')), 'e nada é pedido');
  await sumir(); await diz('#lista', /Edição no seu computador Abrir a edição.*Esperando o seu computador Bolo de caneca Vídeo Falta fazer o ajuste Minha aula de preço Vídeo Falta fazer o vídeo final/i, 'desligado: a coluna diz o que fazer e o que falta em cada vídeo'); ok(!await quantos('#lista .barra') && !/Renderizando/.test(await texto('#lista')), 'sem barra nem notícia velha'); await tela('12-coluna-esperando');
  await p.evaluate(() => window.ESC.salas.edicao.estado).then(e => ok(e !== 'trabalhando', `a sala não aparece trabalhando na cena (${e})`));
  await abrirNaSala(p, 'edicao', a); await diz(DETALHE, /Falta fazer o vídeo final Esperando o seu computador Abra ele e deixe a edição ligada\. Visto há 3 horas\. Como abrir Nada se perde/, 'o vídeo diz o que fazer agora, e que nada se perde'); ok(!await quantos(`${E} .fazendo`), 'nada aparece em Agora'); await tela('13-video-esperando');
  await abrirNaSala(p, 'edicao', b); await diz(DETALHE, /O que você pediu Letra maior e sem música/, 'o ajuste pedido está guardado, e aparece'); await tela('14-ajuste-esperando');
  await p.click(`${DETALHE} [data-no-computador]`); await p.waitForSelector(`${C} .aviso-rede`); await diz(C, /A edição está fechada Mac da Ana Visto há 3 horas\. 2 vídeos esperam por ele\. Pra editar, abra ela no computador.*Não precisa de código/, 'Como abrir mostra o comando, sem pedir código'); await diz(C, /1 vídeo começou antes, com a gravação no servidor/, 'e diz o que acontece com o que começou antes'); await tela('15-desligado'); await p.keyboard.press('Escape');
  await fecharASala(p); await p.click('#ja-gravei'); await diz(`${G} .caixa`, /A edição está fechada no seu computador Visto há 3 horas\. Dá pra escolher mesmo assim.*nova\.MOV/, 'com ele desligado ainda dá pra escolher, e diz quando começa'); await tela('16-gravacoes-desligado'); await p.waitForTimeout(650); await p.click(`${G} [data-usar="g9"]`); await p.waitForFunction(() => !document.querySelector('#gravacoes.aberta')); await diz('#aviso', /foi pra Edição\. O vídeo começa sozinho quando o seu computador puder trabalhar/, 'e o aviso também');
  await p.evaluate(() => dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes' } }))); await mac.gravacoes([]); await p.waitForSelector(`${C} .ok`); ok(true, 'ele volta, e a tela muda sozinha'); await p.keyboard.press('Escape');
});

await passo('decidir', async () => {
  await ligar(); const semPrevia = por('Sem prévia', 'aprovacao-video', noMac('g1')), com = por('Com prévia', 'aprovacao-video', noMac('g2'), { previa: true }); await chamar(`api/videos/${semPrevia}/previa`); await sumir();
  await abrirNaSala(p, 'edicao', semPrevia); await diz(`${E} .sem-video`, /A prévia espera o seu computador\. Abra ele e deixe a edição ligada/, 'a prévia diz por que não chegou'); for (const [s, n] of [['[data-acao="aprovar"]', 'Aprovar sem assistir'], ['[data-modificar]', 'Modificar'], ['[data-acao="editar-de-novo"]', 'Começar de novo']]) ok(await p.locator(`${E} ${s}`).first().isEnabled(), `${n} vale com a prévia parada`); ok(!await quantos(`${E} [data-acao="montar-previa"]`), 'sem oferecer montar de novo o que só espera'); await tela('17-previa-parada');
  await abrirNaSala(p, 'edicao', com); await p.click(`${E} [data-modificar]`); await diz(DETALHE, /A edição está fechada no seu computador agora\. O que você pedir fica guardado/, 'antes de pedir, diz que só começa depois'); await p.fill(`${E} [data-rascunho]`, 'tira a música <b>do fim</b>'); await tela('18-pedir-ajuste-desligado');
  await p.click(`${E} [data-acao="revisar"]`); await etapaNaTela(p, com, 'editando'); await p.waitForSelector(`${E} .pedido-guardado`); await diz(DETALHE, /Falta fazer o ajuste.*tira a música <b>do fim<\/b>/, 'pedido, o texto continua à vista');
  await abrirNaSala(p, 'edicao', semPrevia); await p.waitForTimeout(650); await p.click(`${E} [data-acao="aprovar"]`); await etapaNaTela(p, semPrevia, 'exportando'); await diz(DETALHE, /Falta fazer o vídeo final/, 'aprovado sem assistir, espera o vídeo final'); await fecharASala(p);
  const pronto = por('Já pronto', 'concluido', noMac('g3')); await lerDeNovo(); await p.click('[data-acao-lista="historico"]'); await p.waitForSelector('#hist-dados [data-acao="editar-de-novo"]'); await p.click('#hist-dados [data-acao="editar-de-novo"]'); await p.waitForSelector('#outra-versao.aberta'); await diz('#versao-espera', /A edição está fechada no seu computador agora/, 'Editar de novo, em Prontos, avisa antes'); await tela('18b-editar-de-novo'); await p.fill('#versao-texto', 'legenda maior'); await p.click('#versao-pedir'); await etapaNaTela(p, pronto, 'editando'); await p.waitForSelector('#aviso:has-text("Pedido guardado")'); await diz('#aviso', /Pedido guardado.*A versão atual continua em Prontos/, 'e, pedido, diz que está guardado'); await fecharASala(p);
});

await passo('versoes', async () => {
  await ligar(); por('Minha aula', 'editando', noMac()); await acordar();
  mac.versao = '0.0.1'; await mac.trabalho(); await lerDeNovo(); await diz('#lista', /Atualizar o seu computador/, 'versão velha no computador: a coluna diz qual atualizar'); await abrirNaSala(p, 'edicao'); await diz('#sala-reparo', /Atualize o seu computador/, 'a sala também'); await tela('19-versao-do-computador'); await p.click('#sala-reparo button'); await diz(C, /Atualize este computador.*versão 0\.0\.1.*Ctrl\+C, rode o instalador da Oficina e abra de novo/, 'e Conexões diz como'); await tela('20-atualizar-o-computador'); await p.keyboard.press('Escape');
  mac.versao = '99.0.0'; await mac.trabalho(); await lerDeNovo(); await diz('#sala-reparo', /Atualize a Oficina/, 'versão nova no computador: é a Oficina'); await p.click('#sala-reparo button'); await diz(C, /Atualize a Oficina no servidor.*a janela pode ficar aberta/, 'e o computador pode ficar como está'); await tela('21-atualizar-a-oficina'); await p.keyboard.press('Escape'); await fecharASala(p);
});

await passo('espaco', async () => {
  await ligar(); por('Minha aula', 'exportando', noMac()); await acordar(); const t = (await mac.trabalho()).corpo; await mac.andar(t.id, { estado: { etapa: 'exportando', progresso: 0.9, mensagem: 'Enviando o vídeo final pra Oficina: 40%' } }); c.falta = { id: t.id, precisa: 1e18 }; await lerDeNovo();
  await diz('#lista', /Liberar espaço na Oficina/, 'sem espaço no servidor: a coluna diz'); await abrirNaSala(p, 'edicao'); await diz('#sala-reparo', /Falta espaço no servidor da Oficina.*Libere espaço lá.*guardado no seu computador/, 'a sala diz o que fazer, e que nada se perdeu'); await tela('22-sem-espaco'); c.falta = null; await lerDeNovo(); ok(!await visivel('#sala-reparo'), 'com espaço, o aviso sai sozinho'); await fecharASala(p);
});

await passo('estilos', async () => {
  await ligar(); await lerDeNovo(); await abrirNaSala(p, 'edicao'); await p.click(`${E} [data-pasta="estilos"]`); await p.waitForSelector('#sem-aprender'); ok(await p.locator(`${E} button:has-text("Aprender este estilo")`).isDisabled() && !await quantos(`${E} [data-rascunho="estilo-link"]`), 'aprender um estilo por link fica desligado, sem campo pra preencher à toa'); await diz('#sem-aprender', /Com a edição no seu computador, isso ainda não funciona/, 'com o motivo do lado'); await tela('23-estilos'); await fecharASala(p);
});

await passo('desligar', async () => {
  await ligar(); fs.writeFileSync(path.join(store.caixaDir, 'velha.mp4'), 'x'); por('Minha aula de preço', 'editando', noMac()); await acordar(); await emConexoes(); await diz(C, /Uma gravação ficou no servidor da Oficina, sem virar vídeo: “velha\.mp4”/, 'a gravação que ficou no servidor é dita');
  await p.click(`${C} [data-pc="desligar"]`); await p.waitForSelector('#conferir.aberta'); await diz('#conferir', /1 vídeo ainda precisa dele: “Minha aula de preço” Ele fica esperando até você ligar este mesmo computador/, 'desligar diz o que fica no meio'); await tela('24-desligar'); await p.waitForTimeout(650); await p.click('#conferir-sim'); ok(!!c.ligacao, 'o botão forte não desliga nada');
  await p.waitForTimeout(650); await p.click(`${C} [data-pc="desligar"]`); await p.waitForSelector('#conferir.aberta'); await p.waitForTimeout(650); await p.click('#conferir-nao'); await p.waitForSelector(`${C} [data-pc="codigo"]`); ok(!c.ligacao && (await mac.trabalho()).status === 401, 'Desligar vale na hora'); ok(!store.listar()[0].erro, 'e o vídeo espera, sem erro'); await p.keyboard.press('Escape');
});

await passo('modo', async () => {
  // Off, with a video in the middle: another server on the same folder, as after the installation is changed.
  await ligar(); const id = por('Minha aula de preço', 'editando', noMac()); await mac.parar(); const { config } = app.orquestrador, sem = criarServidor({ config: { ...config, edicaoNoComputador: false }, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false }); await new Promise(r => sem.server.listen(0, '127.0.0.1', r)); sem.orquestrador.acordar();
  const era = p.url(); try {
    await p.goto(`http://127.0.0.1:${sem.server.address().port}/`); await p.waitForFunction(() => window.ESC?.ultimoEstado?.videos[0]?.modoDesligado && window.ESC.parada()); await diz('#lista', /Esperando o seu computador Minha aula de preço Vídeo A edição no seu computador está desligada/i, 'modo desligado: a coluna diz por que o vídeo está parado'); await abrirNaSala(p, 'edicao', id); await diz(DETALHE, /Falta editar A edição no seu computador está desligada.*continua de onde parou.*mande a gravação em Já gravei/, 'e o vídeo diz as duas saídas'); await tela('25-modo-desligado'); ok(await p.locator(`${E} [data-acao="cancelar-edicao"]`).isEnabled(), 'dá pra cancelar'); await fecharASala(p);
    const n = janelas.length; await Promise.all([p.waitForEvent('filechooser'), p.click('#ja-gravei')]); ok(janelas.length === n + 1 && !await visivel(G), 'Já gravei volta a pedir o arquivo'); janelas.length = n; ok(!/Edição no seu computador/.test(await texto('#lista')), 'e nada pede pra ligar um computador');
    await p.evaluate(() => dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes' } }))); await p.waitForSelector('#con-zernio > *'); ok(!await visivel(C), 'Conexões não mostra o cartão'); await p.keyboard.press('Escape'); await p.click('#ver-duvidas'); ok(!await visivel('#duvidas-do-computador'), 'nem as Dúvidas'); await p.keyboard.press('Escape');
  } finally { await sem.fechar(); await p.goto(era); }
  await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await acordar(); ok((await mac.trabalho()).corpo?.ficha?.id === id, 'ligado de novo, o mesmo computador recebe o vídeo que estava no meio'); await p.click('#ver-duvidas'); ok(await visivel('#duvidas-do-computador'), 'e as Dúvidas do computador voltam'); await tela('26-duvidas'); await p.keyboard.press('Escape');
});
ok(!subiu.length, `nenhuma gravação foi enviada por esta página (${subiu})`); ok(!janelas.length, 'e a janela de escolher arquivo nunca abriu com a edição no computador');
await limpo(); await terminar();
