// Smoke test of the screens with the editing on the student's computer (config.json, `edicao: "no-computador"`): linking it, the recordings that are there in the
// place of a file that goes up, a file dropped on the page, a video that waits for the computer, a change asked with it off, the preview that waits, the two
// versions different, no space on the server, turning it off, the phone, and the mode turned off and on with a video in the middle. The real server and the fake
// computer (tests/fixtures/computador-falso.mjs); the clock of the server is what is moved, so nobody waits a minute for a computer to be gone.
// `--partes=a,b` runs only those; `--capturas=pasta` leaves each screen there, in the two modes and three sizes. Temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { criarServidor } from '../serve.mjs';
import { ComputadorFalso } from '../tests/fixtures/computador-falso.mjs';
import { abrir, abrirNaSala, capturas, clicarNoEstilo, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, semRascunhos, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('computador'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
const contexto = JSON.stringify({ videos: [{ arquivo: 'bruto.mov', orientacao: 'vertical', duracao: 60 }], formatos: ['reels-com-broll'], estilosVisuais: [{ id: 'claro', nome: 'Claro', resumo: '', origem: 'maquina' }], preferencias: null });
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_CONTEXTO: contexto, OFC_TEST_PAINEL_MS: '60000' });
fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ edicao: 'no-computador' }));
const { app, page: p, ok, ate, esperar, url, terminar } = await abrir({ dados }), { store, por, roteiro, escolhas } = fichasDeTeste(app, dados, MP4, contexto), { chamar, etapaNaTela, doisCliques, caixa } = ferramentas({ nome: 'computador', store, ok, ate, url });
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
  await p.waitForSelector(`${C} .ok`); await diz(C, /Ligado agora.*Mac <b>da Ana<\/b>.*Oficina de Conteudo\/Gravacoes.*Nenhuma nova agora/, 'a tela muda sozinha, e o nome do computador é só texto'); await tela('06-ligado');
  await p.click(`${C} [data-pc="trocar"]`); await diz(C, /Quando o outro entrar, este sai sozinho.*Gerar o código.*Continuar com este computador/, 'ligar outro computador diz o que acontece com este'); await tela('07-trocar'); await p.click(`${C} [data-pc="deixar"]`); await p.waitForSelector(`${C} .ok`); ok(true, 'e dá pra desistir');
});

