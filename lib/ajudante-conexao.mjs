// How the program of the student's computer (lib/ajudante.mjs) talks to the Oficina. What comes back may not be of the Oficina at all: a proxy with a password, a
// 502 while it restarts, the login page of a hotel. Only an answer with a `codigo` of ours decides anything; all the rest is a drop, and is tried again.
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const PARTE = 4 * 1024 * 1024, MENOR_PARTE = 256 * 1024, MAX_SHA = 5; // a weak connection, or a proxy with a small limit, gets smaller pieces
const PRAZO = 30_000, PRAZO_DA_PARTE = 90_000, PARADO = 60_000, MAIOR_RESPOSTA = 16 * 1024 * 1024;

// Not an answer that decides anything. `tipo`: 'internet' (none came), 'fora' (the server is there, the Oficina is not), 'cheia' (no space over there), 'calma' (asked too
// often), 'modo' (this address has no editing on the computer; `oficina`: whether an Oficina said so) or 'porta' (somebody else answered). `frase`: what the Oficina said.
export class SemOficina extends Error { constructor(tipo, { status = null, frase = null, oficina = false, esperar = 0 } = {}) { super(`sem a Oficina: ${tipo}${status ? ` (${status})` : ''}`); Object.assign(this, { name: 'SemOficina', tipo, status, frase, oficina, esperar }); } }
// The Oficina itself said no: `codigo` says what about, and `corpo` is the whole answer.
export class Recusa extends Error { constructor(status, corpo) { super(typeof corpo.erro === 'string' ? corpo.erro : corpo.codigo); Object.assign(this, { name: 'Recusa', status, codigo: corpo.codigo, corpo }); } }

// Nothing that is tried again helps: the job ends with this sentence.
export class SemJeito extends Error {}

export function dormir(ms, signal) {
  return new Promise((ok, falha) => {
    if (signal?.aborted) return falha(signal.reason);
    const parar = () => { clearTimeout(relogio); falha(signal.reason); }, relogio = setTimeout(() => { signal?.removeEventListener('abort', parar); ok(); }, ms); signal?.addEventListener('abort', parar, { once: true });
  });
}

// What she types, or pastes from the browser. → { endereco } or { erro }
export function lerEndereco(texto) {
  const t = String(texto).trim(), daqui = /^(localhost|127\.0\.0\.1)(?=[:/]|$)/i.test(t), url = t && URL.parse(/^[a-z][a-z\d+.-]*:\/\//i.test(t) ? t : `${daqui ? 'http' : 'https'}://${t}`);
  if (!url || !['http:', 'https:'].includes(url.protocol)) return { erro: 'Não entendi esse endereço. Copie ele do navegador, com a Oficina aberta.' };
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) return { erro: `Esse endereço não é seguro. Use com https no começo: https://${url.host}` };
  return { endereco: url.origin }; // without a user and a password in it, if there were any
}

// No answer of the Oficina gets near this size.
async function lerTexto(r) {
  const partes = []; let n = 0; if (!r.body) return '';
  try { for await (const p of r.body) { if ((n += p.length) > MAIOR_RESPOSTA) break; partes.push(p); } } catch { throw new SemOficina('internet'); }
  if (n > MAIOR_RESPOSTA) throw new SemOficina('porta', { status: r.status }); return Buffer.concat(partes).toString('utf8');
}
const objeto = v => !!v && typeof v === 'object' && !Array.isArray(v);
function entender(status, texto) {
  let corpo = null; try { corpo = JSON.parse(texto); } catch {}
  if (status >= 200 && status < 300 && objeto(corpo)) return corpo;
  const codigo = objeto(corpo) && typeof corpo.codigo === 'string' ? corpo.codigo : null, frase = typeof corpo?.erro === 'string' ? corpo.erro : null, sem = (tipo, mais) => { throw new SemOficina(tipo, { status, frase: codigo && frase, ...mais }); };
  if (status === 507) sem('cheia');
  if (status === 429) sem(codigo ? 'calma' : 'fora', { esperar: Number(corpo?.esperar) || 0 });
  if (status >= 500 || status === 408) sem('fora');
  if (status >= 400 && codigo) throw new Recusa(status, corpo);
  if (status === 404) sem('modo', { oficina: !!frase });
  sem('porta');
}

