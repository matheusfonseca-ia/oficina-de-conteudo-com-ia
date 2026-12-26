// The worker of the carousel styles. The Claude draws the templates (Edição room, with a terminal, one job at a time together with
// the videos); the Oficina cleans, tests and photographs them. Only what passed the tests is shown to the student.
import fs from 'node:fs';
import path from 'node:path';
import { MOTOR, ROOT } from '../config.mjs';
import { limitesDoEstilo, TIPOS } from './carrossel.mjs';
import { lerCerebro } from './cerebro.mjs';
import { Recusa } from './estilista.mjs';
import { gravarInteiro, lerInteiro } from './gravar.mjs';
import { mensagemAmigavel } from './mensagens-erro.mjs';
import { enxerga } from './motores.mjs';
import { FONTES, FONTE_DO_ALUNO, lerEstilo } from './pagina-de-slides.mjs';
import { escreverPNG } from './png.mjs';
import { copiarPrints, guardarPrint, listarPrints, MAX_PRINTS, MIN_PRINTS, pastaDosPrints, printsQueAbrem, QUANTOS_PRINTS } from './referencias-de-estilo.mjs';
import { renderizar } from './render-slides.mjs';
import { COMANDOS, rodarEdicao } from './runner-edicao.mjs';
import { fazerExemplos, testarEstilo } from './testar-estilo.mjs';
import { esperandoVez, marcaDaVez } from './vez-dos-agentes.mjs';

const CORRECOES = 3;
const ESPACO = new Set(['cortado', 'sobreposto', 'imagem-pequena']); // what shorter texts can solve
// Left alone, the Claude gives everybody the same pair of letters and the same background. Each new style starts from a draw of its own.
const FUNDOS = ['claro', 'cor cheia', 'escuro'];
const sortear = l => l.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const partida = marca => ({ fontesDeTitulo: marca.fonte ? null : sortear(FONTES.map(f => f.id)).slice(0, 3), fundo: sortear(FUNDOS)[0] });
const umaLinha = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const NAO_EXISTE = 'Esse estilo não existe mais.', NAO_ENXERGA = 'O agente que você usa não enxerga imagens.';

export class Desenhista {
  constructor({ banco, marca, fotos = null, cerebroDir, config, limite, runners = {}, aoAprovar = () => {} }) {
    Object.assign(this, { banco, marca, fotos, cerebroDir, config, limite, aoAprovar });
    this.runners = { edicao: runners.edicao || rodarEdicao, renderizar: runners.renderizar || renderizar };
    this.rodando = new Map(); this.passo = new Map(); this.parado = false; this.giro = 0; this.abertura = Math.random().toString(36).slice(2, 8); this.abertaEm = Date.now();
  }
  get rev() { return `${this.abertura}-${this.giro}${marcaDaVez(this.config, [...this.rodando.values()].map(r => r.ctrl.signal))}`; }
  dizer(id, texto) { this.passo.set(id, texto); this.giro++; }
  achar(id) { const e = this.banco.estilo(id); if (!e) throw new Recusa(NAO_EXISTE, 404); return e; }

