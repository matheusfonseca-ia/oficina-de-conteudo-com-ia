// Stands in for the program that runs on the student's computer: speaks the same protocol, over HTTP, and edits nothing. A test drives it call by call,
// or `rodar()` does every job by itself, like the real one, until `parar()`.
// On its own: node tests/fixtures/computador-falso.mjs <address> <code> [mp4]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const VERSAO = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const dormir = ms => new Promise(r => setTimeout(r, ms));
export const sha = dados => createHash('sha256').update(dados).digest('hex');
export const GRAVACAO = { id: 'g1', nome: 'Minha aula.MOV', tamanho: 4_000_000_000, duracao: 61.5 };
export const CONTEXTO = { pasta: '/Users/ana/.oficina-de-conteudo-computador/videos/x', videos: [{ arquivo: 'bruto.mov', orientacao: 'vertical', duracao: 60 }], audios: [], formatos: ['reels-com-broll'], estilosVisuais: [{ id: 'claro', nome: 'Claro', resumo: '', origem: 'maquina' }], preferencias: null };
export const ESTADOS = { PREPARAR: 'aguardando-escolhas', ESCOLHAS_PRONTAS: 'revisao', REVISAR: 'revisao', EXPORTAR: 'exportado' };
export const comandoDe = t => (t.comando ? t.comando.split(' ')[0].replace(/:$/, '') : t.tipo);

