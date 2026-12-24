// How the ROTEIRO room writes and reads again a Tweet: a story, told in slides that look like posts, that turns into a lesson. The same
// pieces that "Meu estilo" has in lib/runner-texto-carrossel.mjs, which is who puts them into the requests.
import { faltaTexto, limparSlide, textoDaChamada } from './carrossel.mjs';
import { numerosSemFonte } from './numeros-do-tweet.mjs';
import { LIMITE_COM_IMAGEM, LIMITE_SEM_IMAGEM, negritoAberto, partesDoTweet, semNegrito } from './tweet.mjs';

const MAX_NEGRITOS = 3, MAX_EMOJIS = 2, MAX_DOIS_PONTOS = 2, MAX_PERGUNTAS = 1;
// The first two runs with the real Claude came out with one skeleton for every story, and the second one was made by the rules themselves ("say who it is
// without the name" gave "Um médico", "Uma moça" on every cover). What is here says what a good slide does, and never where in the carousel something
// goes. Before adding a rule, ask which new template it would make, and take one out. What has to vary is drawn (`sortearJeito`), not asked for.
const VICIOS = [
  'abertura ou moral que serviria pra qualquer história ("Ninguém está falando disso", "acredite no seu sonho")',
  '"não é X, é Y" e variações ("não se trata de", "vai muito além de", "mais do que X")',
  'pergunta ou promessa que nenhum slide responde',
  'cliente, conversa ou resultado que o dono não contou ("um cliente meu", "já passei por isso")',
  'exagero, ou consequência dada como certa ("o maior do país", "todo mundo")',
  'palavra de propaganda ou de palestra: revolucionar, potencializar, jornada, destravar, transformar, poderoso, incrível, essencial, na prática, simples assim',
  'três frases curtas em fila só pelo ritmo',
  'conselho vago ("tenha constância", "foque no que importa") no lugar do que fazer de verdade',
  'dois slides dizendo a mesma coisa, ou terminando do mesmo jeito',
  'ponto e vírgula; CAIXA ALTA pra dar ênfase',
  'frase que essa pessoa não falaria em voz alta',
];
const ORDEM = {
  ensinar: 'Quem lê sai sabendo fazer uma coisa que a pessoa da história fez, e por onde começar.',
  vender: 'Da história, escolha o lado que o cliente do dono reconhece. A lição encosta no que o dono faz, em palavras concretas, só com o que está em "Quem fala" ou no material. O resultado é da pessoa da história: não prometa o mesmo pra quem lê.',
  contato: 'Da história, escolha o lado em que o público do dono se vê. A lição já serve sozinha, mesmo pra quem não responder, e o convite continua o assunto dela.',
};

