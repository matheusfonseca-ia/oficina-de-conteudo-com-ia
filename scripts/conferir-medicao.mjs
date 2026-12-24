// The measuring of the slides against the real HyperFrames: a good style in the eight kinds (nothing to complain about),
// slides spoiled on purpose (each one must be caught for its own reason) and the two inputs that usually break things. Then the same for the Tweet.
// node scripts/conferir-medicao.mjs [folder to keep the pictures in]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { limparSlide, TIPOS } from '../lib/carrossel.mjs';
import { ESTILO_DO_TWEET } from '../lib/desenho-do-tweet.mjs';
import { lerEstilo } from '../lib/pagina-de-slides.mjs';
import { lerPNG } from '../lib/png.mjs';
import { renderizar } from '../lib/render-slides.mjs';
import { textoDe } from '../lib/testar-estilo.mjs';
import { letrasDoTweet, LIMITE_COM_IMAGEM, LIMITE_SEM_IMAGEM } from '../lib/tweet.mjs';
import { fazerPNG } from '../tests/fixtures/png.mjs';

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-medicao-')), imagens = path.join(raiz, 'imagens'), pastaEstilo = path.join(raiz, 'estilo'), pastaSaida = process.argv[2] ? path.resolve(process.argv[2]) : path.join(raiz, 'slides');
let falhas = 0; const ok = (certo, nome, extra = '') => { console.log(`${certo ? '✓' : '✗'} ${nome}${certo ? '' : ` ${extra}`}`); if (!certo) falhas++; };
try {
  // ---- Images: a wide one, a small one, and a photo lying down that says "turn me 90°" (as phones write it)
  fs.mkdirSync(imagens, { recursive: true });
  fs.writeFileSync(path.join(imagens, 'larga.png'), fazerPNG(1400, 1000, (x, y) => [60 + (x >> 4), 90 + (y >> 5), 120]));
  fs.writeFileSync(path.join(imagens, 'pequena.png'), fazerPNG(200, 200, x => [x, 120, 90]));
  fs.writeFileSync(path.join(imagens, 'estragada.png'), 'isto não é uma imagem');
  // As stored: left half red, right half blue. Turned 90° clockwise: red on top, blue at the bottom.
  const deitada = path.join(raiz, 'deitada.png'); fs.writeFileSync(deitada, fazerPNG(1600, 1200, x => (x < 800 ? [220, 20, 20] : [20, 20, 220])));
  const jpg = path.join(raiz, 'deitada.jpg'); spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', deitada, '-q:v', '2', jpg]);
  const tiff = Buffer.from('4d4d002a00000008000101120003000000010006000000000000', 'hex'), exif = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]), app1 = Buffer.alloc(4); app1.writeUInt16BE(0xffe1, 0); app1.writeUInt16BE(exif.length + 2, 2);
  const cru = fs.readFileSync(jpg); fs.writeFileSync(path.join(imagens, 'celular.jpg'), Buffer.concat([cru.subarray(0, 2), app1, exif, cru.subarray(2)]));

  // ---- The style of the tests, and rules that spoil only the slides that ask for them
  fs.cpSync(path.join(import.meta.dirname, '..', 'tests', 'fixtures', 'estilo-de-carrossel'), pastaEstilo, { recursive: true });
  fs.appendFileSync(path.join(pastaEstilo, 'estilo.css'), `
.frase.alinhar-direita .texto { margin-top: -110px; }
.frase.alinhar-centro .texto { font-size: 20px; }
.foto.alinhar-direita .visual { transform: scaleX(1.3); }
.frase.alinhar-esquerda .fio { position: absolute; top: 80px; left: 60px; width: 900px; height: 700px; z-index: 2; background: var(--cor-fundo); }
.capa.alinhar-direita .texto { display: none; }
.passos.alinhar-direita .itens li + li { font-size: 0; }
.capa.alinhar-centro .titulo { width: 320px; overflow-wrap: anywhere; }
.chamada.alinhar-direita .titulo { transform: scale(.25); transform-origin: 0 0; }`);
  const dados = JSON.parse(fs.readFileSync(path.join(pastaEstilo, 'estilo.json'), 'utf8'));
  dados.combinacoes.push({ nome: 'Apagada', fundo: '#f4efe4', texto: '#b9b2a4', destaque: '#1c1a17', apoio: '#f4efe4' });
  fs.writeFileSync(path.join(pastaEstilo, 'estilo.json'), JSON.stringify(dados));
  const { estilo, recusados } = lerEstilo(pastaEstilo);
  ok(!recusados.length, 'o estilo de teste passa no limpador', recusados.join('\n'));

  const foto = (arquivo, largura, altura) => ({ arquivo, largura, altura }), { exemplos } = estilo.dados, desenho = '<svg viewBox="0 0 400 200"><rect x="20" y="90" width="80" height="90" fill="var(--cor-destaque)"/><rect x="140" y="50" width="80" height="130" fill="var(--cor-texto)"/><rect x="260" y="20" width="80" height="160" fill="var(--cor-destaque)"/></svg>';
  const casos = [
    ...Object.keys(TIPOS).map(tipo => ({ nome: `${tipo}, certo`, slide: { tipo, campos: exemplos[tipo], ...(tipo === 'foto' ? { imagem: foto('larga.png', 1400, 1000) } : tipo === 'numero' ? { desenho } : {}), ajustes: { cor: ['frase', 'chamada'].includes(tipo) ? 1 : 0 } } })),
    { nome: 'título comprido demais', espera: 'cortado', slide: { tipo: 'capa', campos: { titulo: 'Um título que não acaba nunca '.repeat(16) } } },
    { nome: 'autor em cima da frase', espera: 'sobreposto', slide: { tipo: 'frase', campos: exemplos.frase, ajustes: { alinhamento: 'direita' } } },
    { nome: 'letra de 20 px', espera: 'letra-pequena', slide: { tipo: 'frase', campos: exemplos.frase, ajustes: { alinhamento: 'centro' } } },
    { nome: 'letra clara em fundo claro', espera: 'contraste', slide: { tipo: 'capa', campos: exemplos.capa, ajustes: { cor: 2 } } },
    { nome: 'imagem esticada', espera: 'imagem-esticada', slide: { tipo: 'foto', campos: exemplos.foto, imagem: foto('larga.png', 1400, 1000), ajustes: { alinhamento: 'direita' } } },
    { nome: 'imagem pequena', espera: 'imagem-pequena', slide: { tipo: 'foto', campos: exemplos.foto, imagem: foto('pequena.png', 200, 200) } },
    { nome: 'imagem com o arquivo estragado', espera: 'imagem-quebrada', slide: { tipo: 'foto', campos: exemplos.foto, imagem: foto('estragada.png', 1400, 1000) } },
    { nome: 'bloco na frente da frase', espera: 'sobreposto', slide: { tipo: 'frase', campos: exemplos.frase, ajustes: { alinhamento: 'esquerda' } } },
    { nome: 'apoio que o estilo não mostra', espera: 'sumiu', slide: { tipo: 'capa', campos: exemplos.capa, ajustes: { alinhamento: 'direita' } } },
    { nome: 'passos com letra de tamanho zero', espera: 'sumiu', slide: { tipo: 'passos', campos: exemplos.passos, ajustes: { alinhamento: 'direita' } } },
    { nome: 'letra grande encolhida depois', espera: 'letra-pequena', slide: { tipo: 'chamada', campos: exemplos.chamada, ajustes: { alinhamento: 'direita' } } },
    { nome: 'link de 90 letras sem espaço', espera: 'cortado', slide: { tipo: 'capa', campos: { titulo: `https://exemplo.com/${'a'.repeat(70)}` } } },
    { nome: 'palavra partida no meio', espera: 'cortado', slide: { tipo: 'capa', campos: { titulo: 'Acompanhamento' }, ajustes: { alinhamento: 'centro' } } },
    { nome: 'palavra com hífen que muda de linha no hífen', slide: { tipo: 'capa', campos: { titulo: 'Pré-guia' }, ajustes: { alinhamento: 'centro' } } },
    { nome: 'texto com cara de código e emoji', slide: { tipo: 'frase', campos: { frase: '<script>x</script> 🚀 & "aspas"' } } },
    { nome: 'foto de celular deitada', slide: { tipo: 'foto', campos: exemplos.foto, imagem: foto('celular.jpg', 1200, 1600) } },
  ];
  const slides = casos.map((c, i) => limparSlide(c.slide, `s${i}`)), t0 = Date.now();
  const r = await renderizar({ estilo, slides, fixos: { arroba: '@ana.teste', logo: null }, posicoes: slides.map((_, i) => i + 1), total: slides.length, pastaSaida, pastaImagens: imagens });
  ok(r[Object.keys(TIPOS).indexOf('foto')].caixa?.every(n => n > 300) && r[Object.keys(TIPOS).indexOf('capa')].caixa === null, 'a medição diz o espaço da imagem no slide, e nada quando não tem', JSON.stringify(r.map(x => x.caixa)));
  casos.forEach((c, i) => { const codigos = [...new Set(r[i].defeitos.map(d => d.codigo))].join(); ok(codigos === (c.espera || ''), `${c.nome}: ${c.espera || 'nenhum defeito'}`, JSON.stringify(r[i].defeitos)); });
  const png = lerPNG(fs.readFileSync(path.join(pastaSaida, `${r.at(-1).digital}.png`)));
  ok(png.largura === 1080 && png.altura === 1350, 'imagem com 1080 × 1350');
  const ponto = (x, y) => [...png.dados.subarray((y * png.largura + x) * png.canais, (y * png.largura + x) * png.canais + 3)];
  ok(ponto(100, 110)[0] > 180 && ponto(100, 110)[2] < 80, 'foto deitada pela marcação do celular sai em pé', JSON.stringify(ponto(100, 110)));
  console.log(`${slides.length} slides em ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  // ---- The Tweet. A red frame on each image tells whether it came out whole.
  const VERMELHO = [220, 20, 20], quadro = (nome, l, a, cor) => { fs.writeFileSync(path.join(imagens, nome), fazerPNG(l, a, (x, y) => (Math.min(x, y, l - 1 - x, a - 1 - y) < l * 0.04 ? VERMELHO : cor))); return foto(nome, l, a); };
  const deitadaT = quadro('t-deitada.png', 1840, 1040, [40, 90, 160]), emPe = quadro('t-em-pe.png', 1000, 1800, [40, 130, 90]), quadrada = quadro('t-quadrada.png', 1300, 1300, [200, 150, 60]), faixa = quadro('t-faixa.png', 2000, 500, [90, 60, 140]);
  // The same 800 px picture twice: only the name says that one came from the internet. And two small ones, side by side.
  const daWeb = quadro('web-0123456789ab.png', 800, 500, [40, 90, 160]), doAluno = quadro('t-800.png', 800, 500, [40, 90, 160]), daWebNoPar = quadro('web-ba9876543210.png', 500, 480, [40, 130, 90]), doAlunoNoPar = quadro('t-500.png', 500, 480, [40, 130, 90]);
  // Exactly `n` letters in `k` short paragraphs, one word of each in bold.
  const paragrafos = (n, k) => { const cada = Math.floor((n - 2 * (k - 1)) / k); return Array.from({ length: k }, (_, i) => textoDe(i ? cada : n - 2 * (k - 1) - cada * (k - 1), i * 5).replace(/ (\S+)/, ' **$1**')).join('\n\n'); };
  const cheio = paragrafos(LIMITE_SEM_IMAGEM, 5), comImagem = paragrafos(LIMITE_COM_IMAGEM, 3), t = (nome, texto, resto = {}) => ({ nome, ...resto, slide: { tipo: 'tweet', campos: { texto }, imagem: resto.imagem, segunda: resto.segunda } });
  ok(letrasDoTweet(cheio) === LIMITE_SEM_IMAGEM && letrasDoTweet(comImagem) === LIMITE_COM_IMAGEM, 'os textos de teste do Tweet têm o tamanho do limite');
  const tweets = [
    t('curto', 'Uma padaria de bairro vendeu **300 bolos** em um dia.'), t(`${LIMITE_SEM_IMAGEM} letras sem imagem`, cheio),
    t(`${LIMITE_COM_IMAGEM} letras e imagem deitada`, comImagem, { imagem: deitadaT }), t(`${LIMITE_COM_IMAGEM} letras e imagem em pé`, comImagem, { imagem: emPe }), t(`${LIMITE_COM_IMAGEM} letras e imagem quadrada`, comImagem, { imagem: quadrada }), t(`${LIMITE_COM_IMAGEM} letras e duas imagens`, comImagem, { imagem: deitadaT, segunda: emPe }),
    t('600 letras com imagem', paragrafos(600, 6), { imagem: quadrada, espera: 'O texto não coube com a imagem.' }), t('900 letras sem imagem', paragrafos(900, 9), { espera: 'O texto não coube no slide.' }),
    t('imagem que fica com menos de 320 px de altura', 'Oi', { imagem: faixa, espera: 'A imagem ficou baixa demais no slide. Use uma menos larga.' }), t('negrito que não fechou', 'Isso **não fecha', { espera: 'Tem um negrito que não fechou.' }),
    t('palavra de 80 letras', `Olha: ${'a'.repeat(80)}`, { espera: `O texto tem uma palavra partida no meio: "${'a'.repeat(40)}".` }), t('só emoji', '👩🏽‍🍳 🇧🇷 1️⃣ 🚀'), t('texto com cara de código', '<b>x</b> <script>y</script> & "aspas" **a** **b**\n1️⃣ um\n2️⃣ dois'),
    t('imagem da internet de 800 px', 'Oi', { imagem: daWeb }), t('foto do aluno de 800 px', 'Oi', { imagem: doAluno, espera: 'A imagem é pequena pra esse espaço e vai sair sem nitidez.' }),
    t('par com a segunda da internet', 'Oi', { imagem: deitadaT, segunda: daWebNoPar }), t('par com a primeira da internet e a segunda do aluno', 'Oi', { imagem: daWebNoPar, segunda: doAlunoNoPar, espera: 'A segunda imagem é pequena pra esse espaço e vai sair sem nitidez.' }),
  ];
  const doTweet = await renderizar({ estilo: ESTILO_DO_TWEET, slides: tweets.map((c, i) => limparSlide(c.slide, `t${i}`)), fixos: { arroba: '@nome.de.perfil_bem_grande_de30', logo: null, nome: 'Doceria e Confeitaria Artesanal da Ana Teste e Filhas', foto: null, recorte: null }, posicoes: tweets.map((_, i) => i + 1), total: tweets.length, pastaSaida, pastaImagens: imagens });
  tweets.forEach((c, i) => { const motivos = doTweet[i].defeitos.map(d => d.motivo).join(' | '); ok(motivos === (c.espera || ''), `Tweet, ${c.nome}: ${c.espera || 'nenhum defeito'}`, motivos); });
  // Where the red of the frame starts and ends, on each side: the whole image, with its own proportion, and centred.
  const daImagem = i => { const p = lerPNG(fs.readFileSync(path.join(pastaSaida, `${doTweet[i].digital}.png`))); let [x1, y1, x2, y2] = [1e4, 1e4, 0, 0]; for (let y = 0; y < p.altura; y++) for (let x = 0; x < p.largura; x++) { const o = (y * p.largura + x) * p.canais; if (p.dados[o] > 200 && p.dados[o + 1] < 40 && p.dados[o + 2] < 40) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); } } return { largura: x2 - x1 + 1, altura: y2 - y1 + 1, centro: (x1 + x2 + 1) / 2, fim: y2 }; };
  for (const [i, im] of [[2, deitadaT], [3, emPe], [4, quadrada]]) {
    const m = daImagem(i); ok(Math.abs(m.largura / m.altura - im.largura / im.altura) < 0.02 && Math.abs(m.centro - 540) <= 1 && m.largura <= 920 && m.altura <= 640 && m.altura >= 319 && m.fim <= 1261, `Tweet, ${tweets[i].nome}: inteira, centralizada e dentro do espaço (${m.largura} × ${m.altura})`, JSON.stringify(m));
  }
  if (process.argv[2]) for (const [prefixo, l] of [['', r], ['tweet-', doTweet]]) l.forEach((x, i) => fs.renameSync(path.join(pastaSaida, `${x.digital}.png`), path.join(pastaSaida, `${prefixo}${String(i + 1).padStart(2, '0')}.png`)));
} finally { fs.rmSync(raiz, { recursive: true, force: true }); }
if (falhas) { console.error(`${falhas} conferência(s) falharam.`); process.exit(1); }
