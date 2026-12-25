// The carousel: kinds of slide, limits and rules. Pure — no node:* imports, because the page (src/) bundles it too.
// Text that does not fit is reported, never cut: the student decides what to do with it.
import { letrasDoTweet, limparTweet, LIMITE_COM_IMAGEM, LIMITE_SEM_IMAGEM, semNegrito } from './tweet.mjs';

const tem = (obj, chave) => typeof chave === 'string' && Object.hasOwn(obj, chave);
const texto = (nome, max, opcional = false) => ({ nome, max, opcional, lista: false });
const lista = (nome, max, de, ate) => ({ nome, max, opcional: false, lista: true, de, ate });
export const TIPOS = {
  capa: { nome: 'Capa', campos: { titulo: texto('Título', 70), apoio: texto('Apoio', 110, true) } },
  lista: { nome: 'Lista', campos: { titulo: texto('Título', 60), itens: lista('Itens', 80, 2, 5) } },
  numero: { nome: 'Número', campos: { numero: texto('Número', 12), titulo: texto('Título', 70), texto: texto('Texto', 140, true) } },
  comparacao: { nome: 'Comparação', campos: { titulo: texto('Título', 60, true), ladoA: texto('Lado A', 24), itensA: lista('Itens do lado A', 50, 1, 4), ladoB: texto('Lado B', 24), itensB: lista('Itens do lado B', 50, 1, 4) } },
  passos: { nome: 'Passo a passo', campos: { titulo: texto('Título', 60), passos: lista('Passos', 80, 2, 5) } },
  frase: { nome: 'Frase', campos: { frase: texto('Frase', 160), autor: texto('Autor', 40, true) } },
  foto: { nome: 'Foto', campos: { titulo: texto('Título', 60), texto: texto('Texto', 160, true) } },
  chamada: { nome: 'Chamada', campos: { titulo: texto('Título', 70), texto: texto('Texto', 120, true), acao: texto('Ação', 50) } },
};
// The Tweet has its own look, so it is not one of the eight: whoever goes through TIPOS (the kinds a style draws) never meets it.
const TWEET = { nome: 'Tweet', campos: { texto: texto('Texto', LIMITE_SEM_IMAGEM) } };
export const VISUAIS = { tweet: 'Tweet', estilo: 'Meu estilo' };
// How long one usually takes, for who has just asked for it: the times of the acceptance runs (25/12/2026), the same that the Dúvidas and the README give. Only a
// Tweet out of a theme, or of an idea, looks for a story first. `temEstilo`: there is an approved style; without one, the carousel waits for it.
export function quantoLeva({ visual, de }, temEstilo) {
  if (visual === 'estilo' && !temEstilo) return 'Antes dos slides vem o seu estilo: crie e aprove um na sala Edição. Desenhar o estilo costuma levar de 7 a 10 minutos.';
  return `Costuma levar de ${visual === 'tweet' && !['texto', 'video'].includes(de) ? '5 a 12' : '2 a 5'} minutos.`;
}
export const visualDe = c => (c.visual === 'tweet' ? 'tweet' : 'estilo'); // the ones from the 0.8.0 do not say
// "Contar outra história": only a Tweet whose story the Oficina looks for. A pasted text and a video bring their own.
export const podeContarOutra = c => visualDe(c) === 'tweet' && ['tema', 'ideia'].includes(c.de);
export const tipoDe = nome => (nome === 'tweet' ? TWEET : tem(TIPOS, nome) ? TIPOS[nome] : null);
export const OBJETIVOS = { ensinar: 'Ensinar', vender: 'Vender', contato: 'Gerar contato' };
export const CHAMADAS = { comentar: 'Comentar uma palavra', direct: 'Chamar no direct', bio: 'Link da bio', seguir: 'Seguir o perfil', salvar: 'Salvar o post' };
export const TAMANHOS = ['menor', 'normal', 'maior'];
export const ALINHAMENTOS = ['esquerda', 'centro', 'direita'];
export const AJUSTES_PADRAO = Object.freeze({ titulo: 'normal', texto: 'normal', alinhamento: null, enquadramento: Object.freeze({ x: 50, y: 50, zoom: 1 }), cor: 0 });
export const LARGURA = 1080, ALTURA = 1350;
export const MIN_SLIDES = 2, MAX_SLIDES = 10, MAX_OPCOES_DE_IMAGEM = 3;
export const MIN_PRINTS = 3, MAX_PRINTS = 10; // of the carousel that a style may start from
export const ARQUIVO_DE_IMAGEM = /^[a-z0-9][a-z0-9-]*\.(?:jpg|png|webp)$/;
// What `imagem.fotoId`, `opcoes` and `candidatas` hold: "f<n>", a photo of the student, or "web-<sha>", an image from the internet: its file without the extension.
export const ehDaWeb = ref => typeof ref === 'string' && /^web-[0-9a-f]{12}$/.test(ref);

