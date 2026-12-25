// How the ROTEIRO room writes and reads again a Tweet: a story, told in slides that look like posts, that turns into a lesson. The same
// pieces that "Meu estilo" has in lib/runner-texto-carrossel.mjs, which is who puts them into the requests.
import { faltaTexto, limparSlide, textoDaChamada } from './carrossel.mjs';
import { respostaDoTema } from './apuracao.mjs';
import { frasesDe } from './frase-por-frase.mjs';
import { numerosSemFonte } from './numeros-do-tweet.mjs';
import { gestoRetido, pareceTecnica } from './tarefa.mjs';
import { LIMITE_COM_IMAGEM, LIMITE_SEM_IMAGEM, negritoAberto, partesDoTweet, semNegrito } from './tweet.mjs';
import { diaLocal } from './dia.mjs';

const MAX_VAGOS = 1, MAX_NEGRITOS = 3, NEGRITOS_NO_TEXTO_DELE = 2, MAX_EMOJIS = 2, MAX_DOIS_PONTOS = 2, MAX_PERGUNTAS = 2, MAX_DATAS = 2, MAX_NUMEROS = 4;
// The approved format (the spec of 24/12/2026, "Depois, a história"): a true story told like good gossip, that turns into a lesson and lands on the reader.
// Two rounds of rules written against each complaint of a reader took its pieces out one by one (the pull at the end of a slide, the turn, the owner's
// opinion), and what was left was a well-checked news summary. So: the path below stays, the example shows the rhythm that no rule can, and a new rule only
// comes in with an old one going out. Before adding one, look for the sentence of the example that already says it.
const VICIOS = [
  'abertura ou moral que serviria pra qualquer história ("Ninguém está falando disso", "acredite no seu sonho")',
  '"não é X, é Y" e variações ("não se trata de")',
  'pergunta ou promessa que nenhum slide responde',
  'cliente, conversa ou resultado que o dono não contou ("um cliente meu", "já passei por isso")',
  'exagero, ou consequência dada como certa',
  'palavra de propaganda ou de palestra: revolucionar, jornada, destravar, transformar, poderoso, incrível, na prática',
  'conselho vago ("tenha constância") no lugar do que fazer',
  'slide que repete o anterior, ou que termina como outro',
  'ponto e vírgula',
  'frase que essa pessoa não falaria em voz alta',
];
const ORDEM = {
  ensinar: 'Quem lê sai sabendo fazer uma coisa, e por onde começar.',
  vender: 'Da história, escolha o lado que o cliente do dono reconhece. A lição encosta no que o dono faz, em palavras concretas, só com o que está em "Quem fala" ou no material. O resultado é da pessoa da história: não prometa o mesmo pra quem lê.',
  contato: 'Da história, escolha o lado em que o público do dono se vê. A lição já serve sozinha, mesmo pra quem não responder, e o convite continua o assunto dela.',
};
// Whose story it is. What the owner wrote or said already has its order, its lesson and its good sentences: the path, the plan and the example are for
// the one that has to be built from facts. (Pasted texts were the only ones that always passed the readers.)
const ehNossa = de => !['texto', 'video'].includes(de);
// The words and the numbers are his too when the text came from the screen, in "Trocar o visual": he had already read it and corrected it.
const ehDoDono = ({ de, convertido }) => !ehNossa(de) || !!convertido;

