// The program of the student's computer against the real server, each in its own process, with a network between them that the test breaks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { baixarTudo, conferirTrabalho, Gravacoes, ListaVelha, ondePor, porGravacao, praEnviar } from '../lib/ajudante-arquivos.mjs';
import { Conexao, lerEndereco, SemOficina } from '../lib/ajudante-conexao.mjs';
import { limpo, Tela } from '../lib/ajudante-tela.mjs';
import { acabarCom, daEdicao, lerCim, lerPs, MARCA } from '../lib/arvore.mjs';
import { sha } from './fixtures/computador-falso.mjs';

const FIX = path.join(import.meta.dirname, 'fixtures'), MB = 1024 * 1024, dormir = ms => new Promise(r => setTimeout(r, ms));
const pastaNova = (t, nome = 'ajudante') => { const p = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `ofc-${nome}-`))); t.after(() => fs.rmSync(p, { recursive: true, force: true, maxRetries: 5 })); return p; };
const escrever = (p, conteudo = '') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, conteudo); return p; };
const vivo = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function ate(cond, oQue, ms = 20_000) { for (const fim = Date.now() + ms; Date.now() < fim;) { const r = await cond(); if (r) return r; await dormir(30); } throw new Error(`não aconteceu: ${oQue}`); }
const listarDaqui = async () => lerPs((await import('node:child_process')).execFileSync('ps', ['axeww', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 256 * MB }));
const portaLivre = () => new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

// ---- a network that breaks ----
// `modo`: 'ok', 'fora' (nobody answers), or what somebody in the middle says: [status, body, headers]. `cortar`: after so many bytes of files going up, it goes off.
class Rede {
  constructor(alvo) { Object.assign(this, { alvo, modo: 'ok', cortar: null, cortarDescida: null, so: null, soquetes: new Set(), pedidos: [], subiu: 0 }); }
  async abrir(t) {
    this.servidor = http.createServer((req, res) => this.passar(req, res)); this.servidor.on('connection', s => { this.soquetes.add(s); s.on('close', () => this.soquetes.delete(s)); if (this.modo === 'fora') s.destroy(); });
    await new Promise(r => this.servidor.listen(0, '127.0.0.1', r)); this.porta = this.servidor.address().port; t.after(() => { this.servidor.close(); this.derrubar(); });
  }
  derrubar() { for (const s of this.soquetes) s.destroy(); }
  mudar(modo) { this.modo = modo; if (modo === 'fora') this.derrubar(); }
  passar(req, res) {
    this.pedidos.push(`${req.method} ${req.url}`);
    if (this.modo !== 'ok' && (!this.so || this.so(req))) { const [status, corpo, cab = {}] = this.modo === 'fora' ? [502, ''] : this.modo; req.resume(); res.writeHead(status, { 'content-type': 'text/html', ...cab }); return void res.end(corpo); }
    const r = http.request({ host: '127.0.0.1', port: this.alvo, method: req.method, path: req.url, headers: { ...req.headers, host: `127.0.0.1:${this.alvo}` }, agent: false }, x => {
      if (this.perder && this.perder(req)) { this.perder = null; x.resume(); x.on('end', () => req.socket.destroy()); return; } // it was done, and nobody heard
      res.writeHead(x.statusCode, x.headers); let desceu = 0;
      if (this.cortarDescida !== null && /arquivos/.test(req.url) && req.method === 'GET') x.on('data', p => { if ((desceu += p.length) < this.cortarDescida) return void res.write(p); this.cortarDescida = null; this.mudar('fora'); r.destroy(); this.cortou?.(); }); else x.pipe(res); });
    r.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end('<html>bad gateway</html>'); }); res.on('close', () => r.destroy()); req.on('error', () => {}); res.on('error', () => {});
    if (req.method !== 'PUT') return void req.pipe(r);
    req.on('data', p => { this.subiu += p.length; if (this.cortar !== null && this.subiu > this.cortar) { this.cortar = null; this.mudar('fora'); r.destroy(); this.cortou?.(); return; } r.write(p); }); req.on('end', () => r.end());
  }
}

