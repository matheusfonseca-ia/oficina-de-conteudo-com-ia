// The files of the program of the student's computer (lib/ajudante.mjs): the recordings she leaves in gravacoes/, the folder of each video, what comes down from
// the Oficina and what goes up. A recording is never deleted: it is moved, or gets a second name. The names that come from outside go through a closed list.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { EXTENSOES_VIDEO } from './caixa-de-entrada.mjs';
import { gravarInteiro, renomear } from './gravar.mjs';
import { SemJeito } from './ajudante-conexao.mjs';
import { arquivosDoMaterial } from './material-do-video.mjs';
import { medirVideo } from './video.mjs';

const MAX_GRAVACOES = 500, SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const DE_QUEM = '.gravacao.json', BAIXADOS = '.baixados.json'; // inside the folder of a video: whose recording it has, and what came down to it
export const NAO_ACHEI = 'Não achei a gravação deste vídeo neste computador. Ponha ela de novo na pasta de gravações e crie o vídeo outra vez.';
const COMANDO = /^(PREPARAR|ESCOLHAS_PRONTAS|REVISAR|EXPORTAR)\b/;

const existe = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const lerJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

// What came as a job, if all that is going to be a path or a command is what it should be.
export function conferirTrabalho(t) {
  const g = t?.gravacao, arquivo = typeof g?.arquivo === 'string' && /^bruto(\.\w+)$/.exec(g.arquivo)?.[1];
  return UUID.test(t?.id) && SLUG.test(t.ficha?.id) && (t.tipo === 'previa' || (t.tipo === 'edicao' && COMANDO.test(t.comando))) && EXTENSOES_VIDEO.includes(arquivo)
    && /^[\w-]{1,64}$/.test(g.id) && (g.de === null || SLUG.test(g.de)) && [t.desce, t.exige, t.aceita].every(Array.isArray) && [...t.exige, ...t.aceita].every(n => ONDE.has(n));
}

const SEM_PASTA = pasta => `Não achei a pasta de gravações do seu computador (${pasta}). Se ela fica em outro disco, ligue ele e tente de novo.`;

// ---- gravacoes/ ----
// Where she leaves them: a folder she can see, in her home, or the one of config.json (`gravacoes`) or of OFC_AJUDANTE_GRAVACOES. `dela`: she chose it.
export function pastaDasGravacoes({ env, dados }) {
  const casa = os.homedir(), dita = env.OFC_AJUDANTE_GRAVACOES || lerJson(path.join(dados, 'config.json'))?.gravacoes, dela = typeof dita === 'string' && !!dita.trim();
  return { pasta: dela ? path.resolve(casa, dita.trim().replace(/^~(?=[\\/]|$)/, casa)) : path.join(casa, 'Oficina de Conteudo', 'Gravacoes'), dela };
}
export class Gravacoes {
  constructor(pasta, { dela = false } = {}) { this.pasta = pasta; this.dela = dela; this.vistas = new Set(); this.duracoes = new Map(); }
  // → whether the folder is there. One that she chose may be on a disk that is off: another one in its place would hide the recordings.
  garantir() { try { fs.mkdirSync(this.pasta, { recursive: !this.dela }); } catch {} return this.existe(); }
  existe() { try { return fs.statSync(this.pasta).isDirectory(); } catch { return false; } }
  varrer() {
    return fs.readdirSync(this.pasta).sort().flatMap(nome => {
      if (nome.startsWith('.') || !EXTENSOES_VIDEO.includes(path.extname(nome).toLowerCase())) return [];
      const arquivo = path.join(this.pasta, nome); let s; try { s = fs.statSync(arquivo, { bigint: true }); } catch { return []; }
      return s.isFile() && s.size ? [{ id: createHash('sha256').update([nome, s.size, s.mtimeNs, s.ino].join('\n')).digest('hex').slice(0, 32), nome, tamanho: Number(s.size), arquivo }] : [];
    });
  }
  // The ones that are whole: the size and the date have not moved since the last look, and it opens (Windows holds a file while it is copied).
  olhar() {
    const todas = this.varrer(), antes = this.vistas; this.vistas = new Set(todas.map(g => g.id));
    return todas.filter(g => { if (!antes.has(g.id)) return false; try { fs.closeSync(fs.openSync(g.arquivo, 'r')); return true; } catch { return false; } }).slice(0, MAX_GRAVACOES);
  }
  async lista(signal) {
    const l = [];
    for (const { arquivo, ...g } of this.olhar()) {
      if (!this.duracoes.has(g.id)) { let d = null; try { d = (await medirVideo(arquivo, { signal })).duracao || null; } catch { signal?.throwIfAborted(); } this.duracoes.set(g.id, d); }
      l.push({ ...g, duracao: this.duracoes.get(g.id) });
    }
    return l;
  }
  achar(id) { return this.existe() ? this.varrer().find(g => g.id === id)?.arquivo ?? null : null; }
}