export class ComputadorFalso {
  // `mp4`: what it sends as the preview and as the final video. `contexto`: what PREPARAR found out. `demora`: how long each job takes, saying how it goes.
  constructor({ url, nome = 'Mac de teste', versao = VERSAO, credencial = null, posse = randomUUID(), mp4 = Buffer.from('mp4 inteiro'), contexto = CONTEXTO, demora = 0 }) {
    Object.assign(this, { url: url.replace(/\/+$/, ''), nome, versao, credencial, posse, mp4, contexto, demora });
    this.feitos = []; this.parou = true;
  }
  cabecalhos(mais = {}) { return { 'x-oficina': '1', 'x-oficina-versao': this.versao, 'x-oficina-posse': this.posse, ...(this.credencial && { 'x-oficina-computador': this.credencial }), ...mais }; }
  async chamar(metodo, caminho, { corpo, dados, cabecalhos } = {}) {
    const r = await fetch(`${this.url}/api/computador/${caminho}`, { method: metodo, headers: this.cabecalhos({ ...(corpo && { 'content-type': 'application/json' }), ...cabecalhos }), body: corpo ? JSON.stringify(corpo) : dados });
    const texto = await r.text(); let lido = null; try { lido = texto ? JSON.parse(texto) : null; } catch { lido = texto; }
    return { status: r.status, corpo: lido };
  }
  // One guess per second for everybody: asked to wait, it tries again by itself.
  async ligar(codigo, vezes = 1) { const r = await this.chamar('POST', 'ligar', { corpo: { codigo, nome: this.nome } }); if (r.corpo?.codigo === 'espere' && vezes > 1) { await dormir(r.corpo.esperar + 20); return this.ligar(codigo, vezes - 1); } if (r.status === 200) this.credencial = r.corpo.credencial; return r; }
  gravacoes(lista = [GRAVACAO]) { return this.chamar('POST', 'gravacoes', { corpo: { gravacoes: lista } }); }
  trabalho(espera = 0) { return this.chamar('GET', `trabalho?espera=${espera}`); }
  andar(id, corpo = {}) { return this.chamar('POST', `trabalhos/${id}/andamento`, { corpo }); }
  fim(id, corpo) { return this.chamar('POST', `trabalhos/${id}/fim`, { corpo }); }
  parte(id, nome, dados, { total = dados, inicio = 0, digital = sha(total) } = {}) {
    return this.chamar('PUT', `trabalhos/${id}/arquivos/${nome}`, { dados, cabecalhos: { 'x-tamanho': String(total.length), 'x-sha256': digital, 'x-inicio': String(inicio) } });
  }
  // The whole file, in parts; goes on from where the server says it stopped. `ate`: gives up after that many bytes.
  async enviar(id, nome, conteudo, { parte = 4 * 1024 * 1024, ate = Infinity } = {}) {
    const total = Buffer.from(conteudo); let r = await this.parte(id, nome, Buffer.alloc(0), { total });
    while (r.status === 200 && !r.corpo.completo && r.corpo.recebido < ate) r = await this.parte(id, nome, total.subarray(r.corpo.recebido, r.corpo.recebido + parte), { total, inicio: r.corpo.recebido });
    return r;
  }
  // The connection drops in the middle of a part: the request says how big it is and half of it leaves.
  cortar(id, nome, conteudo) {
    const total = Buffer.from(conteudo), { hostname, port } = new URL(this.url);
    return new Promise(ok => {
      const req = http.request({ hostname, port, method: 'PUT', path: `/api/computador/trabalhos/${id}/arquivos/${nome}`, headers: this.cabecalhos({ 'content-length': total.length, 'x-tamanho': total.length, 'x-sha256': sha(total), 'x-inicio': '0' }) });
      req.on('error', () => ok()); req.write(total.subarray(0, total.length >> 1), () => setTimeout(() => req.destroy(), 20));
    });
  }
  async baixar(id, nome) { const r = await fetch(`${this.url}/api/computador/trabalhos/${id}/arquivos/${nome}`, { headers: this.cabecalhos() }); return { status: r.status, tipo: r.headers.get('content-type'), anexo: r.headers.get('content-disposition'), dados: Buffer.from(await r.arrayBuffer()) }; }
  // What each command leaves, like the engine. → [[name, content]]
  arquivosDe(t) {
    const plano = ['plano.md', '# Plano\n\n## Ajustes da revisão\n- **[gosto]** Legenda 10% maior\n'];
    return { PREPARAR: [['painel-contexto.json', JSON.stringify(this.contexto)]], ESCOLHAS_PRONTAS: [plano], REVISAR: [plano], previa: [['previa.mp4', this.mp4]],
      EXPORTAR: [['final.mp4', this.mp4], ['resumo.md', '# Resumo do vídeo\nTema: teste'], ['transcricao.md', 'Eu vendia bolo no balcão e perdia encomenda.\n'], ['cores.json', JSON.stringify({ fundo: '#15161A', destaque: '#D9822B', texto: '#FFFFFF' })], plano] }[comandoDe(t)];
  }
  resposta(t) { return t.tipo === 'previa' ? { ok: true } : { ok: true, sessao: t.sessao || 'sessao-1', estado: { etapa: ESTADOS[comandoDe(t)], progresso: 1, mensagem: 'ok' } }; }
  // One whole job. → the answer of `fim`, or of whoever said that it is not wanted any more
  async fazer(t) {
    for (let i = 1, vezes = Math.ceil(this.demora / 100); i <= vezes; i++) {
      const p = i / vezes, r = await this.andar(t.id, t.tipo === 'previa' ? { progresso: p } : { estado: { etapa: 'montando', progresso: p, mensagem: 'Trabalhando no seu computador' } });
      if (r.status !== 200 || r.corpo.cancelado) return r; await dormir(100);
    }
    for (const [nome, conteudo] of this.arquivosDe(t)) { const r = await this.enviar(t.id, nome, conteudo); if (r.status !== 200) return r; }
    const r = await this.fim(t.id, this.resposta(t)); if (r.status === 200) this.feitos.push(comandoDe(t)); return r;
  }
  // Like the program: asks, does, asks again. What goes wrong is tried again.
  rodar() {
    this.parou = false;
    this.andando = (async () => { while (!this.parou) { try { const r = await this.trabalho(1); if (r.status === 200) await this.fazer(r.corpo); else if (r.status !== 204) await dormir(200); } catch { await dormir(200); } } })();
    return this;
  }
  async parar() { this.parou = true; await this.andando; }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [, , url, codigo, mp4] = process.argv, c = new ComputadorFalso({ url, ...(mp4 && { mp4: fs.readFileSync(path.resolve(mp4)) }) }), r = await c.ligar(codigo, 20);
  if (r.status !== 200) { console.error(r.corpo?.erro ?? r.status); process.exit(1); }
  await c.gravacoes(); console.log('LIGADO'); c.rodar();
}