// ---- the two sides ----
async function cenario(t, { mp4 = randomBytes(300_000) } = {}) {
  const raiz = pastaNova(t, 'cena'), p = n => path.join(raiz, n), diario = p('diario'), relogio = escrever(p('relogio'), '0'); fs.mkdirSync(diario);
  // The program, as if the installer had been here: fake tools, and a HyperFrames of ours in the place where npx keeps the real one.
  for (const s of ['maquina-de-edicao/SKILL.md', 'oficina-de-conteudo-motor/referencias/modo-escritorio.md']) escrever(p(`skills/${s}`), 'x'); fs.mkdirSync(p('maquina/earshot'), { recursive: true });
  escrever(p('npm/_npx/a/node_modules/hyperframes/package.json'), JSON.stringify({ name: 'hyperframes', version: '9.9.9', bin: 'hf.mjs', type: 'module' }));
  escrever(p('npm/_npx/a/node_modules/hyperframes/hf.mjs'), `import fs from 'node:fs'; import path from 'node:path'; const a = process.argv, d = process.env.OFC_TEST_DIARIO; if (a[2] === 'render') {
    fs.appendFileSync(path.join(d, 'diario.jsonl'), JSON.stringify({ quem: 'hyperframes', pid: process.pid, vivos: [] }) + '\\n'); console.log('@hf-progress {"code":"capture","pct":40}');
    while (fs.existsSync(path.join(d, 'segura'))) await new Promise(r => setTimeout(r, 30)); fs.writeFileSync(a[a.indexOf('--output') + 1], 'previa'); }`);
  escrever(p('final.mp4'), mp4); escrever(p('oficina/config.json'), JSON.stringify({ edicao: 'no-computador' }));
  const porta = await portaLivre(), rede = new Rede(porta), filhos = new Set(); await rede.abrir(t);
  const env = { ...process.env, OFC_TEST_RELOGIO: relogio, OFC_TEST_DIARIO: diario, OFC_TEST_MP4: p('final.mp4'), OFC_CLAUDE_COMMAND: process.execPath, OFC_SKILLS: p('skills'), OFC_MAQUINA: p('maquina'), npm_config_cache: p('npm'), OFC_MOTOR: '' };
  const abrir = (arquivo, mais) => { const f = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', arquivo], { env: { ...env, ...mais }, stdio: ['pipe', 'pipe', 'pipe'] }); f.texto = ''; for (const s of [f.stdout, f.stderr]) s.setEncoding('utf8').on('data', d => { f.texto += d; }); f.stdin.on('error', () => {}); f.saiu = new Promise(r => f.on('exit', r)); filhos.add(f); return f; };
  t.after(async () => { for (const f of filhos) { f.kill('SIGCONT'); f.kill('SIGKILL'); } await dormir(100); for (const l of c.diario()) for (const pid of [l.pid, l.neto]) if (pid && vivo(pid)) try { process.kill(pid, 'SIGKILL'); } catch {} });
  const c = {
    raiz, p, rede, ambiente: {}, ondeGrava: p('casa/Oficina de Conteudo/Gravacoes'), diario: () => { try { return fs.readFileSync(path.join(diario, 'diario.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch { return []; } }, segurar: () => escrever(path.join(diario, 'segura')), soltar: () => fs.rmSync(path.join(diario, 'segura'), { force: true }),
    registro: () => { try { return fs.readFileSync(p('computador/registro.txt'), 'utf8').split('\n'); } catch { return []; } }, marcar: (nome, texto = '') => escrever(path.join(diario, nome), texto), desmarcar: nome => fs.rmSync(path.join(diario, nome), { force: true }), passarTempo: ms => fs.writeFileSync(relogio, String((Number(fs.readFileSync(relogio, 'utf8')) || 0) + ms)),
    async oficina() { c.of = abrir(path.join(FIX, 'oficina-de-teste.mjs'), { PORT: String(porta), OFC_DATA: p('oficina'), OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([path.join(FIX, 'claude-falso.mjs')]) }); await ate(() => c.of.texto.includes('NO AR'), 'a Oficina abrir'); },
    async derrubarOficina() { c.of.kill('SIGKILL'); await c.of.saiu; },
    programa() { c.pc = abrir(path.join(FIX, 'ajudante-de-teste.mjs'), { OFC_AJUDANTE_DADOS: p('computador'), HOME: p('casa'), USERPROFILE: p('casa'), OFC_AJUDANTE_GRAVACOES: '', ...c.ambiente, OFC_DATA: p('sem-oficina'), OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([path.join(FIX, 'claude-do-computador.mjs')]) }); return c.pc; },
    async matar() { c.pc.kill('SIGKILL'); await c.pc.saiu; }, le: regex => ate(() => regex.test(c.pc.texto), `${regex} em:\n${c.pc.texto}`), digita: l => c.pc.stdin.write(`${l}\n`),
    async post(rota, corpo = {}) { const r = await fetch(`http://127.0.0.1:${porta}${rota}`, { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(corpo) }); return { status: r.status, corpo: await r.json() }; },
    estado: async () => { try { return await (await fetch(`http://127.0.0.1:${porta}/api/estado`)).json(); } catch { return null; } },
    video: async id => (await c.estado())?.videos.find(v => !id || v.id === id), chegou: (etapa, id) => ate(async () => { const v = await c.video(id); if (v?.erro) throw new Error(`erro no vídeo: ${v.erro.mensagem}\n${c.pc.texto}`); return v?.etapa === etapa && !v.trabalhando && v; }, `${etapa}; ${c.pc?.texto}`),
    async ligar() { c.programa(); await c.le(/endereço da sua Oficina/); c.digita(`127.0.0.1:${rede.porta}/`); await c.le(/Agora o código/); c.digita((await c.post('/api/computador/codigo')).corpo.codigo); await c.le(/Pronto! Este computador está ligado/); },
    gravar(nome = 'Minha aula.MOV', conteudo = randomBytes(5000)) { return { arquivo: escrever(path.join(c.ondeGrava, nome), conteudo), conteudo }; },
    async criar(nome = 'Minha aula.MOV') { const g = await ate(async () => (await c.estado())?.computador.gravacoes.find(x => x.nome === nome), 'a gravação aparecer na Oficina'), r = await c.post('/api/videos/de-gravacao', { gravacao: g.id }); assert.equal(r.status, 200, r.corpo.erro); return r.corpo.id; },
    evento: (id, ev) => c.post(`/api/videos/${id}/evento`, ev), doComputador: id => p(`computador/videos/${id}`), finalNaOficina: id => p(`oficina/videos/${id}/edit/final.mp4`), comandos: () => c.diario().map(l => (l.quem === 'hyperframes' ? 'previa' : l.quem)),
    async comecou(n, quem = 'claude') { return (await ate(() => c.diario().filter(l => l.quem === quem).length >= n && c.diario().filter(l => l.quem === quem), `${n} de ${quem}; ${c.pc.texto}`)).at(n - 1); },
    // Up to the final approval, with nothing held.
    async ateAprovar(id) { await c.chegou('escolhas-edicao', id); await c.post(`/api/videos/${id}/painel`); return c.chegou('aprovacao-video', id); },
    semDois() { for (const l of c.diario()) assert.deepEqual(l.vivos, [], 'uma edição começou com outra ainda aberta'); },
  };
  // A video about to be exported, and the export asked for. `antes`: what to set up in between.
  c.exportar = async (antes = () => {}) => { await c.ligar(); c.g = c.gravar(); c.id = await c.criar(); await c.ateAprovar(c.id); await antes(); assert.equal((await c.evento(c.id, { tipo: 'aprovou' })).status, 200); return c.id; };
  c.mp4 = mp4; c.pasta = id => p(`oficina/videos/${id}`); await c.oficina(); return c;
}
const pronto = async (c, id) => { await c.chegou('aprovacao-pacote', id); assert.equal(sha(fs.readFileSync(c.finalNaOficina(id))), sha(c.mp4)); c.semDois(); };
const inteira = (c, id, g) => assert.ok(fs.readFileSync(path.join(c.doComputador(id), 'bruto.mov')).equals(g.conteudo), 'a gravação está inteira no computador');

test('o caminho inteiro, desde a primeira vez que ela abre: da gravação na pasta ao vídeo final', { timeout: 60_000 }, async t => {
  const c = await cenario(t, { mp4: randomBytes(9 * MB) }); await c.ligar(); const { credencial } = JSON.parse(fs.readFileSync(c.p('computador/computador.json'))); assert.equal(fs.statSync(c.p('computador/computador.json')).mode & 0o777, 0o600);
  const g = c.gravar(), id = await c.criar(); await c.ateAprovar(id); assert.equal(fs.existsSync(g.arquivo), false); inteira(c, id, g); assert.ok(c.pc.texto.includes(`\n  ${c.p('casa/Oficina de Conteudo/Gravacoes')}\n`)); assert.equal(fs.existsSync(c.p('computador/gravacoes')), false);
  await c.evento(id, { tipo: 'revisar', texto: 'letra maior' }); await c.comecou(3); await c.chegou('aprovacao-video', id); await c.evento(id, { tipo: 'aprovou' }); await pronto(c, id);
  assert.deepEqual(c.comandos(), ['claude', 'claude', 'previa', 'claude', 'previa', 'claude']); assert.equal(fs.readFileSync(path.join(c.pasta(id), 'edit/resumo.md'), 'utf8'), '# Resumo do vídeo\nTema: teste');
  const subiu = c.rede.subiu; assert.ok(subiu > 9 * MB && subiu < 9.1 * MB, `só o que devia: ${subiu}`); assert.ok(!fs.readdirSync(c.pasta(id)).some(n => n.startsWith('bruto')));
  assert.ok(!c.pc.texto.includes(credencial)); assert.ok(!/\bat .*\.mjs|Error:|undefined|null/.test(c.pc.texto), c.pc.texto); assert.equal(fs.existsSync(c.p('computador/trabalho.json')), false); assert.deepEqual(c.registro().filter(l => /^\d{4}-/.test(l) && !/não tem imagem de vídeo/.test(l)), [], 'nada deu errado (só a miniatura, que o MP4 daqui não dá)');
  c.pc.kill('SIGINT'); assert.equal(await c.pc.saiu, 0); await c.le(/Fechado. Pra editar de novo:\n {2}node --disable-warning=ExperimentalWarning ajudante.mjs/); if (process.env.OFC_VER) console.log(c.pc.texto);
});

// ---- the network goes off ----
test('a internet cai no meio da edição: ela continua, e o resultado sobe quando a internet volta', { timeout: 60_000 }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar); await c.comecou(3); await dormir(600); assert.equal((await c.video(id)).andamento, null, 'o andamento da rodada de antes não é o desta'); c.rede.mudar('fora'); await c.le(/Sem conexão com a Oficina. A edição continua aqui/); c.soltar();
  await ate(() => JSON.parse(fs.readFileSync(c.p('computador/trabalho.json'))).fase === 'enviando', 'terminar sem internet'); await dormir(600); assert.equal(c.pc.exitCode, null); c.rede.mudar('ok'); await pronto(c, id); await c.le(/A Oficina voltou a responder/); assert.equal(c.comandos().length, 4);
});
test('cortada no meio do envio do MP4: continua de onde parou, sem editar de novo e sem nada pronto antes da hora', { timeout: 60_000 }, async t => {
  const c = await cenario(t, { mp4: randomBytes(24 * MB) }), corte = new Promise(r => { c.rede.cortou = r; }), id = await c.exportar(() => { c.rede.subiu = 0; c.rede.cortar = 14 * MB; }); await corte; await dormir(700);
  assert.equal(fs.existsSync(c.finalNaOficina(id)), false); const v = await c.video(id); assert.deepEqual([v.etapa, v.exportadoEm ?? null, v.erro], ['exportando', null, null]); c.rede.mudar('ok'); await pronto(c, id); assert.equal(c.comandos().length, 4); assert.ok(c.rede.subiu < 24 * MB + 5 * MB, `mandou de novo só o pedaço: ${c.rede.subiu}`);
});
test('cortada enquanto um arquivo desce, e com a resposta do fim perdida', { timeout: 60_000 }, async t => {
  const c = await cenario(t); await c.ligar(); c.gravar(); const id = await c.criar(); await c.chegou('escolhas-edicao', id); const clipe = randomBytes(5 * MB), corte = new Promise(r => { c.rede.cortou = r; }); escrever(path.join(c.pasta(id), 'broll/Clipe da praia.mp4'), clipe); escrever(path.join(c.pasta(id), 'broll/outro.mp4'), 'antes'); c.rede.cortarDescida = 2 * MB; await c.post(`/api/videos/${id}/painel`);
  await corte; await dormir(600); assert.equal(c.comandos().length, 1, 'não edita sem tudo'); assert.equal(fs.existsSync(path.join(c.doComputador(id), 'broll/Clipe da praia.mp4')), false); fs.writeFileSync(path.join(c.pasta(id), 'broll/outro.mp4'), 'trocado enquanto isso'); let fins = 0; c.rede.perder = r => r.url.endsWith('/fim') && ++fins; c.rede.mudar('ok');
  await c.chegou('aprovacao-video', id); assert.ok(fs.readFileSync(path.join(c.doComputador(id), 'broll/Clipe da praia.mp4')).equals(clipe)); assert.equal(fs.readFileSync(path.join(c.doComputador(id), 'broll/outro.mp4'), 'utf8'), 'trocado enquanto isso', 'a lista de agora é a que vale'); assert.equal(fins, 1); assert.deepEqual(c.comandos(), ['claude', 'claude', 'previa']); c.semDois();
});
test('quem responde não é a Oficina (502, senha da porta, login do Wi-Fi, outro site, endereço sem isso): nada é jogado fora', { timeout: 60_000 }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar); await c.comecou(3);
  for (const [modo, frase] of [[[502, '<html>nginx</html>'], /fora do ar ou reiniciando/], [[401, 'Senha', { 'www-authenticate': 'Basic' }], /não é ela/], [[200, '<html>Entre no Wi-Fi</html>'], null], [[200, '{"ok":true,"id":7}'], null], [[302, '', { location: 'http://127.0.0.1:1/' }], null], [[404, 'Not found'], /A edição no computador está desligada na Oficina/], [[404, '{"erro":"Não encontrado."}'], null], [[403, '{"erro":"x"}'], null], [[410, 'Gone'], null]]) {
    c.rede.mudar(modo); const n = c.rede.pedidos.length; await ate(() => c.rede.pedidos.length > n + 2, `insistir com ${modo[0]}`); if (frase) await c.le(frase); assert.equal(fs.existsSync(c.p('computador/trabalho.json')), true, String(modo)); assert.ok(vivo(c.diario().at(-1).pid), `a edição continua com ${modo}`);
  }
  c.soltar(); await ate(() => JSON.parse(fs.readFileSync(c.p('computador/trabalho.json'))).fase === 'enviando', 'terminar'); c.rede.mudar([502, 'x']); await dormir(500); let fins = 0; c.rede.so = r => r.url.endsWith('/fim') && ++fins; c.rede.mudar([200, '{"bem":"vindo"}']); await ate(() => fins > 2, 'insistir no fim'); assert.equal(fs.existsSync(c.p('computador/trabalho.json')), true); c.rede.mudar('ok'); await pronto(c, id); assert.equal(c.comandos().length, 4); assert.ok(!/<html>|Basic|\{/.test(c.pc.texto));
});

// ---- the program is killed ----
test('morto na edição e aberto de novo: o que ele tinha aberto morre, e o mesmo pedido roda uma vez só por vez', { timeout: 60_000 }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar), a = await c.comecou(3); await c.matar(); c.programa(); const b = await c.comecou(4); assert.deepEqual(b.vivos, []); assert.equal(vivo(a.pid) || vivo(a.neto), false); assert.deepEqual([b.args.includes('--resume'), b.final], [true, false]);
  c.soltar(); await pronto(c, id); assert.equal(c.comandos().length, 5); inteira(c, id, c.g); assert.ok(!/código/.test(c.pc.texto), 'não pede pra ligar de novo');
});
test('o programa e quem cuida da edição mortos juntos: ao abrir, o agente que sobrou morre antes de outro começar', { timeout: 60_000, skip: process.platform === 'win32' }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar), a = await c.comecou(3), j = JSON.parse(fs.readFileSync(c.p('computador/trabalho.json'))).trabalho.id, familia = daEdicao(await listarDaqui(), j), filho = familia.find(p => /ajudante-filho/.test(p.linha) && !familia.some(q => q.pid === p.pai)).pid;
  c.pc.kill('SIGSTOP'); process.kill(filho, 'SIGKILL'); await c.matar(); await dormir(200); assert.ok(vivo(a.pid) && vivo(a.neto), 'sobraram'); c.programa(); const b = await c.comecou(4); assert.deepEqual(b.vivos, []); c.soltar(); await pronto(c, id);
});
test('morto no meio do envio, e no meio da prévia', { timeout: 60_000 }, async t => {
  const c = await cenario(t, { mp4: randomBytes(20 * MB) }), corte = new Promise(r => { c.rede.cortou = r; }), id = await c.exportar(() => { c.rede.subiu = 0; c.rede.cortar = 10 * MB; }); await corte; await c.matar(); c.rede.mudar('ok'); c.programa(); await pronto(c, id); assert.equal(c.comandos().length, 4, 'já estava feito: só envia');
  assert.ok(c.rede.subiu < 25 * MB); await c.le(/Fazendo o vídeo final: "Minha aula" \(falta enviar\)/); c.segurar(); c.gravar('Outra.mp4'); const outro = await c.criar('Outra.mp4'); await c.comecou(4); c.soltar(); await c.chegou('escolhas-edicao', outro); await c.post(`/api/videos/${outro}/painel`); await c.comecou(5); c.segurar();
  const p = await c.comecou(2, 'hyperframes'); await c.matar(); await ate(() => !vivo(p.pid), 'a prévia morrer junto'); c.programa(); await c.comecou(3, 'hyperframes'); c.soltar(); await c.chegou('aprovacao-video', outro); assert.ok((await c.video(outro)).previaEm);
});
test('morto entre pegar o trabalho e mexer na gravação, e antes de saber que o fim valeu', { timeout: 60_000 }, async t => {
  const c = await cenario(t); await c.ligar(); const g = c.gravar(); c.segurar(); const id = await c.criar(); await c.comecou(1); await c.matar(); const reg = JSON.parse(fs.readFileSync(c.p('computador/trabalho.json')));
  fs.renameSync(path.join(c.doComputador(id), 'bruto.mov'), g.arquivo); c.programa(); await c.comecou(2); inteira(c, id, g); c.soltar(); await c.chegou('escolhas-edicao', id); await c.matar(); escrever(c.p('computador/trabalho.json'), JSON.stringify({ ...reg, fase: 'rodando' })); c.programa(); await c.le(/já acabou/); assert.equal(c.diario().length, 2); assert.equal(fs.existsSync(c.p('computador/trabalho.json')), false);
});

