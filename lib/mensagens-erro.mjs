// Errors the agent prints in English (Claude Code, Codex, OpenCode), and our own timeout, become a pt-BR sentence that says what to do.
// Only known cases are translated; anything else keeps its own text (it may already be one of ours, in pt-BR).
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
    padrao: /usage limit|limit reached|rate.?limit|out of (extra )?usage|credit balance is too low|quota exceeded|insufficient_quota/i,
    texto: 'O limite de uso do seu plano acabou por enquanto. Espere liberar e clique em Tentar de novo.',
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
  { tipo: 'imagem', padrao: /could not process image|image exceeds|image dimensions exceed/i, texto: 'Uma das imagens não abriu na IA: ela pode estar estragada ou ser grande demais. Tente de novo ou use outra imagem.' },
  // No sentence of its own: it is already ours.
  { tipo: 'instalar', padrao: /^O .+ não está instalado \(/ },
];

// Which of these an error is; 'passos' = the agent used up its turns; null = none of them.
export const tipoDoErro = e => (e?.subtype === 'error_max_turns' ? 'passos' : CASOS.find(c => c.padrao.test(String(e?.message ?? '')))?.tipo ?? null);
// Trying again, or going on without this step, changes nothing until the student does something or the plan is released.
export const soOAlunoResolve = e => ['login', 'modelo-gratis', 'limite', 'instalar'].includes(tipoDoErro(e));

export function mensagemAmigavel(mensagem) {
  const texto = String(mensagem ?? '');
  return CASOS.find(c => c.padrao.test(texto))?.texto ?? texto;
}
