// How long each edit really takes, in <dados>/tempos.json. Only the work counts: not the wait for the room, nor the time
// with the Oficina closed. A measurement that broke halfway (an error, a cancel, the computer turned off) becomes `suja`:
// it goes on to the end, but never turns into a sample, or it would look like a very short edit.
import fs from 'node:fs';
import path from 'node:path';
import { gravarInteiro, lerInteiro } from './gravar.mjs';
import { ehPasso, passosConhecidos } from './passos.mjs';

const TIPOS = ['edicao', 'ajuste', 'exportacao'];
const MAX_AMOSTRAS = 50;
const numero = n => Number.isFinite(n) && n >= 0;

// How far the work got, as the orchestrator saw it: the steps that were already the current one (now at the end), the ones in use, the furthest the bar went and the
// time of this measurement when it got there. Kept here because it has to go on from there when the Oficina is closed in the middle.
const NO_COMECO = { vistos: [], usados: null, progresso: 0, desde: 0 };
const lerMarca = m => ({ vistos: Array.isArray(m?.vistos) ? m.vistos.filter(ehPasso) : [], usados: passosConhecidos(m?.usados), progresso: numero(m?.progresso) && m.progresso <= 1 ? m.progresso : 0, desde: numero(m?.desde) ? m.desde : 0 });

export class Cronometro {
  constructor(dadosDir, { agora = Date.now } = {}) {
    Object.assign(this, { dir: dadosDir, arquivo: path.join(dadosDir, 'tempos.json'), agora, soMemoria: false });
    this.desde = new Map(); // id → when this stretch of work began: only what is running now, in this process
    this.abertas = new Map(); // id → { tipo, ms, suja, marca }, running or paused
    this.feitas = { edicao: [], ajuste: [], exportacao: [] };
    this.ler();
  }
  // Read once: this process is the only one that writes it. Never throws: measuring must not stop an edit.
  ler() {
    let texto; try { texto = lerInteiro(this.arquivo); }
    catch (e) { this.soMemoria = true; console.error('tempos:', e.message); return; } // it may be fine: what is there is not overwritten
    if (texto === null) return;
    let d = null; try { d = JSON.parse(texto); } catch { console.error('tempos: não consegui entender o tempos.json. Comecei um novo.'); }
    for (const t of TIPOS) if (Array.isArray(d?.amostras?.[t])) this.feitas[t] = d.amostras[t].filter(a => a && numero(a.ms)).slice(0, MAX_AMOSTRAS);
    // `aberto` here was left by a process that died in the middle: nobody knows how long that one worked.
    for (const [id, m] of Object.entries(d?.abertas || {})) if (m) this.abertas.set(id, { tipo: TIPOS.includes(m.tipo) ? m.tipo : null, ms: numero(m.ms) ? m.ms : 0, suja: !!(m.suja || m.aberto), marca: lerMarca(m.marca) });
  }
  gravar() {
    if (this.soMemoria) return;
    const abertas = Object.fromEntries([...this.abertas].map(([id, m]) => [id, { ...m, aberto: this.desde.has(id) }]));
    try { fs.mkdirSync(this.dir, { recursive: true }); gravarInteiro(this.arquivo, JSON.stringify({ versao: 1, amostras: this.feitas, abertas }, null, 2)); }
    catch (e) { console.error('tempos:', e.message); }
  }
  correndo(id) { return this.desde.has(id) ? Math.max(0, this.agora() - this.desde.get(id)) : 0; }
  parar(id) { const m = this.abertas.get(id); if (m) m.ms += this.correndo(id); this.desde.delete(id); return m; }
  // Starts, or goes on from where it paused.
  comecar(id, tipo) {
    const m = this.parar(id);
    this.abertas.set(id, m && (m.tipo === tipo || m.tipo === null) ? { ...m, tipo } : { tipo, ms: 0, suja: false, marca: NO_COMECO });
    this.desde.set(id, this.agora()); this.gravar();
  }
  pausar(id) { if (!this.desde.has(id)) return; this.parar(id); this.gravar(); }
  terminar(id, { gravacaoSeg = null } = {}) {
    const m = this.parar(id); if (!m) return;
    this.abertas.delete(id);
    if (m.tipo && !m.suja) this.feitas[m.tipo] = [{ ms: m.ms, gravacaoSeg, em: this.agora() }, ...this.feitas[m.tipo]].slice(0, MAX_AMOSTRAS);
    this.gravar();
  }
  // Remembered until it ends: trying again does not make it a good measurement. The next try counts from zero, or it would start out late.
  descartar(id) { this.abertas.set(id, { tipo: null, ...this.parar(id), ms: 0, suja: true, marca: NO_COMECO }); this.gravar(); }
  andando(id) { const m = this.abertas.get(id); return m?.tipo ? { tipo: m.tipo, ms: m.ms + this.correndo(id) } : null; }
  marca(id) { return this.abertas.get(id)?.marca || null; }
  // What already ran goes in too: turned off at once, `desde` would be ahead of the time that was kept.
  anotar(id, novo) { const corria = this.desde.has(id), m = this.parar(id); if (!m) return; if (corria) this.desde.set(id, this.agora()); m.marca = { ...m.marca, ...novo }; this.gravar(); }
  vaiContar(id) { return this.abertas.get(id)?.suja === false; } // it will be a sample when it ends
  amostras(tipo) { return [...this.feitas[tipo]]; }
}