test('morto enquanto um arquivo desce: termina de baixar, e só então edita', { timeout: 60_000 }, async t => {
  const c = await cenario(t); await c.ligar(); c.gravar(); const id = await c.criar(); await c.chegou('escolhas-edicao', id); const clipe = randomBytes(5 * MB), corte = new Promise(r => { c.rede.cortou = r; }); escrever(path.join(c.pasta(id), 'broll/a.mp4'), clipe); c.rede.cortarDescida = 2 * MB; await c.post(`/api/videos/${id}/painel`); await corte; await c.matar();
  const outro = randomBytes(5 * MB); fs.writeFileSync(path.join(c.pasta(id), 'broll/a.mp4'), outro); c.rede.mudar('ok'); c.programa(); await c.chegou('aprovacao-video', id); assert.ok(fs.readFileSync(path.join(c.doComputador(id), 'broll/a.mp4')).equals(outro), 'o de agora, e não metade de cada'); assert.deepEqual(c.comandos(), ['claude', 'claude', 'previa']); c.semDois();
});

// ---- the Oficina goes down ----
test('a Oficina reinicia na edição, no envio e na prévia: o vídeo segue', { timeout: 90_000 }, async t => {
  const c = await cenario(t, { mp4: randomBytes(20 * MB) }), id = await c.exportar(async () => { c.segurar(); }); await c.comecou(3); await c.derrubarOficina(); await dormir(300); await c.oficina(); assert.equal((await c.video(id)).erro, null); assert.equal(c.comandos().length, 4);
  const corte = new Promise(r => { c.rede.cortou = r; }); c.rede.subiu = 0; c.rede.cortar = 9 * MB; c.soltar(); await corte; await c.derrubarOficina(); c.rede.mudar('ok'); await dormir(300); await c.oficina(); await pronto(c, id); assert.equal(c.comandos().length, 4); assert.ok(c.rede.subiu < 25 * MB, `${c.rede.subiu}`);
  await c.post(`/api/videos/${id}/editar-de-novo`, { modo: 'ajuste', texto: 'letra menor' }); await c.comecou(4); c.segurar(); const p = await c.comecou(2, 'hyperframes'); await c.derrubarOficina(); await dormir(300); await c.oficina(); assert.ok(vivo(p.pid)); c.soltar(); await c.chegou('aprovacao-video', id); assert.ok((await c.video(id)).previaEm); assert.equal(c.comandos().length, 6);
});

