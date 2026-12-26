// Can everything be read, and used without the mouse? Goes through the scene, the column, the five rooms, every window, the guide and the
// onboarding, at two sizes and in the two modes, and measures every text on the screen: how big it shows up (letter x scale) and how much it
// stands out from what is painted behind it. Then Tab, the focus and who gets it back. How it measures: scripts/medir-na-tela.mjs.
// Left out, on purpose:
// - the contrast of a text straight over a picture or a video of the student (its size still counts): there is no colour to compare with. With
//   something of ours in between, even half transparent, it counts, over black and over white;
// - the contrast of what is turned off (a disabled button and its label): it is not there to be used, and the rule of the 4,5 leaves it out too;
// - what is behind a text that a box of its own cuts whole (the lines after the "…"): only its parents count. How many is said at the end;
// - the panel of choices of the engine (#modal iframe): another page, from the Máquina de Edição;
// - what is drawn inside the 3D (the monitors, the boards): decoration, the same words are on the cards;
// - the colours while the mouse is over something. Card over card at every zoom is in scripts/fumaca-convite.mjs.
// `--partes=a,b` runs only those. Fake Claude and renderer, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { CHAMADAS } from '../lib/esperando.mjs';
import { escreverPNG } from '../lib/png.mjs';
import { renderFalso } from '../tests/fixtures/carrossel.mjs';
import { PERFIL } from '../tests/fixtures/perfil.mjs';
import { abrir, abrirNaSala, escolherArquivo, estiloPronto, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';
import { olho } from './medir-na-tela.mjs';

const dados = pastaTemporaria('visibilidade'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
const contexto = JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao: 'vertical', duracao: 60 }], formatos: ['reels-com-broll'], estilosVisuais: [], preferencias: null });
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_TEST_CONTEXTO: contexto });
const { app, page, novaPagina, ok, ate, url, terminar } = await abrir({ dados });
app.carrosseis.renderizar = app.desenhista.runners.renderizar = renderFalso();
const { store, roteiro, tres, referencias, postagem, conta, publicacao, falha, leitura, por } = fichasDeTeste(app, dados, MP4, contexto);
const { captar, chamar, foco } = ferramentas({ nome: 'visibilidade', store, ok, ate, url });
const TAMANHOS = [[1440, 900], [1280, 720]], MODOS = ['escuro', 'claro'];

// ---- something of everything ----
const V = {
  referencia: por('Escolher a referência', 'escolha-referencia', { pesquisa: { referencias } }), semPesquisa: por('Pesquisa que falhou', 'pesquisa', { erro: falha('pesquisa') }),
  roteiro: por('Roteiro pra aprovar', 'aprovacao-roteiro', { roteiro }), roteiroB: por('Outro roteiro pra aprovar', 'aprovacao-roteiro', { roteiro }), gravar: por('Esperando gravar', 'aguardando-gravacao', { roteiro }),
  tres: por('Três jeitos de gravar', 'aprovacao-roteiro', { ...tres, referencia: referencias[0] }), outros: por('Escolhido entre três', 'aguardando-gravacao', { ...tres, angulo: 'passos', roteiro }), semAjuste: por('Ajuste que falhou', 'roteiro', { ...tres, revisao: 'mais curto', refazerAngulo: 'passos', erro: falha('roteiro') }),
  escolher: por('Escolher o estilo', 'escolhas-edicao'), outroEscolher: por('Outro sem estilo', 'escolhas-edicao'), assistir: por('Editado pra assistir', 'aprovacao-video', { notaEdicao: 'Cortei os erros.' }, { previa: true, escolhido: true }),
  quebrou: por('Edição que falhou', 'editando', { erro: falha('edicao') }), cancelado: por('Vídeo cancelado', 'cancelado', { canceladoDe: 'editando' }), slides: por('Carrossel sem estilo', 'esperando-estilo', { tipo: 'carrossel', bruto: null }),
  legenda: por('Post pra aprovar', 'aprovacao-pacote', { postagem }), postar: por('Falta só postar', 'pronto-pra-postar', { postagem: { ...postagem, horario: '2020-01-01T18:00:00-03:00' } }), agendado: por('Post agendado', 'agendado', { postagem, publicacao: publicacao({ spc_yt: conta('esperando') }) }),
  rede: por('Rede que falhou', 'aguardando-numeros', { postagem, analise: { proxima: null, leituras: [] }, publicacao: publicacao({ spc_yt: conta('falhou', { erro: 'Vídeo curto' }), spc_ig: conta('publicado', { plataforma: 'instagram', link: 'https://example.com/ig' }) }, { publicadoEm: new Date().toISOString() }) }),
  numeros: por('Post com relatório', 'concluido', { postagem, analise: { proxima: null, leituras: [leitura('48h'), leitura('7d', { aprendizado: 'Comece com um número.', decisao: null })] } }), pronto: por('Vídeo pronto', 'concluido', { postagem }), prontoB: por('Outro vídeo pronto', 'concluido', { postagem }),
  outraPrevia: por('Outra prévia', 'aprovacao-video', {}, { previa: true }), canceladoB: por('Outro cancelado', 'cancelado', { canceladoDe: 'editando' }), largado: por('Nunca foi editado', 'cancelado', { ...tres, canceladoDe: 'aprovacao-roteiro' }), vai: ['editar-de-novo', 'copiar', 'salvar-estilo'].map(a => por(`Vai embora ${a}`, 'concluido', { postagem })),
};
const banco = app.pesquisador.banco, pastaId = banco.pastas()[0].id, nova = titulo => ({ pastaId, titulo, abertura: 'Você ainda faz isso?', porQueDeuCerto: 'Fala de um erro comum.', porQueServe: 'O seu público vive isso.', referencia: { titulo: 'Referência', url: 'https://example.com/a', criador: '@a', views: 170000, vezesAMedia: 8.5 } });
const [ideia, recusada, comErro, feita] = banco.entregar(banco.criarPedido({ tipo: 'ideias', pastaId, texto: 'x' }).id, ['Ideia nova', 'Ideia recusada', 'Ideia com erro', 'Ideia aprovada'].map(nova));
banco.mudarIdeia(recusada.id, { status: 'recusada' }); banco.mudarIdeia(comErro.id, { sinal: 'Aparece copiado em outros perfis', erro: { trabalho: 'roteiro', mensagem: 'O roteiro não saiu.' } }); banco.mudarIdeia(feita.id, { status: 'aprovada', destinos: { video: V.pronto, carrossel: null } }); banco.mudarIdeia(ideia.id, { roteiro });
banco.mudarPedido(banco.criarPedido({ tipo: 'ideias', pastaId: null, texto: 'pesquisa quebrada' }).id, { estado: 'erro', erro: 'A internet caiu.' });
const modelo = banco.guardarModelo({ roteiro });
{ const p = app.estilista.banco.criarPedido({ link: 'https://www.instagram.com/reel/XYZ/', nome: 'Estilo quebrado' }); app.estilista.banco.mudarPedido(p.id, { estado: 'erro', erro: 'Não deu pra baixar.' }); }
{ const pasta = path.join(dados, 'cerebro', 'resumos'); fs.mkdirSync(pasta, { recursive: true }); fs.writeFileSync(path.join(pasta, '2026-12-14.md'), '# Resumo da semana\n\nGanchos com número foram melhor.\n\n- Um\n- Dois'); fs.writeFileSync(path.join(pasta, 'ultimo.json'), '{"semana":"2026-12-14"}'); }
// A style left halfway, with two prints, and the references of the profile next to it.
salvarPerfil(path.join(dados, 'cerebro'), { ...PERFIL, referencias: { ...PERFIL.referencias, carrossel: ['https://www.instagram.com/p/ABC123/', '@capas.boas'] } });
const PRINT = path.join(dados, 'print.png'), PDF = path.join(dados, 'carrossel.pdf'), comecado = app.desenhista.criar({ de: 'referencia' }).id; fs.writeFileSync(PRINT, escreverPNG(400, 500, () => [250, 250, 250])); fs.writeFileSync(PDF, '%PDF-1.4');
for (let i = 0; i < 2; i++) await fetch(`${url}api/estilos-de-carrossel/${comecado}/prints`, { method: 'POST', headers: { 'x-oficina': '1', 'content-type': 'application/octet-stream' }, body: fs.readFileSync(PRINT) });
const estilo = estiloPronto(app, 'Caderno'); estiloPronto(app, 'Noite'); const carrossel = async texto => (await chamar('api/carrosseis', { de: 'tema', texto, objetivo: 'ensinar', chamada: { para: 'seguir' } })).id, slides = await carrossel('Organizar a semana'), slidesB = await carrossel('Perde um slide'); // the second one is changed by a page
{ const arq = path.join(dados, 'foto.png'); for (const [i, n] of ['foto', 'mesa'].entries()) { fs.writeFileSync(arq, escreverPNG(400, 500, () => [250, 250, 250 - i])); await fetch(`${url}api/fotos`, { method: 'POST', headers: { 'x-oficina': '1', 'content-type': 'application/octet-stream', 'x-nome-arquivo': `${n}.png` }, body: fs.readFileSync(arq) }); } }
// A Tweet with everything that asks for something: a pair of images, warnings, a photo of the owner, the task, the story and its pages.
const tweet = (await chamar('api/carrosseis', { de: 'tema', texto: 'Vender bolo por encomenda', objetivo: 'ensinar', chamada: { para: 'comentar', palavra: 'BOLO', entrega: 'a planilha de pedidos' }, visual: 'tweet' })).id;
for (let i = 0; i < 200 && [slides, slidesB, tweet].some(id => store.carregar(id)?.etapa !== 'aprovacao-pacote'); i++) await new Promise(r => setTimeout(r, 100));
{ const cs = app.carrosseis, [a, b, c] = cs.ler(tweet).slides.map(s => s.id); await cs.mudar(tweet, { tipo: 'imagem', slide: a, foto: 'f1' }); await cs.mudar(tweet, { tipo: 'imagem', slide: a, lugar: 1, foto: 'f2' }); await cs.mudar(tweet, { tipo: 'texto', slide: c, campos: { texto: 'x '.repeat(260) } });
  cs.guardar(tweet, x => { x.slides[1].fotoSua = 'o seu caderno'; x.naoAchei = { [b]: { texto: x.slides[1].campos.texto, frases: ['no balcão'] } }; x.recado = 'A história é parecida com o tema, mas não é igual. Se não servir, use Contar outra história.'; }); }
