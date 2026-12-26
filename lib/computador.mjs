// The student's computer, for an Oficina that runs on a server while only the editing runs there (config.json, `edicao: "no-computador"`). It connects from the
// inside out and takes one job at a time; here live its login, the queue and what it sends. The routes are in lib/rotas-computador.mjs.
// <dados>/computador.json has the login (only the fingerprint of the credential), the list of recordings and the open jobs; <dados>/computador/<job>/ has the files
// of a job until its end. The ficha is still the source of truth: a job is worth something while its ficha is where it was when it was asked for (`etapa` and `vez`,
// the length of its history), so whatever she decides meanwhile wins over a late result, whoever restarted in between.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { EXTENSOES_VIDEO } from './caixa-de-entrada.mjs';
import { FichasStore } from './fichas-store.mjs';
import { estadoDoComputador, jsonDoComputador, nomeDeArquivo, textoDoComputador } from './do-computador.mjs';
import { gravarInteiro, lerInteiro, renomear } from './gravar.mjs';
import { ESPERADO, prepararPasta } from './runner-edicao.mjs';

export const POSSE_MS = 60_000, RENOVAR_MS = 10_000; // how long a job belongs to who took it without any news, and how often it sends some
export const MAIOR_PARTE = 8 * 1024 * 1024;
const CODIGO_VALE_MS = 10 * 60_000, UM_PALPITE_MS = 1000, SOBRA = 1024 ** 3, BATIDA_MS = 5000, MAX_GRAVACOES = 500, MAX_ENCERRADOS = 100;
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', CODIGO = new RegExp(`^[${LETRAS}]{8}$`); // none that looks like another one
const MB = 1024 * 1024, GB = 1024 * MB;

// What each command may send, and what its end needs. Nothing else has a way in: not the recording, not the project, not what the server itself writes in edit/.
const TEXTOS = ['plano.md', 'cores.json', 'relatorio.md', 'transcript.json'];
const PEDE = { PREPARAR: { exige: ['painel-contexto.json'], aceita: [] }, ESCOLHAS_PRONTAS: { exige: [], aceita: TEXTOS }, REVISAR: { exige: [], aceita: TEXTOS },
  EXPORTAR: { exige: ['final.mp4', 'resumo.md'], aceita: ['transcricao.md', ...TEXTOS, 'miniatura.jpg'] }, previa: { exige: ['previa.mp4'], aceita: [] } };
const MAIORES = { 'final.mp4': 20 * GB, 'previa.mp4': 4 * GB }, MAIOR_PEQUENO = 20 * MB;
const DENTRO = { 'transcript.json': 'work/transcript.json' }; // where lib/material-do-video.mjs looks for it

const digital = v => createHash('sha256').update(v).digest('hex');
const igual = (a, b) => timingSafeEqual(Buffer.from(a), Buffer.from(b)); // two fingerprints: always the same length
const comandoDe = t => (t.tipo === 'previa' ? 'previa' : String(t.comando).split(' ')[0].replace(/:$/, ''));
const inteiro = n => Number.isSafeInteger(n) && n >= 0;
const semMarca = texto => texto.replace(/^\uFEFF/, '');
const tamanhoDe = arq => { try { return fs.statSync(arq).size; } catch { return 0; } };

const livreEm = pasta => { try { const s = fs.statfsSync(pasta); return s.bavail * s.bsize; } catch { return Infinity; } }; // not every system says it

export class RecusaDoComputador extends Error { constructor(status, codigo, mensagem, mais = {}) { super(mensagem); Object.assign(this, { status, codigo, mais }); } }
const recusar = (...a) => { throw new RecusaDoComputador(...a); };
// The same answer for a wrong code, one that is over and none at all: it says nothing to who is guessing.
const CODIGO_NAO_VALE = 'Esse código não vale. Gere outro na Oficina e digite aqui em até 10 minutos.';

