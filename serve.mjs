// Oficina de Conteúdo — local server. npm start → http://localhost:4540
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream';
import { pipeline as pipelineP } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { loadConfig, ROOT } from './config.mjs';
import { carregarSalas, salasInativas } from './lib/salas.mjs';
import { resumoDasSalas } from './lib/resumo.mjs';
import { FichasStore } from './lib/fichas-store.mjs';
import { CaixaDeEntrada, EXTENSOES_VIDEO } from './lib/caixa-de-entrada.mjs';
import { BATIDA_MS, Orquestrador } from './lib/orquestrador.mjs';
import { arqPrevia, fazerPrevia, previaEm } from './lib/previa.mjs';
import { numerosDaEdicao } from './lib/estimativa.mjs';
import { PaineisMaquina } from './lib/painel-maquina.mjs';
import { checarFerramentas, semAEdicao } from './lib/checagem.mjs';
import { SO_CLAUDE } from './lib/motores.mjs';
import { agenteDaChecagem } from './lib/agente-runner.mjs';
import { criarFicha, aplicar, ehCarrossel, jaNoYoutube, lerData, nomeDoServico, outraConta, podeCancelar, presoDeVez, semConfirmacao, semServico, servicoDe, servicosDaFicha, siteDoServico, jaSaiu, jaEditado, salaDaEtapa, porQueNaoVira } from './lib/ficha.mjs';
import { conferirLimites, conferirMidia, legendaDoPost } from './lib/publicar.mjs';
import { lerCerebro, salvarPerfil } from './lib/cerebro.mjs';
import { perfilParaFormulario } from './lib/perfil.mjs';
import { lerInicio } from './lib/inicio.mjs';
import { BancoDeIdeias } from './lib/banco-de-ideias.mjs';
import { Pesquisador } from './lib/pesquisador.mjs';
import { criarRotasIdeias } from './lib/rotas-ideias.mjs';
import { BancoDeEstilos } from './lib/banco-de-estilos.mjs';
import { Estilista, SEM_APRENDER } from './lib/estilista.mjs';
import { criarRotasEstilos } from './lib/rotas-estilos.mjs';
import { Estrategista } from './lib/estrategista.mjs';
import { criarRotasEstrategia } from './lib/rotas-estrategia.mjs';
import { Galeria } from './lib/galeria-de-estilos.mjs';
import { Marca } from './lib/marca.mjs';
import { Fotos } from './lib/fotos.mjs';
import { BancoDeEstilosDeCarrossel } from './lib/banco-de-estilos-de-carrossel.mjs';
import { Desenhista } from './lib/desenhista.mjs';
import { criarRotasDeEstilosDeCarrossel } from './lib/rotas-estilos-de-carrossel.mjs';
import { Carrosseis } from './lib/carrosseis.mjs';
import { temMaterial } from './lib/material-do-video.mjs';
import { criarRotasCarrossel } from './lib/rotas-carrossel.mjs';
import { comOpcoes, opcoesDaPostagem } from './lib/postagem.mjs';
import { Miniaturas, enviarVideo } from './lib/video.mjs';
import { Computador, esperarOModo } from './lib/computador.mjs';
import { criarRotasComputador, ehDoPrograma, GRAVACAO_FICA_LA, SEM_SENHA } from './lib/rotas-computador.mjs';
import { estadoConexoes, conectar, desconectar, esquecerApify, nomeNoZernio, redesPreferidas, salvarRedes, SERVICOS } from './lib/conexoes.mjs';
import { criarPostForMe } from './lib/postforme.mjs';
import { ErroDoServico } from './lib/erro-do-servico.mjs';
import { clienteDaFicha, clienteDe, deOutraConta, servicoAtivo } from './lib/servicos.mjs';
import { acessoDoZernio, loginEmAndamento } from './lib/zernio-login.mjs';
import { criarRotasZernio } from './lib/rotas-zernio.mjs';
import { criarRelogio } from './lib/relogio.mjs';
import { acertarData, postsQueEsperam, remarcar } from './lib/remarcar.mjs';
import { AINDA_GUARDA, cancelarAgendamento, conferirDesistencia, conferirOutroServico, SAI_DUAS_VEZES, voltarSemConfirmacao } from './lib/envios.mjs';
import { ajustarPronto, gravarTambem, refazerVideo } from './lib/nova-versao.mjs';
import { registrarAprendizado } from './lib/aprendizados.mjs';
import { escreverResumo, ultimoResumo, semanasComResumo, resumoDa } from './lib/resumo-da-semana.mjs';
import { lerEstado, rodarEdicao } from './lib/runner-edicao.mjs';
import { guardarUltimas } from './lib/mesmas-escolhas.mjs';
import { travar } from './lib/trava.mjs';

// What the page may ask for. The system events (`publicou`, `ler-numeros`, `cancelou-agendamento`, `remarcou`, `sumiu`, `cancelando`, `desistiu-de-cancelar`, `varreu`, `conferiu-tardios`, `viu-paradas`, `achou-sem-marca`) are NOT here:
// only the clock and the routes that talk to the service of the post send them. Cancelling is the route POST /api/videos/:id/cancelar, and the day of
// a content (`mudou-data`) is POST /api/videos/:id/data, which knows when the service has to hear it first.
const EVENTOS_DO_DONO = new Set(['aprovou', 'revisar', 'tentar-de-novo', 'postado', 'desfazer-postado', 'nao-postei', 'publicou-no-tiktok', 'ja-saiu', 'publicar-mesmo-assim', 'pular', 'escolheu-referencia', 'republicar', 'postar-na-mao', 'voltar-pra-aprovacao', 'cancelou-edicao', 'voltar-pra-edicao',
  'escolheu-legenda', 'recusou-legenda', 'recuperou-legenda', 'decidiu-aprendizado', 'recusou-carrossel', 'trocou-angulo', 'mais-angulos', 'desistiu-dos-angulos']);