// ---- she decides something meanwhile ----
test('cancelar no meio: a edição para inteira antes de outra começar, no mesmo vídeo', { timeout: 60_000 }, async t => {
  const c = await cenario(t); await c.ligar(); const g = c.gravar(); c.segurar(); const id = await c.criar(), a = await c.comecou(1); await c.evento(id, { tipo: 'cancelou-edicao' }); await c.evento(id, { tipo: 'voltar-pra-edicao' }); const b = await c.comecou(2); assert.deepEqual(b.vivos, []); assert.equal(vivo(a.pid) || vivo(a.neto), false);
  await c.le(/Parei este vídeo/); c.soltar(); await c.chegou('escolhas-edicao', id); inteira(c, id, g); assert.equal(c.diario().length, 2);
});
for (const [nome, fazer] of [
  ['cancelar', async (c, id) => { await c.evento(id, { tipo: 'cancelou-edicao' }); }],
  ['cancelar e voltar', async (c, id) => { await c.evento(id, { tipo: 'cancelou-edicao' }); await c.evento(id, { tipo: 'voltar-pra-edicao' }); }],
]) test(`${nome} com o computador sem internet, no meio da edição`, { timeout: 60_000 }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar); await c.comecou(3); c.rede.mudar('fora'); await fazer(c, id); await dormir(300); c.rede.mudar('ok'); await c.le(/Parei este vídeo/); await ate(() => !vivo(c.diario()[3].pid), 'parar'); c.soltar();
  if (nome !== 'cancelar') await pronto(c, id); else { await dormir(500); assert.equal((await c.video(id)).etapa, 'cancelado'); assert.equal(fs.existsSync(c.finalNaOficina(id)), false); } inteira(c, id, c.g); c.semDois();
});
test('ajuste e "Editar de novo" pedidos com a prévia esperando o computador', { timeout: 60_000 }, async t => {
  const c = await cenario(t); await c.ligar(); const g = c.gravar(), id = await c.criar(); await c.chegou('escolhas-edicao', id); escrever(path.join(c.doComputador(id), 'broll/meu.mp4'), 'clipe'); await c.post(`/api/videos/${id}/painel`); await c.comecou(2); c.segurar(); const p = await c.comecou(1, 'hyperframes'); c.rede.mudar('fora'); await c.le(/Sem conexão/);
  c.passarTempo(90_000); await ate(async () => (await c.video(id)).previaParada, 'a prévia esperar'); assert.equal((await c.evento(id, { tipo: 'revisar', texto: 'mais rápido' })).status, 200); c.rede.mudar('ok'); const r = await c.comecou(3); assert.equal(vivo(p.pid), false, 'a prévia velha parou antes'); assert.match(r.args.join(' '), /--resume/); c.soltar(); await c.chegou('aprovacao-video', id);
  const nova = await c.post(`/api/videos/${id}/editar-de-novo`, { modo: 'refazer' }); assert.equal(nova.status, 200, nova.corpo.erro); await c.chegou('escolhas-edicao', nova.corpo.id); inteira(c, nova.corpo.id, g); inteira(c, id, g);
  assert.equal(fs.statSync(path.join(c.doComputador(id), 'bruto.mov')).ino, fs.statSync(path.join(c.doComputador(nova.corpo.id), 'bruto.mov')).ino, 'sem copiar a gravação'); assert.equal(fs.readFileSync(path.join(c.doComputador(nova.corpo.id), 'broll/meu.mp4'), 'utf8'), 'clipe'); assert.equal(fs.existsSync(path.join(c.doComputador(nova.corpo.id), 'edit/plano.md')), false); c.semDois();
});
test('"Editar de novo" num vídeo pronto: o MP4 de antes sai do caminho antes de exportar, e nunca passa pelo novo', { timeout: 60_000 }, async t => {
  const c = await cenario(t), id = await c.exportar(); await pronto(c, id); assert.ok(fs.existsSync(path.join(c.doComputador(id), 'edit/final.mp4'))); const r = await c.post(`/api/videos/${id}/editar-de-novo`, { modo: 'ajuste', texto: 'letra menor' }); assert.equal(r.status, 200, r.corpo.erro); await c.chegou('aprovacao-video', id);
  fs.writeFileSync(c.p('final.mp4'), c.mp4 = randomBytes(200_000)); await c.evento(id, { tipo: 'aprovou' }); await pronto(c, id); assert.equal(c.diario().at(-1).final, false, 'quando a exportação começa, o velho já não está');
});

test('cancelar com o envio cortado no meio: o MP4 não aparece na Oficina, e o vídeo que volta exporta de novo', { timeout: 60_000 }, async t => {
  const c = await cenario(t, { mp4: randomBytes(12 * MB) }), corte = new Promise(r => { c.rede.cortou = r; }), id = await c.exportar(() => { c.rede.subiu = 0; c.rede.cortar = 6 * MB; }); await corte; await c.evento(id, { tipo: 'cancelou-edicao' }); c.rede.mudar('ok'); await c.le(/Parei este vídeo/); assert.equal(fs.existsSync(c.finalNaOficina(id)), false); assert.equal(fs.existsSync(c.p('computador/trabalho.json')), false);
  await c.evento(id, { tipo: 'voltar-pra-edicao' }); await pronto(c, id); assert.equal(c.diario().at(-1).final, false); assert.equal(c.comandos().length, 5);
});