export class Conexao {
  // `avisar(situacao)`: only when it changes, and never for a drop of a few seconds. null: it is back.
  constructor({ endereco, credencial = null, versao, posse, avisar = () => {}, tempos }) {
    Object.assign(this, { endereco, credencial, versao, posse, avisar, tempos });
    this.semInternet = 0; // how many calls got no answer at all: an edit that failed meanwhile may be because of it
    this.caiuEm = null; this.avisado = null;
  }
  cabecalhos(mais) { return { 'x-oficina': '1', 'x-oficina-versao': this.versao, 'x-oficina-posse': this.posse, ...(this.credencial && { 'x-oficina-computador': this.credencial }), ...mais }; }
  // Never follows a redirect: the credential would go along.
  async pedir(metodo, caminho, { dados, cabecalhos, signal }) {
    try { return await fetch(`${this.endereco}/api/computador/${caminho}`, { method: metodo, headers: this.cabecalhos(cabecalhos), body: dados, redirect: 'manual', signal }); }
    catch { throw new SemOficina('internet'); }
  }
  // One call. → what the Oficina answered, or null when it has nothing. `serve`: whether it is an answer to this question.
  async chamar(metodo, caminho, { corpo, dados, cabecalhos, prazo = PRAZO, signal, serve = () => true } = {}) {
    const ate = AbortSignal.any([AbortSignal.timeout(prazo), ...(signal ? [signal] : [])]);
    try {
      const r = await this.pedir(metodo, caminho, { dados: corpo ? JSON.stringify(corpo) : dados, cabecalhos: { ...(corpo && { 'content-type': 'application/json' }), ...cabecalhos }, signal: ate });
      const texto = await lerTexto(r);
      if (r.status === 204) return null;
      const lido = entender(r.status, texto); if (!serve(lido)) throw new SemOficina('porta', { status: r.status }); return lido;
    } catch (e) { signal?.throwIfAborted(); throw e; }
  }
  // The same call until the Oficina answers it, waiting more each time. Nothing here gives up a job.
  async insistir(fn, signal) {
    for (let espera = this.tempos.primeira; ;) {
      signal?.throwIfAborted();
      try { const r = await fn(); this.voltou(); return r; }
      catch (e) {
        signal?.throwIfAborted();
        if (e instanceof SemOficina) { this.caiu(e); await dormir(['modo', 'cheia'].includes(e.tipo) ? this.tempos.versao : espera, signal); espera = Math.min(espera * 2, this.tempos.maior); }
        else if (e.codigo === 'versao') { this.dizer({ tipo: 'versao', atualizar: e.corpo.atualizar, versao: e.corpo.versao }); await dormir(this.tempos.versao, signal); espera = this.tempos.primeira; }
        else { if (e instanceof Recusa) this.voltou(); throw e; }
      }
    }
  }
  caiu(e) { if (e.tipo === 'internet') this.semInternet++; this.caiuEm ??= Date.now(); if (['modo', 'cheia'].includes(e.tipo) || Date.now() - this.caiuEm >= this.tempos.avisar) this.dizer(e); }
  voltou() { this.caiuEm = null; this.dizer(null); }
  dizer(situacao) { if ((situacao?.tipo ?? null) === this.avisado) return; this.avisado = situacao?.tipo ?? null; this.avisar(situacao); }

