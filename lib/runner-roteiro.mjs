// The ROTEIRO room: hook, body and call to action in the owner's voice, from the idea and the chosen
// reference. No tools. The approved script is also saved as roteiro.md in the video folder.
// Scripts the owner approved "como estilo" (models) go into every prompt as the way to write, and can be asked
// for more of the same (gerarNoEstilo). An approved idea gets three scripts at once, each one by an angle of lib/angulos.mjs (escreverAngulos).
import path from 'node:path';
import { gravarInteiro } from './gravar.mjs';
import { rodarSala, extrairJSON, lerArquivo, montarPedido, pedirJSON, secaoAprendizados } from './runner-sala.mjs';
import { ANGULOS, ehAngulo, nomeDoAngulo, QUANTOS_ANGULOS, roteirosDe } from './angulos.mjs';
import { lerAprendizados, lerOQueFuncionou } from './aprendizados.mjs';
import { secaoEstrategia, textoDaEstrategia } from './estrategia.mjs';

export function roteiroEmTexto(r) {
  return [`# ${r.titulo}`, '', '## Gancho', r.gancho, '', '## Desenvolvimento', ...r.desenvolvimento.map((b, i) => `${i + 1}. ${b}`), '',
    '## Chamada pra ação', r.cta || '(sem chamada)', ''].join('\n');
}

export function secaoReferencia(r) {
  if (!r) return '';
  return `## Referência escolhida (inspire-se na estrutura, não copie o texto)\n${r.titulo} (${r.url})${r.porQueFuncionou ? `\nPor que funcionou: ${r.porQueFuncionou}` : ''}${r.gancho ? `\nGancho dela: ${r.gancho}` : ''}\n`;
}

// The last three models: enough to show the style without drowning the idea.
const MODELOS_NO_PROMPT = 3;
export function secaoModelos(modelos) {
  if (!modelos?.length) return '';
  const textos = modelos.slice(0, MODELOS_NO_PROMPT).map((m, i) => `### Modelo ${i + 1}\n${roteiroEmTexto(m.roteiro)}`);
  return `## Roteiros que o dono aprovou como estilo\nEscreva do mesmo jeito: como abre, o tamanho das frases, o ritmo, as palavras e como fecha. Nunca copie o assunto, os exemplos nem frases inteiras deles.\n\n${textos.join('\n')}`;
}

const REGRAS = [
  '- Português do Brasil, frases curtas, do jeito que se fala, no tom de voz de quem fala.',
  '- Gancho: uma frase que prende nos 3 primeiros segundos.',
  '- Desenvolvimento: de 3 a 7 blocos curtos, um por ideia.',
  '- Chamada pra ação: uma frase no fim.',
  '- Entre 30 e 90 segundos falados, salvo se o dono pedir outra coisa.',
  '- Sem travessão longo, sem frases de efeito vazias.',
  '- Não invente números, clientes nem histórias que o perfil não conta. Se a ideia pede uma conta, pode usar valores redondos de exemplo, dizendo que é um exemplo.',
];
const FORMATO = '{"titulo": "...", "gancho": "...", "desenvolvimento": ["...", "..."], "cta": "...", "duracaoSegundos": 60}';

// The other scripts of the same idea, whole: an example or an argument can only be avoided by who read it.
const secaoDosOutros = lista => `## Roteiros que o dono já tem desta ideia (não repita a primeira frase, os exemplos nem os argumentos deles)\n${lista.map(r => `### ${nomeDoAngulo(r.angulo)}\n${roteiroEmTexto(r.roteiro)}`).join('\n')}`;

// `angulo` and `outros` ([{ angulo, roteiro }]) come when one script among several is adjusted.
export function montarPromptRoteiro({ tema, abertura = null, modelos = [], perfil, estrategia = '', referencia = null, oQueFuncionou = null, aprendizados = '', revisao = null, anterior = null, angulo = null, outros = [] }) {
  return [
    'Você é a sala de ROTEIRO da Oficina de Conteúdo. Escreva o roteiro de um vídeo curto vertical (Reels/TikTok), falado pela pessoa olhando pra câmera.',
    '', '## A ideia do vídeo', tema, '',
    abertura ? `## Abertura já escolhida (use como gancho; pode ajustar uma palavra pra soar natural)\n${abertura}\n` : '',
    '## Quem fala', perfil || '(sem perfil preenchido: tom direto e casual, em português do Brasil)', '', ...(estrategia ? [secaoEstrategia(estrategia)] : []),
    secaoReferencia(referencia),
    // Mesmo texto da Pesquisa: o que a sala de Análise já viu funcionar nos posts deste perfil.
    oQueFuncionou ? `## O que já funcionou pra este perfil\n${oQueFuncionou}\n` : '',
    secaoModelos(modelos),
    secaoAprendizados(aprendizados),
    ...(ehAngulo(angulo) ? [`## O ângulo deste roteiro\n${nomeDoAngulo(angulo)}: ${ANGULOS[angulo].como}\nContinue nele, a não ser que o ajuste do dono peça outra coisa.\n`] : []),
    ...(outros.length ? [secaoDosOutros(outros)] : []),
    revisao && anterior ? `## Versão anterior\n${roteiroEmTexto(anterior)}\n` : '',
    revisao ? `## Ajuste pedido pelo dono\n${revisao}\n` : '',
    '## Regras', ...REGRAS,
    '', 'Responda SÓ com um JSON, sem nada antes ou depois:', FORMATO,
  ].join('\n');
}

