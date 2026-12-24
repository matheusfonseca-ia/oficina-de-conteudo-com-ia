// How the ROTEIRO room writes and reads again a Tweet: a story, told in slides that look like posts, that turns into a lesson. The same
// pieces that "Meu estilo" has in lib/runner-texto-carrossel.mjs, which is who puts them into the requests.
import { faltaTexto, limparSlide, numerosForaDe, textoDaChamada } from './carrossel.mjs';
import { LIMITE_COM_IMAGEM, LIMITE_SEM_IMAGEM, negritoAberto, partesDoTweet, semNegrito } from './tweet.mjs';

const MAX_NEGRITOS = 3, MAX_EMOJIS = 2;
const VICIOS = [
  'abertura que serviria pra qualquer assunto ("Essa história vai mudar o seu dia", "Ninguém está falando disso")',
  '"não é X, é Y" e variações ("não se trata de", "vai muito além de", "mais do que X")',
  'gancho repetido: dois slides que terminam com as mesmas palavras ou com o mesmo tipo de pergunta',
  'suspense sem resposta: pergunta ou promessa que nenhum slide seguinte resolve',
  'moral genérica, que caberia em qualquer história ("acredite no seu sonho", "persistência é tudo")',
  'fato de fora: nome, data, valor, lugar, fala, motivo ou sentimento que não está nos fatos nem no que o dono contou',
  'vivência, cliente, conversa ou resultado inventado pro dono ("um cliente meu", "já passei por isso")',
  'consequência dada como certa sem ninguém garantir, ou exagero que o fato não diz ("o maior do país", "todo mundo")',
  '"BREAKING" no que não é notícia desta semana',
  'palavra de propaganda ou de palestra: revolucionar, potencializar, jornada, destravar, transformar, poderoso, incrível, essencial, na prática, simples assim',
  'três frases curtas em fila só pelo ritmo, mais de uma vez no carrossel',
  'travessão, ou hífen no lugar dele; ponto e vírgula; hashtag; CAIXA ALTA pra dar ênfase',
  'mais de 2 emojis num slide, ou emoji que não reforça nada',
  'conselho vago ("tenha constância", "foque no que importa") no lugar do que fazer de verdade',
  'dois slides dizendo a mesma coisa com outras palavras',
  'frase que essa pessoa não falaria em voz alta',
];
const ORDEM = {
  ensinar: 'Conte a história em perto de metade dos slides. Na lição, mostre o que a pessoa da história fez, de um jeito que quem lê consiga repetir, e por onde começar. Um dos slides do fim junta tudo numa frase que dá vontade de guardar.',
  vender: 'Conte a história pela dor que o cliente do dono reconhece como dele. A lição mostra o que muda quando ela se resolve e liga isso ao que o dono faz, em palavras concretas, só com o que está em "Quem fala" ou no material. O resultado é da pessoa da história: não prometa o mesmo pra quem lê.',
  contato: 'Conte a história pelo lado em que o público do dono se vê. A lição já serve sozinha e leva a uma pergunta que só esse público responderia. A chamada é o convite pra quem se reconheceu.',
};

