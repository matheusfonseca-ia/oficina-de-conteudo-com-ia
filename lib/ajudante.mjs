// The program that runs on the student's computer when her Oficina runs on a server (config.json there, `edicao: "no-computador"`; the other side is
// lib/computador.mjs). It takes one job at a time, runs it here with the same code the Oficina uses, and sends back the small files, the preview and the final MP4.
// The recording never leaves. The job is on the disk (trabalho.json) from before it starts until the Oficina has it: closed, killed or without internet at any point,
// it goes on from there, and an edit that is done is never paid for twice.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fork, spawn } from 'node:child_process';
import { loadConfig, MOTOR, ROOT } from '../config.mjs';
import { agenteDaChecagem } from './agente-runner.mjs';
import { ARQUIVO, comandoPraAbrir, deixarArquivo } from './abrir-de-novo.mjs';
import { ajusteGrande, baixarTudo, conferirTrabalho, conferirGravacao, ESTILO, Gravacoes, ListaVelha, pastaDasGravacoes, porGravacao, praEnviar, sessaoDe } from './ajudante-arquivos.mjs';
import { ambienteDaEdicao } from './ajudante-ambiente.mjs';
import { Conexao, dormir, lerEndereco, Recusa, SemJeito, SemOficina } from './ajudante-conexao.mjs';
import { limpo, Tela } from './ajudante-tela.mjs';
import { acabarCom, FILHO, MARCA } from './arvore.mjs';
import { checarFerramentas } from './checagem.mjs';
import { gravarInteiro, lerInteiro } from './gravar.mjs';
import { avisoDoMotor, outroMotor } from './motor-instalado.mjs';
import { mensagemAmigavel, soOAlunoResolve } from './mensagens-erro.mjs';
import { tirarMiniatura } from './video.mjs';

const WIN = process.platform === 'win32', VERSAO = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
export const TEMPOS = { primeira: 1000, maior: 30_000, versao: 60_000, avisar: 8000, volta: 1000, renovar: 10_000, gravacoes: 2000, espera: 25 };
const COMANDO = comandoPraAbrir(ROOT, WIN), NOME_DO_ARQUIVO = ARQUIVO[process.platform]?.replace(/\.\w+$/, '') ?? null;
// `arquivo`: the name of the file of two clicks, or null when there is none.
const abrirDeNovo = arquivo => `${arquivo ? `Pra abrir de novo, clique duas vezes em "${arquivo}", na pasta das gravações.\nOu cole aqui:` : 'Pra abrir de novo:'}\n  ${COMANDO}`;
const SONO_MS = 30_000; // a clock that jumps this much: the computer slept
const DECIDEM = new Set(['desligado', 'tomado', 'descartado']); // the only refusals that stop a job
const SEM_REDE = /connect|network|fetch failed|socket|timed? ?out|ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|demorou mais de/i;
const FAZENDO = { PREPARAR: 'Olhando a gravação', ESCOLHAS_PRONTAS: 'Editando', REVISAR: 'Fazendo o ajuste', EXPORTAR: 'Fazendo o vídeo final', previa: 'Montando a prévia' };
const FEITO = { PREPARAR: 'Pronto. Agora escolha o estilo na Oficina.', ESCOLHAS_PRONTAS: 'Edição pronta. Agora vem a prévia.', REVISAR: 'Ajuste pronto. Agora vem a prévia.', EXPORTAR: 'Vídeo final entregue na Oficina.\n\nEsperando o próximo vídeo.', previa: 'Prévia pronta. Assista na Oficina.' };
const DO_DISCO = { ENOSPC: 'O disco do seu computador está cheio. Libere espaço e tente de novo.', EBUSY: 'Outro programa está usando um arquivo deste vídeo. Feche ele e tente de novo.' };
Object.assign(DO_DISCO, { EDQUOT: DO_DISCO.ENOSPC, EPERM: DO_DISCO.EBUSY, EACCES: DO_DISCO.EBUSY });
const textoDoErro = e => DO_DISCO[e.code] ?? e.message;
const comandoDe = t => (t.tipo === 'previa' ? 'previa' : t.comando.split(/[ :]/)[0]);
const quando = p => { try { return fs.statSync(p).mtimeMs; } catch { return null; } };
const porcento = n => `${Math.floor(Math.min(1, Math.max(0, Number(n) || 0)) * 100)}%`;
const nomeDaqui = () => os.hostname().replace(/\.(local|lan|home)$/i, '').replace(/-/g, ' ').slice(0, 60);

