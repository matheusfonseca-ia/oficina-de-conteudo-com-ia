// The idea bank: folders, ideas, searches in progress and model scripts, all in <dados>/pesquisa/banco.json.
// An idea is not a video yet: approving it creates a ficha (lib/pesquisador.mjs) and the idea stays here, marked.
// Nothing leaves this file by itself: refused ideas stay in "Recusadas".
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { gravarInteiro, lerInteiro } from './gravar.mjs';
import { MAX_PASTAS } from './perfil.mjs';

export const MAX_MODELOS = 12;
const novoId = prefixo => `${prefixo}-${randomBytes(5).toString('hex')}`;
const vazio = () => ({ versao: 1, rev: 0, feitas: 0, pastas: [], pedidos: [], ideias: [], modelos: [] });
const limpo = v => String(v ?? '').replace(/\s+/g, ' ').trim();

// An idea can become a video AND a carousel: one ficha id for each. Banks from before 0.8.0 only had `videoId`.
export const SEM_DESTINO = { video: null, carrossel: null };
// `roteiros`: the scripts by angle (lib/angulos.mjs), [] until the others are asked for; `roteiro` is the first of them. Banks from before 0.10.0 do not have it.
const comDestinos = ({ videoId, ...i }) => ({ objetivo: null, roteiros: [], ...i, destinos: { ...SEM_DESTINO, ...(i.destinos || { video: videoId ?? null }) } });

export class BancoDeIdeias {
  constructor(dadosDir) {
    this.dir = path.join(dadosDir, 'pesquisa');
    this.arquivo = path.join(this.dir, 'banco.json');
    this.dados = null; // read once: this process is the only one that writes it
  }
  ler() {
    if (this.dados) return this.dados;
    let texto;
    try { texto = lerInteiro(this.arquivo); }
    catch (e) { console.error('banco de ideias:', e.message); throw new Error('Não consegui abrir as suas ideias agora. Espere um pouco e tente de novo.'); } // nothing cached: the next reading tries again
    if (texto === null) return (this.dados = vazio());
    try {
      const d = JSON.parse(texto);
      if (!Array.isArray(d?.ideias) || !Array.isArray(d?.pastas)) throw new Error('formato');
      return (this.dados = { ...vazio(), ...d, ideias: d.ideias.map(comDestinos) });
    } catch {
      // Unreadable: the file is set aside, never overwritten in silence.
      const copia = path.join(this.dir, `banco-corrompido-${Date.now()}.json`);
      fs.renameSync(this.arquivo, copia);
      console.error(`Não consegui ler o banco de ideias. Guardei o arquivo em ${copia} e comecei um novo.`);
      return (this.dados = vazio());
    }
  }
  // fn changes a copy; memory only changes after the disk accepted it.
  mudar(fn) {
    const novo = structuredClone(this.ler());
    const r = fn(novo);
    novo.rev++;
    fs.mkdirSync(this.dir, { recursive: true });
    gravarInteiro(this.arquivo, JSON.stringify(novo, null, 2));
    this.dados = novo;
    return structuredClone(r);
  }
  get rev() { return this.ler().rev; }

  pastas() { return structuredClone(this.ler().pastas); }
  // The whole list at once (the editor sends it like this). Ideas of a folder that left go to the first one.
  salvarPastas(lista) {
    const limpas = (Array.isArray(lista) ? lista : []).map(p => ({ id: String(p?.id ?? ''), nome: limpo(p?.nome), sobre: limpo(p?.sobre) })).filter(p => p.nome);
    if (!limpas.length) throw new Error('Deixe pelo menos uma pasta.');
    if (limpas.length > MAX_PASTAS) throw new Error(`Dá pra ter até ${MAX_PASTAS} pastas.`);
    const nomes = limpas.map(p => p.nome.toLowerCase());
    if (new Set(nomes).size < nomes.length) throw new Error('Tem duas pastas com o mesmo nome.');
    return this.mudar(b => {
      const antigas = new Set(b.pastas.map(p => p.id)), usadas = new Set();
      b.pastas = limpas.map(p => {
        const id = antigas.has(p.id) && !usadas.has(p.id) ? p.id : novoId('pasta');
        usadas.add(id);
        return { ...p, id };
      });
      const primeira = b.pastas[0].id;
      for (const i of b.ideias) if (i.pastaId && !usadas.has(i.pastaId)) { i.pastaId = primeira; i.numero = proximoNumero(b, primeira, i.id); }
      for (const p of b.pedidos) if (p.pastaId && !usadas.has(p.pastaId)) p.pastaId = null;
      return b.pastas;
    });
  }

