// Smoke test of the whole path with the editing on the student's computer, with nothing of ours pretending to be the other side: the real server (serve.mjs), the real
// program of the computer (ajudante.mjs) and the door of the server (the proxy with the password, a copy of the one that is installed) are three processes, and the page is
// a real Chrome that comes in by the password. Only what costs money or goes out is fake: the Claude of each side, the HyperFrames and Zernio.
// First a video from the recording to the post; then what may go wrong in the middle: the internet, a computer that sleeps or is turned off, what she asks while it is away, an
// MP4 cut on its way, and a stranger with the address. What each screen says is in fumaca-computador. The times are the real ones, so it takes some minutes.
// `--partes=a,b` runs only those (each one links the computer by itself if it has to). Temp folders for everything; nothing goes to the internet.
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { MOTOR, ROOT } from '../config.mjs';
import { BancoDeIdeias } from '../lib/banco-de-ideias.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { marcarGuiaVisto } from '../lib/inicio.mjs';
import { PERFIL } from '../tests/fixtures/perfil.mjs';
import { sha } from '../tests/fixtures/computador-falso.mjs';
import { criarZernioFalso } from '../tests/fixtures/zernio-falso.mjs';
import { abrirNaSala, pastaTemporaria, videoDeTeste } from './comum.mjs';

const raiz = fs.realpathSync(pastaTemporaria('inteiro')), em = (...n) => path.join(raiz, ...n), FIX = path.join(ROOT, 'tests/fixtures'), MB = 1024 * 1024, MIN = 60_000, H = 60 * MIN;
const escrever = (p, conteudo = '') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, conteudo); return p; }, dormir = ms => new Promise(r => setTimeout(r, ms)), vivo = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
let ruim = 0; const ok = (certo, o) => { console.log(certo ? '✓' : '✗', o); if (!certo) ruim++; };
async function ate(cond, oQue, ms = 60_000) { for (const fim = Date.now() + ms; Date.now() < fim; await dormir(80)) { const r = await cond(); if (r) return r; } throw new Error(`não aconteceu em ${ms / 1000} s: ${oQue}`); }
const livre = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
// A video that plays, made bigger by a box that players skip: each one is different, and none is small.
const base = fs.readFileSync(videoDeTeste(em('base.mp4'))), video = mb => { const c = Buffer.alloc(8); c.writeUInt32BE(mb * MB + 8); c.write('free', 4); return Buffer.concat([base, c, randomBytes(mb * MB)]); };

// ---- the two machines: each one with its own home, tools and clock ----
const diario = em('diario'), segura = path.join(diario, 'segura'), FINAL = em('final.mp4'), NOVO = 'claude-de-verdade'; fs.mkdirSync(diario);
for (const lado of ['servidor', 'pc']) {
  fs.cpSync(path.join(ROOT, 'motor', MOTOR), em(lado, 'skills', MOTOR), { recursive: true }); for (const f of ['maquina-de-edicao', 'reels-com-broll', 'reels-de-negocio']) for (const a of ['SKILL.md', 'formato.md']) escrever(em(lado, 'skills', f, a), `# ${f}`);
  fs.mkdirSync(em(lado, 'maquina/earshot'), { recursive: true }); fs.mkdirSync(em(lado, 'casa')); escrever(em(lado, 'relogio'), '0');
  // Nobody should call it: both sides are told which one to use.
  escrever(em(lado, 'bin/claude'), `#!/bin/sh\necho "$@" >> "${em(NOVO)}"\nexit 1\n`); fs.chmodSync(em(lado, 'bin/claude'), 0o755);
  const hf = em(lado, 'npm/_npx/a/node_modules/hyperframes'); escrever(path.join(hf, 'package.json'), JSON.stringify({ name: 'hyperframes', version: '9.9.9', bin: 'hf.mjs', type: 'module' }));
  escrever(path.join(hf, 'hf.mjs'), `import fs from 'node:fs'; const a = process.argv; if (a[2] === 'render') { fs.appendFileSync(${JSON.stringify(path.join(diario, 'diario.jsonl'))}, JSON.stringify({ quem: 'hyperframes', lado: '${lado}', pid: process.pid, vivos: [] }) + '\\n'); fs.copyFileSync(${JSON.stringify(em('base.mp4'))}, a[a.indexOf('--output') + 1]); }`);
}
const ambiente = (lado, mais) => ({ PATH: [em(lado, 'bin'), path.dirname(process.execPath), process.env.PATH].join(path.delimiter), LANG: 'pt_BR.UTF-8', TMPDIR: process.env.TMPDIR || '/tmp', HOME: em(lado, 'casa'), npm_config_cache: em(lado, 'npm'), OFC_SKILLS: em(lado, 'skills'), OFC_MAQUINA: em(lado, 'maquina'), OFC_CLAUDE_COMMAND: process.execPath, OFC_TEST_RELOGIO: em(lado, 'relogio'), ...mais });
const passarTempo = (lado, ms) => fs.writeFileSync(em(lado, 'relogio'), String(Number(fs.readFileSync(em(lado, 'relogio'), 'utf8')) + ms));
const filhos = new Set(); function abrirProcesso(args, env) { const f = spawn(process.execPath, args, { cwd: ROOT, env, stdio: ['pipe', 'pipe', 'pipe'] }); f.texto = ''; for (const s of [f.stdout, f.stderr]) s.setEncoding('utf8').on('data', d => { f.texto += d; }); f.stdin.on('error', () => {}); f.saiu = new Promise(r => f.on('exit', r)); filhos.add(f); f.on('exit', () => filhos.delete(f)); return f; }
const COM_RELOGIO = ['--disable-warning=ExperimentalWarning', '--import', path.join(FIX, 'relogio.mjs')];