  // ---- what the others read ----
  versao(id, n) { try { const pasta = this.banco.pastaDaVersao(id, n); return fs.existsSync(path.join(pasta, 'estilo.json')) ? { pasta } : null; } catch { return null; } }
  padrao() { const b = this.banco.ler(), e = b.estilos.find(x => x.id === b.padrao && x.versao), v = e && this.versao(e.id, e.versao); return v ? { id: e.id, versao: e.versao, nome: e.nome, pasta: v.pasta } : null; }
  aprovado(id) { const e = this.banco.estilo(id), v = e?.versao && this.versao(id, e.versao); return v ? { id, versao: e.versao, nome: e.nome, pasta: v.pasta } : null; }
  dadosDa(id, n) { try { const d = JSON.parse(fs.readFileSync(path.join(this.banco.pastaDaVersao(id, n), 'estilo.json'), 'utf8')); return { resumo: umaLinha(d.resumo).slice(0, 300), combinacoes: d.combinacoes }; } catch { return { resumo: '', combinacoes: [] }; } }
  // The pictures on the screen: the draft that waits for the student or, without one, the approved style. `em` changes when the same version is drawn again.
  exemplosDa(id, n) { try { return { versao: n, em: Math.round(fs.statSync(path.join(this.banco.pastaDaVersao(id, n), 'exemplos', 'capa.png')).mtimeMs * 1000) }; } catch { return null; } }
  estado() {
    const b = this.banco.ler();
    return { rev: this.rev, estilos: b.estilos.map(e => {
      const r = e.rascunho && { versao: e.rascunho.versao, estado: e.rascunho.estado, pedido: e.rascunho.pedido, erro: e.rascunho.erro, passo: (!esperandoVez(this.config, this.rodando.get(e.id)?.ctrl.signal) && this.passo.get(e.id)) || null };
      const n = r?.estado === 'pra-ver' ? r.versao : e.versao;
      return { id: e.id, nome: e.nome, versao: e.versao, padrao: b.padrao === e.id, rascunho: r, exemplos: this.exemplosDa(e.id, n), prints: e.referencia ? this.printsNaTela(e.id) : null, ...this.dadosDa(e.id, n) };
    }) };
  }
  resumo() { const l = this.banco.ler().estilos.map(e => e.rascunho).filter(Boolean); return { trabalho: l.some(r => r.estado === 'desenhando'), desenhando: l.filter(r => r.estado === 'desenhando').length, novas: l.filter(r => r.estado === 'pra-ver').length, comErro: l.filter(r => r.estado === 'erro').length }; }

