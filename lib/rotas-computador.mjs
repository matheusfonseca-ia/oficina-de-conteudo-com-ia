// Routes of the student's computer (lib/computador.mjs). Two kinds. The ones of the program that runs there are open to the internet, because the proxy in front of a
// server lets them through without the password of the page: each one asks for the credential before anything else, and reads no more than it needs. The ones of the page
// (the code, turning off, using a recording) are like all the others of the Oficina.
import fs from 'node:fs';
import path from 'node:path';
import { criarFicha, lerData } from './ficha.mjs';
import { MAIOR_PARTE, RecusaDoComputador } from './computador.mjs';
import { enviarVideo } from './video.mjs';

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const TRABALHO = new RegExp(`^/api/computador/trabalhos/(${ID})/(andamento|fim)$`), ARQUIVO = new RegExp(`^/api/computador/trabalhos/(${ID})/arquivos/([a-z0-9][a-z0-9.-]{0,60})$`);
const SEM_CREDENCIAL = 'POST /api/computador/ligar', SIMPLES = ['GET /api/computador/trabalho', 'POST /api/computador/gravacoes'];
// The only addresses the program uses, and the only ones that may answer without the password of the page: `caminho` as the URL reads it, with no ".." left in it.
export const ehDoPrograma = (metodo, caminho) => [SEM_CREDENCIAL, ...SIMPLES].includes(`${metodo} ${caminho}`) || (metodo === 'POST' && TRABALHO.test(caminho)) || (['GET', 'PUT'].includes(metodo) && ARQUIVO.test(caminho));
// What the proxy puts on a request that came without the password. Whoever writes it by hand only closes doors on himself.
export const SEM_SENHA = 'x-oficina-sem-senha';

const KB = 1024, MAIOR_ESPERA = 25;
const numero = v => (/^\d{1,15}$/.test(v ?? '') ? Number(v) : NaN);
export const GRAVACAO_FICA_LA = 'A edição roda no seu computador, e a gravação fica nele. Ponha o arquivo na pasta de gravações do seu computador e escolha ele na lista.';

