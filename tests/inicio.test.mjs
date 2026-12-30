import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lerInicio, marcarGuiaVisto, marcarNovidadeVista, marcarSalaAberta } from '../lib/inicio.mjs';
import { criarRotasIdeias } from '../lib/rotas-ideias.mjs';
import { QUANTOS_ANGULOS } from '../lib/angulos.mjs';
import { MAX_PRINTS, MIN_PRINTS } from '../lib/carrossel.mjs';
import { LIMITE_COM_IMAGEM, LIMITE_SEM_IMAGEM } from '../lib/tweet.mjs';
import { comHora } from '../lib/calendario.mjs';
import { ATRASO_MAXIMO_MS, MARGEM_YOUTUBE_MS } from '../lib/ficha.mjs';
import { DUVIDAS, duvidasDe } from '../src/duvidas.js';
import { PASSOS } from '../src/guia.js';

const pasta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-inicio-'));

test('o convite vale até a primeira sala aberta, também pra quem já viu o guia', () => {
  const novo = path.join(pasta(), 'nova'), antigo = pasta();
  assert.equal(lerInicio(novo).convite, true);
  fs.writeFileSync(path.join(antigo, 'inicio.json'), JSON.stringify({ guiaVistoEm: '2026-11-20T10:00:00.000Z', novidade: '0.8.0' }));
  assert.equal(lerInicio(antigo).convite, true, 'quem já usa também vê uma vez');
  marcarSalaAberta(antigo); assert.deepEqual(lerInicio(antigo), { guia: true, novidade: true, convite: false, abertura: false, tema: 'escuro', som: false }, 'abrir uma sala não conta como ler o aviso');
  const gravado = fs.readFileSync(path.join(antigo, 'inicio.json'), 'utf8'); marcarSalaAberta(antigo);
  assert.equal(fs.readFileSync(path.join(antigo, 'inicio.json'), 'utf8'), gravado, 'abrir outra sala não grava de novo');
  marcarGuiaVisto(antigo); marcarNovidadeVista(antigo); assert.equal(lerInicio(antigo).convite, false, 'rever o guia não traz o convite de volta');
  marcarSalaAberta(novo); assert.deepEqual([lerInicio(novo).convite, lerInicio(novo).guia], [false, false]);
});

test('POST /api/convite grava que a primeira sala já abriu', async () => {
  const dados = pasta(), atender = criarRotasIdeias({ pesquisador: {}, banco: {}, config: { dados } });
  assert.deepEqual(await atender('POST', '/api/convite', async () => ({})), { status: 200, corpo: { ok: true } });
  assert.equal(lerInicio(dados).convite, false);
});

// ---- the notice of the news: only for who saw the guide of before ----
const comInicio = d => { const dados = pasta(); fs.writeFileSync(path.join(dados, 'inicio.json'), typeof d === 'string' ? d : JSON.stringify(d)); return dados; }, VIU = { guiaVistoEm: '2026-11-20T10:00:00.000Z' };
test('quem vem da 0.11.0, da 0.9.0 ou de antes vê a novidade uma vez e não refaz o guia', () => {
  for (const [de, antes] of [['0.11.0', { ...VIU, novidade: '0.11.0' }], ['0.9.0', { ...VIU, novidade: '0.9.0' }], ['0.8.0', { ...VIU, novidade: '0.8.0' }], ['de antes, sem ter lido aviso nenhum', VIU], ['0.9.0, no modo claro e com uma sala já aberta', { ...VIU, novidade: '0.9.0', tema: 'claro', salaAbertaEm: '2026-12-24T10:00:00.000Z' }]]) {
    const dados = comInicio(antes); assert.deepEqual([lerInicio(dados).guia, lerInicio(dados).novidade], [true, true], de);
    marcarNovidadeVista(dados); const uma = fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8'); marcarNovidadeVista(dados); assert.deepEqual([lerInicio(dados).guia, lerInicio(dados).novidade], [true, false], de); assert.equal(fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8'), uma, `${de}: marcar de novo não muda nada`);
    const { novidade, ...resto } = JSON.parse(fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8')), { novidade: _, ...tinha } = antes; assert.deepEqual(resto, tinha, `${de}: o que já estava lá fica`);
  }
});
test('quem chega agora vê o guia, e não a novidade; rever o guia até o fim também conta como ler', () => {
  const novo = path.join(pasta(), 'nova'); assert.deepEqual([lerInicio(novo).guia, lerInicio(novo).novidade], [false, false]);
  marcarGuiaVisto(novo); assert.deepEqual([lerInicio(novo).guia, lerInicio(novo).novidade], [true, false]);
  const antigo = comInicio({ ...VIU, novidade: '0.9.0' }); marcarGuiaVisto(antigo); assert.equal(lerInicio(antigo).novidade, false);
  assert.deepEqual(lerInicio(comInicio('{')), { guia: false, novidade: false, convite: true, abertura: false, tema: 'escuro', som: false }, 'arquivo estragado: é como quem chega agora');
});

