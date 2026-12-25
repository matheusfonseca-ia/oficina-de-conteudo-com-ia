import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicar, comoEditarDeNovo, criarCarrossel, criarFicha, ehCarrossel, emTrabalho, jaEditado, podeDescartar, podeDesfazer, salaDaEtapa, sequenciaDe, textoDaEspera, textoDaEtapa, porQueNaoVira, videoPronto, ETAPAS, SEQUENCIA, SEQUENCIA_CARROSSEL } from '../lib/ficha.mjs';

const r = { slides: 7, revisao: 3, avisos: 0, desfazer: true, legendasVelhas: false, estilo: 'Meu estilo' };
const chegou = { opcoes: ['A', 'B', 'C'].map(legenda => ({ angulo: '', titulo: 't', legenda, hashtags: [] })), horario: '2099-01-01T21:00:00.000Z', motivoHorario: 'm' };
const emRoteiro = criarCarrossel({ id: 'c', tema: 'IA no varejo', agora: 1 });
const concluir = (f, dados = {}) => aplicar(f, { tipo: 'concluiu', dados });
const aprovando = concluir(concluir(concluir(emRoteiro, { carrossel: r }), { carrossel: r }), { postagem: chegou });
const aprovandoCom7 = aprovando;
const video = etapa => ({ ...criarFicha({ id: 'v', porta: 'bruto', bruto: 'b.mp4', agora: 1 }), etapa, postagem: aprovando.postagem });