  // ---- files ----
  // Downloads into `parcial`, going on from where it stopped. A minute without a single byte is a drop: a proxy may keep the connection open, and silent. A failure of this disk goes up as it is, so it never looks like one of the network.
  async baixar(caminho, parcial, tamanho, signal) {
    await this.insistir(async () => {
      let tem = 0; try { tem = fs.statSync(parcial).size; } catch {} if (tem > tamanho) { fs.rmSync(parcial); tem = 0; }
      if (tem === tamanho && tem) return;
      const parou = new AbortController(), junto = AbortSignal.any([parou.signal, signal]); let relogio; const vivo = () => { clearTimeout(relogio); relogio = setTimeout(() => parou.abort(), this.tempos.parado ?? PARADO); }; vivo();
      try {
        const r = await this.pedir('GET', caminho, { cabecalhos: tem ? { range: `bytes=${tem}-` } : {}, signal: junto });
        if (r.status === 416) return void fs.rmSync(parcial); // it is smaller now: who asked looks at the size
        if (![200, 206].includes(r.status) || r.headers.get('content-type') !== 'application/octet-stream') { entender(r.status, await lerTexto(r)); throw new SemOficina('porta', { status: r.status }); }
        if (r.status === 200) tem = 0; const f = await fs.promises.open(parcial, r.status === 206 ? 'a' : 'w'), leitor = r.body?.getReader();
        try { while (leitor) { let p; try { p = await leitor.read(); } catch { throw new SemOficina('internet'); } if (p.done) break; vivo(); await f.write(p.value); if ((tem += p.value.length) > tamanho) break; } await f.sync(); } finally { await f.close(); }
      } finally { clearTimeout(relogio); parou.abort(); }
    }, signal);
  }
  // Sends a whole file in pieces, going on from what the Oficina has. `aoAndar(0..1)`.
  async enviar(id, nome, arquivo, { signal, maiorParte = PARTE, aoAndar = () => {} }) {
    for (let vezes = 0; ;) {
      const { tamanho, sha256, marca } = await digital(arquivo, signal), maior = maiorParte > 0 ? Math.min(PARTE, Math.floor(maiorParte)) : PARTE; let parte = maior, sabe = null;
      const por = (inicio, dados) => this.chamar('PUT', `trabalhos/${id}/arquivos/${nome}`, { dados, signal, prazo: PRAZO_DA_PARTE, serve: r => Number.isSafeInteger(r.recebido) && r.recebido >= 0 && r.recebido <= tamanho && typeof r.completo === 'boolean',
        cabecalhos: { 'x-tamanho': String(tamanho), 'x-sha256': sha256, 'x-inicio': String(inicio) } });
      const andar = async () => {
        if (!sabe) return (sabe = await por(0, Buffer.alloc(0))); // only asks how far it got: small, so a refusal arrives whole, and not as a cut connection
        const inicio = sabe.recebido; sabe = null; // until the answer nobody knows
        const pedaco = await ler(arquivo, inicio, Math.min(parte, tamanho - inicio)); if (marcaDe(arquivo) !== marca) throw new Mudou();
        try { sabe = await por(inicio, pedaco); parte = Math.min(parte * 2, maior); return sabe; } catch (e) { if (e instanceof SemOficina) parte = Math.max(parte >> 1, MENOR_PARTE); throw e; }
      };
      try {
        for (;;) {
          let r; try { r = await this.insistir(andar, signal); } catch (e) { if (e.codigo === 'inicio') continue; if (e.codigo === 'conferindo') { await dormir(this.tempos.primeira, signal); continue; } throw e; }
          aoAndar(r.recebido / tamanho); if (r.completo) return;
        }
      } catch (e) { if (!(e instanceof Mudou) && e.codigo !== 'sha') throw e; if (++vezes >= MAX_SHA) throw new SemJeito('O arquivo mudou enquanto era enviado pra Oficina.'); }
    }
  }
}

class Mudou extends Error {}
export const marcaDe = arquivo => { const s = fs.statSync(arquivo); return `${s.size}-${s.mtimeMs}`; };
async function ler(arquivo, inicio, n) {
  const f = await fs.promises.open(arquivo, 'r'), b = Buffer.alloc(n);
  try { let lidos = 0; while (lidos < n) { const { bytesRead } = await f.read(b, lidos, n - lidos, inicio + lidos); if (!bytesRead) throw new Mudou(); lidos += bytesRead; } return b; } finally { await f.close(); }
}
export async function digital(arquivo, signal) {
  const marca = marcaDe(arquivo), h = createHash('sha256'); let tamanho = 0;
  for await (const p of fs.createReadStream(arquivo, { signal })) { h.update(p); tamanho += p.length; }
  return { tamanho, sha256: h.digest('hex'), marca };
}