// ---- the server: the Oficina, and the door with the password ----
const z = await criarZernioFalso(), DADOS = em('oficina'), [daOficina, daPorta, daRede] = [await livre(), await livre(), await livre()], SENHA = `uma frase comprida ${randomBytes(9).toString('hex')}`;
salvarPerfil(path.join(DADOS, 'cerebro'), PERFIL); new BancoDeIdeias(DADOS).salvarPastas([{ nome: 'Vendas', sobre: '' }]); marcarGuiaVisto(DADOS); escrever(path.join(DADOS, 'config.json'), JSON.stringify({ edicao: 'no-computador' }));
{ const sal = randomBytes(16), N = 32768; escrever(em('cofre/senha.json'), JSON.stringify({ v: 1, N, r: 8, p: 1, sal: sal.toString('base64'), digital: scryptSync(SENHA, sal, 32, { N, r: 8, p: 1, maxmem: 256 * N * 8 }).toString('base64') })); }
let oficina, porta, pc;
async function abrirOficina() {
  oficina = abrirProcesso([...COM_RELOGIO, 'serve.mjs'], ambiente('servidor', { PORT: String(daOficina), OFC_DATA: DADOS, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([path.join(FIX, 'claude-falso.mjs')]), OFC_TEST_LOG: em('claude-do-servidor.jsonl'), OFC_AGENTES_JUNTOS: '2', OFC_ZERNIO_URL: z.base, OFC_ZERNIO_LOGIN_URL: z.login, OFC_RELOGIO_MS: '1000' }));
  await ate(() => /Oficina de Conteúdo \d/.test(oficina.texto) || (oficina.exitCode !== null && (() => { throw new Error(oficina.texto); })()), 'a Oficina abrir');
}
await abrirOficina(); porta = abrirProcesso([path.join(FIX, 'porta-de-entrada.mjs')], { PATH: process.env.PATH, PORTA_PUBLICA: String(daPorta), OFICINA_PORTA: String(daOficina), OFICINA_SENHA_ARQUIVO: em('cofre/senha.json') }); await ate(() => /porta de entrada em/.test(porta.texto), 'a porta de entrada abrir');

// ---- the internet between the computer and the server ----
const rede = { no: true, subiu: 0, cortar: null, soquetes: new Set(), cair() { this.no = false; for (const s of this.soquetes) s.destroy(); }, voltar() { this.no = true; } };
const ponte = net.createServer(c => {
  if (!rede.no) return void c.destroy(); const s = net.connect(daPorta, '127.0.0.1'); for (const x of [c, s]) { rede.soquetes.add(x); x.on('error', () => {}); x.on('close', () => { rede.soquetes.delete(x); c.destroy(); s.destroy(); }); }
  s.pipe(c); s.on('drain', () => c.resume()); c.on('data', d => { rede.subiu += d.length; if (rede.cortar !== null && (rede.cortar -= d.length) <= 0) { rede.cortar = null; rede.cair(); return; } if (!s.write(d)) c.pause(); });
}); await new Promise(r => ponte.listen(daRede, '127.0.0.1', r));