const regras = () => `## Como escrever
- Conte como quem conta um caso bom pra um conhecido: na ordem em que aconteceu, com começo, obstáculo e virada. No meio, a história vira uma lição, e a lição chega na vida de quem lê.
- O primeiro slide resume a história em até três blocos curtos: o fato que chama atenção, o obstáculo e a promessa do que quem lê vai entender. Diga de quem é a história sem dar o nome ("uma dentista do interior", "dois irmãos donos de uma oficina"). O nome só aparece no segundo slide.
- Uma ideia por slide, com detalhe concreto no lugar de adjetivo: a data, o lugar, o valor, o nome da ferramenta, o gesto.
- Só conte como acontecido o que está nos fatos ou no que o dono contou. Número, nome e data vão como estão lá. Se falta um detalhe, conte sem ele: não complete a fala, o motivo nem o sentimento de ninguém.
- Parágrafos de uma ou duas frases, separados por uma linha em branco. Depois de uma frase que explica, uma bem curta que pesa.
- Todo slide, menos o último, termina puxando o próximo: a pergunta que quem lê faria, uma virada anunciada, ou dois-pontos antes da revelação. O próximo responde logo no começo. Cada slide puxa de um jeito diferente.
- Depois da história, um slide vira a chave: avisa que agora vem a lição e diz qual é, em uma ou duas frases que saem do que a pessoa fez.
- Se o material mostra um limite, um erro ou o que ainda não funciona, conte também. É o que dá confiança.
- Leve a lição pro dia a dia do público que está em "Quem fala": a ferramenta, a conversa, a tarefa dele. Fale com "você".
- Antes da chamada, o dono liga a história a ele, em primeira pessoa. Só vale o que está em "Quem fala" ou no material. Sem isso, escreva uma opinião que sai da própria história.
- Português do Brasil, do jeito que essa pessoa fala. Gíria, só a dela.
- Negrito é **assim**: de 1 a 3 trechos curtos em cada slide (o assunto, o ganho ou a dor, o número, o verbo da chamada). Quem só passa o olho no negrito entende o slide. Nunca a frase inteira.
- Emoji com moderação: até ${MAX_EMOJIS} por slide, e a maioria dos slides sem nenhum.${process.platform === 'win32' ? ' Não use bandeira de país: neste computador ela sai como duas letras.' : ''}
- Sem travessão, sem hashtag e sem numerar os slides.
- "BREAKING" só na abertura, e só se a história é notícia desta semana.
- Não escreva: ${VICIOS.join('; ')}.
- Os exemplos entre aspas destas instruções só mostram a ideia: não use nenhum deles.
`;

// `slides`: the ones of now, when some may already have an image. Before that, only the first one is sure to win it.
function tipos(limites, slides = []) {
  const com = slides.filter(s => s.imagem).map(s => s.id);
  return `## Quanto cabe em cada slide (contando espaços, sem contar os **; passou, vaza do slide)
- Sem imagem: até ${limites.tweet?.texto ?? LIMITE_SEM_IMAGEM} letras, em até 5 parágrafos. Com imagem: até ${LIMITE_COM_IMAGEM}, em até 3.
${com.length ? `- Têm imagem agora: ${com.join(', ')}.` : `- O primeiro slide sempre ganha imagem: até ${LIMITE_COM_IMAGEM}. De 2 a 4 dos outros também vão ganhar, quase sempre os que falam de uma pessoa, marca, produto, tela ou lugar que dá pra mostrar: nesses, fique em até ${LIMITE_COM_IMAGEM}. O último não ganha.`}
`;
}

// Nobody found a real case, or the student brought the story himself.
function semFatos(de) {
  if (['tema', 'ideia'].includes(de)) return '## Sem caso real\nNão há um caso real pra contar. Escreva no mesmo tom, só com o que o dono contou: o tema, o material e o que está em "Quem fala". Não conte caso de pessoa ou empresa como se tivesse acontecido, nem de memória. Pra ter cena, use uma situação do dia a dia de quem lê, contada como situação ("sabe quando...", "imagina que...").\n';
  return '## De onde vem a história\nDo que o dono trouxe. Ache ali o caso e a virada. Se ele não conta um caso, use as ideias dele na mesma ordem: a cena, o problema, a virada, a lição. Não traga caso, nome nem número de fora.\n';
}

const secaoChamada = c => `## A chamada do último slide\nO último slide pede uma coisa só: ${textoDaChamada(c)}. ${c.para === 'comentar' ? `A palavra "${c.palavra}" aparece escrita exatamente assim. ` : c.para === 'seguir' ? 'Diga de que assunto essa pessoa fala, nunca "mais conteúdo". ' : ''}É um convite dito em voz alta, com o verbo em negrito, que fecha a história. Só prometa entregar o que o dono disse que entrega. Não invente link, telefone, prazo nem brinde.\n`;