const SEM_ROTEIRO = 'A sala de Roteiro não devolveu o roteiro. Tente de novo.';
export const lerRespostaRoteiro = texto => lerRoteiro(extrairJSON(texto));
function lerRoteiro(r) {
  const gancho = String(r?.gancho ?? '').trim();
  const desenvolvimento = (Array.isArray(r?.desenvolvimento) ? r.desenvolvimento : []).map(b => String(b ?? '').trim()).filter(Boolean).slice(0, 10);
  if (!gancho || !desenvolvimento.length) throw new Error(SEM_ROTEIRO);
  const d = Number(r.duracaoSegundos);
  return {
    titulo: String(r.titulo ?? '').trim().slice(0, 120) || 'Roteiro',
    gancho, desenvolvimento, cta: String(r.cta ?? '').trim(),
    duracaoSegundos: Number.isFinite(d) && d >= 5 && d <= 600 ? Math.round(d) : null,
  };
}

export const doCerebro = (cerebroDir, sala = 'roteiro') => ({ perfil: lerArquivo(path.join(cerebroDir, 'perfil.md')), estrategia: textoDaEstrategia(cerebroDir), oQueFuncionou: lerOQueFuncionou(cerebroDir),
  aprendizados: lerAprendizados(cerebroDir, sala) });

// Two hooks that only differ in capitals, accents and punctuation are the same sentence when spoken.
const comoSeFala = v => v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// One script, from an idea that may not be a video yet. Opening with the same sentence as one of `outros`, it is asked for once more, and then it stays.
export async function escreverRoteiro({ tema, abertura = null, referencia = null, revisao = null, anterior = null, angulo = null, outros = [], modelos = [], cerebroDir, pastaTrabalho, config, signal, run }) {
  const prompt = montarPromptRoteiro({ tema, abertura, referencia, revisao, anterior, angulo, outros, modelos, ...doCerebro(cerebroDir) });
  const sala = { prompt, pastaVideo: pastaTrabalho, config, signal, run };
  if (!outros.length) return lerRespostaRoteiro(await rodarSala(sala));
  const ganchos = new Set(outros.map(r => comoSeFala(r.roteiro.gancho))); let vez = 0, repetido = null;
  const { valor } = await pedirJSON({ ...sala, ler: texto => {
    let r = null; try { r = lerRespostaRoteiro(texto); } catch {}
    if (++vez === 2) return r ?? repetido;
    if (r && !ganchos.has(comoSeFala(r.gancho))) return r;
    repetido = r; throw new Error(r ? 'o gancho é a mesma primeira frase de outro roteiro que o dono já tem' : 'o roteiro veio sem gancho ou sem desenvolvimento');
  } });
  if (!valor) throw new Error(SEM_ROTEIRO);
  return valor;
}