const comTarefa = p => trocar(p, `**/api/carrosseis/${tweet}`, j => { j.tarefa = { slide: j.slides[1].id, frase: 'Hoje, anote cada pedido num caderno só.' }; j.gente = { nome: 'Neide Souza', ano: 2019 }; j.recado = ['A história é parecida com o tema, mas não é igual. Se não servir, use Contar outra história.', 'Nem todas as páginas da história abriram na conferência. Abra os links em De onde veio antes de aprovar.', 'O texto não responde direto à pergunta do tema. Se você tem essa resposta, ponha no slide 2.'].join('\n'); });
// The profile photo of the Tweets, and the same page as if there were none yet: the window that asks for a carousel asks for it.
const RETRATO = path.join(dados, 'retrato.png'); fs.writeFileSync(RETRATO, escreverPNG(400, 600, (x, y) => [200, y >> 2, 120])); await fetch(`${url}api/marca/foto`, { method: 'POST', headers: { 'x-oficina': '1', 'content-type': 'application/octet-stream', 'x-nome-arquivo': 'retrato.png' }, body: fs.readFileSync(RETRATO) });
const DA_MARCA = ['**/api/marca', '**/api/estilos-de-carrossel'], NC = '#pedir-carrossel';
async function semFoto(p) { for (const rota of DA_MARCA) await trocar(p, rota, j => { (j.marca || j).foto = null; }); p.mexer = j => { j.estilosDeCarrossel.aprovados = 0; }; await p.reload(); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(p); }
async function mandarRetrato(p) { for (const rota of DA_MARCA) await p.unroute(rota); await escolherArquivo(p, `${NC} [data-arquivo="foto-de-perfil"]`, RETRATO); await p.waitForFunction(() => document.querySelector('#pedir-carrossel [data-enquadrar] img')?.naturalWidth); }
// What only lasts while a room works, put in the readings of the page.
const PASSOS = ['Transcrição', 'Cortes', 'Gráficos', 'Legendas', 'Som', 'Conferência'].map((nome, i) => ({ nome, situacao: i < 3 ? 'feito' : i === 3 ? 'agora' : 'falta' }));
const TRABALHANDO = [{ id: 'j1', tema: '3 automações pra loja', etapa: 'editando', primeiraMedida: true, andamento: { progresso: 0.4, mensagem: 'Colocando as legendas', passos: PASSOS }, tempo: { texto: 'Faltam uns 9 min' } }, { id: 'j2', tipo: 'carrossel', tema: 'Como organizar a semana', etapa: 'montando-carrossel', andamento: { progresso: null, mensagem: 'Conferindo os slides' }, tempo: null }, { id: 'j3', tema: 'Espera a vez', etapa: 'editando', naFila: true, andamento: null, tempo: null }];

// ---- the pages ----
async function pagina([width, height] = TAMANHOS[0], { calma = false, cena = false } = {}) {
  const p = await novaPagina(); p.mexer = () => {}; await p.setViewportSize({ width, height }); await p.addInitScript(olho);
  await p.addInitScript(() => { const era = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'ofc-onboarding' ? null : era.call(this, k); }; }); // the pages share the storage, and one would go on from where the other stopped
  if (calma) { // the sign of the focus is read in the moment it comes; the notices are of what the other pages do, and one would be over what is looked at
    await p.emulateMedia({ reducedMotion: 'reduce' }); await p.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>* { transition: none !important; } #aviso { display: none !important; }</style>')));
  }
  await trocar(p, '**/api/estado', j => { j.videos.push(...TRABALHANDO.map(v => ({ pular: [], historico: [], criadaEm: 1, erro: null, trabalhando: true, ...v }))); Object.assign(j.inicio, { convite: false, novidade: false }); p.mexer(j); });
  await p.goto(url); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(p); if (!cena) await p.evaluate(() => { window.ESC.cena.visible = false; }); return p; // nothing is drawn in 3D where only the windows are looked at
}
// The same answer of the server with something changed.
// The computer busy, a connection may drop: the page asks again by itself.
const trocar = (p, rota, fn) => p.route(rota, async x => { try { const j = await (await x.fetch()).json(); fn(j); await x.fulfill({ json: j }); } catch { await x.abort().catch(() => {}); } });
const quieta = p => p.waitForFunction(() => window.ESC.parada()), lerDeNovo = p => p.evaluate(() => window.ESC.lerEstado());
const tema = (p, modo) => p.evaluate(m => window.ESC.tema(m === 'claro'), modo);
let medidos = 0, sobreFoto = 0, cortados = 0;
// One screen in the two modes: only what is on top is read.
async function tela(p, nome, ...raizes) {
  const { width, height } = p.viewportSize();
  for (const modo of MODOS) {
    await tema(p, modo); const r = await p.evaluate(l => window.__olho.medir(l), raizes); medidos += r.quantos; sobreFoto += r.sobreFigura; cortados += r.soPais;
    ok(r.quantos > 0 && !r.ruins.length, `${nome}, ${modo}, ${width}x${height}: ${r.quantos} textos${r.ruins.map(x => `\n    ${x.regra}: ${x.onde} “${x.texto}” tem ${x.medida}, pede ${x.pede}`).join('')}`);
  }
}
const sala = async (p, s, item, nome = `${s}: ${item || 'lista'}`) => { await abrirNaSala(p, s, item); await p.waitForTimeout(80); await tela(p, nome, '#sala', '#aviso'); };
const clicar = async (p, s, chegou) => { await p.click(s); await p.waitForSelector(chegou, { state: 'visible' }); await p.waitForTimeout(60); };
// The calendar with a card of each state, more than three on the same day, and what a card can say besides that.
const CAL = '#sec-postagem .calendario', noDia = (dias, h) => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), x.getDate() + dias, h).toISOString(); };
async function noCalendario(p) {
  const hoje = [V.escolher, V.roteiro, V.legenda, V.quebrou, V.gravar, slides]; p.mexer = j => { for (const id of hoje) j.videos.find(v => v.id === id).dataPlanejada = noDia(0, 23); const de = id => j.videos.find(v => v.id === id); Object.assign(de(V.agendado).publicacao, { conferirData: 1 }); de(V.agendado).publicacao.pedido.quando = new Date().getDay() === 6 ? noDia(0, 22) : noDia(1, 9); /* on a Saturday, tomorrow is another week; before the ones of 23:00, or the month would hide it */ de(V.pronto).publicacao = { ...de(V.rede).publicacao, contas: {} }; };
  await lerDeNovo(p); await abrirNaSala(p, 'postagem'); await p.click('#sala-modos [data-modo="calendario"]'); await p.waitForSelector(CAL); await p.waitForTimeout(80);
}
// The strategy of the month, each of its screens as the server would send it: the clock of this test never invites (DIA_SEM_CONVITE in scripts/comum.mjs).
const PLANO = { foco: 'Vender pelo WhatsApp, pra quem trabalha sozinho', mais: ['Conversas de venda contadas do começo ao fim'], menos: ['Dicas de ferramenta'], assuntos: ['O cliente que some depois do preço', 'Como responder quando dizem que está caro', 'O áudio longo que ninguém ouve'] };
const DO_MES = { convite: null, atual: { mes: '2026-12', plano: PLANO, texto: '' }, pedido: null, antigas: ['2026-11', '2026-10'], resumoDoMes: { mes: '2026-12', postados: 9, prontos: 9, medidos: 7, marco: '7d', melhor: { nome: 'Cobrar sem medo', views: 12000, vezes: 3 }, pior: { nome: 'Três aplicativos', views: 900, vezes: null }, temNumeros: true } };
const PEDIDO = { id: 'p', texto: 'mais vendas', ajuste: null, estado: 'pronto', plano: PLANO, erro: null }, ESTRATEGIA = { convite: { convite: '2027-01' }, pensando: { pedido: { ...PEDIDO, estado: 'fila', plano: null } }, erro: { pedido: { ...PEDIDO, estado: 'erro', erro: 'O Claude não respondeu.', ajuste: 'mais curto' } }, plano: { pedido: PEDIDO }, agora: {} };
async function noMes(p, qual) {
  const d = { ...DO_MES, ...ESTRATEGIA[qual], rev: qual, mes: '2027-01' }; await p.unroute('**/api/estrategia'); await p.route('**/api/estrategia', x => x.fulfill({ json: d }));
  p.mexer = j => { j.estrategia = { rev: qual, mes: d.mes, convite: d.convite, pronta: d.pedido?.estado === 'pronto', erro: d.pedido?.estado === 'erro', pensando: d.pedido?.estado === 'fila' }; }; await lerDeNovo(p);
}
const PLACAS = '.badge, .pill, #convite', PAGINA = ['#hud', '#painel', '#ajuda', '#zoomCtl', '#overviewBtn'];

