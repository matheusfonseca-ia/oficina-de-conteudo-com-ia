// What the student reads when the editing runs on her computer: which thing is missing, the card of Conexões, the recordings and a video that waits. The clicks are in
// scripts/fumaca-computador.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { comoEsta } from '../lib/calendario.mjs';
import { DA_PASTA } from '../lib/comando-pra-abrir.mjs';
import { comoEstaOComputador, faltaNoComputador, fazendoNaEdicao, itensEsperando } from '../lib/esperando.mjs';
import { criarFicha } from '../lib/ficha.mjs';
import { abertas, cartaoDoComputador, dependemDele, duracaoTexto, esperandoOComputador, gravacoesHtml, haQuanto, oQueFaltaFazer, noOutro, paradoNoComputador, qualGravacao, reparoDoComputador, tamanhoTexto, vaiEsperar } from '../src/no-computador.js';
import { aplicar, podeTirarGravacao } from '../lib/ficha.mjs';
import { blocoDeErro, situacaoDe } from '../src/cartoes.js';
import { DUVIDAS, duvidasDe } from '../src/duvidas.js';
import { PASSOS } from '../src/guia.js';
import { praReconectar, reparoDa } from '../src/janela.js';

const DESLIGADO = { ligado: false, nome: null, visto: null, online: false, versao: null, atualizar: null, codigoVenceEm: null, semEspaco: false, naCaixa: [], gravacoes: [] }, LIGADO = { ...DESLIGADO, ligado: true, nome: 'Mac da Ana', visto: Date.now(), online: true, versao: '0.13.0' };
const G = { id: 'g1', nome: 'aula.MOV', tamanho: 4e9, duracao: 61.5 }, FECHADO = { ...LIGADO, online: false, visto: Date.now() - 3 * 3600e3 };
const video = (etapa, mais = {}) => ({ ...criarFicha({ id: 'v1', porta: 'bruto', bruto: 'bruto.mov', tema: 'Bolo', noComputador: G }), etapa, ...mais }), espera = (etapa, mais = {}) => video(etapa, { trabalhando: true, esperandoComputador: true, ...mais });
const estado = (computador, videos = []) => ({ versao: '0.13.0', videos, computador }), texto = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const cartao = (c, videos = [], mais = {}) => cartaoDoComputador(estado(c, videos), { endereco: 'https://oficina.exemplo.com', ...mais });
const MALDOSO = '<img src=x onerror=alert(1)>"', DE_DENTRO = /\b(ajudante(?!\.mjs)|worker|token|Node(\.js)?|npm|credencial|posse|job|VPS)\b|[—–]/i;