// ---- the texts say what the screen does ----
// Only what the screen is made of: no comments, and neither the guide nor the Dúvidas, which are texts about it. A name has to be whole
// ("Abrir" is not in "aoAbrir").
const semComentarios = t => t.replace(/(^|[\s;{}(,])\/\/.*$/gm, '$1').replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '');
const TELA = [...fs.readdirSync('src').filter(f => f.endsWith('.js') && !['duvidas.js', 'guia.js'].includes(f)).map(f => path.join('src', f)), 'src/shell.html', 'lib/estimativa.mjs', 'lib/esperando.mjs'].map(f => semComentarios(fs.readFileSync(f, 'utf8'))).join('\n');
const naTela = (nome, tela = TELA) => new RegExp(`(?<![\\p{L}\\p{N}_$-])${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_$-])`, 'u').test(tela);
test('Dúvidas: as perguntas da tela nova, e todo nome em negrito existe na tela', () => {
  const todas = duvidasDe(true).flatMap(([, itens]) => itens).concat(DUVIDAS.flatMap(([, itens]) => itens)), perguntas = todas.map(([p]) => p);
  for (const p of ['Como eu abro uma sala?', 'Como uso o estilo de um vídeo que já fiz?', 'O tempo que falta é exato?', 'Como troco pro modo claro?']) assert.ok(perguntas.includes(p), p);
  for (const la of [true, false]) { const l = duvidasDe(la).flatMap(([, itens]) => itens.map(([p]) => p)); assert.equal(new Set(l).size, l.length); }
  for (const [p, r] of todas) for (const [, nome] of r.matchAll(/<b>(.*?)<\/b>/g)) assert.ok(naTela(nome), `${p}: “${nome}” não está na tela`);
});
test('a conferência dos nomes acusa um botão que mudou de nome', () => {
  for (const nome of ['Abrir', 'Usar este estilo', 'Modo claro', 'Escolher do zero', 'Voltar e mudar', 'Cancelar a edição']) {
    assert.ok(naTela(nome), nome); const mudou = TELA.replace(new RegExp(`(?<=[>'"\`‹ ])${nome}(?=[<'" ‹›\`])`, 'g'), 'Outro nome'); assert.ok(!naTela(nome, mudou), `“${nome}” trocado na tela devia ser acusado`);
  }
  assert.ok(!naTela('Botão antigo', semComentarios("const x = 1; // Botão antigo\n// Botão antigo\n/* Botão antigo */")), 'comentário não conta'); assert.ok(!naTela('Abrir', 'aoAbrir() abrirSala Abrirá'), 'pedaço de outra palavra não conta');
});
// ---- the 0.9.0: what the answers promise is what the code does ----
const resposta = p => DUVIDAS.flatMap(([, itens]) => itens).find(([q]) => q === p)?.[1] || '', shell = fs.readFileSync('src/shell.html', 'utf8');
const AVISO = /<div id="novidade"[\s\S]*?<\/ul>/.exec(shell)?.[0] || '';
test('Dúvidas: as perguntas dos carrosséis da 0.9.0, com os números do código', () => {
  for (const p of ['Tweet ou Meu estilo: qual eu escolho?', 'De onde vem a história do Tweet?', 'Posso usar qualquer imagem da internet?', 'Como faço um carrossel de um vídeo que já editei?', 'Como copio o jeito de um carrossel que eu gosto?', 'Quanto posso escrever nos campos?', 'Quanto tempo leva e quanto gasta?', 'Preciso conferir antes de postar?']) assert.ok(resposta(p), p);
  assert.ok(resposta('Quanto posso escrever nos campos?').includes(`${LIMITE_SEM_IMAGEM} letras sem imagem e ${LIMITE_COM_IMAGEM} com imagem`)); assert.ok(resposta('Como copio o jeito de um carrossel que eu gosto?').includes(`de ${MIN_PRINTS} a ${MAX_PRINTS} prints`));
  assert.match(resposta('Preciso conferir antes de postar?'), /^Precisa\..*rascunho.*trocar um ou outro slide/);
  assert.ok(!DUVIDAS.flatMap(([, i]) => i).some(([p, r]) => /primeiro carrossel demora/.test(p) || /nome e o seu e-mail não vão/.test(r)), 'o Tweet não espera estilo, e o nome aparece na imagem que a IA olha');
});
test('Dúvidas: o que a revisão achou de falso ou incompleto não volta', () => {
  const diz = (p, ...res) => { for (const re of res) assert.match(resposta(p), re, p); };
  diz('Quanto tempo leva e quanto gasta?', /levou de 5 a 12 minutos\. Com um texto colado ou um vídeo, de 2 a 5\./); diz('Como eu atualizo a Oficina?', /^Feche a Oficina antes de atualizar/); assert.doesNotMatch(resposta('Quanto tempo leva e quanto gasta?'), /uma vez só/);
  diz('Os meus dados vão pra algum lugar?', /respondeu no perfil, com o seu @/, /vídeo inteiro só sai daqui se você publicar pela Oficina: aí ele vai pro Zernio\./);
  for (const p of ['De onde vem a história do Tweet?', 'Posso usar qualquer imagem da internet?']) diz(p, /Antes de aprovar, .*<b>De onde veio<\/b>/); // the approved carousel does not show it any more
  diz('De onde vem a história do Tweet?', /o carrossel fica como estava/, /saiu melhor quando a pessoa colou uma história dela, em <b>Colar um texto<\/b>/); diz('Posso usar qualquer imagem da internet?', /<b>Colar um link<\/b>/);
  diz('Posso usar a minha fonte, o meu logo e as minhas fotos?', /A fonte entra no próximo estilo/, /O logo novo já entra no próximo carrossel, se o estilo tiver lugar pra ele/);
  diz('Quanto posso escrever nos campos?', /No <b>Meu estilo<\/b>, muda em cada campo/, /A letra não diminui/);
});
// ---- since the 0.10.0 ----
test('o aviso da 0.12.0: até cinco linhas, com as redes primeiro e o que a 0.11.0 trouxe, pra quem pulou ela', () => {
  const linhas = [...AVISO.matchAll(/<li>(.*?)<\/li>/g)].map(([, l]) => l); assert.ok(linhas.length >= 3 && linhas.length <= 5, `${linhas.length} linhas`);
  assert.match(linhas[0], /chefe.*<b>Conexões<\/b>.*<b>Entrar com o Zernio<\/b>.*duas primeiras são grátis, e a terceira pede cartão/); assert.match(linhas[1], /^Calendário.*<b>Postagem<\/b>.*<b>Calendário<\/b>/); assert.match(linhas[2], /^Três roteiros/);
  for (const re of [/^Três roteiros/, /chefe.*<b>Estratégia<\/b>/, /não usa mais o Apify/, /chave.*foi apagada deste computador/]) assert.ok(linhas.some(l => re.test(l)), String(re));
  for (const [, nome] of AVISO.matchAll(/<b>(.*?)<\/b>/g)) assert.ok(naTela(nome, TELA.replace(AVISO, '')), `“${nome}” não está na tela`);
});
test('Dúvidas: os três roteiros, a estratégia do mês e a Pesquisa sem views', () => {
  const diz = (p, ...res) => { for (const re of res) assert.match(resposta(p), re, p); };
  assert.equal(QUANTOS_ANGULOS, 3); diz('Por que aparecem três roteiros?', /escreve os três de uma vez, num pedido só/, /<b>Outros ângulos<\/b>/, /sem gastar de novo/, /meio minuto/);
  diz('Preciso conferir o roteiro antes de gravar?', /^Precisa\./, /rascunho/, /imposto, lei, saúde e dinheiro/, /em voz alta/);
  diz('Como mudo o foco do meu conteúdo?', /aba <b>Estratégia<\/b>/, /Só vale depois que você clicar em <b>Aprovar o plano<\/b>/, /Manter não gasta nada/);
  diz('Por que as ideias não mostram mais as views?', /serviço pago/, /<b>Sinal<\/b>/, /ideias antigas continuam com os números/);
  assert.doesNotMatch(JSON.stringify([DUVIDAS, PASSOS]), /apify/i, 'quem chega agora não precisa saber o que era');
});
test('Dúvidas: o calendário, o que publica de verdade e o que passou do dia', () => {
  const diz = (p, ...res) => { for (const re of res) assert.match(resposta(p), re, p); };
  diz('Como programo os meus posts?', /<b>Calendário<\/b>/, /arraste/, /<b>Marcar data<\/b>/, /<b>Programar conteúdo<\/b>/, /18h/, /<b>Desfazer<\/b>/);
  assert.match(comHora('2026-12-30', null, new Date(2026, 11, 25, 12).getTime()), new RegExp(`^${new Date(2026, 11, 30, 18).toISOString()}$`), 'as 18h da resposta');
  diz('Marcar um dia publica sozinho?', /^Não\. O dia é só um plano/, /aprovação já abre em <b>Agendar<\/b>/, /<b>Agendado pra<\/b>.*com a Oficina fechada/, /<b>Hora de postar<\/b>, se ela estiver aberta/);
  assert.equal(ATRASO_MAXIMO_MS, 10 * 60_000); diz('Passou do dia e o post não saiu. O que eu faço?', /^Nada é remarcado nem publicado sozinho/, /<b>Passou do dia<\/b>/, /<b>Mudar data<\/b>/, /<b>Remarcar<\/b>/, /mais de 10 minutos.*<b>Voltar pra aprovação<\/b>/);
  diz('O que é Sem confirmação?', /mais de uma hora/, /<b>Já saiu<\/b>/, /<b>Voltar pra aprovação<\/b>/, /<b>Não saiu<\/b>.*continua lá/, /um dia depois.*pergunta antes de voltar/); assert.ok(naTela('Sem confirmação'));
  diz('O que é No ar (envio anterior)?', /<b>Já saiu<\/b>.*números/, /<b>Publicar mesmo assim<\/b>.*duas vezes/); diz('Marcar um dia publica sozinho?', /<b>Deixar como está<\/b>: ela não cancela mais/); diz('As minhas redes não carregaram. O que eu faço?', /de novo sozinha/, /<b>Voltar e mudar<\/b>/); diz('Posso mudar o carrossel depois de aprovar?', /Num vídeo também/);
  diz('Posso fechar a Oficina no meio do trabalho?', /uns 3 minutos e clicar em <b>Tentar de novo<\/b>.*mais de 10/); assert.match(PASSOS.find(p => p.sala === 'postagem').voce, /calendário/);
});
test('Dúvidas: ligar as redes, o preço de cada serviço, o login que acaba, a rede parada e o TikTok sem legenda', () => {
  const diz = (p, ...res) => { for (const re of res) assert.match(resposta(p), re, p); };
  diz('Preciso pagar alguma coisa a mais?', /duas primeiras redes são grátis/, /terceira pede cartão/, /No X, ele cobra cada post/); diz('Como eu ligo as minhas redes?', /<b>Entrar com o Zernio<\/b>/, /Criador ou Empresa/, /Connections/, /<b>A página fechou ou não abriu\?<\/b>/, /servidor/);
  diz('Eu publicava por outro serviço. E agora?', /só pelo Zernio/, /continua marcado lá/, /<b>Prontos<\/b>/, /<b>Entrar com o Zernio<\/b>/); diz('A Oficina pediu pra entrar de novo no Zernio. Por quê?', /30 dias/, /mesma conta/); diz('O vídeo chegou no TikTok sem a legenda. É assim mesmo?', /<b>Copiar legenda<\/b>/, /carrossel chega com a legenda/);
  assert.ok(naTela('Ligar a rede de novo')); assert.equal(MARGEM_YOUTUBE_MS, 20 * 60_000); diz('Marcar um dia publica sozinho?', /até 20 minutos antes/);
});
test('o aviso, o guia e as Dúvidas: sem travessão e sem promessa', () => {
  assert.match(AVISO, /<li>/);
  for (const t of [AVISO, ...[true, false].flatMap(la => duvidasDe(la).flatMap(([, i]) => i.flat())), ...PASSOS.flatMap(p => [p.titulo, p.texto, p.voce || '', p.la?.texto || '', p.la?.voce || ''])]) assert.doesNotMatch(t, /[—–]|\bsempre\b|perfeit|garanti/i, t);
});
test('o guia não diz que o primeiro carrossel precisa de um estilo', () => {
  const de = s => PASSOS.find(p => p.sala === s); assert.doesNotMatch(de('edicao').voce, /primeiro carrossel/); assert.match(de('edicao').voce, /prints/); assert.match(de('roteiro').texto, /Tweet que parte de um tema ou de uma ideia, .*história real/); assert.match(PASSOS.at(-1).texto, /vídeo de Prontos também vira carrossel/);
});
test('o guia conta dos três jeitos de gravar e da estratégia, e não promete outros serviços pra ligar', () => {
  const de = s => PASSOS.find(p => p.sala === s); assert.match(de('roteiro').texto, /três jeitos de gravar/); assert.match(de('cerebro').voce, /estratégia do mês/); assert.doesNotMatch(de('cerebro').voce, /outros serviços/);
});
test('o guia ensina a abrir cada sala', () => {
  for (const p of PASSOS.filter(x => x.sala && x.sala !== 'cerebro')) assert.match(p.voce, /^Depois do guia, clique na sala pra abrir\. /, p.sala);
  assert.match(PASSOS.find(p => p.sala === 'cerebro').voce, /^Clique em mim/, 'o chefe não é uma sala: a janela dele abre clicando nele');
});