const LEITURAS = {
  async cena(p) {
    const placas = async onde => { const { width } = p.viewportSize(), n = await p.evaluate(s => window.__olho.batem(s), PLACAS); ok(!n.length, `${onde}, ${width}: placas, nomes e botões da cena não se cobrem (${n})`); };
    const chefe = async onde => ok(await p.evaluate(() => { const c = document.querySelector('.do-chefe'), r = c.getBoundingClientRect(); return c.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && r.left >= 0 && r.right <= document.querySelector('#painel').getBoundingClientRect().left && r.bottom <= innerHeight; }), `${onde}: “Falar com o chefe ›” à vista`);
    await tela(p, 'cena e coluna', ...PAGINA); await placas('cena'); await chefe('cena');
    const { width, height } = p.viewportSize(); for (const [w, h] of width > 1300 ? [[1024, 700], [960, 800]] : [[1366, 650], [800, 700], [899, 600]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(120); await quieta(p); await placas(`cena em ${w}x${h}`); await chefe(`cena em ${w}x${h}`); const n = await p.evaluate(() => [...document.querySelectorAll('.badge')].filter(b => b.checkVisibility({ visibilityProperty: true, opacityProperty: true })).length); ok(n === 5, `cena em ${w}x${h}: as cinco placas à vista (${n})`); } await p.setViewportSize({ width, height }); await p.waitForTimeout(120); await quieta(p);
    // Everything a card can ask for, in the three sizes of a card: in one line, with the ›.
    const quebram = await p.evaluate(textos => { const b = document.querySelector('.badge[data-sala="postagem"]'), botao = b.querySelector('.b-abrir'), era = [b.className, botao.textContent], l = []; for (const t of ['', 'resumida', 'resumida minima']) for (const x of textos) { b.className = `badge da-sala ${t}`; botao.textContent = `${x} ›`; const r = document.createRange(); r.selectNodeContents(botao); if (new Set([...r.getClientRects()].map(c => Math.round(c.top))).size > 1 || botao.scrollWidth > botao.clientWidth) l.push(`${x} (${t || 'inteira'})`); } [b.className, botao.textContent] = era; return l; }, [...Object.values(CHAMADAS), 'Abrir', 'Como instalar']);
    ok(!quebram.length, `o botão da placa cabe numa linha (${quebram.join(', ')})`);
    p.mexer = j => { j.inicio.convite = j.inicio.novidade = true; j.avisos = { postForMe: 'reconectar' }; j.conexoes = { ...j.conexoes, postForMe: true }; j.servicoAtivo = 'postForMe'; j.checagem = { ok: false, mensagem: 'Instale o FFmpeg.', itens: [{ nome: 'FFmpeg', ok: false }] }; };
    await lerDeNovo(p); await p.waitForSelector('#convite', { state: 'visible' }); await p.waitForTimeout(80); await tela(p, 'convite, novidade e avisos nas placas', ...PAGINA); await placas('convite');
    await p.keyboard.press('3'); await p.waitForSelector('#sala-reparo', { state: 'visible' }); await tela(p, 'aviso no topo da sala', '#sala'); await fecharASala(p); p.mexer = () => {}; await lerDeNovo(p); await quieta(p);
    // Close, the cards are on the floor of their rooms and the names of the robots show up.
    const inicio = await p.evaluate(() => window.ESC.view.zoom);
    for (const z of [inicio, 1.1, 1.3, 1.8, 2.5]) for (const k of ['edicao', 'pesquisa', 'analise']) {
      await p.evaluate(([s, v]) => { const { view, salas } = window.ESC, c = salas[s].centro; view.zoom = v; view.target.set(c.x + 4, 0, c.z - 4); }, [k, z]); await p.waitForTimeout(60); const onde = `${k}, zoom ${z.toFixed(1)}`; await placas(onde);
      if (z === 1.3 || z === 2.5) { await tela(p, onde, '#hud', '#overviewBtn'); ok(await p.evaluate(s => document.querySelector(`.pill[data-sala="${s}"]`).checkVisibility({ visibilityProperty: true }), k), `${onde}: o nome do robô aparece`); }
    }
    await p.evaluate(() => window.ESC.visaoGeral()); await p.waitForTimeout(100); await quieta(p);
    p.mexer = j => { j.videos = []; j.ideias = { ...j.ideias, novas: {}, erros: {}, ideiasComErro: {} }; }; await lerDeNovo(p); await tela(p, 'coluna vazia', '#painel');
  },
  async ideias(p) {
    // What only lasts while a room works: here, in what the server answers.
    await trocar(p, '**/api/ideias', j => { const [a, b] = j.ideias.filter(i => i.status === 'nova'); a.trabalho = 'modificar'; b.trabalho = 'roteiro'; j.pastas.push({ id: 'outra', nome: 'Outra pasta', sobre: '' }); j.pedidos.push(...[['ideias', pastaId], ['estilo', null]].map(([tipo, de]) => ({ id: tipo, tipo, pastaId: de, modeloId: modelo.id, texto: '', estado: 'fila', erro: null, aviso: null }))); });
    await p.reload(); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(p); await sala(p, 'pesquisa', `pasta:${pastaId}`, 'pesquisa: trabalhando'); await sala(p, 'roteiro', `modelo:${modelo.id}`, 'roteiro: trabalhando');
    // Searching with nothing open; an idea whose video is not made yet; the scripts being written.
    const video = (j, id) => j.videos.find(v => v.id === id); p.mexer = j => { j.videos = j.videos.filter(v => !['escolha-referencia', 'pesquisa'].includes(v.etapa)); Object.assign(video(j, V.pronto), { etapa: 'aguardando-gravacao', exportadoEm: null }); j.videos.push({ id: 'j4', tema: 'Sendo escrito agora', etapa: 'roteiro', pular: [], historico: [], criadaEm: 1, erro: null, trabalhando: true, andamento: null, tempo: null }); };
    await fecharASala(p); await lerDeNovo(p); await abrirNaSala(p, 'pesquisa'); await p.waitForSelector('#sec-pesquisa .nada-aberto:has-text("Procurando…")'); await tela(p, 'pesquisa: procurando', '#sala'); await abrirNaSala(p, 'pesquisa', `pasta:${pastaId}`); await p.waitForSelector('#sec-pesquisa .selo-ideia:text-is("Em produção")'); await tela(p, 'pesquisa: em produção', '#sala'); await abrirNaSala(p, 'roteiro', 'j4'); await p.waitForSelector('#sec-roteiro .quanto-leva'); await tela(p, 'roteiro: escrevendo os três', '#sala'); p.mexer = () => {};
    await p.unroute('**/api/ideias'); await p.reload(); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(p);
    await sala(p, 'pesquisa'); await sala(p, 'pesquisa', `pasta:${pastaId}`); await p.click('#sec-pesquisa summary'); await clicar(p, `#sec-pesquisa .ideia[data-id="${ideia.id}"] [data-ideia="modificar"]`, '#sec-pesquisa [data-rascunho^="modificar-"]'); await tela(p, 'pesquisa: mudando uma ideia e as recusadas', '#sala');
    await sala(p, 'pesquisa', V.referencia); await sala(p, 'pesquisa', V.semPesquisa);
    await sala(p, 'roteiro', V.roteiro); await sala(p, 'roteiro', V.gravar);
    // The three angles: with the window for them, with a field open, with the list back (one at a time) and in the reading window; and the others of a chosen one.
    await sala(p, 'roteiro', V.tres); await clicar(p, '#sec-roteiro .angulo[data-parte="passos"] [data-modificar]', '#sec-roteiro .angulo .mudanca textarea'); await tela(p, 'roteiro: pedindo ajuste de um dos três', '#sala'); await p.click('#sec-roteiro .angulo [data-acao="ler"]'); await p.waitForSelector('#leitura.aberta'); await tela(p, 'leitura com abas', '#leitura'); await p.keyboard.press('Escape');
    // One of them written again.
    const refeito = mais => { p.mexer = j => { Object.assign(video(j, V.tres), mais); }; return lerDeNovo(p); }; await refeito({ etapa: 'roteiro', trabalhando: true, revisao: 'mais curto', refazerAngulo: 'passos' }); await refeito({ historico: [{ em: 1, etapa: 'aprovacao-roteiro', nota: 'concluiu' }] }); await p.waitForSelector('#sec-roteiro .angulo .selo-ideia:text-is("Mudado agora")'); await tela(p, 'roteiro: um mudado agora', '#sala');
    await p.waitForTimeout(650); await clicar(p, '#sec-roteiro .voltar', '#sec-roteiro .nomes-dos-angulos'); await tela(p, 'roteiro: os três com a lista ao lado', '#sala'); await sala(p, 'roteiro', V.semAjuste); await sala(p, 'roteiro', V.outros); await clicar(p, '#sec-roteiro .outros-angulos summary', '#sec-roteiro [data-acao="trocar-angulo"]'); await tela(p, 'roteiro: outros ângulos', '#sala'); await sala(p, 'roteiro', `modelo:${modelo.id}`);
    await clicar(p, '#sec-roteiro [data-modelo="ler"]', '#leitura.aberta'); await tela(p, 'leitura', '#leitura'); await p.keyboard.press('Escape');
    await sala(p, 'analise', V.numeros); await sala(p, 'analise', 'resumos');
  },
  async edicao(p) {
    await trocar(p, '**/api/estilos', j => { j.pedidos.push({ id: 'x', nome: 'Aprendendo um', link: null, estado: 'fila', passo: 'Baixando o vídeo', erro: null }); });
    await sala(p, 'edicao'); await sala(p, 'edicao', V.escolher); await clicar(p, '#sec-edicao .lado-detalhe .estilo', '#ver-estilo.aberta'); await tela(p, 'estilo', '#ver-estilo'); await p.keyboard.press('Escape');
    await sala(p, 'edicao', V.assistir); await p.click('#sec-edicao [data-modificar]'); await tela(p, 'edicao: pedindo uma mudança', '#sala'); await p.click('#sec-edicao [data-desistir]'); await clicar(p, '#sec-edicao [data-acao="previa"]', '#previa.aberta'); await tela(p, 'prévia', '#previa'); await p.keyboard.press('Escape');
    await sala(p, 'edicao', V.quebrou); await sala(p, 'edicao', 'cancelados'); await sala(p, 'edicao', 'estilos'); await sala(p, 'edicao', 'carrossel'); await sala(p, 'edicao', V.slides); await clicar(p, '#sala-topo [data-sala="roteiro"]', '#sec-roteiro');
    await abrirNaSala(p, 'edicao', 'carrossel'); await clicar(p, `#sec-edicao [data-pasta="carrossel:${estilo}"]`, '#sec-edicao .slide-exemplo'); await tela(p, 'edicao: um estilo de carrossel', '#sala'); await p.click('#sec-edicao .voltar.dentro');
    await p.waitForTimeout(620); await clicar(p, '#sec-edicao [data-carrossel="criar"]', '#sec-edicao .partida'); await tela(p, 'edicao: de onde partir', '#sala'); await p.click('#sec-edicao .voltar.dentro');
    await p.waitForTimeout(620); await clicar(p, `#sec-edicao [data-pasta="carrossel:${comecado}"]`, '#sec-edicao .print img'); await escolherArquivo(p, '#sec-edicao button[data-arquivo="prints"]', PDF); await p.waitForSelector('#sec-edicao .fotos-recusadas'); await tela(p, 'edicao: os prints de um estilo', '#sala'); await p.click('#sec-edicao .voltar.dentro');
    // The photos without a description, one of them open; and the top of the panel of the engine.
    await trocar(p, '**/api/estilos-de-carrossel', j => { for (const f of j.fotos) f.descricao = ''; j.fotos[0].erro = 'Não consegui olhar.'; }); p.mexer = j => { j.estilosDeCarrossel.rev += 'x'; }; await lerDeNovo(p);
    await p.waitForSelector('#sec-edicao .grade-de-fotos i'); await p.click('#sec-edicao .grade-de-fotos button'); await tela(p, 'edicao: fotos', '#sala'); await p.evaluate(() => document.querySelector('#modal').classList.add('aberto')); await tela(p, 'topo do painel do motor', '#modal');
  },
  async postagem(p) {
    await p.route('**/api/redes', x => x.fulfill({ json: { contas: [{ id: 'a', plataforma: 'youtube', usuario: 'Teste' }, { id: 'b', plataforma: 'instagram', usuario: 'teste' }] } })); await sala(p, 'postagem', V.legenda); p.mexer = j => { j.conexoes = { ...j.conexoes, postForMe: true }; j.servicoAtivo = 'postForMe'; }; await p.reload(); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(p);
    for (const i of [V.legenda, V.postar, V.agendado, V.rede, slides]) await sala(p, 'postagem', i);
    await fecharASala(p); await quieta(p); await clicar(p, '[data-acao-lista="historico"]', '#historico.aberta'); await tela(p, 'Prontos', '#historico'); await clicar(p, `#hist-lista [data-ver="${V.numeros}"]`, '#hist-dados .placar'); await tela(p, 'Prontos: com números', '#historico');
    await clicar(p, '#hist-dados [data-acao="salvar-estilo"]', '#guardar-estilo.aberta'); await tela(p, 'guardar estilo', '#guardar-estilo'); await p.keyboard.press('Escape'); await clicar(p, '#hist-dados [data-acao="editar-de-novo"]', '#outra-versao.aberta'); await tela(p, 'editar de novo', '#outra-versao'); await p.keyboard.press('Escape'); await clicar(p, '#hist-dados [data-acao="fazer-carrossel"]', `${NC}.aberta`); await tela(p, 'fazer carrossel de um vídeo', NC); await p.keyboard.press('Escape');
    p.mexer = j => { for (const v of j.videos) v.podeVirarCarrossel = false; }; await lerDeNovo(p); await p.waitForSelector('#hist-sem-carrossel'); await tela(p, 'Prontos: vídeo sem fala', '#historico');
  },
  // The other service: Conexões in each of its states, the approval with every notice a network may have, and what is said of a post that went by it.
  async zernio(p) {
    const Z = '#con-zernio', C = (id, plataforma, usuario, mais = {}) => ({ id, plataforma, usuario, ...mais }), todas = [C('a', 'instagram', '@ana'), C('b', 'tiktok', '@ana'), C('c', 'x', '@ana'), C('d', 'facebook', 'Loja', { precisaReligar: true })]; let contas = todas, acabou = false, ligado = true, login = null; const LOGIN = { id: 'l1', situacao: 'esperando', endereco: 'http://127.0.0.1:9/oauth', erro: null, naoEsta: 'Ana Teste (Loja da Ana)' };
    const noZernio = mais => ({ ...publicacao({}, mais), servico: 'zernio' }), de = (j, id) => j.videos.find(v => v.id === id), longe = async () => { await p.keyboard.press('0'); await p.waitForTimeout(200); await quieta(p); await p.waitForTimeout(700); }; // the camera stays on the boss when his window closes, and the rest is dimmed
    await p.route('**/api/redes', x => x.fulfill({ json: { servico: 'zernio', contas, redes: ['a'] } })); await p.route('**/api/zernio/entrar', x => { login = LOGIN; return x.fulfill({ json: LOGIN }); }); await p.route('**/api/zernio/cancelar-login', x => { login = null; return x.fulfill({ json: {} }); }); await p.addInitScript(() => { window.open = () => null; });
    p.mexer = j => { j.conexoes = { zernio: ligado, postForMe: true }; j.servicoAtivo = ligado ? 'zernio' : 'postForMe'; j.contaDoZernio = ligado ? 'Ana Teste (Loja da Ana)' : null; j.avisos = { zernio: acabou ? 'reconectar' : null }; j.loginDoZernio = login;
      Object.assign(de(j, V.agendado), { deOutraConta: true, publicacao: noZernio({ contas: { d: conta('esperando', { plataforma: 'facebook', usuario: 'Loja', parada: 'account_inactive' }) } }) }); Object.assign(de(j, V.rede), { publicacao: noZernio({ contas: { b: conta('publicado', { plataforma: 'tiktok', usuario: '@ana' }) } }) }); };
    await p.reload(); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(p); await clicar(p, '.do-chefe', '#cerebro.aberta'); await p.click('#cerebro [data-aba="conexoes"]');
    await p.waitForSelector(`${Z} .redes-ligadas`); await tela(p, 'conexões: dentro do Zernio', '#cerebro'); contas = []; await p.evaluate(() => dispatchEvent(new Event('focus'))); await p.waitForTimeout(2100); await p.evaluate(() => dispatchEvent(new Event('focus'))); await p.waitForSelector(`${Z} .falta-rede`); await tela(p, 'conexões: sem rede nenhuma', '#cerebro');
    acabou = true; await lerDeNovo(p); await p.waitForSelector(`${Z}:has-text("Entre de novo")`); await tela(p, 'conexões: login acabado', '#cerebro'); await p.click(`${Z} .forte`); await p.waitForSelector(`${Z} details[open]`); await tela(p, 'conexões: esperando o login', '#cerebro'); login = { ...LOGIN, situacao: 'recusado', endereco: null, erro: 'Você não autorizou a Oficina no Zernio. Se foi sem querer, clique em Tentar de novo.' }; await lerDeNovo(p); await p.waitForSelector(`${Z}:has-text("Ainda não deu certo")`); await tela(p, 'conexões: login recusado', '#cerebro'); login = LOGIN; await lerDeNovo(p); await p.waitForSelector(`${Z} .trabalho`); await p.waitForTimeout(650); await p.click(`${Z} [data-con="cancelar-login"]`); await p.keyboard.press('Escape'); await longe(); await tela(p, 'login acabado: coluna e placas', ...PAGINA);
    await abrirNaSala(p, 'postagem', V.legenda); await p.waitForSelector('#sala-reparo', { state: 'visible' }); await tela(p, 'postagem: login acabado', '#sala'); acabou = false; contas = todas; await lerDeNovo(p); await p.waitForSelector('#sec-postagem .publicar .aviso-rede'); await tela(p, 'postagem: as redes do Zernio', '#sala'); await p.check('#sec-postagem .publicar input[data-conta="a"]'); await p.click('#sec-postagem [data-quando="agora"]'); await p.click('#sec-postagem [data-acao="publicar"]'); await p.waitForSelector('#conferir.aberta'); await p.waitForTimeout(650); await tela(p, 'postagem: publicar agora?', '#conferir'); await p.keyboard.press('Escape'); await p.click('#sec-postagem [data-quando="agendar"]'); await p.fill('#sec-postagem [data-campo="quando"]', '2020-01-01T10:00'); await p.waitForSelector('#sec-postagem [data-passou]', { state: 'visible' }); await tela(p, 'postagem: a hora que passou', '#sala');
    for (const [id, tem] of [[V.agendado, '.aviso-rede'], [V.rede, '.entregue']]) { await abrirNaSala(p, 'postagem', id); await p.waitForSelector(`#sec-postagem ${tem}`); await tela(p, `postagem: ${tem.slice(1)}`, '#sala'); }
    await fecharASala(p); ligado = false; await lerDeNovo(p); await quieta(p); await clicar(p, '.do-chefe', '#cerebro.aberta'); await p.click('#cerebro [data-aba="conexoes"]'); await p.waitForSelector(`${Z} [data-con="entrar"]`); await tela(p, 'conexões: fora do Zernio', '#cerebro'); login = LOGIN; await lerDeNovo(p); await p.waitForSelector(`${Z} .trabalho`); ligado = true; login = { ...LOGIN, situacao: 'entrou' }; await lerDeNovo(p); await p.waitForSelector('#conferir.aberta'); await p.waitForTimeout(650); await tela(p, 'conexões: ficar nesta conta', '#conferir'); await p.keyboard.press('Escape'); login = null; ligado = false; await lerDeNovo(p); await p.keyboard.press('Escape'); await p.unrouteAll({ behavior: 'ignoreErrors' });
  },
  async calendario(p) {
    await noCalendario(p); await tela(p, 'calendário: semana', '#sala'); await p.hover(`${CAL} .dia.hoje .no-vazio`); await tela(p, 'calendário: o vazio de um dia', `${CAL} .rolagem`); await p.selectOption(`${CAL} select`, 'mes'); await p.waitForSelector(`${CAL} [data-mais]`); await p.hover(`${CAL} .mes .cartao-do-dia[data-move]`); await tela(p, 'calendário: mês', '#sala'); await p.selectOption(`${CAL} select`, 'semana');
    await clicar(p, `${CAL} .cal-barra [data-programar]`, '#programar.aberta'); await p.waitForSelector('#programar [data-da-ideia]'); await tela(p, 'programar conteúdo', '#programar'); await p.click('#programar [data-novo="ideia"]'); await p.click('#programar [data-novo="mandar"]'); await p.waitForSelector('#programar-erro:not(:empty)'); await tela(p, 'programar: escrever uma ideia', '#programar'); await p.keyboard.press('Escape');
    await clicar(p, `${CAL} [data-mudar-data="${V.legenda}"]`, '#mudar-data.aberta'); await p.fill('#mudar-data-quando', ''); await p.click('#mudar-data .forte'); await tela(p, 'mudar data', '#mudar-data'); await p.keyboard.press('Escape'); await clicar(p, `${CAL} [data-mudar-data="${V.agendado}"]`, '#mudar-data.aberta'); await tela(p, 'mudar data de um agendado', '#mudar-data'); await p.keyboard.press('Escape');
    const { width, height } = p.viewportSize(); await p.setViewportSize({ width: 800, height: 700 }); await p.waitForTimeout(100); await tela(p, 'calendário: lista dos dias', '#sala'); await p.setViewportSize({ width, height }); p.mexer = j => { j.videos = []; }; await lerDeNovo(p); await p.waitForSelector(`${CAL} .vazio-de-tudo`); await tela(p, 'calendário: vazio', '#sala');
  },
  async tweet(p) {
    const P = '#sec-postagem', irPro = async n => { await p.click(`${P} .tira [data-slide] >> nth=${n - 1}`); await p.waitForTimeout(80); }; await comTarefa(p); await sala(p, 'postagem', tweet, 'tweet: duas imagens'); await p.click(`${P} .recado-geral summary`); await p.click(`${P} [data-dobra="refazer"] summary`); await p.click(`${P} [data-dobra="veio"] summary`); await p.waitForTimeout(80); await tela(p, 'tweet: tudo aberto', '#sala');
    await irPro(2); await p.waitForSelector(`${P} .foto-sua`); await clicar(p, `${P} [data-ferramenta="link"]`, `${P} [data-no-slide="link"]`); await p.click(`${P} [data-no-slide] .usar`); await p.waitForSelector(`${P} [data-no-slide] .erro`); await tela(p, 'tweet: foto sua, a tarefa, o aviso e um link recusado', '#sala'); await clicar(p, `${P} [data-ferramenta="buscar"]`, `${P} [data-no-slide="buscar"]`); await tela(p, 'tweet: buscar outra', '#sala'); await irPro(3); await tela(p, 'tweet: não coube', '#sala');
    await clicar(p, `${P} [data-acao="aprovar"]`, '#conferir.aberta'); await tela(p, 'antes de aprovar', '#conferir'); await p.keyboard.press('Escape'); await p.waitForTimeout(650);
    for (const a of ['outra-historia', 'trocar-visual']) { await clicar(p, `${P} [data-dobra="refazer"] [data-slide-acao="${a}"]`, '#conferir.aberta'); await tela(p, `confirmar: ${a}`, '#conferir'); await p.keyboard.press('Escape'); await p.waitForTimeout(650); }
    p.mexer = j => { Object.assign(j.videos.find(v => v.id === tweet), { etapa: 'roteiro', trabalhando: true, outraHistoria: { dica: '' }, andamento: { progresso: null, mensagem: 'Apurando a história' } }); }; await lerDeNovo(p); await p.waitForSelector(`${P} .andando`); await tela(p, 'tweet: contando outra história', '#sala'); p.mexer = () => {};
  },
  async estrategia(p) {
    const E = '#estrategia'; await noMes(p, 'convite'); await tela(p, 'o chefe esperando', ...PAGINA); await clicar(p, '#lista [data-abrir="chefe"]', '#cerebro.aberta');
    for (const [qual, tem, campo] of [['convite', '.escolhas-do-mes', 'mudar'], ['pensando', '.chefe-pensando'], ['erro', '.erro'], ['plano', '[data-chefe="aprovar"]', 'abrir-ajuste'], ['agora', '.meses']]) {
      await noMes(p, qual); await p.waitForSelector(`${E} ${tem}`); await tela(p, `estratégia: ${qual}`, '#cerebro'); if (!campo) continue;
      await p.waitForTimeout(650); await clicar(p, `${E} [data-chefe="${campo}"]`, `${E} textarea`); await p.click(`${E} .pe .forte`); await p.waitForSelector(`${E} [role="alert"]`); await tela(p, `estratégia: ${qual}, escrevendo`, '#cerebro'); await p.waitForTimeout(650); await p.click(`${E} [data-chefe="cancelar"]`);
    }
    await p.route('**/api/pesquisas', x => x.fulfill({ json: {} })); await p.waitForTimeout(650); await clicar(p, `${E} [data-chefe="pesquisar"]`, `${E} [aria-disabled="true"]`); await tela(p, 'estratégia: pedido feito', '#cerebro'); await p.evaluate(() => localStorage.removeItem('ofc-assuntos-pedidos'));
  },
  async janelas(p) {
    await clicar(p, '.do-chefe', '#cerebro.aberta'); const blocos = await p.locator('#cerebro-blocos button').count(); for (let i = 0; i < blocos; i++) { await p.click(`#cerebro-blocos [data-bloco="${i}"]`); await tela(p, `chefe: perfil ${i + 1}`, '#cerebro'); }
    await clicar(p, '#cerebro [data-aba="pastas"]', '#pastas-form'); await tela(p, 'chefe: pastas', '#cerebro'); await clicar(p, '#cerebro [data-aba="conexoes"]', '#conexoes'); await tela(p, 'chefe: conexões', '#cerebro'); await p.keyboard.press('Escape'); await quieta(p);
    await clicar(p, '#ver-duvidas', '#duvidas.aberta'); for (let i = 0, n = await p.locator('#duvidas summary').count(); i < n; i++) await p.evaluate(k => { const d = document.querySelectorAll('#duvidas details')[k]; d.removeAttribute('name'); d.open = true; }, i); await tela(p, 'Dúvidas', '#duvidas'); await p.keyboard.press('Escape');
    await clicar(p, '#tenho-ideia', '#ideia.aberta'); await tela(p, 'tenho uma ideia', '#ideia'); await p.keyboard.press('Escape');
    // Whose recording is it? One of them is still waiting for its other scripts.
    p.mexer = j => { Object.assign(j.videos.find(v => v.id === V.outros), { etapa: 'roteiro', angulosDe: 'aguardando-gravacao', maisAngulos: true, trabalhando: true }); }; await lerDeNovo(p); await escolherArquivo(p, '#ja-gravei', MP4); await p.waitForSelector('#destino.aberta button:disabled'); await tela(p, 'de qual vídeo é', '#destino'); await p.click('#destino button:text-is("Cancelar")'); p.mexer = () => {}; await lerDeNovo(p);
    await clicar(p, '#novo-carrossel', '#pedir-carrossel.aberta'); await p.click('[data-chamada="comentar"]'); await p.click('#nc-criar'); await tela(p, 'novo carrossel', '#pedir-carrossel'); await p.keyboard.press('Escape');
    await semFoto(p); await clicar(p, '#novo-carrossel', `${NC}.aberta`); await p.click(`${NC} [data-visual="tweet"]`); await p.click('[data-chamada="direct"]'); await tela(p, 'novo carrossel: Tweet sem foto', NC); await mandarRetrato(p); await tela(p, 'novo carrossel: recorte da foto', NC);
    await p.keyboard.press('Escape'); await semFoto(p); await clicar(p, '#novo-carrossel', `${NC}.aberta`); await p.click(`${NC} [data-visual="tweet"]`); await p.click(`${NC} [data-sem-foto]`); await tela(p, 'novo carrossel: seguir sem foto', NC); await p.keyboard.press('Escape'); await quieta(p);
    await p.evaluate(() => { document.querySelector('#aviso').innerHTML = '<span>Um aviso.</span><button type="button">Ver</button>'; for (const [s, t] of [['#aviso'], ['#envio', 'Enviando gravação.mp4…'], ['#fechado']]) { const el = document.querySelector(s); el.hidden = false; if (t) el.textContent = t; } document.body.classList.add('soltando'); });
    await tela(p, 'avisos soltos', '#aviso', '#envio', '#fechado', '#soltar'); await p.evaluate(() => { for (const s of ['#aviso', '#envio', '#fechado', '#desatualizada']) document.querySelector(s).hidden = true; document.body.classList.remove('soltando'); document.querySelector('#desatualizada').hidden = false; });
    await tela(p, 'Oficina desatualizada', '#desatualizada'); await p.evaluate(() => { document.querySelector('#desatualizada').hidden = true; });
    await clicar(p, '#ver-guia', '#guia'); for (let i = 0; i < 7; i++) { await quieta(p); await tela(p, `guia ${i + 1}`, '#guia'); if (i < 6) { await p.waitForTimeout(620); await p.click('#guia-seguir'); } }
    await p.keyboard.press('Escape'); p.mexer = j => { j.inicio.onboarding = j.cerebro.completo = false; }; await p.reload(); await p.waitForSelector('#onboarding:not([hidden])'); await p.waitForTimeout(150);
    for (let i = 0; i < 10; i++) { await tela(p, `onboarding ${i + 1}`, '#onboarding'); await p.waitForTimeout(620); await p.click('#onb-seguir'); await p.waitForTimeout(40); }
    await p.waitForSelector('#onb-pastas .pasta-linha'); await tela(p, 'onboarding: pastas', '#onboarding');
  },
};

// ---- the keyboard ----
// Opens with Enter, goes around with Tab and closes with Esc. `abre`: the button, which has the focus back in the end. In between everything
// under the window is drawn again, as a reading of the state does: the button is not the same element any more.
const redesenhar = p => p.evaluate(() => { for (const el of document.querySelectorAll('.b-corpo, #lista, #sala .duas > *, #sala .calendario > *, #sala .busca, #hist-dados, #previa-dados')) if (!el.contains(document.activeElement)) el.innerHTML = el.innerHTML.replace(/(data-(?:acao|ideia)="[^"]*"[^>]*?) disabled=""/g, '$1'); });
async function volta(p, nome, raiz) {
  await p.waitForFunction(() => [...document.querySelectorAll('video')].every(v => !v.checkVisibility() || v.readyState || v.error)); // until then a player has no size
  const n = await p.evaluate(s => window.__olho.seguir(s), raiz); let toques = 0;
  while (toques++ < n * 2 + 24 && await p.evaluate(() => window.__olho.faltam())) await p.keyboard.press('Tab');
  for (let i = 0; i < 2; i++) await p.keyboard.press('Tab');
  const r = await p.evaluate(() => window.__olho.chegou());
  ok(r.comeco, `${nome}: abre com o foco dentro`); ok(r.total > 0 && !r.perdidos.length, `${nome}: Tab chega nos ${r.total} lugares${r.perdidos.map(x => `\n    não chegou: ${x}`).join('')}`);
  ok(!r.fora.length, `${nome}: e não sai da janela (${r.fora})`); ok(!r.apagados.length, `${nome}: o foco sempre aparece${r.apagados.map(x => `\n    ${x}`).join('')}`);
}
async function porTeclado(p, nome, abre, raiz, { dentro = null, fechar = 'Escape', gira = true } = {}) {
  // In the gallery, a key right after the screen changed by itself does not count (telaQueMuda in src/cliques.js), and then the person presses again.
  for (let i = 0; i < 12; i++) { await p.focus(abre); await p.keyboard.press('Enter'); if (raiz !== '#ver-estilo' || await p.waitForSelector(raiz, { state: 'visible', timeout: 1200 }).then(() => true, () => false)) break; }
  await p.waitForSelector(raiz, { state: 'visible' }); await p.waitForTimeout(80); if (gira) await volta(p, nome, raiz);
  await dentro?.(); await redesenhar(p); if (fechar === 'Escape') await p.keyboard.press('Escape'); else { await p.focus(fechar); await p.keyboard.press('Enter'); } await p.waitForSelector(raiz, { state: 'hidden' });
  await ate(foco(p, abre), `${nome}: fechar devolve o foco pra quem abriu`);
}
const TECLADO = {
  async tweet(p) {
    const P = '#sec-postagem'; await comTarefa(p); await abrirNaSala(p, 'postagem', tweet); await p.waitForSelector(`${P} .slide-atual img`); await p.click(`${P} .recado-geral summary`); await p.click(`${P} [data-dobra="refazer"] summary`); await p.click(`${P} [data-dobra="veio"] summary`); await p.waitForTimeout(1800); /* what was just opened is drawn once more at the next reading: in the middle of the Tab, the links that say the same could not be told apart */ await p.focus('#sala-fechar'); await volta(p, 'a tela final de um Tweet', '#sala');
    await porTeclado(p, 'antes de aprovar', `${P} [data-acao="aprovar"]`, '#conferir'); await porTeclado(p, 'contar outra história', `${P} [data-dobra="refazer"] [data-slide-acao="outra-historia"]`, '#conferir'); await porTeclado(p, 'trocar o visual', `${P} [data-dobra="refazer"] [data-slide-acao="trocar-visual"]`, '#conferir', { fechar: '#conferir-nao' });
    // Each tool opens on its field and, closed, gives the focus back.
    for (const [qual, campo] of [['link', 'input'], ['buscar', 'textarea']]) { await p.focus(`${P} [data-ferramenta="${qual}"]`); await p.keyboard.press('Enter'); await ate(foco(p, `${P} [data-no-slide="${qual}"] ${campo}`), `${qual}: o foco vai pro campo`); await p.focus(`${P} [data-fechar-ferramenta]`); await p.keyboard.press('Enter'); await ate(foco(p, `${P} [data-ferramenta="${qual}"]`), `${qual}: cancelar devolve o foco`); }
  },
  async salas(p, modo) {
    const doModo = modo === 'claro' ? V.roteiroB : V.roteiro; // each page changes a video of its own
    for (const s of ['pesquisa', 'roteiro', 'edicao', 'postagem', 'analise']) await porTeclado(p, s, `.badge[data-sala="${s}"] .b-abrir`, '#sala');
    for (const [s, i] of [['edicao', V.assistir], ['edicao', V.escolher], ['roteiro', V.gravar], ['roteiro', V.tres], ['postagem', slides]]) await porTeclado(p, `${s} pela coluna`, `#lista [data-item="${i}"]`, '#sala', { fechar: '#sala-fechar' });
    await abrirNaSala(p, 'edicao', 'carrossel'); await p.focus('#sala-fechar'); await volta(p, 'edicao: a marca e as fotos', '#sala');
    await p.click(`#sec-edicao [data-pasta="carrossel:${comecado}"]`); await p.waitForSelector('#sec-edicao .print img'); await p.focus('#sala-fechar'); await volta(p, 'edicao: os prints de um estilo', '#sala'); await fecharASala(p); await quieta(p); await p.waitForTimeout(60);
    await porTeclado(p, 'placa que manda conectar', '[data-foco="placa-analise"]', '#cerebro', { gira: false });
    await abrirNaSala(p, 'pesquisa', `pasta:${pastaId}`); await porTeclado(p, 'mudar pastas', '#sec-pesquisa [data-editar-pastas]', '#cerebro');
    await porTeclado(p, 'ler o roteiro de uma ideia', `#sec-pesquisa .ideia[data-id="${ideia.id}"] [data-ideia="ler"]`, '#leitura', { gira: false }); await porTeclado(p, 'ideia que vira carrossel', `#sec-pesquisa .ideia[data-id="${ideia.id}"] [data-ideia="carrossel"]`, '#pedir-carrossel');
    await abrirNaSala(p, 'roteiro', `modelo:${modelo.id}`); await porTeclado(p, 'ler um modelo', '#sec-roteiro [data-modelo="ler"]', '#leitura');
    await abrirNaSala(p, 'roteiro', V.tres); await porTeclado(p, 'ler um dos três', '#sec-roteiro .angulo[data-parte="contraria"] [data-acao="ler"]', '#leitura');
    // Closed the reading, the card changes by itself: the focus stays on the same button, and it opens again.
    await abrirNaSala(p, 'roteiro', doModo); await porTeclado(p, 'ler um roteiro', '#sec-roteiro [data-acao="ler"]', '#leitura', { gira: false }); store.salvar({ ...store.carregar(doModo), tema: 'Roteiro com outro nome' });
    await p.waitForFunction(() => document.querySelector('#sec-roteiro .nome-pasta').textContent === 'Roteiro com outro nome'); await ate(foco(p, '#sec-roteiro [data-acao="ler"]'), 'o cartão mudou depois de fechar: o foco continua no mesmo botão');
  },
  // The month has a button for each day that only the mouse goes to: the one on top asks for the day too.
  async calendario(p) {
    await noCalendario(p); await p.focus('#sala-fechar'); await volta(p, 'o calendário da semana', '#sala'); await porTeclado(p, 'programar conteúdo', `${CAL} .cal-barra [data-programar]`, '#programar', { fechar: '#programar [data-fechar]' }); await porTeclado(p, 'programar um dia', `${CAL} .dia.hoje .no-vazio`, '#programar', { gira: false }); await porTeclado(p, 'mudar data', `${CAL} [data-mudar-data="${V.legenda}"]`, '#mudar-data');
    await p.focus(`${CAL} select`); await p.selectOption(`${CAL} select`, 'mes'); await p.waitForSelector(`${CAL} [data-mais]`); await ate(foco(p, `${CAL} select`), 'trocar pra Mensal deixa o foco no menu'); await p.focus('#sala-fechar'); await volta(p, 'o calendário do mês', '#sala'); await porTeclado(p, 'mudar data, no mês', `${CAL} [data-mudar-data="${V.agendado}"]`, '#mudar-data', { gira: false });
  },
  // Two buttons that say the same and belong to different things: what had the focus goes away, and it must not end on the other one.
  async gemeos(p) {
    const guardar = () => p.evaluate(() => window.__olho.guardar()), certo = async msg => { const r = await p.evaluate(() => window.__olho.noGemeo()); ok(!r, `${msg}: o foco não vai pro botão igual de outro${r ? ` (foi pra ${r})` : ''}`); }, dentro = async (raiz, msg) => ok(await p.evaluate(s => document.querySelector(s).contains(document.activeElement), raiz), `${msg}: e continua dentro da janela`);
    // Conexões: Desconectar gives its place to the field and to Conectar, and the same Enter again must not reach them.
    const con = { postForMe: true }, foram = []; let soltar, semNada = false; p.mexer = j => { j.conexoes = { ...con }; if (semNada) j.videos = j.videos.filter(v => !v.publicacao); }; await lerDeNovo(p);
    await p.route('**/api/conexoes/*', async x => { const s = x.request().url().split('/').at(-1); foram.push(`${x.request().method()} ${s}`); con[s] = false; await x.fulfill({ json: { conexoes: { ...con } } }); });
    await p.route('**/api/conexoes', async x => { foram.push('POST'); await new Promise(k => { soltar = k; }); await x.fulfill({ status: 400, json: { erro: 'Chave errada.' } }); });
    await p.click('.do-chefe'); await p.click('#cerebro [data-aba="conexoes"]'); const b = '#conexoes [data-servico="postForMe"] [data-con="desconectar"]'; await p.waitForSelector(b, { state: 'visible' }); await p.waitForTimeout(300);
    await p.click(b); await p.waitForSelector('#conferir.aberta .quais-posts'); await p.waitForTimeout(650); await tela(p, 'conexões: desconectar com agendados', '#conferir'); await p.keyboard.press('Escape'); semNada = true; await lerDeNovo(p); await p.waitForTimeout(650); await p.focus(b); await guardar(); await p.keyboard.press('Enter'); await p.waitForSelector(b, { state: 'hidden' });
    await lerDeNovo(p); await p.waitForTimeout(100); await certo('Conexões'); await dentro('#cerebro', 'Conexões'); await p.keyboard.press('Enter'); await p.waitForTimeout(400); ok(foram.join() === 'DELETE postForMe' && await p.locator('#conexoes').isVisible(), `dois Enter em Desconectar só desligam, e a janela continua na mesma aba (${foram})`);
    // Waiting for the network the button is off: the focus does not go to another one, and comes back to it.
    const c = '#conexoes [data-servico="postForMe"] [data-con="conectar"]'; await p.focus(c); await guardar(); await p.keyboard.press('Enter'); await p.waitForTimeout(100); await lerDeNovo(p); await p.waitForTimeout(100); await certo('Conectar esperando a rede'); soltar(); await p.waitForSelector('#conexoes-erro:not(:empty)'); await lerDeNovo(p); await ate(foco(p, c), 'e volta pro mesmo Conectar quando a resposta chega'); await p.keyboard.press('Escape'); await quieta(p);
    // Prontos: the open video leaves the list by itself.
    const foi = new Set(); p.mexer = j => { j.videos = j.videos.filter(v => !foi.has(v.id)); }; await p.focus('[data-acao-lista="historico"]'); await p.keyboard.press('Enter'); await p.waitForSelector('#historico.aberta');
    for (const [i, acao] of ['editar-de-novo', 'copiar', 'salvar-estilo'].entries()) { const id = V.vai[i], nome = store.carregar(id).tema; await p.click(`#hist-lista [data-ver="${id}"]`); await p.waitForFunction(n => document.querySelector('#hist-dados h2').textContent === n, nome); await p.focus(`#hist-dados [data-acao="${acao}"]`); await guardar(); foi.add(id); await p.waitForFunction(n => document.querySelector('#hist-dados h2').textContent !== n, nome); await p.waitForTimeout(100); await certo(`Prontos, ${acao}`); await dentro('#historico', `Prontos, ${acao}`); }
    await p.keyboard.press('Escape'); await quieta(p);
    // The preview of another video opens in the place of this one, by its notice.
    p.mexer = j => { j.videos.find(v => v.id === V.outraPrevia).previaEm = null; }; await p.reload(); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(p); await abrirNaSala(p, 'edicao', V.assistir); await p.click('#sec-edicao [data-acao="previa"]'); await p.waitForSelector('#previa.aberta'); await p.focus('#previa-dados [data-acao="aprovar"]'); await guardar();
    p.mexer = () => {}; await p.waitForFunction(() => /Outra prévia/.test(document.querySelector('#aviso').textContent) && !document.querySelector('#aviso').hidden); await p.evaluate(() => document.querySelector('#aviso button').click()); await p.waitForFunction(() => document.querySelector('#previa-titulo').textContent === 'Outra prévia'); await p.waitForTimeout(100); await certo('prévia trocada'); await dentro('#previa', 'prévia trocada'); await p.keyboard.press('Escape');
    // In a room: one of two that say "Voltar pra edição" leaves.
    await abrirNaSala(p, 'edicao', 'cancelados'); await p.focus(`#sec-edicao .ficha[data-id="${V.cancelado}"] [data-acao="voltar-pra-edicao"]`); await guardar(); p.mexer = j => { j.videos = j.videos.filter(v => v.id !== V.cancelado); }; await p.waitForSelector(`#sec-edicao .ficha[data-id="${V.cancelado}"]`, { state: 'detached' }); await p.waitForTimeout(100); await certo('Cancelados'); await dentro('#sala', 'Cancelados');
  },
  // The same key again, by who did not see that the button is gone: nothing that was typed is lost and nothing else is done.
  async deNovo(p) {
    const nomes = () => p.evaluate(() => [...document.querySelectorAll('#pastas-editor .pasta-nome')].map(c => c.value).join()), leitura = async () => { await lerDeNovo(p); await p.waitForTimeout(80); }, onde = () => p.evaluate(() => { const c = document.activeElement; return `${c.tagName} ${c.id || c.className} ${c.value ?? (c.children.length ? '' : c.textContent)}`.trim(); });
    // Pastas: folders that were only typed.
    const salvou = []; await p.route('**/api/pastas', async x => { salvou.push(x.request().postData()); await x.fulfill({ json: {} }); });
    const abrirPastas = async () => { await p.click('.do-chefe'); await p.click('#cerebro [data-aba="pastas"]'); await p.waitForSelector('#pastas-editor .pasta-linha'); await p.waitForTimeout(150); };
    for (const tecla of ['Enter', 'Space']) {
      await abrirPastas(); for (const n of ['Um', 'Dois', 'Três']) { await p.click('#pastas-editor [data-pasta="nova"]'); await p.keyboard.type(n); } const antes = (await nomes()).split(',');
      for (const i of [1, 1, 0]) { await p.focus(`#pastas-editor .pasta-linha >> nth=${i} >> [data-pasta="tirar"]`); await p.keyboard.press(tecla); await leitura(); antes.splice(i, 1); const f = await onde(); await p.keyboard.press(tecla); await p.waitForTimeout(150); const l = (await nomes()).split(',').map(x => x.trim()); ok(l.join() === antes.join() && !salvou.length && await p.locator('#pastas-form').isVisible(), `Pastas, ${tecla} de novo depois de tirar uma: o que foi digitado continua lá e nada é salvo (${l}; foco em ${f})`); }
      await p.focus('#pastas-editor .pasta-linha >> nth=-1 >> [data-pasta="tirar"]'); await p.keyboard.press(tecla); await leitura(); await p.keyboard.press(tecla); await p.waitForTimeout(150); ok(await p.locator('#pastas-form').isVisible() && !salvou.length, `Pastas, ${tecla} de novo depois de tirar a última: continua nas pastas, sem salvar (foco em ${await onde()})`); p.once('dialog', d => d.accept()); /* "Sair sem salvar?" */ await p.keyboard.press('Escape'); await quieta(p);
    }
    // The windows with something typed: the control with the focus is taken away, whatever the reason.
    for (const [nome, abre, raiz, campo, some] of [['Perfil', '.do-chefe', '#cerebro', '[name="nome"]', '#cerebro-salvar'], ['tenho uma ideia', '#tenho-ideia', '#ideia', '#ideia-tema', '#ideia-enviar'], ['novo carrossel', '#novo-carrossel', '#pedir-carrossel', '#nc-tema', '#nc-criar']]) {
      const foram = [], ouvir = r => { if (r.method() === 'POST') foram.push(r.url()); }; p.on('request', ouvir); await p.click(abre); await p.waitForSelector(raiz, { state: 'visible' }); await p.waitForTimeout(150); await p.fill(`${raiz} ${campo}`, 'Texto digitado'); await p.focus(some); await p.evaluate(s => { document.querySelector(s).hidden = true; }, some); await p.waitForTimeout(60); await leitura();
      await p.keyboard.press('Enter'); await p.waitForTimeout(200); ok(await p.locator(raiz).isVisible() && await p.inputValue(`${raiz} ${campo}`) === 'Texto digitado' && !foram.length, `${nome}, o botão some e vem outro Enter: a janela continua, com o texto e sem mandar nada (foco em ${await onde()}; ${foram})`); p.off('request', ouvir); await p.evaluate(s => { document.querySelector(s).hidden = false; }, some); if (nome === 'Perfil') p.once('dialog', d => d.accept()); await p.keyboard.press('Escape'); await quieta(p);
    }
    // From the neutral place, Shift+Tab goes to the last of the window, and not to what is under it.
    for (const [abre, raiz] of [['#tenho-ideia', '#ideia'], ['#novo-carrossel', '#pedir-carrossel'], ['.do-chefe', '#cerebro']]) { await p.click(abre); await p.waitForSelector(raiz, { state: 'visible' }); await p.waitForTimeout(150); for (const tecla of ['Shift+Tab', 'Tab']) { await p.evaluate(s => { const n = document.querySelector(s === '#cerebro' ? '#cerebro-form' : `${s} .caixa`); n.tabIndex = -1; n.focus(); }, raiz); await p.keyboard.press(tecla); ok(await p.evaluate(s => document.activeElement !== document.querySelector(s) && document.querySelector(s).contains(document.activeElement) && document.activeElement.tabIndex >= 0, raiz), `${raiz}: ${tecla} do lugar neutro continua dentro da janela (${await onde()})`); } await p.keyboard.press('Escape'); await quieta(p); }
    // Every window says that it is one, and its name.
    { const sem = await p.evaluate(() => [...document.querySelectorAll('.janela, #modal, #sala, .palco-caixa')].filter(c => { const nome = c.ariaLabel || document.getElementById(c.getAttribute('aria-labelledby')); return c.getAttribute('role') !== 'dialog' || c.ariaModal !== 'true' || !nome; }).map(c => `#${c.id}`)); ok(!sem.length, `toda janela tem papel e nome pra quem usa leitor de tela (faltam: ${sem})`); }
    // The colours of the brand: one key takes one colour.
    let cores = ['#111111', '#222222', '#333333'], revDaMarca = ''; p.mexer = j => { j.estilosDeCarrossel.rev += revDaMarca; }; const rotaDaMarca = j => { j.marca.cores = cores; }; await trocar(p, '**/api/estilos-de-carrossel', rotaDaMarca); await p.route('**/api/marca', async x => { if (x.request().method() === 'POST') cores = x.request().postDataJSON().cores; await x.fulfill({ json: {} }); }); await p.reload(); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(p);
    await abrirNaSala(p, 'edicao', 'carrossel'); await p.waitForSelector('#sec-edicao [data-tirar-cor="2"]'); await p.focus('#sec-edicao [data-tirar-cor="0"]'); await p.keyboard.press('Enter'); await p.waitForSelector('#sec-edicao [data-tirar-cor="2"]', { state: 'detached' }); await leitura(); await p.waitForTimeout(200); const f = await onde(); await p.keyboard.press('Enter'); await p.waitForTimeout(400); ok(cores.join() === '#222222,#333333', `cores da marca, Enter de novo tira uma só (${cores}; foco em ${f})`);
    // Taking the last one: on to "Mais uma cor". Then a code and Tab: it is saved and drawn again, and the keyboard stays on the row.
    const naCor = s => ate(foco(p, `#sec-edicao ${s}`), `cores da marca: o foco fica em ${s}`), assentar = async () => { await leitura(); await p.waitForTimeout(300); };
    await p.focus('#sec-edicao [data-tirar-cor="1"]'); await p.keyboard.press('Enter'); await p.waitForSelector('#sec-edicao [data-tirar-cor="1"]', { state: 'detached' }); await assentar(); await naCor('[data-carrossel="nova-cor"]');
    cores = ['#111111', '#222222', '#333333']; revDaMarca += 'z'; await lerDeNovo(p); await p.waitForSelector('#sec-edicao [data-tirar-cor="2"]');
    // The same key again while the state is slow: the row on the screen is still the one that was taken away.
    { const antes = cores; const devagar = async x => { await new Promise(k => setTimeout(k, 300)); await x.fallback().catch(() => {}); }; await p.route('**/api/estado', devagar);
      await p.focus('#sec-edicao [data-tirar-cor="0"]'); await p.keyboard.press('Enter'); for (let i = 0; i < 40 && cores === antes; i++) await p.waitForTimeout(5); await p.waitForTimeout(30); await p.keyboard.press('Enter'); await p.waitForTimeout(900); await p.unroute('**/api/estado', devagar); await assentar();
      ok(cores.join() === '#222222,#333333', `cores da marca, Enter de novo com o estado demorando: a próxima cor fica como era (${cores})`); cores = antes; revDaMarca += 'x'; await lerDeNovo(p); await p.waitForSelector('#sec-edicao [data-tirar-cor="2"]'); }
    await p.focus('#sec-edicao [data-cor-texto="1"]'); await p.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A'); await p.keyboard.type('#ABCDEF'); await p.keyboard.press('Tab'); await p.waitForTimeout(200); await assentar(); ok(cores[1] === '#ABCDEF', `cores da marca: o código digitado é guardado (${cores})`); await naCor('[data-tirar-cor="1"]'); await p.keyboard.press('Tab'); await naCor('[data-cor="2"]');
    await p.focus('#sec-edicao [data-carrossel="nova-cor"]'); await p.keyboard.press('Enter'); await naCor('[data-cor-texto="3"]'); await p.keyboard.type('#445566'); await p.route('**/api/estilos-de-carrossel', async x => { await new Promise(k => setTimeout(k, 600)); await x.fallback().catch(() => {}); }); /* the state is read before the new list gets here */ await p.keyboard.press('Tab'); await p.waitForTimeout(200); await assentar(); ok(cores.length === 4, `cores da marca: a cor nova é guardada (${cores})`); await naCor('[data-tirar-cor="3"]'); await p.unroute('**/api/estilos-de-carrossel'); await p.unroute('**/api/marca');
    // Two styles of carousel waiting for the approval: the notice of one opens it in the place of the other.
    let pronto = false; await trocar(p, '**/api/estilos-de-carrossel', j => { const a = j.estilos.find(e => e.id === estilo), b = j.estilos.find(e => e !== a); a.rascunho = { estado: 'pra-ver' }; b.rascunho = pronto ? { estado: 'pra-ver' } : { estado: 'desenhando', passo: 'Desenhando' }; }); p.mexer = j => { j.estilosDeCarrossel.rev += pronto ? 'y' : 'x'; }; await p.reload(); await p.waitForFunction(() => !!window.ESC?.ultimoEstado); await quieta(p);
    await abrirNaSala(p, 'edicao', 'carrossel'); await p.click(`#sec-edicao .pasta[data-pasta="carrossel:${estilo}"]`); await p.focus('#sec-edicao [data-carrossel="aprovar"]'); pronto = true; await lerDeNovo(p); await p.waitForFunction(() => /pronto pra você ver/.test(document.querySelector('#aviso').textContent)); await p.evaluate(() => document.querySelector('#aviso button').click()); await p.waitForFunction(() => /Noite/.test(document.querySelector('#sec-edicao .nome-pasta').textContent)); await p.waitForTimeout(100);
    ok(!await p.evaluate(() => document.activeElement.matches('[data-carrossel="aprovar"]')), `outro estilo abre no lugar: o foco não fica no Aprovar dele (foco em ${await onde()})`); await fecharASala(p); await quieta(p);
    // Taking a slide away: the next one takes its place on the screen, and not in the keyboard.
    await abrirNaSala(p, 'postagem', slidesB); await p.waitForSelector('#sec-postagem .tira [data-slide]'); await p.click('#sec-postagem .tira [data-slide] >> nth=2'); await p.waitForTimeout(100); const pediu = []; p.on('dialog', x => { pediu.push(x.message()); x.accept().catch(() => {}); }); const conta = () => p.locator('#sec-postagem .tira [data-slide]').count(), eram = await conta();
    await p.focus('#sec-postagem [data-slide-acao="tirar"]'); await p.keyboard.press('Enter'); await p.waitForFunction(n => document.querySelectorAll('#sec-postagem .tira [data-slide]').length === n - 1, eram); await leitura(); await p.waitForTimeout(700); const g = await onde(); await p.keyboard.press('Enter'); await p.waitForTimeout(700); ok(await conta() === eram - 1 && pediu.length <= 1, `slides, Enter de novo tira um só (de ${eram} pra ${await conta()}, perguntou ${pediu.length}; foco em ${g})`); await fecharASala(p); await quieta(p);
    // Closed and opened again at once: the focus that was on its way back does not leave the field.
    await p.click('[data-acao-lista="historico"]'); await p.click(`#hist-lista [data-ver="${V.pronto}"]`); await p.focus('#hist-dados [data-acao="salvar-estilo"]'); const campo = await p.evaluate(async () => {
      const ate = async f => { while (!f()) await new Promise(r => setTimeout(r, 1)); }, janela = document.querySelector('#guardar-estilo'), b = () => document.querySelector('#hist-dados [data-acao="salvar-estilo"]'), aberta = () => janela.classList.contains('aberta');
      b().click(); await ate(aberta); dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await ate(() => !aberta() && !b().disabled); b().click(); await ate(aberta); await new Promise(r => setTimeout(r, 400)); return document.activeElement.id || document.activeElement.className;
    }); ok(campo === 'estilo-nome', `fechar e abrir na hora: o foco fica no campo (${campo})`); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await quieta(p);
    // The button is drawn again while the server answers, before the window opens: closing still finds it.
    p.mexer = () => {}; await lerDeNovo(p); await p.route('**/painel', async x => { await new Promise(r => setTimeout(r, 900)); await x.fulfill({ json: { url: 'about:blank' } }); }); await p.route('**/fechar-painel', x => x.fulfill({ json: {} })); const zero = '#sec-edicao [data-acao="painel"]';
    await abrirNaSala(p, 'edicao', V.escolher); await p.waitForSelector('#sec-edicao .lado-detalhe .estilo'); await p.waitForTimeout(700); await p.focus(zero); await p.evaluate(s => { window.__era = document.querySelector(s); }, zero); await p.keyboard.press('Enter'); await p.evaluate(s => { const b = document.querySelector(s); b.closest('[data-parte="barra"]').innerHTML = b.closest('[data-parte="barra"]').innerHTML.replace(' disabled=""', ''); }, zero); await lerDeNovo(p); const outro = await p.evaluate(s => document.querySelector(s) !== window.__era, zero);
    await p.waitForSelector('#modal.aberto'); await p.waitForTimeout(100); await p.focus('#modal-fechar'); await p.keyboard.press('Enter'); await p.waitForSelector('#modal.aberto', { state: 'detached' }); ok(outro, 'Escolher do zero foi redesenhado enquanto o servidor respondia'); await ate(foco(p, zero), 'e fechar o painel devolve o foco pra ele');
  },
  // Esc in full screen only leaves the full screen. Alone, at the end: Chrome gives it to one page at a time.
  async telaCheia(p) {
    await p.bringToFront();
    await abrirNaSala(p, 'edicao', V.assistir); await p.click('#sec-edicao [data-acao="previa"]'); await p.waitForFunction(() => document.querySelector('#previa video')?.readyState >= 1); const aberta = () => p.evaluate(() => document.querySelector('#previa').classList.contains('aberta'));
    for (const [nome, chegar] of [['no botão do player', async () => { await p.focus('#previa-fechar'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); }], ['no próprio vídeo', () => p.focus('#previa video')], ['fora do player', () => p.focus('#previa-dados textarea')]]) {
      await chegar(); await p.evaluate(() => document.querySelector('#previa video').requestFullscreen()); await p.waitForFunction(() => !!document.fullscreenElement); await p.waitForTimeout(150); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
      const cheia = await p.evaluate(() => !!document.fullscreenElement); ok(await aberta() && !cheia, `Esc em tela cheia, com o foco ${nome}, sai da tela cheia e deixa a prévia aberta (cheia: ${cheia})`);
      if (cheia) await p.evaluate(() => document.exitFullscreen()); if (!await aberta()) { await p.click('#sec-edicao [data-acao="previa"]'); await p.waitForFunction(() => document.querySelector('#previa video')?.readyState >= 1); }
      await p.waitForTimeout(700); await chegar(); await p.keyboard.press('Escape'); await p.waitForTimeout(250); ok(!await aberta(), `e o Esc seguinte fecha a prévia (${nome})`); if (await aberta()) await p.keyboard.press('Escape'); await p.click('#sec-edicao [data-acao="previa"]'); await p.waitForFunction(() => document.querySelector('#previa video')?.readyState >= 1);
    }
  },
  async porCima(p, modo) {
    const doModo = modo === 'claro' ? V.prontoB : V.pronto;
    await porTeclado(p, 'Prontos', '[data-acao-lista="historico"]', '#historico', { async dentro() {
      await p.focus(`#hist-lista [data-ver="${doModo}"]`); await p.keyboard.press('Enter'); await p.waitForSelector(`#hist-dados [data-id="${doModo}"]`, { state: 'attached' }); await ate(foco(p, `#hist-lista [data-ver="${doModo}"]`), 'Prontos: escolher um mantém o foco nele');
      for (const [acao, janela] of [['fazer-carrossel', NC], ['salvar-estilo', '#guardar-estilo'], ['editar-de-novo', '#outra-versao']]) await porTeclado(p, `Prontos, ${acao}`, `#hist-dados [data-acao="${acao}"]`, janela);
      store.salvar({ ...store.carregar(doModo), tema: 'Vídeo com outro nome' }); await p.waitForFunction(() => document.querySelector('#hist-dados h2').textContent === 'Vídeo com outro nome'); await ate(foco(p, '#hist-dados [data-acao="editar-de-novo"]'), 'Prontos: o vídeo mudou e o foco continua no mesmo botão');
      await p.focus('#hist-dados [data-acao="copiar"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await ate(foco(p, '#hist-dados [data-acao="copiar"]'), 'Prontos: copiar a legenda não perde o foco');
    } });
    // Asked for another version from there: Prontos leaves, the Edição opens and the keyboard goes along.
    await p.focus('[data-acao-lista="historico"]'); await p.keyboard.press('Enter'); await p.focus(`#hist-lista [data-ver="${V.numeros}"]`); await p.keyboard.press('Enter'); await p.focus('#hist-dados [data-acao="editar-de-novo"]'); await p.keyboard.press('Enter'); await p.focus('#versao-refazer'); await p.keyboard.press('Enter');
    await p.waitForSelector('#sala.aberta'); await p.waitForTimeout(400); await ate(foco(p, '#sala *'), 'Editar de novo: a sala abre com o foco dentro'); await fecharASala(p); await quieta(p);
    await abrirNaSala(p, 'edicao', V.assistir); await porTeclado(p, 'prévia', '#sec-edicao [data-acao="previa"]', '#previa'); await abrirNaSala(p, 'edicao', V.escolher); await porTeclado(p, 'estilo', '#sec-edicao .lado-detalhe .estilo', '#ver-estilo'); await fecharASala(p); await quieta(p);
    for (const qual of ['convite', 'pensando', 'erro', 'plano']) { await noMes(p, qual); await porTeclado(p, `estratégia: ${qual}`, '#lista [data-abrir="chefe"]', '#cerebro'); }
    await noMes(p, 'agora'); await porTeclado(p, 'estratégia de agora', '.do-chefe', '#cerebro', { async dentro() { await p.focus('#cerebro [data-aba="estrategia"]'); await p.keyboard.press('Enter'); await p.waitForSelector('#estrategia', { state: 'visible' }); await p.waitForTimeout(80); await volta(p, 'estratégia: agora', '#cerebro'); } }); p.mexer = () => {}; await p.unroute('**/api/estrategia'); await lerDeNovo(p); await p.evaluate(() => window.ESC.visaoGeral()); await quieta(p);
    await porTeclado(p, 'chefe', '.do-chefe', '#cerebro', { async dentro() { for (const [aba, nome] of [['conexoes', 'chefe: conexões'], ['pastas', 'chefe: pastas']]) { await p.focus(`#cerebro [data-aba="${aba}"]`); await p.keyboard.press('Enter'); await p.waitForSelector(`#cerebro [data-painel="${aba}"]`, { state: 'visible' }); await p.waitForTimeout(80); await volta(p, nome, '#cerebro'); } } });
    for (const [nome, abre, raiz, fechar] of [['Dúvidas', '#ver-duvidas', '#duvidas'], ['tenho uma ideia', '#tenho-ideia', '#ideia'], ['novo carrossel', '#novo-carrossel', '#pedir-carrossel'], ['guia', '#ver-guia', '#guia', '#guia-fechar']]) await porTeclado(p, nome, abre, raiz, { fechar });
    await semFoto(p); await tema(p, modo); await porTeclado(p, 'novo carrossel: Tweet', '#novo-carrossel', NC, { gira: false, async dentro() { await p.focus(`${NC} [name="nc-visual"]:checked`); await p.keyboard.press('ArrowLeft'); if (!await p.isChecked(`${NC} [data-visual="tweet"]`)) await p.keyboard.press('ArrowLeft'); await p.waitForSelector(`${NC} [data-sem-foto]`); await volta(p, 'novo carrossel: Tweet sem foto', NC); await mandarRetrato(p); await volta(p, 'novo carrossel: recorte da foto', NC); } });
    p.mexer = j => { j.inicio.onboarding = j.cerebro.completo = false; }; await p.reload(); await p.waitForSelector('#onboarding:not([hidden])'); await tema(p, modo); await p.waitForTimeout(150); await volta(p, 'onboarding', '#onboarding');
  },
};

// ---- does it catch? ---- one planted defect of each kind, in a page of its own
async function provas(p) {
  await p.click('#ver-duvidas'); await p.waitForSelector('#duvidas.aberta'); const alvo = '#duvidas-lista summary';
  const medir = estilo => p.evaluate(([css, s]) => { const e = document.createElement('style'); e.textContent = css; document.head.append(e); const r = window.__olho.medir(['#duvidas']); e.remove(); return r.ruins.filter(x => x.onde.endsWith('summary')).map(x => `${x.regra} ${x.medida}`).join(); }, [estilo, alvo]);
  ok(await medir('') === '', 'prova: sem defeito, nada é acusado');
  for (const [nome, css, espera] of [['letra pequena', `${alvo} { font-size: 11px; }`, /^letra 11 px$/], ['letra encolhida pela escala', '#duvidas .caixa { transform: scale(.8); }', /^letra 11\.2 px$/], ['cor fraca', `${alvo} { color: var(--linha-campo); }`, /^contraste/], ['texto meio transparente', '#duvidas-lista { opacity: .3; }', /^contraste/],
    ['camada meio transparente atrás do texto', `${alvo} { background: color-mix(in srgb, var(--ink) 70%, transparent); }`, /^contraste/], ['fundo de quem não é pai do texto', '#duvidas details { position: relative; z-index: 0; } #duvidas details::before { display: none; } #duvidas-topo { position: absolute; inset: 0; z-index: 0; background: var(--ink); } #duvidas-lista { position: relative; }', /^contraste/]]) { const r = await medir(css); ok(espera.test(r), `prova: acusa ${nome} (${r})`); }
  ok((await p.evaluate(() => { const c = document.querySelector('.badge[data-sala="edicao"]'), r = document.querySelector('.badge[data-sala="roteiro"]').getBoundingClientRect(), o = c.getBoundingClientRect(); c.style.margin = `${r.top - o.top + 10}px 0 0 ${r.left - o.left + 10}px`; const n = window.__olho.batem('.badge'); c.style.margin = ''; return n; })).length > 0, 'prova: acusa uma placa em cima da outra');
  // The keyboard: a button Tab does not reach, one that takes the focus out, one with no sign of the focus and one under something.
  const girar = async (html, css = '') => { await p.evaluate(([h, c]) => { document.querySelector('#duvidas-topo').insertAdjacentHTML('beforeend', `<span id="plantado">${h}<style>${c}</style></span>`); document.querySelector('#duvidas-fechar').focus(); window.__olho.seguir('#duvidas'); }, [html, css]); for (let i = 0; i < 4; i++) await p.keyboard.press('Tab'); const r = await p.evaluate(() => { const x = window.__olho.chegou(); document.querySelector('#plantado').remove(); return x; }); return r; };
  ok((await girar('<div style="display:contents" inert><button>Fora do alcance</button></div>')).perdidos.some(x => /Fora do alcance/.test(x)), 'prova: acusa o botão que o Tab não alcança');
  ok((await girar('<button onfocus="document.querySelector(\'#ver-guia\').focus()">Foge</button>')).fora.length > 0, 'prova: acusa o foco que sai da janela');
  ok((await girar('<button id="apagado">Sem sinal</button>', '#apagado:focus-visible { outline: none; }')).apagados.some(x => /destaque/.test(x)), 'prova: acusa o foco que não aparece');
  ok((await girar('<span style="position:relative"><button>Debaixo</button><i style="position:absolute;inset:0;background:var(--ink)"></i></span>')).apagados.some(x => /coberto/.test(x) && /por cima: .*\n.*400 ms depois: por cima/.test(x)), 'prova: acusa o foco coberto, e diz por quem');
  // Two that say the same, with nothing to tell them apart. The one with the focus goes away: the Oficina does not choose the other, and the check
  // that looks for that (noGemeo) sees when somebody does.
  await p.evaluate(() => { document.querySelector('#duvidas-topo').insertAdjacentHTML('beforeend', '<span id="plantado"><button>Desligar</button><button>Desligar</button></span>'); }); await p.focus('#plantado button'); await p.evaluate(() => { window.__olho.guardar(); document.querySelector('#plantado button').remove(); }); await lerDeNovo(p);
  const sozinha = await p.evaluate(() => [window.__olho.noGemeo(), document.activeElement.id]); ok(!sozinha[0] && sozinha[1] === 'duvidas-fechar', `prova: de dois botões iguais, some o do foco e ele vai pro Fechar (${sozinha})`); await p.focus('#plantado button'); ok(/Desligar/.test(await p.evaluate(() => window.__olho.noGemeo())), 'prova: acusa o foco que foi pro botão igual'); await p.evaluate(() => document.querySelector('#plantado').remove()); await p.focus('#duvidas-fechar');
  await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement.blur()); ok(!await foco(p, '#ver-duvidas').then(() => true, () => false), 'prova: acusa o foco que não voltou');
}

const pedidas = process.argv.find(a => a.startsWith('--partes='))?.slice(9).split(','), quer = n => !pedidas || pedidas.includes(n);
const parte = async (nome, fn, ...com) => { let p; try { p = await pagina(...com); await fn(p); } catch (e) { ok(false, `parou em "${nome}": ${String(e.message || e).split(/\r?\n/).slice(0, 3).join(' ')}`); if (p) await captar(p, `erro-${nome}`).catch(() => {}); } await p?.unrouteAll({ behavior: 'ignoreErrors' }); await p?.close(); };
const t0 = Date.now(); await page.close();
await Promise.all([...Object.entries(LEITURAS).filter(([n]) => quer(n)).flatMap(([n, fn]) => TAMANHOS.map(t => parte(n, fn, t, { cena: n === 'cena' }))), ...(quer('provas') ? [parte('provas', provas)] : [])]);
console.log(`${medidos} textos medidos (${sobreFoto} direto sobre imagem, só no tamanho; ${cortados} cortados, só com o fundo dos pais) em ${Math.round((Date.now() - t0) / 1000)} s`);
// Apart from the others: here some videos change of name.
// How the focus shows depends on the mode, so what goes around with Tab runs in the two, each at one size. The rest is the same in both.
const { telaCheia, ...juntas } = TECLADO; await Promise.all(Object.entries(juntas).filter(([n]) => quer(n)).flatMap(([n, fn], i) => (['salas', 'porCima', 'tweet', 'calendario'].includes(n) ? MODOS : MODOS.slice(0, 1)).map((modo, j) => parte(`${n}, ${modo}`, async p => { await tema(p, modo); await fn(p, modo); }, TAMANHOS[(i + j) % 2], { calma: true }))));
if (quer('telaCheia')) await parte('telaCheia', telaCheia, TAMANHOS[0], { calma: true });
console.log(`tudo em ${Math.round((Date.now() - t0) / 1000)} s`);
await terminar();
