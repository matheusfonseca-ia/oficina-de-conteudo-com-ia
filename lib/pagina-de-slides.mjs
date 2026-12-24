// The page HyperFrames takes the pictures of: the style's templates filled in with each slide, one second per slide.
// Every slide goes in twice, the second time with see-through letters: that one is only for measuring the contrast.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AJUSTES_PADRAO, ALTURA, LARGURA, limitesDoEstilo, limparCampos, faltaTexto, TIPOS } from './carrossel.mjs';
import { escrever, lerDesenho, limparCSS, limparMolde } from './limpar-visual.mjs';

const DAS_FONTES = path.join(import.meta.dirname, '..', 'motor', 'oficina-de-conteudo-motor', 'efeitos', 'fonts');
// The fonts the Oficina already ships with (free licence).
export const FONTES = [['anton', 'Anton', 'Anton-Regular'], ['archivo-black', 'Archivo Black', 'ArchivoBlack-Regular'], ['instrument-serif', 'Instrument Serif itálica', 'InstrumentSerif-Italic'], ['inter', 'Inter', 'Inter'], ['montserrat', 'Montserrat', 'Montserrat'],
  ['permanent-marker', 'Permanent Marker', 'PermanentMarker-Regular'], ['playfair', 'Playfair Display', 'PlayfairDisplay'], ['playfair-italica', 'Playfair Display itálica', 'PlayfairDisplay-Italic'], ['space-mono', 'Space Mono', 'SpaceMono-Bold']]
  .map(([id, nome, arquivo]) => ({ id, nome, arquivo: path.join(DAS_FONTES, `${arquivo}.ttf`) }));
export const FONTE_DO_ALUNO = ['ttf', 'otf', 'woff2'].map(e => `fonte.${e}`); // its own file travels inside the folder of the style, as "minha"

const VERSAO_DA_MONTAGEM = 1; // change it when the page itself starts drawing differently: every picture is then made again
const COR = /^#[0-9a-f]{6}$/i, CORES = ['fundo', 'texto', 'destaque', 'apoio'];
const TAMANHO = { menor: 0.85, normal: 1, maior: 1.15 };
const DO_TITULO = new Set(['titulo', 'frase', 'numero']);
export const sha = (...partes) => { const h = crypto.createHash('sha1'); for (const p of partes) h.update(p).update('\0'); return h.digest('hex').slice(0, 16); };
const frase = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// A version of a style, from its folder: estilo.json, estilo.css and one template per kind of slide.
export function lerEstilo(pasta) {
  const recusados = [], ler = nome => { try { return fs.readFileSync(path.join(pasta, nome), 'utf8'); } catch { recusados.push(`Falta o arquivo ${nome}.`); return ''; } };
  let bruto = null; const json = ler('estilo.json');
  if (json) { try { bruto = JSON.parse(json); } catch { recusados.push('estilo.json não é um JSON válido.'); } }
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) bruto = {};
  const fontes = {};
  for (const [campo, qual] of [['fonteTitulo', 'titulo'], ['fonteTexto', 'texto']]) {
    const minha = bruto[campo] === 'minha' ? FONTE_DO_ALUNO.map(f => path.join(pasta, f)).find(f => fs.existsSync(f)) : null;
    fontes[qual] = minha || FONTES.find(f => f.id === bruto[campo])?.arquivo || null;
    if (!fontes[qual]) { recusados.push(`estilo.json: ${campo} precisa ser uma destas: ${FONTES.map(f => f.id).join(', ')}${FONTE_DO_ALUNO.some(f => fs.existsSync(path.join(pasta, f))) ? ', minha' : ''}.`); fontes[qual] = FONTES.find(f => f.id === 'inter').arquivo; }
  }
  let combinacoes = (Array.isArray(bruto.combinacoes) ? bruto.combinacoes : []).slice(0, 4).filter(c => CORES.every(k => COR.test(c?.[k]))).map((c, i) => ({ nome: frase(c.nome, 40) || `Cor ${i + 1}`, ...Object.fromEntries(CORES.map(k => [k, c[k].toLowerCase()])) }));
  if (!combinacoes.length || combinacoes.length !== bruto.combinacoes?.length) recusados.push('estilo.json: combinacoes precisa ter de 1 a 4, cada uma com nome, fundo, texto, destaque e apoio em hexadecimal (#rrggbb).');
  if (!combinacoes.length) combinacoes = [{ nome: 'Cor 1', fundo: '#ffffff', texto: '#111111', destaque: '#111111', apoio: '#eeeeee' }];
  const exemplos = {}, moldes = {};
  for (const tipo of Object.keys(TIPOS)) {
    exemplos[tipo] = limparCampos(tipo, bruto.exemplos?.[tipo]);
    const falta = faltaTexto({ tipo, campos: exemplos[tipo] }); if (json && falta.length) recusados.push(`estilo.json: exemplos.${tipo} precisa de ${falta.join(', ')}.`);
    const html = ler(`${tipo}.html`), m = limparMolde(html, tipo); moldes[tipo] = m.arvore;
    if (html) recusados.push(...m.recusados.map(r => `${tipo}.html: ${r}`));
  }
  const css = limparCSS(ler('estilo.css')); recusados.push(...css.recusados.map(r => `estilo.css: ${r}`));
  const dados = { nome: frase(bruto.nome, 60) || 'Meu estilo', resumo: frase(bruto.resumo, 300), fonteTitulo: bruto.fonteTitulo, fonteTexto: bruto.fonteTexto, combinacoes, limites: limitesDoEstilo(bruto.limites), exemplos };
  const versao = sha(JSON.stringify([combinacoes, moldes]), css.css, ...Object.values(fontes).map(f => fs.readFileSync(f)));
  return { estilo: { pasta, dados, css: css.css, moldes, fontes, versao }, recusados };
}