const regras = () => `## Como escrever
- Conte como quem conta um caso bom pra um conhecido, em português do Brasil, do jeito que essa pessoa fala. O lugar, o gesto e o nome da coisa no lugar de adjetivo.
- Só é contado como acontecido o que está nos fatos ou no que o dono contou. Falta um detalhe: conte sem ele, sem completar fala, causa nem sentimento de ninguém. Só a data ou as palavras do fato provam o que veio antes. "Até", "cerca de", "pode ter", "um dos" e "parcial" ficam junto do número. Idade e cargo são os daquele dia, e o que era assim no ano da página vai no passado.
- O primeiro slide começa pelo que a história tem de mais forte: uma fala, uma cena, um objeto, um resultado estranho, um número. Pode dizer o espanto inteiro ("Fechou a loja. No ano seguinte, vendeu o dobro."): o que ele guarda é o como e o porquê. O nome pode estar ali: não troque a pessoa por "um homem" ou "uma moça" pra revelar depois.
- O que faz passar pro próximo slide é a história: pare no meio do que está acontecendo, com uma frase comum. No carrossel inteiro, no máximo ${MAX_DOIS_PONTOS} slides terminam em dois-pontos e ${MAX_PERGUNTAS} em pergunta.
- Frase que só anuncia a próxima sai, no fim e no meio do slide ("a lição:", "fez uma coisa estranha:"). Vá direto ao que ela ia anunciar.
- O dono é quem conta: a opinião e a risada dele cabem no ponto do caso que puxa isso. Ponte com a vida dele, só se lá aconteceu a mesma coisa que na história. Não há, não ponha.
- "Quem fala" e o público servem pra escolher o assunto e o tom: não descreva quem lê ("se você tem loja e não tem tempo"), nem no convite. Do dono, no máximo um traço no carrossel, mostrado no que ele faz. O que o público já sabe do próprio trabalho não se explica. A dor do público não é a da pessoa da história.
- A lição sai do que a pessoa fez e está dita por quem conta, com todas as letras, nunca posta na boca dela. Fale com "você" e diga o passo até o fim: achou o que faltava, e aí? Ela não contradiz a história nem a oferta do dono, e a ressalva que está nos fatos vai junto.
- É um caso, e não a biografia de uma empresa: no máximo 3 datas no carrossel e um número forte por slide. Idade, cargo, projeção, investidor e quantidade de produtos, só se a história não anda sem eles.
- Coisa técnica se explica uma vez só no carrossel, curto, com palavra de todo dia.
- Parágrafos de uma ou duas frases, separados por uma linha em branco.
- Negrito é **assim**: de 0 a 2 trechos curtos por slide, e alguns slides sem nenhum. Nunca a frase inteira.
- Até ${MAX_EMOJIS} emojis por slide, e a maioria dos slides sem nenhum.${process.platform === 'win32' ? ' Não use bandeira de país: neste computador ela sai como duas letras.' : ''} Sem travessão, sem hashtag e sem numerar os slides. "BREAKING" só na abertura, e só se a história é notícia desta semana.
- Não escreva: ${VICIOS.join('; ')}.
- Os exemplos entre aspas só mostram a ideia: não use nenhum.
`;

// How this carousel starts and where its lesson goes: drawn for each one, and never what the two before it had, so three in a row are three different
// ones. It is a preference: a story without a line that somebody said cannot start with one.
export const ENTRADAS = {
  fala: 'pela fala: uma frase que alguém disse, com as palavras que estão nos fatos, antes de explicar quem é',
  cena: 'pela cena: a pessoa já no meio do que está fazendo, com o lugar e o gesto',
  objeto: 'pelo objeto: a coisa em volta da qual tudo acontece, vista de perto',
  resultado: 'pelo resultado: onde aquilo foi parar, e o como vem depois',
  pergunta: 'pela pergunta que alguém da história fez de verdade',
};
export const LICOES = { depois: 'logo depois do caso, com espaço: um ou dois slides pra quem lê saber por onde começar', meio: 'no meio: o caso para, a lição entra, e o caso volta pra terminar', fim: 'só no fim: o caso vai até perto da chamada, e a lição é curta, colada nele' };
// `antes`: the ones of the last carousels, the newest first.
export function sortearJeito(antes = [], sortear = l => l[Math.floor(Math.random() * l.length)]) {
  const um = (opcoes, k) => sortear(Object.keys(opcoes).filter(o => !antes.slice(0, 2).some(j => j?.[k] === o)));
  return { entrada: um(ENTRADAS, 'entrada'), licao: um(LICOES, 'licao') };
}
// `escrevendo`: whoever writes everything. The others only have to know that it was on purpose.
function secaoJeito(jeito, escrevendo = false) {
  const entrada = ENTRADAS[jeito?.entrada], licao = LICOES[jeito?.licao]; if (!entrada || !licao) return '';
  return `## O jeito deste carrossel\n${escrevendo ? `Quem segue o dono lê vários destes, e cada um é de um jeito. Se a história der, comece ${entrada}. E ponha a lição ${licao}. Não deu, faça como a história pede. Nunca invente uma fala, uma cena ou uma pergunta pra caber aqui.` : `Foi pedido começar ${entrada}; e pôr a lição ${licao}. É de propósito: não desfaça, e também não force.`}\n`;
}

