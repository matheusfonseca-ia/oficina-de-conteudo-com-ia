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
// People edit it by hand, and some editors on Windows put an invisible mark (BOM) at the start: `trim` takes that too. Throws when there is something there and it
// cannot be understood; what is wrong with it is not said, because it could carry a piece of a key.
function lerOuFalhar(dadosDir) {
  const texto = (lerInteiro(arquivo(dadosDir)) ?? '').trim(); if (!texto) return {};
  let cfg; try { cfg = JSON.parse(texto) ?? {}; } catch {}
  if (typeof cfg !== 'object' || Array.isArray(cfg)) throw Object.assign(new Error(`O arquivo ${arquivo(dadosDir)} está com algum erro de digitação, então não gravei nada, pra não perder o que está nele. Conserte o arquivo e tente de novo.`), { code: 'CONFIG' });
  return cfg;
}
export function lerConfig(dadosDir) { try { return lerOuFalhar(dadosDir); } catch { return {}; } }
// The only way to write it: `fn` gets what is there now and gives what stays (null = leave it). Nothing waits in between, so two writes never erase each other;
// and a file that could not be read, or understood, is an error here, or it would be written over as if it were empty.
export function mudarConfig(dadosDir, fn) {
  const nova = fn(lerOuFalhar(dadosDir)); if (!nova) return;
  fs.mkdirSync(dadosDir, { recursive: true }); gravarInteiro(arquivo(dadosDir), JSON.stringify(nova, null, 2), 0o600);
}
// Older versions write it for everybody on the computer to read, and keep what they do not know: opening this one closes it again.
export function soDoDono(dadosDir) { try { if (fs.statSync(arquivo(dadosDir)).mode & 0o077) fs.chmodSync(arquivo(dadosDir), 0o600); } catch {} }
function conferirServico(servico) { if (!SERVICOS.includes(servico)) throw new Error('Essa conexão eu não conheço.'); }

export function estadoConexoes(dadosDir) {
  const cfg = lerConfig(dadosDir);
  return { ...Object.fromEntries(SERVICOS.map(s => [s, typeof cfg[s] === 'string' && cfg[s].length > 0])), zernio: !!cfg.zernio?.conta };
}

// Whose Zernio account is connected ("<user.id>:<workspace.id>") and its name, or null. Also with a login that is over: she has to sign in again.
export const contaNoZernio = dadosDir => lerConfig(dadosDir).zernio?.conta ?? null;
export const nomeNoZernio = dadosDir => lerConfig(dadosDir).zernio?.nome ?? null;

// The login is over, and it is known here: there is nothing left to renew it with (lib/zernio-login.mjs).
export const loginAcabado = dadosDir => { const z = lerConfig(dadosDir).zernio; return !!z?.conta && !z.renovacao; };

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
  if (!Object.hasOwn(lerConfig(dadosDir), 'apify')) return false;
  mudarConfig(dadosDir, ({ apify, ...resto }) => resto);
  return true;
}

// The networks (account ids) the student ticked last time, so the next video starts with them. Each service has its own ids: those of Post for Me are in `redes`,
// where they always were, and those of Zernio go with its account, in `zernio.redes`. Without `servico`, the one new posts go through.
const servicoDasRedes = cfg => (cfg.zernio?.conta ? 'zernio' : 'postForMe');
export function redesPreferidas(dadosDir, servico) {
  const cfg = lerConfig(dadosDir), r = (servico ?? servicoDasRedes(cfg)) === 'zernio' ? cfg.zernio?.redes : cfg.redes;
  return Array.isArray(r) ? r.filter(x => typeof x === 'string') : [];
}

export function salvarRedes(dadosDir, ids, servico) {
  const redes = (Array.isArray(ids) ? ids : []).filter(x => typeof x === 'string').slice(0, 20);
  mudarConfig(dadosDir, cfg => ((servico ?? servicoDasRedes(cfg)) === 'zernio' ? { ...cfg, zernio: { ...cfg.zernio, redes } } : { ...cfg, redes }));
  return redes;
}