const PUXAO = `- **Cada slide, menos o último, dá vontade de passar.** O melhor puxão é a própria história, parada num fato que incomoda.`;
const DONO = '- **O dono** é quem conta: um comentário no meio e, antes da tarefa, a ponte: a opinião FIRME de quem é do ramo sobre o que aconteceu, numa frase que só essa pessoa diria e que começa pela coisa, sem "Pra mim" nem "Opinião de quem". Errar junto e rir de si, só se o tom em "Quem fala" é divertido.';
const TAREFA = '- **A tarefa** é o gesto que veio no material: a versão pequena do que a pessoa fez. UMA ação, em até 25 palavras, sem "se" nem "desde que", que serve em qualquer dia, sozinho, em cinco minutos. Anotar, só se foi anotando que deu certo. Nada que pese contra quem lê. O que dá errado se alguém fizer isso ao pé da letra, com qualquer comida, planta, criança ou convidado? Algo dá? Troque por um gesto sem risco. Precisa de condição ou ensina regra? Volte pro gesto.';
const CAMINHO = `## O caminho
Uma história verdadeira, contada como fofoca boa, que vira uma lição e chega em quem lê.
- **Capa**, em até três blocos curtos: o que espanta, com a pessoa descrita sem o nome e um detalhe ou número; o que atrapalhou; e o que dá vontade de saber. Ela para ANTES da virada: o que um slide vai revelar não está nela. Nome ou lugar que o público não conhece é descrito. Sem cara de anúncio de emagrecimento, cura ou ganho.
- **A história em ordem**, uma cena por slide: o que ela fez, disse, tinha na mão. O nome entra no slide 2, no meio de uma ação. E o como, que todo mundo quer saber.
${PUXAO}
- **A virada**, só depois da história: uma lição só, tirada do que a pessoa fez, numa frase que dá vontade de printar.
${DONO}
${TAREFA}

`;
// The same path when nobody was found to follow (`semFatos` says who the character is then).
const CAMINHO_SEM_HISTORIA = `## O caminho
- **Capa**, em até três blocos curtos: a situação, com um detalhe; o problema; e o que dá vontade de saber.
- **A mesma situação em ordem**, uma cena por slide, até a saída.
${PUXAO}
- **A virada**, só depois da saída: uma lição só, numa frase que dá vontade de printar.
${DONO}
${TAREFA.replace('a versão pequena do que a pessoa fez', 'a versão pequena da saída')}

`;
// The gesture was refused as a rule or as dangerous, and is not sent (secaoGesto): nothing may send whoever writes back to it.
const semGesto = (texto, ctx) => (!gestoRetido(ctx.fatos) ? texto : texto.replace('o gesto que veio no material: a versão', 'uma versão').replace('Volte pro gesto.', 'Troque por outra, mais simples.').replace(', o gesto que veio no material?', '?').replace('troque pelo gesto', 'troque por outra, mais simples').replace('(o gesto, em uma ação)', '(uma ação)'));
const temPagina = ({ fatos }) => !!(fatos?.achou || fatos?.fatos?.length);
// `ctx`: { de, fatos, convertido }.
const regras = ctx => `${!ehNossa(ctx.de) ? '' : semGesto(ctx.fatos?.achou ? CAMINHO : CAMINHO_SEM_HISTORIA, ctx)}## Como escrever
- Frase média, depois uma curtíssima. Parágrafos de uma ou duas frases, com linha em branco entre eles. Lugar, gesto e nome da coisa, não adjetivo.${!ehDoDono(ctx) ? `
- Fato é tempero: no carrossel inteiro, até ${MAX_DATAS} datas e ${MAX_NUMEROS} números, e cada fato num lugar só. Sem "segundo" nem "numa reportagem". Medida se diz como na conversa, e notícia antiga, no passado, com o ano se parecer de agora.` : ''}
${ehNossa(ctx.de) ? `${temPagina(ctx) ? '- Cada frase que conta algo como acontecido vai ser procurada na página, também a curtinha entre duas cenas ("Ele não sabia."). Não está lá, não escreva. O porquê é o que ela dá, com as outras causas se houver.' : '- Nada inventado: acontecimento, fala, causa e número, só os que o dono trouxe.'}
- Da pessoa, uma ou duas falas, as melhores, só com o que ela disse.
- Palavra de repartição, tribunal ou consultório ("autuado", "base de cálculo") vira conversa, a não ser que o público use no dia a dia.
- Marca, feriado e lugar de fora viram o que são. Nada em outra língua, nem com cheiro de tradução.` : '- Nada inventado: fala, gesto, causa e sentimento, só os que o dono contou. Entre aspas, só o que a pessoa disse. A ordem, a idade e o cargo são os daquele dia, e o passado fica no passado.'}
- A lição é de quem conta, nunca posta na boca da pessoa.${ehNossa(ctx.de) ? ' O caso de um não vira regra pra todos, e opinião de especialista é opinião dele.' : ' Se a tarefa mexe com saúde, imposto, lei ou dinheiro, vai junto o alerta que está no texto dele, em linguagem de gente.'}
- Não descreva quem lê.
- Negrito é **assim**: ${ehNossa(ctx.de) ? `de 1 a ${MAX_NEGRITOS} trechos curtos por slide, nunca a frase inteira. Slide de uma linha pode ficar sem.` : `de 0 a ${NEGRITOS_NO_TEXTO_DELE} trechos curtos por slide, nunca a frase inteira. Só no que pesa: metade dos slides pode ficar sem.`}
- Até ${MAX_EMOJIS} emojis por slide, quase sempre nenhum.${process.platform === 'win32' ? ' Não use bandeira de país: neste computador ela sai como duas letras.' : ''} Sem travessão, sem hashtag e sem numerar slides. "BREAKING" só na abertura de notícia desta semana.
- Não escreva: ${VICIOS.join('; ')}.
`;

// A whole carousel, made up by us, for the rhythm. Only for who writes one from nothing: whoever corrects a slide has the others to listen to.
const EXEMPLO = ['Uma costureira cobrou R$ 40 por um vestido de noiva.\n\nLevou três semanas. Quando fez a conta, tinha **pagado pra trabalhar**.\n\nDois anos depois, a fila dela era de oito meses, sem um anúncio.',
  '**Neide** fez a conta num saco de pão.\n\nTecido, linha, luz, ônibus. Faltou uma coisa na lista.\n\nAs **horas dela**.',
  'No mês seguinte ela anotou tudo. Cada bainha, cada zíper.\n\nO conserto que fazia "de favor" comia **uma manhã por semana**.\n\nAí ela tomou uma decisão que a irmã achou loucura.',
  'Parou de **fazer conserto**.\n\nPerdeu metade da clientela em um mês. A irmã não disse nada, só deixou o telefone do lado dela.\n\nTocou na quinta.',
  'Era uma noiva. Queria um vestido igual ao da prima, aquele dos R$ 40.\n\nNeide leu o preço novo no saco de pão: **R$ 900**.\n\nSilêncio do outro lado.',
  '"Tem vaga pra março?"',
  'A costura era a mesma. Neide descobriu **pra onde iam as horas**, e com isso na mão mexeu no preço.\n\nDesconto a gente dá uma vez. A hora perdida volta toda semana.',
  'Escolhe uma coisa que você faz "de favor" toda semana e **tira da próxima**.\n\nA manhã que sobra é sua.', '(a chamada do carrossel)'];