// The Mac is kept awake while there is a video (`segurar`), but closing the lid still stops it. On Windows it is up to her.
const ACORDADO = `Deixe o computador na tomada e com a tampa aberta${process.platform === 'darwin' ? '' : ', e não deixe ele entrar em suspensão'}.`;
function segurar() { if (process.platform !== 'darwin') return () => {}; const c = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore', argv0: 'caffeinate' }); c.on('error', () => {}); return () => c.kill(); }

// Nothing keeps an order from the Oficina from reaching an agent that has a Terminal: this is what she has to know before linking.
const EM_QUEM_CONFIAR = 'Só ligue numa Oficina que é sua, ou de alguém em quem você confia: quem controla ela pode pedir coisas pra IA deste computador.';
const AJUDA = `Este programa edita os vídeos da sua Oficina neste computador, quando ela roda em outro lugar. A gravação não sai daqui.

Pra abrir:
  ${COMANDO}
Na primeira vez ele pede o endereço da Oficina e um código, que ela mostra em Conexões, Seu computador.
${EM_QUEM_CONFIAR}`;

class Largado extends Error {} // the job is not ours any more. The message: why, for her
class Fechando extends Error {}

export class Ajudante {
  constructor({ dados, config, tela, gravacoes, arquivo = null, tempos = TEMPOS, versao = VERSAO }) {
    Object.assign(this, { dados, config, tela, tempos, gravacoes, arquivo, videos: path.join(dados, 'videos'), reg: null, sonos: 0, visto: Date.now(), avisadas: new Set() });
    this.fechando = new AbortController(); this.posse = randomUUID();
    this.conexao = new Conexao({ endereco: null, versao, posse: this.posse, tempos, avisar: s => this.avisar(s) });
  }
  arq(nome) { return path.join(this.dados, nome); }
  // What went wrong, for who helps her. Never the credential: no error here has it.
  anotar(e) { try { fs.appendFileSync(this.arq('registro.txt'), `${new Date().toISOString()} ${e?.stack ?? e}\n`, { mode: 0o600 }); } catch {} }
  baterPonto() { const agora = Date.now(); if (agora - this.visto > SONO_MS) this.sonos++; this.visto = agora; }

  // ---- the login ----
  lerLigacao() {
    let d = null; try { d = JSON.parse(lerInteiro(this.arq('computador.json')) ?? 'null'); } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
    const { endereco } = lerEndereco(d?.endereco ?? ''); if (endereco) Object.assign(this.conexao, { endereco, credencial: typeof d.credencial === 'string' ? d.credencial : null });
  }
  gravarLigacao() { const { endereco, credencial } = this.conexao; gravarInteiro(this.arq('computador.json'), JSON.stringify({ versao: 1, endereco, credencial }), 0o600, true); }
  async perguntar(texto) { const r = await this.tela.perguntar(texto, this.fechando.signal); if (r === null) throw new Fechando(`Pra ligar este computador, abra este programa numa janela do Terminal:\n  ${COMANDO}`); return r; }
  async ligar() {
    const { tela, conexao } = this, { signal } = this.fechando;
    for (;;) {
      const antes = conexao.endereco, dito = await this.perguntar(antes ? `\nEndereço da Oficina (aperte Enter pra usar ${antes}):` : '\nQual é o endereço da sua Oficina? É o que aparece no navegador quando ela está aberta.');
      const { endereco, erro } = dito || !antes ? lerEndereco(dito) : { endereco: antes }; if (erro) { tela.dizer(erro); continue; } conexao.endereco = endereco;
      const codigo = await this.perguntar(`\n${EM_QUEM_CONFIAR}\n\nAgora o código. Na Oficina, abra Conexões, Seu computador, e gere um.`); if (!codigo) continue;
      try {
        const r = await this.mostrarCodigo(codigo, signal);
        conexao.credencial = r.credencial; this.gravarLigacao(); this.mandada = null; tela.semMaisPerguntas();
        tela.dizer(`\nPronto! Este computador está ligado na Oficina com o nome "${limpo(r.nome)}".`); return;
      } catch (e) {
        signal.throwIfAborted(); if (!(e instanceof Recusa) && !(e instanceof SemOficina)) throw e;
        if (e instanceof Recusa) this.gravarLigacao(); // it is an Oficina: the address was right
        tela.dizer(`\n${this.porQueNaoLigou(e)}`); if (e.codigo === 'versao' && e.corpo.atualizar === 'computador') throw new Fechando('');
      }
    }
  }
  // The Oficina hears one guess a second, from everybody together: when it is not our turn, it waits, for up to a minute.
  async mostrarCodigo(codigo, signal) {
    for (const ate = Date.now() + 60_000; ;) {
      try { return await this.conexao.chamar('POST', 'ligar', { corpo: { codigo, nome: nomeDaqui() }, signal, serve: x => typeof x.credencial === 'string' && x.credencial.length > 20 }); }
      catch (e) { if (e.tipo !== 'calma' || Date.now() > ate) throw e; await dormir(Math.min(e.esperar || 1000, 10_000) + Math.random() * 500, signal); }
    }
  }
  porQueNaoLigou(e) {
    const { host } = new URL(this.conexao.endereco);
    if (e.codigo === 'codigo') return 'Esse código não vale: pode ter uma letra trocada, ter passado dos 10 minutos ou já ter sido usado. Confira, ou gere outro na Oficina.';
    if (e.codigo === 'versao') return this.textoDaVersao(e.corpo);
    if (e instanceof Recusa) return limpo(e.message);
    return { internet: `Não consegui falar com ${host}. Confira a internet e se o endereço está certo.`,
      fora: `${host} existe, mas a Oficina não respondeu. Ela pode estar abrindo: espere um minuto e tente de novo.`,
      cheia: 'O disco do servidor da Oficina está cheio, e ela não conseguiu guardar a ligação. Libere espaço lá e tente de novo.',
      calma: 'Tem muita gente tentando ligar um computador nessa Oficina agora. Espere uns minutos e tente de novo.',
      modo: e.oficina ? `A edição no computador está desligada na Oficina de ${host}, ou ela é uma versão antiga, que ainda não tem isso.` : `Em ${host} não achei a Oficina com a edição no computador. Confira o endereço. Se ele estiver certo, ela está com isso desligado ou é uma versão antiga.`,
      porta: `Quem respondeu em ${host} não foi a Oficina. Confira o endereço. Se ele estiver certo, o servidor ainda não deixa este computador entrar: peça ajuda a quem instalou.` }[e.tipo];
  }
  textoDaVersao({ atualizar, versao }) {
    if (atualizar === 'oficina') return `Este computador está com uma versão mais nova que a da Oficina (${limpo(versao)}). Atualize a Oficina. Esta janela pode ficar aberta.`;
    return `A Oficina está na versão ${limpo(versao)}, e este computador na ${this.conexao.versao}. ${this.reg?.fase === 'rodando' ? 'Deixe a edição de agora terminar: ela fica guardada aqui. Depois, feche' : 'Feche'} com Ctrl+C, rode o instalador da Oficina neste computador. ${abrirDeNovo(this.arquivo)}`;
  }
  // The connection changed. null: it is back.
  avisar(s) {
    const calma = `${this.reg?.fase === 'rodando' ? 'A edição continua aqui, e' : this.reg ? 'O que ficou pronto está guardado aqui, e' : 'Não precisa fazer nada:'} eu tento de novo sozinho.`;
    this.tela.dizer(!s ? 'A Oficina voltou a responder.' : { versao: () => this.textoDaVersao(s), internet: () => `Sem conexão com a Oficina. ${calma}`, fora: () => `A Oficina está fora do ar ou reiniciando. ${calma}`, calma: () => `A Oficina pediu pra esperar um pouco. ${calma}`,
      cheia: () => `O disco do servidor da Oficina está cheio. Libere espaço lá. ${calma}`,
      modo: () => `A edição no computador está desligada na Oficina, ou ela é uma versão antiga${s.oficina ? '' : ', ou mudou de endereço'}. ${calma}`,
      porta: () => `Quem está respondendo no endereço da Oficina não é ela. ${calma} Se demorar, veja se o seu Wi-Fi pede login e se a Oficina abre no navegador.` }[s.tipo]());
  }

  // ---- the recordings ----
  async vigiarPasta() {
    const { signal } = this.fechando;
    for (let voltas = 1, semPasta = false, ruins = new Set(); ; voltas++) {
      try {
        if (!this.gravacoes.garantir()) { if (!semPasta) this.tela.dizer(`\nNão achei a pasta de gravações:\n  ${this.gravacoes.pasta}\nSe ela fica em outro disco, ligue ele. Eu continuo procurando.`); semPasta = true; await dormir(this.tempos.gravacoes, signal); continue; }
        if (voltas === 1 || semPasta) this.deixarArquivo(); semPasta = false; const lista = await this.gravacoes.lista(signal), texto = JSON.stringify(lista);
        if (this.conexao.credencial && voltas >= 6 && texto !== this.mandada) {
          await this.conexao.insistir(() => this.conexao.chamar('POST', 'gravacoes', { corpo: { gravacoes: lista }, signal, serve: r => typeof r.gravacoes === 'number' }), signal); this.mandada = texto;
          const usadas = this.gravacoes.usadas(this.videos), vistas = lista.filter(g => !this.avisadas.has(g.id)), novas = vistas.filter(g => !usadas.has(g.id)), velhas = vistas.length - novas.length; for (const g of vistas) this.avisadas.add(g.id);
          if (novas.length) this.tela.dizer(novas.length === 1 ? `Gravação nova na pasta: "${limpo(novas[0].nome)}". Escolha ela na Oficina.` : `${novas.length} gravações novas na pasta. Escolha na Oficina qual editar.`);
          else if (velhas) this.tela.dizer(velhas === 1 ? '1 gravação na pasta, já usada em um vídeo.' : `${velhas} gravações na pasta, todas já usadas em vídeos.`);
        }
        for (const nome of this.gravacoes.naoAbrem()) if (!ruins.has(nome)) { ruins.add(nome); this.tela.dizer(`"${limpo(nome)}" não abre como vídeo. Se ela ainda está sendo copiada, é só esperar. Se não, copie de novo.`); }
      } catch (e) { if (signal.aborted) return; if (!(e instanceof Recusa)) this.anotar(e); } // turned off: who asks for jobs says it
      try { await dormir(this.tempos.gravacoes, signal); } catch { return; }
    }
  }

  deixarArquivo() { try { this.arquivo = deixarArquivo(this.gravacoes.pasta, { raiz: ROOT }); } catch (e) { this.anotar(e); } } // without it there is still the command

  // ---- the job on the disk ----
  lerTrabalho() {
    const arquivo = this.arq('trabalho.json'); let d; try { d = JSON.parse(lerInteiro(arquivo) ?? 'null'); } catch (e) { if (!(e instanceof SyntaxError)) throw e; d = {}; } if (!d) return null;
    if (conferirTrabalho(d.trabalho) && /^[\w-]{16,64}$/.test(d.posse) && (d.fase === 'rodando' || (d.fase === 'enviando' && d.fim))) return { trabalho: d.trabalho, posse: d.posse, fase: d.fase, fim: d.fim, guardado: true, deAntes: true };
    fs.renameSync(arquivo, `${arquivo}.estragado`); return null; // the Oficina still has the job, and gives it again
  }
  // `guardado`: true, or the error that did not let it.
  guardar(reg) {
    const { trabalho, posse, fase, fim } = reg;
    try { gravarInteiro(this.arq('trabalho.json'), JSON.stringify({ versao: 1, trabalho, posse, fase, fim }), 0o600, true); reg.guardado = true; } catch (e) { if (reg.guardado?.code !== e.code) this.anotar(e); reg.guardado = e; }
  }
  // Nothing starts before it is on the disk: closed in the middle, it would be done (and paid) again. It waits, still ours, and says why here and on the page.
  async guardarAntes(reg, signal) {
    for (;;) {
      this.guardar(reg); if (reg.guardado === true) { reg.espera = null; return; }
      if (!reg.espera) { reg.espera = `${DO_DISCO[reg.guardado.code] === DO_DISCO.ENOSPC ? 'O disco do seu computador está cheio' : 'Não consigo gravar na pasta deste programa no seu computador'}, e este vídeo não começa assim.`; this.tela.dizer(`${reg.espera} ${DO_DISCO[reg.guardado.code] === DO_DISCO.ENOSPC ? 'Libere espaço:' : `Confira a pasta ${this.dados}:`} eu tento de novo sozinho.`); }
      await dormir(this.tempos.maior, signal);
    }
  }
  // The engine changed with the program open. An edit with another one would not follow what this version asks for; a preview does not use it.
  async esperarMotor(reg, signal) {
    for (; reg.trabalho.tipo === 'edicao' && outroMotor(path.join(this.config.skillsDir, MOTOR)); await dormir(this.tempos.maior, signal)) {
      if (!reg.espera) { reg.espera = 'O motor de edição do seu computador é de outra versão. Rode o instalador da Oficina nele, e este vídeo começa sozinho.'; this.tela.dizer(`${avisoDoMotor()}\nEste vídeo espera, e começa sozinho depois.`); }
    }
    reg.espera = null;
  }
  esquecer() { fs.rmSync(this.arq('trabalho.json'), { force: true }); this.reg = null; this.conexao.posse = this.posse; }

  // ---- one job after another ----
  async trabalhar() {
    const { signal } = this.fechando;
    for (let erros = 0, dito = false; ;) {
      signal.throwIfAborted();
      try {
        this.reg ??= this.lerTrabalho();
        if (!this.conexao.credencial) { await this.ligar(); this.explicar(); dito = false; }
        if (!this.reg && !dito) this.tela.dizer('\nEsperando um vídeo pra editar.'); dito = true;
        if (!this.reg) await this.pegar(signal);
        if (this.reg) await this.fazer(this.reg);
        erros = 0;
      } catch (e) {
        signal.throwIfAborted(); if (e instanceof Fechando) throw e;
        if (e.codigo === 'desligado') { this.conexao.credencial = null; this.gravarLigacao(); this.tela.dizer(`\nEste computador foi desligado da Oficina.${this.reg ? ' O vídeo que estava aqui continua guardado, e segue de onde parou.' : ''} Pra ligar de novo, você precisa de um código novo.`); continue; }
        this.anotar(e); this.tela.dizer(DO_DISCO[e.code] ?? `Algo deu errado aqui, e eu vou tentar de novo sozinho. Se repetir, mande este arquivo pra quem te ajuda:\n  ${this.arq('registro.txt')}`);
        await dormir(Math.min(this.tempos.primeira * 5 * 2 ** erros++, 60_000), signal);
      }
    }
  }
  explicar() { this.tela.dizer(`\nPonha as suas gravações nesta pasta:\n  ${this.gravacoes.pasta}\nPra abrir a pasta, aperte Enter aqui. As gravações ficam nela: a edição usa e não mexe.${this.arquivo ? `\nPra abrir a edição outro dia, clique duas vezes em "${this.arquivo}", nessa mesma pasta.` : ''}${this.arquivo && this.arquivo !== NOME_DO_ARQUIVO ? `\nJá existe um arquivo seu chamado "${NOME_DO_ARQUIVO}" nessa pasta, então o da edição se chama "${this.arquivo}".` : ''}\n\nDeixe esta janela aberta: a edição acontece aqui. ${ACORDADO}\nPra parar, aperte Ctrl+C.`); }
  async pegar(signal) {
    const { conexao } = this, inicio = Date.now();
    const t = await conexao.insistir(() => conexao.chamar('GET', `trabalho?espera=${this.tempos.espera}`, { signal, prazo: (this.tempos.espera + 15) * 1000, serve: x => typeof x.id === 'string' }), signal);
    if (!t) { if (Date.now() - inicio < 1000) await dormir(this.tempos.primeira, signal); return; } // somebody in the middle answers at once
    if (conferirTrabalho(t)) { this.reg = { trabalho: t, posse: conexao.posse, fase: 'rodando', fim: null }; return; }
    this.anotar(new Error(`trabalho que não entendi: ${JSON.stringify(t).slice(0, 2000)}`)); await conexao.chamar('POST', `trabalhos/${encodeURIComponent(t.id)}/fim`, { corpo: { ok: false, erro: ajusteGrande(t) ? 'Esse pedido de ajuste é grande demais. Divida em partes.' : 'O seu computador não entendeu este pedido. Atualize a Oficina e o computador.' }, signal });
  }
  async fazer(reg) {
    const t = reg.trabalho, tema = limpo(t.ficha.tema) || 'Vídeo sem nome', ctrl = new AbortController(), signal = AbortSignal.any([ctrl.signal, this.fechando.signal]); let noticias = null; const soltar = segurar(), pasta = path.join(this.videos, t.ficha.id);
    this.conexao.posse = reg.posse;
    try {
      // From before: what was running may still be (the program was killed), and she may have changed her mind.
      if (reg.deAntes) { await acabarCom(t.id, pasta); reg.reler = true; } reg.deAntes = true;
      await this.andamento(reg, signal);
      this.tela.dizer(`\n${FAZENDO[comandoDe(t)]}: "${tema}"${reg.fase === 'enviando' ? ' (falta enviar)' : ''}`); reg.andando = true; noticias = this.darNoticias(reg, ctrl, signal);
      if (reg.fase === 'rodando') {
        if (reg.guardado !== true) await this.guardarAntes(reg, signal);
        await this.esperarMotor(reg, signal); reg.fim = await this.executar(reg, signal); reg.fase = 'enviando'; this.guardar(reg);
      }
      await this.entregar(reg, signal); reg.andando = false; this.tela.apagar(); this.esquecer();
      this.tela.dizer(reg.fim.ok ? FEITO[comandoDe(t)] : `Não deu certo: ${limpo(mensagemAmigavel({ message: reg.fim.erro, code: reg.fim.code }))}`);
    } catch (e) {
      const motivo = signal.aborted ? signal.reason : e; ctrl.abort(motivo);
      await acabarCom(t.id, pasta); // the next one may be of the same video, in the same folder
      if (!(motivo instanceof Largado) && !['tomado', 'descartado'].includes(motivo.codigo)) throw motivo;
      this.esquecer(); this.tela.dizer(`Parei este vídeo. ${limpo(motivo.message)}`);
    } finally { reg.andando = false; ctrl.abort(new Largado('')); await noticias; soltar(); this.tela.apagar(); }
  }

  // ---- telling how it goes ----
  corpo(reg) {
    const t = reg.trabalho;
    if (reg.fase === 'enviando') return comandoDe(t) === 'EXPORTAR' && reg.fim.ok ? { estado: { ...reg.fim.estado, etapa: 'enviando', mensagem: `Enviando o vídeo final pra Oficina${reg.enviado ? `: ${porcento(reg.enviado)}` : ''}` } } : {};
    if (t.tipo !== 'previa' && reg.espera) return { estado: { etapa: 'esperando', progresso: 0, mensagem: reg.espera } };
    if (t.tipo === 'previa') return reg.progresso == null ? {} : { progresso: reg.progresso };
    const e = this.estadoLocal(reg); return e ? { estado: e } : {};
  }
  // edit/estado.json, once this run wrote it: the one of the run before says that it is done.
  estadoLocal(reg) {
    if (reg.desde === undefined || reg.trabalho.tipo === 'previa') return null;
    const arquivo = path.join(this.videos, reg.trabalho.ficha.id, 'edit', 'estado.json'), em = quando(arquivo); if (em === null || em === reg.desde) return null;
    try { const { etapa, progresso, mensagem, erro, passo, passos } = JSON.parse(fs.readFileSync(arquivo, 'utf8')); return typeof etapa === 'string' ? { etapa, progresso, mensagem: String(mensagem ?? '').slice(0, 500), erro, passo, passos } : null; } catch { return null; } // caught in the middle of a write
  }
  async andamento(reg, signal) {
    const r = await this.conexao.insistir(() => this.conexao.chamar('POST', `trabalhos/${reg.trabalho.id}/andamento`, { corpo: this.corpo(reg), signal, serve: x => typeof x.cancelado === 'boolean' }), signal);
    if (r.cancelado) throw new Largado(typeof r.motivo === 'string' ? r.motivo : '');
  }
  async darNoticias(reg, ctrl, signal) {
    for (let dito = null, em = 0; ;) {
      try {
        const texto = JSON.stringify(this.corpo(reg)), agora = Date.now();
        if (texto !== dito || agora - em >= Math.min(reg.trabalho.renovarMs || Infinity, this.tempos.renovar) || agora < em) { await this.andamento(reg, signal); dito = texto; em = agora; }
        await dormir(this.tempos.volta, signal);
      } catch (e) {
        if (signal.aborted) return; if (e instanceof Largado || DECIDEM.has(e.codigo)) return void ctrl.abort(e);
        this.anotar(e); try { await dormir(this.tempos.volta * 5, signal); } catch { return; }
      }
    }
  }
  mostrar(reg) {
    if (reg.fase === 'enviando') { if (reg.enviado != null) this.tela.andar(`  Enviando pra Oficina: ${porcento(reg.enviado)}`); return; }
    const e = this.estadoLocal(reg), p = e ? e.progresso : reg.progresso; if (e || p != null) this.tela.andar(`  ${porcento(p)}${e?.mensagem ? `  ${limpo(e.mensagem)}` : ''}`);
  }

  // ---- doing it ----
  // → the end to send: { ok: true, … } or { ok: false, erro, code }.
  async executar(reg, signal) {
    const t = reg.trabalho, pasta = path.join(this.videos, t.ficha.id), edit = path.join(pasta, 'edit'), falha = e => { this.anotar(e); return { ok: false, erro: textoDoErro(e) }; };
    try { if (t.tipo === 'edicao') { await porGravacao({ videos: this.videos, gravacoes: this.gravacoes, trabalho: t, signal, aoCopiar: () => { reg.espera = 'Copiando a gravação'; this.tela.dizer(`  ${reg.espera}. A sua continua onde está.`); }, aoLigar: () => this.tela.dizer('  Não há espaço pra copiar a gravação, então este vídeo usa a sua. Até ele ficar pronto, não mexa nela nem salve outra por cima.') }); reg.espera = null; await this.trazer(reg, pasta, signal); } }
    catch (e) { signal.throwIfAborted(); if (e instanceof Recusa || e instanceof Largado) throw e; return falha(e); }
    try {
      const r = await this.tentar(reg, pasta, edit, falha, signal); if (r.ok && t.tipo === 'edicao') try { conferirGravacao(pasta, t.gravacao.arquivo); } catch (e) { return falha(e); } // made with two recordings: nothing of it goes up
      return r;
    } finally { try { fs.rmSync(path.join(edit, ESTILO), { force: true }); } catch (e) { this.anotar(e); } } // it came for this job
  }
  async tentar(reg, pasta, edit, falha, signal) {
    const t = reg.trabalho;
    for (let vez = 1; ; vez++) {
      // In "Editar de novo" the ones of the version before are still here, and would pass for the new ones.
      if (comandoDe(t) === 'EXPORTAR') try { for (const n of ['final.mp4', 'miniatura.jpg']) fs.rmSync(path.join(edit, n), { force: true }); } catch (e) { return falha(e); }
      this.baterPonto(); const { sonos } = this, { semInternet } = this.conexao; reg.desde = quando(path.join(edit, 'estado.json')); reg.progresso = null;
      const r = await this.rodarFilho(reg, pasta, signal); signal.throwIfAborted(); if (r?.ok) return r; this.baterPonto();
      // It may have failed because of the sleep, or of the internet, and not of the video. r null: somebody closed it.
      const dormiu = this.sonos > sonos, deNovo = !r ? vez < 3 : vez < 4 && !soOAlunoResolve({ message: r.erro }) && (dormiu || (this.conexao.semInternet > semInternet && SEM_REDE.test(r.erro)));
      if (!deNovo) return r ?? { ok: false, erro: 'A edição fechou sozinha no seu computador. Tente de novo.' };
      this.anotar(new Error(`parou, e vai de novo (${vez}): ${r?.erro ?? 'fechou'}`)); this.tela.dizer(`${dormiu ? 'O computador dormiu no meio da edição' : r ? 'A internet caiu no meio da edição' : 'A edição fechou no meio'}. Continuando.`);
      await this.andamento(reg, signal); // still wanted, and with the internet back
    }
  }
  // What the Oficina has for this job. Its list is the one of now: read from the disk, or not matching what comes, it is asked for again.
  async trazer(reg, pasta, signal) {
    const { conexao } = this, { id } = reg.trabalho;
    for (let vez = 1; ; vez++) {
      if (reg.reler) {
        const t = await conexao.insistir(async () => (await conexao.chamar('GET', 'trabalho?espera=0', { signal, serve: x => typeof x.id === 'string' })) ?? Promise.reject(new SemOficina('fora')), signal); // it is ours: "nothing" is not of the Oficina
        if (t.id !== id || !conferirTrabalho(t)) throw new Largado('Este vídeo já seguiu por outro caminho.'); reg.trabalho = t; reg.reler = false; this.guardar(reg);
      }
      try { return await baixarTudo({ pasta, bruto: reg.trabalho.gravacao.arquivo, desce: reg.trabalho.desce, baixar: (nome, parcial, tamanho) => conexao.baixar(`trabalhos/${id}/arquivos/${nome}`, parcial, tamanho, signal) }); }
      catch (e) { signal.throwIfAborted(); if (!(e instanceof ListaVelha) && e.codigo !== 'nome') throw e; if (vez > 5) throw new SemJeito('Os arquivos deste vídeo mudaram enquanto o seu computador baixava. Tente de novo.'); reg.reler = true; }
    }
  }
  // → what it answered, or null when it closed without saying anything. Stopped, only after everything it had started is gone.
  async rodarFilho(reg, pasta, signal) {
    const { id, tipo, comando, ficha } = reg.trabalho, { motor } = this.config; let fim = null, parando = null;
    const f = fork(path.join(ROOT, 'lib', FILHO), [id], { env: { ...ambienteDaEdicao(process.env, motor), [MARCA]: id }, detached: !WIN, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    const parar = () => { parando = acabarCom(id, pasta).catch(e => { this.anotar(e); f.kill('SIGKILL'); }); }; // while it is alive: on Windows it is what leads to the others
    try {
      await new Promise(ok => {
        let faltam = 2; const menos = () => { if (!--faltam) ok(); }; f.on('exit', menos); f.on('disconnect', menos); f.on('error', e => { this.anotar(e); if (!f.pid) ok(); }); // the two: a message may come after the exit
        f.on('message', m => { if (m.fim) fim = m.fim; else reg.progresso = m.progresso; });
        signal.addEventListener('abort', parar, { once: true }); if (signal.aborted) parar();
        f.send({ tipo, comando, pastaVideo: pasta, ficha: { id: ficha.id, edicao: { sessao: sessaoDe(reg.trabalho, motor) } }, config: this.config }, () => {});
      });
    } finally { signal.removeEventListener('abort', parar); }
    await parando; await acabarCom(id, pasta); return fim; // what it left in the background, also after a good end, would go on writing in this folder
  }

  // ---- delivering ----
  async entregar(reg, signal) {
    const { conexao } = this, { id } = reg.trabalho, desistir = e => { this.anotar(e); reg.fim = { ok: false, erro: e.message }; this.guardar(reg); };
    for (let vez = 1; ; vez++) {
      if (reg.fim.ok) try { await this.subir(reg, signal); } catch (e) { signal.throwIfAborted(); if (DECIDEM.has(e.codigo) || !(e instanceof Recusa || e instanceof SemJeito)) throw e; desistir(e); }
      try { await conexao.insistir(() => conexao.chamar('POST', `trabalhos/${id}/fim`, { corpo: reg.fim, signal, serve: r => r.ok === true }), signal); return; }
      catch (e) {
        signal.throwIfAborted(); if (!(e instanceof Recusa) || DECIDEM.has(e.codigo)) throw e; if (e.codigo === 'faltam' && vez < 4) continue;
        if (!reg.fim.ok) throw new Largado('A Oficina não aceitou o resultado.'); desistir(e);
      }
    }
  }
  // The small ones first. One that the Oficina does not need, and does not take, stays behind: it is not worth an edit.
  async subir(reg, signal) {
    const { conexao } = this, t = reg.trabalho, pasta = path.join(this.videos, t.ficha.id), final = praEnviar(pasta, 'final.mp4');
    if (t.aceita.includes('miniatura.jpg') && final && !praEnviar(pasta, 'miniatura.jpg')) try { await tirarMiniatura(final, path.join(pasta, 'edit', 'miniatura.jpg'), { signal }); } catch (e) { signal.throwIfAborted(); this.anotar(e); } // the Oficina takes one itself
    for (const nome of [...new Set([...t.exige, ...t.aceita])].sort((a, b) => a.endsWith('.mp4') - b.endsWith('.mp4'))) {
      const arquivo = praEnviar(pasta, nome), exigido = t.exige.includes(nome); if (!arquivo) { if (exigido) throw new SemJeito(`A edição terminou sem deixar o arquivo ${nome}. Tente de novo.`); continue; }
      try { await conexao.enviar(t.id, nome, arquivo, { signal, maiorParte: t.maiorParte, aoAndar: nome.endsWith('.mp4') ? n => { reg.enviado = n; } : undefined }); }
      catch (e) { signal.throwIfAborted(); if (exigido || DECIDEM.has(e.codigo) || !(e instanceof Recusa || e instanceof SemJeito)) throw e; this.anotar(e); }
    }
  }

  // ---- opening and closing ----
  async rodar() {
    // Here, and not where it talks to the Oficina: without internet that one is waiting.
    const ponto = setInterval(() => { this.baterPonto(); const { reg } = this; if (!reg?.andando) return; this.mostrar(reg); if (reg.fase === 'enviando' && reg.guardado !== true) this.guardar(reg); }, this.tempos.volta); // not on the disk yet: it was full
    try { this.lerLigacao(); if (this.conexao.credencial) { this.tela.semMaisPerguntas(); this.explicar(); } await Promise.all([this.trabalhar(), this.vigiarPasta()]); } finally { clearInterval(ponto); }
  }
  fechar() { this.fechando.abort(new Fechando(`Fechado. ${this.reg ? 'O vídeo continua de onde parou. ' : ''}${abrirDeNovo(this.arquivo)}`)); }
}

// Two programs in the same folder would be the same computer twice, both with the same job. The system lets go of this lock when the program ends, however it ends.
let trava = null;
async function travar(dados) {
  const { DatabaseSync } = await import('node:sqlite'); trava = new DatabaseSync(path.join(dados, 'trava.db'));
  try { trava.exec('PRAGMA locking_mode=EXCLUSIVE; PRAGMA journal_mode=MEMORY; BEGIN EXCLUSIVE'); return true; } catch (e) { if (e.errcode === 5) return false; throw e; }
}
function abrirPasta(pasta) { const [cmd, args] = WIN ? ['explorer.exe', [pasta]] : process.platform === 'darwin' ? ['open', [pasta]] : ['xdg-open', [pasta]]; spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); }

export async function abrir({ env = process.env, tempos = TEMPOS, pedidos = process.argv.slice(2) } = {}) {
  if (pedidos.some(p => ['--ajuda', '--help', '-h'].includes(p))) { console.log(AJUDA); return; }
  const dados = env.OFC_AJUDANTE_DADOS ? path.resolve(env.OFC_AJUDANTE_DADOS) : path.join(os.homedir(), '.oficina-de-conteudo-computador'), config = loadConfig(env), tela = new Tela(), { pasta, dela } = pastaDasGravacoes({ env, dados }), gravacoes = new Gravacoes(pasta, { dela });
  let arquivo = null; tela.dizer(`Oficina de Conteúdo: a edição no seu computador (versão ${VERSAO})`);
  try {
    fs.mkdirSync(path.join(dados, 'videos'), { recursive: true, mode: 0o700 }); if (gravacoes.garantir()) try { arquivo = deixarArquivo(pasta, { raiz: ROOT }); } catch {} // also when a tool is missing: she comes back by it
    if (!(await travar(dados))) { tela.dizer('Ela já está aberta em outra janela do Terminal. Continue por lá: esta aqui você pode fechar.'); return; }
    tela.dizer('Conferindo os programas que a edição usa…');
    const antes = process.env.npm_config_offline; process.env.npm_config_offline = 'true'; // npx would ask the internet for a HyperFrames that is not here
    const { ok, mensagem, aviso } = checarFerramentas({ skillsDir: config.skillsDir, maquinaDir: config.maquinaDir, claude: config.claude, agente: agenteDaChecagem(config) });
    if (antes === undefined) delete process.env.npm_config_offline; else process.env.npm_config_offline = antes;
    if (!ok || aviso) { tela.dizer(`${mensagem ?? aviso}\n${abrirDeNovo(arquivo)}`); return; }
  } catch (e) { tela.dizer(`Não consegui usar a pasta ${dados}. ${textoDoErro(e)}`); return; }
  const ajudante = new Ajudante({ dados, config, tela, gravacoes, arquivo, tempos }); let pediu = 0;
  // Ctrl+C reaches it twice when npm is in between. Asked again later, it leaves at once: lib/ajudante-filho.mjs stops the edit.
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { if (!pediu) { pediu = Date.now(); ajudante.fechar(); } else if (Date.now() - pediu > 1000) process.exit(0); });
  tela.aoEnter = () => { if (process.stdout.isTTY) abrirPasta(pasta); }; tela.abrir();
  try { await ajudante.rodar(); } catch (e) { tela.fechar(); if (!(e instanceof Fechando)) ajudante.anotar(e); const texto = e instanceof Fechando ? e.message : `Não consegui continuar. ${textoDoErro(e)}`; if (texto) tela.dizer(texto); }
  process.exit(0);
}
