// The Cérebro: what the Oficina knows about its owner. The onboarding writes perfil.json (to fill the
// form again) and perfil.md (what the rooms read). No Claude involved.
// The name and the e-mail live only in perfil.json: perfil.md goes to the AI, so they never enter it.
import fs from 'node:fs';
import path from 'node:path';
import { validarPerfil, perfilEmTexto, VERSAO_PERFIL } from './perfil.mjs';

const ler = arq => { try { return fs.readFileSync(arq, 'utf8'); } catch { return null; } };

// completo: answered the onboarding of today (an older perfil is "preenchido", but still goes through it once).
export function lerCerebro(cerebroDir) {
  let perfil = null; try { perfil = JSON.parse(ler(path.join(cerebroDir, 'perfil.json'))); } catch {}
  const texto_ = ler(path.join(cerebroDir, 'perfil.md'));
  return { perfil, texto: texto_, preenchido: !!(perfil || texto_?.trim()), completo: perfil?.versao === VERSAO_PERFIL };
}

function escrever(arq, conteudo) { const tmp = `${arq}.tmp-${process.pid}`; fs.writeFileSync(tmp, conteudo); fs.renameSync(tmp, arq); }

export function salvarPerfil(cerebroDir, dados) {
  const p = validarPerfil(dados);
  fs.mkdirSync(cerebroDir, { recursive: true });
  const md = path.join(cerebroDir, 'perfil.md'), json = path.join(cerebroDir, 'perfil.json');
  // The text before today's onboarding (written by hand or by the first interview): kept once, before it is replaced.
  if (fs.existsSync(md) && !lerCerebro(cerebroDir).completo && !fs.existsSync(path.join(cerebroDir, 'perfil-antigo.md')))
    fs.copyFileSync(md, path.join(cerebroDir, 'perfil-antigo.md'));
  escrever(json, JSON.stringify(p, null, 2));
  escrever(md, perfilEmTexto(p));
  return p;
}