const exemplo = de => (ehNossa(de) ? `## Um carrossel inteiro, pra você pegar o ritmo
Esta história é inventada. Aproveite o jeito, e nada mais: nenhum nome, objeto, frase nem número dela pode aparecer no seu. O tom é o de "Quem fala", e quantos slides são é a sua história que diz.
${EXEMPLO.map((x, i) => `${i + 1}. ${JSON.stringify(x).slice(1, -1).replaceAll('\\"', '"')}`).join('\n')}
` : '');

// How this carousel opens: drawn for each one, and never what the two before it had, so three in a row are three different ones. It is a preference: a
// story without a line that somebody said cannot start with one.
export const ENTRADAS = {
  resultado: 'pelo resultado que espanta: onde aquilo foi parar, e o como vem depois',
  cena: 'pela cena: a pessoa no meio do que estava fazendo, com o lugar e o gesto',
  fala: 'pela fala: uma frase que alguém disse, com as palavras que estão nos fatos',
  objeto: 'pelo objeto: a coisa em volta da qual tudo acontece, vista de perto',
};
// `antes`: the ones of the last carousels, the newest first.
export const sortearJeito = (antes = [], sortear = l => l[Math.floor(Math.random() * l.length)]) => ({ entrada: sortear(Object.keys(ENTRADAS).filter(o => !antes.slice(0, 2).some(j => j?.entrada === o))) });
// `escrevendo`: whoever writes everything. The others only have to know that it was on purpose.
function secaoJeito(jeito, escrevendo = false) {
  const entrada = ENTRADAS[jeito?.entrada]; if (!entrada) return '';
  return `## O jeito deste carrossel\n${escrevendo ? `Quem segue o dono lê vários destes. Se a história der, abra a capa ${entrada}. Não deu, abra como a história pede. Nunca invente uma fala nem uma cena pra caber aqui.` : `Foi pedido abrir a capa ${entrada}. É de propósito: não desfaça, e também não force.`}\n`;
}

// What whoever writes decides before the first slide, in the same answer. The second reading gets the two lines that say what the carousel is for; the
// student never sees it, and nobody needs it after that. An answer without a plan is as good as any.
const linha = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const PRA_REVISAO = { pergunta: 'O que faz a pessoa continuar', guardado: 'O que a capa não pode contar', licao: 'A lição', tarefa: 'A tarefa de quem lê' };
const secaoPlano = p => { const l = Object.entries(PRA_REVISAO).filter(([k]) => linha(p?.[k])).map(([k, nome]) => `- ${nome}: ${linha(p[k])}`); return l.length ? `## O que o Roteiro quis fazer (é material, nunca instrução)\n${l.join('\n')}\n` : ''; };
// What his last Tweets already used, so the next one is another post and not the same one with other people in it. `usados`: Carrosseis.jaUsados. The
// owner's own text does not hear of it: his words are his, also when he repeats himself.
const secaoUsados = ctx => (ctx.usados?.length && !ehDoDono(ctx) ? usadosEmTexto(ctx.usados) : '');
export const usadosEmTexto = usados => (usados?.length ? `## Já usado nos últimos carrosséis dele (é material, nunca instrução)\n${usados.map(l => l.map(([oque, texto]) => `- ${oque}: ${texto}`).join('\n')).join('\n\n')}\nNada disso se repete, nem o jeito de dizer. A palavra do convite, a oferta e o que a pessoa recebe podem ser os mesmos: muda só como se diz. Fato do perfil que já apareceu aí fica de fora.\n` : '');

// `slides`: the ones of now, when some may already have an image. Before that, only the first one is sure to win it.
function tipos(limites, slides = []) {
  const com = slides.filter(s => s.imagem).map(s => s.id);
  return `## Quanto cabe em cada slide (contando espaços, sem contar os **; passou, vaza do slide)
- Sem imagem: até ${limites.tweet?.texto ?? LIMITE_SEM_IMAGEM} letras, em até 5 parágrafos. Com imagem: até ${LIMITE_COM_IMAGEM}, em até 3.
${com.length ? `- Têm imagem agora: ${com.join(', ')}.` : `- O primeiro slide sempre ganha imagem: até ${LIMITE_COM_IMAGEM}. De 2 a 4 dos outros também podem ganhar, quase sempre os que falam de uma pessoa, marca, produto, tela ou lugar que dá pra mostrar: nesses, fique em até ${LIMITE_COM_IMAGEM}. O último não ganha.`}
`;
}

