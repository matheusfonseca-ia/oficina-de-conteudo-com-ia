// Moves fichas through the rooms. One ExecutionLimiter(1) per room: a room handles one video at a time.
// The ficha on disk is the source of truth, so a restart only needs retomar().
import { aplicar, emTrabalho, salaDaEtapa } from './ficha.mjs';
import { ExecutionLimiter } from './execution.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { rodarEdicao, COMANDOS, lerEstado } from './runner-edicao.mjs';
import { rodarPostagem } from './runner-postagem.mjs';
import { rodarPesquisa } from './runner-pesquisa.mjs';
import { rodarRoteiro } from './runner-roteiro.mjs';
import { rodarPublicacao } from './publicar.mjs';
import { registrarAprendizado } from './aprendizados.mjs';
import { rodarAnalise, registrarOQueFuncionou } from './runner-analise.mjs';
import { mensagemAmigavel } from './mensagens-erro.mjs';
import { apagarPrevia, fazerPrevia, previaEm } from './previa.mjs';

export class Orquestrador {
  // aoAdiar(motivo): the Análise postponed a reading ('CHAVE' | 'SEM_CONEXAO' | 'SEM_CHAVE'); the server uses it to raise the "reconnect" notice.
  // modelos(): the scripts the owner approved as a style (idea bank); every script is written looking at them.
  constructor({ store, config, cerebroDir, runners = {}, aoAdiar = null, modelos = () => [] }) {
    Object.assign(this, { store, config, cerebroDir, aoAdiar, modelos });
    this.runners = { pesquisa: runners.pesquisa || rodarPesquisa, roteiro: runners.roteiro || rodarRoteiro,
      edicao: runners.edicao || rodarEdicao, postagem: runners.postagem || rodarPostagem,
      publicar: runners.publicar || rodarPublicacao, previa: runners.previa || fazerPrevia,
      analise: runners.analise || (args => rodarAnalise({ ...args, deps: { fichas: () => this.store.listar() } })) };
    this.limites = { pesquisa: new ExecutionLimiter(1), roteiro: new ExecutionLimiter(1), edicao: new ExecutionLimiter(1), postagem: new ExecutionLimiter(1), analise: new ExecutionLimiter(1) };
    this.limitePrevia = new ExecutionLimiter(1);
    this.rodando = new Map(); // fichaId → Promise
    this.naVez = new Set(); // the ones really being worked on: the others in `rodando` wait for the room
    this.previas = new Map(); // fichaId → how far its preview is
    this.semPrevia = new Set(); // the preview failed: waits for the owner to ask again
    this.controles = new Map(); // fichaId → AbortController do trabalho em andamento
    this.inicios = new Map(); // fichaId → quando o trabalho atual começou (o estado.json anterior não vale)
    this.parado = false; // depois de pararTudo() nada novo começa
    this.travadas = new Set(); // fichas cujo trabalho quebrou sem conseguir gravar o erro: esperam um evento do dono
  }
  ocupado(id) { return this.rodando.has(id); }
  naFila(id) { return this.rodando.has(id) && !this.naVez.has(id); }
  andamento(id) {
    if (!this.rodando.has(id)) return null;
    if (this.previas.has(id)) return this.previas.get(id);
    const pasta = this.store.pasta(id);
    // O estado.json da rodada anterior (ex.: "Pronto pra você escolher") fica no disco até a Máquina escrever o novo.
    let mtime = null; try { mtime = fs.statSync(path.join(pasta, 'edit', 'estado.json')).mtimeMs; } catch {}
    if (mtime === null || mtime < (this.inicios.get(id) ?? 0)) return null;
    const e = lerEstado(pasta);
    return e ? { progresso: e.progresso, mensagem: e.mensagem } : null;
  }
  evento(id, ev) {
    const f = this.store.carregar(id);
    if (!f) throw new Error('Vídeo não encontrado');
    if (this.ocupado(id) && !['pular', 'cancelou-edicao'].includes(ev.tipo)) throw new Error('A sala ainda está trabalhando neste vídeo. Espere terminar.');
    const pronta = aplicar(f, ev);
    // The approved lesson is written first: "aprovado" on the screen has to mean the rooms will read it.
    if (ev.tipo === 'decidiu-aprendizado' && ev.decisao === 'aprovar') {
      const l = pronta.analise.leituras.find(x => x.marco === ev.marco);
      registrarOQueFuncionou(this.cerebroDir, [l.aprendizado], Object.values(l.links || {})[0] ?? null);
    }
    const nova = this.store.salvar(pronta);
    // "Pedir ajuste" ensina a sala: vira uma linha no Cérebro. Falhar aqui não pode desfazer o evento.
    if (ev.tipo === 'revisar') try { registrarAprendizado(this.cerebroDir, salaDaEtapa(f.etapa), ev.texto); } catch (e) { console.error('aprendizado:', e.message); }
    this.travadas.delete(id);
    // The ficha is saved first: when the child dies, trabalhar() already sees another etapa and records nothing.
    if (ev.tipo === 'cancelou-edicao') this.controles.get(id)?.abort(new Error('Edição cancelada.'));
    this.acordar();
    return nova;
  }
  retomar() { this.acordar(); }
  acordar() {
    if (this.parado) return;
    for (const f of this.store.listar()) {
      if (f.etapa === 'aprovacao-video' && !this.ocupado(f.id) && !this.semPrevia.has(f.id) && previaEm(this.store.pasta(f.id)) === null) { this.montarPrevia(f.id); continue; }
      if (!emTrabalho(f) || this.ocupado(f.id) || this.travadas.has(f.id)) continue;
      const sala = salaDaEtapa(f.etapa);
      if (!this.limites[sala]) continue;
      const ctrl = new AbortController();
      const p = this.limites[sala].run(() => { this.naVez.add(f.id); return this.trabalhar(f.id, ctrl.signal); }, ctrl.signal)
        // Nada pode escapar como rejeição solta: derrubaria o servidor inteiro.
        // E a ficha que quebrou assim (ex.: não deu pra gravar a ficha) não roda de novo sozinha, senão vira um laço.
        .catch(e => { if (!ctrl.signal.aborted) { console.error('sala:', e.message); this.travadas.add(f.id); } })
        .finally(() => { this.rodando.delete(f.id); this.naVez.delete(f.id); this.controles.delete(f.id); this.inicios.delete(f.id); this.acordar(); });
      this.rodando.set(f.id, p); this.controles.set(f.id, ctrl); this.inicios.set(f.id, Date.now());
    }
  }
  async trabalhar(id, signal) {
    const f = this.store.carregar(id);
    if (!f || !emTrabalho(f)) return;
    const pastaVideo = this.store.pasta(id);
    try {
      const dados = await this.executar(f, pastaVideo, signal);
      const atual = this.store.carregar(id);
      if (atual.etapa === f.etapa) {
        // Edited again, or exported: the preview that was there shows the video before that.
        if (['editando', 'exportando'].includes(f.etapa)) { apagarPrevia(pastaVideo); this.semPrevia.delete(id); }
        this.store.salvar(aplicar(atual, { tipo: 'concluiu', dados }));
      }
    } catch (e) {
      // Parado pelo fechamento da Oficina: não é falha. A ficha fica na etapa de trabalho e o retomar() continua.
      if (signal?.aborted) return;
      const atual = this.store.carregar(id);
      if (atual?.etapa === f.etapa) this.store.salvar(aplicar(atual, { tipo: 'falhou', mensagem: mensagemAmigavel(e.message) }));
    }
  }
  async executar(f, pastaVideo, signal) {
    const base = { pastaVideo, ficha: f, config: this.config, signal };
    switch (f.etapa) {
      case 'pesquisa': return { pesquisa: await this.runners.pesquisa({ ...base, cerebroDir: this.cerebroDir }) };
      case 'roteiro': return { roteiro: await this.runners.roteiro({ ...base, cerebroDir: this.cerebroDir, modelos: this.modelos() }) };
      case 'bruto-recebido': { const r = await this.runners.edicao({ ...base, comando: COMANDOS.preparar }); return { sessao: r.sessao }; }
      case 'editando': {
        const comando = f.revisao ? `REVISAR: ${f.revisao}` : COMANDOS.montar;
        const r = await this.runners.edicao({ ...base, comando }); return { sessao: r.sessao };
      }
      case 'exportando': { const r = await this.runners.edicao({ ...base, comando: COMANDOS.exportar }); return { sessao: r.sessao }; }
      case 'postagem': return { postagem: await this.runners.postagem({ ...base, cerebroDir: this.cerebroDir }) };
      // "publicando" belongs to the Postagem room (its limiter); the runner returns the new `publicacao` record.
      case 'publicando': return { publicacao: await this.runners.publicar(base) };
      case 'analise': {
        const r = await this.runners.analise({ ...base, cerebroDir: this.cerebroDir });
        if (!r.adiar) return { leitura: r.leitura };
        try { this.aoAdiar?.(r.motivo); } catch (e) { console.error('aviso da análise:', e.message); }
        return { adiar: true };
      }
      default: throw new Error(`Nenhuma sala sabe trabalhar na etapa ${f.etapa}`);
    }
  }
  // The edited video has no preview yet (just edited, or the Oficina closed in the middle): renders one, on a queue of its own.
  montarPrevia(id) {
    const ctrl = new AbortController(), pastaVideo = this.store.pasta(id);
    const andar = n => this.previas.set(id, { progresso: n, mensagem: 'Montando a prévia pra você assistir' });
    andar(0);
    const p = this.limitePrevia.run(() => { this.naVez.add(id); return this.runners.previa({ pastaVideo, signal: ctrl.signal, aoAndar: andar }); }, ctrl.signal)
      .catch(e => { if (!ctrl.signal.aborted) { console.error('prévia:', e.message); this.semPrevia.add(id); } })
      .finally(() => { this.rodando.delete(id); this.naVez.delete(id); this.controles.delete(id); this.previas.delete(id); this.acordar(); });
    this.rodando.set(id, p); this.controles.set(id, ctrl);
  }
  refazerPrevia(id) {
    if (this.store.carregar(id)?.etapa !== 'aprovacao-video') throw new Error('Este vídeo não está esperando revisão.');
    this.semPrevia.delete(id); this.acordar();
  }
  // Fechamento da Oficina: aborta tudo (o runner mata o Claude filho) e espera os filhos saírem, até `limite` ms.
  pararTudo(limite = 8000) {
    this.parado = true;
    for (const c of this.controles.values()) c.abort(new Error('A Oficina foi fechada.'));
    const todos = Promise.allSettled([...this.rodando.values()]);
    let relogio;
    const tempo = new Promise(r => { relogio = setTimeout(r, limite); relogio.unref?.(); });
    return Promise.race([todos, tempo]).then(() => clearTimeout(relogio));
  }
  async esperarOcioso() { while (this.rodando.size) await Promise.allSettled([...this.rodando.values()]); }
}
