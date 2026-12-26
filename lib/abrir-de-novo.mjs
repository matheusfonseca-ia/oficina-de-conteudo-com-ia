// Opening the program of the student's computer another day: a file to double-click, that it leaves in the folder of the recordings, and the command for who prefers
// to paste it. Both are made here, from where the program itself is: nothing in them comes from the Oficina.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DA_PASTA } from './comando-pra-abrir.mjs';
import { gravarInteiro } from './gravar.mjs';

// No accents: the name is the same on every system, and on the page.
export const ARQUIVO = { darwin: 'Abrir a edicao.command', win32: 'Abrir a edicao.cmd' };
const NOSSO = { darwin: '# Abre a edição da Oficina de Conteúdo neste computador.', win32: 'title Edicao da Oficina de Conteudo' }; // the line that says a file is ours
const LEVA = ['OFC_AJUDANTE_DADOS', 'OFC_AJUDANTE_GRAVACOES']; // opened with these, it opens again with them
const aspas = t => `'${t.replaceAll("'", "'\\''")}'`;

// PowerShell reads $, ` and even curly quotes between double quotes, and cmd reads %: there the short command goes, from the folder.
const dificil = raiz => /["$`%\u201c-\u201f]/.test(raiz);
export const comandoDeInstalar = (raiz, win) => (!win ? `bash ${aspas(path.posix.join(raiz, 'instalar.sh'))}` : `powershell -ExecutionPolicy Bypass -File ${dificil(raiz) ? '.\\instalar.ps1' : `"${path.win32.join(raiz, 'instalar.ps1')}"`}`);
export function comandoPraAbrir(raiz, win) {
  if (!win) return DA_PASTA.replace('ajudante.mjs', () => aspas(path.posix.join(raiz, 'ajudante.mjs')));
  return dificil(raiz) ? DA_PASTA : DA_PASTA.replace('ajudante.mjs', () => `"${path.win32.join(raiz, 'ajudante.mjs')}"`);
}

// `no`: the Node that is running now, for a computer whose double click does not find one. null: a system without such a file.
export function conteudoDoArquivo({ plataforma, raiz, no, casa, env }) {
  const leva = LEVA.filter(k => env[k]);
  if (plataforma === 'darwin') return ['#!/bin/sh', `${NOSSO.darwin} Quem faz este arquivo é o próprio programa: apagado, ele volta.`,
    `PATH="$PATH:"${aspas(path.posix.dirname(no))}`, ...leva.map(k => `export ${k}=${aspas(env[k])}`), `PASTA=${aspas(raiz)}`,
    'if [ ! -f "$PASTA/ajudante.mjs" ]; then printf \'Não achei a Oficina nesta pasta:\\n%s\\nRode o instalador da Oficina neste computador e abra de novo.\\n\' "$PASTA"; exit; fi', `exec ${DA_PASTA.replace('ajudante.mjs', '"$PASTA/ajudante.mjs"')}`, ''].join('\n');
  if (plataforma !== 'win32') return null;
  // cmd reads this file in the encoding of the console, which changes from computer to computer: inside her home the path goes without her name, where the accents
  // are; elsewhere, UTF-8 is asked for before the first one. "%" is doubled, and nothing else has a meaning between double quotes.
  const dentro = p => { const r = path.win32.relative(casa, p); return r && !r.startsWith('..') && !path.win32.isAbsolute(r) ? `%USERPROFILE%\\${r.replaceAll('%', '%%')}` : p.replaceAll('%', '%%'); }, pasta = dentro(raiz);
  return ['@echo off', 'chcp 65001 >nul', NOSSO.win32, `set "PATH=%PATH%;${dentro(path.win32.dirname(no))}"`, ...leva.map(k => `set "${k}=${dentro(env[k])}"`),
    `if exist "${pasta}\\ajudante.mjs" goto abrir`, 'echo Nao achei a Oficina nesta pasta:', `echo "${pasta}"`, 'echo Rode o instalador da Oficina neste computador e abra de novo.', 'pause', 'exit /b',
    ':abrir', DA_PASTA.replace('ajudante.mjs', () => `"${pasta}\\ajudante.mjs"`), 'pause', ''].join('\r\n');
}
// → the name it has there, without the extension, or null when this system has none. Made again when it is missing, or when the program is somewhere else now. A file
// of hers with the same name stays as it is, and ours goes by the next one ("Abrir a edicao 2").
export function deixarArquivo(pasta, { raiz, env = process.env, plataforma = process.platform }) {
  const conteudo = conteudoDoArquivo({ plataforma, raiz, no: process.execPath, casa: os.homedir(), env }); if (!conteudo) return null;
  const { name, ext } = path.parse(ARQUIVO[plataforma]); let ficou = null;
  for (let n = 1; n <= 99; n++) {
    const nome = n === 1 ? name : `${name} ${n}`, arquivo = path.join(pasta, nome + ext), existe = fs.lstatSync(arquivo, { throwIfNoEntry: false }); let tem = null; try { tem = fs.readFileSync(arquivo, 'utf8'); } catch {}
    const nosso = !!tem?.includes(NOSSO[plataforma]); if (ficou) { if (nosso) fs.rmSync(arquivo, { force: true }); else if (!existe) break; continue; } // an old one of ours, from when the first name was taken
    if (existe && !nosso) continue;
    if (tem !== conteudo) gravarInteiro(arquivo, conteudo); if (plataforma !== 'win32') fs.chmodSync(arquivo, 0o755); ficou = nome;
  }
  return ficou;
}