await passo('gravacoes', async () => {
  await ligar(); await lerDeNovo(); await p.click('#ja-gravei'); await p.waitForSelector(`${G}.aberta`); await diz(`${G} .caixa`, /Nenhuma gravação nova.*Oficina de Conteudo\/Gravacoes.*aperte Enter/, 'pasta vazia: diz onde pôr'); await tela('08-pasta-vazia');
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
  await abrirNaSala(p, 'edicao', a); await diz(DETALHE, /Falta fazer o vídeo final Esperando o seu computador Abra ele e deixe a edição ligada: na pasta das gravações, clique duas vezes em Abrir a edicao\. Visto há 3 horas\. Como abrir Nada se perde/, 'o vídeo diz o que fazer agora, e que nada se perde'); ok(!await quantos(`${E} .fazendo`), 'nada aparece em Agora'); await tela('13-video-esperando');
  await abrirNaSala(p, 'edicao', b); await diz(DETALHE, /O que você pediu Letra maior e sem música/, 'o ajuste pedido está guardado, e aparece'); await tela('14-ajuste-esperando');
  await p.click(`${DETALHE} [data-no-computador]`); await p.waitForSelector(`${C} .aviso-rede`); await diz(C, /A edição está fechada Mac da Ana Visto há 3 horas\. 2 vídeos esperam por ele\. Pra editar, abra ela no computador.*Não precisa de código/, 'Como abrir diz como, sem pedir código'); await diz(C, /1 vídeo começou antes, com a gravação no servidor/, 'e diz o que acontece com o que começou antes'); await tela('15-desligado'); await p.keyboard.press('Escape');
  await fecharASala(p); await p.click('#ja-gravei'); await diz(`${G} .caixa`, /A edição está fechada no seu computador Visto há 3 horas\. Dá pra escolher mesmo assim.*nova\.MOV/, 'com ele desligado ainda dá pra escolher, e diz quando começa'); await tela('16-gravacoes-desligado'); await p.waitForTimeout(650); await p.click(`${G} [data-usar="g9"]`); await p.waitForFunction(() => !document.querySelector('#gravacoes.aberta')); await diz('#aviso', /foi pra Edição\. O vídeo começa sozinho quando o seu computador puder trabalhar/, 'e o aviso também');
  await p.evaluate(() => dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes' } }))); await mac.gravacoes([]); await p.waitForSelector(`${C} .ok`); ok(true, 'ele volta, e a tela muda sozinha'); await p.keyboard.press('Escape');
});

await passo('decidir', async () => {
  await ligar(); const semPrevia = por('Sem prévia', 'aprovacao-video', noMac('g1')), com = por('Com prévia', 'aprovacao-video', noMac('g2'), { previa: true }); await chamar(`api/videos/${semPrevia}/previa`); await sumir();
  await abrirNaSala(p, 'edicao', semPrevia); await diz(`${E} .sem-video`, /A prévia espera o seu computador\. Abra ele e deixe a edição ligada: na pasta/, 'a prévia diz por que não chegou'); for (const [s, n] of [['[data-acao="aprovar"]', 'Aprovar sem assistir'], ['[data-modificar]', 'Modificar'], ['[data-acao="editar-de-novo"]', 'Começar de novo']]) ok(await p.locator(`${E} ${s}`).first().isEnabled(), `${n} vale com a prévia parada`); ok(!await quantos(`${E} [data-acao="montar-previa"]`), 'sem oferecer montar de novo o que só espera'); await tela('17-previa-parada');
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

// ---- fix round 1 ----
const tresGravacoes = () => [g('g1', 'um.MOV'), g('g2', 'dois.MOV'), g('g3', 'tres.MOV')], fechouG = () => p.waitForFunction(() => !document.querySelector('#gravacoes.aberta'));
const semRapidez = () => p.waitForTimeout(650); // out of the reach of a double click
await passo('duplo', async () => {
  await ligar(); const a = por('Vídeo A', 'aguardando-gravacao', { roteiro, bruto: null }), b = por('Vídeo B', 'aguardando-gravacao', { roteiro, bruto: null }); await mac.gravacoes(tresGravacoes()); await lerDeNovo(); let viu = 0; const errou = [];
  for (const [t, gaps] of [[NOS[0], [60, 250, 450]], [NOS[1], [200]], [NOS[2], [200]]]) for (const gap of gaps) for (const id of ['g1', 'g2', 'g3']) {
    await tamanho(t); await semRapidez(); await p.click('#ja-gravei'); await p.waitForSelector(`${G}.aberta`); await semRapidez(); const c = await caixa(p, `${G} [data-usar="${id}"]`); await doisCliques(p, c.x + c.width / 2, c.y + c.height / 2, gap); await p.waitForTimeout(150); viu++;
    if (!await visivel('#destino') || [a, b].some(v => store.carregar(v).brutoNoComputador) || store.listar().length !== 2) errou.push(`${t[0]} ${id} ${gap} ms`);
    for (const v of [a, b]) if (store.carregar(v).etapa !== 'aguardando-gravacao') { fs.rmSync(store.pasta(v), { recursive: true, force: true }); por(v === a ? 'Vídeo A' : 'Vídeo B', 'aguardando-gravacao', { roteiro, bruto: null }); }
    await lerDeNovo(); await semRapidez(); if (await visivel('#destino')) await p.click('#destino-lista button:has-text("Cancelar")'); await p.keyboard.press('Escape'); await fechouG();
  }
  ok(viu === 15 && !errou.length, `o clique duplo em Usar esta só abre a pergunta, e não escolhe o vídeo (${viu} vezes; errou: ${errou})`); await tamanho(NOS[0]);
  // The keyboard: Enter twice, and Enter held down.
  await p.click('#ja-gravei'); await semRapidez(); await p.focus(`${G} [data-usar="g2"]`); await p.keyboard.press('Enter'); await p.waitForSelector('#destino.aberta'); await p.keyboard.press('Enter'); await p.keyboard.down('Enter'); for (let i = 0; i < 20; i++) { await p.waitForTimeout(50); await p.keyboard.down('Enter'); } await p.keyboard.up('Enter');
  ok(await visivel('#destino') && ![a, b].some(v => store.carregar(v).brutoNoComputador), 'Enter duas vezes, ou segurado, também não'); await p.click('#destino-lista button:has-text("Vídeo B")'); await fechouG(); ok(store.carregar(b).brutoNoComputador?.id === 'g2', 'e o clique de verdade escolhe');
});
await passo('voltar-atras', async () => {
  await ligar(); const a = por('Vídeo A', 'aguardando-gravacao', { roteiro, bruto: null }); await mac.gravacoes(tresGravacoes()); await lerDeNovo(); await sumir(); const usar = async (id, destino) => { await semRapidez(); await p.click('#ja-gravei'); await semRapidez(); await p.click(`${G} [data-usar="${id}"]`); if (destino) { await p.waitForSelector('#destino.aberta'); await semRapidez(); await p.click(`#destino-lista button:has-text("${destino}")`); } await fechouG(); };
  await usar('g1', 'Vídeo A'); await p.click('#aviso button:has-text("Desfazer")'); await etapaNaTela(p, a, 'aguardando-gravacao'); ok(!store.carregar(a).brutoNoComputador && store.carregar(a).bruto === null, 'Desfazer, no aviso, devolve a gravação, e o roteiro volta a esperar por uma');
  await usar('g2', 'Vídeo A'); await abrirNaSala(p, 'edicao', a); await diz(DETALHE, /Gravação: dois\.MOV.*Não é esta gravação/, 'na Edição, o vídeo diz qual gravação tem, e dá pra tirar'); await tela('27-tirar-a-gravacao'); await semRapidez(); await p.click(`${DETALHE} [data-acao="tirar-gravacao"]`); await etapaNaTela(p, a, 'aguardando-gravacao'); ok(!store.carregar(a).brutoNoComputador, 'e ele volta a esperar a gravação certa'); await fecharASala(p);
  await usar('g3', 'Vídeo A'); ok(store.carregar(a).brutoNoComputador?.id === 'g3', 'com outra gravação, ele segue');
  // Once she chose the style, the edit began: from there on it is cancelling.
  mac.rodar(); await etapaNaTela(p, a, 'escolhas-edicao'); await abrirNaSala(p, 'edicao', a); ok(await visivel(`${DETALHE} [data-acao="tirar-gravacao"]`), 'vale até escolher o estilo'); await mac.parar(); await chamar(`api/videos/${a}/evento`, { tipo: 'cancelou-edicao' }); await lerDeNovo(); await fecharASala(p); // the list changed: a click right after that does not count (telaQueMuda)
  await usar('g1'); const novo = store.listar().find(f => f.id !== a); await p.click('#aviso button:has-text("Desfazer")'); await etapaNaTela(p, novo.id, 'cancelado'); await lerDeNovo(); ok(true, 'num vídeo novo, Desfazer cancela ele'); await semRapidez(); await p.click('#ja-gravei'); await p.waitForSelector(`${G} [data-usar="g1"]`); ok(true, 'e a gravação volta pra lista'); await p.keyboard.press('Escape');
});

// The mode turned on with the window of the system open: another server at the same address, and a recording of 1.5 GB (of zeros, that takes no space here).
async function noLugar(server, porta) { await new Promise((r, x) => { server.on('error', x); server.listen(porta, '127.0.0.1', r); }); return server; }
await passo('modo-no-meio', async () => {
  const { config } = app.orquestrador, conf = { checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false }, GRANDE = path.join(dados, 'grande.mp4'), TAM = 1_500_000_000; fs.writeFileSync(GRANDE, ''); fs.truncateSync(GRANDE, TAM); const porTema = { roteiro, bruto: null }, id = por('Do roteiro', 'aguardando-gravacao', porTema);
  try {
    for (const onde of ['Já gravei', 'Roteiro']) {
      const antes = criarServidor({ config: { ...config, edicaoNoComputador: false }, ...conf }); await noLugar(antes.server, 0); const porta = antes.server.address().port; await p.goto(`http://127.0.0.1:${porta}/`); await p.waitForFunction(() => !!window.ESC?.ultimoEstado && window.ESC.parada()); if (onde === 'Roteiro') await abrirNaSala(p, 'roteiro', id);
      const [escolha] = await Promise.all([p.waitForEvent('filechooser'), p.click(onde === 'Roteiro' ? '#sec-roteiro [data-arquivo="gravacao"]' : '#ja-gravei')]); antes.server.closeAllConnections(); await antes.fechar();
      const depois = criarServidor({ config, ...conf }), sockets = []; depois.server.on('connection', s => sockets.push(s)); await noLugar(depois.server, porta);
      try {
        await escolha.setFiles(GRANDE); if (await p.waitForSelector('#destino.aberta', { timeout: 2500 }).then(() => true, () => false)) { await semRapidez(); await p.click('#destino-lista button:has-text("Do roteiro")'); }
        await ate(p.waitForSelector(`${G} [role="status"], ${G} .falta-rede`, { timeout: 15_000 }), `${onde}: a página percebe o modo novo e diz onde pôr`); await p.waitForTimeout(400); const passou = sockets.reduce((n, s) => n + s.bytesRead, 0); ok(passou < 1e6, `${onde}: de 1.500 MB, passaram ${(passou / 1e6).toFixed(2)} MB`);
      } finally { await p.goto('about:blank'); depois.server.closeAllConnections(); await depois.fechar(); }
    }
  } finally { janelas.length = 0; subiu.length = 0; await p.goto(url); }
});
await passo('soltar-cedo', async () => {
  // Dropped before the page knows anything of the Oficina.
  await ligar(); let soltaEstado; const espera = new Promise(r => { soltaEstado = r; }), n = subiu.length; await p.route('**/api/estado', async x => { await espera; await x.continue().catch(() => {}); }); await p.reload(); await p.waitForFunction(() => !!window.ESC?.lerEstado); await soltar(['cedo.mp4']); await p.waitForTimeout(500); ok(subiu.length === n, 'arquivo solto com a página abrindo não sai antes de ela saber do modo'); soltaEstado(); await p.unroute('**/api/estado');
  await ate(p.waitForSelector(`${G} [role="status"]`), 'e depois ela diz onde pôr'); ok(subiu.length === n, 'sem ter enviado'); await p.keyboard.press('Escape');
  await p.route('**/api/estado', x => x.abort()); await p.evaluate(() => { delete window.ESC.ultimoEstado.computador; }); const [d] = await Promise.all([p.waitForEvent('dialog'), soltar(['semrede.mp4']).then(() => {})]); ok(/Não consegui falar com a Oficina/.test(d.message()) && subiu.length === n, 'sem conseguir perguntar, também não envia, e diz'); await d.accept(); await p.unroute('**/api/estado'); await lerDeNovo();
});

await passo('estilo-fechado', async () => {
  await ligar(); const pronto = por('Pronto antigo', 'concluido'), b = por('Espera o estilo', 'escolhas-edicao', noMac('g2')); void pronto; await lerDeNovo(); await sumir(); await abrirNaSala(p, 'edicao', b); await p.waitForSelector(`${E} .estilo`); await diz(DETALHE, /A edição está fechada no seu computador agora\. Você pode escolher: ela começa sozinha depois/, 'na escolha do estilo, diz antes que só começa depois'); await tela('28-estilo-com-a-edicao-fechada');
  await clicarNoEstilo(p, `${E} .estilo`); await diz('#ver-estilo-pe', /ela começa sozinha depois/i, 'e na janela do estilo'); await tela('29-ver-estilo-com-a-edicao-fechada'); await clicarNoEstilo(p, '#ver-estilo [data-ve="usar"]'); await p.waitForSelector('#aviso:has-text("Pronto antigo")'); await diz('#aviso', /^Estilo escolhido: o estilo do vídeo “Pronto antigo”\. A edição começa sozinha quando o seu computador puder trabalhar\.$/, 'escolhido, não diz que começou'); await etapaNaTela(p, b, 'editando'); await fecharASala(p);
});

await passo('trocar-gruda', async () => {
  await ligar(); por('Minha aula', 'editando', noMac()); await acordar(); await emConexoes(); await p.click(`${C} [data-pc="trocar"]`); await diz(C, /Quando o outro entrar/, 'pediu pra trocar'); await p.click(`${C} [data-pc="codigo"]`); await p.waitForSelector(`${C} .codigo`); await p.click('#conexoes-fechar'); await p.waitForSelector('#cerebro:not(.aberta)', { state: 'attached' }); await sumir();
  await p.click('#lista [data-chave="computador"]'); await diz(C, /A edição está fechada.*Não precisa de código de novo/, 'horas depois, Abrir a edição mostra como abrir, e não a troca');
  await diz(C, /abra a pasta Oficina de Conteudo e, dentro dela, Gravacoes \(ou a pasta que você escolheu\)\. Clique duas vezes em Abrir a edicao/, 'com dois cliques, e não com o comando'); ok(!await visivel(`${C} .copiavel`), 'que fica dobrado'); await tela('35-como-abrir'); await p.click(`${C} [data-dobra="sem-arquivo"] summary`); ok(await visivel(`${C} .copiavel`), 'pra quem não acha o arquivo'); await tela('36-sem-o-arquivo'); await p.click(`${C} [data-pc="trocar"]`); await p.keyboard.press('Escape'); mac.versao = '0.0.1'; await mac.trabalho(); await lerDeNovo(); await p.click('#lista [data-chave="computador"]'); await diz(C, /rode o instalador da Oficina/, 'e com versão velha, como atualizar'); await p.keyboard.press('Escape');
});

await passo('textos', async () => {
  await ligar(); await lerDeNovo(); await p.click('#ver-duvidas'); const tudo = await p.locator('#duvidas-lista').evaluate(l => l.textContent); const falsos = [/escolha o arquivo/, /cole o link dele/, /Mandar o arquivo/, /\.oficina-de-conteudo/, /junto com a janela do Claude Code/, /claude auth login<\/code>, entre/, /No seu computador pode demorar/].filter(r => r.test(tudo)); ok(!falsos.length, `as Dúvidas não falam do outro modo (${falsos})`); await p.keyboard.press('Escape');
  await p.click('#ver-guia'); const guia = []; for (let i = 0; i < 6; i++) { guia.push(await texto('#guia-corpo')); await p.waitForTimeout(650); await p.click('#guia-seguir'); } guia.push(await texto('#guia-corpo')); ok(!/[Mm]ande o (vídeo|arquivo)/.test(guia.join()) && /pasta do seu computador/.test(guia.join()), 'nem o guia manda enviar o vídeo'); await tela('30-guia'); await p.click('#guia-fechar');
  await p.waitForFunction(() => window.ESC.parada()); await abrirNaSala(p, 'postagem'); await p.click('#sala-modos [data-modo="calendario"]'); await p.click('#sec-postagem .cal-barra [data-programar]'); await diz('#programar-jeitos', /Escolher uma gravação/, 'nem o calendário'); await p.keyboard.press('Escape'); await fecharASala(p);
  await p.route('**/api/estado', x => x.abort()); await ate(p.waitForSelector('#fechado', { state: 'visible' }), 'sem resposta do servidor'); await diz('#fechado', /Não consigo falar com a Oficina.*internet/, 'a faixa não manda abrir o Claude Code'); await p.unroute('**/api/estado'); await p.waitForSelector('#fechado', { state: 'hidden' });
});

await passo('celular', async () => {
  await ligar(); await lerDeNovo(); await tamanho(NOS[2]); await ate(p.waitForSelector('#atalhos-da-coluna', { state: 'visible', timeout: 3000 }), 'no celular, a coluna tem os botões que a cena não mostra'); await tela('31-coluna-no-celular'); await tamanho(NOS[2]); await p.click('#atalhos-da-coluna [data-atalho="conexoes"]'); await p.waitForSelector(`${C} .ok`); ok(true, 'Conexões abre sem nada esperando'); await p.click(`${C} [data-pc="desligar"]`); await p.waitForSelector('#conferir.aberta'); await semRapidez(); await p.click('#conferir-nao'); await p.waitForSelector(`${C} [data-pc="codigo"]`); ok(!c.ligacao, 'e dá pra desligar o computador da rua'); await p.keyboard.press('Escape');
  for (const [qual, janela] of [['chefe', '#cerebro.aberta'], ['duvidas', '#duvidas.aberta'], ['guia', '#guia']]) { await semRapidez(); await p.click(`#atalhos-da-coluna [data-atalho="${qual}"]`); await ate(p.waitForSelector(janela, { state: 'visible' }), `${qual}: abre`); if (qual === 'guia') await p.click('#guia-fechar'); else await p.keyboard.press('Escape'); await ate(p.waitForFunction(q => document.activeElement?.dataset.atalho === q, qual), `${qual}: e o teclado volta`); }
  // Where the scene is seen, its own buttons are enough: every size has one of the two.
  for (const [w, h] of [[320, 568], [360, 640], [844, 390], [561, 800], [700, 420], [1024, 420], [1440, 900]]) { await tamanho([w, h]); await p.waitForTimeout(300); const r = await p.evaluate(() => { const ve = s => { const c = document.querySelector(s); if (!c?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const b = c.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2; if (c.id === 'atalhos-da-coluna') return true; return !!document.elementFromPoint(x, y)?.closest(s); }; return [ve('#atalhos-da-coluna'), ve('.do-chefe'), ve('#ver-duvidas')]; }); ok(r[0] || (r[1] && r[2]), `${w}x${h}: há como chegar no chefe e nas Dúvidas (${r})`); }
  await tamanho(NOS[0]);
});

await passo('menores', async () => {
  await ligar(); await mac.gravacoes([g('g1', 'aula.mp4', { tamanho: 3 })]); await lerDeNovo(); await p.click('#ja-gravei'); await semRapidez();
  // The answer of the server is lost: the video is there.
  await p.route('**/api/videos/de-gravacao', async x => { await x.fetch(); await x.abort(); }); await p.click(`${G} [data-usar="g1"]`); await fechouG(); await p.unroute('**/api/videos/de-gravacao'); ok(store.listar().length === 1, 'resposta perdida: um vídeo só'); await diz('#aviso', /foi pra Edição/, 'e a página percebe que ele foi criado, em vez de mandar tentar de novo');
  await p.click('#ja-gravei'); await diz(`${G} [data-parte="lista"]`, /Nenhuma gravação nova/, 'com a gravação já usada ainda na pasta, não diz que ela está vazia'); await p.keyboard.press('Escape'); await soltar(['aula.mp4']); await diz(`${G} [role="status"]`, /já está no vídeo “aula”/, 'e a mesma, solta na página, é reconhecida'); await p.keyboard.press('Escape');
  await sumir(); await mac.gravacoes([]); await sumir(); await p.click('#ja-gravei'); await diz(`${G} [data-parte="lista"]`, /A lista aparece quando a edição abrir/, 'com a edição fechada, não diz que não há nenhuma'); await p.keyboard.press('Escape');
  // The same recording in two videos.
  const [x] = store.listar(); await chamar(`api/videos/${x.id}/evento`, { tipo: 'cancelou-edicao' }); await mac.gravacoes([g('g1', 'aula.mp4', { tamanho: 3 })]); const y = await chamar('api/videos/de-gravacao', { gravacao: 'g1' }); await lerDeNovo(); await abrirNaSala(p, 'edicao'); await semRapidez(); await p.click(`${E} [data-pasta="cancelados"]`); await semRapidez(); let disse = ''; p.once('dialog', d => { disse = d.message(); d.dismiss(); }); await p.click(`${E} [data-id="${x.id}"] [data-acao="voltar-pra-edicao"]`); await p.waitForTimeout(300); ok(/mesma gravação/.test(disse) && store.carregar(x.id).etapa === 'cancelado', `voltar com a gravação que já está em outro vídeo pergunta antes (${disse.slice(0, 80)})`); await fecharASala(p);
  // The error of the edit says where it was.
  await mac.gravacoes([]); const t = (await mac.trabalho()).corpo; await mac.fim(t.id, { ok: false, erro: 'Not logged in · Please run /login' }); await lerDeNovo(); await abrirNaSala(p, 'edicao', y.id); await diz(DETALHE, /No computador em que a edição roda, “Mac da Ana”: A IA está sem login/, 'o erro da edição diz em qual computador resolver'); await tela('32-erro-no-computador'); await fecharASala(p);
});
await passo('outro-computador', async () => {
  await ligar(); await mac.gravacoes([g('g1', 'aula.MOV')]); const f = await chamar('api/videos/de-gravacao', { gravacao: 'g1' }), velho = mac; await ligar({ nome: 'PC da loja' }); por('Antes na fila', 'bruto-recebido', { bruto: 'bruto.mov', brutoNoComputador: { ...g('g7', 'x.MOV'), em: 'PC da loja' } }); await acordar(); void velho;
  await abrirNaSala(p, 'edicao', f.id); await diz(DETALHE, /A gravação deste vídeo está no computador “Mac da Ana”, e agora está ligado o “PC da loja”/, 'com outro computador ligado, o vídeo diz onde está a gravação dele'); await tela('33-outro-computador'); await fecharASala(p);
});
await passo('aviso', async () => {
  await ligar(); await mac.gravacoes(tresGravacoes()); await lerDeNovo(); const cobre = []; await mac.gravacoes([...tresGravacoes(), ...[4, 5, 6, 7, 8, 9].map(n => g(`g${n}`, `aula ${n}.MOV`))]); await lerDeNovo(); for (const t of [[320, 568], [360, 640], [844, 390], [1024, 420], ...NOS]) { await tamanho(t); await semRapidez(); await p.click('#ja-gravei'); await p.waitForSelector(`${G}.aberta`); await p.evaluate(() => { const a = document.querySelector('#aviso'); a.innerHTML = '<span>“Bolo de caneca” está pronto pra você assistir.</span><button type="button">Assistir</button>'; a.hidden = false; document.documentElement.style.setProperty('--alto-do-aviso', `${a.offsetHeight}px`); /* as avisar() does */ }); await p.waitForTimeout(120);
    const n = await p.evaluate(() => { const a = document.querySelector('#aviso').getBoundingClientRect(); return [...document.querySelectorAll('#gravacoes button')].filter(b => { const r = b.getBoundingClientRect(), v = document.querySelector(b.dataset.usar ? '#gravacoes-corpo' : '#gravacoes .caixa').getBoundingClientRect(); return r.bottom <= v.bottom && r.top >= v.top && r.bottom > a.top && r.top < a.bottom && r.right > a.left && r.left < a.right; }).length; }); if (n) cobre.push(t.join('x')); if (t[0] === 360) await foto('34-aviso-360'); await p.evaluate(() => { document.querySelector('#aviso').hidden = true; }); await p.keyboard.press('Escape'); }
  ok(!cobre.length, `o aviso não cobre nenhum botão das gravações (${cobre})`); await tamanho(NOS[0]);
});

await passo('modo', async () => {
  // Off, with a video in the middle: another server on the same folder, as after the installation is changed.
  await ligar(); const id = por('Minha aula de preço', 'editando', noMac()); await mac.parar(); const { config } = app.orquestrador, sem = criarServidor({ config: { ...config, edicaoNoComputador: false }, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false }); await new Promise(r => sem.server.listen(0, '127.0.0.1', r)); sem.orquestrador.acordar();
  const era = p.url(); try {
    await p.goto(`http://127.0.0.1:${sem.server.address().port}/`); await p.waitForFunction(() => window.ESC?.ultimoEstado?.videos[0]?.modoDesligado && window.ESC.parada()); await diz('#lista', /Esperando o seu computador Minha aula de preço Vídeo A edição no seu computador está desligada/i, 'modo desligado: a coluna diz por que o vídeo está parado'); await abrirNaSala(p, 'edicao', id); await diz(DETALHE, /Falta editar A edição no seu computador está desligada.*continua de onde parou.*mande a gravação em Já gravei/, 'e o vídeo diz as duas saídas'); await tela('25-modo-desligado'); ok(await p.locator(`${E} [data-acao="cancelar-edicao"]`).isEnabled(), 'dá pra cancelar'); await fecharASala(p);
    ok(!await quantos(`${E} [data-acao="tirar-gravacao"]`), 'sem oferecer o que só vale com o modo ligado');
    // Who has everything on one computer, with a slow Oficina: the sending shows at once, and has a limit.
    const sobe = path.join(dados, 'aula-daqui.mp4'); fs.copyFileSync(MP4, sobe); let solta = null; const segura = async x => { await new Promise(r => { solta = r; }); await x.continue().catch(() => {}); }, escolher = async () => { const [e] = await Promise.all([p.waitForEvent('filechooser'), p.click('#ja-gravei')]); await e.setFiles(sobe); };
    await p.route('**/api/estado', segura); const t0 = Date.now(), nSubiu = subiu.length; await escolher(); await ate(p.waitForSelector('#envio', { state: 'visible', timeout: 1500 }), 'Enviando… aparece antes de a Oficina responder'); const [d] = await Promise.all([p.waitForEvent('dialog', { timeout: 14_000 }), Promise.resolve()]); ok(/demorou pra responder, e o arquivo não foi enviado/.test(d.message()) && Date.now() - t0 < 13_000 && subiu.length === nSubiu, `sem resposta em 10 segundos, desiste e diz (${d.message()})`); await d.accept(); ok(await p.locator('#envio').isHidden(), 'e o Enviando… sai'); solta?.(); await p.unroute('**/api/estado');
    await escolher(); await p.waitForFunction(() => window.ESC.ultimoEstado.videos.length === 2, null, { timeout: 15_000 }).catch(() => {}); ok(subiu.length === nSubiu + 1, 'respondendo, a gravação sobe como sempre'); subiu.length = 0; janelas.length = 0;
    const n = janelas.length; await Promise.all([p.waitForEvent('filechooser'), p.click('#ja-gravei')]); ok(janelas.length === n + 1 && !await visivel(G), 'Já gravei volta a pedir o arquivo'); janelas.length = n; ok(!/Edição no seu computador/.test(await texto('#lista')), 'e nada pede pra ligar um computador');
    await p.evaluate(() => dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes' } }))); await p.waitForSelector('#con-zernio > *'); ok(!await visivel(C), 'Conexões não mostra o cartão'); await p.keyboard.press('Escape'); await p.click('#ver-duvidas'); ok(!await quantos('#duvidas-lista summary:has-text("Onde eu ponho a gravação?")'), 'nem as Dúvidas'); await p.keyboard.press('Escape');
  } finally { await sem.fechar(); await p.goto(era); }
  await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await acordar(); ok((await mac.trabalho()).corpo?.ficha?.id === id, 'ligado de novo, o mesmo computador recebe o vídeo que estava no meio'); await p.click('#ver-duvidas'); ok(await visivel('#duvidas-lista summary:has-text("Onde eu ponho a gravação?")'), 'e as Dúvidas do computador voltam'); await tela('26-duvidas'); await p.keyboard.press('Escape');
});
ok(!subiu.length, `nenhuma gravação foi enviada por esta página (${subiu})`); ok(!janelas.length, 'e a janela de escolher arquivo nunca abriu com a edição no computador');
await limpo(); await terminar();