test('o carrossel nasce no Roteiro, com a sequência dele, e só a Análise pode ser pulada', () => {
  assert.equal(emRoteiro.tipo, 'carrossel'); assert.equal(emRoteiro.etapa, 'roteiro'); assert.ok(emTrabalho(emRoteiro)); assert.ok(ehCarrossel(emRoteiro));
  assert.deepEqual(criarCarrossel({ id: 'c', tema: 't', pular: ['pesquisa', 'roteiro', 'postagem', 'analise'] }).pular, ['analise']);
  assert.equal(sequenciaDe(emRoteiro), SEQUENCIA_CARROSSEL); assert.equal(sequenciaDe(video('editando')), SEQUENCIA);
  for (const e of SEQUENCIA_CARROSSEL) assert.ok(ETAPAS[e], e);
  assert.equal(salaDaEtapa('esperando-estilo'), 'edicao'); assert.equal(salaDaEtapa('montando-carrossel'), 'edicao');
});
test('sem estilo aprovado, espera; com estilo, monta', () => {
  assert.equal(aplicar(emRoteiro, { tipo: 'concluiu', dados: { carrossel: r, semEstilo: true } }).etapa, 'esperando-estilo');
  const f = aplicar(emRoteiro, { tipo: 'concluiu', dados: { carrossel: r } });
  assert.equal(f.etapa, 'montando-carrossel'); assert.deepEqual(f.carrossel, r);
  assert.equal(aplicar(concluir(emRoteiro, { carrossel: r, semEstilo: true }), { tipo: 'estilo-aprovado' }).etapa, 'montando-carrossel');
  assert.throws(() => aplicar(emRoteiro, { tipo: 'estilo-aprovado' }));
});
test('sem o resumo dos slides o trabalho não vale como pronto', () => assert.throws(() => concluir(emRoteiro), /slides/));
test('o caminho inteiro até o fim, sem passar pelas etapas do vídeo', () => {
  assert.deepEqual(aprovando.historico.map(h => h.etapa), ['roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote']);
  const pronto = aplicar(aprovando, { tipo: 'aprovou', opcao: 1 });
  assert.equal(pronto.etapa, 'pronto-pra-postar'); assert.equal(pronto.postagem.legenda, 'B');
  assert.equal(aplicar(pronto, { tipo: 'postado' }).etapa, 'concluido');
  assert.equal(aplicar(aprovando, { tipo: 'aprovou', opcao: 0, publicar: { contas: [{ id: 'c', plataforma: 'instagram' }] } }).etapa, 'publicando');
});
test('pedido nos slides volta pra aprovação com as mesmas legendas', () => {
  let f = aplicar(aprovando, { tipo: 'pedir-nos-slides', texto: 'menos texto', slides: ['s2'] });
  assert.equal(f.etapa, 'roteiro'); assert.deepEqual(f.postagem, aprovando.postagem); assert.deepEqual(f.pedidoNosSlides, { texto: 'menos texto', slides: ['s2'] });
  f = aplicar(aplicar(f, { tipo: 'concluiu', dados: { carrossel: r } }), { tipo: 'concluiu', dados: { carrossel: r } });
  assert.equal(f.etapa, 'aprovacao-pacote'); assert.equal(f.pedidoNosSlides, null);
  assert.throws(() => aplicar(aprovando, { tipo: 'pedir-nos-slides', texto: '  ', slides: null }), /Escreva/);
});
test('pedido que falhou pode ser desfeito e volta pra tela final', () => {
  const caiu = aplicar(aplicar(aprovando, { tipo: 'pedir-nos-slides', texto: 'x', slides: null }), { tipo: 'falhou', mensagem: 'limite' });
  assert.equal(podeDesfazer(caiu), true);
  const f = aplicar(caiu, { tipo: 'desfez', carrossel: r, postagem: aprovando.postagem });
  assert.equal(f.etapa, 'aprovacao-pacote'); assert.equal(f.erro, null); assert.equal(f.pedidoNosSlides, null);
});
test('desfazer só com o que desfazer, e nunca com a sala trabalhando', () => {
  assert.equal(podeDesfazer(aprovando), true); assert.equal(podeDesfazer({ ...aprovando, carrossel: { ...r, desfazer: false } }), false);
  const trabalhando = aplicar(aprovando, { tipo: 'pedir-nos-slides', texto: 'x', slides: null });
  assert.equal(podeDesfazer(trabalhando), false); assert.throws(() => aplicar(trabalhando, { tipo: 'desfez', carrossel: r, postagem: null }));
  assert.equal(podeDesfazer(video('aprovacao-pacote')), false);
});
test('trocar o objetivo escreve tudo de novo; refazer as legendas guarda as de hoje como recusadas', () => {
  const f = aplicar(aprovando, { tipo: 'trocou-objetivo' }); assert.equal(f.etapa, 'roteiro'); assert.equal(f.postagem, null);
  assert.equal(concluir(concluir(f, { carrossel: r }), { carrossel: r }).etapa, 'postagem');
  const l = aplicar(aprovando, { tipo: 'refazer-legendas' }); assert.equal(l.etapa, 'postagem'); assert.deepEqual(l.postagem.opcoes.map(o => o.recusada), [true, true, true]);
  const p = concluir(l, { postagem: chegou, carrossel: { ...r, revisao: 9 } }); assert.equal(p.postagem.opcoes.length, 6); assert.equal(p.postagem.escolhida, 3); assert.equal(p.carrossel.revisao, 9);
});
test('mudança à mão só atualiza o resumo', () => {
  const f = aplicar(aprovando, { tipo: 'mudou-slides', carrossel: { ...r, slides: 5 } });
  assert.equal(f.etapa, 'aprovacao-pacote'); assert.equal(f.carrossel.slides, 5); assert.equal(f.historico.length, aprovando.historico.length);
  assert.throws(() => aplicar(emRoteiro, { tipo: 'mudou-slides', carrossel: r }));
});
test('recusar o carrossel vai pros Cancelados e volta pra mesma tela', () => {
  const f = aplicar(aprovando, { tipo: 'recusou-carrossel' }); assert.equal(f.etapa, 'cancelado'); assert.equal(textoDaEspera(f), 'Carrossel recusado');
  const v = aplicar(f, { tipo: 'voltar-pra-edicao' }); assert.equal(v.etapa, 'aprovacao-pacote'); assert.deepEqual(v.postagem, aprovando.postagem);
});
test('carrossel parado num erro pode ser descartado, e volta com o mesmo erro: nada recomeça sozinho', () => {
  for (const f of [emRoteiro, concluir(emRoteiro, { carrossel: r }), concluir(concluir(emRoteiro, { carrossel: r }), { carrossel: r })]) {
    assert.throws(() => aplicar(f, { tipo: 'recusou-carrossel' }), 'trabalhando não'); assert.equal(podeDescartar(f), false);
    const falhou = aplicar(f, { tipo: 'falhou', mensagem: 'Esse texto passou do que a IA consegue ler.' }); assert.equal(podeDescartar(falhou), true);
    const fora = aplicar(falhou, { tipo: 'recusou-carrossel' }); assert.equal(fora.etapa, 'cancelado'); assert.equal(fora.erro, null); assert.equal(fora.canceladoDe, f.etapa);
    const volta = aplicar(fora, { tipo: 'voltar-pra-edicao' }); assert.equal(volta.etapa, f.etapa); assert.deepEqual(volta.erro, falhou.erro); assert.equal(emTrabalho(volta), false); assert.equal('erroDeAntes' in volta, false);
    assert.equal(aplicar(volta, { tipo: 'tentar-de-novo' }).erro, null);
  }
  const envio = { ...aprovando, etapa: 'publicando', erro: { sala: 'postagem', mensagem: 'x', em: 1 } }; assert.equal(podeDescartar(envio), false); assert.throws(() => aplicar(envio, { tipo: 'recusou-carrossel' }), 'o que pode ter saído numa rede não');
  assert.equal(podeDescartar({ ...video('roteiro'), erro: { mensagem: 'x' } }), false);
});
test('aprovado pra postar na mão ainda volta, até marcar "Já postei"', () => {
  const pronto = aplicar(aprovando, { tipo: 'aprovou', opcao: 0 });
  assert.equal(aplicar(pronto, { tipo: 'voltar-pra-aprovacao' }).etapa, 'aprovacao-pacote');
  assert.throws(() => aplicar(aplicar(pronto, { tipo: 'postado' }), { tipo: 'voltar-pra-aprovacao' }));
});
test('vídeo não ganha os eventos do carrossel, carrossel não ganha os do vídeo', () => {
  assert.throws(() => aplicar(video('aprovacao-pacote'), { tipo: 'recusou-carrossel' }));
  for (const tipo of ['pedir-nos-slides', 'buscar-imagem', 'trocou-objetivo', 'refazer-legendas', 'mudou-slides', 'desfez', 'estilo-aprovado', 'virou-tweet', 'trocou-visual', 'outra-historia']) assert.throws(() => aplicar(video('aprovacao-pacote'), { tipo, texto: 'x', carrossel: r }), /carrossel/);
  assert.throws(() => aplicar({ ...video('pronto-pra-postar'), postagem: null }, { tipo: 'voltar-pra-aprovacao' }), /Você pulou a legenda/);
  assert.throws(() => aplicar(emRoteiro, { tipo: 'pular', sala: 'postagem' }), /única aprovação/);
  assert.throws(() => aplicar(emRoteiro, { tipo: 'pular', sala: 'roteiro' }));
  assert.equal(aplicar(aprovando, { tipo: 'pular', sala: 'analise' }).pular.includes('analise'), true);
  assert.equal(jaEditado({ tipo: 'carrossel', etapa: 'concluido' }), false); assert.ok(comoEditarDeNovo({ tipo: 'carrossel', etapa: 'concluido' }).ajuste);
  assert.equal('tipo' in criarFicha({ id: 'v', porta: 'bruto' }), false); assert.equal('carrossel' in criarFicha({ id: 'v', porta: 'bruto' }), false);
});
test('rede que não recebe carrossel é recusada na aprovação', () =>
  assert.throws(() => aplicar(aprovandoCom7, { tipo: 'aprovou', opcao: 0, publicar: { contas: [{ id: 'c', plataforma: 'x' }] } }), /até 4/));
