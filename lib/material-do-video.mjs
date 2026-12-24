// The text of a finished video, for a carousel: what is said in the final cut, or the next best thing. An AI or an older version wrote these
// files, so any of them may be missing, empty, broken or absurd: then the next one is tried, and nothing here throws.
import fs from 'node:fs';
import path from 'node:path';
import { roteiroEmTexto } from './runner-roteiro.mjs';

const MAIOR = 20 * 1024 * 1024; // hours of speech, word by word, are far below this
const TRECHO = 40; // words: a recording transcribed to less than this is a check of a few seconds, when there is something else to read
const CURTA = 80; // words: a speech smaller than this does not fill six slides
const NIVEIS = 3, MAX_PASTAS = 500; // how deep the engine puts its transcripts under edit/work, and how many folders are worth looking at

const limpo = t => t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
// A title alone is not a text; a \0 is a file in another encoding.
const comLetras = t => (/\p{L}/u.test(t.replace(/^\s*#.*$/gm, '')) && !t.includes('\0') ? t : null);
// "[Music]", "(risos)", "[Música de fundo]": what the transcriber heard and nobody said. With anything else inside, it is speech.
const SOM = '(?:m[úu]sicas?|music|ris(?:os?|adas?)|gargalhadas?|laugh(?:s|ter|ing)?|aplausos?|applause|palmas|clapping|sil[êe]ncio|silence|pausas?|pause|blank[_ ]?audio|inaud[íi]vel|inaudible|suspiros?|sighs?|tosse|cough(?:s|ing)?|ru[íi]dos?|barulhos?|noise|som|sound)';
const MARCA = new RegExp(`[[(]\\s*${SOM}(?:\\s+(?:(?:e|and)\\s+${SOM}|(?:de|ao) fundo|de abertura|de encerramento|da plateia|tocando|instrumental|animada|suave|playing))?[\\s.!…]*[\\])]`, 'giu');
const semMarcas = t => (t.search(MARCA) < 0 ? t : t.replace(MARCA, ' ').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim());
const emTexto = bruto => comLetras(limpo(bruto)), emFala = bruto => comLetras(semMarcas(limpo(bruto)));
// The transcript is a list of { id, text, start, end }.
const daLista = bruto => { const l = JSON.parse(limpo(bruto)); return Array.isArray(l) ? comLetras(semMarcas(l.map(x => (typeof x?.text === 'string' ? x.text : '')).join(' ').replace(/\s+/g, ' ').trim())) : null; };
const palavras = t => t.match(/\S*[\p{L}\p{N}]\S*/gu)?.length || 0;
const doRoteiro = r => (r?.gancho && Array.isArray(r.desenvolvimento) && r.desenvolvimento.length ? roteiroEmTexto(r).trim() : null);

// The real path of a file or folder, or null when a link leads out of the folder of the video. Throws when it is not there.
function dentroDe(pasta, arquivo) {
  const real = fs.realpathSync(arquivo), rel = path.relative(fs.realpathSync(pasta), real);
  return rel && rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel) ? real : null;
}
const olhar = arquivo => { try { const s = fs.statSync(arquivo); return s.isFile() && s.size > 0 && s.size <= MAIOR ? s : null; } catch { return null; } };
const vistos = new Map(); // file → { quando, tamanho, vale }: whether it had a text, for as long as it does not change
function ler(pasta, arquivo, comoLer) {
  const s = olhar(arquivo); if (!s) return null;
  let bruto; try { const real = dentroDe(pasta, arquivo); bruto = real && fs.readFileSync(real, 'utf8'); } catch { return null; } // held by another program: not remembered, so it is tried again
  let texto = null; try { texto = bruto && comoLer(bruto); } catch {}
  vistos.set(arquivo, { quando: s.mtimeMs, tamanho: s.size, vale: !!texto }); return texto;
}
function temTexto(pasta, arquivo, comoLer) {
  const s = olhar(arquivo), v = s && vistos.get(arquivo); if (!s) return false;
  return v && v.quando === s.mtimeMs && v.tamanho === s.size ? v.vale : !!ler(pasta, arquivo, comoLer);
}

const listadas = new Map(); // folder → { quando, pastas, tem }: a folder is only listed again after something comes in or goes out
function listar(pasta) {
  const quando = fs.statSync(pasta).mtimeMs, antes = listadas.get(pasta); if (antes?.quando === quando) return antes;
  const l = fs.readdirSync(pasta, { withFileTypes: true }); // a link is neither a folder nor a file here
  const agora = { quando, pastas: l.filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules').map(e => path.join(pasta, e.name)), tem: l.some(e => e.isFile() && e.name === 'transcript.json') };
  listadas.set(pasta, agora); return agora;
}
// Every transcript.json under edit/work: the engine has no fixed place for it.
function transcritos(pastaVideo) {
  const work = path.join(pastaVideo, 'edit', 'work'), achados = []; let nivel = []; try { if (dentroDe(pastaVideo, work)) nivel = [work]; } catch {}
  for (let n = 0, olhadas = 0; n <= NIVEIS && nivel.length; n++) {
    const abaixo = [];
    for (const p of nivel) { if (olhadas++ >= MAX_PASTAS) return achados; try { const { pastas, tem } = listar(p); if (tem) achados.push(path.join(p, 'transcript.json')); abaixo.push(...pastas); } catch {} }
    nivel = abaixo;
  }
  return achados;
}
// The recording is the one with the most words; the others are checks of a few seconds. → { arquivo, texto, n } or null
function gravacao(pastaVideo) {
  let maior = null;
  for (const arquivo of transcritos(pastaVideo)) {
    const texto = ler(pastaVideo, arquivo, daLista); if (!texto) continue;
    const n = palavras(texto), quando = olhar(arquivo)?.mtimeMs ?? 0; if (!maior || n > maior.n || (n === maior.n && quando > maior.quando)) maior = { arquivo, texto, n, quando };
  }
  return maior;
}
const FINAL = 'transcricao.md', noEdit = (pastaVideo, nome) => path.join(pastaVideo, 'edit', nome);

// → { de, texto, minimo } or null, from the best source to the worst. `minimo`: how few slides it can fill.
export function materialDoVideo({ pastaVideo, ficha }) {
  const daFala = (de, texto) => ({ de, texto, minimo: palavras(texto) < CURTA ? 4 : 6 }), final = ler(pastaVideo, noEdit(pastaVideo, FINAL), emFala); if (final) return daFala('transcricao', final);
  const bruta = gravacao(pastaVideo); if (bruta?.n >= TRECHO) return daFala('bruto', bruta.texto);
  const roteiro = doRoteiro(ficha.roteiro); if (roteiro) return { de: 'roteiro', texto: roteiro, minimo: 6 };
  const resumo = ler(pastaVideo, noEdit(pastaVideo, 'resumo.md'), emTexto); if (resumo) return { de: 'resumo', texto: resumo, minimo: 4 };
  return bruta ? daFala('bruto', bruta.texto) : null;
}
// The same question without the text, cheap enough for every lap of the page: files are only read again after they change, and the folders of the
// work are only looked at when there is nothing else.
export const temMaterial = ({ pastaVideo, ficha }) => temTexto(pastaVideo, noEdit(pastaVideo, FINAL), emFala) || !!doRoteiro(ficha.roteiro) || temTexto(pastaVideo, noEdit(pastaVideo, 'resumo.md'), emTexto)
  || transcritos(pastaVideo).some(a => temTexto(pastaVideo, a, daLista));
// The files a copy of this video needs to go on having its text: [{ nome, real }], `nome` inside edit/. Only regular files from inside the folder.
export function arquivosDoMaterial(pastaVideo) {
  return [noEdit(pastaVideo, FINAL), gravacao(pastaVideo)?.arquivo, noEdit(pastaVideo, 'resumo.md')].filter(a => a && olhar(a)).flatMap(a => { try { const real = dentroDe(pastaVideo, a); return real ? [{ nome: path.relative(path.join(pastaVideo, 'edit'), a), real }] : []; } catch { return []; } });
}
