import test from 'node:test';
import assert from 'node:assert/strict';
import { opcoesDaPostagem, escolhidaDaPostagem, comOpcoes, juntarOpcoes, legendaInteira, MAX_OPCOES } from '../lib/postagem.mjs';
import { criarFicha, aplicar } from '../lib/ficha.mjs';

const o = (legenda, extra = {}) => ({ angulo: 'a', titulo: 't ' + legenda, legenda, hashtags: ['#' + legenda], ...extra });
const chegou = { opcoes: [o('A'), o('B'), o('C')], horario: '2099-01-01T21:00:00.000Z', motivoHorario: 'm' };
const naPostagem = () => ({ ...criarFicha({ id: 'v', porta: 'bruto', bruto: 'b.mp4' }), etapa: 'postagem' });
const pronta = () => aplicar(naPostagem(), { tipo: 'concluiu', dados: { postagem: chegou } });
const CONTA = { id: 'c', plataforma: 'tiktok', usuario: '@t' };

test('as três legendas chegam na ficha, a primeira escolhida e espelhada em cima', () => {
  const f = pronta(), p = f.postagem;
  assert.equal(f.etapa, 'aprovacao-pacote'); assert.deepEqual(p.opcoes.map(x => [x.numero, x.legenda, x.recusada]), [[1, 'A', false], [2, 'B', false], [3, 'C', false]]);
  assert.deepEqual([p.escolhida, p.legenda, p.titulo, p.hashtags, p.horario], [0, 'A', 't A', ['#A'], chegou.horario]);
});

test('ficha antiga, só com a legenda, vale como uma opção', () => {
  const p = { legenda: 'Velha', hashtags: ['#v'] };
  assert.equal(opcoesDaPostagem(p).length, 1); assert.equal(escolhidaDaPostagem(p), 0); assert.deepEqual(opcoesDaPostagem(null), []);
  const f = aplicar({ ...naPostagem(), etapa: 'aprovacao-pacote', postagem: p }, { tipo: 'aprovou' });
  assert.equal(f.etapa, 'pronto-pra-postar'); assert.equal(f.postagem.legenda, 'Velha');
});

test('escolher, recusar e recuperar; recusar a escolhida passa pra próxima', () => {
  let f = aplicar(pronta(), { tipo: 'escolheu-legenda', opcao: 1 }); assert.equal(f.postagem.legenda, 'B'); assert.equal(f.etapa, 'aprovacao-pacote');
  f = aplicar(f, { tipo: 'recusou-legenda', opcao: 1 }); assert.equal(f.postagem.legenda, 'A');
  assert.throws(() => aplicar(f, { tipo: 'escolheu-legenda', opcao: 1 }), /foi recusada/); assert.throws(() => aplicar(f, { tipo: 'aprovou', opcao: 1 }), /foi recusada/);
  f = aplicar(f, { tipo: 'recusou-legenda', opcao: 0 }); f = aplicar(f, { tipo: 'recusou-legenda', opcao: 2 });
  assert.equal(f.postagem.legenda, null); assert.throws(() => aplicar(f, { tipo: 'aprovou' }), /Escolha uma legenda/);
  assert.throws(() => aplicar(f, { tipo: 'aprovou', publicar: { contas: [CONTA], quando: null } }), /Escolha uma legenda/);
  f = aplicar(f, { tipo: 'recuperou-legenda', opcao: 1 }); assert.equal(f.postagem.legenda, 'B');
  for (const opcao of [9, -1, null, '0']) assert.throws(() => aplicar(f, { tipo: 'escolheu-legenda', opcao }), /não existe mais/);
  assert.throws(() => aplicar({ ...f, etapa: 'agendado' }, { tipo: 'recusou-legenda', opcao: 1 }), /não está esperando/);
});

test('aprovar com uma opção: ela é a que vai', () => {
  const f = aplicar(pronta(), { tipo: 'aprovou', opcao: 2, publicar: { contas: [CONTA], quando: null } });
  assert.equal(f.etapa, 'publicando'); assert.equal(f.postagem.legenda, 'C'); assert.equal(f.postagem.escolhida, 2);
});

test('Modificar refaz só aquela legenda, no mesmo lugar, e mantém o horário do post', () => {
  let f = aplicar(pronta(), { tipo: 'revisar', opcao: 1, texto: 'mais curta' });
  assert.equal(f.etapa, 'postagem'); assert.equal(f.refazerOpcao, 1);
  f = aplicar(aplicar(f, { tipo: 'falhou', mensagem: 'x' }), { tipo: 'tentar-de-novo' }); assert.equal(f.refazerOpcao, 1, 'tentar de novo refaz a mesma');
  f = aplicar(f, { tipo: 'concluiu', dados: { postagem: { opcoes: [o('B2', { angulo: '' })], horario: 'outro', motivoHorario: '' } } });
  assert.deepEqual(f.postagem.opcoes.map(x => x.legenda), ['A', 'B2', 'C']); assert.equal(f.postagem.opcoes[1].numero, 2); assert.equal(f.postagem.opcoes[1].angulo, 'a');
  assert.equal(f.postagem.legenda, 'B2'); assert.equal(f.postagem.horario, chegou.horario); assert.equal(f.refazerOpcao, undefined);
});

test('pedir outras três: entram depois das que já existem e a primeira nova fica escolhida', () => {
  let f = aplicar(aplicar(pronta(), { tipo: 'recusou-legenda', opcao: 0 }), { tipo: 'revisar', texto: 'mais engraçadas' });
  assert.equal(f.refazerOpcao, undefined);
  f = aplicar(f, { tipo: 'concluiu', dados: { postagem: { opcoes: [o('D'), o('E'), o('F')], horario: 'h', motivoHorario: '' } } });
  assert.deepEqual(f.postagem.opcoes.map(x => x.numero), [1, 2, 3, 4, 5, 6]); assert.equal(f.postagem.legenda, 'D'); assert.equal(f.postagem.opcoes[0].recusada, true);
});

test('passou do limite: saem primeiro as recusadas', () => {
  const cheia = comOpcoes({}, Array.from({ length: MAX_OPCOES }, (_, i) => ({ ...o('L' + i), numero: i + 1, recusada: i === 4 })));
  const r = juntarOpcoes(cheia, [o('N')]);
  assert.equal(r.opcoes.length, MAX_OPCOES); assert.ok(!r.opcoes.some(x => x.legenda === 'L4')); assert.equal(r.opcoes[r.escolhida].legenda, 'N');
});

test('legendaInteira junta as hashtags', () => { assert.equal(legendaInteira(o('A')), 'A\n\n#A'); assert.equal(legendaInteira({ legenda: 'A' }), 'A'); assert.equal(legendaInteira(null), ''); });