// The fingerprint of the picture: everything that changes what the slide shows, and nothing else.
export function digital(slide, { estilo, fixos, posicao, total }) {
  if (slide.tipo === 'tweet') { // no logo and no slide number in it; the cropping only counts when there are two images
    const { campos, ajustes, imagem, segunda } = slide, foto = fixos.foto ? fixos.nomeDaFoto || fs.readFileSync(fixos.foto) : '';
    return sha(JSON.stringify([VERSAO_DA_MONTAGEM, estilo.versao, slide.tipo, campos, imagem?.arquivo ?? null, segunda ? [segunda.arquivo, ajustes.enquadramento, ajustes.enquadramentoDaSegunda] : null, fixos.arroba || '', fixos.nome || '', foto ? fixos.recorte : null]), foto);
  }
  const logo = fixos.logo ? fixos.nomeDoLogo || fs.readFileSync(fixos.logo) : ''; // a carousel's logo is named after its content: this runs at every reading of the state
  return sha(JSON.stringify([VERSAO_DA_MONTAGEM, estilo.versao, slide.tipo, slide.campos, slide.ajustes, slide.desenho, slide.imagem?.arquivo ?? null, fixos.arroba || '', posicao, total]), logo);
}

const temNo = (no, attr) => Object.hasOwn(no.attrs, attr);
// The template with the slide's texts in it. An element that ends up with nothing to show goes away, with the boxes made only for it.
function preencher(molde, slide, { fixos, posicao, total, visual }) {
  const { campos, ajustes } = slide;
  const comTexto = (no, texto, titulo) => ({ ...no, attrs: { ...no.attrs, ...(ajustes[titulo ? 'titulo' : 'texto'] === 'normal' ? {} : { 'data-tamanho': String(TAMANHO[ajustes[titulo ? 'titulo' : 'texto']]) }) }, filhos: [texto] });
  function passar(no, item) {
    if (typeof no === 'string') return [no];
    if (temNo(no, visual ? 'data-so-sem-visual' : 'data-so-com-visual')) return [];
    if (temNo(no, 'data-visual')) return visual ? [{ ...no, filhos: [visual] }] : [];
    if (temNo(no, 'data-fixo')) {
      const qual = no.attrs['data-fixo'];
      if (qual === 'logo') return fixos.logo ? [{ ...no, filhos: [{ tag: 'img', attrs: { src: `logo${path.extname(fixos.logo)}`, alt: '' }, filhos: [] }] }] : [];
      const valor = { arroba: fixos.arroba, posicao, total, ordem: item?.ordem }[qual];
      return valor ? [{ ...no, filhos: [String(valor)] }] : [];
    }
    if (temNo(no, 'data-lista')) {
      const modelo = no.filhos.find(f => typeof f !== 'string' && temNo(f, 'data-item')), textos = campos[no.attrs['data-lista']];
      if (!textos.length) return [];
      return [{ ...no, filhos: no.filhos.flatMap(f => (f === modelo ? textos.flatMap((texto, i) => passar(f, { texto, ordem: i + 1 })) : passar(f))) }];
    }
    if (temNo(no, 'data-campo')) { const nome = no.attrs['data-campo'], texto = item ? item.texto : campos[nome]; return texto ? [comTexto(no, texto, !item && DO_TITULO.has(nome))] : []; }
    if (temNo(no, 'data-item') && !temCampo(no)) return [comTexto({ ...no, attrs: { ...no.attrs, 'data-campo': 'item' } }, item.texto, false)];
    const filhos = no.filhos.flatMap(f => passar(f, item)), cheio = l => l.some(f => typeof f !== 'string' || f.trim());
    return cheio(no.filhos) && !cheio(filhos) ? [] : [{ ...no, filhos }];
  }
  const temCampo = no => no.filhos.some(f => typeof f !== 'string' && (temNo(f, 'data-campo') || temCampo(f)));
  return molde.filhos.flatMap(f => passar(f));
}

