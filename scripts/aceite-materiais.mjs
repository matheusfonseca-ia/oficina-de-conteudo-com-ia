// What the acceptance (aceite-carrossel.mjs) makes by itself, without the internet: the profile photo, the finished video, and what the fake run uses
// in place of the web (images) and of the student's folder (prints).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { criarFicha } from '../lib/ficha.mjs';
import { escreverPNG } from '../lib/png.mjs';
import { MAX_PRINTS, MIN_PRINTS } from '../lib/referencias-de-estilo.mjs';

// A head and shoulders in one colour, like the picture of whoever never sent one: it is nobody.
const TONS = { nutricionista: [[214, 226, 210], [92, 122, 96]], contabilidade: [[212, 220, 232], [84, 100, 128]], plantas: [[238, 218, 206], [158, 98, 76]] };
export function retrato(nome) {
  const [fundo, corpo] = TONS[nome] || [[222, 222, 222], [120, 120, 120]];
  return escreverPNG(640, 640, (x, y) => ((x - 320) ** 2 + (y - 245) ** 2 < 112 ** 2 || ((x - 320) / 215) ** 2 + ((y - 640) / 245) ** 2 < 1 ? corpo : fundo));
}

// → the id of a video already in Prontos: the MP4, what is said in it and the summary, as the export leaves them.
export function videoPronto(store, { tema, fala, resumo }) {
  const id = store.novoIdDeTexto(tema), edit = path.join(store.pasta(id), 'edit'), agora = Date.now(); fs.mkdirSync(edit, { recursive: true });
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=10', '-t', '3', '-pix_fmt', 'yuv420p', path.join(edit, 'final.mp4')], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`Não consegui fazer o vídeo de teste com o FFmpeg: ${r.error?.message || r.stderr}`);
  fs.writeFileSync(path.join(edit, 'transcricao.md'), `${fala}\n`); fs.writeFileSync(path.join(edit, 'resumo.md'), resumo);
  const ficha = criarFicha({ id, porta: 'bruto', tema, bruto: 'bruto.mp4', agora }); ficha.etapa = 'concluido'; ficha.historico.push({ em: agora, etapa: 'concluido', nota: 'vídeo do aceite' });
  store.salvar(ficha); return id;
}

// The files of the reference, in order of name, or the reason why they do not serve.
export function lerPrints(pasta) {
  let nomes; try { nomes = fs.readdirSync(pasta); } catch { throw new Error(`Não achei a pasta dos prints: ${pasta}`); }
  const l = nomes.filter(n => !n.startsWith('.') && /\.(png|jpe?g|webp)$/i.test(n)).sort((a, b) => a.localeCompare(b, 'pt', { numeric: true })).map(n => path.join(pasta, n));
  if (l.length < MIN_PRINTS || l.length > MAX_PRINTS) throw new Error(`A pasta dos prints precisa ter de ${MIN_PRINTS} a ${MAX_PRINTS} imagens (PNG, JPG ou WEBP). Achei ${l.length} em ${pasta}`);
  return l;
}

// ---- only with --falso ----
export function printsFalsos(pasta) {
  fs.mkdirSync(pasta, { recursive: true });
  for (const [i, cor] of [[196, 70, 40], [32, 60, 92], [230, 196, 88]].entries()) fs.writeFileSync(path.join(pasta, `print-${i + 1}.png`), escreverPNG(540, 675, (x, y) => (x > 50 && x < 420 && y > 90 && y < 90 + 60 * (i + 2) ? [250, 248, 240] : cor)));
  return pasta;
}
// What the fake Claude "finds": three pages for every slide with an odd number, so that some have an image and others do not; something of the owner's
// in the fourth; and, in the pages of the story, a sentence of the second slide that they do not have, which goes on being wrong after it is corrected.
export const BUSCA_FALSA = JSON.stringify({ BUSCAR: { slides: Array.from({ length: 60 }, (_, i) => i + 1).filter(n => n % 2).map(n => ({ id: `s${n}`, mostra: 'uma coisa de teste', enderecos: [1, 2, 3].map(k => `https://imagens.example.com/${n}/${k}`) })), fotoSua: [{ id: 's4', oque: 'o <b>kit</b>' }] },
  CONFERIR: { problemas: [{ slide: 's2', frase: 'E ele <i>parou</i> de entrar', oQueAPaginaDiz: 'O movimento da rua caiu.', gravidade: 'mais forte que a fonte' }], naoAbriu: [] } });
// In place of lib/baixar-imagem.mjs. The title is what a page out there could have, to see that nothing of it runs in the reading page.
export async function baixarSemInternet({ endereco, pasta, signal }) {
  signal?.throwIfAborted(); const h = crypto.createHash('sha1').update(endereco).digest('hex'), cor = [0, 2, 4].map(i => 60 + (parseInt(h.slice(i, i + 2), 16) >> 1)), arquivo = `web-${h.slice(0, 12)}.png`;
  fs.mkdirSync(pasta, { recursive: true }); fs.writeFileSync(path.join(pasta, arquivo), escreverPNG(1200, 1500, (x, y) => cor.map(v => Math.min(255, v + ((x + y) >> 5)))));
  return { arquivo, largura: 1200, altura: 1500, pagina: endereco, titulo: `<img src=x onerror="document.title='escapou'"> & "teste" ${endereco.slice(-3)}` };
}
