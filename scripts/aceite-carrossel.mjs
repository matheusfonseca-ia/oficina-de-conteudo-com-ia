// The acceptance of the carousels, with the REAL Claude: it spends the plan of whoever runs it, so it is not in `npm run fumaca`.
// Three made-up people of different trades (aceite-pessoas.mjs) ask for carousels the way the page asks, through the real routes. Nothing is published:
// it stops at the approval. What to read afterwards, in --pasta: leitura.html, resumo.md and prontos/<person>/<n>-<kind>/.
//
// The commands, from the root of the repository. Use the same --pasta for all of them: the reading page and the summary have everything in it, and
// the same command again goes on from where it stopped.
//   node scripts/aceite-carrossel.mjs --pasta ~/aceite-0.9.0                         the three of the 0.8.0: a style and three carousels per person
//   node scripts/aceite-carrossel.mjs --pasta ~/aceite-0.9.0 --tweets                per person, two Tweets by theme and one by pasted text; no style
//   node scripts/aceite-carrossel.mjs --pasta ~/aceite-0.9.0 --video                 (plantas) a finished video: a Tweet with a subject, and "Meu estilo" without; makes her style
//   node scripts/aceite-carrossel.mjs --pasta ~/aceite-0.9.0 --referencia ~/prints   (contabilidade) a style from the 3 to 10 images of that folder, and one carousel in it
//   node scripts/aceite-carrossel.mjs --pasta ~/aceite-0.9.0 --trocas                (plantas) on her first Tweet: "Buscar outra", "Contar outra história", the look to the style and back,
//                                                                                    with "Desfazer". Makes the Tweet and the style if they are not there; the look goes twice to the style,
//                                                                                    because "Desfazer" is one step. Her Tweet ends in "Meu estilo"; prontos/ keeps the one of before
//   node scripts/aceite-carrossel.mjs --pasta ~/aceite-0.9.0-texto --tweets --so-texto   only the texts, cheap: the Tweets above and two more themes per person, stopped as soon as the
//                                                                                    slides are written and checked in the pages. No image, assembling nor caption. To read:
//                                                                                    prontos/<person>/<n>-<kind>/texto.md. Keep this folder for the texts: a run with images refuses it
//   node scripts/aceite-carrossel.mjs --pasta ~/aceite-0.9.0-novos --tweets --so-texto --temas-novos   the same, only with the four new themes of each person (12 in all), which are
//                                                                                    not the ones the requests were tuned with. --temas-novos 3, or 2: the ones of the rounds before
// Together with any of them:
//   --so nutricionista,plantas   only these people (--referencia and --trocas go to the first one when their owner is not here; --video only has plantas)
//   --teto-dolares 20            asks for nothing new (nor tries again) once the calls in --pasta, the ones of earlier runs included, add up to that at list price.
//                                With it each person asks for one thing at a time; what was already asked is finished, so it can pass a little
//   --refazer 2  (or 1,2,3)      asks again for the 2nd carousel of the folder, Tweets included · --refazer-legendas   new captions for all of them · --so-estilos   only the styles
//   --fotos-de-plantas <folder>  photos (.jpg) for the collection of plantas
//   --falso                      with the fake Claude, images made here and no internet, to try the script itself. --referencia then needs no folder
//
// The engine that draws the styles is the one of THIS branch, in every run: Claude Code would resolve /oficina-de-conteudo-motor to the skill installed in
// ~/.claude/skills. So motor/ is copied to <pasta>/skills, OFC_SKILLS points there, and the counter below changes a request that starts with that command into
// the text the other agents get (`promptEdicao`: read this SKILL.md and follow it) and takes the Skill tool away, the other way to the installed one.
// The student's data is not touched: OFC_DATA and OFC_MAQUINA are inside --pasta (drawing a carousel style does not need the Python of the Máquina).
// The one thing written outside is what Claude Code itself keeps of its conversations.
import { paginaDoJornal } from '../tests/fixtures/paginas.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MOTOR } from '../config.mjs';

const AQUI = fileURLToPath(import.meta.url), RAIZ = path.join(path.dirname(AQUI), '..');

