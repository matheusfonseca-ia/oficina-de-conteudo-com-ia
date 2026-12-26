// Porta de entrada da Oficina num servidor: a Oficina e o painel da Máquina só escutam em 127.0.0.1,
// então este repassador pede usuário e senha e leva o navegador até eles. Sem senha definida, recusa tudo.
// A senha vem de um de dois lugares: OFICINA_SENHA_ARQUIVO, com a impressão digital que o comando `senha` grava (senha.mjs), e aí qualquer usuário serve;
// ou, como sempre foi, OFICINA_USUARIO e OFICINA_SENHA.
// O programa que edita no computador da pessoa entra sem a senha, só nos endereços dele (ABERTAS): lá quem confere é a Oficina, pela credencial.
import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import net from 'node:net';
import { promisify } from 'node:util';

const PORTA = Number(process.env.PORTA_PUBLICA) || 80;
const OFICINA = Number(process.env.OFICINA_PORTA) || 4540;
const USUARIO = process.env.OFICINA_USUARIO || '';
const SENHA = process.env.OFICINA_SENHA || '';

const hash = t => crypto.createHash('sha256').update(t).digest();
const autorizado = cab => {
  const [tipo, dado] = String(cab || '').split(' ');
  return tipo === 'Basic' && crypto.timingSafeEqual(hash(Buffer.from(dado || '', 'base64').toString()), hash(`${USUARIO}:${SENHA}`));
};
// Recusado com o corpo ainda chegando: a conexão acaba aqui, em vez de engolir o resto (ou esperar um que nunca vem).
const responder = (res, status, texto, cab = {}) => { res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', ...(!res.req.complete && { connection: 'close' }), ...cab }); res.end(texto); };

// ---- o programa do computador (seção 9 do protocolo) ----
// Método e endereço crus, do começo ao fim. Nunca pelo começo do caminho: `codigo` abriria a Oficina pra qualquer um, e "..\\..\\estado" vira outro endereço depois de lido.
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const ABERTAS = new RegExp(`^(?:POST /api/computador/(?:ligar|gravacoes)|GET /api/computador/trabalho(?:\\?espera=\\d{1,3})?|POST /api/computador/trabalhos/${ID}/(?:andamento|fim)|(?:GET|PUT) /api/computador/trabalhos/${ID}/arquivos/[a-z0-9][a-z0-9.-]{0,60})$`);
const LIGAR = 'POST /api/computador/ligar', PARADO_MS = 120_000;

// De quem é o pedido. Só o último endereço do X-Forwarded-For vale: é o que o Traefik escreve, com quem falou com ele. O resto do cabeçalho qualquer um inventa.
// Quem chega sem passar por uma rede interna não tem Traefik na frente, e vale o endereço da conexão.
const interna = new net.BlockList();
for (const [rede, n, v] of [['10.0.0.0', 8, 'ipv4'], ['172.16.0.0', 12, 'ipv4'], ['192.168.0.0', 16, 'ipv4'], ['127.0.0.0', 8, 'ipv4'], ['fc00::', 7, 'ipv6'], ['::1', 128, 'ipv6']]) interna.addSubnet(rede, n, v);
const semPrefixo = ip => String(ip || '').trim().replace(/^::ffff:(?=\d+\.)/i, '');
function deQuem(req) {
  const vizinho = semPrefixo(req.socket.remoteAddress), dito = semPrefixo(String(req.headers['x-forwarded-for'] || '').split(',').at(-1)), v = net.isIP(vizinho);
  const ip = v && interna.check(vizinho, v === 6 ? 'ipv6' : 'ipv4') && net.isIP(dito) ? dito : vizinho;
  if (net.isIP(ip) !== 6) return ip;
  // Uma casa tem uma rede /64 inteira de IPv6: conta como um endereço só.
  const [a, b] = ip.toLowerCase().split('::'), antes = a ? a.split(':') : [], depois = b ? b.split(':') : [];
  return [...antes, ...Array(b === undefined ? 0 : Math.max(0, 8 - antes.length - depois.length)).fill('0'), ...depois].slice(0, 4).map(g => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
// Quantas vezes cada endereço pode tentar: `cabem` de uma vez e depois uma a cada `cada` ms. → quantos ms falta esperar; 0 = pode, e já contou.
class Ritmo {
  constructor(nome, cabem, cada) { Object.assign(this, { nome, cabem, cada, de: new Map() }); }
  tentar(quem) {
    const agora = performance.now(), b = this.de.get(quem) ?? { n: this.cabem, em: agora, avisado: false };
    b.n = Math.min(this.cabem, b.n + (agora - b.em) / this.cada); b.em = agora;
    this.de.delete(quem); this.de.set(quem, b); if (this.de.size > 10_000) this.de.delete(this.de.keys().next().value); // sai quem está quieto há mais tempo
    const falta = b.n < 1 ? Math.ceil((1 - b.n) * this.cada) : 0; if (!falta) b.n--;
    if (!falta || !b.avisado) console.log(`${this.nome}: ${quem}${falta ? ' (esperando a vez)' : ''}`); // quem insiste não enche o registro
    b.avisado = !!falta; return falta;
  }
  devolver(quem) { const b = this.de.get(quem); if (b) b.n = Math.min(this.cabem, b.n + 1); }
}
// A Oficina aceita um palpite de código por segundo, de todo mundo junto: aqui um endereço só não toma a vez dos outros.
const doLigar = new Ritmo('ligar', 5, 6000), daSenha = new Ritmo('senha', 5, 10_000);

// ---- a senha guardada pelo comando `senha` ----
const ARQUIVO = process.env.OFICINA_SENHA_ARQUIVO || '', SEGREDO = crypto.randomBytes(32), scrypt = promisify(crypto.scrypt);
let guardada = null, marca = null, certa = null, conferindo = false; const andando = new Map();
// Quem já entrou neste navegador com a senha de agora leva um cookie, e a conferência dele passa na frente. Ele não abre nada sozinho: a senha é conferida do mesmo jeito.
// Assim, muitos endereços errando ao mesmo tempo não deixam o dono do lado de fora, nem depois de reabrir tudo.
const COOKIE = 'oficina_frente', filaDaFrente = [], filaDeTodos = [], CABEM_NA_FILA = 50;
const marcaDe = (g, n) => crypto.createHmac('sha256', g.digital).update(`frente ${n}`).digest('base64url');
const jaEntrou = (g, cookies) => { const [, n, m] = new RegExp(`(?:^|; )${COOKIE}=([\\w-]{16})\\.([\\w-]{43})(?:;|$)`).exec(cookies || '') || []; return !!n && crypto.timingSafeEqual(Buffer.from(m), Buffer.from(marcaDe(g, n))); };
const novoCookie = g => { const n = crypto.randomBytes(12).toString('base64url'); return `${COOKIE}=${n}.${marcaDe(g, n)}; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Lax`; };
async function conferirUma() {
  if (conferindo) return; conferindo = true;
  for (let x; (x = filaDaFrente.shift() ?? filaDeTodos.shift());) x(await x.conta().catch(e => { console.error('senha:', e.message); return false; }));
  conferindo = false;
}
// Lida de novo quando muda: trocar a senha vale na hora, e derruba quem entrou com a de antes.
function lerGuardada() {
  let m = null; try { const e = fs.statSync(ARQUIVO); m = `${e.ino} ${e.size} ${e.mtimeMs}`; } catch {}
  if (m === marca) return guardada; marca = m; certa = guardada = null;
  try { const j = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')); if (j.v === 1) guardada = { ...j, sal: Buffer.from(j.sal, 'base64'), digital: Buffer.from(j.digital, 'base64') }; } catch (e) { if (m) console.error('senha: não consegui ler o arquivo:', e.message); }
  return guardada;
}
// A conta é lenta de propósito (uns décimos de segundo), então a senha que já serviu é lembrada, só na memória e só como marca. E uma conta por vez: ninguém para o servidor errando.
async function senhaServe(cab, quem, cookies) {
  const g = lerGuardada(), dado = /^Basic ([A-Za-z0-9+/=]{1,2000})$/.exec(cab)?.[1], texto = dado ? Buffer.from(dado, 'base64').toString('utf8') : '', senha = texto.slice(texto.indexOf(':') + 1).normalize('NFC'), m = crypto.createHmac('sha256', SEGREDO).update(senha).digest();
  if (certa && crypto.timingSafeEqual(certa, m)) return { serve: true, g };
  const chave = `${quem} ${m.toString('hex')}`; if (andando.has(chave)) return andando.get(chave); // a página pede várias coisas de uma vez
  // Cada endereço tem um lugar na fila, e o seu próprio ritmo.
  const fila = jaEntrou(g, cookies) ? filaDaFrente : filaDeTodos; if (fila.length >= CABEM_NA_FILA || (fila === filaDeTodos && fila.some(x => x.quem === quem))) return { serve: false, esperar: 5000 };
  const esperar = daSenha.tentar(quem); if (esperar) return { serve: false, esperar };
  const p = new Promise(ok => {
    fila.push(Object.assign(serve => { andando.delete(chave); if (serve) { certa = m; daSenha.devolver(quem); } ok({ serve, g }); }, { quem,
      conta: async () => crypto.timingSafeEqual(await scrypt(senha, g.sal, g.digital.length, { N: g.N, r: g.r, p: g.p, maxmem: 256 * g.N * g.r }), g.digital) && guardada === g }));
  });
  andando.set(chave, p); conferirUma(); return p;
}

// O painel da Máquina usa as portas 4517 a 4530.
const portaDePainel = p => p >= 4517 && p <= 4530;

const servidor = http.createServer(async (req, res) => {
  if (ARQUIVO ? !lerGuardada() : !USUARIO || SENHA.length < 8) return ARQUIVO ? responder(res, 503, 'Falta criar a senha desta Oficina. O comando está no README da instalação.') : responder(res, 503, 'Defina OFICINA_USUARIO e OFICINA_SENHA (8 caracteres ou mais) no Easypanel e reimplante.');
  const pedido = `${req.method} ${req.url}`, doPrograma = ABERTAS.test(pedido);
  if (pedido === LIGAR) {
    const esperar = doLigar.tentar(deQuem(req));
    if (esperar) {
      res.writeHead(429, { 'content-type': 'application/json; charset=utf-8', connection: 'close' });
      return res.end(JSON.stringify({ codigo: 'espere', erro: 'Muitas tentativas. Espere um pouco e tente de novo.', esperar }));
    }
  }
  if (ARQUIVO && !doPrograma) {
    const PEDE = { 'www-authenticate': 'Basic realm="Oficina", charset="UTF-8"' };
    if (!req.headers.authorization) return responder(res, 401, 'Entre com a senha. No usuário, pode escrever qualquer coisa.', PEDE);
    const { serve, esperar, g } = await senhaServe(req.headers.authorization, deQuem(req), req.headers.cookie); if (res.destroyed) return;
    if (esperar) return responder(res, 429, 'Muitas senhas erradas. Espere um pouco e recarregue a página.', { 'retry-after': String(Math.ceil(esperar / 1000)) });
    if (!serve) return responder(res, 401, 'Senha errada.', PEDE);
    if (!jaEntrou(g, req.headers.cookie)) res.setHeader('set-cookie', novoCookie(g));
  } else if (!doPrograma && !autorizado(req.headers.authorization)) {
    return setTimeout(() => responder(res, 401, 'Entre com o usuário e a senha.', { 'www-authenticate': 'Basic realm="Oficina", charset="UTF-8"' }), req.headers.authorization ? 800 : 0);
  }
  // Um site aberto em outra aba não pode mandar nada pra cá usando o login guardado no navegador.
  const origem = req.headers.origin;
  if (req.method !== 'GET' && req.method !== 'HEAD' && origem && origem.replace(/^https?:\/\//, '') !== req.headers.host) {
    return responder(res, 403, 'Requisição recusada.');
  }

  let porta = OFICINA, caminho = req.url, prefixo = '';
  const painel = req.url.match(/^\/_painel\/(\d+)(\/.*)?$/);
  if (painel) {
    porta = Number(painel[1]);
    if (!portaDePainel(porta)) return responder(res, 404, 'Não achei.');
    if (!painel[2]) return responder(res, 302, '', { location: `/_painel/${porta}/` });
    caminho = painel[2]; prefixo = `/_painel/${porta}`;
  }

  const cab = { ...req.headers, host: painel ? `localhost:${porta}` : `127.0.0.1:${porta}` };
  delete cab.authorization; delete cab['accept-encoding']; delete cab['x-oficina-sem-senha']; if (ARQUIVO) delete cab.cookie;
  if (doPrograma) {
    cab['x-oficina-sem-senha'] = '1'; const { socket } = req, parou = () => socket.destroy(); // sem senha, ninguém segura uma conexão parada
    socket.setTimeout(PARADO_MS); socket.on('timeout', parou); res.on('close', () => { socket.off('timeout', parou); }); // a conexão volta pro Traefik, que usa ela pra outro pedido
  }
  if (cab.origin) cab.origin = `http://${cab.host}`;

  const ida = http.request({ host: '127.0.0.1', port: porta, method: req.method, path: caminho, headers: cab }, volta => {
    volta.on('close', () => { if (!volta.complete) res.destroy(); }); // a Oficina cortou no meio: quem está baixando fica sabendo
    const tipo = volta.headers['content-type'] || '';
    // Só os textos que citam endereços são reescritos; vídeo, imagem e download passam direto.
    const reescrever = !volta.headers['content-disposition'] && (painel ? /json|javascript/.test(tipo) : /json/.test(tipo) && caminho.startsWith('/api/'));
    if (!reescrever) { res.writeHead(volta.statusCode, volta.headers); return volta.pipe(res); }
    const partes = [];
    volta.on('data', d => partes.push(d));
    volta.on('end', () => {
      let texto = Buffer.concat(partes).toString('utf8');
      texto = painel
        ? texto.replace(/(["'`])\/(api|arquivo)\//g, `$1${prefixo}/$2/`)
        : texto.replace(/http:\/\/(?:localhost|127\.0\.0\.1):(45(?:1[7-9]|2\d|30))\//g, '/_painel/$1/');
      const corpo = Buffer.from(texto);
      const saida = { ...volta.headers, 'content-length': corpo.length };
      delete saida['transfer-encoding'];
      res.writeHead(volta.statusCode, saida);
      res.end(corpo);
    });
  });
  ida.on('error', () => { if (!res.headersSent) responder(res, 502, 'A Oficina ainda está abrindo. Tente de novo em instantes.'); else res.destroy(); });
  req.on('aborted', () => ida.destroy());
  res.on('close', () => { ida.destroy(); if (!req.complete) req.destroy(); }); // recusado antes de chegar inteiro
  req.pipe(ida);
// Sem limite de tempo nem de tamanho por pedido: um vídeo grande demora. O do computador vem em pedaços de até 8 MB, e quem confere é a Oficina.
}).on('listening', () => console.log(`porta de entrada em :${PORTA}`)).listen(PORTA);
servidor.requestTimeout = 0;
servidor.keepAliveTimeout = 95_000; // mais que os 90 s do Traefik: quem fecha uma conexão guardada é ele, senão um pedido cai de vez em quando com 502