  // A request to a room: "ideias" (Pesquisa) or "estilo" (Roteiro, three more like a model).
  criarPedido({ tipo, pastaId = null, modeloId = null, texto = '' }) {
    return this.mudar(b => {
      const p = { id: novoId('pedido'), tipo, pastaId, modeloId, texto: limpo(texto), estado: 'fila', erro: null, aviso: null, criadoEm: Date.now() };
      b.pedidos.push(p);
      return p;
    });
  }
  pedido(id) { const p = this.ler().pedidos.find(x => x.id === id); return p ? structuredClone(p) : null; }
  mudarPedido(id, campos) { return this.mudar(b => { const p = b.pedidos.find(x => x.id === id); return p ? Object.assign(p, campos) : null; }); }
  tirarPedido(id) { return this.mudar(b => { b.pedidos = b.pedidos.filter(x => x.id !== id); }); }

  ideia(id) { const i = this.ler().ideias.find(x => x.id === id); return i ? structuredClone(i) : null; }
  mudarIdeia(id, campos) { return this.mudar(b => { const i = b.ideias.find(x => x.id === id); return i ? Object.assign(i, campos) : null; }); }
  // The ideas of a search arrive together with the end of its request: closing the Oficina in between never duplicates them.
  entregar(pedidoId, novas, { aviso = null } = {}) {
    const criadaEm = Date.now(); // one time for the whole search
    return this.mudar(b => {
      const criadas = novas.map(n => {
        const i = { id: novoId('ideia'), numero: 0, pastaId: null, origem: 'pesquisa', modeloId: null, titulo: '', abertura: '', referencia: null, sinal: '', porQueDeuCerto: '', porQueServe: '',
          roteiro: null, roteiros: [], objetivo: null, status: 'nova', vista: false, destinos: { ...SEM_DESTINO }, trabalho: null, pedido: null, erro: null, criadaEm, ...n };
        // The folder may have been removed while the room was searching.
        if (i.pastaId !== null && !b.pastas.some(p => p.id === i.pastaId)) i.pastaId = b.pastas[0]?.id ?? null;
        i.numero = proximoNumero(b, i.pastaId);
        b.ideias.push(i);
        return i;
      });
      const p = b.pedidos.find(x => x.id === pedidoId);
      if (p?.tipo === 'ideias') b.feitas++; // "Pesquisas feitas" on the room's card
      if (p && aviso) Object.assign(p, { estado: 'pronto', aviso, erro: null }); // stays until the student reads the notice
      else b.pedidos = b.pedidos.filter(x => x.id !== pedidoId);
      return criadas;
    });
  }
  // pastaId null = the scripts written from a model (Roteiros tab).
  marcarVistas(pastaId) {
    if (!this.ler().ideias.some(i => i.pastaId === pastaId && !i.vista)) return;
    this.mudar(b => { for (const i of b.ideias) if (i.pastaId === pastaId) i.vista = true; });
  }

  modelos() { return structuredClone(this.ler().modelos); }
  // Newest first. The same video approved again replaces its model.
  guardarModelo({ roteiro, videoId = null }) {
    return this.mudar(b => {
      const m = { id: b.modelos.find(x => videoId && x.videoId === videoId)?.id || novoId('modelo'), videoId, roteiro, criadoEm: Date.now() };
      b.modelos = [m, ...b.modelos.filter(x => x.id !== m.id)].slice(0, MAX_MODELOS);
      return m;
    });
  }
  tirarModelo(id) { return this.mudar(b => { b.modelos = b.modelos.filter(m => m.id !== id); b.pedidos = b.pedidos.filter(p => p.modeloId !== id); }); }
}

function proximoNumero(b, pastaId, menos = null) {
  return Math.max(0, ...b.ideias.filter(i => i.pastaId === pastaId && i.id !== menos).map(i => i.numero || 0)) + 1;
}