// ---- the computer ----
const GRAVACOES = em('pc/casa/Oficina de Conteudo/Gravacoes'), DO_PC = em('pc/casa/.oficina-de-conteudo-computador'), TESTE = { OFC_TEST_DIARIO: diario, OFC_TEST_MP4: FINAL, OFC_TEST_LOG: em('claude-do-pc.jsonl'), OFC_TEST_CONTEXTO: JSON.stringify({ videos: [{ arquivo: 'bruto.mov', orientacao: 'vertical', duracao: 3 }], formatos: ['reels-com-broll', 'reels-de-negocio'], estilosVisuais: [{ id: 'claro', nome: 'Claro', resumo: '', origem: 'maquina' }], preferencias: null }) };
const abrirPrograma = () => { pc = abrirProcesso([...COM_RELOGIO, 'ajudante.mjs'], ambiente('pc', { OFC_CLAUDE_PREFIX_ARGS: JSON.stringify(['--import', `data:text/javascript,Object.assign(process.env,${encodeURIComponent(JSON.stringify(TESTE))})`, path.join(FIX, 'claude-do-computador.mjs')]) })); };
const disse = (re, ms) => ate(() => re.test(pc.texto), `${re} no Terminal:\n${pc.texto.slice(-900)}`, ms), digitar = l => pc.stdin.write(`${l}\n`), linhas = a => { try { return fs.readFileSync(a, 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch { return []; } };
// What the Claude of the computer was asked, in order: PREPARAR, ESCOLHAS_PRONTAS, REVISAR, EXPORTAR. And whatever this test left running there.
const pedidos = id => linhas(TESTE.OFC_TEST_LOG).filter(l => !id || path.basename(l.cwd) === id).map(l => ({ comando: /^\/oficina-de-conteudo-motor (\S+?):?(?:\s|$)/m.exec(l.entrada)?.[1], entrada: l.entrada })), quantos = (id, comando) => pedidos(id).filter(p => p.comando === comando).length;
const doPrograma = () => [...new Set(linhas(path.join(diario, 'diario.jsonl')).flatMap(l => [l.pid, l.neto, l.laco]).filter(p => p && vivo(p)))], segurar = () => escrever(segura), soltar = () => fs.rmSync(segura, { force: true });
// The process that takes care of an edit is a child of the program, in a group of its own.
const descendentes = de => { const l = spawnSync('ps', ['axo', 'pid=,ppid='], { encoding: 'utf8' }).stdout.trim().split('\n').map(x => x.trim().split(/\s+/).map(Number)), todos = [de]; for (const p of todos) todos.push(...l.filter(([, pai]) => pai === p).map(([f]) => f)); return todos; };

// ---- the page ----
let browser; for (const channel of ['chrome', 'msedge']) { try { browser = await chromium.launch({ channel, args: ['--host-resolver-rules=MAP oficina.example 127.0.0.1', `--unsafely-treat-insecure-origin-as-secure=http://oficina.example:${daPorta}`] }); break; } catch {} }
if (!browser) { console.error('Precisa do Chrome ou do Edge instalado pro teste de fumaça.'); process.exit(1); }
const URL_ = `http://oficina.example:${daPorta}/`, AUTH = `Basic ${Buffer.from(`ana:${SENHA}`).toString('base64')}`, erros = [], fora = new Set();
const contexto = await browser.newContext({ viewport: { width: 1440, height: 900 }, httpCredentials: { username: 'ana', password: SENHA } }); await contexto.route(u => u.hostname !== 'oficina.example', r => { fora.add(new URL(r.request().url()).hostname); return r.abort(); });
const p = await contexto.newPage(); p.setDefaultTimeout(20_000); p.on('pageerror', e => erros.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) erros.push(m.text()); });
const semRapidez = () => p.waitForTimeout(650), texto = s => p.locator(s).first().innerText().then(t => t.replace(/\s+/g, ' ').trim()), diz = async (s, re, o) => { let t = ''; try { await ate(async () => re.test(t = await texto(s).catch(() => '')), '', 15_000); ok(true, o); } catch { ok(false, `${o} (${t.slice(0, 260)})`); } };
// The server as another program sees it, always by the door.
const cru = (metodo, caminho, cab = {}, corpo = null) => new Promise(r => { const q = http.request({ host: '127.0.0.1', port: daPorta, method: metodo, path: caminho, headers: { 'x-oficina': '1', ...cab } }, x => { const l = []; x.on('data', d => l.push(d)); x.on('close', () => r({ status: x.statusCode, corpo: Buffer.concat(l) })); }); q.on('error', () => r({ status: 0, corpo: Buffer.alloc(0) })); q.end(corpo); });
const chamar = async (caminho, corpo) => { const r = await cru(corpo ? 'POST' : 'GET', caminho, { authorization: AUTH }, corpo && JSON.stringify(corpo)), j = JSON.parse(r.corpo.toString()); if (r.status !== 200) throw new Error(`${caminho}: ${r.status} ${j.erro}`); return j; };
const estado = () => chamar('/api/estado'), daFicha = async id => (await estado()).videos.find(v => v.id === id), chegou = (id, etapa) => ate(async () => { const v = await daFicha(id); if (v?.erro) throw new Error(`erro em ${id}: ${v.erro.mensagem}`); return v?.etapa === etapa && !v.trabalhando && v; }, `${id} em ${etapa}\n${pc?.texto.slice(-500)}`, 90_000);
const noServidor = (id, n = 'final.mp4') => path.join(DADOS, 'videos', id, 'edit', n), igual = (id, mp4) => fs.existsSync(noServidor(id)) && sha(fs.readFileSync(noServidor(id))) === sha(mp4), novoFinal = (mb = 24) => { const v = video(mb); fs.writeFileSync(FINAL, v); return v; };
const E = '#sec-edicao', DETALHE = `${E} .lado-detalhe`, S = '#sec-postagem', G = '#gravacoes', C = '#con-computador', sala = async (s, id) => { await p.evaluate(() => window.ESC.lerEstado()); await abrirNaSala(p, s, id); };
const longe = async () => { passarTempo('servidor', 3 * MIN); await ate(async () => !(await estado()).computador.online, 'a Oficina dar pela falta do computador'); };

