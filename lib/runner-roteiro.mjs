// The ROTEIRO room: hook, body and call to action in the owner's voice, from the idea and the chosen
// reference. No tools. The approved script is also saved as roteiro.md in the video folder.
// Scripts the owner approved "como estilo" (models) go into every prompt as the way to write, and can be asked
// for more of the same (gerarNoEstilo).
import fs from 'node:fs';
import path from 'node:path';
import { rodarSala, extrairJSON, lerArquivo, secaoAprendizados } from './runner-sala.mjs';
import { lerAprendizados } from './aprendizados.mjs';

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

export function montarPromptRoteiro({ tema, abertura = null, modelos = [], perfil, referencia = null, oQueFuncionou = null, aprendizados = '', revisao = null, anterior = null }) {
  return [
    'Você é a sala de ROTEIRO da Oficina de Conteúdo. Escreva o roteiro de um vídeo curto vertical (Reels/TikTok), falado pela pessoa olhando pra câmera.',
    '', '## A ideia do vídeo', tema, '',
    abertura ? `## Abertura já escolhida (use como gancho; pode ajustar uma palavra pra soar natural)\n${abertura}\n` : '',
    '## Quem fala', perfil || '(sem perfil preenchido: tom direto e casual, em português do Brasil)', '',
    secaoReferencia(referencia),
    // Mesmo texto da Pesquisa: o que a sala de Análise já viu funcionar nos posts deste perfil.
    oQueFuncionou ? `## O que já funcionou pra este perfil\n${oQueFuncionou}\n` : '',
    secaoModelos(modelos),
    secaoAprendizados(aprendizados),
    revisao && anterior ? `## Versão anterior\n${roteiroEmTexto(anterior)}\n` : '',
    revisao ? `## Ajuste pedido pelo dono\n${revisao}\n` : '',
    '## Regras', ...REGRAS,
    '', 'Responda SÓ com um JSON, sem nada antes ou depois:', FORMATO,
  ].join('\n');
}

export const lerRespostaRoteiro = texto => lerRoteiro(extrairJSON(texto));
function lerRoteiro(r) {
  const gancho = String(r?.gancho ?? '').trim();
  const desenvolvimento = (Array.isArray(r?.desenvolvimento) ? r.desenvolvimento : []).map(b => String(b ?? '').trim()).filter(Boolean).slice(0, 10);
  if (!gancho || !desenvolvimento.length) throw new Error('A sala de Roteiro não devolveu o roteiro. Tente de novo.');
  const d = Number(r.duracaoSegundos);
  return {
    titulo: String(r.titulo ?? '').trim().slice(0, 120) || 'Roteiro',
    gancho, desenvolvimento, cta: String(r.cta ?? '').trim(),
    duracaoSegundos: Number.isFinite(d) && d >= 5 && d <= 600 ? Math.round(d) : null,
  };
}

export const doCerebro = (cerebroDir, sala = 'roteiro') => ({ perfil: lerArquivo(path.join(cerebroDir, 'perfil.md')), oQueFuncionou: lerArquivo(path.join(cerebroDir, 'o-que-funcionou.md')),
  aprendizados: lerAprendizados(cerebroDir, sala) });

// One script, from an idea that may not be a video yet.
export async function escreverRoteiro({ tema, abertura = null, referencia = null, revisao = null, anterior = null, modelos = [], cerebroDir, pastaTrabalho, config, signal, run }) {
  const prompt = montarPromptRoteiro({ tema, abertura, referencia, revisao, anterior, modelos, ...doCerebro(cerebroDir) });
  return lerRespostaRoteiro(await rodarSala({ prompt, pastaVideo: pastaTrabalho, config, signal, run }));
}

export const guardarRoteiro = (pastaVideo, roteiro) => fs.writeFileSync(path.join(pastaVideo, 'roteiro.md'), roteiroEmTexto(roteiro));

export async function rodarRoteiro({ pastaVideo, ficha, cerebroDir, modelos = [], config, signal, run }) {
  const roteiro = await escreverRoteiro({ tema: ficha.tema, abertura: (!ficha.revisao && ficha.abertura) || null, referencia: ficha.referencia || null, revisao: ficha.revisao || null,
    anterior: ficha.roteiro || null, modelos, cerebroDir, pastaTrabalho: pastaVideo, config, signal, run });
  guardarRoteiro(pastaVideo, roteiro);
  return roteiro;
}

// "Gerar mais nesse estilo": new subjects, written like the model.
export const QUANTOS_NO_ESTILO = 3;
export function montarPromptEstilo({ modelo, texto = '', existentes = [], perfil, oQueFuncionou = null, aprendizados = '' }) {
  return [
    `Você é a sala de ROTEIRO da Oficina de Conteúdo. Escreva ${QUANTOS_NO_ESTILO} ROTEIROS NOVOS no estilo do modelo abaixo, cada um sobre um assunto diferente.`, '',
    secaoModelos([modelo]),
    texto ? `## Tema que o dono pediu (os ${QUANTOS_NO_ESTILO} roteiros são sobre ele, por ângulos diferentes)\n${texto}\n` : '',
    '## Quem fala', perfil || '(sem perfil preenchido: tom direto e casual, em português do Brasil)', '',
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
