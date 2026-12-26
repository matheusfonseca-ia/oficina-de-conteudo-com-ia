// The files of the program of the student's computer (lib/ajudante.mjs): the recordings she leaves in gravacoes/, the folder of each video, what comes down from
// the Oficina and what goes up. Hers are never moved, changed nor deleted. What comes from outside goes through a closed list: whoever
// breaks into the server must not be able to leave here a rule for the agent, a program, or an option in its command line.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { EXTENSOES_VIDEO } from './caixa-de-entrada.mjs';
import { gravarInteiro, renomear } from './gravar.mjs';
import { digital, marcaDe, SemJeito } from './ajudante-conexao.mjs';
import { arquivosDoMaterial } from './material-do-video.mjs';
import { medirVideo } from './video.mjs';

const MAX_GRAVACOES = 500, SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const DE_QUEM = '.gravacao.json', BAIXADOS = '.baixados.json'; // inside the folder of a video: whose recording it has, and what came down to it
export const NAO_ACHEI = 'Não achei a gravação deste vídeo neste computador. Ponha ela de novo na pasta de gravações e crie o vídeo outra vez.';
const MB = 1024 * 1024, GB = 1024 * MB;
// Only an adjustment has words of hers. Whole books fit; what the AI cannot read at once it says itself.
const MAIOR_AJUSTE = 500_000, comandoServe = c => typeof c === 'string' && (['PREPARAR', 'ESCOLHAS_PRONTAS', 'EXPORTAR'].includes(c) || (/^REVISAR: \s*\S/.test(c) && c.length <= MAIOR_AJUSTE));
export const ajusteGrande = t => typeof t.comando === 'string' && t.comando.startsWith('REVISAR: ') && t.comando.length > MAIOR_AJUSTE;
// A conversation, as each agent names its own: it goes in the command line.
const DE_UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(?!\n)$/i, SESSOES = { claude: DE_UUID, codex: DE_UUID, opencode: /^ses_[A-Za-z0-9]{8,64}(?!\n)$/ }, sessaoServe = (v, motor) => typeof v === 'string' && SESSOES[motor].test(v);
// null: a new one. The one of another agent is of no use to this one, that reads the project instead.
export const sessaoDe = ({ sessao }, motor) => (sessaoServe(sessao, motor) ? sessao : null);

const existe = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const lerJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

// What came as a job, if all that is going to be a path or a command is what it should be.
export function conferirTrabalho(t) {
  const g = t?.gravacao, arquivo = typeof g?.arquivo === 'string' && /^bruto(\.\w+)$/.exec(g.arquivo)?.[1];
  return UUID.test(t?.id) && SLUG.test(t.ficha?.id) && (t.tipo === 'previa' || (t.tipo === 'edicao' && comandoServe(t.comando))) && (t.sessao === null || Object.keys(SESSOES).some(m => sessaoServe(t.sessao, m))) && EXTENSOES_VIDEO.includes(arquivo)
    && /^[\w-]{1,64}$/.test(g.id) && (g.de === null || SLUG.test(g.de)) && [t.desce, t.exige, t.aceita].every(Array.isArray) && [...t.exige, ...t.aceita].every(n => ONDE.has(n));
}

const SEM_PASTA = pasta => `Não achei a pasta de gravações do seu computador (${pasta}). Se ela fica em outro disco, ligue ele e tente de novo.`;

