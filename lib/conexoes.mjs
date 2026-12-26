// The student's own key of Post for Me, the login of Zernio (lib/zernio-login.mjs), and the networks they picked for posting. They live in
// <dados>/config.json, next to the other local settings, and only the server reads them: the page only learns true/false and the name of the account.
import fs from 'node:fs';
import path from 'node:path';
import { gravarInteiro, lerInteiro } from './gravar.mjs';

export const SERVICOS = ['postForMe']; // the ones that take a pasted key
const FORMATO = {
  postForMe: { ok: c => c.length >= 16, erro: 'Cole a chave inteira do Post for Me (fica em app.postforme.dev, em Settings > API Keys).' },
};
const NOMES = { postForMe: 'Post for Me' };

const arquivo = dadosDir => path.join(dadosDir, 'config.json');
const entender = texto => { try { return JSON.parse(texto) || {}; } catch { return {}; } };
export function lerConfig(dadosDir) { try { return entender(lerInteiro(arquivo(dadosDir))); } catch { return {}; } }
// The only way to write it: `fn` gets what is there now and gives what stays (null = leave it). Nothing waits in between, so two writes never erase each other;
// and a file that could not be read is an error here, or it would be written over as if it were empty.
export function mudarConfig(dadosDir, fn) {
  const nova = fn(entender(lerInteiro(arquivo(dadosDir)))); if (!nova) return;
  fs.mkdirSync(dadosDir, { recursive: true }); gravarInteiro(arquivo(dadosDir), JSON.stringify(nova, null, 2), 0o600);
}
function conferirServico(servico) { if (!SERVICOS.includes(servico)) throw new Error('Essa conexão eu não conheço.'); }

export function estadoConexoes(dadosDir) {
  const cfg = lerConfig(dadosDir);
  return { ...Object.fromEntries(SERVICOS.map(s => [s, typeof cfg[s] === 'string' && cfg[s].length > 0])), zernio: !!cfg.zernio?.conta };
}

// Whose Zernio account is connected ("<user.id>:<workspace.id>") and its name, or null. Also with a login that is over: she has to sign in again.
export const contaNoZernio = dadosDir => lerConfig(dadosDir).zernio?.conta ?? null;
export const nomeNoZernio = dadosDir => lerConfig(dadosDir).zernio?.nome ?? null;

export function chaveDe(dadosDir, servico) {
  const v = lerConfig(dadosDir)[servico];
  return typeof v === 'string' && v ? v : null;
}

export async function conectar(dadosDir, servico, valor, { testar }) {
  conferirServico(servico);
  const chave = String(valor ?? '').replace(/\s+/g, '');
  if (!FORMATO[servico].ok(chave)) throw new Error(FORMATO[servico].erro);
  try { await testar(chave); } catch (e) {
    if (e?.code === 'SEM_CONEXAO') throw new Error(`Não consegui falar com o ${NOMES[servico]} agora. Confira a internet e tente de novo.`);
    throw new Error(`Essa chave do ${NOMES[servico]} não funcionou. Confira se copiou inteira.`);
  }
  mudarConfig(dadosDir, cfg => ({ ...cfg, [servico]: chave }));
  return estadoConexoes(dadosDir);
}

export function desconectar(dadosDir, servico) {
  conferirServico(servico);
  mudarConfig(dadosDir, cfg => {
    delete cfg[servico];
    if (servico === 'postForMe') delete cfg.redes; // the picked networks belong to that account
    return cfg;
  });
  return estadoConexoes(dadosDir);
}

// The Pesquisa used the student's Apify until 0.9.0. A key that nothing uses is only a risk: it leaves the first time this version opens.
// → true when there was one.
export function esquecerApify(dadosDir) {
  let tinha = false;
  mudarConfig(dadosDir, ({ apify, ...resto }) => { tinha = apify !== undefined; return tinha ? resto : null; });
  return tinha;
}

// The networks (Post for Me account ids) the student ticked last time, so the next video starts with them.
export function redesPreferidas(dadosDir) {
  const r = lerConfig(dadosDir).redes;
  return Array.isArray(r) ? r.filter(x => typeof x === 'string') : [];
}

export function salvarRedes(dadosDir, ids) {
  const redes = (Array.isArray(ids) ? ids : []).filter(x => typeof x === 'string').slice(0, 20);
  mudarConfig(dadosDir, cfg => ({ ...cfg, redes }));
  return redes;
}
