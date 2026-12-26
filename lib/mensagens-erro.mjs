// Errors the agent prints in English (Claude Code, Codex, OpenCode), and our own timeout, become a pt-BR sentence that says what to do.
// Only known cases are translated; anything else keeps its own text (it may already be one of ours, in pt-BR).
const limiteDo = plano => `O limite de uso do seu plano${plano} acabou por enquanto.`, MESES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// "resets 7:50pm", "resets Dec 29, 3pm", "will reset at 7pm": when it is free again, as the message says it. Nothing is computed, so it is also
// right on a card seen later. null: there is no hour, or there is something else around it (a day of the week, "tomorrow").
function quandoLibera(texto) {
  const m = /\bresets?(?: at| on)? (?:([a-z]{3})[a-z]* (\d{1,2})(?:, \d{4})?(?:,? at|,)? )?(\d{1,2})(?::(\d{2}))? ?([ap])m\b/i.exec(texto); if (!m) return null;
  const [, mes, dia, hora, min = '00', metade] = m, qualMes = mes ? MESES.indexOf(mes.toLowerCase()) + 1 : null;
  if (hora < 1 || hora > 12 || min > 59 || qualMes === 0 || (mes && (dia < 1 || dia > 31))) return null;
  const h = (hora % 12) + (metade.toLowerCase() === 'p' ? 12 : 0), dois = n => String(n).padStart(2, '0');
  return `${mes ? `em ${dois(dia)}/${dois(qualMes)}, ` : ''}${h < 2 ? 'à' : 'às'} ${h}h${min === '00' ? '' : min}`;
}
const CASOS = [
  {
    tipo: 'login',
    padrao: /oauth session expired|failed to authenticate|not logged in|please run \/login|invalid api key|authentication_error|401 unauthorized/i,
    texto: 'A IA está sem login no Terminal, e o login do aplicativo não vale aqui. Abra o Terminal, digite claude (ou o nome do agente que você usa), entre na sua conta e clique em Tentar de novo.',
  },
  {
    // OpenCode's free models answer this to any room with blocked tools, even with quota left: waiting does not help.
    tipo: 'modelo-gratis',
    padrao: /free usage limit/i,
    texto: 'Os modelos grátis do OpenCode não funcionam com a Oficina. Conecte um provedor seu no OpenCode (opencode auth login) e escolha um modelo dele, ou use o Claude Code. Depois clique em Tentar de novo.',
  },
  {
    tipo: 'limite',
    padrao: /(?:hit|reached) your\b.{0,40}\blimit|usage limit|limit reached|rate.?limit|out of (extra )?usage|credit balance is too low|quota exceeded|insufficient_quota/i,
    // An error of another agent (lib/agente-runner.mjs) is of a plan that is not the Claude's.
    texto: (m, e) => { const quando = quandoLibera(m), LIMITE = limiteDo(e?.code === 'AGENTE_FAILED' ? '' : ' do Claude'); return quando ? `${LIMITE} Ele libera ${quando}. Depois disso, clique em Tentar de novo.` : `${LIMITE} Espere liberar e clique em Tentar de novo.`; },
  },
  {
    // Claude Code; then Codex and the providers behind OpenCode. Before the unstable service: these come with token counts, and one may have a "529" in it.
    tipo: 'grande',
    padrao: /prompt is too long|request too large|context_length_exceeded|exceeds the context window|maximum context length|input is too long/i,
    texto: 'Esse texto passou do que a IA consegue ler de uma vez. Divida em partes ou deixe só o essencial. O que você escreveu continua guardado.',
  },
  {
    tipo: 'instavel',
    padrao: /overloaded|\b529\b|internal server error|api error: 5\d\d/i,
    texto: 'O serviço da IA está instável agora. Espere uns minutos e clique em Tentar de novo.',
  },
  {
    // Our own timeout (claude-runner.mjs, agente-runner.mjs). A laptop that sleeps halfway hits it too.
    tipo: 'demora',
    padrao: /demorou mais de \d+ s\./i,
    texto: 'A IA demorou demais pra responder. Isso também acontece quando o computador dormiu no meio do trabalho. Deixe ele ligado e clique em Tentar de novo.',
  },
  // Killed from outside: on a server with little memory, the system stops the AI so that the Oficina stays.
  { tipo: 'morto', padrao: /^O .+ saiu com código (?:null|137)\.$/, texto: 'A IA foi interrompida no meio do trabalho. Quase sempre é falta de memória onde a Oficina está instalada. Espere os outros trabalhos terminarem e clique em Tentar de novo.' },
  { tipo: 'imagem', padrao: /could not process image|image exceeds|image dimensions exceed/i, texto: 'Uma das imagens não abriu na IA: ela pode estar estragada ou ser grande demais. Tente de novo ou use outra imagem.' },
  // The agent left without an answer. Nothing goes by its kind: the rooms that ask again by themselves already did.
  { tipo: null, padrao: /não devolveu um resultado concluído/, texto: 'Não deu certo desta vez. Tente de novo.' },
  // No sentence of its own: it is already ours.
  { tipo: 'instalar', padrao: /^O .+ não está instalado \(/ },
];

// Which of these an error is; 'passos' = the agent used up its turns; null = none of them.
export const tipoDoErro = e => (e?.subtype === 'error_max_turns' ? 'passos' : CASOS.find(c => c.padrao.test(String(e?.message ?? '')))?.tipo ?? null);
// Trying again, or going on without this step, changes nothing until the student does something or the plan is released.
export const soOAlunoResolve = e => ['login', 'modelo-gratis', 'limite', 'instalar'].includes(tipoDoErro(e));

// What a network (or Post for Me) answered may come in English, as it was written there: then it says who is talking. Pure, the page uses it too.
const INGLES = /\b(the|is|are|was|were|not|your|you|to|of|with|failed|failure|invalid|error|must|please|cannot|unable|exceeded|expired|required|permission|unauthorized|denied|media|too|bad|requests?|found|missing|unsupported|rejected|limit|limited|many|unknown|server|account)\b/i, QUEM = 'A rede recusou:';
export const comQuemRecusou = t => (INGLES.test(t) && !/[áâãàéêíóôõúç]/i.test(t) && !t.startsWith(QUEM) ? `${QUEM} ${t}` : t);

// `e`: the error, or only its message (one read again from the disk). One of the service that posts already says what it is, and never talks of the AI.
export function mensagemAmigavel(e) {
  if (e?.name === 'ErroDoServico') return e.message;
  const texto = String(e?.message ?? e ?? '');
  const caso = CASOS.find(c => c.padrao.test(texto))?.texto ?? texto;
  return typeof caso === 'function' ? caso(texto, e) : caso;
}
