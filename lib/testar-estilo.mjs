// Puts a style through what real carousels will throw at it: the eight kinds of slide × short, medium and as long as it
// accepts × with and without an image. Whatever the measuring complains about goes back to the Claude, or lowers the limit.
import fs from 'node:fs';
import path from 'node:path';
import { limparSlide, TIPOS } from './carrossel.mjs';
import { escreverPNG } from './png.mjs';

const PALAVRAS = 'quem trabalha sozinho aprende depressa que acompanhamento toda semana antes de aceitar outro compromisso evita retrabalho e deixa tempo pra responder clientes com calma sem perder oportunidades importantes'.split(' ');
// Plain words up to exactly `n` characters, starting at a different one each time.
export function textoDe(n, de = 0) {
  let s = '';
  for (let i = de; s.length < n; i++) s += (s ? ' ' : '') + PALAVRAS[i % PALAVRAS.length];
  s = s.slice(0, n).replace(/ $/, 'a');
  return s[0].toUpperCase() + s.slice(1);
}
const numeroDe = n => 'R$ 12.500,00'.slice(0, n);
const POR_VEZ = 16, IMAGEM = 'teste.png', MEDIDAS = [1200, 1500];

function campos(tipo, tamanho, { limites, exemplos }) {
  if (tamanho === 'médio') return exemplos[tipo];
  const curto = tamanho === 'curto';
  return Object.fromEntries(Object.entries(TIPOS[tipo].campos).map(([k, c], i) => {
    const max = limites[tipo][k];
    if (c.lista) return [k, Array.from({ length: curto ? c.de : c.ate }, (_, j) => textoDe(curto ? Math.min(max, 14) : max, i * 5 + j * 3))];
    if (curto && c.opcional) return [k, ''];
    return [k, tipo === 'numero' && k === 'numero' ? (curto ? '7' : numeroDe(max)) : textoDe(curto ? Math.min(max, 12) : max, i * 5)];
  }));
}
// Black and white blocks: letters over a photo have to be readable on the brightest wall and on the darkest night.
export function imagemDificil(pasta) {
  const arq = path.join(pasta, IMAGEM);
  if (!fs.existsSync(arq)) { fs.mkdirSync(pasta, { recursive: true }); fs.writeFileSync(arq, escreverPNG(...MEDIDAS, (x, y) => ((x / 150 | 0) + (y / 150 | 0)) % 2 ? [250, 250, 250] : [12, 12, 12])); }
  return { arquivo: IMAGEM, largura: MEDIDAS[0], altura: MEDIDAS[1] };
}

// → { [tipo]: [{ caso, codigo, campo, motivo }] }, only the kinds that failed. `tipos`: test only these.
export async function testarEstilo({ estilo, pastaSaida, renderizar, signal, tipos = Object.keys(TIPOS), fixos = { arroba: '@nome.de.perfil_bem_grande', logo: null } }) {
  const pastaImagens = path.join(pastaSaida, 'imagens'), imagem = imagemDificil(pastaImagens), casos = [];
  tipos.forEach((tipo, t) => ['curto', 'médio', 'no limite'].forEach((tamanho, i) => [false, true].forEach((com, j) => {
    casos.push({ tipo, caso: `texto ${tamanho}, ${com ? 'com' : 'sem'} imagem`, slide: limparSlide({ tipo, campos: campos(tipo, tamanho, estilo.dados), imagem: com ? imagem : null, ajustes: { cor: (t + i * 2 + j) % estilo.dados.combinacoes.length } }, `${tipo}-${i}-${j}`) });
  })));
  const defeitos = {};
  for (let i = 0; i < casos.length; i += POR_VEZ) {
    signal?.throwIfAborted();
    const lote = casos.slice(i, i + POR_VEZ), r = await renderizar({ estilo, slides: lote.map(c => c.slide), fixos, posicoes: lote.map(() => 10), total: 10, pastaSaida, pastaImagens, signal });
    lote.forEach((c, k) => { for (const d of r[k].defeitos) (defeitos[c.tipo] ||= []).push({ caso: `${c.caso}, cores "${estilo.dados.combinacoes[c.slide.ajustes.cor].nome}"`, ...d }); });
  }
  return defeitos;
}

// The eight slides the student looks at before approving, with the texts the style brought. `imagem`: the one the picture kinds show.
export async function fazerExemplos({ estilo, pastaSaida, pastaImagens, imagem, fixos, renderizar, signal }) {
  const tipos = Object.keys(TIPOS), slides = tipos.map(tipo => limparSlide({ tipo, campos: estilo.dados.exemplos[tipo], imagem: ['capa', 'foto'].includes(tipo) ? imagem : null }, tipo));
  const r = await renderizar({ estilo, slides, fixos, posicoes: tipos.map((_, i) => i + 1), total: tipos.length, pastaSaida, pastaImagens, signal });
  return Object.fromEntries(r.map((x, i) => [tipos[i], path.join(pastaSaida, `${x.digital}.png`)]));
}