// ---- gravacoes/ ----
// Where she leaves them: a folder she can see, in her home, or the one of config.json (`gravacoes`) or of OFC_AJUDANTE_GRAVACOES. `dela`: she chose it.
export function pastaDasGravacoes({ env, dados }) {
  const casa = os.homedir(), dita = env.OFC_AJUDANTE_GRAVACOES || lerJson(path.join(dados, 'config.json'))?.gravacoes, dela = typeof dita === 'string' && !!dita.trim();
  return { pasta: dela ? path.resolve(casa, dita.trim().replace(/^~(?=[\\/]|$)/, casa)) : path.join(casa, 'Oficina de Conteudo', 'Gravacoes'), dela };
}
const OLHADAS = 6; // in a row, 2 s apart, with nothing moving: 10 s. A slow card stops for longer than one look
export class Gravacoes {
  constructor(pasta, { dela = false, medir = medirVideo } = {}) { Object.assign(this, { pasta, dela, medir, vistas: new Map(), duracoes: new Map() }); }
  // → whether the folder is there. One that she chose may be on a disk that is off: another one in its place would hide the recordings.
  garantir() { try { fs.mkdirSync(this.pasta, { recursive: !this.dela }); } catch {} return this.existe(); }
  existe() { try { return fs.statSync(this.pasta).isDirectory(); } catch { return false; } }
  // `id`: of the file, whatever its name. Two names of the same one are one recording.
  varrer() {
    const ids = new Set();
    return fs.readdirSync(this.pasta).sort().flatMap(nome => {
      if (nome.startsWith('.') || !EXTENSOES_VIDEO.includes(path.extname(nome).toLowerCase())) return [];
      const arquivo = path.join(this.pasta, nome); let s; try { s = fs.statSync(arquivo, { bigint: true }); } catch { return []; } if (!s.isFile() || !s.size) return [];
      const id = createHash('sha256').update([s.size, s.mtimeNs, s.ino].join('\n')).digest('hex').slice(0, 32); if (ids.has(id)) return []; ids.add(id); return [{ id, nome, tamanho: Number(s.size), arquivo }];
    });
  }
  // The ones that are whole: nothing moved for 10 s, and FFmpeg opens it as a video.
  async lista(signal) {
    const todas = this.varrer(), antes = this.vistas; this.vistas = new Map(todas.map(g => [g.id, (antes.get(g.id) ?? 0) + 1]));
    const l = []; this.ruins = [];
    for (const { arquivo, ...g } of todas) {
      if (this.vistas.get(g.id) < OLHADAS || l.length >= MAX_GRAVACOES) continue;
      if (!this.duracoes.has(g.id)) { let d = null; try { d = { duracao: (await this.medir(arquivo, { signal })).duracao || null }; } catch { signal?.throwIfAborted(); } this.duracoes.set(g.id, d); }
      const medida = this.duracoes.get(g.id); if (medida) l.push({ ...g, ...medida }); else this.ruins.push(g.nome);
    }
    return l;
  }
  // The names of the ones that stopped growing and are not a video.
  naoAbrem() { return this.ruins ?? []; }
  achar(id) { return this.existe() ? this.varrer().find(g => g.id === id)?.arquivo ?? null : null; }
  // The ones that are already in a video of this computer.
  usadas(videos) { return new Set(fs.readdirSync(videos).map(n => lerJson(path.join(videos, n, DE_QUEM))?.id).filter(Boolean)); }
}

// ---- the folder of a video ----
// A second name for the same file: no space, and hers may go away. On another disk, or where there are no second names, a copy that is only taken after it is
// read back and is the same.
async function repetir(de, para, { signal, aoCopiar = () => {} } = {}) {
  try { fs.linkSync(de, para); return; } catch (e) { if (e.code === 'EEXIST') return; }
  const parcial = `${para}.parcial`; aoCopiar();
  try {
    const antes = await digital(de, signal); await fs.promises.copyFile(de, parcial, fs.constants.COPYFILE_FICLONE); const f = await fs.promises.open(parcial, 'r+'); try { await f.sync(); } finally { await f.close(); }
    if ((await digital(parcial, signal)).sha256 !== antes.sha256 || marcaDe(de) !== antes.marca) throw new SemJeito('A cópia da gravação não ficou igual. A sua continua onde estava. Tente de novo.');
    renomear(parcial, para);
  } catch (e) { fs.rmSync(parcial, { force: true }); throw e; }
}

// Leaves videos/<id>/ with its recording, as a second name of the one in her folder, where it stays. Only a job from the Oficina gets here, so its ficha exists.
export async function porGravacao({ videos, gravacoes, trabalho: { ficha, gravacao: g }, ...mais }) {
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
    marcar(); return repetir(path.join(de, g.arquivo), destino, mais);
  }
  const solta = gravacoes.achar(g.id); if (solta) { marcar(); return repetir(solta, destino, mais); }
  // She deleted hers, and another video of this computer still has it.
  for (const n of fs.readdirSync(videos)) {
    const outra = path.join(videos, n), arquivo = path.join(outra, g.arquivo); if (outra === pasta || !existe(arquivo) || quem(outra) !== g.id) continue;
    marcar(); return repetir(arquivo, destino, mais);
  }
  throw new SemJeito(gravacoes.existe() ? NAO_ACHEI : SEM_PASTA(gravacoes.pasta));
}

