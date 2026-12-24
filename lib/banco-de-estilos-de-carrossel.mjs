// The student's carousel styles, in <dados>/estilos-carrossel/estilos.json. Each one has a folder with its versions (v1, v2…).
// { id, nome, nomeDele, versao: approved one or null, rascunho: { versao, estado, pedido, erro, sessao, feitas } | null }
// `referencia: true`: it starts from prints (lib/referencias-de-estilo.mjs); while they are being sent, its draft is 'juntando' and nobody works on it.
import fs from 'node:fs';
import path from 'node:path';
import { gravarInteiro, lerInteiro } from './gravar.mjs';

const vazio = () => ({ proximo: 1, padrao: null, estilos: [] });
const ID = /^e\d+$/;
export class BancoDeEstilosDeCarrossel {
  constructor(dados) { this.dir = path.join(dados, 'estilos-carrossel'); this.arq = path.join(this.dir, 'estilos.json'); this.dados = null; }
  ler() {
    if (this.dados) return this.dados;
    let texto; try { texto = lerInteiro(this.arq); } catch (e) { console.error('estilos de carrossel:', e.message); throw new Error('Não consegui abrir os seus estilos de carrossel agora. Espere um pouco e tente de novo.'); }
    if (texto === null) return (this.dados = vazio());
    try { const d = JSON.parse(texto); if (!Array.isArray(d?.estilos)) throw new Error('formato'); return (this.dados = { ...vazio(), ...d }); }
    catch {
      const copia = path.join(this.dir, `estilos-corrompido-${Date.now()}.json`); fs.renameSync(this.arq, copia); // set aside, never overwritten in silence
      console.error(`Não consegui ler os estilos de carrossel. Guardei o arquivo em ${copia} e comecei um novo.`);
      return (this.dados = vazio());
    }
  }
  mudar(fn) { const novo = structuredClone(this.ler()), r = fn(novo); fs.mkdirSync(this.dir, { recursive: true }); gravarInteiro(this.arq, JSON.stringify(novo, null, 2)); this.dados = novo; return structuredClone(r); }
  estilo(id) { const e = this.ler().estilos.find(x => x.id === id); return e ? structuredClone(e) : null; }
  mudarEstilo(id, campos) { return this.mudar(b => { const e = b.estilos.find(x => x.id === id); return e ? Object.assign(e, campos) : null; }); }
  mudarRascunho(id, campos) { return this.mudar(b => { const e = b.estilos.find(x => x.id === id); return e?.rascunho ? Object.assign(e.rascunho, campos) : null; }); }
  novo(estilo) { return this.mudar(b => { const e = { id: `e${b.proximo++}`, ...estilo }; b.estilos.unshift(e); return e; }); }
  tirar(id) {
    this.mudar(b => { b.estilos = b.estilos.filter(e => e.id !== id); if (b.padrao === id) b.padrao = b.estilos.find(e => e.versao)?.id || null; });
    fs.rmSync(this.pasta(id), { recursive: true, force: true });
  }
  pasta(id) { if (!ID.test(id)) throw new Error('Identificador de estilo inválido'); return path.join(this.dir, id); }
  pastaDaVersao(id, n) { return path.join(this.pasta(id), `v${Number(n)}`); }
}
