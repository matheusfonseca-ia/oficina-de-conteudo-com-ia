// What the person reads in the Terminal, maybe the first one of her life: few lines, what to do now, what is being edited, what went wrong and the way out.
import readline from 'node:readline';

const INTERVALO_SEM_TELA = 15_000;
// What comes from a file or from the network never moves the cursor nor paints the Terminal.
export const limpo = t => String(t ?? '').replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ').trim();

export class Tela {
  constructor({ entrada = process.stdin, saida = process.stdout } = {}) {
    Object.assign(this, { entrada, saida, linhas: [], quemEspera: null, perguntou: true, fechada: false, embaixo: '', disse: '', dita: '', em: 0, aoEnter: () => {} });
  }
  // What she types before a question waits for it: address and code pasted together answer the two.
  abrir() {
    this.leitor = readline.createInterface({ input: this.entrada, terminal: false }); // the Terminal itself edits the line, and Ctrl+C stays a signal
    this.leitor.on('line', l => { if (this.quemEspera) this.quemEspera(l); else if (this.perguntou && l.trim()) this.linhas.push(l); else this.aoEnter(); });
    this.leitor.on('close', () => { this.fechada = true; this.quemEspera?.(null); });
  }
  fechar() { this.apagar(); this.leitor?.close(); }
  // → what she typed, or null when there is nobody to type.
  async perguntar(texto, signal) {
    this.dizer(texto); this.saida.write('> '); this.perguntou = true;
    if (this.linhas.length) { const l = this.linhas.shift(); this.saida.write(`${limpo(l)}\n`); return l.trim(); }
    if (this.fechada) return null;
    return new Promise((ok, falha) => {
      const parar = () => { this.quemEspera = null; falha(signal.reason); }; signal?.addEventListener('abort', parar, { once: true });
      this.quemEspera = l => { this.quemEspera = null; signal?.removeEventListener('abort', parar); ok(l === null ? null : l.trim()); };
    });
  }
  semMaisPerguntas() { this.perguntou = false; this.linhas = []; }
  apagar() { if (this.embaixo) { this.saida.write('\r\x1b[2K'); this.embaixo = ''; } }
  dizer(texto = '') { const de = this.embaixo; this.apagar(); this.saida.write(`${texto}\n`); if (de) this.escrever(de); this.disse = ''; }
  escrever(texto) { this.embaixo = texto; this.saida.write(`\r\x1b[2K${texto}`); }
  // How far it is, always in the same line. Where there is no such thing (the output goes to a file), a new line, and not many.
  andar(texto) {
    if (this.saida.isTTY) { const t = texto.slice(0, Math.max(20, (this.saida.columns || 80) - 1)); if (t !== this.embaixo) this.escrever(t); return; }
    const semNumero = texto.replace(/\d+%/, ''); if (semNumero === this.disse && Date.now() - this.em < INTERVALO_SEM_TELA) return;
    if (texto === this.dita) return; this.saida.write(`${texto}\n`); this.disse = semNumero; this.dita = texto; this.em = Date.now();
  }
}
