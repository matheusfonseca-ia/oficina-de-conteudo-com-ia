// The editing engine is a copy that the installer puts in the skills folder, and only the installer changes it: whoever only updates the folder of the Oficina goes on
// editing with the one of before. It is compared by what is in the files, and not by a number that somebody has to remember to raise.
import fs from 'node:fs';
import path from 'node:path';
import { MOTOR, ROOT } from '../config.mjs';
import { comandoDeInstalar } from './abrir-de-novo.mjs';

const DAQUI = path.join(ROOT, 'motor', MOTOR), DA_MAQUINA = /^(\..*|__pycache__|node_modules)$/; // what Python, npm and the system write on their own
const ler = arquivo => fs.readFileSync(arquivo).toString('latin1').replaceAll('\r\n', '\n'); // Git may have changed the end of the lines
function* arquivos(pasta, dentro = '') {
  for (const e of fs.readdirSync(path.join(pasta, dentro), { withFileTypes: true })) { const n = path.join(dentro, e.name); if (DA_MAQUINA.test(e.name)) continue; if (e.isDirectory()) yield* arquivos(pasta, n); else if (e.isFile()) yield n; }
}
// Whether the installed one is not the one of this folder. What is there and not here does not count: it is of who uses it.
export function outroMotor(instalado, daqui = DAQUI) {
  let nossos; try { nossos = [...arquivos(daqui)]; } catch { return false; } // without ours there is nothing to compare with
  return nossos.some(n => { try { return ler(path.join(instalado, n)) !== ler(path.join(daqui, n)); } catch { return true; } });
}
export const avisoDoMotor = () => `O motor de edição instalado neste computador é de outra versão da Oficina. Rode o instalador dela:\n  ${comandoDeInstalar(ROOT, process.platform === 'win32')}`;