// ---- the counter: stands in for the `claude` command, passes everything along and writes down what each call cost ----
if (process.argv[2] === '--contar') {
  const [registro, comando, antes, skills, ...recebidos] = process.argv.slice(3), inicio = Date.now(); let args = recebidos;
  // As if the student had opened a terminal: nothing of the session that started this script goes along.
  const env = Object.fromEntries(['HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TMPDIR', 'PATH', 'SystemRoot', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'TEMP'].filter(k => process.env[k]).map(k => [k, process.env[k]]));
  for (const [k, v] of Object.entries(process.env)) if (k.startsWith('OFC_TEST_')) env[k] = v;
  let pedido = ''; for await (const parte of process.stdin.setEncoding('utf8')) pedido += parte; const comeco = pedido.replace(/\s+/g, ' ').slice(0, 60);
  // The engine of this branch. `promptEdicao` ends with the same command line that arrived here, so only what comes before it is taken from there.
  const noMotor = pedido.startsWith(`/${MOTOR} `), motor = noMotor ? { daBranch: false, instalado: false } : null;
  if (noMotor) {
    const { promptEdicao } = await import('../lib/runner-edicao.mjs'), modelo = promptEdicao(skills, ''); pedido = modelo.slice(0, modelo.indexOf(`/${MOTOR} `)) + pedido;
    args = args.map((a, i) => (['--tools', '--allowedTools'].includes(args[i - 1]) ? a.split(',').filter(f => f !== 'Skill').join(',') : a));
  }
  const filho = spawn(comando, [...JSON.parse(antes), ...args], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  filho.stdin.on('error', () => {}); filho.stdin.end(pedido);
  let resto = '', fim = null; const instalada = path.join(os.homedir(), '.claude', 'skills', MOTOR);
  const ler = linha => {
    let e; try { e = JSON.parse(linha); } catch { return; }
    if (e?.type === 'result') fim = e;
    if (motor && Array.isArray(e?.message?.content)) for (const b of e.message.content) if (b.type === 'tool_use') { const t = JSON.stringify(b.input ?? ''); motor.daBranch ||= t.includes(JSON.stringify(path.join(skills, MOTOR)).slice(1, -1)); motor.instalado ||= b.name === 'Skill' || t.includes(JSON.stringify(instalada).slice(1, -1)) || t.includes(`~/.claude/skills/${MOTOR}`); }
  };
  filho.stdout.setEncoding('utf8').on('data', d => { process.stdout.write(d); resto += d; let i; while ((i = resto.indexOf('\n')) >= 0) { ler(resto.slice(0, i)); resto = resto.slice(i + 1); } });
  filho.on('error', e => { console.error(e.message); process.exit(1); });
  filho.on('close', codigo => {
    ler(resto);
    // OFC_TEST_DOLARES: what each call of the fake Claude "costs", to try the ceiling.
    const u = fim?.usage || {}, dolares = fim?.total_cost_usd ?? (Number(process.env.OFC_TEST_DOLARES) || null);
    fs.appendFileSync(registro, JSON.stringify({ em: new Date(inicio).toISOString(), onde: path.relative(path.dirname(registro), process.cwd()), pedido: comeco, segundos: Math.round((Date.now() - inicio) / 1000), codigo, erro: fim?.is_error ? String(fim.result || fim.subtype).slice(0, 200) : null,
      turnos: fim?.num_turns ?? null, modelo: Object.keys(fim?.modelUsage || {}), entrada: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), doCache: u.cache_read_input_tokens || 0, saida: u.output_tokens || 0, dolares, ...(motor && { motor }) }) + '\n');
    // The whole question and answer, to find out later why something was left out.
    const guardadas = path.join(path.dirname(registro), 'conversas'); fs.mkdirSync(guardadas, { recursive: true }); fs.writeFileSync(path.join(guardadas, `${inicio}-${process.pid}.txt`), `${pedido}\n\n======== RESPOSTA\n${fim?.result ?? ''}\n`);
    process.exitCode = codigo ?? 1;
  });
} else await aceite();