// How each connection checks a key before saving it.
const TESTAR_CHAVE = { postForMe: chave => criarPostForMe({ chave }).testar() };
// The post is of a service that is not connected, and another one may be on: which one to turn on again.
const semLigacao = (servico, ativo) => (ativo && ativo !== servico ? `Este post foi agendado pelo ${nomeDoServico({ servico })}. Ligue o ${nomeDoServico({ servico })} de novo em Conexões pra mexer nele por aqui, ou entre em ${siteDoServico({ servico })}.` : servico === 'zernio' ? 'Entre no Zernio primeiro.' : 'Conecte o Post for Me primeiro.');
const AINDA_PODE_SAIR = 'Esse post ainda pode sair sozinho. Espere mais um pouco.';
// A call to the service that hangs must not hold a page request forever (the client reads a timeout as "no connection").
const TEMPO_CHAMADA_MS = 30_000, TEMPO_DE_DEIXAR_MS = 10_000; // the second: she is waiting to close a window, and the clock goes on with it
// No other site puts a page of the Oficina inside its own, to have her click there without knowing. What the Oficina itself has in a frame (the panel of the
// Edição, src/acoes.js) is not in this: it only says who may hold this page.
const SEM_QUADRO = { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" };
// The page of the way back from Zernio: its address has the code of the login, so it runs nothing, fits in no other page and is told to nobody.
const PAGINA_DA_VOLTA = { ...SEM_QUADRO, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" };
const MAIOR_IMAGEM = 20 * 1024 * 1024; // each kind of file has its own limit; this one only stops the absurd before it fills the disk
const versao = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

// `agora`: the date the strategy of the month goes by.
// relogio: `false` = the clock never starts (tests); an object = options for criarRelogio (interval, clock, client...).
export function criarServidor({ config = loadConfig(), salas = carregarSalas(), checagem = null, runners, painelScript = null, intervaloCaixa = 2000, relogio: relogioOpcoes, agora } = {}) {
  const store = new FichasStore(config.dados); store.garantirPastas();
  const conferir = checagem || (() => checarFerramentas({ skillsDir: config.skillsDir, maquinaDir: config.maquinaDir, claude: config.claude, agente: agenteDaChecagem(config) })), checar = () => (!config.edicaoNoComputador ? conferir() : config.motor === 'claude' ? semAEdicao(conferir()) : { ok: false, mensagem: SO_CLAUDE, itens: [{ nome: 'Claude Code', ok: false, comoInstalar: SO_CLAUDE }] });
  let ultimaChecagem = { ok: true, mensagem: null, itens: [], conferindo: true };
  // A reading postponed because the service refused the key raises the "reconnect" notice (the relógio clears it after a good lap).
  const banco = new BancoDeIdeias(config.dados);
  // Editing on the student's computer: there goes each video whose recording is there. One from before that, with the recording here, goes on here.
  const computador = config.edicaoNoComputador ? new Computador({ dados: config.dados, versao, maquinaDir: config.maquinaDir }) : null;
  const ondeEsta = (tipo, daqui) => a => {
    if (!a.ficha.brutoNoComputador) return daqui(a); if (!computador) return esperarOModo(a);
    return computador.pedir({ fichaId: a.ficha.id, tipo, comando: a.comando, sessao: a.ficha.edicao?.sessao ?? null, pastaVideo: a.pastaVideo, signal: a.signal, aoAndar: a.aoAndar, aoEsperar: a.aoEsperar });
  };
  const orquestrador = new Orquestrador({ store, config, cerebroDir: store.cerebroDir, runners: { ...runners, edicao: ondeEsta('edicao', runners?.edicao || rodarEdicao), previa: ondeEsta('previa', runners?.previa || fazerPrevia) }, modelos: () => banco.modelos(), aoAdiar: (motivo, servico) => { if (motivo === 'CHAVE') relogio.sinalizarChaveRecusada(servico); } });
  // The idea bank works on the queues of the Pesquisa and the Roteiro, side by side with the videos.
  const pesquisador = new Pesquisador({ banco, store, config, cerebroDir: store.cerebroDir, limites: orquestrador.limites, runners: runners?.bancoDeIdeias, pular: salasInativas(salas), aoCriarFicha: () => orquestrador.acordar() });
  const rotasIdeias = criarRotasIdeias({ pesquisador, banco, config });
  // Saved editing styles: a reference is studied on the queue of the Edição.
  const estilos = new BancoDeEstilos(config.dados);
  const estilista = new Estilista({ banco: estilos, store, config, limite: orquestrador.limites.edicao, runners: runners?.estilos });
  // The boss: the strategy of the month, in a queue of its own.
  const estrategista = new Estrategista({ cerebroDir: store.cerebroDir, dados: config.dados, config, store, runner: runners?.estrategia, agora }), rotasEstrategia = criarRotasEstrategia({ estrategista, cerebroDir: store.cerebroDir });
  // Carousels: the brand, the photos, the styles (drawn on the same queue that assembles the slides) and the slides of each one.
  const marca = new Marca(config.dados), fotos = new Fotos({ dados: config.dados, config });
  const desenhista = new Desenhista({ banco: new BancoDeEstilosDeCarrossel(config.dados), marca, fotos, cerebroDir: store.cerebroDir, config, limite: orquestrador.limites.carrossel, runners: { edicao: runners?.estiloDeCarrossel, renderizar: runners?.renderizar }, aoAprovar: () => orquestrador.acordar() });
  const carrosseis = new Carrosseis({ store, desenhista, fotos, marca, cerebroDir: store.cerebroDir, renderizar: runners?.renderizar });
  pesquisador.fazerCarrossel = pedido => carrosseis.novo(pedido);
  orquestrador.ligarCarrosseis({ carrosseis, desenhista, fotos, marca });
  const rotasDeEstilosDeCarrossel = criarRotasDeEstilosDeCarrossel({ desenhista, marca, fotos }), rotasCarrossel = criarRotasCarrossel({ store, orquestrador, carrosseis, exportadoEm: id => exportadoEm(id), pular: salasInativas(salas) });
  // What the page needs to know of a carousel at every lap. One broken folder must not take the whole page down.
  const doCarrossel = f => {
    if (!ehCarrossel(f)) return {};
    try {
      const c = carrosseis.ler(f.id), capa = c?.slides[0] && carrosseis.imagem(f.id, c.slides[0].id);
      return { capa: capa ? c.slides[0].id : null, capaEm: capa?.digital || null, imagens: f.etapa === 'aprovacao-pacote' ? { pendente: carrosseis.pendente(f.id, c), erro: carrosseis.erroDasImagens(f.id) } : null };
    } catch (e) { console.error(`carrossel ${f.id}:`, e.message); return { capa: null, capaEm: null, imagens: null }; }
  };
  // The service that this content needs and that does not answer for it (not connected, or with the login refused), or null.
  const praReligar = () => { const ligados = estadoConexoes(config.dados), avisos = relogio.avisos(); return f => servicosDaFicha(f).find(s => !ligados[s] || avisos[s] === 'reconectar') ?? null; };
  const miniaturas = new Miniaturas();
  const mp4Final = id => path.join(store.pasta(id), 'edit', 'final.mp4');
  // When the video of this ficha was exported (null: there is none yet). The page uses it to ask for the right version of the picture.
  const refazendo = new Set(); // videos whose recording is being copied to a new version
  const exportadoEm = id => { try { return Math.round(fs.statSync(mp4Final(id)).mtimeMs); } catch { return null; } };
  // The onboarding is done when today's questions are answered AND the content folders exist (closing in between continues from the folders).
  const inicio = cerebro => ({ onboarding: cerebro.completo && banco.pastas().length > 0, ...lerInicio(config.dados) });
  // The weekly summary runs on the Análise room's queue (one Claude at a time there), with the signal of the clock lap that asked for it.
  let resumoEmAndamento = null;
  const resumir = (semana, signal) => {
    const p = orquestrador.limites.analise.run(() => escreverResumo({ cerebroDir: store.cerebroDir, fichas: store.listar(), semana, config, signal }), signal);
    resumoEmAndamento = p.catch(() => {}); // fechar() waits for the Claude child of the summary too
    return p;
  };
  const relogio = criarRelogio({ store, orquestrador, config, cerebroDir: store.cerebroDir, resumir, ...(relogioOpcoes || {}) });
  orquestrador.aoSobrarEnvio = id => relogio.varrer(id);
  const caixa = new CaixaDeEntrada({ store, pular: salasInativas(salas), aoCriar: () => orquestrador.acordar() });
  const paineis = new PaineisMaquina({ skillsDir: config.skillsDir, script: painelScript });
  // The styles of the finished videos, the saved ones and the last choice, in one gallery.
  const galeria = new Galeria({ store, banco: estilos, estilista, config, exportadoEm });
  const rotasEstilos = criarRotasEstilos({ estilista, galeria, store, seguir: (id, estilo) => orquestrador.evento(id, { tipo: 'escolhas-prontas', estilo }),
    ocupado: id => (orquestrador.ocupado(id) ? 'A Edição ainda está trabalhando neste vídeo. Espere terminar.' : paineis.abertos.has(id) ? 'Você abriu a escolha do zero neste vídeo. Termine ou feche ela primeiro.' : null) });
  const rotasComputador = computador && criarRotasComputador({ computador, store, orquestrador, pular: salasInativas(salas), fecharPainel: id => paineis.fechar(id) });
  // Trabalho em segundo plano só começa em iniciar(), depois que a porta foi aberta (uma segunda instância não pode retomar nada)
  let batida = null;
  const iniciar = () => {
    try { esquecerApify(config.dados); } catch (e) { console.error('Não consegui apagar a chave antiga do Apify:', e.message); } // tried again the next time it opens
    // Zernio forgets a login that goes 30 days without being renewed: opening the Oficina is enough to keep it.
    if (estadoConexoes(config.dados).zernio) acessoDoZernio(config.dados)().catch(e => console.error('Login do Zernio:', e.message));
    ultimaChecagem = checar();
    batida = setInterval(() => orquestrador.bater(), BATIDA_MS); batida.unref();
    if (computador) computador.iniciar(); else if (intervaloCaixa) caixa.iniciar(intervaloCaixa); // no recording comes in here with the editing there
    if (relogioOpcoes !== false) relogio.iniciar(); // before the sendings go on: what may have arrived late at the service is looked for first
    orquestrador.retomar();
    pesquisador.retomar();
    estilista.retomar();
    desenhista.retomar();
    estrategista.retomar();
    fotos.acordar();
  };

  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const LIMITE_CORPO = 50e6; // no field has a limit of its own: this is only so that a runaway request does not fill the memory
  const corpo = req => new Promise((ok, falha) => {
    let b = '', estourou = false; req.setEncoding('utf8'); // a piece may end in the middle of a letter
    req.on('data', d => { if (estourou) return; b += d; if (b.length > LIMITE_CORPO) { estourou = true; b = ''; } });
    req.on('error', falha);
    req.on('end', () => {
      if (estourou) return falha(Object.assign(new Error('Corpo grande demais.'), { status: 413 }));
      let v; try { v = b ? JSON.parse(b) : {}; } catch { return falha(Object.assign(new Error('Corpo da requisição inválido.'), { status: 400 })); }
      if (v === null || typeof v !== 'object' || Array.isArray(v)) return falha(Object.assign(new Error('Corpo da requisição inválido.'), { status: 400 }));
      ok(v);
    });
  });
  const enviar = (res, arq, cabecalhos) => {
    const stream = fs.createReadStream(arq);
    stream.on('error', e => { if (e.code === 'ERR_STREAM_PREMATURE_CLOSE') return; console.error(e.message); if (!res.headersSent) json(res, 500, { erro: 'Não consegui ler o arquivo: ' + e.message }); else res.destroy(); });
    stream.once('open', () => {
      if (res.destroyed) return void stream.destroy(); // the page left before the file opened: writing now would take the server down
      res.writeHead(200, cabecalhos);
      // Premature close: the page gave up on the file.
      pipeline(stream, res, err => { if (err) { if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(err.message); if (!res.writableEnded) res.destroy(); } });
    });
  };
  const nomeSeguro = bruto => {
    const nome = path.basename(bruto).replace(/[<>:"|?*\x00-\x1f]/g, '').replace(/^\.+/, '').replace(/[. ]+$/, '');
    const ext = path.extname(nome); const base = nome.slice(0, nome.length - ext.length).replace(/[. ]+$/, '');
    return base ? base.slice(0, 120) + ext : '';
  };
  // Recebe o corpo da requisição num arquivo .parcial-* dentro de `pasta`. Devolve o caminho, ou null se o envio caiu.
  const receber = async (req, res, pasta, nome, oQue = 'do vídeo') => {
    const parcial = path.join(pasta, `.parcial-${randomBytes(4).toString('hex')}-${nome}`);
    const w = fs.createWriteStream(parcial);
    try { await pipelineP(req, w); return parcial; }
    catch (e) {
      w.destroy(); fs.rmSync(parcial, { force: true });
      console.error('upload interrompido:', e.message);
      if (!res.writableEnded && !res.destroyed) json(res, 500, { erro: `O envio ${oQue} foi interrompido. Tente de novo.` });
      return null;
    }
  };
  // With the editing on her computer a recording never comes in: refused before reading any of it, and the connection ends here, instead of swallowing it all.
  const naoSobe = res => { res.setHeader('connection', 'close'); json(res, 409, { codigo: 'no-computador', erro: GRAVACAO_FICA_LA }); };
  const nomeDoVideo = (req, res) => {
    let nomeBruto; try { nomeBruto = decodeURIComponent(req.headers['x-nome-arquivo'] || ''); } catch { json(res, 400, { erro: 'Nome de arquivo inválido.' }); return null; }
    const nome = nomeSeguro(nomeBruto);
    if (!nome) { json(res, 400, { erro: 'Nome de arquivo inválido.' }); return null; }
    if (!EXTENSOES_VIDEO.includes(path.extname(nome).toLowerCase())) { json(res, 400, { erro: 'Esse arquivo não é um vídeo. Use MP4, MOV, MKV, WEBM ou M4V.' }); return null; }
    return nome;
  };
  // Photos, logo and font: the kind is checked by the content, in lib/fotos.mjs and lib/marca.mjs.
  const receberImagem = (req, res) => async pasta => {
    if (Number(req.headers['content-length']) > MAIOR_IMAGEM) { req.resume(); throw Object.assign(new Error('Esse arquivo é grande demais.'), { status: 400 }); }
    let nome = ''; try { nome = nomeSeguro(decodeURIComponent(req.headers['x-nome-arquivo'] || '')); } catch {}
    const arquivo = await receber(req, res, pasta, 'envio', 'do arquivo'); return arquivo && { arquivo, nome };
  };
  const rotasZernio = criarRotasZernio({ dados: config.dados, store, porta: () => server.address().port, aoEntrar: () => relogio.entrouDeNovo('zernio') });
  // Só a porta em que este servidor está escutando (outro serviço local não pode se passar por ele).
  const hostOk = req => {
    const porta = server.address()?.port;
    return !!porta && [`127.0.0.1:${porta}`, `localhost:${porta}`].includes(req.headers.host || '');
  };

  // The routes that may answer with a file. `v`: the version the page asked for; only then the browser may keep it.
  const responder = (res, r, v) => {
    if (res.headersSent || res.destroyed) return; // the sending dropped and the answer is already gone
    if (r.dados) { res.writeHead(200, { 'content-type': r.tipo, 'content-length': r.dados.length, 'content-disposition': `attachment; filename="${r.nome}"`, 'cache-control': 'no-store' }); return res.end(r.dados); }
    if (!r.arquivo) return json(res, r.status, r.corpo);
    if (v && r.digital && v !== r.digital) return json(res, 404, { erro: 'Essa imagem já mudou.' });
    return enviar(res, r.arquivo, { 'content-type': r.tipo, 'cache-control': v ? 'private, max-age=604800' : 'no-store', 'x-content-type-options': 'nosniff' });
  };

  const server = http.createServer(async (req, res) => {
    try {
      if (!hostOk(req)) return json(res, 403, { erro: 'Acesso só por este computador.' });
      if ((req.method === 'POST' || req.method === 'DELETE') && req.headers['x-oficina'] !== '1') return json(res, 403, { erro: 'Requisição recusada.' });
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.headers[SEM_SENHA] && !ehDoPrograma(req.method, url.pathname)) return json(res, 403, { erro: 'Requisição recusada.' });
      if (rotasComputador && await rotasComputador(req, res, url, { corpo, json })) return;
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/oficina.html')) {
        const pagina = path.join(ROOT, 'dist', 'oficina.html');
        if (!fs.existsSync(pagina)) return json(res, 500, { erro: 'Página não construída. Rode: npm run build' });
        // Already in the mode that was chosen: the page is never drawn in the other one first. `no-store`: nor by the "back" of the browser.
        const html = fs.readFileSync(pagina, 'utf8'), claro = lerInicio(config.dados).tema === 'claro';
        res.writeHead(200, { ...SEM_QUADRO, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(claro ? html.replace('<body class="', '<body class="claro ') : html);
      }
      if (req.method === 'GET' && url.pathname === '/api/estado') {
        // Never saved: how the wait of this video is, for the student's computer (`fila`: it is on, with something else) and whether she can already decide, without the preview.
        const espera = f => { const s = orquestrador.naFila(f.id) ? 'fila' : computador ? computador.situacao(f.id) : orquestrador.semComputador.has(f.id) && 'modo'; return { ...f, ...(s && (s === 'fila' ? { naFila: true } : { esperandoComputador: true })), ...(s === 'modo' && { modoDesligado: true }), ...(orquestrador.previaParada(f.id) && { previaParada: true }) }; };
        const fichas = store.listar().map(espera), cerebro = lerCerebro(store.cerebroDir), ideias = pesquisador.resumo(), religar = praReligar(), deOutra = deOutraConta(config.dados), dosEstilos = estilista.resumo(), deCarrossel = desenhista.resumo(), estilosDeCarrossel = desenhista.banco.ler().estilos.filter(e => e.rascunho?.estado !== 'juntando'), semanas = semanasComResumo(store.cerebroDir);
        ideias.trabalhos.edicao = deCarrossel.trabalho ? 'Desenhando o seu estilo de carrossel' : dosEstilos.trabalho;
        // notaEdicao: o recado da Edição pro dono (ex.: "a gravação não segue o roteiro"), mostrado enquanto ele assiste.
        const videos = fichas.map(f => [f, exportadoEm(f.id)]).map(([f, em]) => ({ ...f, andamento: orquestrador.andamento(f.id), tempo: orquestrador.tempo(f.id), primeiraMedida: orquestrador.primeiraMedida(f.id), painelUrl: paineis.aberto(f.id), trabalhando: orquestrador.ocupado(f.id), exportadoEm: em, religar: religar(f), deOutraConta: deOutra(f), estiloSalvo: estilos.doVideo(f.id)?.id || null, ...doCarrossel(f), podeVirarCarrossel: !porQueNaoVira(f, em) && temMaterial({ pastaVideo: store.pasta(f.id), ficha: f }),
          previaEm: f.etapa === 'aprovacao-video' ? previaEm(store.pasta(f.id)) : null,
          notaEdicao: f.etapa === 'aprovacao-video' ? (lerEstado(store.pasta(f.id))?.mensagem || null) : null }));
        galeria.ver(videos);
        const medidas = orquestrador.cronometro.amostras('edicao');
        const edicao = { ...numerosDaEdicao({ fichas, amostras: medidas, agora: Date.now() }), naFila: fichas.filter(f => f.naFila && !ehCarrossel(f) && salaDaEtapa(f.etapa) === 'edicao').length, medidas: medidas.length };
        return json(res, 200, { versao, edicao, salas: resumoDasSalas(salas, fichas.map(f => (orquestrador.previas.has(f.id) ? { ...f, etapa: 'editando' } : f)), ultimaChecagem, { resumos: semanas.length, ideias }), videos, checagem: ultimaChecagem,
          cerebro: { preenchido: cerebro.preenchido, completo: cerebro.completo }, inicio: inicio(cerebro),
          ideias: { rev: pesquisador.rev, novas: ideias.novas, erros: ideias.pedidosComErro, ideiasComErro: ideias.ideiasComErro }, estilos: { rev: estilista.rev, total: dosEstilos.total, comErro: dosEstilos.comErro }, galeria: { rev: galeria.rev },
          estilosDeCarrossel: { rev: desenhista.rev, total: estilosDeCarrossel.length, aprovados: estilosDeCarrossel.filter(e => e.versao).length, desenhando: deCarrossel.desenhando, praVer: deCarrossel.novas, comErro: deCarrossel.comErro }, fotos: { rev: fotos.rev }, estrategia: estrategista.resumo(), conexoes: estadoConexoes(config.dados), servicoAtivo: servicoAtivo(config.dados), contaDoZernio: nomeNoZernio(config.dados), loginDoZernio: loginEmAndamento(config.dados),
          avisos: relogio.avisos(), resumo: ultimoResumo(store.cerebroDir)?.semana || null, semanas, ...(computador && { computador: computador.estado(fichas) }) });
      }
      // The networks connected to a service (and the ones ticked last time): of the one new posts go through or, in the older address, of Post for Me. Their ids only
      // exist in that service, so its name, and whose account it is (`deQuem`, that says nothing by itself), go back with the approval. The key never leaves the server.
      if (req.method === 'GET' && ['/api/redes', '/api/postforme/contas'].includes(url.pathname)) {
        const servico = url.pathname === '/api/redes' ? servicoAtivo(config.dados) : 'postForMe', cliente = servico && clienteDe(config.dados, servico);
        if (!cliente) return json(res, 400, { erro: servico ? semLigacao(servico) : 'Ligue o Zernio ou o Post for Me primeiro.' });
        try { return json(res, 200, { servico, deQuem: cliente.impressao, contas: await cliente.contas(AbortSignal.timeout(TEMPO_CHAMADA_MS)), redes: redesPreferidas(config.dados, servico) }); }
        catch (e) { if (servico === 'zernio' && e.code === 'CHAVE' && e.motivo !== 'outra_conta') relogio.sinalizarChaveRecusada(servico); return json(res, 502, { erro: e.message }); }
      }
      const ms = url.pathname.match(/^\/api\/resumos\/(\d{4}-\d{2}-\d{2})$/);
      if (req.method === 'GET' && ms) { const r = resumoDa(store.cerebroDir, ms[1]); return r ? json(res, 200, r) : json(res, 404, { erro: 'Não achei o resumo dessa semana.' }); }
      if (req.method === 'POST' && url.pathname === '/api/conexoes') {
        let dados; try { dados = await corpo(req); } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
        if (!SERVICOS.includes(dados?.servico)) return json(res, 400, { erro: 'Essa conexão eu não conheço.' });
        try { return json(res, 200, { conexoes: await conectar(config.dados, dados.servico, dados.chave, { testar: TESTAR_CHAVE[dados.servico] }) }); }
        catch (e) { return json(res, 400, { erro: e.message }); }
      }
      const mc = url.pathname.match(/^\/api\/conexoes\/([^/]+)$/);
      if (req.method === 'DELETE' && mc) {
        if (!SERVICOS.includes(mc[1])) return json(res, 400, { erro: 'Essa conexão eu não conheço.' });
        return json(res, 200, { conexoes: desconectar(config.dados, mc[1]) });
      }
      if (req.method === 'POST' && url.pathname === '/api/checagem') { ultimaChecagem = checar(); return json(res, 200, ultimaChecagem); }
      if (req.method === 'POST' && url.pathname === '/api/upload') {
        if (computador) return naoSobe(res);
        const nome = nomeDoVideo(req, res); if (!nome) return;
        const parcial = await receber(req, res, store.caixaDir, nome); if (!parcial) return;
        let destino = path.join(store.caixaDir, nome), n = 2;
        while (fs.existsSync(destino)) destino = path.join(store.caixaDir, `${path.parse(nome).name}-${n++}${path.extname(nome)}`);
        fs.renameSync(parcial, destino);
        let dataPlanejada = null; try { dataPlanejada = lerData(req.headers['x-data-planejada'] ?? null); } catch {} // the recording is worth more than its day
        caixa.varrer({ confiar: path.basename(destino), dataPlanejada }); // só este arquivo dispensa a espera de tamanho estável
        return json(res, 200, { ok: true });
      }
      if (url.pathname === '/api/cerebro') {
        if (req.method === 'GET') { const { perfil, texto, completo } = lerCerebro(store.cerebroDir); return json(res, 200, { perfil: perfilParaFormulario(perfil), texto, completo }); }
        if (req.method !== 'POST') return json(res, 405, { erro: 'Método não permitido.' });
        let dados; try { dados = await corpo(req); } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
        try { return json(res, 200, { perfil: salvarPerfil(store.cerebroDir, dados) }); }
        catch (e) { return json(res, 400, { erro: e.message }); }
      }
      if (req.method === 'POST' && url.pathname === '/api/ideia') {
        let dados; try { dados = await corpo(req); } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
        const tema = typeof dados.tema === 'string' ? dados.tema.replace(/\s+/g, ' ').trim() : '';
        if (!tema) return json(res, 400, { erro: 'Escreva a ideia do vídeo.' });
        let dataPlanejada; try { dataPlanejada = lerData(dados.dataPlanejada ?? null); } catch (e) { return json(res, 400, { erro: e.message }); }
        const id = store.novoIdDeTexto(tema);
        fs.mkdirSync(store.pasta(id), { recursive: true });
        const pular = [...salasInativas(salas), ...(dados.pularPesquisa === true ? ['pesquisa'] : [])];
        const ficha = store.salvar(criarFicha({ id, porta: 'ideia', tema, pular, dataPlanejada }));
        orquestrador.acordar();
        return json(res, 200, ficha);
      }
      // A reference video sent as a file (the link goes by lib/rotas-estilos.mjs).
      if (req.method === 'POST' && url.pathname === '/api/estilos/arquivo') {
        if (computador) return json(res, 409, { erro: SEM_APRENDER });
        const nome = nomeDoVideo(req, res); if (!nome) return;
        fs.mkdirSync(estilos.dir, { recursive: true });
        const parcial = await receber(req, res, estilos.dir, nome); if (!parcial) return;
        try { return json(res, 200, estilista.aprenderDoArquivo({ arquivo: parcial, extensao: path.extname(nome).toLowerCase(), nome: '' })); }
        catch (e) { fs.rmSync(parcial, { force: true }); return json(res, 500, { erro: e.message }); }
      }
      const me = url.pathname.match(/^\/api\/estilos\/([a-z0-9-]+)\/miniatura\.jpg$/);
      if (me && req.method === 'GET') {
        const arq = estilos.idValido(me[1]) && path.join(estilos.pasta(me[1]), 'miniatura.jpg');
        return arq && fs.existsSync(arq) ? enviar(res, arq, { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=604800' }) : json(res, 404, { erro: 'Esse estilo não tem imagem.' });
      }
      const m = url.pathname.match(/^\/api\/videos\/([^/]+)\/(fechar-painel|painel|evento|previa|previa\.mp4|bruto|cancelar|deixar-agendado|nao-saiu|data|salvar-estilo|editar-de-novo|gravar-tambem|final\.mp4|assistir\.mp4|miniatura\.jpg)$/);
      if (m) {
        let id; try { id = decodeURIComponent(m[1]); } catch { return json(res, 404, { erro: 'Vídeo não encontrado.' }); }
        const ficha = store.idValido(id) ? store.carregar(id) : null;
        if (!ficha) return json(res, 404, { erro: 'Vídeo não encontrado.' });
        const pasta = store.pasta(id);
        if (m[2] === 'final.mp4') {
          if (req.method !== 'GET') return json(res, 405, { erro: 'Método não permitido.' });
          const arq = path.join(pasta, 'edit', 'final.mp4');
          if (!fs.existsSync(arq)) return json(res, 404, { erro: 'O MP4 ainda não foi exportado.' });
          return enviar(res, arq, { 'content-type': 'video/mp4', 'x-content-type-options': 'nosniff', 'content-disposition': `attachment; filename="${id}.mp4"` });
        }
        // The same video, to watch on the page (final.mp4 is the download).
        if (m[2] === 'assistir.mp4' || m[2] === 'miniatura.jpg') {
          if (req.method !== 'GET') return json(res, 405, { erro: 'Método não permitido.' });
          if (exportadoEm(id) === null) {
            // The student may have deleted the MP4: the picture taken while it was there still shows how the video looked.
            const antiga = path.join(pasta, 'edit', 'miniatura.jpg');
            if (m[2] === 'miniatura.jpg' && fs.existsSync(antiga)) return enviar(res, antiga, { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=604800' });
            return json(res, 404, { erro: 'O MP4 ainda não foi exportado.' });
          }
          if (m[2] === 'assistir.mp4') return enviarVideo(req, res, mp4Final(id));
          const imagem = await miniaturas.de(mp4Final(id));
          return imagem ? enviar(res, imagem, { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=604800' }) : json(res, 404, { erro: 'Não consegui tirar a imagem desse vídeo.' });
        }
        if (m[2] === 'previa.mp4') {
          if (req.method !== 'GET') return json(res, 405, { erro: 'Método não permitido.' });
          return previaEm(pasta) === null ? json(res, 404, { erro: 'A prévia ainda não está pronta.' }) : enviarVideo(req, res, arqPrevia(pasta));
        }
        if (req.method !== 'POST') return json(res, 405, { erro: 'Método não permitido.' });
        // The service this post went by, made for this request; without it, what to say.
        const daFicha = f => clienteDaFicha(config.dados, f), desligado = f => json(res, 400, { erro: semLigacao(servicoDe(f.publicacao), servicoAtivo(config.dados)) });
        if (m[2] === 'bruto') {
          if (computador) return naoSobe(res);
          if (ficha.etapa !== 'aguardando-gravacao' || orquestrador.ocupado(id)) return json(res, 409, { erro: 'Este vídeo não está esperando a gravação.' });
          const nome = nomeDoVideo(req, res); if (!nome) return;
          const parcial = await receber(req, res, pasta, nome); if (!parcial) return;
          const arquivo = 'bruto' + path.extname(nome).toLowerCase();
          const destino = path.join(pasta, arquivo);
          const limpar = arq => { try { fs.rmSync(arq, { force: true }); } catch (e) { console.error('limpeza:', e.message); } };
          // O envio demorou: outro envio do mesmo vídeo pode ter chegado primeiro. Confere de novo, sem await até o fim do bloco.
          const atual = store.carregar(id);
          if (atual?.etapa !== 'aguardando-gravacao' || orquestrador.ocupado(id)) { limpar(parcial); return json(res, 409, { erro: 'Este vídeo não está esperando a gravação.' }); }
          // O arquivo vai pro lugar antes do evento: o evento acorda a Edição, que lê o bruto.
          // Aqui não existe bruto vivo desta ficha (a conferência acima garante), então só este bloco pode ter criado o destino.
          let criouDestino = false;
          try {
            fs.renameSync(parcial, destino); criouDestino = true;
            return json(res, 200, orquestrador.evento(id, { tipo: 'bruto', arquivo }));
          } catch (e) { limpar(parcial); if (criouDestino) limpar(destino); return json(res, 409, { erro: e.message }); }
        }
        if (m[2] === 'salvar-estilo') {
          if (!jaEditado(ficha)) return json(res, 409, { erro: 'Esse vídeo ainda não foi editado.' });
          let d; try { d = await corpo(req); } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
          try { return json(res, 200, await estilista.salvarDoVideo(id, d.nome)); } catch (e) { return json(res, e.status || 409, { erro: e.message }); }
        }
        // Another version of a finished video; the current one stays in the history (lib/nova-versao.mjs).
        if (m[2] === 'editar-de-novo') {
          let d; try { d = await corpo(req); } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
          if (orquestrador.preso(id) || refazendo.has(id)) return json(res, 409, { erro: 'A sala ainda está trabalhando neste vídeo. Espere terminar.' });
          refazendo.add(id);
          try {
            const atual = store.carregar(id), nova = d.modo === 'ajuste' ? ajustarPronto({ store, ficha: atual, texto: d.texto }) : await refazerVideo({ store, ficha: atual });
            if (d.modo === 'ajuste') try { registrarAprendizado(store.cerebroDir, 'edicao', d.texto); } catch (e) { console.error('aprendizado:', e.message); }
            // Not approved yet: the attempt left behind goes to Cancelados, or there would be two waiting for the same thing.
            else if (store.carregar(id)?.etapa === 'aprovacao-video') { orquestrador.evento(id, { tipo: 'mudou-data', em: null }); orquestrador.evento(id, { tipo: 'cancelou-edicao' }); } // its day went with the new one
            orquestrador.acordar(); if (nova.envioAnterior?.semResposta) relogio.varrer(id);
            return json(res, 200, nova);
          } catch (e) { return json(res, e.status || 409, { erro: e.message }); }
          finally { refazendo.delete(id); }
        }
        if (m[2] === 'gravar-tambem') {
          let d; try { d = await corpo(req); } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
          try { return json(res, 200, gravarTambem({ store, ficha: store.carregar(id), angulo: d.angulo, pular: salasInativas(salas) })); } catch (e) { return json(res, 409, { erro: e.message }); }
        }
        if (m[2] === 'fechar-painel') { paineis.fechar(id); return json(res, 200, { ok: true }); }
        if (m[2] === 'painel') {
          if (ficha.etapa !== 'escolhas-edicao') return json(res, 409, { erro: 'Este vídeo não está nas escolhas da edição.' });
          try { if (!paineis.abertos.has(id)) estilista.prepararPainel(pasta); } catch (e) { console.error('estilos no painel:', e.message); }
          try {
            const url_ = await paineis.abrir(id, pasta, codigo => { if (codigo === 0) { try { guardarUltimas(config.dados, pasta); } catch (e) { console.error('últimas escolhas:', e.message); } try { orquestrador.evento(id, { tipo: 'escolhas-prontas' }); } catch (e) { console.error(e.message); } } });
            return json(res, 200, { url: url_ });
          } catch (e) { return json(res, 409, { erro: e.message }); }
        }
        if (m[2] === 'previa') {
          if (ficha.etapa !== 'aprovacao-video') return json(res, 409, { erro: 'Este vídeo não está esperando revisão.' });
          orquestrador.refazerPrevia(id); return json(res, 200, { ok: true });
        }
        // The day of this content; `em: null` takes it out. A scheduled post changes at its service first (lib/remarcar.mjs).
        if (m[2] === 'data') {
          let em, desfazer; try { ({ em, desfazer } = await corpo(req)); desfazer = desfazer === true; em = lerData(em, Date.now(), desfazer); } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
          try {
            const atual = store.carregar(id); if (em === null || atual.etapa !== 'agendado') return json(res, 200, orquestrador.evento(id, { tipo: 'mudou-data', em, desfazer }));
            const cliente = daFicha(atual); if (!cliente) return desligado(atual);
            return json(res, 200, await orquestrador.reservar(id, signal => remarcar({ store, orquestrador, cliente, id, em, signal })));
          } catch (e) { return json(res, e instanceof ErroDoServico && e.code !== 'RECUSADO' ? 502 : 409, { erro: e.message }); }
        }
        // "Voltar pra aprovação" of a post without confirmation (lib/envios.mjs). What the service says now may also be that it went out.
        if (m[2] === 'nao-saiu') {
          let mesmoAssim; try { mesmoAssim = (await corpo(req)).mesmoAssim === true; } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
          if (jaSaiu(ficha) || ficha.etapa === 'aprovacao-pacote') return json(res, 200, ficha); // the clock found out before the click
          if (!semConfirmacao(ficha)) return json(res, 409, { erro: ficha.etapa === 'agendado' ? AINDA_PODE_SAIR : 'Este vídeo não está agendado.' });
          const cliente = daFicha(ficha), preso = presoDeVez(ficha);
          // Its service is not connected, and maybe never will be again: a day after its hour she decides, as with a post that is held over there (lib/envios.mjs).
          if (!cliente && !preso) return desligado(ficha);
          try {
            if (!cliente) return mesmoAssim ? json(res, 200, orquestrador.evento(id, { tipo: 'sumiu', postIds: postsQueEsperam(ficha.publicacao), desligado: true })) : json(res, 409, { erro: `${semServico(ficha.publicacao)} Ligue ele de novo em Conexões, ou confira nas suas redes e em ${siteDoServico(ficha.publicacao)}. ${SAI_DUAS_VEZES}`, codigo: AINDA_GUARDA });
            return json(res, 200, await voltarSemConfirmacao({ store, orquestrador, cliente, id, mesmoAssim, antes: async signal => {
              // Moved to another day without an answer, its hour may not have come; and from another account nobody can tell.
              if (await acertarData({ store, orquestrador, cliente, id, signal }) === false && !(preso && mesmoAssim)) throw Object.assign(new Error(`${outraConta(ficha.publicacao)} A data dele pode ter mudado por lá. Entre naquela conta ou confira nas suas redes.${preso ? ` ${SAI_DUAS_VEZES}` : ''}`), preso && { code: AINDA_GUARDA });
              if (!semConfirmacao(store.carregar(id))) throw new Error(AINDA_PODE_SAIR);
            } }));
          } catch (e) {
            if (!(e instanceof ErroDoServico)) return json(res, 409, { erro: e.message, codigo: e.code });
            return json(res, 502, { erro: ['CHAVE', 'COBRANCA'].includes(e.code) ? e.message : `O ${nomeDoServico(cliente)} não respondeu, então não dá pra saber se esse post saiu. Tente de novo daqui a pouco.` });
          }
        }
        // "Deixar como está", after a cancelling that nobody confirmed. It counts at once, also with the clock in the middle of it; then the service is asked if the
        // post is still there. The answer is the ficha: `agendado` with `desistiu.visto` false, nobody knows yet; another step, the cancelling had been done.
        if (m[2] === 'deixar-agendado') {
          const atual = () => json(res, 200, store.carregar(id)); if (!ficha.publicacao?.cancelando) return atual();
          try {
            orquestrador.evento(id, { tipo: 'desistiu-de-cancelar', em: Date.now() });
            const cliente = daFicha(ficha), tempo = AbortSignal.timeout(TEMPO_DE_DEIXAR_MS); await Promise.race([orquestrador.quandoLivre(id), new Promise(r => tempo.addEventListener('abort', r))]);
            if (cliente && !orquestrador.ocupado(id) && store.carregar(id).publicacao?.desistiu) await orquestrador.reservar(id, signal => conferirDesistencia({ store, orquestrador, cliente, id, signal: AbortSignal.any([signal, tempo]) }));
          } catch (e) { if (!(e instanceof ErroDoServico)) console.error(`deixar agendado (${id}):`, e.message); } // nobody knows, and the clock asks again
          return atual();
        }
        if (m[2] === 'cancelar') {
          if (ficha.etapa !== 'agendado') return json(res, 409, { erro: 'Este vídeo não está agendado.' });
          if (orquestrador.ocupado(id)) return json(res, 409, { erro: 'A sala ainda está trabalhando neste vídeo. Espere terminar.' });
          const cliente = daFicha(ficha);
          let atual = ficha;
          // The date may be another one over there: it decides whether this can still be cancelled.
          if (cliente && ficha.publicacao?.conferirData) try { await orquestrador.reservar(id, signal => acertarData({ store, orquestrador, cliente, id, signal })); atual = store.carregar(id); } catch (e) { return json(res, 502, { erro: e.message }); }
          // The ficha's own rules first (e.g. "já saiu em alguma rede"): nothing is deleted at the service if the ficha would refuse.
          try { aplicar(atual, { tipo: 'cancelou-agendamento' }); } catch (e) { return json(res, 409, { erro: e.message }); }
          // "Publicar agora", or a time that has come: the service is already pushing it to the networks.
          if (!podeCancelar(atual.publicacao)) return json(res, 409, { erro: jaNoYoutube(atual.publicacao) ?? 'Esse post já está sendo publicado e não dá mais pra cancelar por aqui.' });
          if (!cliente) return desligado(atual);
          // A clear refusal leaves the ficha as it was: the student can try again. Without an answer, the clock goes on (lib/envios.mjs).
          try {
            return json(res, 200, await orquestrador.reservar(id, signal => cancelarAgendamento({ store, orquestrador, cliente, id, signal })));
          } catch (e) { return json(res, e instanceof ErroDoServico ? 502 : 409, { erro: e.message }); }
        }
        let ev; try { ev = await corpo(req); } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
        if (!EVENTOS_DO_DONO.has(ev.tipo)) return json(res, 400, { erro: 'Ação desconhecida.' });
        // Approved in another page a moment ago.
        if (ev.tipo === 'aprovou' && ev.publicar && (['publicando', 'agendado'].includes(ficha.etapa) || jaSaiu(ficha))) return json(res, 409, { codigo: 'ja-foi', erro: ficha.etapa === 'publicando' ? 'Este post já está sendo enviado.' : ficha.etapa === 'agendado' ? 'Este post já está agendado.' : 'Este post já saiu.' });
        // Approving for publishing: what would fail every time (caption over a ticked network's limit, no exported MP4)
        // is refused now, while the ficha is still on the approval and the student can untick the network.
        if (ev.tipo === 'aprovou' && ev.publicar && ficha.etapa === 'aprovacao-pacote') {
          const contas = Array.isArray(ev.publicar.contas) ? ev.publicar.contas.filter(c => c && typeof c.id === 'string') : [];
          const lista = opcoesDaPostagem(ficha.postagem), postagem = lista[ev.opcao] && !lista[ev.opcao].recusada ? comOpcoes(ficha.postagem, lista, ev.opcao) : ficha.postagem;
          // It goes by the service that is on now. The networks she ticked are of the one the page showed.
          const servico = servicoAtivo(config.dados) ?? undefined;
          if (ev.publicar.servico && ev.publicar.servico !== servico) return json(res, 409, { erro: servico ? `Agora os seus posts saem pelo ${nomeDoServico({ servico })}. Escolha de novo onde postar.` : `O ${nomeDoServico(ev.publicar)} não está mais ligado. Ligue ele de novo em Conexões.` });
          const sabe = Array.isArray(ev.publicar.sabe) ? ev.publicar.sabe : []; ev.publicar = { ...ev.publicar, servico, sabe };
          // Another account of it has other networks. (Another key of Post for Me may be of the same one.)
          if (servico === 'zernio' && ev.publicar.deQuem && ev.publicar.deQuem !== clienteDe(config.dados, servico).impressao) return json(res, 409, { erro: 'Agora você está em outra conta do Zernio. Escolha de novo onde postar.', codigo: 'outra-conta' });
          try {
            conferirLimites(legendaDoPost(postagem), contas, { servico, carrossel: ehCarrossel(ficha) }); conferirMidia({ ficha, pastaVideo: pasta, carrosseis });
            const { impede, aqui } = await conferirOutroServico({ store, orquestrador, clienteDe: s => clienteDe(config.dados, s), id, servico, contas, sabe, signal: AbortSignal.timeout(TEMPO_CHAMADA_MS) }); if (impede) return json(res, 409, impede);
            Object.assign(ev.publicar, { chave: aqui.chave, visiveis: aqui.visiveis });
          } catch (e) { return json(res, 409, { erro: e.message }); }
        }
        // There is no approval to go back to from here: it would stop on an error until that service is on again, and nobody would read the numbers of the other networks.
        if (ev.tipo === 'republicar' && ['agendado', 'aguardando-numeros'].includes(ficha.etapa) && !daFicha(ficha)) return desligado(ficha);
        // "Aprovar e usar como estilo": the script is kept as a model first, so a failure here approves nothing. The ficha is read again: another
        // click may have chosen a script while this one was arriving, and the model has to be the one that will be recorded.
        if (ev.tipo === 'aprovou' && ev.comoEstilo === true) {
          const atual = store.carregar(id); let roteiro;
          if (atual.etapa !== 'aprovacao-roteiro') return json(res, 409, { erro: 'Este vídeo não está esperando a aprovação do roteiro.' });
          try { ({ roteiro } = aplicar(atual, { tipo: 'aprovou', angulo: ev.angulo })); } catch (e) { return json(res, 409, { erro: e.message }); }
          try { banco.guardarModelo({ roteiro, videoId: id }); } catch (e) { return json(res, 500, { erro: `Não consegui guardar o estilo: ${e.message}` }); }
        }
        try {
          const nova = orquestrador.evento(id, { tipo: ev.tipo, texto: ev.texto, sala: ev.sala, indice: ev.indice, publicar: ev.publicar, conta: ev.conta, opcao: ev.opcao, marco: ev.marco, decisao: ev.decisao, angulo: ev.angulo, agora: ev.agora === true, nao: ev.nao === true });
          if (ev.tipo === 'cancelou-edicao') paineis.fechar(id); // a panel left open has nothing to choose for anymore
          // Approving the post for publishing: the ticked networks are the starting point of the next video.
          if (ev.tipo === 'aprovou' && nova.etapa === 'publicando') {
            try { salvarRedes(config.dados, (nova.publicacao?.pedido?.contas || []).map(c => c.id), servicoDe(nova.publicacao)); } catch (e) { console.error('redes:', e.message); }
          }
          return json(res, 200, nova);
        } catch (e) { return json(res, 409, { erro: e.message }); }
      }
      const doZernio = await rotasZernio(req.method, url, () => corpo(req));
      if (doZernio?.pagina) { res.writeHead(doZernio.status, PAGINA_DA_VOLTA); return res.end(doZernio.pagina); }
      if (doZernio) return json(res, doZernio.status, doZernio.corpo);
      const deIdeias = await rotasIdeias(req.method, url.pathname, () => corpo(req));
      if (deIdeias) return json(res, deIdeias.status, deIdeias.corpo);
      const daEstrategia = await rotasEstrategia(req.method, url.pathname, () => corpo(req));
      if (daEstrategia) return json(res, daEstrategia.status, daEstrategia.corpo);
      const deEstilos = await rotasEstilos(req.method, url.pathname, () => corpo(req), url.searchParams);
      if (deEstilos) return json(res, deEstilos.status, deEstilos.corpo);
      const deCarrossel = await rotasCarrossel(req.method, url.pathname, () => corpo(req)) || await rotasDeEstilosDeCarrossel(req.method, url.pathname, () => corpo(req), receberImagem(req, res));
      if (deCarrossel) return responder(res, deCarrossel, url.searchParams.get('v'));
      return json(res, 404, { erro: 'Não encontrado.' });
    } catch (e) { console.error(e); return json(res, 500, { erro: e.message }); }
  });
  // Para as edições em andamento (o Claude filho não fica órfão) sem marcar erro: o retomar() da próxima abertura continua.
  // Devolve uma promessa que resolve quando os filhos terminaram (ou depois de alguns segundos).
  const fechar = () => {
    clearInterval(batida); computador?.parar(); relogio.parar(); // also aborts the lap in progress (and the weekly summary it may be running)
    caixa.parar(); paineis.fecharTodos(); server.close(); server.closeAllConnections?.();
    return Promise.all([relogio.ocioso(), orquestrador.pararTudo(), pesquisador.pararTudo(), estilista.pararTudo(), desenhista.pararTudo(), estrategista.pararTudo(), fotos.pararTudo(), carrosseis.pararTudo(), miniaturas.parar(), resumoEmAndamento]).then(() => {});
  };
  return { server, computador, orquestrador, pesquisador, estrategista, estilista, desenhista, carrosseis, fotos, marca, caixa, paineis, relogio, iniciar, fechar };
}

function abrirNavegador(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true }).unref();
}

// The version of the Oficina that has the port, or null: another program, or no answer in time.
async function versaoAberta(porta) {
  try { const e = await (await fetch(`http://127.0.0.1:${porta}/api/estado`, { signal: AbortSignal.timeout(5000) })).json(); return typeof e?.versao === 'string' && Array.isArray(e.salas) ? e.versao : null; } catch { return null; }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const config = loadConfig();
  const url = `http://localhost:${config.porta}`;
  const jaAberta = aberta => {
    // Updated with the Oficina open: the old server would go on answering, now to the new page.
    if (aberta && aberta !== versao) console.log(`A Oficina que está aberta ainda é a versão antiga (${aberta}). Feche a janela do Claude Code ou do Terminal em que ela foi aberta e abra de novo pra usar a versão ${versao}.`);
    else { console.log(`A Oficina já está aberta em ${url}`); if (process.argv.includes('--abrir')) abrirNavegador(url); }
    process.exit(0);
  };
  // Before anything is read: who waits opens with what the other one left. The one with this port is the one of this computer, opened twice; without it, another place with the
  // same folder, and in an update it is on its way out.
  let minha = true, avisou = false;
  try {
    minha = await travar(config.dados, { esperar: Number(process.env.OFC_TRAVA_MS) || 60_000, aoEsperar: async () => {
      const aberta = await versaoAberta(config.porta); if (aberta) jaAberta(aberta); // asked at each try: right after it opens, the first one checks the tools and answers nobody
      if (!avisou) { avisou = true; console.log('Outra Oficina está aberta com estes mesmos dados. Esperando ela responder ou fechar...'); }
    } });
  } catch (e) { console.error('Não consegui travar a pasta de dados:', e.message); if (config.edicaoNoComputador) process.exit(1); } // a disk that has no locks: on her computer, as it was before; a server does not risk it
  if (!minha) { console.error(`Não abri: a outra Oficina não fechou. Duas nos mesmos dados fariam o mesmo vídeo e o mesmo post duas vezes. Feche a outra e abra esta de novo.\n  dados: ${config.dados}`); process.exit(1); }
  const app = criarServidor({ config });
  app.server.on('error', e => { if (e.code !== 'EADDRINUSE') throw e; versaoAberta(config.porta).then(jaAberta); });
  app.server.listen(config.porta, '127.0.0.1', () => {
    console.log(`Oficina de Conteúdo ${versao} → ${url}`);
    console.log(`  dados: ${config.dados}`);
    app.iniciar(); // retoma o trabalho e confere as ferramentas só depois de ter a porta
    if (process.argv.includes('--abrir')) abrirNavegador(url);
  });
  // Espera os filhos morrerem antes de sair: no Windows o taskkill é filho deste processo e morreria junto.
  let saindo = false; // SIGHUP: the window of the Terminal was closed
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { if (saindo) return; saindo = true; app.fechar().finally(() => process.exit(0)); });
}