// ---- the ways ----
async function ligar() {
  await p.goto(URL_); await p.waitForFunction(() => !!window.ESC?.ultimoEstado && window.ESC.parada()); if (pc && pc.exitCode === null) return;
  await p.click('#lista [data-chave="computador"]'); await p.waitForSelector(`${C} [data-pc="codigo"]`); await semRapidez(); await p.click(`${C} [data-pc="codigo"]`); const codigo = await texto(`${C} .codigo code`);
  abrirPrograma(); await disse(/endereço da sua Oficina/); digitar(`http://127.0.0.1:${daRede}/`); await disse(/Agora o código/); digitar(codigo); await disse(/Pronto! Este computador está ligado/); await p.waitForSelector(`${C} .ok`); await p.keyboard.press('Escape');
}
const gravacao = (nome, mb = 12) => { const v = video(mb); escrever(path.join(GRAVACOES, nome), v); return v; }, chegada = nome => ate(async () => (await estado()).computador.gravacoes.find(g => g.nome === nome), `a gravação ${nome} aparecer`);
// A video of its own up to where the part begins, without the page: "o último estilo" is the one chosen in the panel, in the first part.
const ESCOLHAS = { versao: 1, caminho: 'formato-pronto', video: 'bruto.mov', audios: [], formato: { id: 'reels-com-broll', nome: 'Reels com B-roll' }, estiloVisual: { id: 'claro', nome: 'Claro' }, respostas: { musica: 'A do estilo', efeitos: 'Os do estilo', corDestaque: 'A do estilo', corMarca: null, aplicarAjustesFixos: true, cortes: null, broll: null }, resumo: [['Formato', 'Reels com B-roll'], ['Estilo visual', 'Claro']], observacoes: null, imagensEnviadas: [], brollEnviados: [], exportacao: { nome: 'Full HD' } };
async function praAprovar(nome) {
  if (!fs.existsSync(path.join(DADOS, 'ultimas-escolhas.json'))) escrever(path.join(DADOS, 'ultimas-escolhas.json'), JSON.stringify({ escolhas: ESCOLHAS, orientacao: 'vertical', resumo: 'Reels com B-roll + Claro', salvoEm: new Date().toISOString(), videoId: 'x' }));
  gravacao(`${nome}.MOV`); const { id } = await chamar('/api/videos/de-gravacao', { gravacao: (await chegada(`${nome}.MOV`)).id }); await chegou(id, 'escolhas-edicao');
  const { cartoes } = await chamar('/api/galeria'); await chamar('/api/galeria/usar', { cartao: cartoes.find(c => c.ultimo).id, videos: [id] }); await chegou(id, 'aprovacao-video'); return id;
}
const evento = (id, ev) => chamar(`/api/videos/${id}/evento`, ev), exportando = async id => { const n = quantos(id, 'EXPORTAR'); segurar(); await evento(id, { tipo: 'aprovou' }); await ate(() => linhas(path.join(diario, 'diario.jsonl')).some(l => l.quem === 'claude' && path.basename(l.cwd) === id && vivo(l.pid)), 'a exportação começar'); return n; };
const partes = process.argv.find(a => a.startsWith('--partes='))?.slice(9).split(',');
async function passo(nome, fn) {
  if (partes && !partes.includes(nome)) return; const t = Date.now(); console.log(`\n${nome}`);
  try { soltar(); rede.voltar(); await ligar(); await fn(); } catch (e) { ok(false, `parou em "${nome}": ${String(e.message || e).split(/\r?\n/).slice(0, 12).join('\n    ')}`); await p.screenshot({ path: path.join(process.env.TMPDIR || '/tmp', `oficina-fumaca-inteiro-erro-${nome}.png`) }).catch(() => {}); }
  console.log(`  (${Math.round((Date.now() - t) / 1000)} s)`);
}
const gravadas = []; // what must never be on the server