  // ---- what the student asks for ----
  // Whoever only updated the app's folder still has the old engine: say it here, without getting in the way of the videos.
  // With prints, the engine also has to know what they are for, and the agent has to see them.
  conferirMotor(referencia = false) {
    if (referencia && !enxerga(this.config)) throw new Recusa(NAO_ENXERGA);
    const instrucao = lerInteiro(path.join(this.config.skillsDir, MOTOR, 'referencias', 'estilo-de-carrossel.md'));
    if (instrucao === null || (referencia && !instrucao.includes('`referencia`'))) throw new Recusa('Atualize a Oficina: rode de novo o instalador.');
  }
  rascunhoNovo(versao, pedido = null, base = null) { return { versao, base, estado: 'desenhando', pedido, erro: null, sessao: null, feitas: 0 }; }
  // `de: 'referencia'`: it waits for the prints, out of the queue, until the student says to draw.
  criar({ nome, de } = {}) {
    const referencia = de === 'referencia'; this.conferirMotor(referencia);
    const e = this.banco.novo({ nome: umaLinha(nome) || 'Meu estilo', nomeDele: !!umaLinha(nome), versao: null, ...(referencia && { referencia }), rascunho: { ...this.rascunhoNovo(1), ...(referencia && { estado: 'juntando' }) } });
    this.giro++; this.acordar(); return e;
  }
  prints(id) { return listarPrints(this.banco.pasta(id)); }
  // One folder that does not open must not take the whole page of styles down.
  printsNaTela(id) { try { return this.prints(id).map(({ n, em }) => ({ n, em })); } catch { return []; } }
  print(id, n) { this.achar(id); return this.prints(id).find(p => p.n === n) || null; }
  exigirJuntando(id) { if (this.achar(id).rascunho?.estado !== 'juntando') throw new Recusa('Esse estilo já foi pra Edição.'); }
  mudouOsPrints(id) { this.giro++; return { prints: this.printsNaTela(id) }; }
  guardarPrint(id, parcial) {
    this.exigirJuntando(id); if (this.prints(id).length >= MAX_PRINTS) throw new Recusa(QUANTOS_PRINTS, 400);
    guardarPrint(this.banco.pasta(id), parcial); return this.mudouOsPrints(id);
  }
  tirarPrint(id, n) {
    this.exigirJuntando(id); const p = this.print(id, n); if (!p) throw new Recusa('Esse print não existe mais.', 404);
    fs.rmSync(p.arquivo, { force: true }); return this.mudouOsPrints(id);
  }
  mandarDesenhar(id) {
    this.exigirJuntando(id); this.conferirMotor(true);
    const { length } = this.prints(id); if (length < MIN_PRINTS || length > MAX_PRINTS) throw new Recusa(QUANTOS_PRINTS, 400);
    this.banco.mudarRascunho(id, { estado: 'desenhando' }); this.giro++; this.acordar(); return this.banco.estilo(id);
  }
  modificar(id, texto) {
    const e = this.achar(id), pedido = umaLinha(texto), r = e.rascunho;
    if (!pedido) throw new Recusa('Escreva o que você quer mudar no estilo.', 400);
    if (r?.estado === 'desenhando') throw new Recusa('A Edição ainda está desenhando esse estilo. Espere ele ficar pronto.');
    if (r?.estado === 'juntando') throw new Recusa('Esse estilo ainda está juntando os prints.');
    this.conferirMotor(e.referencia);
    const base = r?.estado === 'pra-ver' ? r.versao : e.versao; // it changes what the student is looking at
    const novo = this.banco.mudarEstilo(id, { rascunho: this.rascunhoNovo(Math.max(r?.versao || 0, e.versao || 0) + 1, pedido, base) });
    this.limparTrabalho(id); this.giro++; this.acordar(); return novo;
  }
  aprovar(id) {
    const e = this.achar(id), r = e.rascunho;
    if (r?.estado !== 'pra-ver') throw new Recusa('Esse estilo não está esperando aprovação.');
    this.banco.mudar(b => { const x = b.estilos.find(y => y.id === id); Object.assign(x, { versao: r.versao, rascunho: null }); b.padrao ||= id; });
    // Each carousel carries a copy of the version it uses: the older ones have no use left. One that something holds stays there: it is only room on the disk.
    for (const n of fs.readdirSync(this.banco.pasta(id))) if (/^v\d+$/.test(n) && n !== `v${r.versao}`) try { fs.rmSync(path.join(this.banco.pasta(id), n), { recursive: true, force: true }); } catch (x) { console.error('limpeza:', x.message); }
    this.giro++; this.aoAprovar(); return this.banco.estilo(id);
  }
  recusar(id) {
    const e = this.achar(id), n = e.rascunho?.versao; if (!n) throw new Recusa('Esse estilo não está esperando aprovação.');
    return this.parar(id, () => {
      if (!e.versao) return this.banco.tirar(id);
      this.banco.mudarEstilo(id, { rascunho: null }); this.limparTrabalho(id); fs.rmSync(this.banco.pastaDaVersao(id, n), { recursive: true, force: true });
    });
  }
  tentar(id) {
    const e = this.achar(id); if (e.rascunho?.estado !== 'erro') throw new Recusa('Esse estilo não está com erro.');
    this.conferirMotor(e.referencia); this.banco.mudarRascunho(id, { estado: 'desenhando', erro: null }); this.giro++; this.acordar(); return this.banco.estilo(id);
  }
  tornarPadrao(id) { if (!this.achar(id).versao) throw new Recusa('Aprove o estilo antes de usar ele como padrão.'); this.banco.mudar(b => { b.padrao = id; }); this.giro++; return this.banco.estilo(id); }
  excluir(id) { this.achar(id); return this.parar(id, () => this.banco.tirar(id)); }
  // Straight away when nothing is running; otherwise the engine leaves the folder first.
  parar(id, depois) {
    const r = this.rodando.get(id), fim = () => { depois(); this.giro++; };
    if (!r) return fim();
    r.ctrl.abort(new Error('Estilo cancelado.')); return r.p.then(fim);
  }