// `slides`: the ones of now, when some may already have an image. Before that, only the first one is sure to win it.
function tipos(limites, slides = []) {
  const com = slides.filter(s => s.imagem).map(s => s.id);
  return `## Quanto cabe em cada slide (contando espaços, sem contar os **; passou, vaza do slide)
- Sem imagem: até ${limites.tweet?.texto ?? LIMITE_SEM_IMAGEM} letras, em até 5 parágrafos. Com imagem: até ${LIMITE_COM_IMAGEM}, em até 3.
${com.length ? `- Têm imagem agora: ${com.join(', ')}.` : `- O primeiro slide sempre ganha imagem: até ${LIMITE_COM_IMAGEM}. De 2 a 4 dos outros também vão ganhar, quase sempre os que falam de uma pessoa, marca, produto, tela ou lugar que dá pra mostrar: nesses, fique em até ${LIMITE_COM_IMAGEM}. O último não ganha.`}
`;
}

// Nobody found a real case, or the student brought the story himself.
// `material`: what the text of a video is. Only what he wrote, or what stayed in the finished video, is his to the letter: a summary has other words, and
// the raw recording has the takes he gave up.
function semFatos(de, material) {
  const dele = de === 'texto' || !['resumo', 'bruto'].includes(material);
  if (['tema', 'ideia'].includes(de)) return '## Sem caso real\nNão há um caso real pra contar. Escreva no mesmo tom, só com o que o dono contou: o tema, o material e o que está em "Quem fala". Não conte caso de pessoa ou empresa como se tivesse acontecido, nem de memória. Pra ter cena, use uma situação do dia a dia de quem lê, contada como situação ("sabe quando...", "imagina que...").\n';
  return '## De onde vem a história\nDo que o dono trouxe. Ache ali o caso. Se ele não conta um, use as ideias dele. Não traga caso, nome nem número de fora.\n' + (dele ? `As frases boas dele ficam como ele ${de === 'video' ? 'disse' : 'escreveu'}, palavra por palavra: mexa só pra dividir nos slides e pra caber. Não acrescente pergunta a quem lê nem frase de efeito.\n` : '') + (de === 'video' ? 'É o vídeo dele: o que ele conta de si vai em primeira pessoa, e os números que ele diz valem.\n' : '');
}

