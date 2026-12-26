// The EDIÇÃO room: runs the Oficina's own copy of the Máquina engine (skill oficina-de-conteudo-motor) headless, in office mode, inside the video folder.
// Only room with a terminal. Not an OS sandbox: Bash can leave the folder; the boundary is the cwd,
// the skill's own rules and the absence of any MCP server.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { runClaude } from './claude-runner.mjs';
import { MOTOR } from '../config.mjs';
import { outroMotor } from './motores.mjs';
import { ehPasso, passosConhecidos } from './passos.mjs';
import { rodarAgente } from './agente-runner.mjs';
import { comVez } from './vez-dos-agentes.mjs';

export const COMANDOS = { preparar: 'PREPARAR', montar: 'ESCOLHAS_PRONTAS', exportar: 'EXPORTAR', estilo: 'CRIAR_ESTILO',
  estiloDeCarrossel: 'CRIAR_ESTILO_CARROSSEL', corrigirEstilo: 'CORRIGIR_ESTILO_CARROSSEL' };
export const ESPERADO = { PREPARAR: 'aguardando-escolhas', ESCOLHAS_PRONTAS: 'revisao', REVISAR: 'revisao', EXPORTAR: 'exportado', CRIAR_ESTILO: 'estilo-pronto',
  CRIAR_ESTILO_CARROSSEL: 'estilo-pronto', CORRIGIR_ESTILO_CARROSSEL: 'estilo-pronto' };
export const TEMPO_EDICAO = 60 * 60 * 1000;
const TEMPO_DE_UM_COMANDO = 55 * 60 * 1000; // what Claude Code may ask for one command: a heavy render passes its 10 minutes, and has to end before the whole edit does
const FERRAMENTAS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill', 'WebSearch', 'WebFetch'];
const SEM_CONVERSA = /no conversation found/i;
const SEM_RESULTADO = 'O Claude não devolveu um resultado concluído.';
// Execuções sem ninguém olhando: os hooks e plugins do aluno não entram.
export const CONFIG_SEM_HOOKS = '{"disableAllHooks":true}';

// O PowerShell só existe como ferramenta no Windows. `internet` false: only what is in the folder.
export const ferramentasEdicao = (plataforma = process.platform, internet = true) => [...FERRAMENTAS.filter(f => internet || !f.startsWith('Web')), ...(plataforma === 'win32' ? ['PowerShell'] : [])];
// A carousel style may start from prints, which are somebody else's words in a room with a terminal, and it needs nothing from the internet.
const SEM_INTERNET = [COMANDOS.estiloDeCarrossel, COMANDOS.corrigirEstilo];

// Ambiente do Claude filho: sem CLAUDECODE, senão ele se acha dentro de outra sessão do Claude Code. And without what is of the proxy of a server (OFICINA_USUARIO,
// OFICINA_SENHA): no agent needs the password of the page.
export function ambienteFilho(base = process.env) {
  const env = { ...base };
  for (const k of Object.keys(env)) if (k.toUpperCase() === 'CLAUDECODE' || k.toUpperCase().startsWith('OFICINA_')) delete env[k];
  return env;
}

// Said on every request: a conversation that started in an older version still remembers opening the Studio.
const LEMBRETE = '\n\n(Recado da Oficina: não abra o Studio nem rode `hyperframes preview`, mesmo que você tenha feito isso antes nesta conversa. A prévia pra pessoa assistir é a Oficina que monta. Se este for um pedido de ajuste, siga a versão atual de `referencias/modo-escritorio.md`.)';

// What the engine's skill receives, through stdin: an adjustment can be of any size.
const pedidoAoMotor = comando => `/${MOTOR} ${comando}${LEMBRETE}`;

export function argsEdicao({ sessao, retomar, skillsDir, maquinaDir, modelo = null, plataforma = process.platform, internet = true }) {
  const ferramentas = ferramentasEdicao(plataforma, internet).join(',');
  const a = ['-p', '--output-format', 'stream-json', '--verbose',
    '--permission-mode', 'dontAsk', '--tools', ferramentas, '--allowedTools', ferramentas,
    '--settings', CONFIG_SEM_HOOKS,
    '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--add-dir', skillsDir, maquinaDir];
  a.push(...(retomar ? ['--resume', sessao] : ['--session-id', sessao]));
  if (modelo) a.push('--model', modelo);
  return a;
}

// Other agents have no /skill command without a screen: they get the path of the engine's skill and the same command line.
export function promptEdicao(skillsDir, comando) {
  const skill = path.join(skillsDir, MOTOR, 'SKILL.md');
  return `Leia o arquivo ${skill} inteiro e siga essa skill do começo ao fim, lendo também os arquivos de apoio que ela citar (ficam na mesma pasta). `
    + `Você está no modo escritório: ninguém vai responder no chat. A mensagem desta execução é:

${pedidoAoMotor(comando)}`;
}

export function prepararPasta(pastaVideo, fichaId) {
  fs.mkdirSync(path.join(pastaVideo, 'edit'), { recursive: true });
  fs.writeFileSync(path.join(pastaVideo, 'edit', 'escritorio.json'), JSON.stringify({ versao: 1, fichaId }));
}

export function lerEstado(pastaVideo) {
  try {
    const e = JSON.parse(fs.readFileSync(path.join(pastaVideo, 'edit', 'estado.json'), 'utf8'));
    if (!e || typeof e.etapa !== 'string') return null;
    return { etapa: e.etapa, progresso: Number(e.progresso) || 0, mensagem: String(e.mensagem || ''), erro: e.erro || null,
      passo: ehPasso(e.passo) ? e.passo : null, passos: passosConhecidos(e.passos) };
  } catch { return null; }
}