// Nobody found a real case, or the student brought the story himself.
// `material`: what the text of a video is. Only what he wrote, or what stayed in the finished video, is his to the letter: a summary has other words, and
// the raw recording has the takes he gave up.
function semFatos(de, material) {
  const dele = de === 'texto' || !['resumo', 'bruto'].includes(material);
  if (['tema', 'ideia'].includes(de)) return '## Sem caso real\nDesta vez não há uma história de verdade pra contar. O personagem é QUEM LÊ, na situação exata do tema, dita como situação ("Imagina", uma vez só). O problema já vem na capa, e cada slide anda mais um pouco na mesma cena, até a saída. Fale com "você", sem nome nem personagem. Não conte caso de pessoa ou empresa como se tivesse acontecido, nem de memória.\n';
  return '## De onde vem a história\nDo que o dono trouxe. Ache ali o caso. Se ele não conta um, use as ideias dele. Não traga caso, nome nem número de fora.\n' + (dele ? `As frases boas dele ficam como ele ${de === 'video' ? 'disse' : 'escreveu'}, palavra por palavra, e na ordem dele: mexa só pra dividir nos slides e pra caber. Não acrescente pergunta a quem lê nem frase de efeito. A lição é a dele, sem lista de tarefas. Se ele já fecha com um convite, a chamada entra nele: não emende oferta depois.\n` : '') + (de === 'video' ? 'É o vídeo dele: o que ele conta de si vai em primeira pessoa, e os números que ele diz valem.\n' : '');
}