const TIPO_NAO_EXISTE = 'Esse tipo de slide não existe.';
const linha = v => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/\s+/g, ' ').trim();
export const letras = s => [...String(s)].length; // an emoji is one letter
const entre = (v, min, max, padrao) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : padrao);

// The style may only lower the common limit, and never below half of it.
export function limitesDoEstilo(limites = {}) {
  return Object.fromEntries(Object.entries(TIPOS).map(([tipo, { campos }]) => [tipo, Object.fromEntries(Object.entries(campos).map(([campo, { max }]) => {
    const n = limites?.[tipo]?.[campo];
    return [campo, typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(Math.ceil(max / 2), Math.floor(n))) : max];
  }))]));
}

export const limparEnquadramento = e => ({ x: entre(e?.x, 0, 100, 50), y: entre(e?.y, 0, 100, 50), zoom: entre(e?.zoom, 1, 3, 1) });
// In a Tweet the look is fixed: only the cropping of its images can change.
export function limparAjustes(a, tipo) {
  if (tipo === 'tweet') return { ...AJUSTES_PADRAO, enquadramento: limparEnquadramento(a?.enquadramento), enquadramentoDaSegunda: limparEnquadramento(a?.enquadramentoDaSegunda) };
  return { titulo: TAMANHOS.includes(a?.titulo) ? a.titulo : 'normal', texto: TAMANHOS.includes(a?.texto) ? a.texto : 'normal', alinhamento: ALINHAMENTOS.includes(a?.alinhamento) ? a.alinhamento : null,
    enquadramento: limparEnquadramento(a?.enquadramento), cor: [0, 1, 2, 3].includes(a?.cor) ? a.cor : 0 };
}
export function limparCampos(tipo, campos) {
  if (tipo === 'tweet') return { texto: limparTweet(campos?.texto) };
  return Object.fromEntries(Object.entries(TIPOS[tipo].campos).map(([k, c]) => [k, c.lista ? (Array.isArray(campos?.[k]) ? campos[k] : []).map(linha).filter(Boolean) : linha(campos?.[k])]));
}
function limparImagem(i) {
  if (!i || !ARQUIVO_DE_IMAGEM.test(i.arquivo) || !(i.largura > 0) || !(i.altura > 0)) return null;
  return { arquivo: i.arquivo, fotoId: typeof i.fotoId === 'string' ? i.fotoId : null, largura: i.largura, altura: i.altura };
}
export function limparSlide(bruto, id) {
  if (!tipoDe(bruto?.tipo)) throw new Error(TIPO_NAO_EXISTE);
  const s = { id, tipo: bruto.tipo, campos: limparCampos(bruto.tipo, bruto.campos), ajustes: limparAjustes(bruto.ajustes, bruto.tipo), desenho: typeof bruto.desenho === 'string' && bruto.desenho ? bruto.desenho : null,
    imagem: limparImagem(bruto.imagem), opcoes: (Array.isArray(bruto.opcoes) ? bruto.opcoes : []).filter(o => typeof o === 'string').slice(0, MAX_OPCOES_DE_IMAGEM) };
  // `fotoSua`: what of the student's own this slide talks about, while no photo shows it. The screen says so; it is not a warning.
  return s.tipo === 'tweet' ? subirSegunda({ ...s, desenho: null, segunda: limparImagem(bruto.segunda), ...(typeof bruto.fotoSua === 'string' && bruto.fotoSua && { fotoSua: bruto.fotoSua }) }) : s;
}
// The options of a slide, from the one that matters most: only the first ones stay. What the slide shows now has to come before the rest, or
// changing one image would cost the student another one that he was using.
export const juntarOpcoesDeImagem = (...refs) => [...new Set(refs)].filter(Boolean).slice(0, MAX_OPCOES_DE_IMAGEM);
// A Tweet never has only the second image: without the first, it takes that place, with its own cropping.
export function subirSegunda(s) {
  if (s.imagem || !s.segunda) return s;
  return { ...s, imagem: s.segunda, segunda: null, ajustes: { ...s.ajustes, enquadramento: s.ajustes.enquadramentoDaSegunda, enquadramentoDaSegunda: limparEnquadramento() } };
}