// ---- the folder of a video ----
// Another name for the same file: gigabytes are not copied. Other disks, and systems without it, copy.
async function repetir(de, para) {
  try { fs.linkSync(de, para); return; } catch (e) { if (e.code === 'EEXIST') return; }
  await copiar(de, para);
}
async function copiar(de, para) {
  const parcial = `${para}.parcial`;
  try {
    await fs.promises.copyFile(de, parcial, fs.constants.COPYFILE_FICLONE); const f = await fs.promises.open(parcial, 'r+'); try { await f.sync(); } finally { await f.close(); }
    if (fs.statSync(parcial).size !== fs.statSync(de).size) throw new SemJeito('A gravação não foi copiada inteira pra pasta do vídeo. Ela continua onde estava. Tente de novo.');
    renomear(parcial, para);
  } catch (e) { fs.rmSync(parcial, { force: true }); throw e; }
}
// Between disks the first one only goes after the other is whole, and on the disk.
async function levar(de, para) {
  try { renomear(de, para); } catch (e) { if (e.code !== 'EXDEV') throw e; await copiar(de, para); fs.rmSync(de, { force: true }); }
}

// Leaves videos/<id>/ with its recording. Only a job from the Oficina gets here, so its ficha exists: this is when a recording leaves gravacoes/.
export async function porGravacao({ videos, gravacoes, trabalho: { ficha, gravacao: g } }) {
  const pasta = path.join(videos, ficha.id), destino = path.join(pasta, g.arquivo), de = g.de && path.join(videos, g.de), quem = p => lerJson(path.join(p, DE_QUEM))?.id;
  if (existe(destino)) {
    if ((quem(pasta) ?? g.id) === g.id) return;
    let n = 1; while (fs.existsSync(`${pasta}-antes-${n}`)) n++; renomear(pasta, `${pasta}-antes-${n}`); // a video of another Oficina, that happens to have the same name
  }
  fs.mkdirSync(pasta, { recursive: true });
  const marcar = () => gravarInteiro(path.join(pasta, DE_QUEM), JSON.stringify({ id: g.id, nome: g.nome }));
  // "Editar de novo": the material of that video, and nothing of its edit. The recording comes last, because with it here the rest is taken as done.
  if (de && existe(path.join(de, g.arquivo))) {
    for (const n of fs.readdirSync(de)) if (n !== 'edit' && !n.startsWith('.') && !n.endsWith('.parcial') && n !== g.arquivo) await fs.promises.cp(path.join(de, n), path.join(pasta, n), { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
    marcar(); return repetir(path.join(de, g.arquivo), destino);
  }
  const solta = gravacoes.achar(g.id); if (solta) { marcar(); return levar(solta, destino); }
  // It is already in the folder of another video: she gave that one up and used the same recording in this one.
  for (const n of fs.readdirSync(videos)) {
    const outra = path.join(videos, n), arquivo = path.join(outra, g.arquivo); if (outra === pasta || !existe(arquivo) || quem(outra) !== g.id) continue;
    marcar(); return repetir(arquivo, destino);
  }
  throw new SemJeito(gravacoes.existe() ? NAO_ACHEI : SEM_PASTA(gravacoes.pasta));
}

// ---- what comes down ----
// Where each file goes, or null for a path that is not one of the few there are.
export function ondePor({ caminho, pasta, maquinaDir }) {
  if (['roteiro.md', 'edit/escolhas.json', 'edit/plano-do-estilo.md'].includes(caminho)) return path.join(pasta, caminho);
  const [, d, nome] = /^(imagens|broll|estilos-visuais)\/([^/\\:*?"<>|\x00-\x1f]{1,255})$/.exec(caminho) ?? [];
  if (!nome || nome.startsWith('.') || /[. ]$/.test(nome)) return null;
  return d !== 'estilos-visuais' ? path.join(pasta, d, nome) : /^[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(nome) ? path.join(maquinaDir, d, nome) : null;
}
const semLink = p => { try { return !fs.lstatSync(p).isSymbolicLink(); } catch { return true; } };
export class ListaVelha extends Error {} // the files over there are not the ones of the list any more

// Brings what is new, and takes away what came down before and is not there any more. `baixar(nome, parcial, tamanho)`; `guardados`: where a look of hers that has the same name goes.
export async function baixarTudo({ pasta, maquinaDir, desce, baixar, guardados }) {
  const registro = path.join(pasta, BAIXADOS), antes = lerJson(registro) ?? {}, agora = {}, daqui = p => { try { const s = fs.statSync(p); return `${s.size}-${s.mtimeMs}`; } catch { return null; } };
  for (const { nome, caminho, tamanho, marca } of desce) {
    const para = typeof caminho === 'string' ? ondePor({ caminho, pasta, maquinaDir }) : null;
    if (!para || !/^[0-9a-f]{8,64}$/.test(nome) || !Number.isSafeInteger(tamanho) || !semLink(path.dirname(para))) throw new SemJeito('A Oficina mandou um arquivo que este computador não conhece.');
    if (antes[caminho]?.marca === marca && antes[caminho].aqui === daqui(para)) { agora[caminho] = antes[caminho]; continue; }
    fs.mkdirSync(path.dirname(para), { recursive: true }); fs.mkdirSync(path.join(pasta, '.baixando'), { recursive: true });
    const parcial = path.join(pasta, '.baixando', `${nome}-${createHash('sha256').update(String(marca)).digest('hex').slice(0, 12)}`);
    await baixar(nome, parcial, tamanho); let veio = -1; try { veio = fs.statSync(parcial).size; } catch {}
    if (veio !== tamanho) { fs.rmSync(parcial, { force: true }); throw new ListaVelha(); }
    if (caminho.startsWith('estilos-visuais/') && existe(para) && !fs.readFileSync(para).equals(fs.readFileSync(parcial))) { fs.mkdirSync(guardados, { recursive: true }); fs.copyFileSync(para, path.join(guardados, `${Date.now()}-${path.basename(para)}`)); }
    await levar(parcial, para); agora[caminho] = { marca, aqui: daqui(para) }; gravarInteiro(registro, JSON.stringify({ ...antes, ...agora }));
  }
  for (const caminho of Object.keys(antes)) { const para = !agora[caminho] && !caminho.startsWith('estilos-visuais/') && ondePor({ caminho, pasta, maquinaDir }); if (para) fs.rmSync(para, { force: true }); }
  gravarInteiro(registro, JSON.stringify(agora)); fs.rmSync(path.join(pasta, '.baixando'), { recursive: true, force: true });
}

// ---- what goes up ----
// name → where it is, inside edit/. The recording and the project have no name here.
export const ONDE = new Map(['painel-contexto.json', 'plano.md', 'cores.json', 'relatorio.md', 'resumo.md', 'transcricao.md', 'miniatura.jpg', 'final.mp4', 'previa.mp4', 'transcript.json'].map(n => [n, n]));
// The file for one of these names, or null: missing, empty, or a link to somewhere else.
export function praEnviar(pasta, nome) {
  const arquivo = nome === 'transcript.json' ? arquivosDoMaterial(pasta).find(a => path.basename(a.real) === nome)?.real : path.join(pasta, 'edit', nome);
  try { const s = fs.lstatSync(arquivo); return s.isFile() && s.size ? arquivo : null; } catch { return null; }
}