const secaoChamada = c => `## A chamada do último slide\nO último slide pede uma coisa só: ${textoDaChamada(c)}. ${c.para === 'comentar' ? `A palavra "${c.palavra}" aparece escrita exatamente assim. ` : c.para === 'seguir' ? 'Diga de que assunto essa pessoa fala, nunca "mais conteúdo". ' : ''}É um convite dito em voz alta, ligado ao que o carrossel contou, e diz o que a pessoa ganha com isso. Só vale ganho que o dono disse que entrega: uma oferta só, nunca a lista dos produtos. Se o que ele oferece é outra coisa, faça a ponte numa frase honesta. Se ele não disse ganho nenhum, o convite continua a história que acabou de ser contada. Não descreva pra quem ele é. Não invente link, telefone, prazo, brinde nem resposta garantida.\n`;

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
const ABREVIADO = 'seg|ter|qua|qui|sex|sáb|dom|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez', ENTRE_ABREVIADOS = new RegExp(`(?<=(?<!\\p{L})(?:${ABREVIADO})) ?[–-] ?(?=(?:${ABREVIADO})(?!\\p{L}))`, 'giu');
// In words for whoever writes. [] = nothing.
function foraDasRegras({ campos: { texto } }, chamada) {
  const negritos = Math.floor((texto.split('**').length - 1) / 2), emojis = texto.match(/\p{RGI_Emoji}/gv)?.length || 0, visto = semNegrito(texto);
  // "2019–2021", "R$ 10 - R$ 20", "seg - sex" and "São Paulo - SP" are no dash, and the word may start with "#".
  const semFaixas = visto.replace(/(?<=\d\p{L}{0,2})\s?[–—-]\s?(?=(?:R\$\s?)?\d)/gu, ' a ').replace(ENTRE_ABREVIADOS, ' a ').replace(/(?<=(?<!\p{L})\p{Lu}\p{L}*) - (?=\p{Lu})/gu, ' a '), semPalavra = chamada?.palavra ? visto.replaceAll(chamada.palavra, '') : visto;
  return [negritos > MAX_NEGRITOS && `tem ${negritos} trechos em negrito, e o máximo é ${MAX_NEGRITOS}`, fraseInteira(texto) && 'tem uma frase inteira em negrito: marque só o trecho que importa', negritoAberto(texto) && 'tem um ** sem par',
    /[—–―]|\S[^\S\n]+-[^\S\n]+\S/.test(semFaixas) && 'tem travessão: use vírgula ou ponto', /(?<![\p{L}\p{N}&/])#\p{L}/u.test(semPalavra) && 'tem hashtag', emojis > MAX_EMOJIS && `tem ${emojis} emojis, e o máximo é ${MAX_EMOJIS}`].filter(Boolean);
}
// How the slides of the whole carousel end: a lot of them on ":" or "?" is the bait everybody already knows. → [{ quais: [ids], sobram, motivo }]
const fimDe = texto => semNegrito(texto).replace(/\s[:;]['-]?[()DPp]+\s*$/, '').replace(/(?:\s|\p{RGI_Emoji}|[*"”'’\)])+$/gv, '').at(-1);
const foraDoCarrossel = slides => [[':', MAX_DOIS_PONTOS, 'dois-pontos'], ['?', MAX_PERGUNTAS, 'pergunta']].flatMap(([sinal, max, nome]) => {
  const quais = slides.filter(s => fimDe(s.campos.texto) === sinal).map(s => s.id);
  return quais.length > max ? [{ quais, sobram: quais.length - max, motivo: `terminam em ${nome}, e o máximo no carrossel é ${max}: nos que sobram, pare numa frase comum, sem trocar por outro truque` }] : [];
});
function conferir(slides, chamada, { minimo, maximo }) {
  if (slides.length < minimo || slides.length > maximo) throw new Error(foraDaConta({ minimo, maximo }, slides.length));
  const vazio = slides.findIndex(s => faltaTexto(s).length); if (vazio >= 0) throw new Error(`faltou o texto do slide ${vazio + 1}`);
  // Without the word nobody gets what was promised: there is no carousel. Any other call the second reading can still put in.
  if (chamada.para === 'comentar' && !temChamada(slides.at(-1), chamada)) throw Object.assign(new Error(`o último slide precisa pedir pra ${textoDaChamada(chamada)}, com a palavra escrita exatamente assim`),
    { code: 'SEM_PALAVRA', praQuemPediu: `O Roteiro não pôs a palavra "${chamada.palavra}" no último slide, nem quando pedi de novo. Clique em Tentar de novo.` });
}