// { [field]: letters } of this slide as it is now: in a Tweet, an image takes room from the text.
export const limitesDoSlide = (slide, limites) => (slide.tipo === 'tweet' ? { texto: slide.imagem ? LIMITE_COM_IMAGEM : LIMITE_SEM_IMAGEM } : limites[slide.tipo]);
export function naoCabe(slide, limites) {
  if (slide.tipo === 'tweet') { const sobra = letrasDoTweet(slide.campos.texto) - limitesDoSlide(slide).texto; return sobra > 0 ? [{ campo: 'texto', indice: null, sobra }] : []; }
  const fora = [];
  for (const [campo, c] of Object.entries(TIPOS[slide.tipo].campos)) {
    const max = limites[slide.tipo][campo];
    if (!c.lista) { const sobra = letras(slide.campos[campo]) - max; if (sobra > 0) fora.push({ campo, indice: null, sobra }); continue; }
    slide.campos[campo].forEach((t, indice) => { const n = letras(t), sobra = indice >= c.ate ? n : n - max; if (sobra > 0) fora.push({ campo, indice, sobra }); });
  }
  return fora;
}
export const faltaTexto = slide => Object.entries(tipoDe(slide.tipo).campos).filter(([k, c]) => !c.opcional && (c.lista ? slide.campos[k].length < c.de : !slide.campos[k])).map(([k]) => k);

const CAPA_PRIMEIRO = 'A capa é sempre o primeiro slide.';
function achar(slides, id) { const i = slides.findIndex(s => s.id === id); if (i < 0) throw new Error('Esse slide não existe mais.'); return i; }
// `visual`: in the Tweet every slide is alike, so the first one moves and leaves like any other.
export function mover(slides, id, para, visual = 'estilo') {
  const de = achar(slides, id);
  if (visual !== 'tweet' && (de === 0 || para === 0)) throw new Error(CAPA_PRIMEIRO);
  if (!Number.isInteger(para) || para < 0 || para >= slides.length) throw new Error('Esse lugar não existe no carrossel.');
  const nova = [...slides], [s] = nova.splice(de, 1);
  nova.splice(para, 0, s);
  return nova;
}
export function tirar(slides, id, visual = 'estilo') {
  if (achar(slides, id) === 0 && visual !== 'tweet') throw new Error(`${CAPA_PRIMEIRO} Mude o texto dela em vez de tirar.`);
  if (slides.length <= MIN_SLIDES) throw new Error(`O carrossel precisa de pelo menos ${MIN_SLIDES} slides.`);
  return slides.filter(s => s.id !== id);
}
export function acrescentar(slides, tipo, depoisDe, id, visual = 'estilo') {
  if (visual === 'tweet') tipo = 'tweet'; else if (tipo === 'tweet') throw new Error(TIPO_NAO_EXISTE);
  if (tipo === 'capa') throw new Error('O carrossel já tem uma capa.');
  if (slides.length >= MAX_SLIDES) throw new Error(`O carrossel pode ter até ${MAX_SLIDES} slides.`);
  const i = depoisDe == null ? slides.length - 1 : achar(slides, depoisDe);
  return slides.toSpliced(i + 1, 0, limparSlide({ tipo }, id));
}

