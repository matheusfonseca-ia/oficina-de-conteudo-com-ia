// "Editar de novo" and "Gravar também" on the disk. The version that exists is never lost: it keeps its MP4, its caption, its post and its numbers.
import fs from 'node:fs';
import path from 'node:path';
import { comoEditarDeNovo, ehCarrossel, fichaIrma, fichaRefeita, nomeDaVersao, separarVersao } from './ficha.mjs';
import { roteirosDe } from './angulos.mjs';
import { arquivosDoMaterial } from './material-do-video.mjs';
import { guardarRoteiro } from './runner-roteiro.mjs';

// What the put-away version still needs, besides its text: what "Guardar este estilo" reads.
const DO_VIDEO = ['plano.md', 'escolhas.json', 'painel-contexto.json', 'cores.json', 'relatorio.md'];
const temas = store => store.listar().map(f => f.tema);
const novaPasta = (store, texto) => { const id = store.novoIdDeTexto(texto), pasta = store.pasta(id); fs.mkdirSync(pasta, { recursive: true }); return { id, pasta }; };

// What the put-away version says, for its captions and for a carousel made from it. Failing here does not stop anything.
function guardarMaterial(pastaVideo, destino) {
  for (const { nome, real } of arquivosDoMaterial(pastaVideo)) {
    const para = path.join(destino, nome);
    try { fs.mkdirSync(path.dirname(para), { recursive: true }); fs.copyFileSync(real, para); }
    catch (e) { console.error('texto da versão guardada:', e.message); try { fs.rmSync(para, { force: true }); } catch {} }
  }
}

// One change: the project stays where it is (its paths and the conversation depend on the folder) and the finished video
// moves to a folder of its own. The MP4 is renamed, never copied: the next export writes a new file.
export function ajustarPronto({ store, ficha, texto }) {
  const { id, pasta } = novaPasta(store, `${ficha.tema || 'video'} guardado`), edit = path.join(store.pasta(ficha.id), 'edit'), destino = path.join(pasta, 'edit');
  let movido = false;
  try {
    const { guardada, nova } = separarVersao(ficha, { idDaGuardada: id, tema: nomeDaVersao(ficha.tema, temas(store)), texto });
    fs.mkdirSync(destino);
    for (const n of DO_VIDEO) if (fs.existsSync(path.join(edit, n))) fs.copyFileSync(path.join(edit, n), path.join(destino, n));
    guardarMaterial(store.pasta(ficha.id), destino);
    if (fs.existsSync(path.join(edit, 'final.mp4'))) { fs.renameSync(path.join(edit, 'final.mp4'), path.join(destino, 'final.mp4')); movido = true; }
    fs.rmSync(path.join(edit, 'miniatura.jpg'), { force: true });
    store.salvar(guardada);
    return store.salvar(nova);
  } catch (e) {
    if (movido) fs.renameSync(path.join(destino, 'final.mp4'), path.join(edit, 'final.mp4'));
    fs.rmSync(pasta, { recursive: true, force: true });
    throw e;
  }
}

// From the recording: a new video with the same material (recording, clips, pictures) and nothing of the edit.
export async function refazerVideo({ store, ficha }) {
  const motivo = comoEditarDeNovo(ficha).refazer, origem = store.pasta(ficha.semProjeto ? ficha.versaoDe : ficha.id);
  if (motivo) throw new Error(motivo);
  if (!ficha.bruto || !fs.existsSync(path.join(origem, ficha.bruto))) throw new Error('Não achei a gravação original na pasta deste vídeo. Mande ela de novo em "Já gravei".');
  const { id, pasta } = novaPasta(store, ficha.tema || 'video');
  try {
    for (const e of fs.readdirSync(origem, { withFileTypes: true })) {
      if (['edit', 'ficha.json'].includes(e.name) || e.name.startsWith('.')) continue;
      const de = path.join(origem, e.name), para = path.join(pasta, e.name);
      // The recording is never written to: a second name for the same file costs no space. Other disks and systems copy it.
      if (e.name === ficha.bruto) try { fs.linkSync(de, para); continue; } catch {}
      await fs.promises.cp(de, para, { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
    }
    const { etapa, dataPlanejada } = store.carregar(ficha.id); // copying takes a while: the day is the one of now
    return store.salvar(fichaRefeita({ ...ficha, etapa, dataPlanejada }, { id, tema: nomeDaVersao(ficha.tema, temas(store)) }));
  } catch (e) { fs.rmSync(pasta, { recursive: true, force: true }); throw e; }
}

// "Gravar também": another video with a script this one did not use. Nobody writes anything: it only waits for the recording. Asked twice, it is the
// same video, looked for by the place of the script in the list: its angle, there or here, may have changed since.
export function gravarTambem({ store, ficha, angulo, pular = [] }) {
  if (ehCarrossel(ficha)) throw new Error('Isso só existe num vídeo.');
  const numero = roteirosDe(ficha).findIndex(r => r.angulo === angulo), feita = numero >= 0 && angulo !== (ficha.angulo ?? null) && store.listar().find(f => f.irmaoDe === ficha.id && f.irmaoNumero === numero);
  if (feita) return feita;
  const previa = fichaIrma(ficha, { id: ficha.id, angulo, pular }), { id, pasta } = novaPasta(store, previa.tema); // refused before anything is created
  try { guardarRoteiro(pasta, previa.roteiro); return store.salvar({ ...previa, id }); }
  catch (e) { fs.rmSync(pasta, { recursive: true, force: true }); throw e; }
}
