import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MOTOR } from '../config.mjs';

export class PaineisMaquina {
  constructor({ skillsDir, node = process.execPath, script = null }) {
    this.script = script || path.join(skillsDir, MOTOR, 'painel', 'servidor.mjs');
    this.node = node; this.abertos = new Map(); // fichaId → { url (null enquanto abre), child, promessa }
  }
  aberto(id) { return this.abertos.get(id)?.url || null; }
  abrir(id, pastaVideo, aoTerminar) {
    if (this.abertos.has(id)) return this.abertos.get(id).promessa;
    fs.mkdirSync(path.join(pastaVideo, 'edit'), { recursive: true });
    const entrada = { url: null, child: null, promessa: null, salvou: false };
    entrada.promessa = new Promise((resolve, reject) => {
      const child = spawn(this.node, [this.script, '--contexto', 'edit/painel-contexto.json', '--saida', 'edit/escolhas.json', '--sem-navegador'],
        { cwd: pastaVideo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      entrada.child = child;
      let buffer = '', stderr = '';
      child.stdout.on('data', d => {
        buffer += d;
        if (/ESCOLHAS_SALVAS/.test(buffer)) entrada.salvou = true;
        const m = buffer.match(/PAINEL_ABERTO (\S+)/);
        if (m && !entrada.url) { entrada.url = m[1]; resolve(entrada.url); }
      });
      child.stderr.on('data', d => { stderr = (stderr + d).slice(-1000); });
      child.on('error', e => { this.abertos.delete(id); reject(new Error('A escolha de formato e estilo não abriu: ' + e.message)); });
      child.on('close', code => {
        this.abertos.delete(id);
        if (!entrada.url) return reject(new Error('A escolha de formato e estilo não abriu. ' + (stderr.trim() || `Código ${code}.`)));
        if (entrada.fechado) return; // fechado pela Oficina antes de salvar: não avisa escolhas prontas
        aoTerminar(code);
      });
    });
    this.abertos.set(id, entrada); // já registrado enquanto abre: clique duplo não abre dois
    return entrada.promessa;
  }
  // Fechar o modal sem salvar: mata o painel pra liberar o vídeo. Se já salvou, o fechamento normal avisa.
  fechar(id) {
    const e = this.abertos.get(id);
    if (!e || e.salvou) return;
    e.fechado = true;
    this.abertos.delete(id);
    try { e.child?.kill(); } catch {}
  }
  fecharTodos() { for (const { child } of this.abertos.values()) try { child?.kill(); } catch {} this.abertos.clear(); }
}