// The whole body, up to `maximo` bytes: a dropped connection throws, so half a body is never used.
async function lerTudo(req, maximo) {
  const partes = []; let n = 0;
  if (Number(req.headers['content-length']) > maximo) throw new RecusaDoComputador(413, 'tamanho', 'Isso é grande demais.');
  for await (const p of req) { n += p.length; if (n > maximo) throw new RecusaDoComputador(413, 'tamanho', 'Isso é grande demais.'); partes.push(p); }
  return Buffer.concat(partes, n);
}
async function lerJson(req, maximo) {
  let v; try { v = JSON.parse((await lerTudo(req, maximo)).toString('utf8') || '{}'); } catch (e) { if (e instanceof RecusaDoComputador) throw e; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new RecusaDoComputador(400, 'pedido', 'Não entendi esse pedido.');
  return v;
}

export function criarRotasComputador({ computador, store, orquestrador, pular = [], fecharPainel = () => {} }) {
  const daPagina = {
    codigo: () => computador.novoCodigo(),
    desligar: () => { computador.desligar(); return computador.estado(); },
  };
  // A recording that is there becomes a video here, or the one a video was waiting for.
  function deGravacao({ gravacao, dataPlanejada }) {
    const g = computador.gravacao(gravacao), id = store.novoId(g.nome); let dia = null; try { dia = lerData(dataPlanejada ?? null); } catch {} // the recording is worth more than its day
    fs.mkdirSync(store.pasta(id), { recursive: true });
    const ficha = store.salvar(criarFicha({ id, porta: 'bruto', tema: path.parse(g.nome).name, bruto: nomeAqui(g), pular, dataPlanejada: dia, noComputador: deQual(g) })); orquestrador.acordar(); return ficha;
  }
  function usarGravacao(id, { gravacao }) {
    if (store.carregar(id)?.etapa !== 'aguardando-gravacao' || orquestrador.ocupado(id)) throw new RecusaDoComputador(409, 'etapa', 'Este vídeo não está esperando a gravação.');
    const g = computador.gravacao(gravacao); return orquestrador.evento(id, { tipo: 'bruto', arquivo: nomeAqui(g), noComputador: deQual(g) });
  }
  // The wrong one: the script waits for another, and this one goes back to the list.
  const tirarGravacao = (id, { gravacao }) => { if (!store.carregar(id)) throw new RecusaDoComputador(404, 'video', 'Vídeo não encontrado.'); const f = orquestrador.evento(id, { tipo: 'tirou-gravacao', gravacao }); fecharPainel(id); return f; }; // the panel has what was found in this one
  // With the name of the computer it is on: another one may be linked by the time it is edited.
  const deQual = g => ({ ...g, em: computador.ligacao.nome });
  async function doPrograma(req, res, url) {
    const cab = nome => req.headers[`x-oficina-${nome}`], credencial = cab('computador'), posse = /^[\w-]{16,64}$/.test(cab('posse') ?? '') ? cab('posse') : null, vale = () => !!computador.quem(credencial);
    if (`${req.method} ${url.pathname}` === SEM_CREDENCIAL) { const { codigo, nome } = await lerJson(req, 4 * KB); return computador.ligar({ codigo, nome, versao: cab('versao') }); }
    const entrar = () => { if (!vale()) throw new RecusaDoComputador(401, 'desligado', 'Este computador não está ligado na Oficina. Gere um código em Conexões e ligue de novo.'); };
    entrar(); computador.contato(cab('versao'));
    if (url.pathname.endsWith('/gravacoes')) { const { gravacoes } = await lerJson(req, 512 * KB); entrar(); return computador.guardarGravacoes(gravacoes); }
    if (!posse) throw new RecusaDoComputador(400, 'posse', 'Faltou dizer quem está pedindo.');
    if (url.pathname.endsWith('/trabalho')) {
      const saiu = new AbortController(); res.on('close', () => saiu.abort());
      const espera = Math.min(numero(url.searchParams.get('espera')) || 0, MAIOR_ESPERA), t = await computador.trabalho({ posse, esperaMs: espera * 1000, signal: saiu.signal, vale });
      entrar(); return t;
    }
    const [, id, nome] = ARQUIVO.exec(url.pathname) ?? TRABALHO.exec(url.pathname);
    if (req.method === 'GET') { computador.descendo.add(res); res.on('close', () => computador.descendo.delete(res)); enviarVideo(req, res, computador.paraBaixar(id, posse, nome), { tipo: 'application/octet-stream', cabecalhos: { 'content-disposition': 'attachment', 'cache-control': 'no-store' } }); return undefined; }
    if (req.method === 'PUT') {
      const parte = await lerTudo(req, MAIOR_PARTE); entrar(); // it took a while to arrive: turned off meanwhile, it does not count
      return computador.receber(id, posse, nome, { tamanho: numero(req.headers['x-tamanho']), sha256: String(req.headers['x-sha256'] ?? '').toLowerCase(), inicio: numero(req.headers['x-inicio'] ?? '0') }, parte);
    }
    const corpo = await lerJson(req, 256 * KB); entrar(); return nome === 'fim' ? computador.terminar(id, posse, corpo) : computador.andamento(id, posse, corpo);
  }

  // → true when the address is one of these, already answered. `corpo(req)` and `json(res, status, x)`: the ones of the server.
  return async (req, res, url, { corpo, json }) => {
    const acao = req.method === 'POST' && /^\/api\/(?:computador\/(codigo|desligar)|videos\/(de-gravacao)|videos\/([^/]+)\/(usar-gravacao|tirar-gravacao))$/.exec(url.pathname), programa = ehDoPrograma(req.method, url.pathname);
    if (!acao && !programa) return false;
    const responder = (status, x, mais = {}) => {
      if (res.headersSent || res.destroyed) return;
      // Refused with a body still on its way: the connection ends here, instead of swallowing all of it.
      if (!req.complete) res.setHeader('connection', 'close');
      if (x === null) { res.writeHead(204, { 'cache-control': 'no-store' }); res.end(); } else json(res, status, { ...x, ...mais });
    };
    try {
      if (programa) { const r = await doPrograma(req, res, url); if (r !== undefined) responder(200, r); return true; }
      const [, daqui, nova, id, faz] = acao, pedido = await corpo(req);
      responder(200, daqui ? daPagina[daqui]() : nova ? deGravacao(pedido) : faz === 'tirar-gravacao' ? tirarGravacao(decodeURIComponent(id), pedido) : usarGravacao(decodeURIComponent(id), pedido));
    } catch (e) {
      if (e instanceof RecusaDoComputador) responder(e.status, { codigo: e.codigo, erro: e.message }, e.mais);
      else if (req.destroyed && !req.complete) res.destroy(); // the connection dropped
      else if (acao && !e.code) responder(e.status || 409, { erro: e.message });
      else { console.error('computador:', e); responder(500, { codigo: 'erro', erro: 'Algo deu errado na Oficina. Tente de novo.' }); }
    }
    return true;
  };
}
// The name of the recording in the folder of its video, there as it always was here.
const nomeAqui = g => 'bruto' + path.extname(g.nome).toLowerCase();
