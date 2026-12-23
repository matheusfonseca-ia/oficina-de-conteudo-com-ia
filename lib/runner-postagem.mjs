// The POSTAGEM room (semi-automatic). No tools at all: everything it needs is in the prompt.
// It writes three captions with different angles; "Modificar" on one of them asks for that one alone.
import path from 'node:path';
import { argsSala, rodarSala, extrairJSON, lerArquivo, secaoAprendizados } from './runner-sala.mjs';
import { lerAprendizados } from './aprendizados.mjs';
import { opcoesDaPostagem } from './postagem.mjs';

export const QUANTAS_LEGENDAS = 3;
export const argsPostagem = prompt => argsSala(prompt);

// Com ajuste pedido, a versão anterior vai junto: "mais curta" precisa saber do que encurtar.
function versaoAnterior(anterior) {
  if (!anterior?.legenda) return '';
  return `## Versão anterior\nLegenda:\n${anterior.legenda}\n\nHashtags: ${(anterior.hashtags || []).join(' ')}\n`;
}
const jaEscritas = lista => (lista.length ? `## Legendas que você já escreveu pra este vídeo (não repita)\n${lista.map(o => `- ${o.legenda.split('\n')[0].slice(0, 160)}${o.recusada ? ' (o dono recusou)' : ''}`).join('\n')}\n` : '');

// `anterior`: the caption being rewritten (one comes back). Without it, three new ones, away from the ones in `existentes`.
export function montarPrompt({ resumo, perfil, revisao, anterior = null, existentes = [], aprendizados = '', oQueFuncionou = '', agora }) {
  const uma = !!anterior;
  return [
    `Você é a sala de POSTAGEM da Oficina de Conteúdo. Escreva ${uma ? 'de novo a legenda do post' : `${QUANTAS_LEGENDAS} opções de legenda pro post`} de um vídeo curto pro Instagram e TikTok.`,
    `Hoje é ${agora.toISOString().slice(0, 10)} (${agora.toLocaleDateString('pt-BR', { weekday: 'long' })}).`,
    '', '## O vídeo', resumo, '',
    '## Quem posta', perfil || '(sem perfil preenchido: use um tom direto e casual, em português do Brasil)', '',
    secaoAprendizados(aprendizados),
    oQueFuncionou ? `## O que funcionou nos posts do dono\n${oQueFuncionou}\n` : '',
    uma ? versaoAnterior(anterior) : jaEscritas(existentes),
    revisao ? `## Ajuste pedido pelo dono\n${revisao}\n` : '',
    '## Regras',
    ...(uma ? [] : [`- As ${QUANTAS_LEGENDAS} opções têm ângulos diferentes de verdade (ex.: uma conta a história, uma vai direto na lista do que a pessoa aprende, uma provoca com uma pergunta). Diga o ângulo em até 5 palavras.`]),
    '- "titulo": até 90 caracteres, pro YouTube e pro TikTok, sem hashtag.',
    '- Legenda em português do Brasil, primeira linha forte (é o que aparece antes do "mais"), no máximo 1.200 caracteres, uma chamada pra ação no fim.',
    '- Sem travessão longo, sem frases de efeito vazias.',
    '- De 3 a 8 hashtags específicas do assunto.',
    '- Sugira dia e horário de publicação nos próximos 7 dias, com o motivo em uma frase.',
    '', 'Responda SÓ com um JSON, sem nada antes ou depois:',
    `{"opcoes": [{"angulo": "...", "titulo": "...", "legenda": "...", "hashtags": ["#..."]}${uma ? '' : ', ...'}], "horario": "AAAA-MM-DDTHH:MM:00-03:00", "motivoHorario": "..."}`,
  ].join('\n');
}

function proximoDia18(agora) { const d = new Date(agora); d.setDate(d.getDate() + 1); d.setHours(18, 0, 0, 0); return d; }

const curto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function lerResposta(texto, agora = new Date()) {
  const r = extrairJSON(texto);
  // One caption outside a list is still a good answer.
  const opcoes = (Array.isArray(r?.opcoes) ? r.opcoes : [r]).filter(o => typeof o?.legenda === 'string' && o.legenda.trim()).slice(0, QUANTAS_LEGENDAS).map(o => ({
    angulo: curto(o.angulo, 60), titulo: curto(o.titulo, 90), legenda: o.legenda.trim(),
    hashtags: (Array.isArray(o.hashtags) ? o.hashtags : []).map(h => String(h).trim()).filter(Boolean).map(h => h.startsWith('#') ? h : '#' + h),
  }));
  if (!opcoes.length) throw new Error('A sala de postagem não devolveu a legenda. Tente de novo.');
  let horario = new Date(r.horario);
  if (Number.isNaN(horario.getTime()) || horario <= agora) horario = proximoDia18(agora);
  return { opcoes, horario: horario.toISOString(), motivoHorario: String(r.motivoHorario || '') };
}

export async function rodarPostagem({ pastaVideo, ficha, cerebroDir, config, signal, run, agora = new Date() }) {
  const resumo = lerArquivo(path.join(pastaVideo, 'edit', 'resumo.md'));
  if (!resumo) throw new Error('Não achei o resumo do vídeo (edit/resumo.md). Exporte o vídeo de novo na sala de Edição.');
  const existentes = opcoesDaPostagem(ficha.postagem);
  const prompt = montarPrompt({ resumo, perfil: lerArquivo(path.join(cerebroDir, 'perfil.md')), revisao: ficha.revisao || null,
    anterior: existentes[ficha.refazerOpcao] || null, existentes, aprendizados: lerAprendizados(cerebroDir, 'postagem'),
    oQueFuncionou: lerArquivo(path.join(cerebroDir, 'o-que-funcionou.md')), agora });
  return lerResposta(await rodarSala({ prompt, pastaVideo, config, signal, run }), agora);
}