test('o que falta no computador: uma resposta só, e nada com o modo desligado', () => {
  assert.deepEqual([DESLIGADO, LIGADO, FECHADO, { ...LIGADO, atualizar: 'computador' }, { ...LIGADO, atualizar: 'oficina' }].map(comoEstaOComputador), ['ligar', 'pronto', 'abrir', 'atualizar', 'oficina']);
  assert.equal(faltaNoComputador(estado(undefined, [espera('editando')])), null, 'sem o modo'); assert.equal(faltaNoComputador(estado(FECHADO, [video('escolhas-edicao')])), null, 'fechado sem nada pra fazer não é problema'); assert.equal(faltaNoComputador(estado(FECHADO, [espera('editando')])), 'abrir');
  assert.equal(faltaNoComputador(estado(DESLIGADO)), 'ligar'); assert.equal(faltaNoComputador(estado({ ...LIGADO, semEspaco: true })), 'espaco'); assert.equal(faltaNoComputador(estado(LIGADO)), null);
  const [i, ...resto] = itensEsperando(estado(DESLIGADO)); assert.deepEqual([i.chave, i.sala, i.nome, i.falta, resto.length], ['computador', 'chefe', 'Edição no seu computador', 'Ligar o seu computador', 0]); assert.deepEqual(itensEsperando(estado(undefined)), []);
});
test('vídeo que espera o computador não conta como trabalhando, nem mostra a última notícia dele', () => {
  const v = espera('editando', { andamento: { progresso: 0.6, mensagem: 'Colocando as legendas' } }), outro = video('editando', { id: 'v2', trabalhando: true, andamento: v.andamento });
  assert.deepEqual(fazendoNaEdicao([v, outro]).map(x => x.id), ['v2']); assert.equal(situacaoDe(v), 'Esperando o seu computador'); assert.equal(situacaoDe(outro), 'Colocando as legendas');
  assert.equal(paradoNoComputador({ naFila: true, brutoNoComputador: G }), true); assert.equal(paradoNoComputador({ naFila: true }), false, 'na fila de antes, nada muda');
  assert.deepEqual(comoEsta(v, estado(FECHADO, [v])), { cor: 'producao', texto: 'Esperando o seu computador', nota: '' });
});
test('o vídeo que espera diz o que falta, o que fazer agora e o que ela pediu', () => {
  assert.deepEqual(['bruto-recebido', 'editando', 'aprovacao-video', 'exportando'].map(e => oQueFaltaFazer(espera(e))), ['Falta olhar a gravação', 'Falta editar', 'Falta montar a prévia', 'Falta fazer o vídeo final']); assert.equal(oQueFaltaFazer(espera('editando', { revisao: 'x' })), 'Falta fazer o ajuste');
  const diz = c => texto(esperandoOComputador(espera('editando', { revisao: `letra maior ${MALDOSO}` }), estado(c)));
  assert.match(diz(FECHADO), /^Esperando o seu computador Abra ele e deixe a edição ligada: na pasta das gravações, clique duas vezes em Abrir a edicao \. Visto há 3 horas\. Como abrir/); assert.match(diz(DESLIGADO), /Ligue ele, e a edição começa sozinha\. Ligar o computador/); assert.match(diz({ ...FECHADO, atualizar: 'oficina' }), /Atualize a Oficina/);
  assert.match(diz(undefined), /^A edição no seu computador está desligada A gravação deste vídeo está nele/); assert.ok(!/<img/.test(esperandoOComputador(espera('editando', { revisao: MALDOSO }), estado(FECHADO))));
});
test('antes de pedir algo que só começa depois, a tela diz', () => {
  const v = video('aprovacao-video'); assert.equal(vaiEsperar(v, estado(LIGADO)), ''); assert.equal(vaiEsperar({ ...v, brutoNoComputador: undefined }, estado(FECHADO)), '', 'gravação que está no servidor não espera ninguém');
  for (const c of [FECHADO, DESLIGADO, { ...LIGADO, atualizar: 'computador' }, { ...LIGADO, atualizar: 'oficina' }, undefined]) assert.match(vaiEsperar(v, estado(c)), /O que você pedir fica guardado e começa sozinho depois\.$/);
});
test('o topo da Edição: cada caso com o seu botão, e nada quando ela só está fechada', () => {
  assert.equal(reparoDoComputador(undefined), null); assert.equal(reparoDoComputador(estado(FECHADO, [espera('editando')])), null); assert.equal(reparoDoComputador(estado(undefined)), null);
  assert.match(reparoDoComputador(estado(DESLIGADO)).botao, /data-servico="computador"/); assert.equal(reparoDoComputador(estado({ ...LIGADO, semEspaco: true })).botao, ''); assert.equal(praReconectar(estado(DESLIGADO)), null);
});
test('o cartão de Conexões em cada estado, sem palavra de dentro', () => {
  const casos = [cartao(DESLIGADO), cartao(DESLIGADO, [], { codigo: { codigo: 'ABCD2345', valeu: true } }), cartao(DESLIGADO, [], { codigo: { codigo: 'ABCD2345', valeu: false } }), cartao(LIGADO), cartao(FECHADO, [espera('editando')]), cartao({ ...LIGADO, atualizar: 'computador', versao: '0.12.0' }), cartao({ ...LIGADO, atualizar: 'oficina' }), cartao({ ...LIGADO, semEspaco: true }), cartao(LIGADO, [video('editando')], { trocando: true })].map(texto);
  assert.ok(casos[0].includes(DA_PASTA) && casos[0].includes('https://oficina.exemplo.com') && /Gerar o código$/.test(casos[0])); assert.match(casos[1], /ABCD 2345/); assert.doesNotMatch(casos[2], /ABCD/); assert.match(casos[2], /não vale mais/); assert.match(casos[3], /^Ligado agora Mac da Ana/); assert.match(casos[4], /Visto há 3 horas\. 1 vídeo espera por ele/);
  assert.match(casos[5], /0\.12\.0.*0\.13\.0.*rode o instalador/); assert.match(casos[6], /Atualize a Oficina no servidor/); assert.match(casos[7], /Falta espaço no servidor/); assert.match(casos[8], /1 vídeo que já começou precisa da gravação que está em Mac da Ana/);
  for (const t of [...casos, ...[DESLIGADO, LIGADO, FECHADO].map(c => texto(gravacoesHtml(c)))]) assert.doesNotMatch(t.replaceAll(DA_PASTA, ''), DE_DENTRO, t);
  assert.ok(fs.existsSync(DA_PASTA.split(' ').at(-1)), 'o arquivo do comando existe');
});
test('o que começou antes e o que ficou no servidor são ditos; quem já saiu da Edição não', () => {
  const daqui = { ...criarFicha({ id: 'v3', porta: 'bruto', bruto: 'b.mp4', tema: 'Antigo' }), etapa: 'editando' }; assert.match(texto(cartao(LIGADO, [daqui])), /1 vídeo começou antes, com a gravação no servidor, e continua sendo editado lá/); assert.doesNotMatch(texto(cartao(LIGADO, [{ ...daqui, etapa: 'concluido' }, { ...daqui, tipo: 'carrossel' }])), /começ/);
  assert.match(texto(cartao({ ...LIGADO, naCaixa: ['a.mp4', 'b.mp4', 'c.mp4', 'd.mp4'] })), /4 gravações ficaram.*“a\.mp4”, “b\.mp4”, “c\.mp4” e mais 1/); assert.deepEqual(dependemDele([video('editando'), video('concluido'), daqui]).length, 1);
});
test('as gravações: nome, duração e tamanho; a que ela soltou na página nunca é dita como enviada', () => {
  const lista = gravacoesHtml({ ...LIGADO, gravacoes: [G, { ...G, id: 'g2', nome: MALDOSO, duracao: null }] }); assert.match(texto(lista), /aula\.MOV 1 min 2 s · 4 GB Usar esta/); assert.ok(!/<img/.test(lista)); assert.equal(lista.match(/data-usar/g).length, 2);
  const soltou = [{ name: 'aula.MOV', size: 4e9 }]; assert.match(texto(gravacoesHtml(LIGADO, { soltou })), /“aula\.MOV” não foi enviado/); assert.match(texto(gravacoesHtml({ ...LIGADO, gravacoes: [G] }, { soltou })), /Esta já está na pasta/); assert.doesNotMatch(texto(gravacoesHtml({ ...LIGADO, gravacoes: [{ ...G, tamanho: 9 }] }, { soltou })), /já está na pasta/, 'mesmo nome e outro tamanho é outra gravação');
  assert.match(texto(gravacoesHtml(LIGADO)), /Nenhuma gravação nova na pasta.*Oficina de Conteudo\/Gravacoes/); assert.doesNotMatch(texto(gravacoesHtml(FECHADO)), /Dá pra escolher/, 'sem nenhuma, não há o que escolher'); assert.match(texto(gravacoesHtml({ ...FECHADO, gravacoes: [G] })), /Dá pra escolher mesmo assim/);
  assert.match(gravacoesHtml({ ...LIGADO, gravacoes: [G] }, { ocupado: 'g1' }), /disabled>Usando…/); abertas.add('no-celular'); assert.match(gravacoesHtml(LIGADO), /data-dobra="no-celular" open/); abertas.clear();
});
test('tempo, duração e tamanho em palavras', () => {
  const ha = ms => haQuanto(1e12 - ms, 1e12); assert.deepEqual([-5000, 30_000, 60_000, 59 * 60_000, 3600e3, 47 * 3600e3, 49 * 3600e3].map(ha), ['há menos de 1 minuto', 'há menos de 1 minuto', 'há 1 minuto', 'há 59 minutos', 'há 1 hora', 'há 1 dia', 'há 2 dias']);
  assert.deepEqual([9, 60, 754, 3700].map(duracaoTexto), ['9 s', '1 min', '12 min 34 s', '1 h 1 min']); assert.deepEqual([3, 38e6, 4.25e9].map(tamanhoTexto), ['menos de 1 MB', '38 MB', '4,3 GB']);
});