const CSP = "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:"; // nothing from outside this folder, whatever the style tries
// The rules the style cannot change: the size of the slide, the image that never stretches, the letters of the second copy.
const BASE = `html,body{margin:0;background:#000}
#palco{position:relative;width:${LARGURA}px;height:${ALTURA}px;overflow:hidden}
.clip{position:absolute;inset:0}
.slide{position:relative;width:${LARGURA}px;height:${ALTURA}px;overflow:hidden;background:var(--cor-fundo);color:var(--cor-texto);font-family:var(--fonte-texto);font-size:40px;line-height:1.3;font-synthesis:none;-webkit-font-smoothing:antialiased}
.slide *,.slide *::before,.slide *::after{box-sizing:border-box}
.quadro{position:relative;width:100%;height:100%}`;
const POR_CIMA = `.slide [data-visual]{overflow:hidden!important}
.slide [data-visual]>img{display:block!important;width:100%!important;height:100%!important;max-width:none!important;object-fit:cover!important}
.slide [data-visual]>svg{display:block;width:100%;height:100%}
.slide [data-fixo="logo"]>img{display:block;width:100%;height:100%;object-fit:contain}
.slide .alinhar-esquerda :is([data-campo],[data-lista]){text-align:left!important}
.slide .alinhar-centro :is([data-campo],[data-lista]){text-align:center!important}
.slide .alinhar-direita :is([data-campo],[data-lista]){text-align:right!important}
.sem-texto :is([data-campo],[data-fixo]){color:transparent!important}
.sem-texto svg text{fill:transparent!important}`;

// `pastaImagens`: where the files of `slide.imagem` are. `fontes` ({ titulo, texto }): the files; without it, the ones of the style.
export function montarPagina({ estilo, slides, fixos, posicoes, total, fontes = estilo.fontes, pastaImagens = '' }) {
  const arquivos = [{ de: path.join(import.meta.dirname, 'medidor-de-slides.js'), nome: 'medidor.js' }], levar = (de, nome) => { if (!arquivos.some(a => a.nome === nome)) arquivos.push({ de, nome }); return nome; };
  const faces = ['titulo', 'texto'].map(q => { const nome = levar(fontes[q], `fonte-${q}${path.extname(fontes[q])}`); return `@font-face{font-family:Fonte${q === 'titulo' ? 'Titulo' : 'Texto'};src:url(${nome});font-weight:100 900}`; }).join('\n');
  if (fixos.logo && !estilo.desenhar) levar(fixos.logo, `logo${path.extname(fixos.logo)}`);
  const img = (src, { x, y, zoom }) => ({ tag: 'img', attrs: { src, alt: '', 'data-zoom': String(zoom), style: `object-position:${x}% ${y}%;transform:scale(${zoom});transform-origin:${x}% ${y}%` }, filhos: [] });
  const daImagem = (i, enquadramento) => img(levar(path.join(pastaImagens, i.arquivo), `imagem-${i.arquivo}`), enquadramento);
  // A look that draws by itself (lib/desenho-do-tweet.mjs). One image alone goes whole, so its cropping stays out.
  const desenhar = (slide, a) => estilo.desenhar(slide, { fixos, retrato: fixos.foto ? img(levar(fixos.foto, `retrato${path.extname(fixos.foto)}`), fixos.recorte) : null,
    imagens: !slide.imagem ? [] : slide.segunda ? [daImagem(slide.imagem, a.enquadramento), daImagem(slide.segunda, a.enquadramentoDaSegunda)] : [daImagem(slide.imagem, AJUSTES_PADRAO.enquadramento)] });
  const trechos = slides.flatMap((slide, n) => {
    const { imagem, ajustes: a } = slide, cores = estilo.dados.combinacoes[a.cor] || estilo.dados.combinacoes[0];
    let visual = null;
    if (imagem && !estilo.desenhar) visual = daImagem(imagem, a.enquadramento);
    else if (slide.desenho) visual = lerDesenho(slide.desenho);
    const quadro = { tag: 'div', attrs: { class: `quadro ${slide.tipo} ${visual || imagem ? 'com' : 'sem'}-visual${a.alinhamento ? ` alinhar-${a.alinhamento}` : ''}` }, filhos: estilo.desenhar ? desenhar(slide, a) : preencher(estilo.moldes[slide.tipo], slide, { fixos, posicao: posicoes[n], total, visual }) };
    const vars = CORES.map(k => `--cor-${k}:${cores[k]}`).join(';');
    return [false, true].map((semTexto, k) => `<section class="clip${semTexto ? ' sem-texto' : ''}" id="t${n * 2 + k}" data-start="${n * 2 + k}" data-duration="1" data-track-index="0"><div class="slide" style="${vars}" data-tipo="${slide.tipo}"${semTexto ? '' : ` data-slide="${n}"`}>${escrever(quadro, { prefixo: `t${n * 2 + k}-` })}</div></section>`);
  });
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><title>Slides</title>
<style>
${faces}
/* No emoji font by name: the browser finds the system's by itself, and HyperFrames would embed 180 MB of it. */
:root{--fonte-titulo:FonteTitulo,sans-serif;--fonte-texto:FonteTexto,sans-serif}
${BASE}
${estilo.css}
${POR_CIMA}
</style></head><body>
<div id="palco" data-composition-id="slides" data-start="0" data-width="${LARGURA}" data-height="${ALTURA}" data-duration="${slides.length * 2}" data-no-timeline>
${trechos.join('\n')}
</div>
<script src="medidor.js"></script>
</body></html>
`;
  return { html, arquivos };
}