  // ---- the work ----
  pastaDeTrabalho(id) { return path.join(this.banco.pasta(id), 'trabalho'); }
  limparTrabalho(id) { fs.rmSync(this.pastaDeTrabalho(id), { recursive: true, force: true }); }
  // An Oficina closed in the middle of an upload leaves half a file behind. Anything newer than this opening may still be arriving.
  limparEnvios() {
    const { dir } = this.banco; if (!fs.existsSync(dir)) return;
    for (const n of fs.readdirSync(dir)) if (n.startsWith('.parcial-')) try { const p = path.join(dir, n); if (fs.statSync(p).mtimeMs < this.abertaEm) fs.rmSync(p, { force: true }); } catch (e) { console.error('limpeza:', e.message); }
  }
  retomar() { try { this.limparEnvios(); } catch (e) { console.error('limpeza:', e.message); } try { this.acordar(); } catch (e) { console.error('estilos de carrossel:', e.message); } }
  acordar() {
    if (this.parado) return;
    for (const e of this.banco.ler().estilos) {
      if (e.rascunho?.estado !== 'desenhando' || this.rodando.has(e.id)) continue;
      const ctrl = new AbortController();
      const p = this.limite.run(() => this.desenhar(e.id, ctrl.signal), ctrl.signal).catch(x => { if (!ctrl.signal.aborted) console.error('estilos de carrossel:', x.message); })
        .then(() => { this.rodando.delete(e.id); this.passo.delete(e.id); this.giro++; });
      this.rodando.set(e.id, { p, ctrl });
    }
  }
  async desenhar(id, signal) {
    try { await this.fazer(id, signal); }
    catch (e) {
      if (signal.aborted) return; // the draft stays "desenhando": a reopened Oficina goes on from there
      this.banco.mudarRascunho(id, { estado: 'erro', erro: mensagemAmigavel(e), ...(e.recomecar ? { feitas: 0, sessao: null } : {}) });
    }
  }
  // Before every request to the engine: the prints of today, copied into its folder and named in the request. Without them the style is not the one asked for.
  levarPrints(id, pasta) {
    if (!this.banco.estilo(id)?.referencia) return;
    if (!enxerga(this.config)) throw new Error(NAO_ENXERGA);
    const prints = printsQueAbrem(this.prints(id)), arq = path.join(pasta, 'edit', 'pedido.json');
    if (prints.length < MIN_PRINTS) throw new Error(`Faltam prints deste estilo no computador, ou eles não abrem mais: são precisos pelo menos ${MIN_PRINTS}. Ponha os arquivos de volta em ${pastaDosPrints(this.banco.pasta(id))} e tente de novo.`);
    const referencia = copiarPrints(prints, path.join(pasta, 'edit', 'referencia')).map(n => `edit/referencia/${n}`);
    const pedido = lerInteiro(arq); if (pedido) gravarInteiro(arq, JSON.stringify({ ...JSON.parse(pedido), referencia }, null, 2));
  }
  prepararPedido(id, r, pasta) {
    const estilo = path.join(pasta, 'edit', 'estilo'), marca = this.marca.ler(), minha = this.marca.arqFonte(), base = r.base && this.versao(id, r.base);
    this.limparTrabalho(id); fs.mkdirSync(estilo, { recursive: true });
    if (base) fs.cpSync(base.pasta, estilo, { recursive: true, filter: de => path.basename(de) !== 'exemplos' });
    if (minha) { for (const f of FONTE_DO_ALUNO) fs.rmSync(path.join(estilo, f), { force: true }); fs.copyFileSync(minha, path.join(estilo, path.basename(minha))); }
    gravarInteiro(path.join(pasta, 'edit', 'pedido.json'), JSON.stringify({
      perfil: lerCerebro(this.cerebroDir).texto || '', // without the name and the e-mail, as everything the AI reads
      marca: { cores: marca.cores, fonte: marca.fonte, logo: marca.logo },
      fontes: [...(minha ? [{ id: 'minha', nome: 'A fonte da pessoa', arquivo: `edit/estilo/${path.basename(minha)}` }] : []), ...FONTES],
      partida: base || this.banco.estilo(id)?.referencia ? null : partida(marca), referencia: null, campos: TIPOS, limites: limitesDoEstilo(), pedido: r.pedido, versaoAtual: base ? 'edit/estilo' : null,
      verSlides: `"${process.execPath}" "${path.join(ROOT, 'lib', 'ver-estilo.mjs')}"`,
    }, null, 2));
  }
  async fazer(id, signal) {
    const pasta = this.pastaDeTrabalho(id), pastaEstilo = path.join(pasta, 'edit', 'estilo'), pastaSaida = path.join(pasta, 'testes');
    let r = this.banco.estilo(id)?.rascunho; if (r?.estado !== 'desenhando') return;
    const rodar = async comando => {
      this.levarPrints(id, pasta);
      const { sessao } = await this.runners.edicao({ pastaVideo: pasta, ficha: { id, edicao: { sessao: r.sessao } }, comando, config: this.config, signal });
      signal.throwIfAborted(); r = this.banco.mudarRascunho(id, { sessao, feitas: r.feitas + 1 });
    };
    // `feitas`: how many times the engine already left something here. Closing the Oficina does not pay for them again.
    if (!r.feitas || !fs.existsSync(path.join(pastaEstilo, 'estilo.json'))) {
      r = this.banco.mudarRascunho(id, { feitas: 0, sessao: null });
      this.prepararPedido(id, r, pasta); this.dizer(id, 'Desenhando os oito slides');
      await rodar(COMANDOS.estiloDeCarrossel);
    }
    const testar = (estilo, tipos) => testarEstilo({ estilo, pastaSaida, renderizar: this.runners.renderizar, signal, tipos });
    for (;;) {
      const { estilo, recusados } = lerEstilo(pastaEstilo); let defeitos = {};
      if (!recusados.length) { this.dizer(id, 'Testando os slides'); defeitos = await testar(estilo); }
      if (!recusados.length && !Object.keys(defeitos).length) break;
      if (r.feitas > CORRECOES) {
        if (recusados.length) throw Object.assign(new Error('O estilo veio com partes que a Oficina não aceita, mesmo depois das correções. Tente de novo.'), { recomecar: true });
        await this.diminuir(id, pastaEstilo, defeitos, testar); break;
      }
      this.dizer(id, `Corrigindo o que não passou (${r.feitas} de ${CORRECOES})`);
      gravarInteiro(path.join(pasta, 'edit', 'defeitos.json'), JSON.stringify({ recusados, defeitos }, null, 2));
      await rodar(COMANDOS.corrigirEstilo);
    }
    signal.throwIfAborted();
    await this.entregar(id, r.versao, pastaEstilo, pastaSaida, signal);
  }
  // The style is good, only not with that much text: it accepts less in the kinds that failed, down to half.
  async diminuir(id, pastaEstilo, defeitos, testar) {
    const arq = path.join(pastaEstilo, 'estilo.json');
    for (;;) {
      const tipos = Object.keys(defeitos), dados = JSON.parse(fs.readFileSync(arq, 'utf8')), limites = limitesDoEstilo(dados.limites); let mudou = false;
      if (!tipos.length) return;
      for (const tipo of tipos) {
        if (!defeitos[tipo].every(d => ESPACO.has(d.codigo))) break;
        for (const [campo, { max }] of Object.entries(TIPOS[tipo].campos)) { const n = Math.max(Math.ceil(max / 2), Math.floor(limites[tipo][campo] - max / 10)); if (n < limites[tipo][campo]) { limites[tipo][campo] = n; mudou = true; } }
      }
      if (!mudou || tipos.some(t => !defeitos[t].every(d => ESPACO.has(d.codigo)))) {
        const t = tipos[0]; throw Object.assign(new Error(`Não consegui deixar o slide "${TIPOS[t].nome}" sem defeito: ${defeitos[t][0].motivo} Tente de novo.`), { recomecar: true });
      }
      this.dizer(id, 'Ajustando quanto texto cabe'); gravarInteiro(arq, JSON.stringify({ ...dados, limites }, null, 2));
      defeitos = await testar(lerEstilo(pastaEstilo).estilo, tipos);
    }
  }
  imagemDoExemplo(pasta, estilo) {
    const foto = this.fotos?.lista().find(f => Math.min(f.largura, f.altura) >= 1000);
    fs.mkdirSync(pasta, { recursive: true });
    if (foto) { fs.copyFileSync(this.fotos.arquivo(foto.id), path.join(pasta, foto.arquivo)); return { arquivo: foto.arquivo, largura: foto.largura, altura: foto.altura }; }
    // No photo yet: a soft patch of the style's own colours stands in for it.
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), { apoio, destaque } = estilo.dados.combinacoes[0], [a, b] = [rgb(apoio), rgb(destaque)];
    fs.writeFileSync(path.join(pasta, 'exemplo.png'), escreverPNG(1200, 1500, (x, y) => { const t = 0.15 + 0.55 * ((x / 1200 + y / 1500) / 2); return a.map((v, i) => Math.round(v + (b[i] - v) * t)); }));
    return { arquivo: 'exemplo.png', largura: 1200, altura: 1500 };
  }
  async entregar(id, versao, pastaEstilo, pastaSaida, signal) {
    this.dizer(id, 'Fazendo os slides de exemplo');
    const { estilo } = lerEstilo(pastaEstilo), destino = this.banco.pastaDaVersao(id, versao), pastaImagens = path.join(pastaSaida, 'exemplo');
    const prontos = await fazerExemplos({ estilo, pastaSaida, pastaImagens, imagem: this.imagemDoExemplo(pastaImagens, estilo), fixos: this.marca.fixos(this.cerebroDir), renderizar: this.runners.renderizar, signal });
    signal.throwIfAborted();
    fs.rmSync(destino, { recursive: true, force: true }); fs.mkdirSync(path.join(destino, 'exemplos'), { recursive: true });
    // Only the files that make a style: whatever else the engine left there stays behind.
    for (const n of ['estilo.json', 'estilo.css', ...Object.keys(TIPOS).map(t => `${t}.html`), ...FONTE_DO_ALUNO]) if (fs.existsSync(path.join(pastaEstilo, n))) fs.copyFileSync(path.join(pastaEstilo, n), path.join(destino, n));
    for (const [tipo, arq] of Object.entries(prontos)) fs.copyFileSync(arq, path.join(destino, 'exemplos', `${tipo}.png`));
    const e = this.banco.estilo(id);
    this.banco.mudarEstilo(id, { ...(e.nomeDele ? {} : { nome: estilo.dados.nome }), rascunho: { ...e.rascunho, estado: 'pra-ver', erro: null } });
    try { this.limparTrabalho(id); } catch (x) { console.error('limpeza:', x.message); }
  }
  pararTudo(limite = 8000) {
    this.parado = true;
    const todos = [...this.rodando.values()]; for (const { ctrl } of todos) ctrl.abort(new Error('A Oficina foi fechada.'));
    let relogio; const tempo = new Promise(r => { relogio = setTimeout(r, limite); relogio.unref?.(); });
    return Promise.race([Promise.allSettled(todos.map(t => t.p)), tempo]).then(() => clearTimeout(relogio));
  }
  async esperarOcioso() { while (this.rodando.size) await Promise.allSettled([...this.rodando.values()].map(t => t.p)); }
}
