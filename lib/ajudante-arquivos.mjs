// The files of the program of the student's computer (lib/ajudante.mjs): the recordings she leaves in gravacoes/, the folder of each video, what comes down from
// the Oficina and what goes up. Hers are never moved, changed nor deleted. What comes from outside goes through a closed list: whoever
// breaks into the server must not be able to leave here a rule for the agent, a program, or an option in its command line.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EXTENSOES_VIDEO } from './caixa-de-entrada.mjs';
import { gravarInteiro, renomear } from './gravar.mjs';
import { digital, marcaDe, SemJeito } from './ajudante-conexao.mjs';
import { arquivosDoMaterial } from './material-do-video.mjs';
import { medirVideo } from './video.mjs';

const MAX_GRAVACOES = 500, SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const ESTILO = 'estilo-visual.md'; // inside edit/: the look that came with the job. The ones of the Máquina are hers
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
const lerPasta = p => { try { return fs.readdirSync(p); } catch { return []; } };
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
  usadas(videos) { return new Set(fs.readdirSync(videos).filter(n => SLUG.test(n)).map(n => lerJson(path.join(videos, n, DE_QUEM))?.id).filter(Boolean)); }
}

// ---- the folder of a video ----
// The recording of a video is never the same file as hers: a program that writes over one would change the other.
// A clone takes no space and no time, where the disk makes one. Node copies on the Mac even when asked for a clone, so there it is the system's cp.
const rodarCp = (de, para) => new Promise(ok => { execFile('/bin/cp', ['-c', de, para], e => ok(!e)); });
const emApfs = pasta => new Promise(ok => { execFile('/sbin/mount', ['-t', 'apfs'], (e, saida) => { const { dev } = fs.statSync(pasta); ok(!e && saida.split('\n').some(l => { try { return fs.statSync(/ on (.+) \(apfs[,)]/.exec(l)[1]).dev === dev; } catch { return false; } })); }); });
async function clonarArquivo(de, para) {
  const pasta = path.dirname(para); if (fs.statSync(de).dev !== fs.statSync(pasta).dev) return false;
  if (process.platform === 'darwin') return await emApfs(pasta) && rodarCp(de, para);
  try { await fs.promises.copyFile(de, para, fs.constants.COPYFILE_FICLONE_FORCE); return true; } catch { return false; }
}
const SOBRA = 20 * GB; // what has to be left after a copy: the edit itself needs room
const cabe = (pasta, n) => { try { const s = fs.statfsSync(pasta); return s.bavail * s.bsize >= n + SOBRA; } catch { return true; } };
// `ligar(marca)`: before the last way out, that is the same file with another name. From then on, hers changing means that the video lost its own.
async function trazerDela(de, para, { signal, aoCopiar = () => {}, aoLigar = () => {}, clonar = clonarArquivo, ligar }) {
  const parcial = `${para}.parcial`, antes = marcaDe(de); fs.rmSync(parcial, { force: true });
  const mudou = () => { if (marcaDe(de) !== antes) throw new SemJeito('A sua gravação mudou enquanto era copiada. Espere ela parar de mudar e tente de novo.'); };
  try {
    if (await clonar(de, parcial)) { mudou(); renomear(parcial, para); return; }
    fs.rmSync(parcial, { force: true });
    if (!cabe(path.dirname(para), fs.statSync(de).size)) try { ligar(antes); fs.linkSync(de, para); aoLigar(); return; } catch { ligar(null); } // another disk, or one without second names: the copy says whether it fits
    aoCopiar(); const { sha256 } = await digital(de, signal); await fs.promises.copyFile(de, parcial); fs.chmodSync(parcial, 0o644); const f = await fs.promises.open(parcial, 'r+'); try { await f.sync(); } finally { await f.close(); }
    if ((await digital(parcial, signal)).sha256 !== sha256) throw new SemJeito('A cópia da gravação não ficou igual. A sua continua onde estava. Tente de novo.'); mudou();
    renomear(parcial, para);
  } catch (e) { fs.rmSync(parcial, { force: true }); throw e; }
}