// ---- the computer ----
test('o computador dorme mais que a posse: acorda e entrega, e o que falhou por causa do sono roda de novo', { timeout: 60_000, skip: process.platform === 'win32' }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar), a = await c.comecou(3); c.pc.kill('SIGSTOP'); c.passarTempo(2 * 3600_000); await ate(async () => (await c.video(id)).esperandoComputador, 'a Oficina dizer que espera'); assert.equal((await c.video(id)).erro, null);
  c.marcar('falha', 'O Claude demorou mais de 3600 s.'); c.pc.kill('SIGCONT'); await dormir(1200); c.soltar(); await c.le(/dormiu no meio da edição. Continuando/); await pronto(c, id); assert.equal(c.comandos().length, 5); assert.equal(vivo(a.pid), false);
});
test('dormiu, e outro computador pegou o trabalho: este larga, e só entrega quem está com ele', { timeout: 60_000, skip: process.platform === 'win32' }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar), a = await c.comecou(3); c.pc.kill('SIGSTOP'); c.passarTempo(2 * 3600_000); const { ComputadorFalso } = await import('./fixtures/computador-falso.mjs'), outro = new ComputadorFalso({ url: `http://127.0.0.1:${c.rede.alvo}`, credencial: JSON.parse(fs.readFileSync(c.p('computador/computador.json'))).credencial, mp4: c.mp4 });
  const { corpo: j } = await ate(async () => { const r = await outro.trabalho(1); return r.status === 200 && r; }, 'o outro pegar'); c.pc.kill('SIGCONT'); await c.le(/Parei este vídeo/); assert.equal(vivo(a.pid) || vivo(a.neto), false); await outro.fazer(j); c.soltar(); await pronto(c, id); assert.equal(c.comandos().length, 4);
});
test('erro de verdade não roda de novo: chega na Oficina como veio, e o Terminal diz a saída', { timeout: 60_000 }, async t => {
  const c = await cenario(t); await c.ligar(); c.gravar(); c.marcar('falha', 'Claude AI usage limit reached|1790000000'); const id = await c.criar(); await ate(async () => (await c.video(id)).erro, 'o erro chegar'); assert.match((await c.video(id)).erro.mensagem, /limite de uso do seu plano do Claude/); await c.le(/Não deu certo: O limite de uso/); assert.equal(c.diario().length, 1); assert.equal(fs.existsSync(c.p('computador/trabalho.json')), false);
  await c.evento(id, { tipo: 'tentar-de-novo' }); await c.chegou('escolhas-edicao', id);
});
test('disco cheio: sem guardar o trabalho nada começa, ela fica sabendo, e começa sozinho quando cabe; e a edição feita não se perde', { timeout: 60_000 }, async t => {
  const c = await cenario(t); await c.ligar(); const g = c.gravar(); await ate(async () => (await c.estado()).computador.gravacoes.length, 'a gravação'); c.marcar('cheio', 'trabalho.json'); const id = await c.criar(); await c.le(/disco do seu computador está cheio, e este vídeo não começa assim/); await dormir(1200);
  assert.equal(c.diario().length, 0, 'nada roda sem estar no disco'); assert.ok(fs.readFileSync(g.arquivo).equals(g.conteudo), 'a gravação nem saiu da pasta'); let v = await c.video(id); assert.equal(v.erro, null); assert.match(v.andamento.mensagem, /disco do seu computador está cheio/); assert.equal(c.pc.texto.match(/não começa assim/g).length, 1); c.desmarcar('cheio'); await c.ateAprovar(id);
  c.marcar('cheio', 'trabalho.json'); await c.evento(id, { tipo: 'aprovou' }); await ate(() => c.pc.texto.match(/não começa assim/g).length === 2, 'dizer de novo'); await c.evento(id, { tipo: 'cancelou-edicao' }); await c.le(/Parei este vídeo/); assert.equal(c.comandos().length, 3); c.desmarcar('cheio'); c.segurar(); await c.evento(id, { tipo: 'voltar-pra-edicao' });
  await c.comecou(3); c.marcar('cheio'); c.rede.mudar('fora'); c.soltar(); await dormir(900); c.desmarcar('cheio'); await ate(() => JSON.parse(fs.readFileSync(c.p('computador/trabalho.json'))).fase === 'enviando', 'guardar quando coube'); c.rede.mudar('ok'); await pronto(c, id); assert.equal(c.comandos().length, 4);
});
test('a pasta de gravações: a dela no config.json, a do ambiente por cima, e a de um disco que não está ligado', { timeout: 60_000 }, async t => {
  const c = await cenario(t), onde = g => escrever(c.p('computador/config.json'), JSON.stringify({ gravacoes: g })); fs.mkdirSync(c.p('outra')); onde(c.p('outra/Videos')); c.ondeGrava = c.p('outra/Videos'); await c.ligar(); assert.ok(c.pc.texto.includes(c.ondeGrava)); const g = c.gravar(), id = await c.criar(); await c.chegou('escolhas-edicao', id); inteira(c, id, g); assert.equal(fs.existsSync(c.p('casa/Oficina de Conteudo')), false);
  await c.matar(); onde('~/Filmes da Ana'); fs.mkdirSync(c.p('casa'), { recursive: true }); c.programa(); await c.le(/casa\/Filmes da Ana/); c.ondeGrava = c.p('casa/Filmes da Ana'); await ate(() => fs.existsSync(c.ondeGrava), 'criar a pasta');
  await c.matar(); c.ambiente = { OFC_AJUDANTE_GRAVACOES: c.p('hd/videos') }; c.programa(); await c.le(/Não achei a pasta de gravações:\n .*hd\/videos\nSe ela fica em outro disco, ligue ele/); assert.equal(fs.existsSync(c.p('hd')), false, 'não inventa a pasta de um disco desligado'); c.ondeGrava = c.p('hd/videos'); c.gravar('Do HD.mp4'); await c.criar('Do HD.mp4'); await c.comecou(2);
});
test('uma segunda janela do programa: diz que já está aberto e sai; depois da primeira morta, a pasta fica livre', { timeout: 60_000 }, async t => {
  const c = await cenario(t); await c.ligar(); const primeira = c.pc, segunda = c.programa(); assert.equal(await segunda.saiu, 0); assert.match(segunda.texto, /já está aberta em outra janela/); assert.equal(primeira.exitCode, null); primeira.kill('SIGKILL'); await primeira.saiu; c.programa(); await c.le(/Esperando um vídeo/);
});
test('Ctrl+C no meio: fecha a edição inteira, e ao abrir continua', { timeout: 60_000 }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar), a = await c.comecou(3); c.pc.kill('SIGINT'); assert.equal(await c.pc.saiu, 0); assert.match(c.pc.texto, /O vídeo continua de onde parou quando você abrir de novo/); assert.equal(vivo(a.pid) || vivo(a.neto), false); assert.equal((await c.video(id)).erro, null); c.soltar(); c.programa(); await pronto(c, id);
});