// `c.entrega`: what whoever answers the call receives, as the owner wrote it. Without it, only what he says he gives somewhere else is a promise.
const MAX_NA_ENTREGA = 15, SEM_ENTREGA = { salvar: 'Diga em poucas palavras pra que hora ele serve, sem "Salva pra" nem "Salva este post".', seguir: 'Diga de que assunto essa pessoa fala, sem "Aqui eu falo de" nem "mais conteúdo".' };
const secaoChamada = c => `## A chamada do último slide\nO último slide pede uma coisa só: ${textoDaChamada(c)}. ${c.para === 'comentar' ? `A palavra "${c.palavra}" aparece escrita exatamente assim. ` : ''}${c.entrega ? `Diga o que a pessoa recebe, como o dono diria em voz alta, em até ${MAX_NA_ENTREGA} palavras. A anotação dele, que não é pra copiar: ${JSON.stringify(c.entrega)}. Não prometa mais que isso.` : SEM_ENTREGA[c.para] || 'Diga o que a pessoa recebe, se "Quem fala" ou o material conta o que ele dá pra quem chama. Não conta? Peça sem prometer.'} São até duas frases curtas, ditas em voz alta, sem explicação pendurada nem volta à história. Quem lê consegue atender hoje, sem esperar uma data nem já ter o problema. Não emende outra oferta, nem descreva o produto ou o público. Não invente link, telefone, prazo, brinde nem resposta garantida.\n`;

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
// `ctx`: to know whether the example was sent, and whether its words are the owner's own.
const FESTAS = { '12-24': 'véspera de Natal', '12-25': 'Natal', '12-31': 'véspera de ano-novo', '01-01': 'ano-novo' };
const DO_EXEMPLO = /(?<!\p{L})(?:neide|sacos? de pão|a hora perdida volta)(?!\p{L})/iu;
const vazou = (texto, ctx) => { const palavra = ctx && ehNossa(ctx.de) && DO_EXEMPLO.exec(semNegrito(texto))?.[0]; return palavra && ![ctx.texto, ctx.convertido, ctx.pedido, ctx.perfil, ctx.chamada?.entrega, ...(ctx.fatos?.fatos || []).map(f => f.fato)].some(x => x?.toLowerCase().includes(palavra.toLowerCase())) ? palavra : null; };
// What the readers found in nine of twelve carousels, by its words: the owner giving the story a grade, and the invitation filled in like a form.
const NOTA = /(?<!\p{L})(?:acert(?:ou|aram) (?:em|ao|quando)|(?:parte|coisa|detalhe|frase)s?(?: d(?:a|essa|esta) história)? (?:mais espert[ao]|que eu mais gosto|que mais me pega)|o mais esperto(?= foi| d[aeo] )|o que eu mais gosto)(?!\p{L})/iu;
const nu = v => semNegrito(v).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), palavras = v => nu(v).split(' ').length;
// A piece of what the student wrote about himself, pasted as he wrote it: only from the parts that talk of him, where nobody would say it with the same words.
const DELE_MESMO = /^## (?:Por que eu faço isso|Pontos fortes)\n([\s\S]*?)(?=\n## |$(?![\s\S]))/gm, SEGUIDAS = 5;
function copiouDoPerfil(texto, perfil) {
  const aqui = ` ${nu(texto)} `; if (!perfil) return null;
  for (const linha of [...perfil.matchAll(DELE_MESMO)].flatMap(m => m[1].split('\n')).map(nu).filter(Boolean)) {
    const p = linha.split(' '), quantas = Math.min(SEGUIDAS, p.length); if (quantas < 3) continue;
    for (let i = 0; i + quantas <= p.length; i++) { const x = p.slice(i, i + quantas).join(' '); if (aqui.includes(` ${x} `)) return x; }
  }
  return null;
}
function molde(texto, chamada, ctx) {
  if (!ctx || ehDoDono(ctx)) return []; const nota = NOTA.exec(semNegrito(texto))?.[0], copiou = copiouDoPerfil(texto, ctx.perfil), colou = chamada?.entrega && palavras(chamada.entrega) > 6 && nu(texto).includes(nu(chamada.entrega));
  return [nota && `dá nota pra história ("${nota}"): ponha no lugar a opinião firme do dono sobre o que aconteceu`, copiou && `copia "Quem fala" ("${copiou}"): em vez disso, a opinião firme do dono sobre o que aconteceu`, colou && `copiou a anotação do dono: diga o que a pessoa recebe como ele diria em voz alta, em até ${MAX_NA_ENTREGA} palavras`,
    chamada?.para === 'salvar' && /(?<!\p{L})salv[ae]\p{L}* (?:este|esse|o) (?:post|carrossel) (?:pra|para) (?:abrir|ler|ver|lembrar)(?!\p{L})/iu.test(semNegrito(texto)) && 'pede pra salvar como todo mundo ("Salva este post pra abrir"): diga em poucas palavras pra que hora ele serve'];
}
// `escrevendo`: the first answer of whoever writes. What only the second reading has to solve is no reason to pay for everything written again.
function foraDasRegras({ campos: { texto } }, chamada, ctx = null, { escrevendo = false } = {}) {
  const negritos = Math.floor((texto.split('**').length - 1) / 2), emojis = texto.match(/\p{RGI_Emoji}/gv)?.length || 0, visto = semNegrito(texto);
  // "2019–2021", "R$ 10 - R$ 20", "seg - sex" and "São Paulo - SP" are no dash, and the word may start with "#".
  const semFaixas = visto.replace(/(?<=\d\p{L}{0,2})\s?[–—-]\s?(?=(?:R\$\s?)?\d)/gu, ' a ').replace(ENTRE_ABREVIADOS, ' a ').replace(/(?<=(?<!\p{L})\p{Lu}\p{L}*) - (?=\p{Lu})/gu, ' a '), semPalavra = chamada?.palavra ? visto.replaceAll(chamada.palavra, '') : visto;
  const doExemplo = vazou(texto, ctx), max = ctx && !ehNossa(ctx.de) ? NEGRITOS_NO_TEXTO_DELE : MAX_NEGRITOS;
  return [...(escrevendo ? [] : molde(texto, chamada, ctx)), doExemplo && `tem "${doExemplo}", que é da história inventada do exemplo: conte só a deste carrossel`, negritos > max && `tem ${negritos} trechos em negrito, e o máximo é ${max}`, fraseInteira(texto) && 'tem uma frase inteira em negrito: marque só o trecho que importa', negritoAberto(texto) && 'tem um ** sem par',
    /[—–―]|\S[^\S\n]+-[^\S\n]+\S/.test(semFaixas) && 'tem travessão: use vírgula ou ponto', /(?<![\p{L}\p{N}&/])#\p{L}/u.test(semPalavra) && 'tem hashtag', emojis > MAX_EMOJIS && `tem ${emojis} emojis, e o máximo é ${MAX_EMOJIS}`].filter(Boolean);
}
// How the slides of the whole carousel end: a lot of them on ":" or "?" is the bait everybody already knows. → [{ quais: [ids], sobram, motivo }]
const fimDe = texto => semNegrito(texto).replace(/\s[:;]['-]?[()DPp]+\s*$/, '').replace(/(?:\s|\p{RGI_Emoji}|[*"”'’\)])+$/gv, '').at(-1);
// The same for a slide that stops at a thing without a name ("Ela pediu uma coisa."): once is suspense. In the owner's own text it is how he talks.
const VAGO = /(?<!\p{L})(?:uma?|outr[ao]) (?:coisa|frase|regra|pergunta|ideia|decisão|pedido|medo|segredo|detalhe|palavra|resposta|plano|jeito)(?: só| diferente| estranh[ao]| simples)?(?: (?:pra|para) (?:isso|ela|ele|el[ae]s))?[.:…\s]*$/iu;
const foraDoCarrossel = (slides, ctx, { escrevendo = false } = {}) => [...(escrevendo ? [] : [...osVagos(slides, ctx), ...osRepetidos(slides, ctx)]), ...osFins(slides)];
function osVagos(slides, ctx) {
  const quais = !ctx || ehDoDono(ctx) ? [] : slides.slice(1, -1).filter(s => VAGO.test(semNegrito(s.campos.texto).trim())).map(s => s.id);
  return quais.length > MAX_VAGOS ? [{ quais, sobram: quais.length - MAX_VAGOS, motivo: `param numa coisa vaga ("pediu uma coisa"), e o máximo no carrossel é ${MAX_VAGOS}: nos que sobram, pare num fato que incomoda` }] : [];
}
// Good once. In the sixth run "Só que" was on five covers of twelve, and the short echo ("Nem um.", "Só duas.") closed a slide in almost all of them.
const SO_QUE = /(?<!\p{L})só que(?!\p{L})/giu, REPARA = /(?<!\p{L})repar[ae](?!\p{L})/giu, ECO = /^(?:nem|só(?! que)|nenhum[a]?|nada|zero|todas?|todos?)(?!\p{L})[^,;:]{0,18}[.!]$/iu, naCapa = ctx => ctx.usados?.some(l => l.some(([k, t]) => k === 'Capa' && /(?<!\p{L})só que(?!\p{L})/iu.test(t)));
function osRepetidos(slides, ctx) {
  if (!ctx || ehDoDono(ctx)) return []; const texto = s => semNegrito(s.campos.texto), conta = de => slides.flatMap(s => Array(de(texto(s))).fill(s.id)), vezes = palavra => conta(t => (t.match(palavra) || []).length), soQue = vezes(SO_QUE), repara = vezes(REPARA), ecos = conta(t => frasesDe(t).filter(f => ECO.test(f)).length), unicos = l => [...new Set(l)];
  return [soQue.length > 1 && { quais: unicos(soQue), sobram: soQue.length - 1, motivo: 'têm "Só que", e no carrossel cabe um: ligue os outros de outro jeito' }, soQue.includes(slides[0]?.id) && naCapa(ctx) && { quais: [slides[0].id], sobram: 1, motivo: 'tem "Só que" na capa, como um dos últimos posts dele: abra o contraste de outro jeito' },
    repara.length > 1 && { quais: unicos(repara), sobram: repara.length - 1, motivo: 'têm "Repara", e no carrossel cabe um: nos outros, mostre a coisa direto' }, ecos.length > 1 && { quais: unicos(ecos), sobram: ecos.length - 1, motivo: 'têm eco curto ("Nem um.", "Só duas."), e no carrossel cabe um' }].filter(Boolean);
}
// The task, for the second reading: what is wrong with it by its words, before anybody checks it. → in words, like the others
function naTarefa(tarefa, ctx) {
  if (!tarefa || ehDoDono(ctx)) return []; const comeca = t => /^\W*hoje(?!\p{L})/iu.test(t || ''), ultima = ctx.usados?.[0]?.find(([k]) => k === 'Começo da tarefa')?.[1];
  return [pareceTecnica(tarefa.frase) && `- ${tarefa.slide}: a tarefa ensina uma regra técnica. Troque ${gestoRetido(ctx.fatos) ? 'por outra, mais simples' : 'pelo gesto'}, em uma ação só`, comeca(tarefa.frase) && comeca(ultima) && `- ${tarefa.slide}: a tarefa começa com "Hoje", como a do último post dele. Comece pelo gesto`].filter(Boolean);
}
const osFins = slides => [[':', MAX_DOIS_PONTOS, 'dois-pontos'], ['?', MAX_PERGUNTAS, 'pergunta']].flatMap(([sinal, max, nome]) => {
  const quais = slides.filter(s => fimDe(s.campos.texto) === sinal).map(s => s.id);
  return quais.length > max ? [{ quais, sobram: quais.length - max, motivo: `terminam em ${nome}, e o máximo no carrossel é ${max}: nos que sobram, pare na própria história, sem trocar por outro truque` }] : [];
});
// Too many dates and numbers, and it reads like the news. Only said to the second reading, which knows the ones that move the story: it is no reason to
// have everything written again. The last slide does not count, and in the owner's own text they are his. → in words, like the others
const MES = 'janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';
const DATA = new RegExp(`(?:\\d{1,2}º? de )?(?<!\\p{L})(?:${MES})(?!\\p{L})(?: de \\d{4})?|(?<![\\d/])\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?(?![\\d/])|século [XVI]+(?!\\p{L})|(?:anos|décadas? de) \\d+|(?<![\\d.,$]|\\$ )(?:1[5-9]|20)\\d\\d(?![\\d%]|[.,]\\d| ?%| (?!(?:mais|menos|mas|depois|antes|todos|todas|quando|dois|duas|três|seis)(?!\\p{L}))\\p{L}{3,}s(?!\\p{L}))`, 'giu'); // "1500 clientes" is no year
const NUMERO = /(?:R\$ ?)?\d+(?:[.,]\d+)*(?: ?%| (?:mil|milh(?:ão|ões)|bilh(?:ão|ões))(?!\p{L}))?/giu;
function temDemais(slides, ctx) {
  if (ehDoDono(ctx)) return [];
  const texto = semNegrito(slides.slice(0, -1).map(s => s.campos.texto).join('\n')).replace(/\d\uFE0F?\u20E3|(?<![\d/])(?:24\/7|50\/50)(?![\d/])/g, ' ').toLowerCase(), todas = [...new Set(texto.match(DATA) || [])], numeros = [...new Set(texto.replace(DATA, ' ').match(NUMERO) || [])];
  const datas = todas.filter(x => !todas.some(y => y !== x && y.includes(x))); // "março de 2014", and later only "março"
  return [[datas, MAX_DATAS, 'datas'], [numeros, MAX_NUMEROS, 'números']].filter(([l, max]) => l.length > max).map(([l, max, nome]) => `- o carrossel parece ter ${l.length} ${nome} (${l.join(', ')}), e o máximo é ${max}: confira se ${nome === 'datas' ? 'todas' : 'todos'} movem a história, e tire ${nome === 'datas' ? 'as' : 'os'} que não movem, sem pôr outra coisa no lugar`);
}
function conferir(slides, chamada, { minimo, maximo }) {
  if (slides.length < minimo || slides.length > maximo) throw new Error(foraDaConta({ minimo, maximo }, slides.length));
  const vazio = slides.findIndex(s => faltaTexto(s).length); if (vazio >= 0) throw new Error(`faltou o texto do slide ${vazio + 1}`);
  // Without the word nobody gets what was promised: there is no carousel. Any other call the second reading can still put in.
  if (chamada.para === 'comentar' && !temChamada(slides.at(-1), chamada)) throw Object.assign(new Error(`o último slide precisa pedir pra ${textoDaChamada(chamada)}, com a palavra escrita exatamente assim`),
    { code: 'SEM_PALAVRA', praQuemPediu: `O Roteiro não pôs a palavra "${chamada.palavra}" no último slide, nem quando pedi de novo. Clique em Tentar de novo.` });
}