// ---- fix round 1 ----
test('a gravação que foi pro roteiro errado volta, até o estilo ser escolhido', t => {
  t.after(() => { delete globalThis.ESC; }); globalThis.ESC = { ultimoEstado: estado(LIGADO) };
  const doRoteiro = aplicar({ ...criarFicha({ id: 'v1', porta: 'ideia', tema: 'Bolo' }), etapa: 'aguardando-gravacao', historico: [{ em: 1, etapa: 'aguardando-gravacao', nota: 'x' }] }, { tipo: 'bruto', arquivo: 'bruto.mov', noComputador: { ...G, em: 'Mac da Ana' } });
  assert.ok(podeTirarGravacao(doRoteiro)); assert.match(texto(qualGravacao(doRoteiro)), /Gravação: aula\.MOV Não é esta gravação/); const volta = aplicar(doRoteiro, { tipo: 'tirou-gravacao' }); assert.deepEqual([volta.etapa, volta.bruto, volta.brutoNoComputador], ['aguardando-gravacao', null, undefined]);
  assert.ok(podeTirarGravacao({ ...doRoteiro, etapa: 'escolhas-edicao' })); assert.ok(!podeTirarGravacao({ ...doRoteiro, etapa: 'editando' })); assert.throws(() => aplicar({ ...doRoteiro, etapa: 'editando' }, { tipo: 'tirou-gravacao' }), /já começou/);
  assert.ok(!podeTirarGravacao(video('bruto-recebido')), 'o vídeo que nasceu dela não tem pra onde voltar: é cancelar'); assert.doesNotMatch(qualGravacao(video('bruto-recebido')), /tirar-gravacao/); assert.equal(qualGravacao({ ...doRoteiro, brutoNoComputador: undefined }), '', 'com a gravação no servidor, nada muda'); assert.ok(!podeTirarGravacao({ ...doRoteiro, brutoNoComputador: undefined }));
});
test('nada é dito como vazio sem saber, e a gravação que já está num vídeo é reconhecida', () => {
  const usada = video('editando', { tema: 'Aula <b>' }), soltou = [{ name: 'aula.MOV', size: 4e9 }]; assert.match(texto(gravacoesHtml(LIGADO, { soltou, videos: [usada] })), /Esta já está no vídeo “Aula &lt;b&gt;”/); assert.doesNotMatch(texto(gravacoesHtml(LIGADO, { soltou, videos: [{ ...usada, etapa: 'cancelado' }] })), /já está no vídeo/);
  assert.match(texto(gravacoesHtml(FECHADO)), /A lista aparece quando a edição abrir/); assert.match(texto(cartao(LIGADO)), /Nenhuma nova agora/); for (const c of [LIGADO, FECHADO]) assert.doesNotMatch(texto(gravacoesHtml(c) + cartao(c)), /vazia/);
});
test('outro computador ligado: o vídeo diz onde está a gravação dele', () => {
  const v = espera('editando', { brutoNoComputador: { ...G, em: 'Mac <b>' } }), pc = { ...LIGADO, nome: 'PC' }; assert.match(texto(esperandoOComputador(v, estado(pc))), /está no computador “Mac &lt;b&gt;”, e agora está ligado o “PC”/);
  assert.equal(noOutro(v, estado({ ...LIGADO, nome: 'Mac <b>' })), null); assert.equal(noOutro(espera('editando'), estado(pc)), null, 'de antes de guardar o nome'); assert.equal(noOutro(v, estado(DESLIGADO)), null); assert.equal(noOutro(v, estado(undefined)), null);
});
test('o erro da edição diz em qual computador foi, e não o que está ligado agora; o que não veio de lá não diz', t => {
  t.after(() => { delete globalThis.ESC; }); globalThis.ESC = { ultimoEstado: estado({ ...LIGADO, nome: 'PC novo' }) }; const erro = { mensagem: 'A IA está sem login.', sala: 'edicao' };
  assert.match(texto(blocoDeErro(video('editando', { erro: { ...erro, onde: 'Mac <b>' } }))), /^No computador em que a edição roda, “Mac &lt;b&gt;”: A IA está sem login\./); assert.match(texto(blocoDeErro(video('editando', { erro }))), /^A IA/); assert.match(texto(blocoDeErro(video('postagem', { erro }))), /^A IA/);
});
test('com o modo desligado, tirar a gravação não é oferecido: só cancelar', t => {
  t.after(() => { delete globalThis.ESC; }); const v = video('bruto-recebido', { historico: [{ em: 1, etapa: 'aguardando-gravacao', nota: 'x' }] }); globalThis.ESC = { ultimoEstado: estado(LIGADO) }; assert.match(qualGravacao(v), /tirar-gravacao/); globalThis.ESC = { ultimoEstado: estado(undefined) }; assert.doesNotMatch(qualGravacao(v), /tirar-gravacao/); assert.match(texto(qualGravacao(v)), /Gravação: aula\.MOV/);
});
test('Dúvidas e guia: com a edição no computador nada fala do outro modo, e sem ela nada muda', () => {
  const tudo = la => duvidasDe(la).flatMap(([, i]) => i.flat()).join('\n'), FALSO = /escolha o arquivo\.|cole o link dele|<b>Mandar o arquivo|\.oficina-de-conteudo|junto com a janela do Claude Code|No seu computador pode demorar|só sai daqui|computador onde a Oficina está/;
  assert.doesNotMatch(tudo(true), FALSO); assert.deepEqual(duvidasDe(false), DUVIDAS.map(([g, i]) => [g, i.map(([p, r]) => [p, r])])); assert.equal(duvidasDe(true)[1][0], 'Edição no seu computador');
  for (const [, itens] of DUVIDAS) for (const [p, r, la] of itens) if (Array.isArray(la)) for (const [de] of la) assert.ok(r.includes(de), `${p}: “${de}” não está na resposta`);
  const guia = PASSOS.map(p => ({ ...p, ...p.la })).flatMap(p => [p.texto, p.voce]).join('\n'); assert.doesNotMatch(guia, /[Mm]ande o (vídeo|arquivo)/); assert.match(guia, /pasta do seu computador/);
});
test('abrir de novo é com dois cliques no arquivo; o comando fica dobrado, e a primeira vez é com ele', () => {
  const DOIS = /abra a pasta Oficina de Conteudo e, dentro dela, Gravacoes \(ou a pasta que você escolheu\)\. Clique duas vezes em Abrir a edicao/; for (const c of [FECHADO, { ...LIGADO, atualizar: 'computador' }]) { const h = cartao(c, [espera('editando')]); assert.match(texto(h), DOIS); assert.match(h, /data-dobra="sem-arquivo"><summary>Esse arquivo não está lá/); assert.ok(texto(h.slice(h.indexOf('sem-arquivo'))).includes(DA_PASTA)); }
  for (const h of [cartao(DESLIGADO), cartao(LIGADO, [], { trocando: true })]) { assert.doesNotMatch(texto(h), /Abrir a edicao/); assert.ok(texto(h).includes(DA_PASTA)); } assert.doesNotMatch(cartao(DESLIGADO), /sem-arquivo/);
  assert.match(texto(esperandoOComputador(espera('editando'), estado(FECHADO))), /clique duas vezes em Abrir a edicao/); assert.match(texto(gravacoesHtml(FECHADO)), /clique duas vezes em Abrir a edicao.*\(ou na pasta que você escolheu\)/);
  // Nothing of how to open it comes from the computer: whoever has its credential would choose what she runs.
  const plantado = { ...FECHADO, comando: 'rm -rf /', pasta: '/mal', pastaDasGravacoes: '/mal', programa: { pasta: '/mal' } }; assert.equal(cartao(plantado), cartao(FECHADO)); assert.equal(gravacoesHtml(plantado), gravacoesHtml(FECHADO));
});
test('o cartão diz, em qualquer estado, o que acontece se o servidor for invadido', () => {
  for (const html of [...[DESLIGADO, LIGADO, FECHADO, { ...LIGADO, atualizar: 'computador' }, { ...LIGADO, atualizar: 'oficina' }].map(c => cartao(c)), cartao(LIGADO, [], { trocando: true })]) assert.equal(texto(html).split('quem invadir o servidor pode mandar na IA que edita no seu computador').length, 2, texto(html));
});
test('motor de outra versão: um aviso no topo da Edição, com o comando, e só onde a edição roda aqui', () => {
  const aviso = "O motor de edição instalado neste computador é de outra versão da Oficina. Rode o instalador dela:\n  bash '/Users/ana/oficina/instalar.sh'", com = (mais = {}) => ({ ...estado(undefined), checagem: { ok: true, mensagem: null, itens: [], aviso }, ...mais });
  const r = reparoDa('edicao', com()); assert.equal(r.leve, true); assert.equal(r.comando, "bash '/Users/ana/oficina/instalar.sh'"); assert.match(r.texto, /continua funcionando/); assert.match(r.botao, /data-acao="checar"/); assert.doesNotMatch(r.botao, /forte/); assert.doesNotMatch(r.titulo + r.texto, DE_DENTRO);
  assert.equal(reparoDa('edicao', com({ computador: LIGADO })), null, 'no servidor ninguém edita'); assert.equal(reparoDa('postagem', com()), null); assert.equal(reparoDa('edicao', { ...com(), checagem: { ok: true } }), null);
  const falta = reparoDa('edicao', com({ checagem: { ok: false, mensagem: 'Falta instalar o FFmpeg.', aviso } })); assert.match(falta.texto, /FFmpeg/); assert.ok(!falta.leve, 'o que falta vem antes');
});