// Which of the two is behind, or null when they are the same.
export function quemAtualiza(daqui, dele) {
  if (daqui === dele) return null;
  return String(dele).localeCompare(daqui, 'en', { numeric: true }) > 0 ? 'oficina' : 'computador';
}

export class Computador {
  // `maquinaDir`: where the looks of the student's own styles are. `agora` is the date, for who reads it; what has a term goes by `passou`, which nobody sets back.
  constructor({ dados, versao, agora = Date.now, passou = () => performance.now(), livre = () => livreEm(dados), maquinaDir = null }) {
    Object.assign(this, { dados, versao, agora, passou, livre, maquinaDir, arquivo: path.join(dados, 'computador.json'), store: new FichasStore(dados), codigo: null, parado: false });
    let d = {}; try { d = JSON.parse(lerInteiro(this.arquivo) ?? '{}') ?? {}; } catch (e) { if (!(e instanceof SyntaxError)) throw e; console.error('computador: não consegui entender o computador.json. Ligue o computador de novo.'); }
    this.ligacao = d.ligacao ?? null; this.lista = d.gravacoes ?? []; this.trabalhos = d.trabalhos ?? []; this.encerrados = d.encerrados ?? [];
    this.esperas = new Map(); // job → who asked for it, in this process
    this.andando = new Set(); // the jobs with news in the last POSSE_MS
    this.noticias = new Map(this.trabalhos.filter(t => t.posse).map(t => [t.id, passou()])); // job → its last news. Just opened: who has it gets the time to say so
    this.conferindo = new Set(); // files being checked
    this.acordam = new Set(); // the long waits for a job
    this.descendo = new Set(); // answers with a file on its way
    this.ultimoPalpite = this.salvoEm = this.ouvidoEm = -Infinity; this.falta = null; // { id, precisa }: the free space that the last refused file asked for, and of which job
  }
  // The disk first: when it refuses, everything here is as it was, and the same call made again does it all.
  salvar(muda = {}) {
    const { ligacao, lista, trabalhos, encerrados } = { ...this, ...muda };
    gravarInteiro(this.arquivo, JSON.stringify({ versao: 1, ligacao, gravacoes: lista, trabalhos, encerrados }, null, 2), 0o600, true); Object.assign(this, muda); this.salvoEm = this.passou();
  }
  mudar(t, campos) { this.salvar({ trabalhos: this.trabalhos.map(x => (x === t ? { ...t, ...campos } : x)) }); Object.assign(t, campos); this.trabalhos = this.trabalhos.map(x => (x.id === t.id ? t : x)); }
  iniciar() {
    this.batida = setInterval(() => this.bater(), BATIDA_MS); this.batida.unref();
    // Files of a job that is not here any more: the Oficina stopped between the two.
    let pastas = []; try { pastas = fs.readdirSync(path.join(this.dados, 'computador')); } catch {} for (const id of pastas) if (!this.trabalhos.some(t => t.id === id)) this.apagar(id);
  }
  apagar(id) { try { fs.rmSync(path.join(this.dados, 'computador', id), { recursive: true, force: true }); } catch (e) { console.error('computador:', e.message); } }
  parar() { this.parado = true; clearInterval(this.batida); this.acordar(); }
  acordar() { for (const f of this.acordam) f(); }

