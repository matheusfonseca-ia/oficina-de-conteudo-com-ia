import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checarFerramentas, semAEdicao } from '../lib/checagem.mjs';
import { outroMotor } from '../lib/motor-instalado.mjs';

function ambiente({ faltando = [] } = {}) {
  const skillsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-sk-'));
  const maquinaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-mq-'));
  if (!faltando.includes('maquina')) { fs.mkdirSync(path.join(skillsDir, 'maquina-de-edicao'), { recursive: true }); fs.writeFileSync(path.join(skillsDir, 'maquina-de-edicao', 'SKILL.md'), '#'); }
  if (!faltando.includes('motor')) { fs.mkdirSync(path.join(skillsDir, 'oficina-de-conteudo-motor', 'referencias'), { recursive: true }); fs.writeFileSync(path.join(skillsDir, 'oficina-de-conteudo-motor', 'referencias', 'modo-escritorio.md'), '#'); }
  if (!faltando.includes('earshot')) fs.mkdirSync(path.join(maquinaDir, 'earshot'));
  const exec = (cmd) => ({ ok: !faltando.includes(cmd), naoAchou: faltando.includes(cmd) });
  return { skillsDir, maquinaDir, exec };
}

test('everything installed → ok', () => {
  const r = checarFerramentas(ambiente());
  assert.equal(r.ok, true); assert.equal(r.mensagem, null);
  assert.deepEqual(r.itens.map(i => i.nome), ['Node', 'Claude Code', 'FFmpeg', 'ffprobe', 'Python', 'HyperFrames', 'earshot', 'Máquina de Edição Básico', 'Motor da Oficina']);
});

test('missing ffmpeg → plain message with how to install', () => {
  const r = checarFerramentas(ambiente({ faltando: ['ffmpeg'] }));
  assert.equal(r.ok, false); assert.match(r.mensagem, /Falta instalar o FFmpeg/);
  assert.match(r.itens.find(i => i.nome === 'FFmpeg').comoInstalar, /winget install|brew install/);
});

test('Máquina Básico missing → asks to install it', () => {
  const r = checarFerramentas(ambiente({ faltando: ['maquina'] }));
  assert.match(r.mensagem, /Instale a Máquina de Edição com IA Básico/);
});

test('Oficina engine missing → asks to run the Oficina installer again', () => {
  const r = checarFerramentas(ambiente({ faltando: ['motor'] }));
  assert.match(r.mensagem, /instalador da Oficina/);
});

test('Claude Code missing on Windows → asks for the official installer (claude.exe)', () => {
  const r = checarFerramentas({ ...ambiente({ faltando: ['claude'] }), windows: true });
  assert.equal(r.ok, false);
  assert.equal(r.mensagem, 'A Oficina precisa do Claude Code instalado pelo instalador oficial (claude.exe). Instale em https://claude.com/claude-code e faça login.');
});

test('Claude Code missing elsewhere → plain message with the site', () => {
  const r = checarFerramentas({ ...ambiente({ faltando: ['claude'] }), windows: false });
  assert.equal(r.mensagem, 'Falta instalar o Claude Code. Instale em https://claude.com/claude-code e faça login.');
});

test('the Claude Code check runs the configured command with --version, without a shell', () => {
  const chamadas = []; const amb = ambiente();
  checarFerramentas({ ...amb, exec: (cmd, args) => { chamadas.push([cmd, args]); return { ok: true }; }, claude: { command: 'node', prefixArgs: ['falso.mjs'] } });
  assert.deepEqual(chamadas.find(([c]) => c === 'node'), ['node', ['falso.mjs', '--version']]);
});

test('o motor instalado é o da pasta do programa, pelo que está nos arquivos; o que cada computador escreve ali não conta', t => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-motor-')); t.after(() => fs.rmSync(raiz, { recursive: true, force: true })); const daqui = path.join(import.meta.dirname, '..', 'motor', 'oficina-de-conteudo-motor'), la = path.join(raiz, 'motor'), copiar = () => { fs.rmSync(la, { recursive: true, force: true }); fs.cpSync(daqui, la, { recursive: true }); }; copiar(); assert.equal(outroMotor(la), false);
  for (const n of ['.DS_Store', 'efeitos/scripts/__pycache__/fx.cpython-312.pyc', 'estilos-visuais/meu.md', 'node_modules/x/y.js']) { fs.mkdirSync(path.dirname(path.join(la, n)), { recursive: true }); fs.writeFileSync(path.join(la, n), 'x'); } assert.equal(outroMotor(la), false);
  const regra = path.join(la, 'referencias/modo-escritorio.md'); fs.appendFileSync(regra, ' '); assert.equal(outroMotor(la), true, 'um espaço já é outro'); copiar(); fs.rmSync(path.join(la, 'painel/app.js')); assert.equal(outroMotor(la), true, 'falta um arquivo'); assert.equal(outroMotor(path.join(raiz, 'nada')), true); assert.equal(outroMotor(la, path.join(raiz, 'nada')), false, 'sem o daqui não dá pra saber, e a conferência não quebra');
  copiar(); const texto = fs.readFileSync(regra, 'utf8'); fs.writeFileSync(regra, texto.replaceAll('\n', '\r\n')); assert.equal(outroMotor(la), false, 'o fim de linha do Windows não é outra versão');
});
test('motor de outra versão: na Oficina é um aviso, com o que rodar, e nada para', () => {
  const r = checarFerramentas(ambiente()); assert.equal(r.ok, true); assert.equal(r.mensagem, null); assert.match(r.aviso, /^O motor de edição instalado neste computador é de outra versão da Oficina\. Rode o instalador dela:\n {2}\S/); const la = ambiente(); fs.rmSync(path.join(la.skillsDir, 'oficina-de-conteudo-motor'), { recursive: true }); fs.cpSync(path.join(import.meta.dirname, '..', 'motor', 'oficina-de-conteudo-motor'), path.join(la.skillsDir, 'oficina-de-conteudo-motor'), { recursive: true });
  assert.equal('aviso' in checarFerramentas(la), false); assert.equal('aviso' in checarFerramentas(ambiente({ faltando: ['motor'] })), false, 'sem motor, a mensagem já diz'); assert.match(semAEdicao(r).aviso, /outra versão/);
});