// ---- the login ----
test('desligado na Oficina no meio da edição: para, pede outro código e continua o mesmo trabalho', { timeout: 60_000 }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar), a = await c.comecou(3); await c.post('/api/computador/desligar'); await c.le(/foi desligado da Oficina. O vídeo que estava aqui continua guardado/); assert.equal(vivo(a.pid) || vivo(a.neto), false); assert.equal(JSON.parse(fs.readFileSync(c.p('computador/computador.json'))).credencial, null);
  const antes = c.pc.texto.length; await ate(() => /aperte Enter pra usar/.test(c.pc.texto), 'perguntar'); c.digita(''); await ate(() => /Agora o código/.test(c.pc.texto.slice(antes - 400)) && c.pc.texto.lastIndexOf('Agora o código') > c.pc.texto.lastIndexOf('desligado'), 'o código'); c.digita((await c.post('/api/computador/codigo')).corpo.codigo.toLowerCase()); c.soltar(); await pronto(c, id); assert.equal(c.comandos().length, 5);
});
test('código certo logo depois de um palpite errado: espera a vez sozinho', { timeout: 30_000 }, async t => {
  const c = await cenario(t); c.programa(); await c.le(/endereço da sua Oficina/); c.digita(`127.0.0.1:${c.rede.porta}`); await c.le(/Agora o código/); const { codigo } = (await c.post('/api/computador/codigo')).corpo; await c.post('/api/computador/ligar', { codigo: 'AAAAAAAA' }); c.digita(codigo); await c.le(/Pronto!/); assert.ok(c.rede.pedidos.filter(p => p.endsWith('/ligar')).length > 1);
});
test('ligar: endereço errado, sem segurança, de outro site, código errado e versão diferente dizem o que fazer', { timeout: 60_000 }, async t => {
  const c = await cenario(t), vazia = await portaLivre(); c.programa(); await c.le(/endereço da sua Oficina/); c.digita('http://oficina.exemplo.com'); await c.le(/não é seguro. Use com https no começo: https:\/\/oficina.exemplo.com/); assert.equal(c.rede.pedidos.length, 0);
  const tentar = async (endereco, codigo, frase) => { const n = c.pc.texto.length; await ate(() => c.pc.texto.trimEnd().endsWith('>'), 'perguntar'); c.digita(endereco); await ate(() => /Agora o código/.test(c.pc.texto.slice(n)), 'o código'); c.digita(codigo); await ate(() => frase.test(c.pc.texto.slice(n)), `${frase} em ${c.pc.texto.slice(n)}`); await ate(() => c.pc.texto.trimEnd().endsWith('>') || c.pc.exitCode !== null, 'a volta'); };
  await tentar(`localhost:${vazia}`, 'AAAAAAAA', /Não consegui falar com localhost/); const aqui = `localhost:${c.rede.porta}`; c.rede.mudar([401, '<html>senha</html>']); await tentar(aqui, 'AAAAAAAA', /não foi a Oficina/); c.rede.mudar([502, 'x']); await tentar('', 'AAAAAAAA', /a Oficina não respondeu/); c.rede.mudar([404, 'x']); await tentar('', 'AAAAAAAA', /não achei a Oficina com a edição no computador/);
  c.rede.mudar([507, '{"codigo":"espaco","erro":"cheio"}']); await tentar('', 'AAAAAAAA', /disco do servidor da Oficina está cheio/); c.rede.mudar('ok'); await tentar('', 'AAAAAAAA', /Esse código não vale/);
  c.rede.mudar([409, '{"codigo":"versao","erro":"x","atualizar":"computador","versao":"9.0.0"}']); await tentar('', 'AAAAAAAA', /A Oficina está na versão 9.0.0, e este computador na .* rode o instalador/); assert.equal(await c.pc.saiu, 0); c.rede.mudar('ok'); c.programa(); await c.le(new RegExp(`Enter pra usar http://${aqui}`)); c.digita(''); await c.le(/Agora o código/); c.digita((await c.post('/api/computador/codigo')).corpo.codigo); await c.le(/Pronto!/);
});
test('a Oficina foi atualizada no meio: o que está pronto espera, e sobe quando as versões batem', { timeout: 60_000 }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar); await c.comecou(3); c.rede.mudar([409, '{"codigo":"versao","erro":"x","atualizar":"computador","versao":"9.0.0"}']); await c.le(/Deixe a edição de agora terminar/); c.soltar(); await ate(() => JSON.parse(fs.readFileSync(c.p('computador/trabalho.json'))).fase === 'enviando', 'terminar'); await dormir(300); await c.matar(); c.programa(); await c.le(/rode o instalador/); c.rede.mudar('ok'); await pronto(c, id); assert.equal(c.comandos().length, 4);
});
test('sem uma ferramenta: diz qual, e nem pergunta o endereço', { timeout: 30_000 }, async t => { const c = await cenario(t); fs.rmSync(c.p('maquina/earshot'), { recursive: true }); c.programa(); assert.equal(await c.pc.saiu, 0); assert.match(c.pc.texto, /instalador da Máquina.*\n.*\n {2}node --disable-warning=ExperimentalWarning ajudante.mjs/); assert.ok(!/endereço/.test(c.pc.texto)); });

test('a Oficina sem espaço no disco dela, e depois com a edição no computador desligada: o MP4 espera aqui e sobe sozinho', { timeout: 60_000 }, async t => {
  const c = await cenario(t), id = await c.exportar(() => { c.rede.so = r => r.method === 'PUT'; c.rede.mudar([507, '{"codigo":"espaco","erro":"A Oficina está quase sem espaço no disco."}']); }); await c.le(/disco do servidor da Oficina está cheio. Libere espaço lá. O que ficou pronto está guardado aqui/); const n = c.rede.pedidos.length; await ate(() => c.rede.pedidos.slice(n).some(p => p.endsWith('/andamento')), 'dar notícia enquanto espera');
  assert.equal((await c.video(id)).erro, null); await c.derrubarOficina(); fs.writeFileSync(c.p('oficina/config.json'), '{}'); c.rede.so = null; c.rede.mudar('ok'); await c.oficina(); await c.le(/A edição no computador está desligada na Oficina/); assert.equal(fs.existsSync(c.p('computador/trabalho.json')), true); await c.derrubarOficina(); fs.writeFileSync(c.p('oficina/config.json'), JSON.stringify({ edicao: 'no-computador' })); await c.oficina(); await pronto(c, id); assert.equal(c.comandos().length, 4);
});
test('fechada por fora, ou parada porque a internet caiu: roda de novo; a mesma falha com internet é erro', { timeout: 60_000, skip: process.platform === 'win32' }, async t => {
  const c = await cenario(t), id = await c.exportar(c.segurar); await c.comecou(3); const j = JSON.parse(fs.readFileSync(c.p('computador/trabalho.json'))).trabalho.id, f = daEdicao(await listarDaqui(), j); process.kill(f.find(p => /ajudante-filho/.test(p.linha) && !f.some(q => q.pid === p.pai)).pid, 'SIGKILL'); await c.le(/A edição fechou no meio. Continuando/); await c.comecou(4);
  c.marcar('falha', 'API Error: Unable to connect to API (ConnectionRefused)'); c.rede.mudar('fora'); await c.le(/Sem conexão/); c.soltar(); await c.le(/A internet caiu no meio da edição/); await dormir(300); assert.equal(c.comandos().length, 5, 'espera a internet'); c.rede.mudar('ok'); await pronto(c, id); assert.equal(c.comandos().length, 6);
  c.marcar('falha', 'API Error: Unable to connect to API (ConnectionRefused)'); c.gravar('Outra.mp4'); const outro = await c.criar('Outra.mp4'); await ate(async () => (await c.video(outro)).erro, 'o erro'); assert.equal(c.diario().length, 7);
});