// Whose angle the answer can say: with two of them, nobody would know which one it is talking about.
const umSemAngulo = ja => ja.filter(r => r.angulo === null).length === 1;
// Several scripts of the same idea in one call, which is what keeps them different from each other. `ja`: the ones that exist ([{ angulo, roteiro }]).
export function montarPromptAngulos({ tema, abertura = null, modelos = [], perfil, estrategia = '', referencia = null, oQueFuncionou = null, aprendizados = '', ja = [] }) {
  const livres = Object.entries(ANGULOS).filter(([chave]) => !ja.some(r => r.angulo === chave)), semAngulo = umSemAngulo(ja);
  return montarPedido([
    'Você é a sala de ROTEIRO da Oficina de Conteúdo. Uma ideia só pode virar vídeos bem diferentes, e o dono vai ler todos pra escolher qual grava. Escreva roteiros inteiros de vídeo curto vertical (Reels/TikTok), falados pela pessoa olhando pra câmera.',
    `Roteiros pra escrever: ${QUANTOS_ANGULOS - ja.length}. Cada um por um ângulo.\n`,
    `## A ideia\n${tema}\n`,
    // With a script already there, the opening is the hook of that one.
    abertura && !ja.length && `## Abertura já escolhida (é o gancho de um roteiro só, o que mais combina com ela; pode ajustar uma palavra pra soar natural)\n${abertura}\n`,
    `## Quem fala\n${perfil || '(sem perfil preenchido: tom direto e casual, em português do Brasil)'}\n`,
    secaoEstrategia(estrategia),
    secaoReferencia(referencia),
    oQueFuncionou && `## O que já funcionou pra este perfil\n${oQueFuncionou}\n`,
    secaoModelos(modelos),
    secaoAprendizados(aprendizados),
    ja.length && secaoDosOutros(ja),
    `## Ângulos (use os que mais combinam com a ideia${referencia ? ' e com a referência' : ''}, sem repetir nenhum)`,
    ...livres.map(([chave, a]) => `- ${chave}: ${a.nome}. ${a.pra}. O vídeo ${a.como}`),
    '\n## O que faz deles vídeos diferentes',
    '- O ângulo decide do que o vídeo é feito, em que ordem e onde termina. Trocar a abertura e manter o miolo dá o mesmo vídeo.',
    '- Antes de escrever, separe pra cada roteiro um pedaço diferente da ideia: quem assistir a todos ouve um argumento novo em cada um.',
    '- Dois roteiros nunca têm a mesma primeira frase, o mesmo exemplo nem a mesma conta.',
    referencia && '- No máximo um roteiro segue a estrutura da referência. O que aconteceu nela é de outra pessoa, não do dono.',
    '- Cada roteiro se entende sozinho, tem título próprio e não cita os outros. A chamada pra ação pede o que o ângulo busca, a não ser que o dono use sempre a mesma.',
    '- "historia" só entra quando o perfil, a ideia ou o que já funcionou conta um acontecimento que o dono viveu, com o que houve nele. Dizer o que ele faz, vende ou ensina não é contar um acontecimento.',
    '- "bastidor" só entra com um acontecimento desses ou com a rotina de trabalho que o dono descreve ali, e usa só o que está descrito. Sem isso, os dois ficam de fora: use outros ângulos.',
    '- Em nenhum ângulo diga que um cliente, um seguidor ou o dono fez, perguntou ou viveu algo que não está escrito aqui.',
    '\n## Regras', ...REGRAS,
    semAngulo && '- "anguloDoAtual": a chave do ângulo que descreve o "Roteiro de antes", ou "" se nenhum descreve. Os roteiros novos usam outros.',
    '\nResponda SÓ com um JSON, sem nada antes ou depois ("angulo" é a chave da lista):',
    `{${semAngulo ? '"anguloDoAtual": "...", ' : ''}"roteiros": [${FORMATO.replace('{', '{"angulo": "...", ')}]}`,
  ]);
}

// → { novos, motivos }: the scripts that can be used, up to how many are missing, and why each of the others cannot.
function lerAngulos(resposta, ja) {
  const novos = [], motivos = [], angulos = new Set(ja.map(r => r.angulo)), ganchos = new Set(ja.map(r => comoSeFala(r.roteiro.gancho)));
  for (const x of Array.isArray(resposta?.roteiros) ? resposta.roteiros : []) {
    const angulo = typeof x?.angulo === 'string' ? x.angulo.trim() : '';
    if (!ehAngulo(angulo)) { motivos.push(`o ângulo "${angulo.slice(0, 40)}" está fora da lista`); continue; }
    if (angulos.has(angulo)) { motivos.push(`o ângulo "${angulo}" está repetido`); continue; }
    let roteiro; try { roteiro = lerRoteiro(x); } catch { motivos.push(`o roteiro "${angulo}" veio sem gancho ou sem desenvolvimento`); continue; }
    const gancho = comoSeFala(roteiro.gancho);
    if (ganchos.has(gancho)) { motivos.push(`o roteiro "${angulo}" abre com a mesma frase de outro`); continue; }
    angulos.add(angulo); ganchos.add(gancho); novos.push({ angulo, roteiro });
  }
  return { novos: novos.slice(0, QUANTOS_ANGULOS - ja.length), motivos };
}
// → [{ angulo, roteiro }]: the ones of `ja` first, as they were, and the new ones. The first answer has to be whole; the second is good with one script.
export async function escreverAngulos({ tema, abertura = null, referencia = null, modelos = [], ja = [], cerebroDir, pastaTrabalho, config, signal, run }) {
  const faltam = QUANTOS_ANGULOS - ja.length; let vez = 0;
  if (faltam <= 0) return ja;
  const { valor: { novos, anguloDoAtual } } = await pedirJSON({
    prompt: montarPromptAngulos({ tema, abertura, referencia, modelos, ja, ...doCerebro(cerebroDir) }), pastaVideo: pastaTrabalho, config, signal, run,
    ler: texto => {
      const resposta = extrairJSON(texto), r = lerAngulos(resposta, ja);
      if (++vez === 1 && r.novos.length < faltam) throw new Error([...r.motivos, `roteiros que dá pra usar: ${r.novos.length} de ${faltam}`].join('; '));
      return { novos: r.novos, anguloDoAtual: resposta?.anguloDoAtual };
    },
  });
  if (!novos.length) throw new Error('A sala de Roteiro não devolveu os roteiros. Tente de novo.');
  const doAtual = umSemAngulo(ja) && ehAngulo(anguloDoAtual) && ![...ja, ...novos].some(r => r.angulo === anguloDoAtual) ? anguloDoAtual : null;
  return [...ja.map(r => ({ angulo: r.angulo ?? doAtual, roteiro: r.roteiro })), ...novos];
}