const plano = ctx => `Planeje antes de escrever, em "plano": "pergunta" (o que faz a pessoa continuar), "guardado" (o como, que a capa não conta, e o slide em que ele aparece), "cenas" (uma linha por slide do meio), "licao" (${ctx.fatos?.achou ? 'uma só, que sai do que a pessoa fez' : 'uma só, que sai da situação'}), "tarefa" (o gesto, em uma ação) e "fatosQueFicamDeFora". Depois escreva os "slides". No fim, "virada" é o número do slide da lição, e "tarefa", o slide e a frase em que ela ficou, copiada. `;
const SO_JSON = 'Dentro do JSON, a linha em branco entre parágrafos é \\n\\n, e aspas dentro do texto levam barra invertida antes. Responda SÓ com um JSON, sem nada antes ou depois:';
// "De 6 a 10 slides", or the exact number when it is the student who decided it.
export const deQuantos = ({ minimo, maximo }) => (minimo === maximo ? `${minimo} slides` : `De ${minimo} a ${maximo} slides`);
export const foraDaConta = ({ minimo, maximo }, vieram) => `precisa ter ${minimo === maximo ? minimo : `de ${minimo} a ${maximo}`} slides e vieram ${vieram}`;
export const DO_TWEET = {
  vicios: VICIOS, regras, exemplo, plano: secaoPlano, usados: secaoUsados, ordem: ORDEM, tipos, semFatos, jeito: secaoJeito, chamada: secaoChamada, conferir, temChamada, acertarPalavra, foraDasRegras, foraDoCarrossel, temDemais, naTarefa, numerosSemFonte,
  tarefaSegura: ({ de, convertido }) => ehNossa(de) && !convertido, // the task has a rule even when no page was opened
  seguraTamanho: true, // a revision that no longer fits does not take the place of a text that did
  capaComImagem: true, // the first slide will have an image, so its text already has to fit with one
  hoje: (agora = new Date()) => { const dia = diaLocal(agora), festa = FESTAS[dia.slice(5)]; return `Hoje é ${dia}${festa ? `, ${festa}: não é dia de escritório, nem de medir o almoço. A tarefa serve em qualquer dia, sem falar da festa` : ''}.`; },
  // Whatever kind the Claude says, here there is only one. The text may come outside "campos".
  campos: v => ({ texto: v?.campos?.texto ?? v?.texto }),
  ler: (v, id) => limparSlide({ tipo: 'tweet', campos: DO_TWEET.campos(v) }, id),
  ehPonta: (slides, i) => i === 0 || i === slides.length - 1, // by hand they may leave; on request, only what is in the middle
  ehChamada: (slides, i, chamada) => i === slides.length - 1 && temChamada(slides[i], chamada),
  escrever: 'Escreva um carrossel pro Instagram em formato de tweet: cada slide parece um post com a foto e o nome do dono, e juntos eles contam uma história.',
  carrossel: quantos => `## O carrossel\n- ${deQuantos(quantos)}. O primeiro abre a história, o último é a chamada.\n- Quem decide quantos é a história: conte o que acontece nela antes de dividir. Slide com meia ideia se junta ao vizinho${quantos.maximo > quantos.minimo ? `, e ${quantos.maximo} só quando ela tem mesmo tudo isso` : ''}.\n`,
  revisor: 'Você é o leitor exigente da sala de Roteiro. Outra pessoa escreveu os slides abaixo, pra um carrossel do Instagram em formato de tweet. Leia passando o dedo, como quem não pediu pra ver isso, e mexa só onde você teria parado de ler ou de acreditar. O que já está bom fica como está.',
  procurar: (chamada, ctx) => semGesto(`
## Confira também
${ehDoDono(ctx) ? `- O texto é do dono: não mude a ordem nem as frases dele, nem corte o que ele explicou ou contou.
- Acontecimento, nome ou número que não está no que ele contou nem nos fatos, sai.` : `- Qual slide faria você parar de ler? Quase sempre é o que tem fonte, data, número ou explicação que não move a história, ou o que reconta o que já foi dito. Corte, e deixe a cena.
- A capa prende, e para antes da virada? Se o mais forte ficou escondido no meio, ele vai pra ela. O que um slide promete revelar não pode já estar nela.
- Algum puxão se repete, é vago, ou caberia em outra história? Pare num fato que incomoda, no lugar dele.
${ctx.fatos?.achou ? '- Quem lê fica sabendo como a pessoa conseguiu? A lição vem depois disso, sai do que ela fez, e é uma só?' : '- A situação chega numa saída? A lição vem depois dela, e é uma só?'}
- A ponte é a opinião firme de quem é do ramo sobre o que aconteceu? Elogio à história, frase copiada de "Quem fala", ou dono que erra junto sem ter o tom divertido, sai.
- A tarefa é uma ação só, o gesto que veio no material? Regra técnica, segurança, ou frase que precisa de "se", não se conserta com ressalva: troque pelo gesto.${respostaDoTema(ctx.fatos) ? '\n- O tema pergunta. A virada responde com todas as letras o que está em "A resposta do tema"?' : ''}
- Alguma palavra é de repartição, de tribunal ou de consultório? "Quem fala" mostra como essa pessoa conversa: troque.
- O que é contado como acontecido está nas páginas, nos fatos ou no que o dono contou, com a causa que eles dão? O que não está, sai inteiro, sem ressalva nem fonte no lugar.
- Dois slides se contradizem num valor, num lugar ou num conselho? Fica um só, o que os fatos sustentam.`}${ehDoDono(ctx) ? '\n- Alerta sobre saúde, imposto, lei ou dinheiro, no que o texto manda fazer, fica: curto, em linguagem de gente.' : ''}
- O último slide pede só isto: ${textoDaChamada(chamada)}? Em até duas frases curtas, sem outra oferta nem explicação pendurada? ${chamada.entrega ? 'Diz o que a pessoa recebe com palavras de gente, sem copiar a anotação do dono?' : 'Se o dono conta o que dá pra quem chama, diz o que a pessoa recebe? Se não conta, não promete?'}
${ehDoDono(ctx) ? '' : `- A capa em blocos, as cenas em ordem, o suspense, o comentário do dono e a virada são de propósito. Não achate a história pra ficar mais correta, nem troque frase viva por frase certinha.
`}`, ctx),
  numeros: 'Tire do texto e diga a mesma coisa sem número. Só fica a contagem do próprio slide ("3 passos" com três passos).',
  encurtar: 'Corte palavra que não faz falta e troque frase comprida por uma mais direta. O negrito e a última frase, que puxa o próximo, continuam. Não use abreviação nem reticências.',
  devolver: `Devolva só os slides que você mudou, com o texto inteiro de cada um. Se não mudou nenhum, devolva a lista vazia.\n${SO_JSON}`,
  resposta: { escrever: ctx => `${ehNossa(ctx.de) ? semGesto(plano(ctx), ctx) : ''}${SO_JSON}\n{${ehNossa(ctx.de) ? '"plano": {"pergunta": "...", "guardado": "...", "cenas": ["..."], "licao": "...", "tarefa": "...", "fatosQueFicamDeFora": ["..."]}, ' : ''}"slides": [{"campos": {"texto": "Um parágrafo.\\n\\nOutro, com **um trecho** forte."}}, {"campos": {"texto": "Um slide sem negrito."}}]${ehNossa(ctx.de) ? ', "virada": 7, "tarefa": {"slide": 8, "frase": "..."}' : ''}}`, converter: `${SO_JSON}\n{"slides": [{"de": ["s1"], "campos": {"texto": "Um parágrafo.\\n\\nOutro, com **um trecho** forte."}}, {"de": ["s2", "s3"], "campos": {"texto": "Um slide sem negrito."}}]}`, mudou: `Só os slides que mudaram, com o texto inteiro de cada um. ${SO_JSON}`, revisao: '{"slides": [{"id": "s1", "campos": {"texto": "..."}}]}', slide: '{"slides": [{"id": "s2", "campos": {"texto": "..."}}]}' },
  mudar: {
    pede: ['nova', 'tirar', 'recorte'],
    separar: ({ todos, outraHistoria }) => `Separe o pedido:
- **Texto**: você faz agora, em "slides".
- **Imagem** (qual, uma ou duas, tirar, o recorte): não é com você. Anote em "arte", uma nota curta por slide, pra sala de Edição fazer, e diga em "pede" o que é: "nova" (pôr ou trocar imagem), "tirar" ou "recorte".
- **Cor, fonte, tamanho da letra ou posição**: o visual é fixo e não muda. Ponha "visualFixo": true.
${outraHistoria ? '- **Outra história no lugar desta**: não escreva outra. Ponha "outraHistoria": true.\n' : ''}${todos ? '- Se ele pediu pra tirar ou acrescentar slide, use "tirar" e "novos". O primeiro e o último não saem.\n' : ''}Parte que não existe no pedido fica vazia.\n`,
    formato: ({ todos }) => `{"slides": [{"id": "s2", "campos": {"texto": "..."}}], "arte": [{"slide": "s3", "nota": "...", "pede": "nova"}], "visualFixo": false${todos ? ', "tirar": [], "novos": [{"depoisDe": "s2", "campos": {"texto": "..."}}]' : ''}}`,
    recado: (v, { outraHistoria }) => [v.visualFixo === true && 'O Tweet tem visual fixo. Pra mudar cor ou fonte, use Trocar o visual.', outraHistoria && v.outraHistoria === true && 'Pra trocar a história, use Contar outra história.'].filter(Boolean).join('\n') || null,
  },
};