// ---- the call ----
const PEDE = { seguir: /\b(?:sigam?|segue[mr]?|seguir|seguindo|acompanh)/i, salvar: /\b(?:salv|guard)[aeoá]/i, direct: /\b(?:direct|dm|inbox|mensagem|me cham[ae])/i, bio: /\bbio\b|\blink [dn]o (?:meu )?perfil\b/i };
// The same letters written in another way (an accent apart, a space before an emoji) are the same word.
const emComum = v => semNegrito(v).normalize('NFC').replace(/\s+/g, ' ').replace(/ (?=\p{RGI_Emoji})/gv, '');
const aPalavra = (palavra, flags) => new RegExp(`(?<![\\p{L}\\p{N}])${palavra.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, flags);
// Whether a text asks for what the student chose. For "comentar", the word itself, exactly as written and not inside another one.
function temChamada({ campos: { texto } }, c) {
  if (c.para !== 'comentar') return !PEDE[c.para] || PEDE[c.para].test(semNegrito(texto).normalize('NFC'));
  return aPalavra(emComum(c.palavra), 'u').test(emComum(texto));
}
// "Comenta guia" → "Comenta GUIA": only the case was wrong, and whoever comments copies what is on the slide.
function acertarPalavra(slide, c) {
  if (c.para !== 'comentar' || temChamada(slide, c)) return slide;
  const texto = slide.campos.texto.normalize('NFC'), pede = /\b(?:coment|escrev|digit|deix|mand|respond)/i.exec(texto); if (!pede) return slide;
  const resto = texto.slice(pede.index), achada = aPalavra(c.palavra.normalize('NFC'), 'iu').exec(resto); if (!achada) return slide;
  return { ...slide, campos: { texto: texto.slice(0, pede.index) + resto.slice(0, achada.index) + c.palavra + resto.slice(achada.index + achada[0].length) } };
}

// ---- what the Oficina notices by itself ----
const LETRA = /[\p{L}\p{N}]/gu;
// Where a sentence ends: not at "Dr." nor at the letters of "S.A.".
const FIM = /[!?…]+(?=\s|$)|(?<!\b(?:Dra?|Sra?|Srta|Profa?|Av|St|Jr|Ltda|Cia|Inc|\p{Lu}))\.+(?=\s|$)/gu;
// Is some sentence bold from end to end? Line by line, as the slide shows them. A name or a couple of words with no full stop are not a sentence.
const fraseInteira = texto => partesDoTweet(texto).some(linha => {
  const junto = linha.map(p => p.texto).join(''), forte = linha.map(p => (p.negrito ? '1' : '0').repeat(p.texto.length)).join(''), fins = [...junto.matchAll(FIM)].map(m => m.index + m[0].length);
  return [...new Set([...fins, junto.length])].some((fim, i, todos) => {
    const de = i ? todos[i - 1] : 0, frase = junto.slice(de, fim), letras = [...frase.matchAll(LETRA)];
    return letras.length > 0 && letras.every(l => forte[de + l.index] === '1') && (fins.includes(fim) || frase.trim().split(/\s+/).length > 3);
  });
});
// In words for whoever writes. [] = nothing.
function foraDasRegras({ campos: { texto } }, chamada) {
  const negritos = Math.floor((texto.split('**').length - 1) / 2), emojis = texto.match(/\p{RGI_Emoji}/gv)?.length || 0, visto = semNegrito(texto);
  const semFaixas = visto.replace(/(?<=\d\p{L}{0,2})\s?[–—-]\s?(?=\d)/gu, ' a '), semPalavra = chamada?.palavra ? visto.replaceAll(chamada.palavra, '') : visto; // "2019–2021" is no dash, and the word may start with "#"
  return [negritos > MAX_NEGRITOS && `tem ${negritos} trechos em negrito, e o máximo é ${MAX_NEGRITOS}`, fraseInteira(texto) && 'tem uma frase inteira em negrito: marque só o trecho que importa', negritoAberto(texto) && 'tem um ** sem par',
    /[—–―]|\S[^\S\n]+-[^\S\n]+\S/.test(semFaixas) && 'tem travessão: use vírgula ou ponto', /(?<![\p{L}\p{N}&/])#\p{L}/u.test(semPalavra) && 'tem hashtag', emojis > MAX_EMOJIS && `tem ${emojis} emojis, e o máximo é ${MAX_EMOJIS}`].filter(Boolean);
}
// The numbers of a text that no source has. Left out: what only looks like one (1️⃣, "G1", "3D", "1." opening a line) and the slide counting
// itself ("3 passos"). "4 anos" and "10 mil" are not counts of the slide: they need a source.
export function numerosSemFonte(texto, fontes) {
  const limpo = semNegrito(texto).replace(/\d\uFE0F?\u20E3/g, ' ').replace(/^\s*\d{1,2}[.)]\s/gm, '').replace(/(?<=\p{L}-?)\d+(?:[.,]\d+)*/gu, '').replace(/\b\d[DG]\b/g, '')
    .replace(/(?<![\d.,])(?:[1-9]|10)\s+(?=(?:passo|dica|coisa|ideia|lição|lições|pergunta|erro|jeito|motivo|raz(?:ão|ões)|ponto|parte|etapa|regra|sina(?:l|is)|forma|maneira|exemplo|frase|slide)s?(?!\p{L}))/giu, '');
  return numerosForaDe(limpo, fontes).map(n => (limpo.includes(`${n}%`) ? `${n}%` : n));
}
// `porSlide`: { [slide]: its numbers without a source } → the sentence for the student, or null.
export function avisoDosNumeros(slides, porSlide) {
  const l = slides.flatMap((s, i) => (porSlide[s.id]?.length ? [{ quais: porSlide[s.id], posicao: i + 1 }] : [])); if (!l.length) return null;
  const emLista = x => (x.length > 1 ? `${x.slice(0, -1).join(', ')} e ${x.at(-1)}` : x[0]);
  return `Confira antes de aprovar: não achei de onde ${l.length > 1 || l[0].quais.length > 1 ? 'saíram' : 'saiu'} ${l.map(x => `${emLista(x.quais)} (slide ${x.posicao})`).join(', ')}.`;
}

function conferir(slides, chamada, { minimo, maximo }) {
  if (slides.length < minimo || slides.length > maximo) throw new Error(`precisa ter de ${minimo} a ${maximo} slides e vieram ${slides.length}`);
  const vazio = slides.findIndex(s => faltaTexto(s).length); if (vazio >= 0) throw new Error(`faltou o texto do slide ${vazio + 1}`);
  // Without the word nobody gets what was promised: there is no carousel. Any other call the second reading can still put in.
  if (chamada.para === 'comentar' && !temChamada(slides.at(-1), chamada)) throw Object.assign(new Error(`o último slide precisa pedir pra ${textoDaChamada(chamada)}, com a palavra escrita exatamente assim`),
    { code: 'SEM_PALAVRA', praQuemPediu: `O Roteiro não pôs a palavra "${chamada.palavra}" no último slide, nem quando pedi de novo. Clique em Tentar de novo.` });
}

const SO_JSON = 'Dentro do JSON, a linha em branco entre parágrafos é \\n\\n, e aspas dentro do texto levam barra invertida antes. Responda SÓ com um JSON, sem nada antes ou depois:';
export const DO_TWEET = {
  vicios: VICIOS, regras, ordem: ORDEM, tipos, semFatos, chamada: secaoChamada, conferir, temChamada, acertarPalavra, foraDasRegras, numerosSemFonte,
  seguraTamanho: true, // a revision that no longer fits does not take the place of a text that did
  capaComImagem: true, // the first slide will have an image, so its text already has to fit with one
  hoje: (agora = new Date()) => `Hoje é ${agora.toISOString().slice(0, 10)}.`,
  // Whatever kind the Claude says, here there is only one. The text may come outside "campos".
  campos: v => ({ texto: v?.campos?.texto ?? v?.texto }),
  ler: (v, id) => limparSlide({ tipo: 'tweet', campos: DO_TWEET.campos(v) }, id),
  ehPonta: (slides, i) => i === 0 || i === slides.length - 1, // by hand they may leave; on request, only what is in the middle
  ehChamada: (slides, i, chamada) => i === slides.length - 1 && temChamada(slides[i], chamada),
  escrever: 'Escreva um carrossel pro Instagram em formato de tweet: cada slide parece um post com a foto e o nome do dono, e juntos eles contam uma história.',
  carrossel: ({ minimo, maximo }) => `## O carrossel\n- De ${minimo} a ${maximo} slides. O primeiro resume a história, o último é a chamada.\n- Pouca história pede menos slides, nunca enchimento. Duas ideias pedem dois slides.\n`,
  revisor: 'Você é o leitor exigente da sala de Roteiro. Outra pessoa escreveu os slides abaixo, pra um carrossel do Instagram em formato de tweet. Leia como quem está passando o dedo no celular e reescreva o que soa a texto de IA, a propaganda ou a outra pessoa falando, e tire o que a história não garante. O que já está bom fica como está.',
  procurar: chamada => `- primeiro slide que não faz parar: se dá pra adivinhar o resto só por ele, ou se ele caberia no perfil de qualquer um, reescreva

## Confira também
- Frase por frase: tudo o que é contado como acontecido está nos fatos ou no que o dono contou? O que não está, sai do texto.
- Todo slide, menos o último, puxa o próximo, e o próximo responde? Algum gancho foi usado duas vezes?
- Um dos slides diz a lição com todas as letras, e ela sai desta história?
- O último slide pede só isto: ${textoDaChamada(chamada)}?
- Cada slide tem de 1 a 3 trechos curtos em negrito, nunca a frase inteira?
`,
  numeros: 'Tire do texto e diga a mesma coisa sem número. Só fica a contagem do próprio slide ("3 passos" com três passos).',
  encurtar: 'Corte palavra que não faz falta e troque frase comprida por uma mais direta. O fim que puxa o próximo slide continua lá, e o negrito também. Não use abreviação nem reticências.',
  devolver: `Devolva só os slides que você mudou, com o texto inteiro de cada um. Se não mudou nenhum, devolva a lista vazia.\n${SO_JSON}`,
  resposta: { escrever: `${SO_JSON}\n{"slides": [{"campos": {"texto": "Primeiro bloco, com **o que importa**.\\n\\nSegundo bloco."}}, {"campos": {"texto": "..."}}]}`, mudou: `Só os slides que mudaram, com o texto inteiro de cada um. ${SO_JSON}`, revisao: '{"slides": [{"id": "s1", "campos": {"texto": "..."}}]}', slide: '{"slides": [{"id": "s2", "campos": {"texto": "..."}}]}' },
  mudar: {
    pede: ['nova', 'tirar', 'recorte'],
    separar: ({ todos, outraHistoria }) => `Separe o pedido:
- **Texto**: você faz agora, em "slides".
- **Imagem** (qual, uma ou duas, tirar, o recorte): não é com você. Anote em "arte", uma nota curta por slide, pra sala de Edição fazer, e diga em "pede" o que é: "nova" (pôr ou trocar imagem), "tirar" ou "recorte".
- **Cor, fonte, tamanho da letra ou posição**: o visual é fixo e não muda. Ponha "visualFixo": true.
${outraHistoria ? '- **Outra história no lugar desta**: não escreva outra. Ponha "outraHistoria": true.\n' : ''}${todos ? '- Se ele pediu pra tirar ou acrescentar slide, use "tirar" e "novos". O primeiro e o último não saem.\n' : ''}Parte que não existe no pedido fica vazia.\n`,
    formato: ({ todos }) => `{"slides": [{"id": "s2", "campos": {"texto": "..."}}], "arte": [{"slide": "s3", "nota": "...", "pede": "nova"}], "visualFixo": false${todos ? ', "tirar": [], "novos": [{"depoisDe": "s2", "campos": {"texto": "..."}}]' : ''}}`,
    recado: (v, { outraHistoria }) => [v.visualFixo === true && 'O Tweet tem visual fixo. Pra mudar cor ou fonte, use Trocar o visual.', outraHistoria && v.outraHistoria === true && 'Pra isso, use Contar outra história.'].filter(Boolean).join(' ') || null,
  },
};
