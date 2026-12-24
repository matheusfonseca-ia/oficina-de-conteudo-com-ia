// The task given to whoever reads. The sentences are the ones of the sixth real run, where all that was still wrong was here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defeitosDaTarefa, lerTarefa, pareceTecnica, tarefaAgora } from '../lib/tarefa.mjs';

const slides = (...l) => l.map((texto, i) => ({ id: `s${i + 1}`, tipo: 'tweet', campos: { texto } }));
const OITO = 'Eu ia culpar a muda.\n\nHoje, anota o que **matou a última planta** antes de comprar outra.\n\nCabe no bloco de notas.', TRES = slides('Capa', OITO, 'Me segue.');
const DELA = { slide: 's2', frase: 'Hoje, anota o que matou a última planta antes de comprar outra.' };

test('a tarefa é achada pelo slide e pela frase, e só vale a que está escrita ali', () => {
  const t = lerTarefa({ slide: 2, frase: 'hoje, anota o que **matou a última planta** antes de comprar outra' }, TRES); assert.deepEqual(tarefaAgora(t, TRES), DELA); assert.deepEqual(tarefaAgora(lerTarefa({ slide: 's2', frase: DELA.frase }, TRES), TRES), DELA);
  assert.deepEqual(tarefaAgora(lerTarefa({ slide: 1, frase: DELA.frase }, TRES), TRES), DELA, 'errou o número do slide'); for (const v of [null, undefined, {}, { slide: 2, frase: 'Compra uma planta nova.' }, { slide: 2, frase: 7 }, 'x']) assert.equal(lerTarefa(v, TRES), null);
  const duas = lerTarefa({ slide: 2, frase: 'Hoje, anota o que matou a última planta antes de comprar outra. Cabe no bloco de notas.' }, TRES); assert.equal(tarefaAgora(duas, TRES).frase, `${DELA.frase} Cabe no bloco de notas.`);
});
test('acompanha a mudança à mão sem mentir: mexida, atualiza; trocada por outra coisa, apagada ou com o slide tirado, some', () => {
  const t = lerTarefa(DELA, TRES), agora = texto => tarefaAgora(t, slides('Capa', texto, 'Me segue.'));
  assert.deepEqual(agora('Outra abertura.\n\nHoje, anota o que matou a última planta antes de comprar outra.'), DELA); assert.deepEqual(agora('Eu ia culpar a muda.\n\nHoje, anota o que matou a sua última planta, antes de sair pra comprar outra.\n\nCabe no bloco de notas.'), { slide: 's2', frase: 'Hoje, anota o que matou a sua última planta, antes de sair pra comprar outra.' });
  assert.equal(agora('Eu ia culpar a muda.\n\nPlanta é bicho teimoso.\n\nCabe no bloco de notas.'), null); assert.equal(agora(''), null); assert.equal(tarefaAgora(t, TRES.filter(s => s.id !== 's2')), null); assert.equal(tarefaAgora(null, TRES), null); assert.deepEqual(tarefaAgora(t, [TRES[2], TRES[1], TRES[0]]), DELA, 'mudou de lugar');
});
test('tarefa com condição ou comprida tem defeito; "se" de quem pergunta não é condição', () => {
  for (const x of ['Hoje, leva uma planta de casa pra sua mesa, e se ela crescer fina e comprida, é pouca luz.', 'Usa essa sobra em 3 ou 4 dias, desde que fique na geladeira.', 'Guarda o recibo, a não ser que seja nota fiscal.', 'Confere se tem nome e CPF e, se não for nota fiscal, data e assinatura.', 'Caso a terra esteja seca, rega.', 'Se murchar, rega.', 'Se chover, deixa pra depois.', 'Congela o que sobrou, se sobrar.', 'Olha a planta e se crescer demais, corta.', 'Rega se a terra estiver seca.', 'Olha a terra se chover.']) assert.match(defeitosDaTarefa(x).join(), /condição/, x);
  for (const x of [DELA.frase, 'Olha se a terra está seca.', 'Pergunta pra ele se dá pra jantar sem celular.', 'Anota se foi água ou sol.', 'Combina um jantar sem celular esta semana.', 'Lembra-se da última que morreu e escreve o que foi.', 'Vê se cabe uma cadeira ali.', 'Pergunta pra sua mãe se ela ainda tem a receita.', 'Olha embaixo das folhas se tem bicho.', 'Confere na sua agenda se o jantar de quinta está livre.', 'Observa se a folha nova está menor.', 'Checa se o pote tem tampa.', 'Anota no caderno se a terra estava seca.', 'Nota se ela virou pra janela.', 'Decide com ele se vale repetir.', 'Deixa a planta se acostumar com o canto.', 'Hoje, se pergunta o que matou a última.']) assert.deepEqual(defeitosDaTarefa(x), [], x);
  assert.match(defeitosDaTarefa('Hoje, pega o último recibo de psicólogo ou fisioterapeuta e confere a descrição do serviço, o nome, o endereço e o CPF ou CNPJ de quem atendeu, quem pagou e quem foi atendido.').join(), /palavras, e o máximo é 25/);
});
test('o que é regra técnica pelas palavras, diga o que disser a resposta', () => {
  for (const x of ['Esse mês tem carnê-leão pra pagar.', 'Define um pró-labore de um salário mínimo.', 'Cobre o vaso com um saco plástico transparente.', 'Toma 30 g de proteína no café.', 'Aduba duas vezes.', 'Paga o DARF até o dia 20.', 'Declara a bolsa nos isentos.', 'Rega duas vezes por semana.', 'Põe na geladeira em até duas horas.', 'Hoje, rega a muda até a terra encharcar bem.', 'Anota o valor e paga a guia.']) assert.equal(pareceTecnica(x), true, x);
  for (const x of ['Cria uma etiqueta e guarda o próximo recibo no dia em que pagar.', 'Lista quem te paga.', 'Anota a hora em que a fome volta.', 'Põe uma xícara a mais de arroz na panela.', DELA.frase, 'Olha a terra antes de regar.', 'Anota o dia da última rega.', 'Lista o que você declara todo ano.', 'Separa o dinheiro de quem te paga.']) assert.equal(pareceTecnica(x), false, x);
});