export const guardarRoteiro = (pastaVideo, roteiro) => gravarInteiro(path.join(pastaVideo, 'roteiro.md'), roteiroEmTexto(roteiro));

// → { roteiros, roteiro }: every script of the ficha and the one to record, null while there is one to choose (then roteiro.md is written by the choice).
// `ficha.revisao` changes the one of `refazerAngulo`, in its place; `ficha.maisAngulos` completes what the ficha has; otherwise the idea is written from zero.
export async function rodarRoteiro({ pastaVideo, ficha, cerebroDir, modelos = [], config, signal, run }) {
  const base = { tema: ficha.tema, referencia: ficha.referencia || null, modelos, cerebroDir, pastaTrabalho: pastaVideo, config, signal, run }, atuais = roteirosDe(ficha);
  let roteiros;
  if (ficha.revisao && atuais.length) {
    const i = atuais.length === 1 ? 0 : atuais.findIndex(r => r.angulo === (ficha.refazerAngulo ?? null));
    if (i < 0) throw new Error('Esse roteiro não existe mais.');
    const { angulo, roteiro: anterior } = atuais[i];
    roteiros = atuais.with(i, { angulo, roteiro: await escreverRoteiro({ ...base, revisao: ficha.revisao, anterior, angulo, outros: atuais.toSpliced(i, 1) }) });
  } else roteiros = await escreverAngulos({ ...base, abertura: ficha.abertura || null, ja: ficha.maisAngulos ? atuais : [] });
  const roteiro = roteiros.length === 1 ? roteiros[0].roteiro : null;
  if (roteiro) guardarRoteiro(pastaVideo, roteiro);
  return { roteiros, roteiro };
}

// "Gerar mais nesse estilo": new subjects, written like the model.
export const QUANTOS_NO_ESTILO = 3;
export function montarPromptEstilo({ modelo, texto = '', existentes = [], perfil, estrategia = '', oQueFuncionou = null, aprendizados = '' }) {
  return [
    `Você é a sala de ROTEIRO da Oficina de Conteúdo. Escreva ${QUANTOS_NO_ESTILO} ROTEIROS NOVOS no estilo do modelo abaixo, cada um sobre um assunto diferente.`, '',
    secaoModelos([modelo]),
    texto ? `## Tema que o dono pediu (os ${QUANTOS_NO_ESTILO} roteiros são sobre ele, por ângulos diferentes)\n${texto}\n` : '',
    '## Quem fala', perfil || '(sem perfil preenchido: tom direto e casual, em português do Brasil)', '', ...(estrategia ? [secaoEstrategia(estrategia)] : []),
    oQueFuncionou ? `## O que já funcionou pra este perfil\n${oQueFuncionou}\n` : '',
    secaoAprendizados(aprendizados),
    existentes.length ? `## Assuntos que ele já tem (não repita)\n${existentes.map(t => `- ${t}`).join('\n')}\n` : '',
    '## Regras', ...REGRAS, '- Os assuntos precisam caber no nicho e no público de quem fala.',
    '', 'Responda SÓ com um JSON, sem nada antes ou depois:', `{"roteiros": [${FORMATO}]}`,
  ].join('\n');
}
export function lerRespostaEstilo(texto) {
  const lista = extrairJSON(texto)?.roteiros;
  const roteiros = (Array.isArray(lista) ? lista : []).flatMap(r => { try { return [lerRoteiro(r)]; } catch { return []; } }).slice(0, QUANTOS_NO_ESTILO);
  if (!roteiros.length) throw new Error('A sala de Roteiro não devolveu os roteiros. Tente de novo.');
  return roteiros;
}
export async function gerarNoEstilo({ modelo, texto = '', existentes = [], cerebroDir, pastaTrabalho, config, signal, run }) {
  const prompt = montarPromptEstilo({ modelo, texto, existentes, ...doCerebro(cerebroDir) });
  return lerRespostaEstilo(await rodarSala({ prompt, pastaVideo: pastaTrabalho, config, signal, run }));
}
