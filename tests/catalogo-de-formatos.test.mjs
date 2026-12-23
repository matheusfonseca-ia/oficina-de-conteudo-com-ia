import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { formatosInstalados } from '../motor/oficina-de-conteudo-motor/painel/catalogo.mjs';

test('a format counts when its folder is a real one or a shortcut to it', { skip: process.platform === 'win32' }, () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-formatos-')), skills = path.join(raiz, 'skills');
  const formato = pasta => { fs.mkdirSync(pasta, { recursive: true }); for (const n of ['SKILL.md', 'formato.md']) fs.writeFileSync(path.join(pasta, n), '# x'); };
  formato(path.join(skills, 'pasta-comum')); formato(path.join(raiz, 'outro-lugar', 'atalho'));
  fs.symlinkSync(path.join(raiz, 'outro-lugar', 'atalho'), path.join(skills, 'atalho'));
  fs.symlinkSync(path.join(raiz, 'sumiu'), path.join(skills, 'quebrado')); fs.mkdirSync(path.join(skills, 'nao-e-formato'));
  assert.deepEqual(formatosInstalados(skills).sort(), ['atalho', 'pasta-comum']);
});
