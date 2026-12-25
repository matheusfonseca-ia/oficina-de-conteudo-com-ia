// `node serve.mjs --abrir` when something is already on its port.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const RAIZ = path.join(import.meta.dirname, '..'), { version } = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8'));
// `resposta`: what the port answers to /api/estado (null: it never answers). → { saida, codigo, abriu }
async function chamar(t, resposta) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-aberta-')), marca = path.join(dir, 'abriu'); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const n of ['open', 'xdg-open']) fs.writeFileSync(path.join(dir, n), `#!/bin/sh\necho "$1" > "${marca}"\n`, { mode: 0o755 }); // in the place of the browser
  const outro = http.createServer((req, res) => { if (resposta !== null) res.end(resposta); }); await new Promise(r => outro.listen(0, '127.0.0.1', r)); t.after(() => { outro.close(); outro.closeAllConnections(); });
  const filho = spawn(process.execPath, [path.join(RAIZ, 'serve.mjs'), '--abrir'], { cwd: dir, env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, PORT: String(outro.address().port), OFC_DATA: path.join(dir, 'dados'), OFC_SKILLS: dir, OFC_MAQUINA: dir } });
  let saida = ''; for (const s of [filho.stdout, filho.stderr]) s.setEncoding('utf8').on('data', d => { saida += d; });
  const codigo = await new Promise(r => filho.on('close', r)); for (let i = 0; i < 20 && !fs.existsSync(marca); i++) await new Promise(r => setTimeout(r, 50));
  return { saida, codigo, abriu: fs.existsSync(marca) };
}
const semNavegadorFalso = process.platform === 'win32' && 'o navegador falso é um script de shell';

test('a Oficina aberta é de outra versão: diz pra fechar e abrir de novo, e não abre o navegador', { skip: semNavegadorFalso }, async t => {
  const { saida, codigo, abriu } = await chamar(t, JSON.stringify({ versao: '0.8.0', salas: [] })); assert.equal(codigo, 0); assert.equal(abriu, false);
  assert.match(saida, /versão antiga \(0\.8\.0\)/); assert.match(saida, /[Ff]eche/); assert.match(saida, /abra de novo/); assert.doesNotMatch(saida, /já está aberta|EADDR|undefined/);
});
test('a mesma versão, ou outro programa na porta: tudo como sempre foi', { skip: semNavegadorFalso }, async t => {
  for (const r of [JSON.stringify({ versao: version, salas: [] }), '<html>outro programa</html>', '{"versao":"3.1.0"}', 'null', null]) { const { saida, codigo, abriu } = await chamar(t, r); assert.equal(codigo, 0, String(r)); assert.match(saida, /A Oficina já está aberta em http:\/\/localhost:/, String(r)); assert.equal(abriu, true, String(r)); }
});