// Only matters when the video had to use hers: it changed since then, and what was cut no longer is what is there.
export function conferirGravacao(pasta, arquivo) {
  const n = lerJson(path.join(pasta, DE_QUEM)); if (!n?.ligada) return; let agora = null; try { agora = marcaDe(path.join(pasta, arquivo)); } catch {}
  if (agora !== n.ligada) throw new SemJeito(`A gravação "${n.nome}" mudou na sua pasta depois que este vídeo começou, e os cortes não servem mais pra ela. Crie um vídeo novo com a gravação de agora.`);
}
// What an edit that only looked at the recording leaves: made again in minutes. Anything else in a folder is work, or hers.
const SO_OLHOU = new Set(['escritorio.json', 'estado.json', 'painel-contexto.json', 'escolhas.json', 'plano-do-estilo.md', ESTILO, 'work']);
// A folder that went aside is only deleted when nothing is lost: her recording is still in her folder, and there is no work in there. It changes its name first, so
// what is left of a deletion cut in the middle is known for what it is. The names have a dot, that no video has.
function liberar(videos, id, gravacoes) {
  for (const n of lerPasta(videos)) {
    const p = path.join(videos, n);
    try {
      if (n.startsWith('.apagar-')) { fs.rmSync(p, { recursive: true, force: true }); continue; } if (!n.startsWith(`${id}.antes-`)) continue;
      const nota = lerJson(path.join(p, DE_QUEM)), veio = new Set(Object.values(lerJson(path.join(p, BAIXADOS)) ?? {}).map(x => x.em)), meu = m => /^bruto\.\w+(\.parcial)?$/.test(m) || [DE_QUEM, BAIXADOS, '.baixando', 'roteiro.md', '.DS_Store'].includes(m);
      const nada = fs.readdirSync(p).every(m => meu(m) || (m === 'edit' ? fs.readdirSync(path.join(p, m)).every(x => SO_OLHOU.has(x)) : Object.hasOwn(MIDIAS, m) && fs.readdirSync(path.join(p, m)).every(x => veio.has(`${m}/${x}`))));
      if (nota && nada && gravacoes.achar(nota.id)) { const fora = path.join(videos, `.apagar-${n}`); renomear(p, fora); fs.rmSync(fora, { recursive: true, force: true }); }
    } catch {} // not readable, or held by another program: it stays, and the next command tries again
  }
}
// Leaves videos/<id>/ with its own recording; hers stays where it is. Asked before each command. Only a job from the Oficina gets here, so its ficha exists.
export async function porGravacao({ videos, gravacoes, trabalho: { ficha, gravacao: g }, ...mais }) {
  const pasta = path.join(videos, ficha.id), destino = path.join(pasta, g.arquivo), de = g.de && path.join(videos, g.de), quem = p => lerJson(path.join(p, DE_QUEM))?.id, conferir = p => conferirGravacao(p, g.arquivo);
  // Another recording was here: the wrong one she took back, or the one of a video of another Oficina with the same name. Everything goes aside at once, because with
  // two recordings, or with the edit of the other, the engine would edit what she did not choose.
  if ((quem(pasta) ?? g.id) !== g.id || lerPasta(pasta).some(n => /^bruto\.\w+$/.test(n) && n !== g.arquivo)) { let n = 1; while (fs.existsSync(`${pasta}.antes-${n}`)) n++; renomear(pasta, `${pasta}.antes-${n}`); }
  if (existe(destino)) { conferir(pasta); return liberar(videos, ficha.id, gravacoes); }
  fs.mkdirSync(pasta, { recursive: true });
  const marcar = (ligada = null) => gravarInteiro(path.join(pasta, DE_QUEM), JSON.stringify({ id: g.id, nome: g.nome, ...(ligada && { ligada }) })), trazer = async arquivo => { marcar(); await trazerDela(arquivo, destino, { ...mais, ligar: marcar }); liberar(videos, ficha.id, gravacoes); };
  // "Editar de novo": the material of that video, and nothing of its edit. The recording comes last, because with it here the rest is taken as done.
  if (de && existe(path.join(de, g.arquivo))) {
    conferir(de); const veio = new Set(Object.values(lerJson(path.join(de, BAIXADOS)) ?? {}).map(x => x.em).filter(Boolean).map(em => path.join(de, em))); // what came from the Oficina comes down again, with the name it has there
    for (const n of fs.readdirSync(de)) if (n !== 'edit' && !n.startsWith('.') && !n.endsWith('.parcial') && n !== g.arquivo) await fs.promises.cp(path.join(de, n), path.join(pasta, n), { recursive: true, filter: x => !veio.has(x) });
    return trazer(path.join(de, g.arquivo));
  }
  const solta = gravacoes.achar(g.id); if (solta) return trazer(solta);
  // She deleted hers, and another video of this computer still has it.
  for (const n of fs.readdirSync(videos)) {
    const outra = path.join(videos, n), arquivo = path.join(outra, g.arquivo); if (outra === pasta || !existe(arquivo) || quem(outra) !== g.id) continue;
    conferir(outra); return trazer(arquivo);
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
const ESCOLHAS = 'edit/escolhas.json';
// A picture or a clip, by the path it has over there: only the folder and the extension go on from here.
function midiaDe(caminho) {
  const [, d, ext] = /^(imagens|broll)\/[^/\\\x00-\x1f]{0,250}[^/\\\x00-\x1f.](\.[a-z0-9]{2,5})$/i.exec(caminho) ?? [], e = ext?.toLowerCase(); return d && MIDIAS[d].exts.includes(e) ? { ...MIDIAS[d], d, ext: e } : null;
}
function comeca(arquivo) { const b = Buffer.alloc(12), f = fs.openSync(arquivo, 'r'); try { fs.readSync(f, b, 0, 12, 0); } finally { fs.closeSync(f); } return b; }
// Where a text goes, or null for a path that is not one of the few there are.
export function ondePor({ caminho, pasta }) {
  if (['roteiro.md', ESCOLHAS, 'edit/plano-do-estilo.md'].includes(caminho)) return path.join(pasta, caminho);
  return /^estilos-visuais\/[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(caminho) ? path.join(pasta, 'edit', ESTILO) : null;
}
const semLink = p => { try { return !fs.lstatSync(p).isSymbolicLink(); } catch { return true; } };
const DESCONHECIDO = 'A Oficina mandou um arquivo que este computador não conhece.';
// The whole list, before anything comes down. → each one with `para` (a text) or `midia`.
export function conferirDesce(desce, pasta) {
  if (desce.length > MAX_ARQUIVOS) throw new SemJeito(`Este vídeo tem arquivos demais pra este computador baixar (mais de ${MAX_ARQUIVOS}). Tire alguns na Oficina.`);
  const lugares = new Set(); let total = 0;
  return desce.map(d => {
    const { nome, caminho, tamanho } = d ?? {}, midia = typeof caminho === 'string' ? midiaDe(caminho) : null, para = typeof caminho === 'string' && !midia ? ondePor({ caminho, pasta }) : null, lugar = para ?? caminho;
    if ((!para && !midia) || lugares.has(lugar) || !/^[0-9a-f]{8,64}$/.test(nome) || !Number.isSafeInteger(tamanho) || tamanho < 0 || !semLink(midia ? path.join(pasta, midia.d) : path.dirname(para))) throw new SemJeito(DESCONHECIDO); lugares.add(lugar);
    if (tamanho > (midia?.limite ?? LIMITE_DO_TEXTO)) throw new SemJeito(`O arquivo "${path.posix.basename(caminho)}" é grande demais pra este computador baixar. Troque ele na Oficina.`);
    if ((total += tamanho) > LIMITE_DE_TUDO) throw new SemJeito('Os arquivos deste vídeo passam de 20 GB, e este computador não baixa tudo isso. Tire alguns na Oficina.');
    return { ...d, para, midia };
  });
}
// The choices of the panel, with the names the files have here. The agent types the name of a file in a Terminal: none of them comes from over there. How she
// called each one is still said, only as words, because it tells what is in it. `nomes`: path over there → path here.
function traduzirEscolhas(texto, { nomes, pasta, bruto }) {
  let e; try { e = JSON.parse(texto); } catch {} if (!e || typeof e !== 'object' || Array.isArray(e)) throw new SemJeito(DESCONHECIDO);
  const daqui = new Map([...nomes].map(([la, em]) => [la.normalize('NFC'), em])), lista = v => (Array.isArray(v) ? v : []).flatMap(c => daqui.get(typeof c === 'string' ? c.normalize('NFC') : null) ?? []);
  const audios = (Array.isArray(e.audios) ? e.audios : []).filter(a => typeof a?.arquivo === 'string' && /^\w[\w .-]*$/.test(a.arquivo) && existe(path.join(pasta, a.arquivo))).map(({ caminho, ...a }) => a); // the ones next to the recording
  const originais = Object.fromEntries([...nomes].map(([la, em]) => [em, path.posix.basename(la).normalize('NFC').replace(/[^\p{L}\p{N}_.-]+/gu, ' ').trim().slice(0, 80)]));
  return JSON.stringify({ ...e, ...('video' in e && { video: bruto }), ...('audios' in e && { audios }), ...('imagensEnviadas' in e && { imagensEnviadas: lista(e.imagensEnviadas) }), ...('brollEnviados' in e && { brollEnviados: lista(e.brollEnviados) }), ...(nomes.size && { nomesOriginais: originais }) }, null, 2);
}
export class ListaVelha extends Error {} // the files over there are not the ones of the list any more

// Brings what is new, and takes away what came down before and is not there any more. `baixar(nome, parcial, tamanho)`; `bruto`: the name of the recording here.
// A picture or a clip gets a name of ours (imagens/001.png), and keeps it for as long as it is in this video (`em`, in the record).
export async function baixarTudo({ pasta, bruto, desce, baixar }) {
  const registro = path.join(pasta, BAIXADOS), antes = lerJson(registro) ?? {}, agora = {}, daqui = p => { try { return marcaDe(p); } catch { return null; } }, lugar = (caminho, em) => (em ? path.join(pasta, em) : ondePor({ caminho, pasta }));
  const numeros = {}, novoNome = ({ d, ext }) => { numeros[d] ??= Math.max(0, ...[...Object.values(antes).map(x => x.em ?? ''), ...lerPasta(path.join(pasta, d)).map(n => `${d}/${n}`)].map(em => (em.startsWith(`${d}/`) ? Number(/^\d{3,6}(?=\.)/.exec(em.slice(d.length + 1))?.[0] ?? 0) : 0))); return `${d}/${String(++numeros[d]).padStart(3, '0')}${ext}`; };
  let escolhas = null;
  for (const { nome, caminho, tamanho, marca, midia } of conferirDesce(desce, pasta)) {
    const em = midia ? antes[caminho]?.em ?? novoNome(midia) : null, para = lugar(caminho, em);
    if (caminho !== ESCOLHAS && antes[caminho]?.marca === marca && antes[caminho].aqui === daqui(para)) { agora[caminho] = antes[caminho]; continue; } // the choices also change with the names
    fs.mkdirSync(path.dirname(para), { recursive: true }); fs.mkdirSync(path.join(pasta, '.baixando'), { recursive: true });
    const parcial = path.join(pasta, '.baixando', `${nome}-${createHash('sha256').update(String(marca)).digest('hex').slice(0, 12)}`);
    await baixar(nome, parcial, tamanho); let veio = -1; try { veio = fs.statSync(parcial).size; } catch {}
    if (veio !== tamanho) { fs.rmSync(parcial, { force: true }); throw new ListaVelha(); }
    if (midia && !midia.serve(comeca(parcial))) { fs.rmSync(parcial, { force: true }); throw new SemJeito(`O arquivo "${path.posix.basename(caminho)}" não é ${midia.nome}, mesmo com esse nome. Troque ele na Oficina.`); }
    if (caminho === ESCOLHAS) escolhas = fs.readFileSync(parcial, 'utf8'); else renomear(parcial, para);
    agora[caminho] = { marca, aqui: daqui(para), ...(em && { em }) }; gravarInteiro(registro, JSON.stringify({ ...antes, ...agora }));
  }
  if (escolhas !== null) gravarInteiro(path.join(pasta, ESCOLHAS), traduzirEscolhas(escolhas, { nomes: new Map(Object.entries(agora).filter(([, x]) => x.em).map(([caminho, x]) => [caminho, x.em])), pasta, bruto }));
  const ficam = new Set(Object.entries(agora).map(([caminho, x]) => lugar(caminho, x.em)));
  for (const [caminho, x] of Object.entries(antes)) { const para = lugar(caminho, x.em); if (para && !ficam.has(para)) fs.rmSync(para, { force: true }); }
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
