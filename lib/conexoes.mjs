// The login of Zernio (lib/zernio-login.mjs) and the networks the student picked for posting. They live in
// <dados>/config.json, next to the other local settings, and only the server reads them: the page only learns true/false and the name of the account.
import fs from 'node:fs';
import path from 'node:path';
import { gravarInteiro, lerInteiro } from './gravar.mjs';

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

export const estadoConexoes = dadosDir => ({ zernio: !!lerConfig(dadosDir).zernio?.conta });

// Whose Zernio account is connected ("<user.id>:<workspace.id>") and its name, or null. Also with a login that is over: she has to sign in again.
export const contaNoZernio = dadosDir => lerConfig(dadosDir).zernio?.conta ?? null;
export const nomeNoZernio = dadosDir => lerConfig(dadosDir).zernio?.nome ?? null;

// The login is over, and it is known here: there is nothing left to renew it with (lib/zernio-login.mjs).
export const loginAcabado = dadosDir => { const z = lerConfig(dadosDir).zernio; return !!z?.conta && !z.renovacao; };

// The Pesquisa used the student's Apify until 0.9.0. A key that nothing uses is only a risk: it leaves the first time this version opens.
// → true when there was one.
export function esquecerApify(dadosDir) {
  if (!Object.hasOwn(lerConfig(dadosDir), 'apify')) return false;
  mudarConfig(dadosDir, ({ apify, ...resto }) => resto);
  return true;
}

// The networks (account ids) the student ticked last time, so the next video starts with them. Their ids only exist in that account, so they go with it.
const soIds = l => (Array.isArray(l) ? l.filter(x => typeof x === 'string') : []);
export const redesPreferidas = dadosDir => soIds(lerConfig(dadosDir).zernio?.redes);
export function salvarRedes(dadosDir, ids) {
  const redes = soIds(ids).slice(0, 20);
  mudarConfig(dadosDir, cfg => cfg.zernio && { ...cfg, zernio: { ...cfg.zernio, redes } });
  return redes;
}
