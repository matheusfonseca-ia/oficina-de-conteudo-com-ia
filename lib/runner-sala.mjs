// Shared runner for the rooms without a terminal (PESQUISA, ROTEIRO, POSTAGEM): one `claude -p`,
// no session, no MCP, no hooks, no slash commands, only the tools the room names. Answers come as JSON.
import fs from 'node:fs';
import { runClaude } from './claude-runner.mjs';
import { ambienteFilho, CONFIG_SEM_HOOKS } from './runner-edicao.mjs';
import { outroMotor } from './motores.mjs';
import { rodarAgente } from './agente-runner.mjs';

export const TEMPO_SALA = 5 * 60 * 1000;

export function argsSala(prompt, { ferramentas = [], maxTurnos = 2 } = {}) {
  const lista = ferramentas.join(',');
  return ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
    '--permission-mode', 'dontAsk', '--tools', lista, ...(ferramentas.length ? ['--allowedTools', lista] : []),
    '--settings', CONFIG_SEM_HOOKS, '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
    '--disable-slash-commands', '--max-turns', String(maxTurnos)];
}

export async function rodarSala({ prompt, ferramentas = [], maxTurnos = 2, tempo = TEMPO_SALA, pastaVideo, config, signal, run = runClaude }) {
  // Another agent chosen (Codex, OpenCode): same prompt, its own way of being called. A runner given by a test wins.
  const motor = run === runClaude ? outroMotor(config) : null;
  if (motor) {
    const args = motor.argsSala({ prompt, web: ferramentas.includes('WebSearch'), modelo: config.modelo });
    return (await rodarAgente({ config, args, cwd: pastaVideo, env: { ...ambienteFilho(), ...motor.ambienteSala?.(ferramentas) }, timeout: tempo, signal })).text;
  }
  const r = await run({ command: config.claude.command, prefixArgs: config.claude.prefixArgs, args: argsSala(prompt, { ferramentas, maxTurnos }),
    cwd: pastaVideo, env: ambienteFilho(), timeout: tempo, signal });
  return r.text;
}

export function extrairJSON(texto) {
  const bloco = String(texto ?? '').match(/\{[\s\S]*\}/)?.[0];
  try { return bloco ? JSON.parse(bloco) : null; } catch { return null; }
}

// Asks until `ler(text)` accepts the answer: one more try, told why the first was not good, and then the error. The room's own
// failures (plan limit, no login) go straight up. → { valor, chamadas }
export async function pedirJSON({ ler, ...args }) {
  for (let chamadas = 1, prompt = args.prompt; ; chamadas++) {
    const texto = await rodarSala({ ...args, prompt });
    try { return { valor: ler(texto), chamadas }; }
    catch (e) {
      if (chamadas >= 2) throw new Error(`A IA respondeu fora do formato duas vezes (${e.message}). Tente de novo.`);
      prompt = `${args.prompt}\n\nA sua resposta anterior não pôde ser usada: ${e.message}. Responda de novo, só com o JSON pedido.`;
    }
  }
}

// The prompt goes in the command line, and Windows takes at most 32,767 characters there (a quote counts twice).
// `partes`: texts, or `opcional(text)` for what helps but can be left out; when it does not fit, the longest of these goes first.
export const MAX_PEDIDO = 24_000;
export const opcional = texto => ({ texto: texto || '' });
const naLinha = s => s.length + (s.match(/["\\]/g)?.length || 0);
export function montarPedido(partes) {
  let l = partes.filter(p => (typeof p === 'string' ? p : p?.texto));
  for (;;) {
    const pedido = l.map(p => p.texto ?? p).join('\n'), soltas = l.filter(p => typeof p !== 'string');
    if (naLinha(pedido) <= MAX_PEDIDO || !soltas.length) return pedido;
    const maior = soltas.reduce((a, b) => (b.texto.length > a.texto.length ? b : a)); l = l.filter(p => p !== maior);
  }
}

export const lerArquivo = arq => { try { return fs.readFileSync(arq, 'utf8'); } catch { return null; } };

export const secaoAprendizados = (linhas, [um, varios] = ['vídeo', 'vídeos']) => linhas
  ? `## Ajustes que o dono já pediu em outros ${varios} (use pra entender o gosto dele; nem todo ajuste vale pra este ${um})\n${linhas}\n`
  : '';
