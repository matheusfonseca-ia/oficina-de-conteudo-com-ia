// The prints a student sends so that a style speaks the language of a carousel they admire. They are someone else's work: they live only in
// the folder of that style, in referencia/01.png…, under our own names, and go away with it. Never a photo for a slide, never in a version.
import fs from 'node:fs';
import path from 'node:path';
import { MAX_PRINTS, MIN_PRINTS } from './carrossel.mjs';
import { conferirArquivoDeFoto } from './fotos.mjs';

export { MAX_PRINTS, MIN_PRINTS };
export const QUANTOS_PRINTS = `Mande de ${MIN_PRINTS} a ${MAX_PRINTS} prints.`;
const NOME = /^(\d{2,})\.(?:png|jpg|webp)$/;
export const pastaDosPrints = pastaDoEstilo => path.join(pastaDoEstilo, 'referencia');

// What is on the disk, in the order it was sent → [{ n, arquivo, em }]. `n` never changes when another one is taken away; `em` is for the page's cache.
// A folder that does not open is never the same as an empty one: the next print would be saved over the first.
export function listarPrints(pastaDoEstilo) {
  const pasta = pastaDosPrints(pastaDoEstilo); let nomes; try { nomes = fs.readdirSync(pasta, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return []; console.error('prints:', e.message); throw new Error('Não consegui abrir a pasta dos prints deste estilo agora. Espere um pouco e tente de novo.'); }
  return nomes.filter(x => x.isFile() && NOME.test(x.name)).map(x => ({ n: Number(NOME.exec(x.name)[1]), arquivo: path.join(pasta, x.name) })).sort((a, b) => a.n - b.n)
    .flatMap(p => { try { return [{ ...p, em: Math.round(fs.statSync(p.arquivo).mtimeMs * 1000) }]; } catch { return []; } });
}
// `parcial`: the upload that just arrived. No waiting in here: that is what keeps ten as ten with several uploads at once.
export function guardarPrint(pastaDoEstilo, parcial) {
  const { tipo } = conferirArquivoDeFoto(parcial, 'print'), n = (listarPrints(pastaDoEstilo).at(-1)?.n || 0) + 1, pasta = pastaDosPrints(pastaDoEstilo);
  fs.mkdirSync(pasta, { recursive: true }); fs.renameSync(parcial, path.join(pasta, `${String(n).padStart(2, '0')}.${tipo}`));
}
// Someone may have changed a file by hand: only what still opens as an image goes on.
export const printsQueAbrem = prints => prints.filter(p => { try { conferirArquivoDeFoto(p.arquivo); return true; } catch (e) { console.error(`print ${path.basename(p.arquivo)}:`, e.message); return false; } });
// Fresh copies in the engine's folder → their names.
export function copiarPrints(prints, destino) {
  fs.rmSync(destino, { recursive: true, force: true }); fs.mkdirSync(destino, { recursive: true });
  return prints.map(p => { const nome = path.basename(p.arquivo); fs.copyFileSync(p.arquivo, path.join(destino, nome)); return nome; });
}