  // ---- the login ----
  novoCodigo() {
    const codigo = Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join('');
    this.codigo = { digital: digital(codigo), venceEm: this.agora() + CODIGO_VALE_MS, ate: this.passou() + CODIGO_VALE_MS }; return { codigo, venceEm: this.codigo.venceEm };
  }
  codigoAberto() { if (this.codigo && this.passou() > this.codigo.ate) this.codigo = null; return this.codigo; }
  ligar({ codigo, nome, versao }) {
    const dito = String(codigo ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!CODIGO.test(dito)) recusar(403, 'codigo', CODIGO_NAO_VALE); // it could never be one: nobody's turn is spent
    // One guess at a time, whoever makes it: in the ten minutes of a code that is 600 of 850 billion. A wrong one costs her nothing.
    const falta = Math.ceil(this.ultimoPalpite + UM_PALPITE_MS - this.passou()); if (falta > 0) recusar(429, 'espere', 'Espere um segundo e tente de novo.', { esperar: falta });
    this.ultimoPalpite = this.passou(); const aberto = this.codigoAberto(); if (!aberto || !igual(digital(dito), aberto.digital)) recusar(403, 'codigo', CODIGO_NAO_VALE);
    this.conferirVersao(versao); // the code is still good: she updates and types it again
    const credencial = randomBytes(32).toString('base64url'), agora = this.agora();
    this.salvar({ lista: [], ligacao: { digital: digital(credencial), nome: String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Seu computador', versao, ligadoEm: agora, visto: agora } });
    this.codigo = null; this.soltarTudo(); this.ouvidoEm = this.passou(); return { credencial, nome: this.ligacao.nome };
  }
  quem(credencial) { return this.ligacao && typeof credencial === 'string' && credencial && igual(digital(credencial), this.ligacao.digital) ? { nome: this.ligacao.nome, versao: this.ligacao.versao } : null; }
  desligar() { this.salvar({ ligacao: null, lista: [] }); this.codigo = null; this.soltarTudo(); this.acordar(); }
  // Another computer, or none: whoever comes next takes the jobs at once. The one that had them, linked again, still goes on with its own (`posse`).
  soltarTudo() { this.ouvidoEm = -Infinity; for (const res of this.descendo) res.destroy(); this.noticias.clear(); for (const t of this.trabalhos) this.parou(t); }
  conferirVersao(versao) {
    const atualizar = quemAtualiza(this.versao, typeof versao === 'string' ? versao : ''); if (!atualizar) return;
    recusar(409, 'versao', atualizar === 'oficina' ? `A Oficina está na versão ${this.versao}, mais antiga que a do seu computador. Atualize a Oficina.` : `O seu computador está com uma versão mais antiga que a da Oficina (${this.versao}). Atualize ele.`, { atualizar, versao: this.versao });
  }
  // Every call of the computer goes through here, also the one that is refused for its version: the page says which one to update.
  contato(versao) { if (typeof versao === 'string' && versao.length <= 30 && this.ligacao.versao !== versao) { this.ligacao.versao = versao; this.salvoEm = -Infinity; } this.visto(); this.conferirVersao(versao); }
  visto() { if (!this.ligacao) return; this.ligacao.visto = this.agora(); this.ouvidoEm = this.passou(); if (this.ouvidoEm - this.salvoEm > 60_000) try { this.salvar(); } catch (e) { console.error('computador:', e.message); } } // only a date: it stops nothing
  get online() { return !!this.ligacao && this.passou() - this.ouvidoEm <= POSSE_MS; }
  get atualizar() { return this.ligacao ? quemAtualiza(this.versao, this.ligacao.versao) : null; }
  // What the page knows. `gravacoes`: the ones that are not in a video yet. `naCaixa`: recordings left in the inbox of this server, that nobody takes while the editing is there.
  estado(fichas = this.store.listar()) {
    const l = this.ligacao, usadas = this.usadas(fichas);
    return { ligado: !!l, nome: l?.nome ?? null, visto: l?.visto ?? null, online: this.online, versao: l?.versao ?? null, atualizar: this.atualizar, codigoVenceEm: this.codigoAberto()?.venceEm ?? null, semEspaco: this.trabalhos.some(t => t.id === this.falta?.id && !t.fim) && this.livre() < this.falta.precisa, naCaixa: this.naCaixa(), gravacoes: this.lista.filter(g => !usadas.has(g.id)) };
  }

  naCaixa() { try { return fs.readdirSync(this.store.caixaDir).filter(n => !n.startsWith('.') && EXTENSOES_VIDEO.includes(path.extname(n).toLowerCase())); } catch { return []; } }

  // ---- the recordings, that stay there ----
  usadas(fichas) { return new Set(fichas.filter(f => f.brutoNoComputador && f.etapa !== 'cancelado').map(f => f.brutoNoComputador.id)); }
  guardarGravacoes(lista) {
    const boas = (Array.isArray(lista) ? lista : []).flatMap(g => {
      const nome = nomeDeArquivo(g?.nome);
      return /^[\w-]{1,64}$/.test(g?.id) && EXTENSOES_VIDEO.includes(path.extname(nome).toLowerCase()) && inteiro(g.tamanho) ? [{ id: g.id, nome, tamanho: g.tamanho, duracao: g.duracao > 0 && Number.isFinite(g.duracao) ? g.duracao : null }] : [];
    }).slice(0, MAX_GRAVACOES);
    if (JSON.stringify(boas) !== JSON.stringify(this.lista)) this.salvar({ lista: boas });
    return { gravacoes: boas.length };
  }
  // The one she chose, to go in a ficha.
  gravacao(id) {
    const g = this.lista.find(x => x.id === id); if (!g) recusar(404, 'gravacao', 'Essa gravação não está mais na pasta do seu computador.');
    if (this.usadas(this.store.listar()).has(id)) recusar(409, 'gravacao', 'Essa gravação já está em um vídeo.');
    return g;
  }

  // ---- the queue ----
  // Why this job is not wanted any more, or null.
  motivo(t) {
    const f = this.store.carregar(t.fichaId); if (!f) return fs.existsSync(path.join(this.store.pasta(t.fichaId), 'ficha.json')) ? null : 'Esse vídeo não existe mais.'; // there and not readable now: nobody decided anything
    if (f.etapa === t.etapa && f.historico.length === t.vez) return null;
    return f.etapa === 'cancelado' ? 'A edição deste vídeo foi cancelada.' : 'Este vídeo já seguiu por outro caminho.';
  }
  presa(t) { return !!t.posse && this.passou() - (this.noticias.get(t.id) ?? -Infinity) <= POSSE_MS; }
  // It is over: what is left of it is only what to answer if its end arrives again. `motivo` null: it was done.
  encerrar(t, motivo) {
    this.salvar({ trabalhos: this.trabalhos.filter(x => x !== t), encerrados: [...this.encerrados, { id: t.id, motivo }].slice(-MAX_ENCERRADOS) });
    this.noticias.delete(t.id); this.andando.delete(t.id); this.apagar(t.id); this.soltar(t)?.falha(new Error(motivo ?? 'Este trabalho já acabou.')); // nobody stays waiting for it
  }
  // Who asked for this job, that from here on hears nothing more of it.
  soltar(t) { const w = this.esperas.get(t.id); if (w) { this.esperas.delete(t.id); w.largar(); } return w; }
  faxina() { for (const t of [...this.trabalhos]) { const motivo = this.motivo(t); if (motivo) this.encerrar(t, t.fim ? null : motivo); } }
  parou(t) { if (this.andando.delete(t.id)) this.esperas.get(t.id)?.aoEsperar(true, true); }
  bater() { for (const t of this.trabalhos) if (!this.presa(t)) this.parou(t); }
  // News of a job, from who has it.
  renovar(t) { this.visto(); this.noticias.set(t.id, this.passou()); if (!this.andando.has(t.id)) { this.andando.add(t.id); this.esperas.get(t.id)?.aoEsperar(false, false); } }
  // How a video that waits for the computer is: 'fila' (it is on, with something else or about to take this one), 'esperando' (it is off, or cannot work) or null.
  situacao(fichaId) {
    const t = this.trabalhos.find(x => x.fichaId === fichaId && this.esperas.has(x.id)); if (!t || this.andando.has(t.id)) return null;
    return this.online && !this.atualizar ? 'fila' : 'esperando';
  }

  // Asks for a job and waits for it, however long the computer takes to show up. → what rodarEdicao gives ({ estado, sessao }) or, for a preview, nothing.
  // `aoEsperar(esperando, buraco)`: whether somebody is working on it now; `buraco`: there was a time in between that nobody here measured.
  async pedir({ fichaId, tipo, comando = null, sessao = null, pastaVideo, signal, aoAndar = () => {}, aoEsperar = () => {} }) {
    signal?.throwIfAborted(); this.faxina();
    const f = this.store.carregar(fichaId); if (!f) throw new Error('Vídeo não encontrado.');
    prepararPasta(pastaVideo, fichaId);
    // The same request, from before this Oficina was closed: it may be half done, or done.
    let t = this.trabalhos.find(x => x.fichaId === fichaId);
    if (t && (t.tipo !== tipo || t.comando !== comando)) { this.encerrar(t, 'Este vídeo já seguiu por outro caminho.'); t = null; }
    if (!t) { t = { id: randomUUID(), fichaId, tipo, comando, sessao, etapa: f.etapa, vez: f.historico.length, posse: null, arquivos: {}, fim: null }; this.salvar({ trabalhos: [...this.trabalhos, t] }); }
    return new Promise((ok, falha) => {
      const aoAbortar = () => { this.esperas.delete(t.id); falha(signal.reason); try { this.faxina(); } catch (e) { console.error('computador:', e.message); } }; // not written now, it goes the next time
      this.esperas.set(t.id, { ok, falha, aoAndar, aoEsperar, largar: () => signal?.removeEventListener('abort', aoAbortar) }); signal?.addEventListener('abort', aoAbortar, { once: true });
      if (t.fim) try { return void this.concluir(t); } catch (e) { this.soltar(t); return falha(e); }
      if (!this.andando.has(t.id)) aoEsperar(true, !!t.posse);
      this.acordar();
    });
  }
  // The end reaches who asked. An edit stays here until its ficha goes on: closed right now, the Oficina finds it done, and nothing is edited (and paid) twice.
  // Every part of it can be done again: whatever stops it halfway, the end sent once more (or the Oficina opened again) goes on from there.
  concluir(t) {
    if (t.fim.ok) { this.guardar(t); if (t.tipo !== 'previa') this.gravarEstado(t, t.fim.estado); }
    const w = this.esperas.get(t.id); if (!w) return;
    if (t.tipo === 'previa') { this.esperas.delete(t.id); try { this.encerrar(t, null); } catch (e) { this.esperas.set(t.id, w); throw e; } }
    this.esperas.delete(t.id); w.largar();
    if (t.fim.ok) w.ok(t.tipo === 'previa' ? undefined : { estado: t.fim.estado, sessao: t.fim.sessao }); else w.falha(Object.assign(new Error(t.fim.erro), { ...(t.fim.code && { code: t.fim.code }), onde: t.fim.onde }));
  }

  // ---- what the computer asks ----
  // The job of this `posse`, or the next one, waiting up to `esperaMs` for it. One at a time: with one in somebody else's hands there is none.
  async trabalho({ posse, esperaMs = 0, signal, vale = () => true }) {
    for (const ate = Date.now() + esperaMs; ;) {
      if (signal?.aborted || this.parado || !vale()) return null; // gave to nobody, it would be stuck until it expires
      const t = this.pegar(posse), resta = ate - Date.now(); if (t || resta <= 0) return t;
      await new Promise(ok => { const vai = () => { clearTimeout(tempo); this.acordam.delete(vai); signal?.removeEventListener('abort', vai); ok(); }, tempo = setTimeout(vai, Math.min(resta, 2000)); this.acordam.add(vai); signal?.addEventListener('abort', vai); });
    }
  }
  pegar(posse) {
    this.visto(); this.bater(); this.faxina();
    const abertos = this.trabalhos.filter(t => !t.fim); let t = abertos.find(x => x.posse === posse);
    if (!t) { if (abertos.some(x => this.presa(x))) return null; [t] = abertos; if (!t) return null; this.mudar(t, { posse }); }
    this.renovar(t); return this.descrever(t);
  }
  descrever(t) {
    const f = this.store.carregar(t.fichaId), { exige, aceita } = PEDE[comandoDe(t)], { id, tipo, comando, sessao } = t;
    return { id, tipo, comando, sessao, ficha: { id: f.id, tema: f.tema }, gravacao: f.brutoNoComputador ? { de: null, ...f.brutoNoComputador, arquivo: f.bruto } : null,
      desce: this.desce(t).map(({ arquivo, ...d }) => d), exige, aceita: [...exige, ...aceita], recebidos: t.arquivos, posseMs: POSSE_MS, renovarMs: RENOVAR_MS, maiorParte: MAIOR_PARTE };
  }
  // What the server has for this job: the choices, the script and what she sent by the panel. `nome` is a made up one: hers never goes in an address.
  desce(t) {
    if (t.tipo === 'previa') return [];
    const pasta = this.store.pasta(t.fichaId), lista = [];
    const por = (arquivo, caminho) => { try { const s = fs.lstatSync(arquivo); if (s.isFile()) lista.push({ nome: digital(caminho).slice(0, 16), caminho, tamanho: s.size, marca: `${s.size}-${Math.round(s.mtimeMs)}`, arquivo }); } catch {} };
    for (const c of ['roteiro.md', 'edit/escolhas.json', 'edit/plano-do-estilo.md']) por(path.join(pasta, c), c);
    for (const d of ['imagens', 'broll']) { let nomes = []; try { nomes = fs.readdirSync(path.join(pasta, d)); } catch {} for (const n of nomes.sort()) if (!n.startsWith('.')) por(path.join(pasta, d, n), `${d}/${n}`); }
    // The look of a style of hers is a file of the Máquina, and it was made here.
    let e = null; try { e = JSON.parse(fs.readFileSync(path.join(pasta, 'edit', 'escolhas.json'), 'utf8')); } catch {}
    const visual = (e?.caminho === 'do-zero' ? e.respostas?.estiloVisual : e?.estiloVisual)?.id; if (this.maquinaDir && this.store.idValido(visual)) por(path.join(this.maquinaDir, 'estilos-visuais', `${visual}.md`), `estilos-visuais/${visual}.md`);
    return lista;
  }
  // The job, if it is still wanted and still of who is talking.
  meu(id, posse) {
    this.faxina(); const t = this.trabalhos.find(x => x.id === id && !x.fim); if (!t) recusar(410, 'descartado', this.encerrados.find(x => x.id === id)?.motivo ?? 'Esse trabalho já acabou.');
    if (!posse || t.posse !== posse) recusar(409, 'tomado', 'Esse trabalho está com outro computador agora.');
    this.renovar(t); return t;
  }
  andamento(id, posse, { estado, progresso } = {}) {
    let t; try { t = this.meu(id, posse); } catch (e) { if (e.codigo === 'descartado') return { cancelado: true, motivo: e.message }; throw e; }
    if (t.tipo === 'previa') { if (Number.isFinite(progresso)) this.esperas.get(id)?.aoAndar(Math.min(1, Math.max(0, progresso))); }
    else if (typeof estado?.etapa === 'string') this.gravarEstado(t, estadoDoComputador(estado));
    return { cancelado: false };
  }
  // In the folder of the video, as the engine does when it is here: the page, the bar and the time read it from there. The same twice is written once, or it
  // would look like it had just moved.
  gravarEstado(t, estado) {
    const texto = JSON.stringify(estado), w = this.esperas.get(t.id) ?? {}; if (w.estado === texto) return;
    gravarInteiro(path.join(this.store.pasta(t.fichaId), 'edit', 'estado.json'), texto); w.estado = texto;
  }
  paraBaixar(id, posse, nome) { return this.desce(this.meu(id, posse)).find(d => d.nome === nome)?.arquivo ?? recusar(404, 'nome', 'Esse arquivo não é deste trabalho.'); }

  // ---- what the computer sends ----
  pastaDe(t) { return path.join(this.dados, 'computador', t.id); }
  // Whole or not, a file waits under this name: what says that it is whole, and checked, is `arquivos`.
  arquivoDe(t, nome, sha256) { return path.join(this.pastaDe(t), `${nome}.${sha256.slice(0, 16)}.parte`); }
  // A piece of a file, from `inicio` on; an empty one only asks how far it got. The name of what is not whole yet has its fingerprint, so pieces of two versions never mix.
  async receber(id, posse, nome, { tamanho, sha256, inicio }, parte) {
    const t = this.meu(id, posse), { exige, aceita } = PEDE[comandoDe(t)]; if (![...exige, ...aceita].includes(nome)) recusar(400, 'nome', 'Esse arquivo não é deste trabalho.');
    if (!inteiro(tamanho) || !tamanho || !inteiro(inicio)) recusar(400, 'tamanho', 'Faltou dizer o tamanho do arquivo.');
    if (tamanho > (MAIORES[nome] ?? MAIOR_PEQUENO)) recusar(413, 'tamanho', 'Esse arquivo é grande demais.');
    if (!/^[0-9a-f]{64}$/.test(sha256)) recusar(400, 'sha', 'Faltou a conferência do arquivo.');
    if (t.arquivos[nome]?.sha256 === sha256) return { recebido: tamanho, completo: true };
    const pasta = this.pastaDe(t), parcial = this.arquivoDe(t, nome, sha256), chave = `${id} ${nome}`, tem = tamanhoDe(parcial);
    if (this.conferindo.has(chave)) recusar(409, 'conferindo', 'Esse arquivo ainda está sendo conferido.', { recebido: tem });
    if (parte.length) {
      if (inicio !== tem) recusar(409, 'inicio', 'Esse pedaço não é o próximo.', { recebido: tem });
      if (tem + parte.length > tamanho) recusar(400, 'tamanho', 'Chegou mais do que o tamanho do arquivo.');
      // Not an error of the video: the computer keeps the file and tries again, and the page says why nothing goes on.
      const precisa = tamanho - tem + SOBRA; if (this.livre() < precisa) { this.falta = { id, precisa }; recusar(507, 'espaco', 'A Oficina está quase sem espaço no disco. Libere espaço onde ela está instalada, e o envio continua sozinho.'); }
      this.falta = null; fs.mkdirSync(pasta, { recursive: true }); if (!tem) for (const n of fs.readdirSync(pasta)) if (n.startsWith(`${nome}.`) && n !== path.basename(parcial)) fs.rmSync(path.join(pasta, n), { force: true });
      fs.appendFileSync(parcial, parte);
    }
    const recebido = tem + parte.length; if (recebido < tamanho) return { recebido, completo: false };
    this.conferindo.add(chave);
    try {
      const veio = await digitalDoArquivo(parcial); this.meu(id, posse); // she may have cancelled meanwhile
      if (veio !== sha256) { fs.rmSync(parcial, { force: true }); recusar(422, 'sha', 'O arquivo chegou diferente do que saiu. Mande de novo.', { recebido: 0 }); }
      if (!conteudoServe(nome, parcial)) { fs.rmSync(parcial, { force: true }); recusar(422, 'conteudo', `Não consegui entender o arquivo ${nome}.`, { recebido: 0 }); }
      this.mudar(t, { arquivos: { ...t.arquivos, [nome]: { tamanho, sha256 } } }); return { recebido, completo: true };
    } finally { this.conferindo.delete(chave); }
  }
  // The end: { ok: true, sessao, estado }, { ok: true } of a preview, or { ok: false, erro, code }. Sent again, it gets the same answer.
  terminar(id, posse, { ok, sessao, estado, erro, code } = {}) {
    this.faxina(); if (this.encerrados.some(x => x.id === id && !x.motivo)) return { ok: true };
    const feito = this.trabalhos.find(t => t.id === id && t.fim); if (feito) { this.concluir(feito); return { ok: true }; }
    const t = this.meu(id, posse); let fim;
    if (ok === true) {
      const faltam = PEDE[comandoDe(t)].exige.filter(n => !t.arquivos[n]); if (faltam.length) recusar(409, 'faltam', `Falta mandar: ${faltam.join(', ')}.`, { faltam });
      if (t.tipo !== 'previa' && estado?.etapa !== ESPERADO[comandoDe(t)]) recusar(400, 'estado', 'O trabalho não terminou onde devia.');
      fim = { ok: true, sessao: typeof sessao === 'string' && sessao ? sessao.slice(0, 200) : t.sessao, estado: t.tipo === 'previa' ? null : estadoDoComputador(estado) };
    } else fim = { ok: false, erro: String(erro || 'A edição parou com erro no seu computador.').slice(0, 4000), ...(typeof code === 'string' && { code: code.slice(0, 60) }), onde: this.ligacao.nome };
    this.mudar(t, { fim }); this.andando.delete(id); this.concluir(t); return { ok: true };
  }
  // Every file at once, and only now: until here nothing of this job is in the folder of the video. Stopped halfway, the end sent again does what is missing.
  guardar(t) {
    const edit = path.join(this.store.pasta(t.fichaId), 'edit'), agora = new Date();
    for (const [nome, { sha256 }] of Object.entries(t.arquivos)) {
      const de = this.arquivoDe(t, nome, sha256), para = path.join(edit, DENTRO[nome] ?? nome); if (!fs.existsSync(de)) continue;
      fs.mkdirSync(path.dirname(para), { recursive: true });
      if (nome.endsWith('.json')) { gravarInteiro(para, JSON.stringify(lerJson(nome, de), null, 2)); fs.rmSync(de); continue; } // made again, and never as it came
      if (nome.endsWith('.md')) { gravarInteiro(para, textoDoComputador(nome, fs.readFileSync(de, 'utf8'))); fs.rmSync(de); continue; }
      fs.utimesSync(de, agora, agora); renomear(de, para); // the same date: a picture older than its video would be taken again
    }
    if (comandoDe(t) === 'EXPORTAR' && !t.arquivos['transcricao.md']) fs.rmSync(path.join(edit, 'transcricao.md'), { force: true }); // the one of the version before would pass for this one's
  }
}

// Of what is on the disk for good, and not only in the memory of the system: after this the file counts as whole.
async function digitalDoArquivo(arquivo) {
  const h = createHash('sha256'), f = await fs.promises.open(arquivo, 'r+');
  try { await f.sync(); for await (const p of f.createReadStream({ autoClose: false })) h.update(p); } finally { await f.close(); }
  return h.digest('hex');
}
function conteudoServe(nome, arquivo) {
  if (nome === 'miniatura.jpg') { const b = Buffer.alloc(3), f = fs.openSync(arquivo, 'r'); try { fs.readSync(f, b, 0, 3, 0); } finally { fs.closeSync(f); } return b.equals(Buffer.from([0xff, 0xd8, 0xff])); }
  if (!nome.endsWith('.json')) return true;
  try { return !!lerJson(nome, arquivo); } catch { return false; }
}
const lerJson = (nome, arquivo) => jsonDoComputador(nome, JSON.parse(semMarca(fs.readFileSync(arquivo, 'utf8'))));

// The mode is off, and the recording of this video is on the computer: it waits until the mode is on again, and nothing of it changes meanwhile. As a runner.
export const esperarOModo = ({ signal, aoEsperar }) => new Promise((_, falha) => { aoEsperar(true, false); signal.addEventListener('abort', () => falha(signal.reason), { once: true }); });