async function aceite() {
  const { criarServidor } = await import('../serve.mjs'), { loadConfig } = await import('../config.mjs'), { salvarPerfil } = await import('../lib/cerebro.mjs'), { BancoDeIdeias } = await import('../lib/banco-de-ideias.mjs');
  const { pessoas } = await import('./aceite-pessoas.mjs'), { BUSCA_FALSA, baixarSemInternet, lerPrints, printsFalsos, retrato, videoPronto } = await import('./aceite-materiais.mjs');
  const { comoEsta, conferirNoDisco, gastoAteAgora, guardarCarrossel, guardarTexto, lerJSON, min, montarLeitura, montarResumo, oQueMudou } = await import('./aceite-relatorio.mjs');
  const tem = nome => process.argv.includes(nome), opcao = nome => { const v = tem(nome) ? process.argv[process.argv.indexOf(nome) + 1] : null; return v && !v.startsWith('--') ? v : null; };
  const desistir = motivo => { console.error(motivo); process.exit(2); };

  const falso = tem('--falso'), todas = pessoas(), nomes = Object.keys(todas), so = opcao('--so')?.split(',') || nomes, estranho = so.find(n => !nomes.includes(n)); if (estranho !== undefined) desistir(`Não conheço "${estranho}". Use ${nomes.join(', ')}.`);
  const teto = tem('--teto-dolares') ? Number(opcao('--teto-dolares')) : null; if (teto !== null && !(teto > 0)) desistir('Escreva o teto em dólares, assim: --teto-dolares 20');
  const refazer = tem('--refazer') ? (opcao('--refazer') || '').split(',').map(Number) : []; if (refazer.some(n => !(Number.isInteger(n) && n > 0))) desistir('Diga qual carrossel refazer, assim: --refazer 2 (ou --refazer 1,2,3)');
  if (tem('--video') && !so.includes('plantas')) desistir('O vídeo pronto é o da plantas: tire o --so ou ponha ela nele.');
  // Only the texts of the Tweets. A folder of texts would have all of them assembled by the next run, whatever its ceiling: it is refused.
  const soTexto = tem('--so-texto'); if (soTexto && (!tem('--tweets') || ['--video', '--referencia', '--trocas', '--so-estilos', '--refazer-legendas'].some(tem))) desistir('O --so-texto é só dos Tweets: use com --tweets, e sem --video, --referencia, --trocas, --so-estilos nem --refazer-legendas.');
  const temasNovos = tem('--temas-novos'), lista = opcao('--temas-novos') || '4'; if (temasNovos && !soTexto) desistir('O --temas-novos é da rodada só de texto: use com --tweets --so-texto.'); if (!['2', '3', '4'].includes(lista)) desistir('As listas de temas novos são a 4, que é a de sempre, e a 3 e a 2, das rodadas de antes: --temas-novos 3');
  // Which group goes to whom. Without any option, the three carousels of the 0.8.0.
  const de = nome => (so.includes(nome) ? nome : so[0]), dono = { video: tem('--video') ? 'plantas' : null, referencia: tem('--referencia') ? de('contabilidade') : null, trocas: tem('--trocas') ? de('plantas') : null };
  const osDeHoje = !['--tweets', '--video', '--referencia', '--trocas', '--so-estilos', '--refazer', '--refazer-legendas'].some(tem), praTodos = osDeHoje || ['--tweets', '--so-estilos', '--refazer', '--refazer-legendas'].some(tem);
  let prints = null; if (dono.referencia && !(falso && !opcao('--referencia'))) try { if (!opcao('--referencia')) throw new Error('Diga a pasta dos prints, assim: --referencia ~/prints'); prints = lerPrints(path.resolve(opcao('--referencia'))); } catch (e) { desistir(e.message); }

  let base = path.resolve(opcao('--pasta') || fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-aceite-')));
  if (['.oficina-de-conteudo', '.maquina-de-edicao', '.claude'].some(d => `${base}${path.sep}`.startsWith(path.join(os.homedir(), d) + path.sep))) desistir('Escolha outra --pasta: essa é a dos dados de verdade.');
  // A folder is of one kind or of the other, whoever is in it. (`texto`: the ones made before `soTexto` was written down.)
  const deAntes = nomes.map(n => lerJSON(path.join(base, n, 'aceite.json'), null)).filter(Boolean), carrosseisDeAntes = deAntes.flatMap(a => a.carrosseis || []), deTexto = carrosseisDeAntes.some(c => (c.soTexto || c.texto) && !c.ms);
  if (!soTexto && deTexto) desistir('Essa pasta é de uma rodada só de texto (--so-texto). Escolha outra --pasta pra rodada com imagens.');
  if (soTexto && (deAntes.some(a => a.estilo || a.referencia) || carrosseisDeAntes.some(c => c.ms) || (carrosseisDeAntes.length > 0 && !deTexto))) desistir('Essa pasta já tem uma rodada com imagens. Escolha outra --pasta pro --so-texto.');
  fs.mkdirSync(base, { recursive: true }); base = fs.realpathSync(base); console.log(`Resultados em ${base}`); // the real path: the counter compares it with the folder of each call
  const skills = path.join(base, 'skills'); fs.rmSync(path.join(skills, MOTOR), { recursive: true, force: true }); fs.cpSync(path.join(RAIZ, 'motor', MOTOR), path.join(skills, MOTOR), { recursive: true });
  if (falso) { Object.assign(process.env, { OFC_TEST_CARROSSEL: BUSCA_FALSA, OFC_TEST_DOLARES: '0.05' }); if (dono.referencia) prints ||= lerPrints(printsFalsos(path.join(base, 'prints-falsos'))); }

  const quando = () => new Date().toLocaleTimeString('pt-BR'), dizer = (quem, t) => console.log(`${quando()} ${quem}: ${t}`), naoPedidos = [];
  // Nothing new once the ceiling is passed. `oque` goes to the summary.
  const podePedir = (nome, oque) => {
    if (teto === null || gastoAteAgora(base, nomes) < teto) return true;
    if (!naoPedidos.some(x => x.nome === nome && x.oque === oque)) { naoPedidos.push({ nome, oque }); dizer(nome, `não pedi ${oque}: as chamadas desta pasta já somam US$ ${gastoAteAgora(base, nomes).toFixed(2)}, e o teto é US$ ${teto}`); }
    return false;
  };
  const relatar = () => { montarLeitura({ base, nomes, pessoas: todas, falso }); return montarResumo({ base, nomes, naoPedidos, teto, falso }); };

  // Ctrl+C: the Claude of each call lives in a group of its own, and would go on spending without this.
  const apps = new Set(); let saindo = false;
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { if (saindo) return; saindo = true; console.log('\nParando. O mesmo comando continua de onde parou.'); Promise.allSettled([...apps].map(a => a.fechar())).finally(() => { relatar(); process.exit(130); }); });

  // In place of the assembling and of the captions: whoever got there has the text ready. It ends when the Oficina closes, and the ficha stays where it is.
  const naoFazer = ({ signal }) => new Promise((_, nao) => { const sair = () => nao(signal.reason); if (signal.aborted) sair(); else signal.addEventListener('abort', sair, { once: true }); });

  async function umaPessoa(nome) {
    const pessoa = todas[nome], dados = path.join(base, nome), registro = path.join(dados, 'chamadas.jsonl'), arqAndamento = path.join(dados, 'aceite.json'), prontos = path.join(base, 'prontos', nome), maquina = path.join(dados, 'maquina');
    fs.mkdirSync(maquina, { recursive: true });
    const claude = falso ? { comando: process.execPath, antes: [path.join(RAIZ, 'tests/fixtures/claude-falso.mjs')] } : { comando: 'claude', antes: [] };
    const config = loadConfig({ OFC_DATA: dados, OFC_SKILLS: skills, OFC_MAQUINA: maquina, OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([AQUI, '--contar', registro, claude.comando, JSON.stringify(claude.antes), skills]) });
    salvarPerfil(path.join(dados, 'cerebro'), pessoa.perfil); new BancoDeIdeias(dados).salvarPastas([{ nome: 'Geral', sobre: '' }]);
    const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false, runners: falso || soTexto ? { ...(falso && { baixarImagem: baixarSemInternet, baixarPagina: paginaDoJornal }), ...(soTexto && { montagem: naoFazer, postagem: naoFazer }) } : undefined }), { store } = app.orquestrador, { banco } = app.desenhista;
    apps.add(app); await new Promise(r => app.server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${app.server.address().port}`, pedir = async (metodo, caminho, corpo, cabecalho = { 'content-type': 'application/json' }) => {
      const r = await fetch(url + caminho, { method: metodo, headers: { 'x-oficina': '1', ...cabecalho }, body: corpo === undefined ? undefined : Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo) }), j = await r.json();
      if (!r.ok) throw new Error(`${caminho}: ${j.erro}`); return j;
    };
    const mandar = (caminho, dadosDoArquivo, nomeDoArquivo) => pedir('POST', caminho, dadosDoArquivo, { 'content-type': 'application/octet-stream', 'x-nome-arquivo': encodeURIComponent(nomeDoArquivo) });
    const rota = (id, acao = '') => `/api/carrosseis/${encodeURIComponent(id)}${acao && `/${acao}`}`, ver = id => pedir('GET', rota(id));

    const andamento = lerJSON(arqAndamento, { estilo: null, carrosseis: [] }), anotar = () => fs.writeFileSync(arqAndamento, JSON.stringify(andamento, null, 2));
    andamento.carrosseis.forEach((c, i) => { c.chave ??= `estilo-${i + 1}`; c.pasta ??= `${i + 1}-${c.objetivo}`; }); // a folder of the 0.8.0
    // Everything this person can ask for. The video is only made when somebody asks for its carousel.
    const video = () => { if (!store.carregar(andamento.video)) { andamento.video = videoPronto(store, pessoa.video); anotar(); } return andamento.video; };
    const catalogo = [
      ...pessoa.estilo.map((p, i) => ({ grupo: 'estilo', chave: `estilo-${i + 1}`, tipo: p.objetivo, corpo: () => p })),
      ...pessoa.tweets.map((p, i) => ({ grupo: 'tweets', chave: `tweets-${i + 1}`, tipo: `tweet-${p.objetivo}-${p.de}`, corpo: () => ({ ...p, visual: 'tweet' }) })),
      ...pessoa.soTexto.map((p, i) => ({ grupo: 'so-texto', chave: `tweets-${pessoa.tweets.length + i + 1}`, tipo: `tweet-${p.objetivo}-${p.de}`, corpo: () => ({ ...p, visual: 'tweet' }) })),
      ...(lista === '4' ? pessoa.temasNovos : pessoa[`temasNovos${lista}`]).map((p, i) => ({ grupo: 'temas-novos', chave: `novos${lista === '2' ? '' : lista}-${i + 1}`, tipo: `tweet-${p.objetivo}-${p.de}`, corpo: () => ({ ...p, visual: 'tweet' }) })),
      ...(pessoa.video?.carrosseis || []).map((p, i) => ({ grupo: 'video', chave: `video-${i + 1}`, tipo: `video-${p.visual}`, corpo: () => ({ ...p, videoId: video() }) })),
      { grupo: 'referencia', chave: 'referencia', tipo: 'referencia', corpo: () => pessoa.referencia || pessoa.estilo.find(p => p.de === 'tema') },
    ];
    const refeito = chave => refazer.some(n => andamento.carrosseis[n - 1]?.chave === chave); // --refazer: these are asked for again, in the same place
    const feito = chave => andamento.carrosseis.find(c => c.chave === chave && c.id), visualDo = item => (['tweets', 'so-texto', 'temas-novos'].includes(item.grupo) || item.tipo === 'video-tweet' ? 'tweet' : 'estilo');
    const vivo = setInterval(() => {}, 1000);

    async function guardar(c) {
      const v = await ver(c.id); Object.assign(c, guardarCarrossel({ app, id: c.id, v, destino: path.join(prontos, c.pasta) }));
      // The page opens the pictures and the images by their addresses.
      for (const s of v.slides) for (const [ref, oque] of [[`slides/${s.id}.png`, 'a imagem do slide'], ...s.opcoes.filter(o => v.daWeb[o]).map(o => [`imagens/${o}`, `a opção ${o}`])]) { const r = await fetch(url + rota(c.id, ref)); await r.arrayBuffer(); if (!r.ok) c.problemas.push(`${oque} ${s.id} não abre pela página (${r.status})`); }
      anotar(); relatar();
    }
    function guardarEstilo(e, pasta, comPrints) {
      const v = app.desenhista.aprovado(e.id); if (!v) return; const d = path.join(prontos, pasta); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(v.pasta, d, { recursive: true });
      if (comPrints) { fs.mkdirSync(path.join(d, 'prints')); for (const p of app.desenhista.prints(e.id)) fs.copyFileSync(p.arquivo, path.join(d, 'prints', path.basename(p.arquivo))); }
    }
    async function pedirUm(item) {
      if (!podePedir(nome, `o carrossel ${item.chave}`)) return;
      const corpo = item.corpo(), { id } = await pedir('POST', '/api/carrosseis', corpo); let i = andamento.carrosseis.findIndex(c => c.chave === item.chave); if (i < 0) i = andamento.carrosseis.length;
      andamento.carrosseis[i] = { chave: item.chave, pasta: `${i + 1}-${item.tipo}`, id, objetivo: corpo.objetivo, de: corpo.de, visual: visualDo(item), ...(soTexto && { soTexto }), inicio: Date.now(), ms: null, passos: [] }; anotar();
    }

    // Follows the work until nothing is moving: asks for what is in `fila`, approves the style, tries again once what stops (the second time it stays as an error).
    // `deles()`: the carousels to follow; `estilo`: the style, when somebody waits for one. With a ceiling, one thing at a time.
    async function acompanhar({ fila = [], deles = () => [], estilo = null }) {
      const vezes = new Map(), tentar = async (chave, mensagem, de_novo) => {
        const n = vezes.get(chave) || 0; vezes.set(chave, n + 1); dizer(nome, `${chave} parou: ${mensagem}`);
        if (!n && podePedir(nome, `"Tentar de novo" em ${chave}`)) { (andamento.tentativas ||= []).push({ chave, mensagem }); anotar(); await de_novo(); return true; }
        (andamento.erros ||= []).push({ chave, mensagem }); anotar(); return false;
      };
      const acabou = new Set(); let comEstilo = !!estilo && !estilo.ms;
      for (;;) {
        if (comEstilo) {
          const e = banco.estilo(estilo.id), r = e?.rascunho, caminho = `/api/estilos-de-carrossel/${estilo.id}`;
          if (r?.estado === 'pra-ver') { await pedir('POST', `${caminho}/aprovar`, {}); Object.assign(estilo, { ms: Date.now() - estilo.inicio, nome: banco.estilo(e.id).nome, vezes: r.feitas }); anotar(); comEstilo = false; dizer(nome, `estilo "${estilo.nome}" pronto em ${min(estilo.ms)}, desenhado ${r.feitas} vez(es)`); }
          else if (!e || (r?.estado === 'erro' && !await tentar('estilo', r.erro, () => pedir('POST', `${caminho}/tentar`, {})))) comEstilo = false;
          else if (!r && e.versao) { estilo.ms ??= Date.now() - estilo.inicio; estilo.nome ??= e.nome; anotar(); comEstilo = false; }
        }
        for (const c of deles()) {
          if (acabou.has(c.id)) continue;
          const f = store.carregar(c.id); if (!f) { c.erro = 'A pasta deste carrossel não existe mais.'; anotar(); acabou.add(c.id); continue; }
          if (c.passos.at(-1)?.etapa !== f.etapa) { c.passos.push({ etapa: f.etapa, em: Date.now() }); anotar(); dizer(nome, `${c.pasta}: ${f.etapa}`); }
          if (soTexto && !f.erro && f.etapa !== 'roteiro') { acabou.add(c.id); delete c.erro; c.texto ??= Date.now() - c.inicio; Object.assign(c, guardarTexto({ app, id: c.id, destino: path.join(prontos, c.pasta) })); anotar(); relatar(); continue; }
          if (f.erro) { if (!await tentar(c.pasta, f.erro.mensagem, () => app.orquestrador.evento(c.id, { tipo: 'tentar-de-novo' }))) { c.erro = f.erro.mensagem; anotar(); acabou.add(c.id); } }
          else if (f.etapa === 'aprovacao-pacote') {
            if (app.orquestrador.ocupado(c.id) || (app.carrosseis.pendente(c.id) && !app.carrosseis.erroDasImagens(c.id))) continue;
            delete c.erro; acabou.add(c.id); if (!c.ms) { c.ms = Date.now() - c.inicio; await guardar(c); }
          } else if (f.etapa === 'esperando-estilo' && !comEstilo && !app.desenhista.padrao()) { c.erro = 'Ficou sem estilo.'; anotar(); acabou.add(c.id); }
        }
        const parado = !comEstilo && deles().every(c => acabou.has(c.id));
        if (fila.length && (teto === null || parado)) { do await pedirUm(fila.shift()); while (fila.length && teto === null); continue; }
        if (parado && !fila.length) return;
        await new Promise(r => setTimeout(r, falso ? 200 : 2000));
      }
    }
    const usarPadrao = async e => { if (e && app.desenhista.aprovado(e.id) && app.desenhista.padrao()?.id !== e.id) await pedir('POST', `/api/estilos-de-carrossel/${e.id}/padrao`, {}); };

    // ---- the carousels, with the style of the person when some of them needs it ----
    async function osCarrosseis() {
      const quero = { estilo: osDeHoje, tweets: tem('--tweets') && !temasNovos, 'so-texto': soTexto && !temasNovos, 'temas-novos': temasNovos, video: dono.video === nome }, fila = catalogo.filter(x => quero[x.grupo] && !feito(x.chave));
      for (const n of refazer) if (!andamento.carrosseis[n - 1]) dizer(nome, `não tem o carrossel ${n} pra refazer`);
      fila.push(...catalogo.filter(x => x.grupo !== 'referencia' && refeito(x.chave) && !fila.includes(x) && (!soTexto || visualDo(x) === 'tweet')));
      if (dono.trocas === nome && !feito('tweets-1') && !fila.some(x => x.chave === 'tweets-1')) fila.push(catalogo.find(x => x.chave === 'tweets-1'));
      const deles = () => andamento.carrosseis.filter(c => c.id && c.chave !== 'referencia' && !c.trocas && (!soTexto || c.visual === 'tweet') && !fila.some(x => x.chave === c.chave));
      const precisa = tem('--so-estilos') || (dono.trocas === nome && !app.desenhista.padrao()) || fila.some(x => visualDo(x) === 'estilo') || deles().some(c => c.visual !== 'tweet' && !c.ms);
      await usarPadrao(andamento.estilo);
      // The first carousel is asked right after the style, as whoever is in a hurry does; the others wait their turn.
      if (!andamento.estilo && precisa && podePedir(nome, 'o estilo')) { andamento.estilo = { id: (await pedir('POST', '/api/estilos-de-carrossel', { nome: '' })).id, inicio: Date.now(), ms: null }; anotar(); }
      // The style of the prints is there and would be used while this one is not ready: then this one comes first.
      if (andamento.estilo && !app.desenhista.aprovado(andamento.estilo.id) && app.desenhista.padrao()) { await acompanhar({ estilo: andamento.estilo }); await usarPadrao(andamento.estilo); }
      if (tem('--refazer-legendas')) for (const c of deles()) if (store.carregar(c.id)?.etapa === 'aprovacao-pacote' && podePedir(nome, `as legendas de ${c.pasta}`)) await pedir('POST', rota(c.id, 'legendas'), {});
      await acompanhar({ fila, deles, estilo: andamento.estilo });
      if (soTexto) return;
      for (const c of deles()) if (c.ms && !c.erro) await guardar(c);
      if (andamento.estilo) guardarEstilo(andamento.estilo, 'estilo');
    }

    // ---- a style made from prints, and one carousel in it ----
    async function aReferencia() {
      if (!andamento.referencia) {
        if (!podePedir(nome, 'o estilo a partir dos prints')) return;
        andamento.referencia = { id: (await pedir('POST', '/api/estilos-de-carrossel', { de: 'referencia', nome: '' })).id, inicio: Date.now(), ms: null }; anotar();
      }
      const e = andamento.referencia, caminho = `/api/estilos-de-carrossel/${e.id}`; e.problemas = [];
      if (banco.estilo(e.id)?.rascunho?.estado === 'juntando') {
        for (const arq of prints.slice(app.desenhista.prints(e.id).length)) await mandar(`${caminho}/prints`, fs.readFileSync(arq), path.basename(arq));
        await pedir('POST', `${caminho}/desenhar`, {}); dizer(nome, `${prints.length} prints mandados`);
      }
      await acompanhar({ estilo: e }); if (!app.desenhista.aprovado(e.id)) return;
      const guardados = app.desenhista.prints(e.id).length; if (guardados !== prints.length) e.problemas.push(`o estilo tem ${guardados} print(s), e a pasta tem ${prints.length}`);
      guardarEstilo(e, 'estilo-referencia', true); await usarPadrao(e);
      const deles = () => andamento.carrosseis.filter(c => c.id && c.chave === 'referencia' && !fila.length), fila = feito('referencia') && !refeito('referencia') ? [] : [catalogo.at(-1)];
      await acompanhar({ fila, deles });
      for (const c of deles()) if (c.ms && !c.erro) { await guardar(c); if (app.carrosseis.ler(c.id).estilo?.id !== e.id) { c.problemas.push('saiu em outro estilo, e não no dos prints'); anotar(); } }
      await usarPadrao(andamento.estilo);
    }

    // ---- the changes of the final screen, on one Tweet ----
    const mudouAImagem = (antes, agora, slide) => { const de = v => { const s = v.slides.find(x => x.id === slide); return JSON.stringify([s?.foto, s?.segunda?.foto]); }; return de(antes) !== de(agora); };
    const TROCAS = [
      { nome: 'buscar-outra', titulo: '"Buscar outra" num slide', pedir: (c, v) => ['buscar', { slide: (v.slides.find(s => s.foto) || v.slides[0]).id, texto: 'uma foto de verdade do lugar ou da coisa de que este slide fala, sem texto por cima' }], desfaz: true,
        confere: (antes, v, { corpo }) => (mudouAImagem(antes, v, corpo.slide) ? { resultado: 'trouxe outra imagem' } : { resultado: `ficou com a mesma imagem: ${v.recado || 'sem recado'}`, problemas: v.recado ? [] : ['não trocou a imagem e não disse por quê'] }) },
      { nome: 'outra-historia', titulo: '"Contar outra história"', pedir: () => ['historia', { dica: '' }], desfaz: true,
        confere: (antes, v) => (v.historia !== antes.historia ? { resultado: `contou outra: ${v.historia.replace(/\.$/, '')}`, problemas: v.fatos.length ? [] : ['a história nova não tem fatos'] } : { igual: true, resultado: `não achou outra: ${v.recado || 'sem recado'}`, problemas: v.recado ? [] : ['não trocou a história e não disse por quê'] }) },
      { nome: 'pro-estilo', titulo: '"Trocar o visual" pra Meu estilo', pedir: () => ['visual', { visual: 'estilo' }], desfaz: true, confere: (antes, v) => virou(v, 'estilo') },
      { nome: 'pro-estilo-de-novo', titulo: '"Trocar o visual" pra Meu estilo de novo, pra voltar dele', pedir: () => ['visual', { visual: 'estilo' }], confere: (antes, v) => virou(v, 'estilo') },
      { nome: 'de-volta', titulo: '"Trocar o visual" de volta pro Tweet', pedir: () => ['visual', { visual: 'tweet' }], desfaz: true, confere: (antes, v) => virou(v, 'tweet') },
    ];
    const virou = (v, visual) => ({ resultado: `ficou em ${v.visual === 'tweet' ? 'Tweet' : 'Meu estilo'}, com ${v.slides.length} slides`, problemas: v.visual === visual && v.slides.every(s => (s.tipo === 'tweet') === (visual === 'tweet')) ? [] : ['não ficou no visual pedido'] });
    async function asTrocas() {
      const c = feito('tweets-1'); if (!c?.ms || c.erro) { dizer(nome, 'sem o Tweet pronto, não dá pra fazer as trocas'); return; }
      c.trocas = (c.trocas || []).filter(t => !t.erro); const agora = async () => comoEsta(await ver(c.id), store.carregar(c.id)), esperar = async () => { delete c.erro; await acompanhar({ deles: () => [c] }); return !c.erro; };
      for (const [i, passo] of TROCAS.entries()) {
        let t = c.trocas.find(x => x.nome === passo.nome); if (t?.fim) continue;
        const arqAntes = path.join(dados, `antes-de-${passo.nome}.json`);
        if (!t) {
          if (!podePedir(nome, passo.titulo)) return;
          if (passo.nome.startsWith('pro-estilo') && !app.desenhista.padrao()) { dizer(nome, 'sem estilo aprovado, não dá pra trocar o visual'); naoPedidos.push({ nome, oque: `${passo.titulo} (sem estilo aprovado)` }); return; }
          const antes = await agora(), [acao, corpo] = passo.pedir(c, antes); fs.writeFileSync(arqAntes, JSON.stringify(antes));
          t = { nome: passo.nome, titulo: passo.titulo, pasta: `${i + 1}-${passo.nome}`, acao, corpo, inicio: Date.now(), fim: null, problemas: [] }; c.trocas.push(t); anotar();
        }
        if (!t.pedida) { if (store.carregar(c.id).etapa === 'aprovacao-pacote') { dizer(nome, passo.titulo); await pedir('POST', rota(c.id, t.acao), t.corpo); } t.pedida = true; anotar(); }
        const antes = lerJSON(arqAntes, null);
        if (!t.conferida) {
          if (!await esperar()) t.problemas.push(`parou: ${c.erro}`), t.erro = true;
          else {
            const v = await ver(c.id), r = passo.confere(antes, v, t); t.levou = Date.now() - t.inicio; t.resultado = r.resultado; t.igual = !!r.igual;
            t.problemas.push(...(r.problemas || []), ...guardarCarrossel({ app, id: c.id, v, destino: path.join(prontos, c.pasta, 'trocas', t.pasta) }).problemas);
            if (r.igual) { const mudou = oQueMudou({ ...antes, recado: null }, { ...await agora(), recado: null }); if (mudou.length) t.problemas.push(`disse que nada mudou, mas mudou: ${mudou.join(', ')}`); }
          }
          t.conferida = true; anotar();
        }
        if ((passo.desfaz || t.erro) && !t.igual) {
          // Whoever closed here after "Desfazer" finds the carousel already back.
          if (oQueMudou(antes, await agora()).length) await pedir('POST', rota(c.id, 'desfazer'), {});
          const voltou = await esperar(), mudou = voltou ? oQueMudou(antes, await agora()) : [];
          if (!voltou) t.problemas.push(`depois do Desfazer: ${c.erro}`);
          if (mudou.length) t.problemas.push(`o Desfazer não trouxe de volta ${mudou.join(', ')}`); t.problemas.push(...conferirNoDisco(app, c.id).map(p => `depois do Desfazer, ${p}`));
          t.resultado = `${t.resultado || ''}${!voltou || mudou.length ? '' : '. O Desfazer trouxe tudo de volta'}`;
        }
        t.fim = Date.now(); delete c.erro; anotar(); relatar(); dizer(nome, `${passo.titulo}: ${t.problemas.length ? t.problemas.join('; ') : t.resultado}`); if (t.erro) return;
      }
    }

    try {
      if (!andamento.preparado) {
        await pedir('POST', '/api/marca', pessoa.marca); await mandar('/api/marca/foto', retrato(nome), 'perfil.png');
        const pastaDeFotos = nome === 'plantas' && !andamento.estilo && opcao('--fotos-de-plantas');
        if (pastaDeFotos) for (const f of fs.readdirSync(pastaDeFotos).filter(x => x.endsWith('.jpg')).sort()) await mandar('/api/fotos', fs.readFileSync(path.join(pastaDeFotos, f)), f);
        andamento.preparado = true; anotar();
      }
      app.iniciar();
      // The style in use belongs to who is being made: a carousel of the prints stopped halfway goes on before the others.
      const comPrints = dono.referencia === nome ? [aReferencia] : [], noMeio = andamento.referencia && !feito('referencia')?.ms;
      for (const parte of [...(noMeio ? comPrints : []), osCarrosseis, ...(noMeio ? [] : comPrints), ...(dono.trocas === nome ? [asTrocas] : [])]) await parte();
      if (dono.trocas === nome) { andamento.trocasQueFaltam = TROCAS.filter(p => !feito('tweets-1')?.trocas?.some(t => t.nome === p.nome && t.fim && !t.erro)).map(p => p.titulo); anotar(); }
    } finally { clearInterval(vivo); apps.delete(app); if (!saindo) await app.fechar(); }
  }

  const vao = so.filter(n => praTodos || Object.values(dono).includes(n)), fins = await Promise.allSettled(vao.map(umaPessoa));
  fins.forEach((f, i) => { if (f.status === 'rejected') console.error(`${vao[i]}:`, f.reason); });
  const { texto, ruim } = relatar(); console.log(`\n${texto}\nPra ler: ${path.join(base, 'leitura.html')}`);
  process.exit(ruim || fins.some(f => f.status === 'rejected') ? 1 : 0);
}
