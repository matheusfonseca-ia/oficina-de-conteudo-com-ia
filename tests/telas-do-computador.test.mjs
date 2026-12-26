// What the student reads when the editing runs on her computer: which thing is missing, the card of Conexões, the recordings and a video that waits. The clicks are in
// scripts/fumaca-computador.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { comoEsta } from '../lib/calendario.mjs';
import { comoEstaOComputador, faltaNoComputador, fazendoNaEdicao, itensEsperando } from '../lib/esperando.mjs';
import { criarFicha } from '../lib/ficha.mjs';
import { abertas, cartaoDoComputador, COMANDO, dependemDele, duracaoTexto, esperandoOComputador, gravacoesHtml, haQuanto, oQueFaltaFazer, paradoNoComputador, reparoDoComputador, tamanhoTexto, vaiEsperar } from '../src/no-computador.js';
import { situacaoDe } from '../src/cartoes.js';
import { praReconectar } from '../src/janela.js';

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
  assert.match(diz(FECHADO), /^Esperando o seu computador Abra ele e deixe a edição ligada\. Visto há 3 horas\. Como abrir/); assert.match(diz(DESLIGADO), /Ligue ele, e a edição começa sozinha\. Ligar o computador/); assert.match(diz({ ...FECHADO, atualizar: 'oficina' }), /Atualize a Oficina/);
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
  assert.ok(casos[0].includes(COMANDO) && casos[0].includes('https://oficina.exemplo.com') && /Gerar o código$/.test(casos[0])); assert.match(casos[1], /ABCD 2345/); assert.doesNotMatch(casos[2], /ABCD/); assert.match(casos[2], /não vale mais/); assert.match(casos[3], /^Ligado agora Mac da Ana/); assert.match(casos[4], /Visto há 3 horas\. 1 vídeo espera por ele/);
  assert.match(casos[5], /0\.12\.0.*0\.13\.0.*rode o instalador/); assert.match(casos[6], /Atualize a Oficina no servidor/); assert.match(casos[7], /Falta espaço no servidor/); assert.match(casos[8], /1 vídeo que já começou precisa da gravação que está em Mac da Ana/);
  for (const t of [...casos, ...[DESLIGADO, LIGADO, FECHADO].map(c => texto(gravacoesHtml(c)))]) assert.doesNotMatch(t.replaceAll(COMANDO, ''), DE_DENTRO, t);
  assert.equal(COMANDO.split(' ').at(-1), 'ajudante.mjs'); assert.ok(fs.existsSync('ajudante.mjs'), 'o arquivo do comando existe'); assert.ok(fs.readFileSync('lib/ajudante.mjs', 'utf8').includes(COMANDO.replace(/ ajudante\.mjs$/, '')), 'e o Terminal abre com o mesmo comando');
});
test('o que começou antes e o que ficou no servidor são ditos; quem já saiu da Edição não', () => {
  const daqui = { ...criarFicha({ id: 'v3', porta: 'bruto', bruto: 'b.mp4', tema: 'Antigo' }), etapa: 'editando' }; assert.match(texto(cartao(LIGADO, [daqui])), /1 vídeo começou antes, com a gravação no servidor, e continua sendo editado lá/); assert.doesNotMatch(texto(cartao(LIGADO, [{ ...daqui, etapa: 'concluido' }, { ...daqui, tipo: 'carrossel' }])), /começ/);
  assert.match(texto(cartao({ ...LIGADO, naCaixa: ['a.mp4', 'b.mp4', 'c.mp4', 'd.mp4'] })), /4 gravações ficaram.*“a\.mp4”, “b\.mp4”, “c\.mp4” e mais 1/); assert.deepEqual(dependemDele([video('editando'), video('concluido'), daqui]).length, 1);
});
test('as gravações: nome, duração e tamanho; a que ela soltou na página nunca é dita como enviada', () => {
  const lista = gravacoesHtml({ ...LIGADO, gravacoes: [G, { ...G, id: 'g2', nome: MALDOSO, duracao: null }] }); assert.match(texto(lista), /aula\.MOV 1 min 2 s · 4 GB Usar esta/); assert.ok(!/<img/.test(lista)); assert.equal(lista.match(/data-usar/g).length, 2);
  const soltou = [{ name: 'aula.MOV', size: 4e9 }]; assert.match(texto(gravacoesHtml(LIGADO, { soltou })), /“aula\.MOV” não foi enviado/); assert.match(texto(gravacoesHtml({ ...LIGADO, gravacoes: [G] }, { soltou })), /Esta já está na pasta/); assert.doesNotMatch(texto(gravacoesHtml({ ...LIGADO, gravacoes: [{ ...G, tamanho: 9 }] }, { soltou })), /já está na pasta/, 'mesmo nome e outro tamanho é outra gravação');
  assert.match(texto(gravacoesHtml(LIGADO)), /Nenhuma gravação na pasta.*Oficina de Conteudo\/Gravacoes/); assert.doesNotMatch(texto(gravacoesHtml(FECHADO)), /Dá pra escolher/, 'sem nenhuma, não há o que escolher'); assert.match(texto(gravacoesHtml({ ...FECHADO, gravacoes: [G] })), /Dá pra escolher mesmo assim/);
  assert.match(gravacoesHtml({ ...LIGADO, gravacoes: [G] }, { ocupado: 'g1' }), /disabled>Usando…/); abertas.add('no-celular'); assert.match(gravacoesHtml(LIGADO), /data-dobra="no-celular" open/); abertas.clear();
});
test('tempo, duração e tamanho em palavras', () => {
  const ha = ms => haQuanto(1e12 - ms, 1e12); assert.deepEqual([-5000, 30_000, 60_000, 59 * 60_000, 3600e3, 47 * 3600e3, 49 * 3600e3].map(ha), ['há menos de 1 minuto', 'há menos de 1 minuto', 'há 1 minuto', 'há 59 minutos', 'há 1 hora', 'há 1 dia', 'há 2 dias']);
  assert.deepEqual([9, 60, 754, 3700].map(duracaoTexto), ['9 s', '1 min', '12 min 34 s', '1 h 1 min']); assert.deepEqual([3, 38e6, 4.25e9].map(tamanhoTexto), ['menos de 1 MB', '38 MB', '4,3 GB']);
});