const SO_JSON = 'Dentro do JSON, a linha em branco entre parágrafos é \\n\\n, e aspas dentro do texto levam barra invertida antes. Responda SÓ com um JSON, sem nada antes ou depois:';
// "De 6 a 10 slides", or the exact number when it is the student who decided it.
export const deQuantos = ({ minimo, maximo }) => (minimo === maximo ? `${minimo} slides` : `De ${minimo} a ${maximo} slides`);
export const foraDaConta = ({ minimo, maximo }, vieram) => `precisa ter ${minimo === maximo ? minimo : `de ${minimo} a ${maximo}`} slides e vieram ${vieram}`;
export const DO_TWEET = {
  vicios: VICIOS, regras, ordem: ORDEM, tipos, semFatos, jeito: secaoJeito, chamada: secaoChamada, conferir, temChamada, acertarPalavra, foraDasRegras, foraDoCarrossel, numerosSemFonte,
  seguraTamanho: true, // a revision that no longer fits does not take the place of a text that did
  capaComImagem: true, // the first slide will have an image, so its text already has to fit with one
  hoje: (agora = new Date()) => `Hoje é ${agora.toISOString().slice(0, 10)}.`,
  // Whatever kind the Claude says, here there is only one. The text may come outside "campos".
  campos: v => ({ texto: v?.campos?.texto ?? v?.texto }),
  ler: (v, id) => limparSlide({ tipo: 'tweet', campos: DO_TWEET.campos(v) }, id),
  ehPonta: (slides, i) => i === 0 || i === slides.length - 1, // by hand they may leave; on request, only what is in the middle
  ehChamada: (slides, i, chamada) => i === slides.length - 1 && temChamada(slides[i], chamada),
  escrever: 'Escreva um carrossel pro Instagram em formato de tweet: cada slide parece um post com a foto e o nome do dono, e juntos eles contam uma história.',
  carrossel: quantos => `## O carrossel\n- ${deQuantos(quantos)}. O primeiro abre a história, o último é a chamada.\n- Quem decide quantos é a história: conte o que acontece nela antes de dividir. Slide com meia ideia se junta ao vizinho${quantos.maximo > quantos.minimo ? `, e ${quantos.maximo} só quando ela tem mesmo tudo isso` : ''}.\n`,
  revisor: 'Você é o leitor exigente da sala de Roteiro. Outra pessoa escreveu os slides abaixo, pra um carrossel do Instagram em formato de tweet. Leia como quem está passando o dedo no celular e reescreva o que soa a texto de IA, a propaganda ou a outra pessoa falando, e tire o que a história não garante. O que já está bom fica como está.',
  procurar: chamada => `
## Confira também
- O que é contado como acontecido está nos fatos ou no que o dono contou? Olhe a ordem das coisas, a idade e o cargo na época, a causa, o sentimento, o "até" e o "cerca de" que sumiram, o parcial contado como total, o passado contado como de hoje, e se a dor do público ou a lição do dono foi parar na pessoa da história. O que não está, sai.
- O primeiro slide começa pelo mais forte? Ele promete uma coisa e a lição diz outra? Acerte o primeiro.
- Alguma frase só anuncia a próxima, no fim ou no meio do slide? Tire: o que ela anunciava começa sozinho.
- O texto descreve o público, copia "Quem fala", ou faz com a vida do dono uma ponte que não é a mesma coisa? Tire, também do convite.
- Mais de um número forte num slide, mais de 3 datas, termo técnico, uma segunda explicação? Corte.
- A lição contradiz a história ou a oferta, ou para antes de dizer o que fazer? Acerte com o que já está no material.
- O último slide pede só isto: ${textoDaChamada(chamada)}? Se o dono disse que entrega alguma coisa, ele diz o que a pessoa ganha, ligado ao que foi contado?
- Slide sem negrito está certo: não ponha só pra ter.
`,
  numeros: 'Tire do texto e diga a mesma coisa sem número. Só fica a contagem do próprio slide ("3 passos" com três passos).',
  encurtar: 'Corte palavra que não faz falta e troque frase comprida por uma mais direta. O negrito continua. Não troque o fim por dois-pontos nem por pergunta, e não use abreviação nem reticências.',
  devolver: `Devolva só os slides que você mudou, com o texto inteiro de cada um. Se não mudou nenhum, devolva a lista vazia.\n${SO_JSON}`,
  resposta: { escrever: `${SO_JSON}\n{"slides": [{"campos": {"texto": "Um parágrafo.\\n\\nOutro, com **um trecho** forte."}}, {"campos": {"texto": "Um slide sem negrito."}}]}`, converter: `${SO_JSON}\n{"slides": [{"de": ["s1"], "campos": {"texto": "Um parágrafo.\\n\\nOutro, com **um trecho** forte."}}, {"de": ["s2", "s3"], "campos": {"texto": "Um slide sem negrito."}}]}`, mudou: `Só os slides que mudaram, com o texto inteiro de cada um. ${SO_JSON}`, revisao: '{"slides": [{"id": "s1", "campos": {"texto": "..."}}]}', slide: '{"slides": [{"id": "s2", "campos": {"texto": "..."}}]}' },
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
