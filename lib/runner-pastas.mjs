// The boss reads the onboarding and suggests content folders. No tools. If Claude does not answer, the
// onboarding goes on with the default folders: the student edits them anyway.
import { rodarSala, extrairJSON } from './runner-sala.mjs';

export const PASTAS_PADRAO = [
  { nome: 'Dicas do meu nicho', sobre: 'Passo a passo e dicas práticas sobre o que eu ensino' },
  { nome: 'Opinião e mentalidade', sobre: 'O que eu penso sobre o meu mercado' },
  { nome: 'Bastidores e rotina', sobre: 'Como eu trabalho e o que acontece por trás' },
];

export function montarPromptPastas(perfil) {
  return ['Você é o CHEFE da Oficina de Conteúdo. Sugira de 3 a 5 PASTAS DE CONTEÚDO pra organizar as ideias de vídeo da pessoa abaixo.', '',
    '## Quem é a pessoa', perfil, '',
    '## Regras', '- Cada pasta é um assunto que essa pessoa consegue sustentar por meses e que interessa ao público dela.',
    '- Uma delas aproxima do que ela vende (se vende algo); outra mostra quem ela é.',
    '- "nome": de 1 a 5 palavras, simples, em português do Brasil. Ex.: "Vendas com IA", "Mentalidade", "Família e rotina".',
    '- "sobre": uma frase curta dizendo o que entra ali.', '- Sem travessão longo, sem repetir assunto.', '',
    'Responda SÓ com um JSON, sem nada antes ou depois:', '{"pastas": [{"nome": "...", "sobre": "..."}]}'].join('\n');
}
export function lerRespostaPastas(texto) {
  const lista = extrairJSON(texto)?.pastas, limpo = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const pastas = (Array.isArray(lista) ? lista : []).map(p => ({ nome: limpo(p?.nome, 60), sobre: limpo(p?.sobre, 300) })).filter(p => p.nome);
  const unicas = pastas.filter((p, i) => pastas.findIndex(q => q.nome.toLowerCase() === p.nome.toLowerCase()) === i).slice(0, 5);
  if (unicas.length < 2) throw new Error('O chefe não devolveu as pastas.');
  return unicas;
}
export async function sugerirPastas({ perfil, pastaTrabalho, config, signal, run }) {
  return lerRespostaPastas(await rodarSala({ prompt: montarPromptPastas(perfil), pastaVideo: pastaTrabalho, config, signal, run, ordem: 'frente' }));
}