export const chamadaPadrao = objetivo => ({ vender: 'bio', contato: 'comentar' })[objetivo] || 'seguir';
export const textoDaChamada = c => ({ comentar: `comentar a palavra ${c?.palavra}`, direct: 'chamar no direct', bio: 'ir no link da bio', seguir: 'seguir o perfil', salvar: 'salvar o post' })[c?.para] || 'seguir o perfil';
export function lerObjetivoEChamada(corpo) {
  if (!tem(OBJETIVOS, corpo?.objetivo)) throw new Error('Escolha o objetivo do carrossel.');
  const para = corpo.chamada?.para, palavra = para === 'comentar' ? linha(corpo.chamada.palavra) : '';
  if (!tem(CHAMADAS, para)) throw new Error('Escolha pra onde a chamada leva.');
  if (para === 'comentar' && !palavra) throw new Error('Escreva a palavra que a pessoa vai comentar.');
  const entrega = emParagrafos(corpo.chamada.entrega); // what whoever answers the call receives, in the owner's words; only there when he wrote it
  return { objetivo: corpo.objetivo, chamada: { para, palavra, ...(entrega && { entrega }) } };
}
// Who does not say gets the look that was the only one in the 0.8.0.
export function lerVisual(v) {
  if (v === undefined || v === null) return 'estilo';
  if (!tem(VISUAIS, v)) throw new Error('Escolha o visual do carrossel: Tweet ou Meu estilo.');
  return v;
}
const emParagrafos = v => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').trim();
export function lerPedidoDeCarrossel(corpo) {
  const de = corpo?.de, bruto = typeof corpo?.texto === 'string' ? corpo.texto : '';
  if (de === 'video') {
    if (typeof corpo.videoId !== 'string' || !corpo.videoId) throw new Error('Escolha o vídeo que vai virar carrossel.');
    return { de, videoId: corpo.videoId, assunto: emParagrafos(corpo.assunto), ...lerObjetivoEChamada(corpo), visual: lerVisual(corpo.visual) };
  }
  if (!['tema', 'texto'].includes(de)) throw new Error('Escolha entre escrever um tema, colar um texto ou usar um vídeo pronto.');
  const t = de === 'tema' ? bruto.replace(/\s+/g, ' ').trim() : emParagrafos(bruto);
  if (!t) throw new Error(de === 'tema' ? 'Escreva o tema do carrossel.' : 'Cole o texto que vai virar carrossel.');
  return { de, texto: t, ...lerObjetivoEChamada(corpo), visual: lerVisual(corpo.visual) };
}

// What the Postagem and the Análise read in place of the video's summary.
export function carrosselEmTexto(slides) {
  return slides.map((s, i) => [`Slide ${i + 1} (${tipoDe(s.tipo).nome})`, ...Object.entries(tipoDe(s.tipo).campos).flatMap(([k, c]) => {
    const v = s.tipo === 'tweet' ? semNegrito(s.campos[k]) : s.campos[k];
    return c.lista ? (v.length ? [`${c.nome}:`, ...v.map(x => `- ${x}`)] : []) : v ? [`${c.nome}: ${v}`] : [];
  })].join('\n')).join('\n\n');
}

const ATE = { instagram: 10, facebook: 10, threads: 10, linkedin: 10, tiktok: 10, tiktok_business: 10, x: 4, bluesky: 4 };
const NOMES = { x: 'O X', bluesky: 'O Bluesky', pinterest: 'O Pinterest', youtube: 'O YouTube' };
export function motivoDaRede(plataforma, quantos) {
  const ate = tem(ATE, plataforma) ? ATE[plataforma] : 0, nome = NOMES[plataforma] || 'Essa rede';
  if (!ate) return `${nome} não recebe carrossel.`;
  return quantos > ate ? `${nome} só recebe carrossel de até ${ate} slides. Este tem ${quantos}.` : null;
}

// "1.500,00" and "1500" are the same number.
const numerosDe = s => (String(s).match(/\d+(?:[.,]\d+)*/g) || []).map(n => {
  const semMilhar = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(n) ? n.replaceAll('.', '') : n;
  return { escrito: n, valor: String(Number(semMilhar.replace(',', '.'))) };
});
export function numerosForaDe(desenho, fontes) {
  const conhecidos = new Set(fontes.flatMap(f => numerosDe(f).map(n => n.valor)));
  const escrito = String(desenho).replace(/<\/?tspan\b[^>]*>/gi, '').replace(/<[^>]*>/g, ' ');
  return [...new Set(numerosDe(escrito).filter(n => !conhecidos.has(n.valor)).map(n => n.escrito))];
}