test('os textos falam de carrossel', () => {
  assert.equal(textoDaEtapa(emRoteiro), 'Escrevendo o texto dos slides'); assert.equal(textoDaEtapa(video('roteiro')), 'Escrevendo o roteiro'); assert.equal(textoDaEtapa(video('cancelado')), 'Edição cancelada');
  assert.throws(() => aplicar(emRoteiro, { tipo: 'postado' }), /Este carrossel ainda não está pronto/);
});
test('buscar outra imagem: vai direto pra montagem e volta pra aprovação com as mesmas legendas', () => {
  const f = aplicar(aprovando, { tipo: 'buscar-imagem', slide: 's3', texto: ' a loja ' }); assert.equal(f.etapa, 'montando-carrossel'); assert.deepEqual(f.buscaDeImagem, { slide: 's3', texto: 'a loja' }); assert.deepEqual(f.postagem, aprovando.postagem); assert.ok(emTrabalho(f));
  const volta = concluir(f, { carrossel: r }); assert.equal(volta.etapa, 'aprovacao-pacote'); assert.equal(volta.buscaDeImagem, null); assert.deepEqual(volta.postagem, aprovando.postagem);
  const caiu = aplicar(f, { tipo: 'falhou', mensagem: 'limite' }); assert.deepEqual(aplicar(caiu, { tipo: 'tentar-de-novo' }).buscaDeImagem, f.buscaDeImagem); assert.equal(aplicar(caiu, { tipo: 'desfez', carrossel: r, postagem: aprovando.postagem }).buscaDeImagem, null);
  assert.throws(() => aplicar(aprovando, { tipo: 'buscar-imagem', slide: 's3', texto: ' ' }), /Escreva o que/); assert.throws(() => aplicar(emRoteiro, { tipo: 'buscar-imagem', slide: 's3', texto: 'x' }), /tela de aprovação/);
});
test('quem espera um estilo pode virar Tweet: volta pro Roteiro, e só dali', () => {
  const espera = concluir(emRoteiro, { carrossel: r, semEstilo: true }), f = aplicar(espera, { tipo: 'virou-tweet' }); assert.equal(f.etapa, 'roteiro'); assert.equal(f.carrossel, null, 'o resumo era dos slides de antes'); assert.ok(emTrabalho(f));
  for (const x of [emRoteiro, aprovando, aplicar(espera, { tipo: 'estilo-aprovado' })]) assert.throws(() => aplicar(x, { tipo: 'virou-tweet' }), /não está esperando o estilo/);
});
test('trocar o visual refaz tudo a partir do Roteiro; desfazer e tentar de novo valem se cair no meio', () => {
  const f = aplicar(aprovando, { tipo: 'trocou-visual', visual: 'tweet' }); assert.equal(f.etapa, 'roteiro'); assert.equal(f.trocaDeVisual, 'tweet'); assert.equal(f.postagem, null); assert.ok(emTrabalho(f));
  const caiu = aplicar(f, { tipo: 'falhou', mensagem: 'x' }); assert.equal(aplicar(caiu, { tipo: 'tentar-de-novo' }).trocaDeVisual, 'tweet'); assert.equal(podeDesfazer(caiu), true); const d = aplicar(caiu, { tipo: 'desfez', carrossel: r, postagem: aprovando.postagem }); assert.equal(d.trocaDeVisual, null); assert.deepEqual(d.postagem, aprovando.postagem);
  const m = concluir(f, { carrossel: r, semEstilo: false }); assert.equal(m.etapa, 'montando-carrossel'); assert.equal(m.trocaDeVisual, null); assert.equal(concluir(m, { carrossel: r }).etapa, 'postagem'); for (const x of [emRoteiro, f, m]) assert.throws(() => aplicar(x, { tipo: 'trocou-visual', visual: 'tweet' }), /tela de aprovação/);
});
test('outra história: as legendas só saem quando ela é achada; sem achar, volta pra aprovação como estava', () => {
  const f = aplicar(aprovando, { tipo: 'outra-historia', dica: ' a do Nubank ' }, 77); assert.equal(f.etapa, 'roteiro'); assert.deepEqual(f.outraHistoria, { dica: 'a do Nubank', em: 77 }); assert.deepEqual(f.postagem, aprovando.postagem); assert.equal(aplicar(aprovando, { tipo: 'outra-historia' }).outraHistoria.dica, '');
  const nada = concluir(f, { carrossel: r, semMudar: true }); assert.equal(nada.etapa, 'aprovacao-pacote'); assert.deepEqual(nada.postagem, aprovando.postagem); assert.equal(nada.outraHistoria, null);
  const achou = concluir(f, { carrossel: r }); assert.equal(achou.etapa, 'montando-carrossel'); assert.equal(achou.postagem, null); assert.equal(achou.outraHistoria, null); assert.throws(() => aplicar(emRoteiro, { tipo: 'outra-historia' }), /tela de aprovação/);
});
test('vídeo pronto: já foi exportado, ou o MP4 está lá; carrossel nunca é', () => {
  const v = etapa => ({ ...criarFicha({ id: 'v', porta: 'bruto', tema: 't', agora: 1 }), etapa });
  for (const etapa of ['postagem', 'aprovacao-pacote', 'concluido']) assert.equal(videoPronto(v(etapa), null), true, etapa); for (const etapa of ['editando', 'aprovacao-video', 'exportando', 'cancelado']) { assert.equal(videoPronto(v(etapa), null), false, etapa); assert.equal(videoPronto(v(etapa), 5), true, etapa); }
  assert.equal(videoPronto({ ...emRoteiro, etapa: 'concluido' }, 5), false);
});
test('por que um vídeo ainda não vira carrossel', () => {
  const v = etapa => ({ ...criarFicha({ id: 'v', porta: 'bruto', tema: 't', agora: 1 }), etapa });
  assert.equal(porQueNaoVira(v('concluido'), 5), null); assert.equal(porQueNaoVira(v('exportando'), 5), 'Espere a exportação deste vídeo terminar.'); assert.equal(porQueNaoVira(v('exportando'), null), 'Espere a exportação deste vídeo terminar.'); assert.match(porQueNaoVira(v('editando'), null), /ainda não foi exportado/); assert.match(porQueNaoVira(emRoteiro, null), /já é um carrossel/);
});