// ---- what comes down ----
// The same extensions of the panel (motor/.../painel/servidor.mjs), and what is really inside.
const ftyp = b => (b.toString('latin1', 4, 8) === 'ftyp' ? (/^(avi[fs]|hei[cxmsf]|hev[cx]|mif1|msf1)$/.test(b.toString('latin1', 8, 12)) ? 'imagem' : 'video') : null);
const MIDIAS = {
  imagens: { exts: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.heic'], limite: 50 * MB, nome: 'uma imagem', serve: b => ['ffd8ff', '89504e'].includes(b.toString('hex', 0, 3)) || b.toString('latin1', 0, 4) === 'GIF8' || (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') || ftyp(b) === 'imagem' },
  broll: { exts: ['.mp4', '.mov', '.m4v', '.webm', '.mkv'], limite: 4 * GB, nome: 'um vídeo', serve: b => b.toString('hex', 0, 4) === '1a45dfa3' || ftyp(b) === 'video' || ['moov', 'mdat', 'wide', 'free', 'skip'].includes(b.toString('latin1', 4, 8)) },
};
const LIMITE_DO_TEXTO = 20 * MB, LIMITE_DE_TUDO = 20 * GB, MAX_ARQUIVOS = 500;
export const ESTILO = 'estilo-visual.md'; // inside edit/: the look that came with the job. The ones of the Máquina are hers
const midiaDe = caminho => MIDIAS[caminho.split('/')[0]];
function comeca(arquivo) { const b = Buffer.alloc(12), f = fs.openSync(arquivo, 'r'); try { fs.readSync(f, b, 0, 12, 0); } finally { fs.closeSync(f); } return b; }
// Where each file goes, or null for a path that is not one of the few there are.
export function ondePor({ caminho, pasta }) {
  if (['roteiro.md', 'edit/escolhas.json', 'edit/plano-do-estilo.md'].includes(caminho)) return path.join(pasta, caminho);
  if (/^estilos-visuais\/[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(caminho)) return path.join(pasta, 'edit', ESTILO);
  // No letter that turns the name around on the screen, and none of the names Windows keeps for itself.
  const [, d, nome] = /^(imagens|broll)\/([^/\\:*?"<>|\x00-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]{1,255})$/.exec(caminho) ?? [];
  return !nome || nome.startsWith('.') || /^(con|prn|aux|nul|com\d|lpt\d)\./i.test(nome) || !MIDIAS[d].exts.includes(path.extname(nome).toLowerCase()) ? null : path.join(pasta, d, nome);
}
const semLink = p => { try { return !fs.lstatSync(p).isSymbolicLink(); } catch { return true; } };
// The whole list, before anything comes down. → each one with `para`, where it goes.
export function conferirDesce(desce, pasta) {
  if (desce.length > MAX_ARQUIVOS) throw new SemJeito(`Este vídeo tem arquivos demais pra este computador baixar (mais de ${MAX_ARQUIVOS}). Tire alguns na Oficina.`);
  const lugares = new Set(); let total = 0;
  return desce.map(d => {
    const { nome, caminho, tamanho } = d ?? {}, para = typeof caminho === 'string' ? ondePor({ caminho, pasta }) : null, outro = path.basename(String(caminho));
    if (!para || !/^[0-9a-f]{8,64}$/.test(nome) || !Number.isSafeInteger(tamanho) || tamanho < 0 || !semLink(path.dirname(para))) throw new SemJeito('A Oficina mandou um arquivo que este computador não conhece.');
    if (tamanho > (midiaDe(caminho)?.limite ?? LIMITE_DO_TEXTO)) throw new SemJeito(`O arquivo "${outro}" é grande demais pra este computador baixar. Troque ele na Oficina.`);
    if ((total += tamanho) > LIMITE_DE_TUDO) throw new SemJeito('Os arquivos deste vídeo passam de 20 GB, e este computador não baixa tudo isso. Tire alguns na Oficina.');
    const lugar = para.normalize('NFC').toLowerCase(); if (lugares.has(lugar)) throw new SemJeito(`Dois arquivos deste vídeo têm o mesmo nome neste computador ("${outro}"). Troque o nome de um deles na Oficina.`); lugares.add(lugar); // two names on the server, one here
    return { ...d, para };
  });
}
export class ListaVelha extends Error {} // the files over there are not the ones of the list any more

// Brings what is new, and takes away what came down before and is not there any more. `baixar(nome, parcial, tamanho)`.
export async function baixarTudo({ pasta, desce, baixar }) {
  const registro = path.join(pasta, BAIXADOS), antes = lerJson(registro) ?? {}, agora = {}, daqui = p => { try { return marcaDe(p); } catch { return null; } };
  for (const { nome, caminho, tamanho, marca, para } of conferirDesce(desce, pasta)) {
    if (antes[caminho]?.marca === marca && antes[caminho].aqui === daqui(para)) { agora[caminho] = antes[caminho]; continue; }
    fs.mkdirSync(path.dirname(para), { recursive: true }); fs.mkdirSync(path.join(pasta, '.baixando'), { recursive: true });
    const parcial = path.join(pasta, '.baixando', `${nome}-${createHash('sha256').update(String(marca)).digest('hex').slice(0, 12)}`), midia = midiaDe(caminho);
    await baixar(nome, parcial, tamanho); let veio = -1; try { veio = fs.statSync(parcial).size; } catch {}
    if (veio !== tamanho) { fs.rmSync(parcial, { force: true }); throw new ListaVelha(); }
    if (midia && !midia.serve(comeca(parcial))) { fs.rmSync(parcial, { force: true }); throw new SemJeito(`O arquivo "${path.basename(caminho)}" não é ${midia.nome}, mesmo com esse nome. Troque ele na Oficina.`); }
    renomear(parcial, para); agora[caminho] = { marca, aqui: daqui(para) }; gravarInteiro(registro, JSON.stringify({ ...antes, ...agora }));
  }
  const ficam = new Set(Object.keys(agora).map(caminho => ondePor({ caminho, pasta })));
  for (const caminho of Object.keys(antes)) { const para = ondePor({ caminho, pasta }); if (para && !ficam.has(para)) fs.rmSync(para, { force: true }); }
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
