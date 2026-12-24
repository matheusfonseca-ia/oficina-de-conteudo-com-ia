// The student's brand for the carousels: up to 4 colours, one font, the logo and, for the Tweet, the profile photo and the name.
// Everything is optional; the @ comes from the profile, and so does the name when none was chosen here.
import fs from 'node:fs';
import path from 'node:path';
import { limparEnquadramento, VISUAIS } from './carrossel.mjs';
import { lerCerebro } from './cerebro.mjs';
import { conferirFoto, MAX_FOTO_MB, tipoDaImagem } from './fotos.mjs';
import { gravarInteiro, lerInteiro } from './gravar.mjs';
import { FONTES, FONTE_DO_ALUNO } from './pagina-de-slides.mjs';

export { FONTES };
export const MAX_CORES = 4;
const MB = 1024 * 1024, LOGOS = ['logo.png', 'logo.jpg', 'logo.webp'], RETRATOS = ['foto.png', 'foto.jpg', 'foto.webp'];

function corDe(v) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v).trim());
  if (!m) throw new Error('Escreva cada cor assim: #1A2B3C.');
  return `#${m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]}`.toLowerCase();
}
function tipoDaFonte(b) {
  const quatro = b.subarray(0, 4).toString('latin1');
  return quatro === 'OTTO' ? 'otf' : quatro === 'wOF2' ? 'woff2' : quatro === 'true' || quatro === '\0\x01\0\0' ? 'ttf' : null;
}

export class Marca {
  constructor(dados) { this.dir = path.join(dados, 'marca'); this.arq = path.join(this.dir, 'marca.json'); this.rev = 0; }
  arqLogo() { return LOGOS.map(l => path.join(this.dir, l)).find(a => fs.existsSync(a)) || null; }
  arqFoto() { return RETRATOS.map(f => path.join(this.dir, f)).find(a => fs.existsSync(a)) || null; }
  arqFonte() { return FONTE_DO_ALUNO.map(f => path.join(this.dir, f)).find(a => fs.existsSync(a)) || null; }
  guardado() { try { return JSON.parse(lerInteiro(this.arq)) || {}; } catch (e) { if (e instanceof SyntaxError) return {}; throw e; } }
  // `foto`: how the profile photo is cropped, or null while there is none. `ultimoVisual`: of the last carousel asked for, or null before the first.
  ler() {
    const g = this.guardado(), minhaFonte = !!this.arqFonte();
    return { cores: Array.isArray(g.cores) ? g.cores : [], fonte: g.fonte === 'minha' ? (minhaFonte ? 'minha' : null) : FONTES.some(f => f.id === g.fonte) ? g.fonte : null, minhaFonte, logo: !!this.arqLogo(), palavra: typeof g.palavra === 'string' ? g.palavra : '',
      foto: this.arqFoto() ? limparEnquadramento(g.foto) : null, nomeNoTweet: typeof g.nomeNoTweet === 'string' ? g.nomeNoTweet : '',
      ultimoVisual: typeof g.ultimoVisual === 'string' && Object.hasOwn(VISUAIS, g.ultimoVisual) ? g.ultimoVisual : null };
  }
  gravar(campos) { fs.mkdirSync(this.dir, { recursive: true }); gravarInteiro(this.arq, JSON.stringify({ ...this.guardado(), ...campos }, null, 2)); this.rev++; return this.ler(); }
  // Only what came changes: the colours and the font are saved in one place, the photo and the name in another.
  salvar(corpo) {
    const cores = [...new Set((Array.isArray(corpo?.cores) ? corpo.cores : []).filter(c => String(c ?? '').trim()).map(corDe))], fonte = corpo?.fonte || null;
    if (cores.length > MAX_CORES || corpo?.cores?.length > MAX_CORES) throw new Error(`A marca pode ter até ${MAX_CORES} cores.`);
    if (fonte === 'minha' && !this.arqFonte()) throw new Error('Mande primeiro o arquivo da sua fonte.');
    if (fonte && fonte !== 'minha' && !FONTES.some(f => f.id === fonte)) throw new Error('Essa fonte não está na lista.');
    const { foto, nomeNoTweet } = corpo || {};
    return this.gravar({ ...(corpo?.cores !== undefined && { cores }), ...(corpo?.fonte !== undefined && { fonte }), ...(foto && { foto: limparEnquadramento(foto) }), ...(typeof nomeNoTweet === 'string' && { nomeNoTweet: nomeNoTweet.replace(/\s+/g, ' ').trim() }) });
  }
  // `parcial`: the upload that just arrived. It becomes ours only after its first bytes say what it is.
  receber(parcial, limite, nomes, qual) {
    const ext = qual(fs.readFileSync(parcial)), destino = `${nomes[0].split('.')[0]}.${ext}`;
    if (fs.statSync(parcial).size > limite * MB) throw new Error(`Esse arquivo é grande demais. O limite é de ${limite} MB.`);
    fs.mkdirSync(this.dir, { recursive: true });
    fs.renameSync(parcial, path.join(this.dir, destino));
    for (const n of nomes) if (n !== destino) fs.rmSync(path.join(this.dir, n), { force: true });
  }
  guardarLogo(parcial) {
    this.receber(parcial, 5, LOGOS, b => { const t = tipoDaImagem(b); if (!t) throw new Error('Mande o logo em JPG, PNG ou WEBP.'); return t; });
    this.rev++; return this.ler();
  }
  tirarLogo() { for (const l of LOGOS) fs.rmSync(path.join(this.dir, l), { force: true }); this.rev++; return this.ler(); }
  guardarFoto(parcial) { this.receber(parcial, MAX_FOTO_MB, RETRATOS, b => conferirFoto(b).tipo); return this.gravar({ foto: null }); }
  tirarFoto() { for (const f of RETRATOS) fs.rmSync(path.join(this.dir, f), { force: true }); this.rev++; return this.ler(); }
  guardarFonte(parcial) {
    this.receber(parcial, 10, FONTE_DO_ALUNO, b => { const t = tipoDaFonte(b); if (!t) throw new Error('Mande a fonte em TTF, OTF ou WOFF2.'); return t; });
    return this.gravar({ fonte: 'minha' });
  }
  // What goes on the slides by itself. Never sent to the AI as the student's name.
  fixos(cerebroDir) {
    const { perfil } = lerCerebro(cerebroDir), { foto, nomeNoTweet } = this.ler();
    return { arroba: perfil?.instagram || '', logo: this.arqLogo(), nome: nomeNoTweet || perfil?.nome || '', foto: this.arqFoto(), recorte: foto };
  }
  guardarVisual(visual) { return this.gravar({ ultimoVisual: visual }); }
  guardarPalavra(palavra) { return this.gravar({ palavra: String(palavra ?? '').slice(0, 60) }); }
}
