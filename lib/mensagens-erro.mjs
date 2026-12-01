// Errors the agent prints in English (Claude Code, Codex, OpenCode) become a pt-BR sentence that says what to do.
// Only known cases are translated; anything else keeps its own text (it may already be one of ours, in pt-BR).
const CASOS = [
  {
    padrao: /oauth session expired|failed to authenticate|not logged in|please run \/login|invalid api key|authentication_error|401 unauthorized/i,
    texto: 'Seu agente saiu da conta. Abra o Claude Code (ou o agente que você usa), faça login de novo e clique em Tentar de novo.',
  },
  {
    padrao: /usage limit|limit reached|rate.?limit|out of (extra )?usage|credit balance is too low|quota exceeded|insufficient_quota/i,
    texto: 'O limite de uso do seu plano acabou por enquanto. Espere liberar e clique em Tentar de novo.',
  },
  {
    padrao: /overloaded|529|internal server error|api error: 5\d\d/i,
    texto: 'O serviço da IA está instável agora. Espere uns minutos e clique em Tentar de novo.',
  },
];

export function mensagemAmigavel(mensagem) {
  const texto = String(mensagem ?? '');
  return CASOS.find(c => c.padrao.test(texto))?.texto ?? texto;
}