// ---- the parts ----
test('de outro disco: copia, confere o tamanho, e só então apaga a que estava na pasta', async t => {
  const raiz = pastaNova(t), videos = path.join(raiz, 'videos'), pasta = path.join(raiz, 'g'), origem = path.join(pasta, 'V.mov'); fs.mkdirSync(videos); escrever(origem, 'abcdef'); const gravacoes = new Gravacoes(pasta), [{ id }] = gravacoes.varrer(), renomear = fs.renameSync, copiar = fs.promises.copyFile; let metade = true, aindaLa = null;
  t.mock.method(fs, 'renameSync', (de, para) => { if (de === origem) throw Object.assign(new Error('x'), { code: 'EXDEV' }); aindaLa = fs.existsSync(origem); return renomear(de, para); }); t.mock.method(fs.promises, 'copyFile', async (de, para, m) => { await copiar(de, para, m); if (metade) fs.truncateSync(para, 3); });
  const por = () => porGravacao({ videos, gravacoes, trabalho: { ...TRABALHO, ficha: { id: 'v' }, gravacao: { ...TRABALHO.gravacao, id } } }); await assert.rejects(por(), /não foi copiada inteira/); assert.equal(fs.readFileSync(origem, 'utf8'), 'abcdef'); assert.equal(fs.existsSync(path.join(videos, 'v/bruto.mov')), false); assert.deepEqual(fs.readdirSync(path.join(videos, 'v')), ['.gravacao.json']);
  metade = false; await por(); assert.equal(aindaLa, true); assert.equal(fs.existsSync(origem), false); assert.equal(fs.readFileSync(path.join(videos, 'v/bruto.mov'), 'utf8'), 'abcdef');
});
test('npm run ajudante é o mesmo comando, e o npm não vai na internet por conta própria', () => { const raiz = path.join(import.meta.dirname, '..'); assert.equal(JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'))).scripts.ajudante, 'node --disable-warning=ExperimentalWarning ajudante.mjs'); assert.match(fs.readFileSync(path.join(raiz, '.npmrc'), 'utf8'), /^update-notifier=false$/m); });
test('lerEndereco: com ou sem https, com barra no fim; http só neste computador', () => {
  for (const [dito, vale] of [['oficina.exemplo.com', 'https://oficina.exemplo.com'], [' https://oficina.exemplo.com/ ', 'https://oficina.exemplo.com'], ['HTTPS://Oficina.Exemplo.com/#sala', 'https://oficina.exemplo.com'], ['https://ana:senha@x.com:8443/a?b=1', 'https://x.com:8443'], ['localhost:4540', 'http://localhost:4540'], ['http://127.0.0.1:4540/', 'http://127.0.0.1:4540'], ['https://localhost', 'https://localhost']]) assert.deepEqual(lerEndereco(dito), { endereco: vale }, dito);
  for (const ruim of ['http://oficina.exemplo.com', 'http://192.168.0.5:4540', 'http://localhost.exemplo.com', 'http://127.0.0.1.exemplo.com', 'ftp://x.com', 'file:///etc/passwd', '', 'a b c']) assert.ok(lerEndereco(ruim).erro, ruim); assert.equal(lerEndereco('localhost.exemplo.com').endereco, 'https://localhost.exemplo.com');
});
const TRABALHO = { id: '00000000-0000-0000-0000-000000000001', tipo: 'edicao', comando: 'REVISAR: a\nb', sessao: null, ficha: { id: '2026-12-26-v', tema: 'V' }, gravacao: { id: 'g1', nome: 'V.mov', tamanho: 3, arquivo: 'bruto.mov', de: null }, desce: [], exige: [], aceita: ['plano.md'], recebidos: {} };
test('o que vem de fora: só os comandos, as pastas e os nomes da lista', () => {
  assert.ok(conferirTrabalho(TRABALHO)); assert.ok(conferirTrabalho({ ...TRABALHO, tipo: 'previa', comando: null }));
  for (const muda of [{ id: '../x' }, { ficha: { id: '../../x' } }, { ficha: { id: 'a/b' } }, { comando: 'CRIAR_ESTILO' }, { comando: 'EXPORTARX' }, { comando: null }, { tipo: 'x' }, { gravacao: null }, { gravacao: { ...TRABALHO.gravacao, arquivo: '../bruto.mov' } }, { gravacao: { ...TRABALHO.gravacao, arquivo: 'bruto.sh' } }, { gravacao: { ...TRABALHO.gravacao, de: '..' } }, { aceita: ['../../.ssh/id_rsa'] }, { exige: ['bruto.mov'] }]) assert.ok(!conferirTrabalho({ ...TRABALHO, ...muda }), JSON.stringify(muda)); assert.ok(!conferirTrabalho(null));
  const onde = caminho => ondePor({ caminho, pasta: '/v', maquinaDir: '/m' }), j = path.join;
  assert.deepEqual(['roteiro.md', 'edit/escolhas.json', 'edit/plano-do-estilo.md', 'imagens/Foto 1.png', 'broll/a.mp4', 'estilos-visuais/neon.md'].map(onde), [j('/v/roteiro.md'), j('/v/edit/escolhas.json'), j('/v/edit/plano-do-estilo.md'), j('/v/imagens/Foto 1.png'), j('/v/broll/a.mp4'), j('/m/estilos-visuais/neon.md')]);
  for (const ruim of ['../x', 'imagens/../x', 'imagens/..', 'imagens/a/b', 'imagens\\a', 'imagens/a\\..\\b', '/etc/passwd', 'C:\\x', 'broll/.escondido', 'broll/', 'broll/a:b', 'broll/a. ', 'edit/estado.json', 'edit/projeto/index.html', 'bruto.mov', 'estilos-visuais/../a.md', 'estilos-visuais/A.md', 'estilos-visuais/a.sh', '']) assert.equal(onde(ruim), null, ruim);
});
test('gravacoes: só a que parou de crescer, sempre com o mesmo id; e só vídeo', async t => {
  const p = pastaNova(t), g = new Gravacoes(p); escrever(path.join(p, 'a.MOV'), 'aaa'); for (const n of ['b.txt', '.c.mp4', 'd.mp4.crdownload', 'vazio.mp4']) escrever(path.join(p, n), n === 'vazio.mp4' ? '' : 'x'); fs.mkdirSync(path.join(p, 'pasta.mp4'));
  assert.deepEqual(g.olhar(), []); const [um] = g.olhar(); assert.equal(um.nome, 'a.MOV'); fs.appendFileSync(path.join(p, 'a.MOV'), 'mais'); assert.deepEqual(g.olhar(), []); const [dois] = g.olhar(); assert.notEqual(dois.id, um.id); assert.deepEqual(new Gravacoes(p).varrer().map(x => x.id), [dois.id]); assert.equal(g.achar(dois.id), path.join(p, 'a.MOV')); assert.equal(g.achar(um.id), null);
  assert.deepEqual(await g.lista(), [{ id: dois.id, nome: 'a.MOV', tamanho: 7, duracao: null }]);
});
test('a gravação de cada vídeo: da pasta, de outro vídeo, de outro disco, e nunca a errada', async t => {
  const raiz = pastaNova(t), videos = path.join(raiz, 'videos'), pasta = path.join(raiz, 'gravacoes'), em = (id, n = 'bruto.mov') => path.join(videos, id, n), ler = p => fs.readFileSync(p, 'utf8'); fs.mkdirSync(videos); escrever(path.join(pasta, 'V.mov'), 'abc'); const gravacoes = new Gravacoes(pasta), [{ id }] = gravacoes.varrer();
  const por = (ficha, mais = {}) => porGravacao({ videos, gravacoes, trabalho: { ...TRABALHO, ficha: { id: ficha }, gravacao: { ...TRABALHO.gravacao, id, ...mais } } });
  const renomear = fs.renameSync; t.mock.method(fs, 'renameSync', (de, para) => { if (de === path.join(pasta, 'V.mov')) throw Object.assign(new Error('x'), { code: 'EXDEV' }); return renomear(de, para); }); await por('um'); t.mock.restoreAll(); assert.equal(ler(em('um')), 'abc'); assert.deepEqual(fs.readdirSync(pasta), []); assert.deepEqual(fs.readdirSync(path.join(videos, 'um')).sort(), ['.gravacao.json', 'bruto.mov']);
  await por('um'); await por('dois'); assert.equal(fs.statSync(em('dois')).ino, fs.statSync(em('um')).ino, 'a mesma gravação em outro vídeo'); escrever(em('um', 'edit/plano.md'), 'x'); escrever(em('um', 'broll/c.mp4'), 'c'); await por('tres', { de: 'um' }); assert.equal(ler(em('tres')), 'abc'); assert.equal(ler(em('tres', 'broll/c.mp4')), 'c'); assert.equal(fs.existsSync(em('tres', 'edit')), false);
  await assert.rejects(por('quatro', { id: 'outra' }), /Não achei a gravação deste vídeo neste computador/); escrever(path.join(pasta, 'N.mov'), 'nova'); const [n] = gravacoes.varrer(); await por('um', { id: n.id }); assert.equal(ler(em('um')), 'nova', 'o nome é de outro vídeo'); assert.equal(ler(em('um-antes-1')), 'abc', 'e o de antes está guardado');
});
test('o que desce: só o que mudou, some o que saiu da lista, e nada pela metade', async t => {
  const raiz = pastaNova(t), pasta = path.join(raiz, 'v'), maquinaDir = path.join(raiz, 'm'), la = { aaaaaaaa: 'plano', bbbbbbbb: 'foto', cccccccc: 'visual' }, desceu = []; escrever(path.join(pasta, 'imagens/dela.png'), 'dela'); escrever(path.join(maquinaDir, 'estilos-visuais/neon.md'), 'o dela');
  const item = (nome, caminho, marca = '1') => ({ nome, caminho, marca, tamanho: la[nome].length }), baixar = async (nome, parcial) => { desceu.push(nome); fs.writeFileSync(parcial, la[nome]); }, trazer = desce => baixarTudo({ pasta, maquinaDir, guardados: path.join(raiz, 'antes'), desce, baixar }), ler = (...p) => fs.readFileSync(path.join(...p), 'utf8');
  const tudo = [item('aaaaaaaa', 'edit/plano-do-estilo.md'), item('bbbbbbbb', 'imagens/foto.png'), item('cccccccc', 'estilos-visuais/neon.md')]; await trazer(tudo); assert.equal(ler(pasta, 'edit/plano-do-estilo.md'), 'plano'); assert.equal(ler(maquinaDir, 'estilos-visuais/neon.md'), 'visual'); assert.deepEqual(fs.readdirSync(path.join(raiz, 'antes')).map(n => ler(raiz, 'antes', n)), ['o dela']);
  desceu.length = 0; await trazer(tudo); assert.deepEqual(desceu, []); fs.writeFileSync(path.join(pasta, 'imagens/foto.png'), 'mexida'); la.aaaaaaaa = 'plan2'; await trazer([item('aaaaaaaa', 'edit/plano-do-estilo.md', '2'), ...tudo.slice(1)]); assert.deepEqual(desceu, ['aaaaaaaa', 'bbbbbbbb']); assert.equal(ler(pasta, 'imagens/foto.png'), 'foto');
  await trazer([]); assert.deepEqual([fs.existsSync(path.join(pasta, 'edit/plano-do-estilo.md')), fs.existsSync(path.join(pasta, 'imagens/foto.png')), fs.existsSync(path.join(maquinaDir, 'estilos-visuais/neon.md')), ler(pasta, 'imagens/dela.png')], [false, false, true, 'dela']);
  await assert.rejects(trazer([{ ...tudo[0], tamanho: 99 }]), ListaVelha); assert.equal(fs.existsSync(path.join(pasta, 'edit/plano-do-estilo.md')), false); await assert.rejects(trazer([{ ...tudo[0], caminho: '../fora' }]), /não conhece/);
  if (process.platform !== 'win32') { fs.mkdirSync(path.join(raiz, 'fora')); fs.symlinkSync(path.join(raiz, 'fora'), path.join(pasta, 'broll')); await assert.rejects(trazer([item('bbbbbbbb', 'broll/a.mp4')]), /não conhece/); assert.deepEqual(fs.readdirSync(path.join(raiz, 'fora')), []); }
});
test('o que sobe: nem vazio, nem o que não está na pasta do vídeo', { skip: process.platform === 'win32' }, t => {
  const p = pastaNova(t), edit = path.join(p, 'edit'); escrever(path.join(edit, 'plano.md'), 'x'); escrever(path.join(edit, 'cores.json')); fs.symlinkSync('/etc/hosts', path.join(edit, 'relatorio.md')); escrever(path.join(edit, 'work/a/transcript.json'), '[{"text":"oi"}]'); escrever(path.join(edit, 'work/b/transcript.json'), '[{"text":"a fala inteira daqui"}]');
  assert.deepEqual(['plano.md', 'cores.json', 'relatorio.md', 'final.mp4', 'transcript.json'].map(n => praEnviar(p, n)), [path.join(edit, 'plano.md'), null, null, null, path.join(edit, 'work/b/transcript.json')]);
});
test('os programas de uma edição: pela marca, por quem abriu, e do jeito do Windows', async () => {
  const id = TRABALHO.id, lista = lerPs(`  1 0 /sbin/launchd\n 10 1 node ajudante-filho.mjs ${id}\n 11 10 claude -p\n 12 11 (bash) <defunct>\n 13 11 bash -c x\n 14 13 ffmpeg\n 20 1 node render ${MARCA}=${id}\n 30 1 claude ${MARCA}=outro\n 31 30 ffmpeg\n`);
  assert.deepEqual(daEdicao(lista, id).map(p => p.pid), [10, 11, 13, 14, 20]); assert.deepEqual(daEdicao(lista, 'nenhum'), []); assert.deepEqual(lerCim('{"ProcessId":4,"ParentProcessId":0,"CommandLine":null}'), [{ pid: 4, pai: 0, linha: '' }]); await acabarCom('00000000-0000-0000-0000-00000000ffff');
});
test('a Tela: a linha do andamento é uma só, e nada de fora mexe no Terminal', () => {
  const feita = tty => { const s = { isTTY: tty, columns: 30, texto: '', write(t) { this.texto += t; } }; return [new Tela({ saida: s }), s]; }, [a, sa] = feita(true); a.andar('10%'); a.andar('10%'); a.dizer('oi'); a.andar('x'.repeat(90)); assert.equal(sa.texto, `\r\x1b[2K10%\r\x1b[2Koi\n\r\x1b[2K10%\r\x1b[2K${'x'.repeat(29)}`);
  const [b, sb] = feita(false); for (let i = 0; i < 9; i++) b.andar(`${i}%  Cortando`); b.andar('9%  Som'); assert.equal(sb.texto, '0%  Cortando\n9%  Som\n'); assert.equal(limpo('a\x1b[2J\nb\u009bc'), 'a [2J b c');
});
test('Conexao: não segue redirecionamento, diminui o pedaço quando não passa, e um arquivo que muda no caminho vai de novo inteiro', async t => {
  const raiz = pastaNova(t), arquivo = escrever(path.join(raiz, 'x.mp4'), randomBytes(3 * MB)), tempos = { primeira: 5, maior: 5, versao: 5, avisar: 1e9 }; let recebido = {}, modo = 'grande', levou = 0, maior = 0, outros = 0; const digitais = new Set();
  const outro = http.createServer((q, r) => { outros++; r.end('{"cancelado":false}'); }).listen(0, '127.0.0.1'); await new Promise(r => outro.on('listening', r));
  const s = http.createServer(async (q, r) => {
    const partes = []; for await (const p of q) partes.push(p); const b = Buffer.concat(partes), sh = q.headers['x-sha256']; if (q.url.endsWith('/vai')) { r.writeHead(307, { location: `http://127.0.0.1:${outro.address().port}/api/computador/vai` }); return r.end(); }
    digitais.add(sh); if (b.length > MB) { r.writeHead(413); return r.end('<html>413</html>'); } if (b.length) { levou++; maior = Math.max(maior, b.length); } if (modo === 'muda' && levou === 2) { modo = ''; fs.writeFileSync(arquivo, randomBytes(2 * MB)); }
    const a = recebido[sh] ??= []; if (b.length) a.push(b); const n = a.reduce((x, y) => x + y.length, 0); r.end(JSON.stringify({ recebido: n, completo: n === Number(q.headers['x-tamanho']) }));
  }).listen(0, '127.0.0.1'); await new Promise(r => s.on('listening', r)); t.after(() => { for (const x of [s, outro]) { x.close(); x.closeAllConnections(); } });
  const c = new Conexao({ endereco: `http://127.0.0.1:${s.address().port}`, credencial: 'segredo', versao: '1', posse: 'p'.repeat(16), tempos }); await assert.rejects(c.chamar('POST', 'vai', { corpo: {} }), e => e instanceof SemOficina && e.tipo === 'porta'); assert.equal(outros, 0);
  const { signal } = new AbortController(); await c.enviar('t', 'x.mp4', arquivo, { signal }); assert.equal(sha(Buffer.concat(Object.values(recebido)[0])), sha(fs.readFileSync(arquivo))); assert.ok(maior <= MB);
  recebido = {}; digitais.clear(); levou = 0; modo = 'muda'; await c.enviar('t', 'x.mp4', arquivo, { signal }); assert.equal(digitais.size, 2); assert.equal(sha(Buffer.concat(recebido[sha(fs.readFileSync(arquivo))])), sha(fs.readFileSync(arquivo)));
});
