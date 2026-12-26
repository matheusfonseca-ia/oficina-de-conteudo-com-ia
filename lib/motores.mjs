// The agents that can drive the rooms. Claude Code is the default and keeps its own runner (lib/claude-runner.mjs);
// the others say here how to be called without a screen and how to read their JSONL output.
// The request is never in the arguments: it goes through stdin (codex: "-"; opencode run: no message, checked by hand with 2.5.1).
// Freebuff is not here on purpose: it has no mode without a screen, so the Oficina cannot call it.

const comModelo = (flag, modelo) => (modelo ? [flag, modelo] : []);

// OpenCode allows everything by default, the terminal included, and its "plan" agent only refrains from editing files.
// So the rooms without a terminal bring their own agent, with everything denied except what the room named. If this
// configuration does not load, OpenCode answers "Agent not found" instead of running unrestricted.
const AGENTE_SALA = 'oficina-sala';
const ACOES_OPENCODE = { WebSearch: 'websearch', WebFetch: 'webfetch', Read: 'read' };
function configSalaOpenCode(ferramentas) {
  const regra = (action, effect) => ({ action, resource: '*', effect });
  const permissions = [regra('*', 'deny'), ...ferramentas.map(f => ACOES_OPENCODE[f]).filter(Boolean).map(a => regra(a, 'allow'))];
  // websearch.provider: without one the first search opens a question that nobody can answer here, and the run fails.
  return { ...(ferramentas.includes('WebSearch') ? { websearch: { provider: 'random' } } : {}), agents: { [AGENTE_SALA]: { mode: 'primary', permissions } } };
}

export const MOTORES = {
  // `enxerga`: it can look at an image file (photos and slides of a carousel).
  claude: { nome: 'Claude Code', comando: 'claude', enxerga: true, comoInstalar: 'Instale em https://claude.com/claude-code e faça login' },

  codex: {
    nome: 'Codex', comando: 'codex', enxerga: false, comoInstalar: 'Instale com "npm install -g @openai/codex" e faça login com "codex login"',
    // Rooms without a terminal: read-only sandbox, nothing saved, the student's config (MCP, hooks) left out.
    argsSala({ web = false, modelo = null } = {}) {
      return ['exec', '--json', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '-s', 'read-only',
        ...(web ? ['-c', 'web_search="live"'] : []), ...comModelo('-m', modelo), '-'];
    },
    // Edição: same reach as Claude's Bash (not an OS sandbox). The session id comes back in thread.started.
    argsEdicao({ sessao = null, modelo = null } = {}) {
      const comuns = ['--json', '--skip-git-repo-check', '--ignore-user-config', '--dangerously-bypass-approvals-and-sandbox', ...comModelo('-m', modelo)];
      return sessao ? ['exec', 'resume', ...comuns, sessao, '-'] : ['exec', ...comuns, '-'];
    },
    ler(evento, st) {
      if (evento.type === 'thread.started' && evento.thread_id) st.sessao = evento.thread_id;
      if (evento.type === 'item.completed' && evento.item?.type === 'agent_message' && evento.item.text) st.texto = evento.item.text;
      if (evento.type === 'error') st.erro = mensagemDe(evento.message);
      if (evento.type === 'turn.failed') st.erro = mensagemDe(evento.error?.message) || st.erro;
    },
  },

  opencode: {
    nome: 'OpenCode', comando: 'opencode', enxerga: false, comoInstalar: 'Instale em https://opencode.ai e conecte um provedor com "opencode auth login"',
    // --standalone: the work runs in this process, not in OpenCode's background service, which would ignore our
    // configuration and keep working after the Oficina cancels or closes.
    argsSala({ modelo = null } = {}) {
      return ['run', '--standalone', '--format', 'json', '--agent', AGENTE_SALA, ...comModelo('--model', modelo)];
    },
    ambienteSala: ferramentas => ({ OPENCODE_CONFIG_CONTENT: JSON.stringify(configSalaOpenCode(ferramentas)) }),
    // The Edição has no use for these two, and both stop the run: they ask something and nobody is there to answer.
    ambienteEdicao: () => ({ OPENCODE_CONFIG_CONTENT: JSON.stringify({ websearch: false, permissions: [{ action: 'question', resource: '*', effect: 'deny' }] }) }),
    argsEdicao({ sessao = null, modelo = null } = {}) {
      return ['run', '--standalone', '--format', 'json', '--auto', ...(sessao ? ['--session', sessao] : []), ...comModelo('--model', modelo)];
    },
    ler(evento, st) {
      if (evento.sessionID) st.sessao = evento.sessionID;
      if (evento.type === 'text' && evento.part?.text) st.texto = evento.part.text;
      if (evento.type === 'error') st.erro = mensagemDe(evento.error?.message || evento.error?.data?.message || evento.message);
    },
  },
};

// Codex wraps the provider's error as JSON inside a string: show the sentence, not the envelope.
function mensagemDe(bruto) {
  if (!bruto) return null;
  try { const j = JSON.parse(bruto); return String(j?.error?.message || j?.message || bruto); } catch { return String(bruto); }
}

export const idDoMotor = valor => (Object.hasOwn(MOTORES, valor) ? valor : 'claude');
// With the editing on the student's computer (config.edicaoNoComputador) this is a server, open to the internet, and only Claude has its tools closed one by one: the rooms of
// Codex read any file, the keys too. What the computer uses to edit is its own business.
export const SO_CLAUDE = 'Com a edição no seu computador, as salas daqui usam só o Claude Code. Tire o "motor" do config.json da Oficina e abra ela de novo.';
// null for Claude Code: its rooms keep using the Claude runner untouched.
export const outroMotor = config => { if (config?.edicaoNoComputador && idDoMotor(config.motor) !== 'claude') throw new Error(SO_CLAUDE); return (config?.motor && config.motor !== 'claude' ? MOTORES[config.motor] || null : null); };
export const enxerga = config => MOTORES[idDoMotor(config?.motor)].enxerga;
