// The saved editing styles and the ones being studied, in <dados>/estilos/banco.json. Each style has a folder with its
// picture (miniatura.jpg) and, when it came from one of the owner's videos, that video's plan (plano.md).
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { gravarInteiro, lerInteiro } from './gravar.mjs';
import { limparRegras } from './estilos-de-edicao.mjs';

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const vazio = () => ({ versao: 1, rev: 0, estilos: [], pedidos: [], escondidos: [] });
const nomeLimpo = v => String(v ?? '').replace(/\s+/g, ' ').trim();

export class BancoDeEstilos {
  constructor(dadosDir) { this.dir = path.join(dadosDir, 'estilos'); this.arquivo = path.join(this.dir, 'banco.json'); this.dados = null; }
  ler() {
    if (this.dados) return this.dados;
    let texto;
    try { texto = lerInteiro(this.arquivo); }
    catch (e) { console.error('estilos:', e.message); throw new Error('Não consegui abrir os seus estilos agora. Espere um pouco e tente de novo.'); }
    if (texto === null) return (this.dados = vazio());
    try {
      const d = JSON.parse(texto);
      if (!Array.isArray(d?.estilos) || !Array.isArray(d?.pedidos)) throw new Error('formato');
      return (this.dados = { ...vazio(), ...d, escondidos: Array.isArray(d.escondidos) ? d.escondidos : [] });
    } catch {
      const copia = path.join(this.dir, `banco-corrompido-${Date.now()}.json`); // set aside, never overwritten in silence
      fs.renameSync(this.arquivo, copia);
      console.error(`Não consegui ler os estilos. Guardei o arquivo em ${copia} e comecei um novo.`);
      return (this.dados = vazio());
    }
  }
  mudar(fn) {
    const novo = structuredClone(this.ler()), r = fn(novo);
    novo.rev++;
    fs.mkdirSync(this.dir, { recursive: true });
    gravarInteiro(this.arquivo, JSON.stringify(novo, null, 2));
    this.dados = novo;
    return structuredClone(r);
  }
  get rev() { return this.ler().rev; }
  idValido(id) { return typeof id === 'string' && ID.test(id); }
  pasta(id) { if (!this.idValido(id)) throw new Error('Identificador de estilo inválido'); return path.join(this.dir, id); }
  // Where a reference is studied: outside the styles' folders, thrown away at the end.
  pastaDoPedido(id) { if (!this.idValido(id)) throw new Error('Identificador de pedido inválido'); return path.join(this.dir, 'estudando', id); }

  estilos() { return structuredClone(this.ler().estilos); }
  estilo(id) { const e = this.ler().estilos.find(x => x.id === id); return e ? structuredClone(e) : null; }
  doVideo(videoId) { const e = this.ler().estilos.find(x => x.videoId === videoId); return e ? structuredClone(e) : null; }
  // Its id also names the look in the engine's folder, so `ocupado(id)` says which ones already belong to someone else.
  novoId(nome, ocupado = () => false) {
    const base = 'estilo-' + (nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '') || 'salvo');
    let id = base, n = 2;
    while (this.ler().estilos.some(e => e.id === id) || ocupado(id)) id = `${base}-${n++}`;
    return id;
  }
  nomeLivre(nome, menos = null) {
    const usados = new Set(this.ler().estilos.filter(e => e.id !== menos).map(e => e.nome.toLowerCase())), base = nomeLimpo(nome) || 'Meu estilo';
    let r = base, n = 2;
    while (usados.has(r.toLowerCase())) r = `${base} ${n++}`;
    return r;
  }
  // Newest first. An id that exists keeps its place and its number of uses.
  guardar(estilo) {
    return this.mudar(b => {
      const antigo = b.estilos.find(e => e.id === estilo.id);
      if (antigo) return Object.assign(antigo, estilo);
      const novo = { usos: 0, criadoEm: Date.now(), ...estilo };
      b.estilos.unshift(novo);
      return novo;
    });
  }
  modificar(id, { nome, regras }) {
    const e = this.estilo(id);
    if (!e) throw Object.assign(new Error('Esse estilo não existe mais.'), { status: 404 });
    const n = nomeLimpo(nome ?? e.nome);
    if (!n) throw Object.assign(new Error('Dê um nome pro estilo.'), { status: 400 });
    if (this.ler().estilos.some(x => x.id !== id && x.nome.toLowerCase() === n.toLowerCase())) throw Object.assign(new Error('Já tem um estilo com esse nome.'), { status: 409 });
    if (regras === undefined) return this.guardar({ id, nome: n });
    // `regrasDele`: the lines the owner wrote, or changed. The screen shows them whole; of the others, only the beginning.
    const novas = limparRegras(regras), eram = String(e.regras || '').split('\n'), dele = e.regrasDele || [];
    return this.guardar({ id, nome: n, regras: novas, regrasDele: novas.split('\n').filter(r => r && (dele.includes(r) || !eram.includes(r))) });
  }
  usado(id) { return this.mudar(b => { const e = b.estilos.find(x => x.id === id); if (e) e.usos = (e.usos || 0) + 1; }); }
  // The automatic cards the owner does not want in the gallery, by the key of the style (chaveDoEstilo): never by video.
  escondidos() { return [...this.ler().escondidos]; }
  esconder(chave) { if (chave && !this.ler().escondidos.includes(chave)) this.mudar(b => { b.escondidos.push(chave); }); }
  mostrar(chave) { if (this.ler().escondidos.includes(chave)) this.mudar(b => { b.escondidos = b.escondidos.filter(c => c !== chave); }); }
  // `chave`: hidden in the same write, or the card of its video would take its place in the gallery.
  tirar(id, chave = '') { this.mudar(b => { b.estilos = b.estilos.filter(e => e.id !== id); if (chave && !b.escondidos.includes(chave)) b.escondidos.push(chave); }); fs.rmSync(this.pasta(id), { recursive: true, force: true }); }

  criarPedido({ link = null, arquivo = null, nome = '' }) {
    return this.mudar(b => { const p = { id: `pedido-${randomBytes(5).toString('hex')}`, link, arquivo, nome: nomeLimpo(nome), estado: 'fila', erro: null, criadoEm: Date.now() }; b.pedidos.push(p); return p; });
  }
  pedido(id) { const p = this.ler().pedidos.find(x => x.id === id); return p ? structuredClone(p) : null; }
  mudarPedido(id, campos) { return this.mudar(b => { const p = b.pedidos.find(x => x.id === id); return p ? Object.assign(p, campos) : null; }); }
  tirarPedido(id) { this.mudar(b => { b.pedidos = b.pedidos.filter(x => x.id !== id); }); fs.rmSync(this.pastaDoPedido(id), { recursive: true, force: true }); }
  // The style and the end of its request in one write: closing the Oficina in between never studies the same video twice.
  entregar(pedidoId, estilo) {
    return this.mudar(b => { const novo = { usos: 0, criadoEm: Date.now(), ...estilo }; b.estilos.unshift(novo); b.pedidos = b.pedidos.filter(p => p.id !== pedidoId); return novo; });
  }
}
