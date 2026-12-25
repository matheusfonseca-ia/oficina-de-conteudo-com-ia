// Smoke test of the scripts by angle, on the screens: the three columns in each size, choosing, changing one of them, using one as a style, the
// others of a chosen video (to read, to change to, to become another video), the video from 0.9.0, "Ver outros ângulos" (it works, it fails, giving
// up), the ideas of the Pesquisa and the reading window with its tabs. What the Roteiro writes is held here, to look at the screen meanwhile.
// `--capturas=pasta` leaves the pictures there, in the two modes. Fake Claude, temp data folder, real Chrome/Edge.
import fs from 'node:fs';
import path from 'node:path';
import { roteirosDe } from '../lib/angulos.mjs';
import { abrir, abrirNaSala, capturas, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('angulos'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4'));
process.env.OFC_TEST_MP4 = MP4; process.env.OFC_TEST_CONTEXTO = '{}';
const { app, page: p, ok, ate, url, terminar } = await abrir({ dados });
const { store, postagem, por, falha } = fichasDeTeste(app, dados, MP4, '{}'), { nota, clicar, foco, aberta, cabe, caixa, clicarDuasVezes, etapaNaTela } = ferramentas({ nome: 'angulos', store, ok, ate, url }), captar = capturas(p, 'fumaca-angulos');
const S = '#sec-roteiro', L = '#leitura', texto = s => p.innerText(s), quantos = s => p.locator(s).count(), avisou = (t, msg) => ate(p.waitForSelector(`#aviso:not([hidden]):has-text("${t}")`), msg);
const ficha = id => store.carregar(id), coluna = a => `${S} .angulo[data-parte="${a}"]`, nele = (acao, a) => `${coluna(a)} [data-acao="${acao}"]`;

// ---- what the room writes, when this test lets it ----
const rot = (titulo, gancho, desenvolvimento, cta, duracaoSegundos) => ({ titulo, gancho, desenvolvimento, cta, duracaoSegundos });
const HISTORIA = rot('O cliente que sumiu por R$ 200', 'Perdi um cliente bom por causa de R$ 200 que eu tive vergonha de cobrar.', ['Era março, eu tinha acabado de entregar um site e ele falou "te pago na sexta". A sexta passou. Eu vi, e fiquei quieto.', 'Na outra semana ele mandou mensagem pedindo um ajuste. Fiz o ajuste e não falei do dinheiro. Achei que ia parecer desespero.', 'Um mês depois ele sumiu. Quando encontrei ele na padaria, ouvi: "achei que você tinha esquecido, aí fiquei sem graça de voltar".', 'O silêncio que eu achava educado foi o que afastou ele.'], 'Já deixou de cobrar por vergonha? Me conta aqui nos comentários.', 45);
const PASSOS = rot('Três frases pra cobrar hoje', 'Três frases pra cobrar um cliente atrasado sem pedir desculpa.', ['Primeira, no dia do vencimento: "Oi, Ana. O pagamento do site vence hoje. Te mando o Pix por aqui?"', 'Segunda, três dias depois: "Ana, não vi o pagamento por aqui. Aconteceu alguma coisa?" Pergunta e para. Não justifica.', 'Terceira, depois de uma semana: "Preciso fechar o mês. Consegue acertar até quinta, ou prefere dividir em duas?"', 'Repara que nenhuma começa com "desculpa incomodar". Você está combinando a data, e não pedindo favor.', 'Escolhe a frase pelo tempo de atraso, troca o nome e manda agora.'], 'Salva este vídeo pra copiar a frase quando precisar.', 60);
const CONTRARIA = rot('Desconto não segura ninguém', 'Dar desconto pra quem atrasa não segura cliente. Ensina ele a atrasar.', ['Todo mundo fala: "faz um descontinho pra ele pagar logo". Eu discordo.', 'Quem pagou em dia pagou inteiro. Quem atrasou pagou menos. Qual dos dois você acabou de premiar?', 'Só vale em um caso: cliente antigo, passando um aperto, que te avisou antes.', 'Pros outros, divide em duas vezes e mantém o valor.'], 'Concorda ou acha que eu tô errado?', null);
const TRES = [{ angulo: 'historia', roteiro: HISTORIA }, { angulo: 'passos', roteiro: PASSOS }, { angulo: 'contraria', roteiro: CONTRARIA }];
const CHEGARAM = 650; // right after they arrive by themselves, a click does not count
const REFEITO = { ...PASSOS, titulo: 'Duas frases pra cobrar hoje', desenvolvimento: PASSOS.desenvolvimento.slice(0, 2) };
let soltar = null; const segurar = () => new Promise((certo, errado) => { soltar = { certo, falhar: () => errado(new Error('O Claude não respondeu.')) }; });
const escrevendo = async () => { for (let i = 0; i < 200 && !soltar; i++) await p.waitForTimeout(30); const s = soltar; soltar = null; return s; };
app.orquestrador.runners.roteiro = async ({ ficha: f }) => {
  await segurar(); const tem = roteirosDe(f), roteiros = f.maisAngulos ? [...tem, ...TRES.filter(r => !tem.some(t => t.angulo === r.angulo || t.roteiro.titulo === r.roteiro.titulo))].slice(0, 3) : f.revisao ? tem.map(r => (r.angulo === (f.refazerAngulo ?? null) ? { ...r, roteiro: REFEITO } : r)) : TRES;
  return { roteiros, roteiro: roteiros.length === 1 ? roteiros[0].roteiro : null };
};
app.pesquisador.runners.angulos = async ({ ja }) => { await segurar(); return [...ja, ...TRES.slice(1)]; };

// ---- on the disk ----
const escolha = { roteiros: TRES, referencia: { titulo: 'Como eu parei de levar calote', url: 'https://example.com/a', criador: '@a', porQueFuncionou: 'História' } };
const V = {
  tres: por('Cobrar sem medo', 'aprovacao-roteiro', escolha), duplo: por('Dois cliques', 'aprovacao-roteiro', escolha), estilo: por('Vira estilo', 'aprovacao-roteiro', escolha), ajusteFalho: por('Ajuste que falha', 'aprovacao-roteiro', escolha),
  antiga: por('Da versão 0.9.0', 'aprovacao-roteiro', { roteiro: HISTORIA, roteiros: undefined, angulo: undefined }), antigaGravar: por('Antigo pra gravar', 'aguardando-gravacao', { roteiro: HISTORIA, roteiros: undefined, angulo: undefined }),
  quebrou: por('Primeira escrita que falhou', 'roteiro', { erro: falha('roteiro') }), pronto: por('Vídeo pronto', 'concluido', { postagem, roteiros: TRES, angulo: 'passos', roteiro: PASSOS }), semOutros: por('Pronto sem outros', 'concluido', { postagem, roteiro: HISTORIA }),
};
const banco = app.pesquisador.banco, pasta = banco.pastas()[0].id;
banco.entregar(banco.criarPedido({ tipo: 'ideias', pastaId: pasta, texto: 'x' }).id, ['Cobrar pelo WhatsApp', 'Outra ideia'].map(titulo => ({ pastaId: pasta, titulo, abertura: 'Você ainda pede desculpa pra cobrar?', porQueDeuCerto: 'Todo mundo já passou por isso.', porQueServe: 'O seu público é autônomo.' })));
const ideia = banco.ler().ideias.find(i => i.titulo === 'Cobrar pelo WhatsApp').id; banco.mudarIdeia(ideia, { roteiro: HISTORIA });

const passo = async (nome, fn) => { try { await p.setViewportSize({ width: 1440, height: 900 }); await p.goto(url); await p.waitForSelector('#lista [data-abrir]'); await fn(); } catch (e) { ok(false, `parou em "${nome}": ${String(e.message || e).split(/\r?\n/)[0]}`); await p.screenshot({ path: path.join(process.env.TMPDIR || '/tmp', `oficina-fumaca-angulos-erro-${nome.replace(/\W+/g, '-')}.png`) }).catch(() => {}); } };
// Whole inside the window and over everything: the point in the middle of it is really it.
const aVista = s => p.evaluate(x => { const l = [...document.querySelectorAll(x)].filter(b => b.checkVisibility()), j = document.querySelector('#sala-corpo').getBoundingClientRect(); return l.filter(b => { const r = b.getBoundingClientRect(), n = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= j.top && r.bottom <= j.bottom && r.left >= j.left && r.right <= j.right && b.contains(n); }).length; }, s);
const rolar = y => p.evaluate(([s, v]) => { document.querySelector(`${s} .lado-detalhe`).scrollTop = v; }, [S, y]);

await passo('três colunas', async () => {
  ok(await p.locator(`#lista [data-item="${V.tres}"]`).innerText().then(t => t.includes('Escolher roteiro')), 'a coluna da direita diz que falta escolher o roteiro');
  await p.click(`#lista [data-item="${V.tres}"]`); await p.waitForSelector(`${S} .angulos`);
  for (const [w, h] of [[1440, 900], [1024, 700], [900, 700]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150); const onde = `${w}x${h}`;
    const cx = await p.locator(`${S} .angulo`).evaluateAll(l => l.filter(c => c.checkVisibility()).map(c => { const r = c.getBoundingClientRect(); return [r.left, r.right, r.top]; }));
    ok(cx.length === 3 && cx[0][1] <= cx[1][0] && cx[1][1] <= cx[2][0] && new Set(cx.map(c => c[2])).size === 1, `${onde}: três colunas lado a lado`); await cabe(p, onde);
    for (const [y, qual] of [[0, 'no começo'], [180, 'no meio'], [1e6, 'no fim']]) { await rolar(y); ok(await aVista(`${S} [data-acao="aprovar"]`) === 3, `${onde}, ${qual} do texto: os três Gravar este à vista`); ok(y > 1e5 || await aVista(`${S} .angulo > header b`) === 3, `${onde}, ${qual}: os três nomes à vista`); }
    ok(await aVista(`${S} .quietos button`) === 9, `${onde}: no fim, os três pedidos de cada um`); await rolar(0); if (w !== 900) await captar(`01-tres-colunas-${onde}`); if (w === 1024) { await rolar(1e6); await captar('02-tres-colunas-no-fim-1024x700'); await rolar(0); }
  }
  await p.setViewportSize({ width: 1440, height: 900 }); const t = await texto(`${S} .lado-detalhe`);
  ok(t.includes('3 jeitos de gravar') && t.includes('Cobrar sem medo'), 'o título diz quantos jeitos, e de qual ideia');
  ok(TRES.every(({ roteiro: r }) => [r.titulo, r.gancho, ...r.desenvolvimento, r.cta].every(x => t.includes(x))) && ['Pra criar conexão', 'Pra ser salvo', 'Pra dar conversa'].every(x => t.includes(x)), 'os três roteiros inteiros, cada um com o nome e pra que serve');
  ok((await texto(coluna('historia'))).includes('45 s') && !/\d s\b|null/.test((await texto(`${coluna('contraria')} .gravar`))), 'a duração aparece, e sem duração não aparece nada'); ok(await quantos(`${S} .forte:visible`) === 3, 'só Gravar este é botão forte');
  ok(!(await p.locator(`${S} .lado-lista`).count()), 'a lista sai da frente'); await p.click(`${S} .voltar`); await p.waitForSelector(`${S} .lado-lista`); ok(await quantos(`${S} .angulo:visible`) === 1 && await p.isVisible(`${S} .nomes-dos-angulos`), 'Voltar traz a lista, com um roteiro por vez ao lado'); await cabe(p, 'com a lista'); await captar('03-com-a-lista');
  await p.waitForTimeout(650); await p.click(`${S} .pasta.aqui`); await ate(p.waitForFunction(s => [...document.querySelectorAll(`${s} .angulo`)].filter(c => c.checkVisibility()).length === 3, S), 'e clicar no vídeo da lista abre os três de novo');
});

await passo('janela estreita', async () => {
  await p.setViewportSize({ width: 800, height: 700 }); await abrirNaSala(p, 'roteiro', V.tres); const nomes = `${S} .nomes-dos-angulos button`;
  ok(await quantos(`${nomes}:visible`) === 3 && await quantos(`${S} .angulo:visible`) === 1, '800x700: a lista dos três no topo e um roteiro por vez'); ok((await texto(nomes)).includes('Pra criar conexão'), 'cada um com o nome e pra que serve'); ok(await aVista(`${S} [data-acao="aprovar"]`) === 1, 'Gravar este à vista'); await cabe(p, '800x700'); await captar('04-estreita-800x700');
  await p.click(`${nomes} >> nth=2`); await p.waitForSelector(`${coluna('contraria')}.na-tela`); ok((await texto(`${S} .angulos`)).includes(CONTRARIA.gancho) && !(await texto(`${S} .angulos`)).includes(HISTORIA.gancho), 'clicar em outro nome troca o roteiro');
  await p.waitForTimeout(1700); ok(await p.isVisible(coluna('contraria')), 'a leitura do estado não volta pro primeiro'); await rolar(1e6); ok(await aVista(`${S} .quietos button`) === 3, 'e embaixo os outros pedidos dele');
  await p.setViewportSize({ width: 390, height: 780 }); await p.waitForTimeout(150); await rolar(0); ok(await aVista(`${S} [data-acao="aprovar"]`) === 1, '390x780: Gravar este à vista'); await cabe(p, '390x780');
});

await passo('ajuste numa coluna', async () => {
  await abrirNaSala(p, 'roteiro', V.tres); const campo = `${coluna('passos')} textarea`, outro = `${coluna('historia')} textarea`;
  await p.click(`${coluna('historia')} [data-modificar]`); await ate(foco(p, outro), 'Pedir ajuste abre o campo daquela coluna, com o cursor nele'); await p.keyboard.type('mais curto');
  await p.click(`${coluna('passos')} [data-modificar]`); await ate(foco(p, campo), 'com outro já aberto, o cursor vai pro campo certo'); await p.keyboard.type('só duas frases'); ok(await aVista(`${coluna('passos')} [data-acao="revisar"]`) === 1 && await aVista(`${S} [data-acao="aprovar"]`) === 3, 'o botão de pedir fica à vista, e os três Gravar este também'); await captar('05-pedindo-ajuste');
  await p.focus(campo); await p.waitForTimeout(1800); ok(await p.inputValue(campo) === 'só duas frases' && await p.inputValue(outro) === 'mais curto' && await p.evaluate(s => document.activeElement.matches(s), campo), 'a leitura do estado não apaga o texto nem tira o cursor');
  await p.fill(campo, Array(40).fill('linha').join('\n')); ok(await aVista(`${coluna('passos')} [data-acao="revisar"]`) === 1 && await aVista(`${S} [data-acao="aprovar"]`) === 3, 'com um texto comprido, os botões continuam à vista'); await p.setViewportSize({ width: 1024, height: 700 }); await p.waitForTimeout(150); ok(await aVista(`${coluna('passos')} [data-acao="revisar"]`) === 1 && await aVista(nele('aprovar', 'passos')) === 1, 'em 1024x700 também'); await p.setViewportSize({ width: 1440, height: 900 }); await p.fill(campo, 'só duas frases');
  await p.keyboard.press('Escape'); ok(await aberta(p) === null, 'Esc fecha a sala'); await abrirNaSala(p, 'roteiro', V.tres); ok(await p.inputValue(campo) === 'só duas frases' && await p.inputValue(outro) === 'mais curto', 'os dois textos sobrevivem a fechar e reabrir');
  await p.click(`${coluna('historia')} [data-desistir]`); await ate(foco(p, `${coluna('historia')} [data-modificar]`), 'Cancelar fecha o campo e o teclado continua no Pedir ajuste dele'); await p.click(`${coluna('contraria')} [data-modificar]`); await p.click(nele('revisar', 'contraria')); await avisou('Escreva o que mudar', 'sem texto, pede pra escrever'); ok(ficha(V.tres).etapa === 'aprovacao-roteiro', 'e nada é pedido');
  await p.click(nele('revisar', 'passos')); await ate(p.waitForSelector(`${S} .trabalho:has-text("Refazendo o roteiro Passo a passo…")`), 'a sala diz qual roteiro está refazendo'); ok(/Os outros continuam/.test(await texto(S)), 'e que os outros ficam'); await captar('06-refazendo-um'); (await escrevendo()).certo();
  await ate(p.waitForSelector(`${coluna('passos')} :text("Duas frases pra cobrar hoje")`), 'o roteiro refeito aparece no lugar dele'); const r = roteirosDe(ficha(V.tres)); ok(r[0].roteiro.titulo === HISTORIA.titulo && r[2].roteiro.titulo === CONTRARIA.titulo && r[1].roteiro.titulo === REFEITO.titulo, 'e só ele mudou'); await p.waitForTimeout(CHEGARAM);
  ok(!(await quantos(campo)), 'o campo dele fechou'); await p.click(`${coluna('historia')} [data-modificar]`); ok(await p.inputValue(outro) === 'mais curto', 'e o que estava escrito no outro continua lá');
  // An adjustment that fails.
  await p.click(`${S} .voltar`); await abrirNaSala(p, 'roteiro', V.ajusteFalho); await p.click(`${coluna('historia')} [data-modificar]`); await p.keyboard.type('x'); await p.click(nele('revisar', 'historia')); (await escrevendo()).falhar(); await p.waitForSelector(`${S} .erro`); await captar('07-ajuste-que-falhou');
  await clicar(p, 'roteiro', V.ajusteFalho, 'desistir-dos-angulos', () => nota(V.ajusteFalho, 'ficou com o que tinha')); await ate(p.waitForSelector(`${S} [data-id="${V.ajusteFalho}"] .angulos`), 'Ficar com o que eu tinha traz os três de volta');
  await p.click(`${S} .voltar`); await abrirNaSala(p, 'roteiro', V.quebrou); ok(await p.isVisible(`${S} [data-acao="tentar"]`) && !(await quantos(`${S} [data-acao="desistir-dos-angulos"]`)), 'a primeira escrita que falhou só tem Tentar de novo'); await p.click(`${S} [data-acao="tentar"]`); await ate(p.waitForSelector(`${S} .trabalho:has-text("Escrevendo três jeitos de gravar…")`), 'e a sala diz que escreve três jeitos'); (await escrevendo()).certo(); await ate(p.waitForSelector(`${S} .angulos`), 'e eles aparecem'); await p.click(nele('aprovar', 'historia')); await p.waitForTimeout(700); ok(ficha(V.quebrou).etapa === 'aprovacao-roteiro', 'o clique que já ia pra lista quando eles chegaram não escolhe nada'); await p.click(nele('ler', 'historia')); await ate(p.waitForSelector(`${L}.aberta`), 'e um instante depois os botões respondem'); await p.keyboard.press('Escape');
});

await passo('gravar este e estilo', async () => {
  await abrirNaSala(p, 'roteiro', V.duplo); await clicarDuasVezes(p, nele('aprovar', 'passos'), 150); await etapaNaTela(p, V.duplo, 'aguardando-gravacao'); await p.waitForTimeout(800);
  const f = ficha(V.duplo); ok(f.angulo === 'passos' && f.historico.filter(h => h.nota === 'aprovado').length === 1 && store.listar().filter(x => x.tema.startsWith('Dois cliques')).length === 1, 'dois cliques em Gravar este: aprova uma vez, o ângulo clicado'); ok(fs.readFileSync(path.join(store.pasta(V.duplo), 'roteiro.md'), 'utf8').includes(PASSOS.gancho), 'e é ele que vai pra Edição');
  await abrirNaSala(p, 'roteiro', V.estilo); await p.click(nele('aprovar-estilo', 'contraria')); await etapaNaTela(p, V.estilo, 'aguardando-gravacao'); ok(ficha(V.estilo).angulo === 'contraria' && banco.modelos()[0].roteiro.titulo === CONTRARIA.titulo, 'Usar como estilo escolhe e guarda o roteiro do ângulo clicado');
});

await passo('outros ângulos', async () => {
  const id = V.duplo, dobra = `${S} .outros-angulos`; await abrirNaSala(p, 'roteiro', id); ok((await texto(`${S} .lado-do-texto > .nome-do-angulo`)).includes('Passo a passo') && /Outros ângulos \(2\)/.test(await texto(`${dobra} summary`)), 'pra gravar: o escolhido, com o nome do ângulo, e os outros dois guardados');
  await p.click(`${dobra} summary`); await p.waitForTimeout(1800); ok(await p.isVisible(`${dobra} [data-acao="trocar-angulo"] >> nth=0`), 'a lista continua aberta depois da leitura do estado'); await captar('08-pra-gravar'); await rolar(1e6); await captar('08-pra-gravar-outros-angulos'); await rolar(0);
  await p.click(`${dobra} [data-acao="ler"][data-angulo="contraria"]`); await p.waitForSelector(`${L}.aberta`); ok((await texto('#leitura-texto')).includes(CONTRARIA.gancho) && await quantos(`${L} .aba`) === 2, 'Ler abre o roteiro clicado'); await p.keyboard.press('Escape');
  await p.click(`${dobra} [data-acao="trocar-angulo"][data-angulo="historia"]`); await avisou('Agora este vídeo usa o roteiro História', 'Trocar por este avisa'); await ate(p.waitForSelector(`${S} .lado-do-texto > .nome-do-angulo:has-text("História")`), 'e o roteiro na tela é o novo'); ok(ficha(id).angulo === 'historia', 'e na ficha também');
  await p.waitForTimeout(650); await clicarDuasVezes(p, `${dobra} [data-acao="gravar-tambem"][data-angulo="contraria"]`, 150); await avisou('O roteiro Opinião contrária virou outro vídeo.', 'Gravar também avisa'); await p.waitForTimeout(800); const irmaos = () => store.listar().filter(x => x.irmaoDe === id); ok(irmaos().length === 1 && irmaos()[0].angulo === 'contraria', 'dois cliques: um vídeo só'); ok(await p.isVisible(`${dobra} [data-acao="ver-video"]`), 'e o botão vira Ver o vídeo');
  // Asked again from a page that does not know it yet.
  await p.evaluate(([s, i]) => { const b = document.querySelector(`${s} [data-acao="ver-video"]`); b.dataset.acao = 'gravar-tambem'; b.dataset.angulo = 'contraria'; delete b.dataset.video; }, [dobra]); await p.click(`${dobra} [data-acao="gravar-tambem"][data-angulo="contraria"]`); await avisou('Esse roteiro já é outro vídeo.', 'pedido de novo, diz que ele já é outro vídeo'); ok(irmaos().length === 1, 'e não cria outro');
  await p.click('#aviso button'); await ate(p.waitForSelector(`${S} [data-id="${irmaos()[0].id}"] .folha`), 'Ver o vídeo leva até ele');
});

await passo('ficha da 0.9.0', async () => {
  await abrirNaSala(p, 'roteiro', V.antiga); ok(await p.isVisible(`${S} [data-acao="aprovar"]:text-is("Aprovar roteiro")`) && !(await quantos(`${S} .angulo`)) && (await texto(S)).includes('O Roteiro escreve mais dois jeitos de gravar a mesma ideia.'), 'com um roteiro só, a tela de sempre e Ver outros ângulos'); await captar('09-um-roteiro-so');
  await clicarDuasVezes(p, `${S} [data-acao="mais-angulos"]`, 150); await ate(p.waitForSelector(`${S} .trabalho:has-text("Escrevendo outros ângulos…")`), 'a sala diz que escreve outros ângulos'); (await escrevendo()).falhar(); await p.waitForSelector(`${S} .erro`); ok(await p.isVisible(`${S} [data-acao="tentar"]`), 'erro: Tentar de novo'); await p.evaluate(() => getSelection().removeAllRanges()); await captar('10-outros-que-falharam');
  await p.click(`${S} [data-acao="desistir-dos-angulos"]`); await ate(p.waitForSelector(`${S} [data-acao="aprovar"]:text-is("Aprovar roteiro")`), 'e Ficar com o que eu tinha volta pro roteiro dele'); ok(ficha(V.antiga).etapa === 'aprovacao-roteiro' && ficha(V.antiga).roteiro.titulo === HISTORIA.titulo, 'inteiro');
  await p.waitForTimeout(650); await p.click(`${S} [data-acao="mais-angulos"]`); (await escrevendo()).certo(); await p.waitForSelector(`${S} .angulos`); await p.evaluate(() => getSelection().removeAllRanges()); ok(await quantos(`${S} .angulo:visible`) === 3 && (await texto(coluna('antes'))).includes('Roteiro de antes') && (await texto(coluna('antes'))).includes('O que você já tinha'), 'com os outros, viram três, e o dele é o Roteiro de antes'); await captar('11-com-o-de-antes'); await p.waitForTimeout(CHEGARAM);
  await p.click(nele('aprovar', 'antes')); await etapaNaTela(p, V.antiga, 'aguardando-gravacao'); ok(ficha(V.antiga).roteiro.titulo === HISTORIA.titulo && ficha(V.antiga).angulo === null, 'e dá pra gravar o de antes');
  await abrirNaSala(p, 'roteiro', V.antigaGravar); ok(await p.isVisible(`${S} [data-acao="mais-angulos"]`) && !(await quantos(`${S} .outros-angulos`)), 'já aprovado e sem outros: Ver outros ângulos'); await p.click(`${S} [data-acao="mais-angulos"]`); (await escrevendo()).certo(); await p.waitForSelector(`${coluna('antes')} .selo-ideia:text-is("Escolhido antes")`); ok(true, 'e ela escolhe de novo, sabendo qual tinha escolhido');
});

await passo('Prontos', async () => {
  await p.click('#lista [data-acao-lista="historico"]'); await p.click(`#hist-lista [data-ver="${V.semOutros}"]`); ok(!(await quantos('#hist-dados [data-acao="outros-angulos"]')), 'vídeo pronto sem outros roteiros não oferece nada'); await p.click(`#hist-lista [data-ver="${V.pronto}"]`); await p.click('#hist-dados [data-acao="outros-angulos"]'); await p.waitForSelector(`${L}.aberta`);
  ok(await quantos(`${L} .aba`) === 2 && !(await texto(`${L} .abas`)).includes('Passo a passo'), 'Outros ângulos abre os que não foram gravados'); await captar('12-prontos-outros');
  await p.waitForTimeout(650); await p.click(`${L} .aba >> nth=1`); await p.click('#leitura-acao'); await avisou('O roteiro Opinião contrária virou outro vídeo.', 'e Gravar também cria o vídeo'); ok(!(await p.isVisible(L)), 'e fecha a leitura'); await p.click('#aviso button'); await ate(p.waitForSelector(`${S} .nome-pasta:has-text("Vídeo pronto (opinião contrária)")`), 'Ver o vídeo leva até ele, na sala Roteiro');
});

await passo('Pesquisa', async () => {
  const c = `#sec-pesquisa .ideia[data-id="${ideia}"]`; await abrirNaSala(p, 'pesquisa', `pasta:${pasta}`); ok(await p.isVisible(`${c} [data-ideia="ler"]:text-is("Ver roteiro")`) && await p.isVisible(`${c} [data-ideia="angulos"]`), 'ideia com um roteiro: Ver roteiro e Ver outros ângulos'); await captar('13-ideia-com-um');
  await p.click(`${c} [data-ideia="angulos"]`); await ate(p.waitForSelector(`${c} button:disabled:text-is("Escrevendo outros ângulos…")`), 'escrevendo, o botão diz'); (await escrevendo()).falhar(); await p.waitForSelector(`${c} .erro`); await p.click(`${c} [data-ideia="de-novo"]`); (await escrevendo()).certo();
  await ate(p.waitForSelector(`${L}.aberta .aba >> nth=2`), 'falhou, Tentar de novo pede os outros ângulos, e a leitura abre com os três'); ok((await texto('#leitura-texto')).includes(PASSOS.gancho), 'já num dos novos'); await captar('14-leitura-com-abas');
  await p.keyboard.press('ArrowRight'); ok((await texto('#leitura-texto')).includes(CONTRARIA.gancho), 'a seta passa pro próximo'); await p.keyboard.press('ArrowRight'); ok((await texto('#leitura-texto')).includes(HISTORIA.gancho), 'e do último volta pro primeiro'); await p.focus(`${L} .aba.ativa`); await p.keyboard.press('ArrowLeft'); await ate(foco(p, `${L} .aba.ativa[data-leitura="2"]`), 'com o foco nos nomes, ele acompanha');
  await p.keyboard.press('Tab'); await ate(foco(p, '#leitura-texto'), 'Tab sai dos nomes pro texto'); await p.keyboard.press('Escape'); ok(!(await p.isVisible(L)) && await aberta(p) === 'pesquisa', 'Esc fecha só a leitura');
  ok(await p.isVisible(`${c} [data-ideia="ler"]:text-is("Ver os 3 roteiros")`) && !(await quantos(`${c} [data-ideia="angulos"]`)), 'o botão vira Ver os 3 roteiros'); await captar('15-ideia-com-tres'); await p.click(`${c} [data-ideia="aprovar"]`); await p.waitForSelector(`${c} [data-ideia="video"]`); await p.click(`${c} [data-ideia="ler"]`); await p.waitForSelector(`${L}.aberta`); ok(await quantos(`${L} .aba`) === 3, 'virou vídeo e ninguém escolheu ainda: ainda dá pra ler os três'); await p.keyboard.press('Escape');
  await p.click(`${c} [data-ideia="video"]`); await ate(p.waitForSelector(`${S} .angulos`), 'e Ver o vídeo abre os três jeitos');
});

await passo('teclado', async () => {
  const id = V.tres; await p.focus(`#lista [data-item="${id}"]`); await p.keyboard.press('Enter'); await p.waitForSelector(`${S} .angulos`); await p.focus('#sala-fechar'); const ordem = [];
  for (let i = 0; i < 14; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => document.activeElement.textContent.trim())); }
  const seis = ['Gravar este', 'Pedir ajuste', 'Usar como estilo', 'Ler em tela cheia']; ok(ordem.join('|').includes(['‹ Voltar', ...seis, ...seis, ...seis].join('|')), `o Tab passa por uma coluna de cada vez (${ordem})`);
  await p.focus(nele('ler', 'contraria')); await p.keyboard.press('Enter'); await p.waitForSelector(`${L}.aberta`); ok(await quantos(`${L} .aba`) === 3 && (await texto('#leitura-texto')).includes(CONTRARIA.gancho), 'Ler em tela cheia abre naquele, com os outros do lado'); await p.keyboard.press('Escape'); await ate(foco(p, nele('ler', 'contraria')), 'e o Esc devolve o foco pro mesmo botão');
  await p.keyboard.press('Escape'); await ate(foco(p, `#lista [data-item="${id}"]`), 'o Esc seguinte fecha a sala e volta pra coluna'); await fecharASala(p);
});
await terminar();