// mtime of edit/estado.json, or null when the file does not exist.
function mtimeEstado(pastaVideo) {
  try { return fs.statSync(path.join(pastaVideo, 'edit', 'estado.json')).mtimeMs; } catch { return null; }
}

// Only trust estado.json if this run wrote it: it must exist and be strictly newer than before the run.
// A stale file from a previous run must not look like a fresh result.
function lerEstadoDaRodada(pastaVideo, mtimeAntes) {
  const agora = mtimeEstado(pastaVideo);
  if (agora === null) return null;
  if (mtimeAntes !== null && agora <= mtimeAntes) return null;
  return lerEstado(pastaVideo);
}

function esperadoDe(comando) {
  const etapa = ESPERADO[String(comando).split(' ')[0].replace(/:$/, '')];
  if (!etapa) throw new Error(`Comando desconhecido para a Máquina: ${comando}`);
  return etapa;
}

const tamanho = arq => { try { return fs.statSync(arq).size; } catch { return -1; } };

// A exportação só vale se deixou o MP4 final e o resumo que a sala de Postagem lê.
function conferirExportacao(pastaVideo) {
  if (tamanho(path.join(pastaVideo, 'edit', 'final.mp4')) <= 0) throw new Error('A exportação terminou sem o MP4 final (edit/final.mp4). Tente de novo.');
  if (tamanho(path.join(pastaVideo, 'edit', 'resumo.md')) < 0) throw new Error('A exportação terminou sem o resumo do vídeo (edit/resumo.md). Tente de novo.');
}

// What is said in the final cut is a bonus of the export, so nobody complains when it is missing. That is why the one of the version before goes
// away first: it would pass for the new one.
function tirarFalaAntiga(pastaVideo) {
  try { fs.rmSync(path.join(pastaVideo, 'edit', 'transcricao.md'), { force: true }); } catch (e) { console.error('transcrição antiga:', e.message); }
}

// `aoFila(esperando)`: it waits for its turn among the agents of this computer, or stopped waiting.
export async function rodarEdicao({ pastaVideo, ficha, comando, config, signal, aoFila, run = runClaude }) {
  const esperado = esperadoDe(comando);
  prepararPasta(pastaVideo, ficha.id);
  if (esperado === ESPERADO.EXPORTAR) tirarFalaAntiga(pastaVideo);
  const mtimeAntes = mtimeEstado(pastaVideo);
  const motor = run === runClaude ? outroMotor(config) : null;
  const retomar = !!ficha.edicao?.sessao;
  // Claude takes the session id we give it; the other agents make their own and tell us in the output.
  let sessao = ficha.edicao?.sessao || (motor ? null : randomUUID());
  // The agent starts the render of the export, and HyperFrames stops it when any program above leaves, up to the shell (or the Claude Code) that opened the Oficina.
  // The one that counts is this one: closing it, or killing the agent, still ends the render.
  const env = { ...ambienteFilho(), HYPERFRAMES_RENDER_OWNER_PID: String(process.pid) };
  const chamar = async () => {
    if (motor) {
      const args = motor.argsEdicao({ sessao, modelo: config.modelo });
      const r = await rodarAgente({ config, args, entrada: promptEdicao(config.skillsDir, comando), cwd: pastaVideo, env: { ...env, ...motor.ambienteEdicao?.() }, timeout: TEMPO_EDICAO, signal });
      sessao = r.sessao || sessao;
    } else {
      const rodar = continua => run({ command: config.claude.command, prefixArgs: config.claude.prefixArgs, cwd: pastaVideo, env: { ...env, BASH_MAX_TIMEOUT_MS: String(TEMPO_DE_UM_COMANDO) }, timeout: TEMPO_EDICAO, signal,
        entrada: pedidoAoMotor(comando), args: argsEdicao({ sessao, retomar: continua, skillsDir: config.skillsDir, maquinaDir: config.maquinaDir, modelo: config.modeloEdicao, internet: !SEM_INTERNET.includes(comando) }) });
      try { await rodar(retomar); }
      catch (e) {
        // Claude Code throws old conversations away (30 days by default). The project is on disk: a new conversation reads it.
        if (!retomar || signal?.aborted || !SEM_CONVERSA.test(e.message)) throw e;
        sessao = randomUUID(); await rodar(false);
      }
    }
  };
  try { await comVez(config, chamar, { signal, aoEsperar: aoFila }); }
  catch (e) {
    sessao = e.sessao || sessao;
    const semResultado = e.message === SEM_RESULTADO || e.code === 'SEM_RESULTADO';
    const estado = lerEstadoDaRodada(pastaVideo, mtimeAntes);
    if (estado?.etapa === 'erro') throw new Error(estado.erro || 'A edição parou com erro.');
    // Saiu sem a mensagem final, mas deixou o estado esperado gravado nesta rodada: o trabalho foi feito.
    const feito = semResultado && estado?.etapa === esperado && !signal?.aborted;
    if (!feito) throw Object.assign(new Error(semResultado ? `O ${motor?.nome || 'Claude'} terminou sem resultado. Tente de novo.` : e.message), { code: e.code }); // whose limit it is goes by the code
  }
  const estado = lerEstadoDaRodada(pastaVideo, mtimeAntes);
  if (!estado) throw new Error('A edição terminou mas não deixou o andamento (edit/estado.json). Tente de novo.');
  if (estado.etapa === 'erro') throw new Error(estado.erro || 'A edição parou com erro.');
  if (estado.etapa !== esperado) throw new Error(`A edição parou em "${estado.etapa}" quando devia chegar em "${esperado}". Tente de novo.`);
  if (esperado === ESPERADO.EXPORTAR) conferirExportacao(pastaVideo);
  return { estado, sessao };
}
