// Slides → pictures + what is wrong with each one. The Oficina does it alone, with HyperFrames: nothing of the student's plan is spent.
import fs from 'node:fs';
import path from 'node:path';
import { ehDaWeb } from './carrossel.mjs';
import { chamarHyperframes } from './checagem.mjs';
import { gravarInteiro } from './gravar.mjs';
import { defeitosDe, FOLGA_DA_WEB } from './medir-slides.mjs';
import { digital, montarPagina } from './pagina-de-slides.mjs';
import { lerPNG } from './png.mjs';
import { rodar } from './video.mjs';

const TEMPO = 3 * 60_000, MARCA = 'OFC-MEDIDA ';
const SEM_RESPOSTA = 'O HyperFrames, que tira as imagens dos slides, não respondeu como devia. Rode de novo o instalador da Oficina (instalar.ps1 no Windows, instalar.sh no Mac).';

async function chamarPadrao(args, { cwd, signal }) {
  const c = chamarHyperframes(args), r = await rodar(c.cmd, c.args, { ...c.opcoes, cwd, signal, timeout: TEMPO, limite: 2_000_000, arvore: true });
  if (r.estourou) throw new Error('Tirar as imagens dos slides demorou demais e foi interrompido. Tente de novo.');
  return r;
}
// Some versions write a line before the JSON. The exit code says nothing here: `check` complains even when the measure is good.
function lerJSON(stdout) {
  const s = String(stdout || '');
  for (let i = s.indexOf('{'); i >= 0; i = s.indexOf('\n{', i) + 1 || -1) { try { return JSON.parse(s.slice(i)); } catch {} }
  throw new Error(SEM_RESPOSTA);
}

// By the name of the file, which is also what the fingerprint sees: the same picture is always judged the same way.
const folgaDe = imagem => (imagem && ehDaWeb(path.parse(imagem.arquivo).name) ? FOLGA_DA_WEB : undefined);

// One page, one try. → Map(index of the slide in `slides` → { png, defeitos, caixa }); who did not come out is not in it.
async function fotografar(pagina, slides, { pasta, signal, chamar }) {
  const quantos = slides.length;
  fs.rmSync(pasta, { recursive: true, force: true }); fs.mkdirSync(pasta, { recursive: true });
  for (const { de, nome } of pagina.arquivos) fs.copyFileSync(de, path.join(pasta, nome));
  fs.writeFileSync(path.join(pasta, 'index.html'), pagina.html);
  const tempos = Array.from({ length: quantos * 2 }, (_, i) => i + 0.5);
  // Only names of ours in the arguments: where npx needs a shell, they are joined into one line.
  const fotos = lerJSON((await chamar(['snapshot', '.', '--at', tempos.join(','), '--no-end', '--keep', '-o', 'fotos', '--json'], { cwd: pasta, signal })).stdout);
  signal?.throwIfAborted();
  const { runtime } = lerJSON((await chamar(['check', '.', '--at', '0.5', '--no-contrast', '--json'], { cwd: pasta, signal })).stdout);
  signal?.throwIfAborted();
  const medidas = new Map();
  for (const f of runtime?.findings || []) if (String(f?.message).startsWith(MARCA)) { try { const m = JSON.parse(f.message.slice(MARCA.length)); medidas.set(m.slide, m); } catch {} }
  const foto = t => {
    const dita = (Array.isArray(fotos.frames) ? fotos.frames : []).find(f => Math.abs(f?.time - t) < 0.01)?.path;
    for (const nome of [dita && path.basename(dita), `at-${t}s.png`]) { try { if (nome) return fs.readFileSync(path.join(pasta, 'fotos', nome)); } catch {} }
    return null;
  };
  const prontos = new Map();
  for (let i = 0; i < quantos; i++) {
    const png = foto(tempos[i * 2]), semTexto = foto(tempos[i * 2 + 1]), medida = medidas.get(i);
    if (png && semTexto && medida) prontos.set(i, { png, caixa: medida.visual?.caixa ?? null, defeitos: defeitosDe(medida, lerPNG(semTexto), lerPNG(png), slides[i].campos, { folga: folgaDe(slides[i].imagem), folgaDaSegunda: folgaDe(slides[i].segunda) }) });
  }
  return prontos;
}

// → [{ id, digital, defeitos, caixa }], in the order of `slides`. `caixa`: the space of the (first) image, [width, height] in px; null = the slide shows
// none, or it was measured by the 0.8.0, which did not keep it. Writes <digital>.png and <digital>.json into `pastaSaida`; what is already there is not made again.
export async function renderizar({ estilo, slides, fixos, posicoes, total, pastaSaida, pastaImagens, signal, chamar = chamarPadrao }) {
  const arq = (d, ext) => path.join(pastaSaida, `${d}.${ext}`), pasta = path.join(pastaSaida, '.montar');
  const lista = slides.map((slide, i) => ({ slide, posicao: posicoes[i], digital: digital(slide, { estilo, fixos, posicao: posicoes[i], total }) }));
  const lidos = new Map();
  const guardado = d => { try { return fs.existsSync(arq(d, 'png')) ? JSON.parse(fs.readFileSync(arq(d, 'json'), 'utf8')) : null; } catch { return null; } };
  for (const { digital: d } of lista) { const g = guardado(d); if (g?.defeitos) lidos.set(d, g); }
  const faltam = lista.filter((x, i) => !lidos.has(x.digital) && lista.findIndex(y => y.digital === x.digital) === i);
  const tentar = async quais => {
    const pagina = montarPagina({ estilo, slides: quais.map(x => x.slide), fixos, posicoes: quais.map(x => x.posicao), total, pastaImagens });
    for (const [i, { png, defeitos, caixa }] of await fotografar(pagina, quais.map(x => x.slide), { pasta, signal, chamar })) {
      const d = quais[i].digital;
      gravarInteiro(arq(d, 'png'), png); gravarInteiro(arq(d, 'json'), JSON.stringify({ defeitos, caixa })); // the measure last: with it, the picture is whole
      lidos.set(d, { defeitos, caixa });
    }
  };
  if (faltam.length) {
    fs.mkdirSync(pastaSaida, { recursive: true });
    try {
      await tentar(faltam);
      for (const x of faltam) {
        if (lidos.has(x.digital)) continue;
        await tentar([x]);
        if (!lidos.has(x.digital)) throw new Error(`A imagem do slide ${x.posicao} não saiu. Tente de novo; se continuar, rode de novo o instalador da Oficina.`);
      }
    } finally { try { fs.rmSync(pasta, { recursive: true, force: true }); } catch {} }
  }
  return lista.map(x => { const { defeitos, caixa = null } = lidos.get(x.digital); return { id: x.slide.id, digital: x.digital, defeitos, caixa }; });
}