await passo('caminho', async () => {
  ok((await cru('GET', '/')).status === 401, 'sem a senha, a página não abre'); ok(await p.evaluate(() => isSecureContext && location.hostname === 'oficina.example'), 'e com ela, sim, por um endereço que não é o deste computador'); { const { ligado, online } = (await estado()).computador; ok(ligado && online, 'o programa está ligado, com o código da página'); };
  // Zernio, as in a server: its last page does not open, and she brings the address.
  await p.evaluate(() => dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes', servico: 'zernio' } }))); await semRapidez(); const { endereco } = await chamar('/api/zernio/entrar', {}); await p.evaluate(() => window.ESC.lerEstado()); const cola = '#conexoes input[aria-label^="Endereço da página"]'; await p.waitForSelector(cola, { state: 'visible' }); await p.fill(cola, z.oauth.autorizar(endereco)); await p.click('#conexoes [data-con="colar"]'); await p.waitForSelector('#conexoes .redes-ligadas'); ok(true, 'entra no Zernio trazendo o endereço da última página'); await p.keyboard.press('Escape');
  // The recording.
  const minha = gravacao('Três erros no preço.MOV', 30), antes = rede.subiu; await disse(/Gravação nova na pasta: "Três erros no preço\.MOV"/); await p.click('#ja-gravei'); await p.waitForSelector(`${G}.aberta [data-usar]`); await semRapidez(); await p.click(`${G} [data-usar]`); await p.waitForFunction(() => !document.querySelector('#gravacoes.aberta')); const { id } = (await estado()).videos[0]; ok(true, 'a gravação posta na pasta aparece na página, e vira vídeo');
  // The format, in the real panel.
  await chegou(id, 'escolhas-edicao'); await sala('edicao', id); await p.waitForSelector(`${E} [data-acao="painel"]:not(:disabled)`); await semRapidez(); await p.click(`${E} [data-acao="painel"]`); await p.waitForSelector('iframe'); const q = await (await p.waitForSelector('iframe')).contentFrame(); await q.waitForSelector('[data-k]');
  await escolherNoPainel(q); await ate(async () => (await daFicha(id)).etapa !== 'escolhas-edicao', 'o painel mandar as escolhas'); const e = JSON.parse(fs.readFileSync(noServidor(id, 'escolhas.json'))); ok(e.formato?.id === 'reels-com-broll', `o formato escolhido no painel, pela porta, chega na Oficina (${e.formato?.id})`);
  await chegou(id, 'aprovacao-video'); ok(quantos(id, 'ESCOLHAS_PRONTAS') === 1 && fs.readFileSync(path.join(DO_PC, 'videos', id, 'edit/escolhas.json'), 'utf8').includes('reels-com-broll'), 'e no computador, que edita com ele'); const toca = s => p.waitForFunction(x => { const v = document.querySelector(x); return v?.readyState >= 2 && v.videoWidth === 360; }, s);
  await sala('edicao', id); await toca(`${E} .post-midia video`); ok(true, 'a prévia feita no computador toca na página');
  // A change.
  await p.click(`${E} [data-modificar]`); await p.fill(`${E} [data-campo="revisao"]`, 'Letra maior\ne sem "música" no fim'); await semRapidez(); const previas = linhas(path.join(diario, 'diario.jsonl')).filter(l => l.quem === 'hyperframes').length; await p.click(`${E} [data-acao="revisar"]`); await ate(() => quantos(id, 'REVISAR'), 'o ajuste chegar no computador'); await chegou(id, 'aprovacao-video'); await ate(() => linhas(path.join(diario, 'diario.jsonl')).filter(l => l.quem === 'hyperframes').length > previas, 'a prévia nova');
  ok(/REVISAR: Letra maior\s+e sem "música" no fim/.test(pedidos(id).find(x => x.comando === 'REVISAR').entrada), 'o ajuste chega no computador com as palavras dela, e volta com prévia nova');
  // The final one.
  const mp4 = novoFinal(); await sala('edicao', id); await toca(`${E} .post-midia video`); await semRapidez(); await p.click(`${E} [data-acao="aprovar"]`); await chegou(id, 'aprovacao-pacote'); ok(igual(id, mp4), 'aprovado, o MP4 final chega inteiro'); await disse(/Vídeo final entregue na Oficina/);
  // The post.
  await sala('postagem', id); await p.waitForSelector(`${S} .publicar input[data-conta]`); for (const r of ['TikTok', 'YouTube']) await p.check(`${S} .publicar .rede:has-text("${r}") input`); const quando = new Date(Date.now() + 26 * H); quando.setMinutes(0, 0, 0); await p.click(`${S} [data-quando="agendar"]`); await p.fill(`${S} [data-campo="quando"]`, new Date(quando - quando.getTimezoneOffset() * MIN).toISOString().slice(0, 16)); await semRapidez(); await p.click(`${S} .barra-do-post .forte`); await p.waitForSelector(`${S} .redes-agendadas:has-text("esperando sair")`);
  const [post] = z.posts; ok(z.posts.length === 1 && Date.parse(post.scheduledFor) === +quando && post.platforms.map(x => x.platform).sort().join() === 'tiktok,youtube', 'agendado no Zernio, uma vez, pra hora e as redes que ela escolheu'); const subidas = z.pedidos.filter(x => x.metodo === 'PUT'); ok(subidas.length === 1 && Number(subidas[0].cabecalhos['content-length']) === mp4.length, `com o vídeo inteiro (${subidas.map(x => x.cabecalhos['content-length'])} de ${mp4.length})`);
  await p.click('#sala-fechar'); await p.click('#lista [data-acao-lista="historico"]'); await p.waitForSelector(`#hist-lista [data-ver="${id}"]`); await toca('#hist-video video'); ok(true, 'está em Prontos, e toca'); await p.keyboard.press('Escape');
  passarTempo('servidor', 27 * H); z.adiantar(27 * H); await ate(async () => (await daFicha(id)).publicacao?.publicadoEm, 'o post sair'); ok(z.posts.length === 1, 'na hora, o post sai, e a Oficina fica sabendo');
  // What was never there.
  gravadas.push(minha); const subiu = rede.subiu - antes; ok(subiu < mp4.length + 3 * MB && subiu > mp4.length, `do computador saiu o tamanho do vídeo final e pouco mais (${(subiu / MB).toFixed(1)} MB; a gravação tem ${(minha.length / MB).toFixed(0)})`); ok(!fs.existsSync(noServidor(id, 'projeto')) && fs.existsSync(path.join(DO_PC, 'videos', id, 'edit/projeto')), 'o projeto da edição também não'); ok(fs.readFileSync(path.join(GRAVACOES, 'Três erros no preço.MOV')).equals(minha), 'e a gravação continua na pasta, sem mudar nada');
});

// What a person does in the panel: the format, the look and what else it asks, always the first answer.
async function escolherNoPainel(q) {
  const clicar = async s => { await q.locator(s).first().click(); await p.waitForTimeout(200); }; if (await q.locator('[data-k="modo"][data-v="formato"]').count()) await clicar('[data-k="modo"][data-v="formato"]'); await clicar('[data-k="formato"][data-v="reels-com-broll"]');
  for (let i = 0; i < 12 && await q.locator('#comecar').isDisabled(); i++) { const falta = await q.evaluate(() => { const g = {}; for (const b of document.querySelectorAll('[data-k]')) (g[b.dataset.k] ??= []).push(b); const k = Object.keys(g).find(x => g[x].every(b => b.getAttribute('aria-pressed') !== 'true')); if (!k) return null; g[k][0].click(); return k; }); if (!falta) break; await p.waitForTimeout(200); }
  await q.locator('#comecar').click();
}

// Review Focus 1
await passo('internet', async () => {
  const id = await praAprovar('Cai a internet'), mp4 = novoFinal(); await exportando(id); rede.cair(); await longe(); await sala('edicao', id); await diz(DETALHE, /Esperando o seu computador/, 'sem internet no meio da edição, a página diz que espera o computador'); ok(!(await daFicha(id)).erro, 'e não é um erro');
  soltar(); await ate(() => JSON.parse(fs.readFileSync(path.join(DO_PC, 'trabalho.json'), 'utf8')).fase === 'enviando', 'a edição terminar sem internet'); ok(!fs.existsSync(noServidor(id)) && (await daFicha(id)).etapa === 'exportando', 'a edição termina no computador, e o vídeo ainda não está pronto na Oficina');
  await disse(/Sem conexão com a Oficina/); rede.voltar(); await chegou(id, 'aprovacao-pacote'); ok(igual(id, mp4) && quantos(id, 'EXPORTAR') === 1, 'a internet volta, e o resultado sobe sozinho, sem editar de novo'); ok(/Sem conexão com a Oficina[^]*A Oficina voltou a responder/.test(pc.texto), 'e o Terminal disse que caiu e que voltou');
});

// Review Focus 2
await passo('sono', async () => {
  const id = await praAprovar('Dorme no meio'), mp4 = novoFinal(); await exportando(id); const todos = [...new Set([...descendentes(pc.pid), ...doPrograma()])]; for (const x of todos) process.kill(x, 'SIGSTOP'); for (const l of ['servidor', 'pc']) passarTempo(l, 3 * H);
  await sala('edicao', id); await diz(DETALHE, /Esperando o seu computador/, 'o computador dormiu: três horas depois, a página diz que espera por ele'); soltar(); for (const x of todos) if (vivo(x)) process.kill(x, 'SIGCONT');
  await chegou(id, 'aprovacao-pacote'); ok(igual(id, mp4), 'acorda, e entrega'); ok(quantos(id, 'EXPORTAR') <= 2 && linhas(path.join(diario, 'diario.jsonl')).every(l => !l.vivos.length), 'sem duas edições ao mesmo tempo');
});
await passo('reinicio', async () => {
  const id = await praAprovar('Reinicia no meio'), mp4 = novoFinal(); await exportando(id); for (const x of new Set([...descendentes(pc.pid), ...doPrograma()])) try { process.kill(x, 'SIGKILL'); } catch {} await pc.saiu; await longe(); ok((await daFicha(id)).etapa === 'exportando' && !(await daFicha(id)).erro, 'o computador desligou no meio: o vídeo espera, sem erro');
  soltar(); abrirPrograma(); await chegou(id, 'aprovacao-pacote'); ok(igual(id, mp4) && !/código/.test(pc.texto), 'aberto de novo, refaz o que faltava e entrega, sem pedir código'); ok(linhas(path.join(diario, 'diario.jsonl')).every(l => !l.vivos.length), 'sem duas edições ao mesmo tempo');
  // The server, too.
  const outro = await praAprovar('Reinicia o servidor'), final = novoFinal(); await exportando(outro); oficina.kill('SIGTERM'); await oficina.saiu; soltar(); await dormir(1500); await abrirOficina(); await chegou(outro, 'aprovacao-pacote'); ok(igual(outro, final) && quantos(outro, 'EXPORTAR') === 1, 'a Oficina reiniciou no meio: o vídeo chega assim mesmo, com uma edição só');
});

// Review Focus 3
await passo('enquanto-fora', async () => {
  const a = await praAprovar('Cancela'), b = await praAprovar('Pede ajuste'), c = await praAprovar('Edita de novo'), velho = novoFinal(); await evento(c, { tipo: 'aprovou' }); await chegou(c, 'aprovacao-pacote');
  await exportando(a); rede.cair(); await longe(); await evento(a, { tipo: 'cancelou-edicao' }); ok((await daFicha(a)).etapa === 'cancelado', 'com o computador fora, cancelar vale na hora');
  await sala('edicao', b); await p.click(`${E} [data-modificar]`); await p.fill(`${E} [data-campo="revisao"]`, 'corta a tosse'); await semRapidez(); await p.click(`${E} [data-acao="revisar"]`); await diz(DETALHE, /Falta fazer o ajuste.*corta a tosse|corta a tosse.*Falta fazer o ajuste/, 'o ajuste fica guardado, à vista'); await p.click('#sala-fechar');
  const novo = novoFinal(); await p.click('#lista [data-acao-lista="historico"]'); await p.click(`#hist-lista [data-ver="${c}"]`); await p.click('#hist-dados [data-acao="editar-de-novo"]'); await p.waitForSelector('#outra-versao.aberta'); await p.fill('#versao-texto', 'mais curto'); await semRapidez(); await p.click('#versao-pedir'); const refeito = await ate(async () => (await estado()).videos.find(v => v.etapa === 'editando' && /mais curto/.test(v.revisao || '')), 'o pedido de editar de novo'); await p.keyboard.press('Escape');
  const guardado = (await estado()).videos.find(v => v.id !== refeito.id && v.exportadoEm && /Edita|edita/.test(v.tema || v.id)); ok(!!guardado && igual(guardado.id, velho), 'Editar de novo: a versão de antes continua inteira em Prontos');
  soltar(); rede.voltar(); await disse(/Parei este vídeo/); await chegou(b, 'aprovacao-video'); await chegou(refeito.id, 'aprovacao-video'); ok(quantos(b, 'REVISAR') === 1 && quantos(refeito.id, 'REVISAR') === 1, 'o computador volta: larga o cancelado e faz os dois pedidos, uma vez cada um');
  ok((await daFicha(a)).etapa === 'cancelado' && !fs.existsSync(noServidor(a)), 'o cancelado continua cancelado, sem MP4'); await evento(refeito.id, { tipo: 'aprovou' }); await chegou(refeito.id, 'aprovacao-pacote'); ok(igual(refeito.id, novo) && igual(guardado.id, velho), 'e a versão nova chega sem tocar na de antes');
});

// Review Focus 4
await passo('envio-cortado', async () => {
  const id = await praAprovar('Corta o envio'), mp4 = novoFinal(40); rede.cortar = 15 * MB; await evento(id, { tipo: 'aprovou' }); await ate(() => !rede.no, 'a internet cair no meio do envio'); await dormir(1500);
  ok((await daFicha(id)).etapa === 'exportando' && !fs.existsSync(noServidor(id)), 'MP4 cortado no meio: o vídeo não fica pronto, e não há arquivo pela metade no lugar do final'); const r = await cru('GET', `/api/videos/${id}/assistir.mp4`, { authorization: AUTH }); ok(r.status === 404, `nem dá pra assistir ou baixar o pedaço (${r.status})`); ok(!z.posts.some(x => x.externalId?.startsWith(id)), 'nem postar');
  const antes = rede.subiu; rede.voltar(); await chegou(id, 'aprovacao-pacote'); ok(igual(id, mp4) && quantos(id, 'EXPORTAR') === 1, 'a internet volta: chega inteiro, igual ao do computador, sem editar de novo'); const resto = (rede.subiu - antes) / MB; ok(resto < 34, `e continua de onde parou (${resto.toFixed(0)} de 40 MB)`);
});

// Review Focus 5
await passo('estranho', async () => {
  const id = await praAprovar('Tem um estranho'), mp4 = novoFinal(); await exportando(id); const t = JSON.parse(fs.readFileSync(path.join(DO_PC, 'trabalho.json'), 'utf8')).trabalho.id, { credencial } = JSON.parse(fs.readFileSync(path.join(DO_PC, 'computador.json'), 'utf8')), { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')), T = `/api/computador/trabalhos/${t}`, passou = [];
  const inventada = { 'x-oficina-versao': version, 'x-oficina-posse': 'a'.repeat(32), 'x-oficina-computador': randomBytes(32).toString('base64url') }, mau = Buffer.from('nada disso'), envio = { 'x-tamanho': String(mau.length), 'x-sha256': sha(mau), 'x-inicio': '0' };
  for (const [quem, cab] of [['sem nada', { 'x-oficina-versao': version }], ['com uma credencial inventada', inventada]]) for (const [m, c, mais = {}, corpo = null] of [['GET', '/api/estado'], ['GET', `/api/videos/${id}/previa.mp4`], ['GET', `/api/videos/${id}/assistir.mp4`], ['POST', '/api/computador/codigo'], ['GET', '/api/computador/trabalho?espera=0'], ['POST', '/api/computador/gravacoes', {}, '{"gravacoes":[]}'], ['PUT', `${T}/arquivos/final.mp4`, envio, mau], ['POST', `${T}/fim`, {}, '{"ok":true}'], ['POST', `${T}/andamento`, {}, '{}'], ['POST', '/api/upload', {}, 'x']]) { const r = await cru(m, c, { ...cab, ...mais }, corpo); if (r.status !== 401) passou.push(`${quem}: ${m} ${c} ${r.status}`); }
  ok(!passou.length, `quem tem só o endereço, mesmo sabendo os nomes, não lê, não manda e não pega nada (20 tentativas; passou: ${passou})`);
  { const l = []; for (let i = 0; i < 12; i++) l.push((await cru('POST', '/api/computador/ligar', { 'x-oficina-versao': version }, JSON.stringify({ codigo: 'AAAAAAAA', nome: 'x' }))).status); ok(!l.includes(200) && l.filter(s => s === 429).length >= 6, `nem adivinha o código: depois de poucos palpites, só espera (${l})`); }
  { const dela = { ...inventada, 'x-oficina-computador': credencial }, l = []; for (const c of ['/api/estado', `/api/videos/${id}/previa.mp4`, '/', '/_painel/4517/', `${T}/arquivos/../../../../estado`]) l.push((await cru('GET', c, dela)).status); ok(l.every(s => s === 401), `a credencial do computador só abre os endereços dele (${l})`); }
  { // A big recording sent by an old page: refused before it crosses, also behind the door.
    const { foi: n, status } = await new Promise(r => { let foi = 0, disse = ''; const s = net.connect(daPorta, '127.0.0.1', () => { s.write(`POST /api/upload HTTP/1.1\r\nHost: x\r\nX-Oficina: 1\r\nX-Nome-Arquivo: aula.mp4\r\nAuthorization: ${AUTH}\r\nContent-Length: 1500000000\r\n\r\n`); const d = Buffer.alloc(65536), mais = () => { while (!s.destroyed && s.writable && foi < 1.5e9) { foi += d.length; if (!s.write(d)) return void s.once('drain', mais); } }; mais(); }); s.on('data', d => { disse += d; }); s.on('error', () => {}); s.on('close', () => r({ foi, status: /^HTTP\/1\.1 (\d+)/.exec(disse)?.[1] ?? 'sem resposta' })); setTimeout(() => s.destroy(), 15_000); }); ok(n < 30e6 && ['409', 'sem resposta'].includes(status), `uma gravação de 1.500 MB mandada pela página, com a senha, é recusada no começo (${Math.round(n / 1e6)} MB, ${status})`); }
  soltar(); await chegou(id, 'aprovacao-pacote'); ok(igual(id, mp4), 'e o vídeo dela segue até o fim, sem notar nada');
});

// ---- the end ----
soltar(); rede.voltar(); pc?.kill('SIGINT'); if (pc) ok(await Promise.race([pc.saiu, dormir(15_000).then(() => 'não fechou')]) === 0, 'o programa do computador fecha com Ctrl+C'); await dormir(500);
{ const sobrou = doPrograma(); ok(!sobrou.length, `e não deixa nada rodando (${sobrou})`); for (const x of sobrou) try { process.kill(x, 'SIGKILL'); } catch {} }
{ const achou = []; for (const e of fs.readdirSync(DADOS, { recursive: true, withFileTypes: true })) if (e.isFile()) { const a = path.join(e.parentPath, e.name), b = fs.readFileSync(a); if (gravadas.some(g => b.includes(g.subarray(-64)))) achou.push(a); } if (gravadas.length) ok(!achou.length, `a gravação não está em nenhum arquivo do servidor (${achou})`); }
ok(!linhas(em('claude-do-servidor.jsonl')).some(l => /oficina-de-conteudo-motor/.test(l.entrada)) && !linhas(path.join(diario, 'diario.jsonl')).some(l => l.lado === 'servidor'), 'nada foi editado no servidor'); ok(!fs.existsSync(em(NOVO)), 'nenhum Claude de verdade foi chamado');
ok(!erros.length, `sem erros no console: ${erros.join(' | ')}`); if (fora.size) console.log(`  (a página pediu, e o teste não deixou: ${[...fora].join(', ')})`);
await browser.close(); ponte.close(); for (const s of rede.soquetes) s.destroy(); for (const f of filhos) f.kill('SIGTERM'); await Promise.race([Promise.all([...filhos].map(f => f.saiu)), dormir(8000)]); for (const f of filhos) f.kill('SIGKILL'); await z.fechar?.(); fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5 });
console.log(ruim ? `\n${ruim} com problema` : '\nTudo certo.'); process.exit(ruim ? 1 : 0);
