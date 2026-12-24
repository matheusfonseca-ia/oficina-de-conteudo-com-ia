// From what the page measured to what is wrong with the slide, in the words the student reads.
import { ALTURA_MINIMA_DA_IMAGEM, negritoAberto } from './tweet.mjs';
import { contrasteEm, mudouEm } from './png.mjs';

export const LETRA_MINIMA = 32, LETRA_GRANDE = 64, CONTRASTE = 4.5, CONTRASTE_GRANDE = 3;
// How much an image may grow and still look sharp. Almost none from the internet would pass the rule of the student's photos.
export const FOLGA_DA_WEB = 1.2;
export const VISUAL_MINIMO = 100; // less than this, on either side, is not a place for an image
const ENCOSTA = 4, FOLGA_DA_FOTO = 1.02;
const NOMES = { titulo: 'O título', apoio: 'O apoio', itens: 'Um item da lista', numero: 'O número', texto: 'O texto', ladoA: 'O nome do lado A', itensA: 'Um item do lado A', ladoB: 'O nome do lado B', itensB: 'Um item do lado B',
  passos: 'Um passo', frase: 'A frase', autor: 'O autor', acao: 'A ação', desenho: 'Um texto do desenho', arroba: 'O seu @', posicao: 'O número do slide', total: 'O total de slides', ordem: 'O número do item' };
const PLURAL = { itens: 'Os itens da lista', itensA: 'Os itens do lado A', itensB: 'Os itens do lado B', passos: 'Os passos', desenho: 'Os textos do desenho' };
const nome = campo => NOMES[campo] || 'Um texto';
const noMeio = s => s[0].toLowerCase() + s.slice(1);
const encostam = ([x1, y1, w1, h1], [x2, y2, w2, h2]) => Math.min(x1 + w1, x2 + w2) - Math.max(x1, x2) > ENCOSTA && Math.min(y1 + h1, y2 + h2) - Math.max(y1, y2) > ENCOSTA;

// medida = { slide, tipo, textos: [{ campo, indice, px, cor: [r,g,b,a]|null, linhas: [[x,y,w,h]], partida: word|null, cortado }], visual: { de, caixa, natural, escala, esticado }|null,
//   segunda: the same, of the second image of a Tweet, sobra: how many pixels of a Tweet went past its margins }
// `pngSemTexto`: the same slide with its letters see-through. `pngInteiro` (optional): the slide itself, to find text that something covers.
// `campos` (optional): the texts the slide has; one that the page did not measure is one the style does not show.
// `folga` and `folgaDaSegunda`: how much each image may grow, which depends on where it came from.
export function defeitosDe(medida, pngSemTexto, pngInteiro = null, campos = {}, { folga = FOLGA_DA_FOTO, folgaDaSegunda = FOLGA_DA_FOTO } = {}) {
  const defeitos = [], acusar = (codigo, campo, motivo) => { if (!defeitos.some(d => d.codigo === codigo && d.motivo === motivo)) defeitos.push({ codigo, campo, motivo }); };
  const { textos, visual, segunda = null } = medida, tweet = medida.tipo === 'tweet', naoCoube = tweet && medida.sobra > 1;
  if (naoCoube) acusar('cortado', 'texto', visual ? 'O texto não coube com a imagem.' : 'O texto não coube no slide.');
  if (tweet && negritoAberto(campos.texto || '')) acusar('negrito-aberto', 'texto', 'Tem um negrito que não fechou.');
  for (const [campo, valor] of Object.entries(campos)) {
    const quantos = Array.isArray(valor) ? valor.length : valor ? 1 : 0;
    if (new Set(textos.filter(t => t.campo === campo).map(t => t.indice)).size < quantos) acusar('sumiu', campo, `${nome(campo)} não aparece no slide.`);
  }
  for (const t of textos) {
    if (t.cortado && !(naoCoube && t.campo === 'texto')) acusar('cortado', t.campo, `${nome(t.campo)} não coube no slide.`);
    if (t.partida) acusar('cortado', t.campo, `${nome(t.campo)} tem uma palavra partida no meio: "${t.partida}".`);
    if (t.px < LETRA_MINIMA - 0.5 && !(tweet && t.campo === 'arroba')) acusar('letra-pequena', t.campo, `${nome(t.campo)} ficou com letra pequena demais pra ler no celular.`);
  }
  for (let i = 0; i < textos.length; i++) for (let j = i + 1; j < textos.length; j++) {
    const a = textos[i], b = textos[j];
    if (!a.linhas.some(l => b.linhas.some(m => encostam(l, m)))) continue;
    acusar('sobreposto', a.campo, a.campo === b.campo ? `${PLURAL[a.campo] || 'Dois textos'} estão um em cima do outro.` : `${nome(a.campo)} e ${noMeio(nome(b.campo))} estão um em cima do outro.`);
  }
  for (const t of textos) {
    if (!t.cor) continue;
    const razoes = t.linhas.map(l => contrasteEm(pngSemTexto, l, t.cor)).filter(r => r !== null);
    if (!razoes.length) continue;
    // Rounded to two places, as everyone who measures contrast does: 4.496 is 4.5.
    if (Math.round(Math.min(...razoes) * 100) / 100 < (t.px >= LETRA_GRANDE ? CONTRASTE_GRANDE : CONTRASTE)) acusar('contraste', t.campo, `${nome(t.campo)} está difícil de ler em cima do fundo.`);
    else if (pngInteiro && !t.cortado && t.linhas.some(l => !mudouEm(pngSemTexto, pngInteiro, l))) acusar('sobreposto', t.campo, `${nome(t.campo)} está escondido atrás de outra parte do slide.`);
  }
  for (const [v, campo, nomeDela, ate] of [[visual, 'visual', segunda ? 'A primeira imagem' : 'A imagem', folga], [segunda, 'segunda', 'A segunda imagem', folgaDaSegunda]]) {
    if (!v) continue;
    const qual = v.de === 'desenho' ? 'O desenho' : nomeDela;
    if (v.de === 'imagem' && !(Math.min(...v.natural) > 0)) { acusar('imagem-quebrada', campo, `${qual} não abriu: o arquivo parece estragado. Escolha outra.`); continue; }
    if (v.esticado) acusar('imagem-esticada', campo, `${qual} ficou ${v.de === 'desenho' ? 'esticado' : 'esticada'}.`);
    if (Math.min(...v.caixa) < VISUAL_MINIMO) acusar('imagem-pequena', campo, `${qual} quase não aparece no slide.`);
    else if (tweet && v.caixa[1] < ALTURA_MINIMA_DA_IMAGEM - 0.5) acusar('imagem-pequena', campo, `${qual} ficou baixa demais no slide. Use uma menos larga.`);
    if (Math.min(...v.caixa) >= VISUAL_MINIMO && v.de === 'imagem' && v.escala > ate) acusar('imagem-pequena', campo, `${qual} é pequena pra esse espaço e vai sair sem nitidez.`);
  }
  return defeitos;
}
