// The calendar without the page: which date and which state each content has, the weeks and the hour it falls on. The clock is always given and
// is the one of Brazil in this whole file (node --test gives each file its own process).
process.env.TZ = 'America/Sao_Paulo';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { andar, comHora, comoEsta, dataDe, marcadosNaSemana, mesDe, passouDoDia, podeMudarData, porDia, semanaDe } from '../lib/calendario.mjs';
import { criarCarrossel, criarFicha, ETAPAS } from '../lib/ficha.mjs';

const em = (a, m, d, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString(), ms = (...a) => Date.parse(em(...a));
const AGORA = ms(2026, 12, 23, 10); // a Wednesday
const video = (etapa, extra = {}) => ({ ...criarFicha({ id: etapa, porta: 'ideia', tema: 'T', agora: 1 }), etapa, ...extra });
const conta = (status, extra = {}) => ({ plataforma: 'tiktok', usuario: '@a', status, postId: 'p1', ...extra });
const publicacao = (quando, contas = { a: conta('esperando') }, extra = {}) => ({ pedido: { contas: [], quando }, contas, postIds: ['p1'], publicadoEm: null, erro: null, ...extra });
const passo = (nota, quando, etapa = 'x') => ({ em: quando, etapa, nota });

// ---- the date ----
test('dataDe: o plano vale em qualquer etapa antes de agendar, e sem plano só o pronto pra postar tem a sugestão', () => {
  const plano = em(2026, 12, 28, 19), horario = em(2026, 12, 26, 18);
  for (const etapa of ['pesquisa', 'roteiro', 'aguardando-gravacao', 'editando', 'aprovacao-video', 'postagem', 'aprovacao-pacote', 'pronto-pra-postar'])
    assert.deepEqual(dataDe(video(etapa, { dataPlanejada: plano, postagem: { horario } })), { em: plano, de: 'plano' }, etapa);
  assert.deepEqual(dataDe(video('pronto-pra-postar', { postagem: { horario } })), { em: horario, de: 'sugestao' });
  assert.equal(dataDe(video('aprovacao-pacote', { postagem: { horario } })), null, 'antes de aprovar, a sugestão ainda não é uma data');
  assert.equal(dataDe(video('pronto-pra-postar', { postagem: { horario: null } })), null); assert.equal(dataDe(video('pronto-pra-postar', { postagem: null })), null);
  assert.equal(dataDe(video('cancelado', { dataPlanejada: plano })), null);
});
test('dataDe: agendado e publicando têm a data do pedido; sem agendamento, a hora em que foi mandado', () => {
  const quando = em(2026, 12, 30, 9);
  for (const etapa of ['agendado', 'publicando']) {
    assert.deepEqual(dataDe(video(etapa, { dataPlanejada: em(2026, 12, 1), publicacao: publicacao(quando) })), { em: quando, de: 'agendado' });
    const historico = [passo('aprovado pra publicar', ms(2026, 12, 1)), passo('cancelado', ms(2026, 12, 2)), passo('aprovado pra publicar', ms(2026, 12, 23, 9)), passo('enviado', ms(2026, 12, 23, 9, 5))];
    assert.deepEqual(dataDe(video(etapa, { publicacao: publicacao(null), historico })), { em: em(2026, 12, 23, 9), de: 'agendado' });
  }
});
test('dataDe: no ar é o dia em que saiu, também quando a Oficina só viu dias depois ou o post foi na mão', () => {
  for (const etapa of ['aguardando-numeros', 'analise', 'concluido']) {
    assert.deepEqual(dataDe(video(etapa, { dataPlanejada: em(2027, 1, 5), publicacao: publicacao(null, {}, { publicadoEm: em(2026, 12, 20) }) })), { em: em(2026, 12, 20), de: 'publicado' });
    assert.equal(dataDe(video(etapa, { publicacao: publicacao(em(2026, 12, 18, 19), {}, { publicadoEm: em(2026, 12, 20) }) })).em, em(2026, 12, 18, 19), 'saiu na hora agendada');
  }
  assert.deepEqual(dataDe(video('concluido', { historico: [passo('postado', ms(2026, 12, 21, 20))] })), { em: em(2026, 12, 21, 20), de: 'publicado' });
  assert.equal(dataDe(video('concluido', { dataPlanejada: em(2027, 1, 5) })), null, 'terminou sem sair por aqui: não se inventa um dia');
});
test('ficha da 0.10.0, sem o campo novo, abre igual', () => {
  const velha = video('editando'); delete velha.dataPlanejada; assert.equal(dataDe(velha), null); assert.equal(passouDoDia(velha, AGORA), false); assert.deepEqual(porDia([velha]).semData, [velha]);
  const pronta = video('pronto-pra-postar', { postagem: { horario: em(2026, 12, 26, 18) } }); delete pronta.dataPlanejada; assert.equal(dataDe(pronta).de, 'sugestao');
});

// ---- what the card says ----
const diz = (v, extra = {}, agora = AGORA) => { const { cor, texto, nota } = comoEsta(v, { agora, estilosDeCarrossel: { total: 0, desenhando: 0, praVer: 0 }, ...extra }); return [cor, texto, ...(nota ? [nota] : [])].join(' | '); };
const roteiro = gancho => ({ gancho, desenvolvimento: ['b'] }), slides = (etapa, extra = {}) => ({ ...criarCarrossel({ id: 'c', tema: 'S', agora: 1 }), etapa, ...extra });
test('comoEsta: o que espera a pessoa diz a chamada da tela inicial, e "Em produção" é só quando a sala trabalha', () => {
  const DIZ = { 'escolha-referencia': 'Escolher referência', 'aprovacao-roteiro': 'Aprovar roteiro', 'aguardando-gravacao': 'Mandar gravação', 'escolhas-edicao': 'Escolher estilo', 'aprovacao-video': 'Aprovar vídeo', 'esperando-estilo': 'Criar estilo', 'aprovacao-pacote': 'Escolher legenda' };
  const FORA = { 'pronto-pra-postar': 'pronto | Pronto pra postar', 'publicando': 'agendado | Enviando…', 'agendado': 'agendado | Publicando…', 'aguardando-numeros': 'no-ar | No ar', 'analise': 'no-ar | No ar', 'concluido': 'no-ar | No ar' };
  for (const etapa of Object.keys(ETAPAS)) if (etapa !== 'cancelado') assert.equal(diz(video(etapa)), FORA[etapa] ?? (DIZ[etapa] ? `espera | ${DIZ[etapa]}` : 'producao | Em produção'), etapa);
  for (const etapa of Object.keys(DIZ)) assert.equal(diz(video(etapa, { trabalhando: true })), 'producao | Em produção', `${etapa}, com a sala trabalhando`);
  assert.equal(diz(video('aprovacao-roteiro', { roteiros: [{ angulo: 'historia', roteiro: roteiro('a') }, { angulo: 'erro', roteiro: roteiro('b') }] })), 'espera | Escolher roteiro');
  assert.equal(diz(slides('aprovacao-pacote')), 'espera | Aprovar carrossel'); assert.equal(diz(slides('esperando-estilo'), { estilosDeCarrossel: { total: 1, desenhando: 1, praVer: 0 } }), 'producao | Em produção', 'o estilo está sendo desenhado');
  assert.equal(diz(slides('esperando-estilo'), { estilosDeCarrossel: { total: 1, desenhando: 0, praVer: 1 } }), 'espera | Ver estilo');
});
test('comoEsta: pronto pra postar com dia é "Você posta" e, na hora, "Hora de postar"', () => {
  const pronto = extra => diz(video('pronto-pra-postar', extra));
  assert.equal(pronto({ dataPlanejada: em(2026, 12, 23, 11) }), 'pronto | Você posta'); assert.equal(pronto({ postagem: { horario: em(2026, 12, 24) } }), 'pronto | Você posta', 'o dia sugerido também é um dia');
  assert.equal(pronto({ dataPlanejada: em(2026, 12, 23, 9) }), 'espera | Hora de postar'); assert.equal(pronto({ dataPlanejada: em(2026, 12, 20) }), 'espera | Hora de postar'); assert.equal(pronto({}), 'pronto | Pronto pra postar');
});
test('comoEsta: mandado pra sair agora, ou com a hora já chegada, é "Publicando…" até o resultado', () => {
  const em_ = quando => diz(video('agendado', { publicacao: publicacao(quando), historico: [passo('enviado', AGORA - 60_000)] }));
  assert.equal(em_(null), 'agendado | Publicando…'); assert.equal(em_(em(2026, 12, 23, 9, 50)), 'agendado | Publicando…'); assert.equal(em_(em(2026, 12, 23, 11)), 'agendado | Agendado'); assert.equal(em_(em(2026, 12, 23, 8)), 'agendado | Publicando…', 'mandado depois da hora'); 
});
test('comoEsta: o envio anterior que saiu ganha de "Não saiu"; no TikTok, é rascunho', () => {
  const v = (redes, extra = {}) => video('aprovacao-pacote', { publicacao: publicacao(null, { a: conta('enviando') }, { erro: 'x' }), envioAnterior: { semResposta: false, saiu: { em: em(2026, 12, 22, 18), redes }, registro: { nome: 'x:1' }, ...extra } }), IG = { plataforma: 'instagram', usuario: '@a' }, TK = { plataforma: 'tiktok', usuario: '@a' };
  assert.equal(diz(v([IG])), 'no-ar | No ar (envio anterior)'); assert.equal(diz(v([IG, TK])), 'no-ar | No ar (envio anterior) | Falta publicar no TikTok'); assert.equal(diz(v([TK])), 'pronto | Falta publicar no TikTok (envio anterior)');
  assert.equal(diz(v([IG], { mesmoAssim: 'x:1' })), 'espera | Escolher legenda', 'ela já sabe, e vai publicar outro'); assert.equal(diz(v([IG], { nome: 'x:1' })), 'erro | Não saiu', 'era da versão de antes: esta ainda não saiu');
});
test('comoEsta: o que deu errado; e o post que nenhuma rede aceitou "Não saiu"', () => {
  const umaFalhou = publicacao(em(2026, 12, 20), { a: conta('publicado', { plataforma: 'youtube' }), b: conta('falhou') }), nenhuma = publicacao(em(2026, 12, 20), { a: conta('falhou') }, { erro: 'O Post for Me não conseguiu postar: x' });
  for (const etapa of ['roteiro', 'editando', 'publicando']) assert.equal(diz(video(etapa, { erro: { mensagem: 'x' } })), 'erro | Deu erro', etapa);
  for (const etapa of ['agendado', 'aguardando-numeros']) assert.equal(diz(video(etapa, { publicacao: umaFalhou })), 'erro | Deu erro', etapa);
  assert.equal(diz(video('aprovacao-pacote', { publicacao: nenhuma })), 'erro | Não saiu'); assert.equal(diz(video('concluido', { publicacao: umaFalhou })), 'no-ar | No ar', 'terminado, não há mais o que resolver');
});
test('comoEsta: TikTok que só chegou como rascunho não está no ar, até os números chegarem ou ela dizer', () => {
  const saiu = (contas, mais = {}) => diz(video('aguardando-numeros', { publicacao: publicacao(em(2026, 12, 20), contas), ...mais })), yt = status => conta(status, { plataforma: 'youtube' }), FALTA = 'pronto | Falta publicar no TikTok';
  assert.equal(saiu({ a: conta('publicado') }), FALTA); assert.equal(saiu({ a: conta('publicado', { plataforma: 'tiktok_business' }) }), FALTA);
  assert.equal(saiu({ a: conta('publicado'), b: yt('publicado') }), 'no-ar | No ar | Falta publicar no TikTok'); assert.equal(saiu({ a: conta('publicado'), b: yt('manual') }), 'no-ar | No ar | Falta publicar no TikTok', 'na mão também está no ar');
  assert.equal(saiu({ a: conta('manual') }), 'no-ar | No ar', 'postado na mão, o TikTok está no ar'); assert.equal(saiu({ b: yt('publicado') }), 'no-ar | No ar');
  assert.equal(saiu({ a: conta('publicado', { publicou: true }) }), 'no-ar | No ar', 'ela disse'); const lido = porRede => ({ analise: { proxima: null, leituras: [{ marco: '48h', numeros: porRede && { porRede } }] } });
  assert.equal(saiu({ a: conta('publicado') }, lido({ tiktok: { views: 3 } })), 'no-ar | No ar', 'os números mostram'); for (const l of [null, { youtube: {} }]) assert.equal(saiu({ a: conta('publicado') }, lido(l)), FALTA);
});
test('marcadosNaSemana: só o que ainda vem, e sem erro', () => {
  const n = v => marcadosNaSemana([v], AGORA), agendado = (quando, contas) => video('agendado', { publicacao: publicacao(quando, contas) }), plano = em(2026, 12, 25);
  assert.equal(n(agendado(em(2026, 12, 23, 9))), 0, 'a hora já veio'); assert.equal(n(video('agendado', { publicacao: publicacao(null), historico: [passo('aprovado pra publicar', AGORA - 1000)] })), 0, 'publicar agora'); assert.equal(n(agendado(em(2026, 12, 23, 11))), 1); assert.equal(n(agendado(em(2026, 12, 24), { a: conta('falhou'), b: conta('esperando') })), 0);
  assert.equal(n(video('editando', { dataPlanejada: em(2026, 12, 23, 9) })), 1, 'marcado pra hoje ainda é hoje'); assert.equal(n(video('editando', { dataPlanejada: plano, erro: { mensagem: 'x' } })), 0); assert.equal(n(video('aprovacao-pacote', { dataPlanejada: plano, publicacao: publicacao(null, { a: conta('falhou') }, { erro: 'x' }) })), 0, 'não saiu');
  assert.equal(n(video('aprovacao-pacote', { dataPlanejada: plano, envioAnterior: { semResposta: false, saiu: { em: em(2026, 12, 24), redes: [] } } })), 0, 'o envio anterior já saiu');
});
test('marcadosNaSemana: com dia escolhido ou agendado, de hoje até sábado', () => {
  const plano = (dia, etapa = 'editando') => video(etapa, { dataPlanejada: em(2026, 12, dia) }), n = videos => marcadosNaSemana(videos, AGORA);
  assert.equal(n([plano(23), plano(26, 'aprovacao-pacote'), video('agendado', { publicacao: publicacao(em(2026, 12, 25)) })]), 3);
  assert.equal(n([plano(22), plano(27), plano(24, 'cancelado'), video('editando'), video('pronto-pra-postar', { postagem: { horario: em(2026, 12, 24) } }), video('concluido', { publicacao: publicacao(null, {}, { publicadoEm: em(2026, 12, 23) }) })]), 0, 'passou, semana que vem, cancelado, sem dia, só sugestão e no ar');
});

// ---- the day that passed and what may change ----
test('passouDoDia: só plano ou sugestão, de um dia antes de hoje, e que não saiu', () => {
  const p = (quando, etapa = 'editando') => passouDoDia(video(etapa, { dataPlanejada: quando }), AGORA);
  assert.equal(p(em(2026, 12, 22, 23, 59)), true); assert.equal(p(em(2026, 12, 23, 0, 0)), false, 'hoje mais cedo ainda é hoje'); assert.equal(p(em(2026, 12, 24)), false); assert.equal(p(null), false);
  assert.equal(passouDoDia(video('pronto-pra-postar', { postagem: { horario: em(2026, 12, 20) } }), AGORA), true);
  assert.equal(passouDoDia(video('agendado', { publicacao: publicacao(em(2026, 12, 20)) }), AGORA), false);
  assert.equal(passouDoDia(video('concluido', { publicacao: publicacao(null, {}, { publicadoEm: em(2026, 12, 20) }) }), AGORA), false); assert.equal(p(em(2026, 12, 20), 'cancelado'), false);
});
test('passouDoDia na virada: às 23:30 ainda não passou, à meia-noite sim, também em 31/12', () => {
  const v = video('editando', { dataPlanejada: em(2026, 12, 31, 18) });
  assert.equal(passouDoDia(v, ms(2026, 12, 31, 23, 30)), false, '23:30 no Brasil já é amanhã em Londres'); assert.equal(passouDoDia(v, ms(2027, 1, 1, 0, 0)), true);
  assert.equal(passouDoDia(video('editando', { dataPlanejada: em(2026, 12, 31, 23, 30) }), ms(2026, 12, 31, 23, 45)), false);
});
test('podeMudarData: o que saiu ou está saindo não muda; o resto sim', () => {
  const daqui = min => video('agendado', { publicacao: publicacao(new Date(AGORA + min * 60_000).toISOString()) });
  for (const etapa of ['aguardando-numeros', 'analise', 'concluido']) assert.equal(podeMudarData(video(etapa), AGORA), 'Esse post já saiu.', etapa);
  assert.equal(podeMudarData(video('publicando', { publicacao: publicacao(em(2027, 1, 5)) }), AGORA), 'Esse post já está sendo publicado.');
  assert.equal(podeMudarData(daqui(2), AGORA), 'Esse post já está sendo publicado.'); assert.equal(podeMudarData(daqui(-5), AGORA), 'Esse post já está sendo publicado.'); assert.equal(podeMudarData(daqui(3), AGORA), null);
  assert.equal(podeMudarData(video('agendado', { publicacao: publicacao(null) }), AGORA), 'Esse post já está sendo publicado.');
  assert.equal(podeMudarData(video('agendado', { publicacao: publicacao(em(2027, 1, 5), { a: conta('publicado'), b: conta('esperando') }) }), AGORA), 'Esse post já saiu.');
  for (const etapa of ['pesquisa', 'editando', 'exportando', 'aprovacao-pacote', 'pronto-pra-postar']) assert.equal(podeMudarData(video(etapa), AGORA), null, etapa);
});

// ---- weeks and months ----
test('semanaDe: de domingo a sábado, na virada do mês, do ano e em fevereiro', () => {
  assert.deepEqual(semanaDe('2026-12-23'), ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
  for (const d of ['2026-12-27', '2026-12-31', '2027-01-01', '2027-01-02']) assert.deepEqual(semanaDe(d), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'], d);
  assert.deepEqual(semanaDe('2028-02-29').slice(0, 5), ['2028-02-27', '2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02']);
});
test('semanaDe no horário de verão: o dia que começa à 1h não some nem se repete', () => {
  assert.deepEqual(semanaDe('2018-11-04'), ['2018-11-04', '2018-11-05', '2018-11-06', '2018-11-07', '2018-11-08', '2018-11-09', '2018-11-10']);
  assert.deepEqual(semanaDe('2018-02-17').slice(5), ['2018-02-16', '2018-02-17']); assert.equal(andar('2018-02-17', 'semana', 1), '2018-02-24'); assert.equal(andar('2018-11-03', 'semana', 1), '2018-11-10');
});
test('mesDe: semanas inteiras, do domingo antes do dia 1 ao sábado depois do último', () => {
  const jan = mesDe('2027-01-15'); assert.equal(jan.length, 6); assert.equal(jan[0][0], '2026-12-27'); assert.equal(jan[0][5], '2027-01-01'); assert.equal(jan[5][6], '2027-02-06');
  const fev = mesDe('2026-02-28'); assert.equal(fev.length, 4, 'fevereiro de 2026 cabe em quatro semanas'); assert.equal(fev[0][0], '2026-02-01'); assert.equal(fev[3][6], '2026-02-28');
  const dez = mesDe('2026-12-31'); assert.equal(dez.at(-1)[6], '2027-01-02'); assert.ok(dez.every(s => s.length === 7)); assert.equal(new Set(dez.flat()).size, dez.length * 7);
});
test('andar: semana e mês, sem pular fevereiro', () => {
  assert.equal(andar('2026-12-30', 'semana', 1), '2027-01-06'); assert.equal(andar('2027-01-03', 'semana', -1), '2026-12-27');
  assert.equal(andar('2027-01-31', 'mes', 1), '2027-02-28'); assert.equal(andar('2028-01-31', 'mes', 1), '2028-02-29'); assert.equal(andar('2026-12-31', 'mes', 1), '2027-01-31'); assert.equal(andar('2027-01-15', 'mes', -1), '2026-12-15');
  assert.equal(andar('2027-03-31', 'mes', -1), '2027-02-28'); assert.equal(andar('2026-12-23', 'mes', 0), '2026-12-23');
});

// ---- each content on its day ----
test('porDia: no dia do computador, na ordem da hora, e sem data só o que ainda pode sair', () => {
  const v = (id, etapa, extra) => ({ ...video(etapa, extra), id });
  const tarde = v('tarde', 'editando', { dataPlanejada: em(2026, 12, 31, 23, 30) }), cedo = v('cedo', 'agendado', { publicacao: publicacao(em(2026, 12, 31, 9)) }), ano = v('ano', 'roteiro', { dataPlanejada: em(2027, 1, 1, 0, 0) }), saiu = v('saiu', 'concluido', { historico: [passo('postado', ms(2026, 12, 30))] });
  const sem = v('sem', 'editando'), aprovar = v('aprovar', 'aprovacao-pacote', { postagem: { horario: em(2026, 12, 30) } });
  const r = porDia([tarde, sem, ano, cedo, v('cancelado', 'cancelado', { dataPlanejada: em(2026, 12, 31) }), saiu, aprovar, v('guardada', 'concluido')]);
  assert.deepEqual([...r.dias].map(([d, l]) => [d, l.map(x => x.id)]), [['2026-12-30', ['saiu']], ['2026-12-31', ['cedo', 'tarde']], ['2027-01-01', ['ano']]]);
  assert.deepEqual(r.semData.map(x => x.id), ['sem', 'aprovar']); assert.equal(r.dias.get('2026-12-31')[1], tarde);
});

// ---- the hour ----
test('comHora: mantém a hora que tinha, depois a da sugestão, depois 18:00', () => {
  assert.equal(comHora('2027-01-01', video('editando', { dataPlanejada: em(2026, 12, 24, 23, 30), postagem: { horario: em(2026, 12, 24, 12) } }), AGORA), em(2027, 1, 1, 23, 30));
  assert.equal(comHora('2026-12-28', video('agendado', { publicacao: publicacao(em(2026, 12, 24, 9, 15)) }), AGORA), em(2026, 12, 28, 9, 15));
  assert.equal(comHora('2026-12-28', video('aprovacao-pacote', { postagem: { horario: em(2026, 12, 24, 12, 30) } }), AGORA), em(2026, 12, 28, 12, 30));
  assert.equal(comHora('2028-02-29', video('editando'), AGORA), em(2028, 2, 29, 18)); assert.equal(comHora('2026-12-28', null, AGORA), em(2026, 12, 28, 18), 'o que ainda vai ser criado');
});
test('comHora hoje: a hora que ainda vem fica; a que passou vira a próxima cheia, com folga pra agendar e sem sair do dia', () => {
  const as = (h, min, hora = 9) => comHora('2026-12-23', video('editando', { dataPlanejada: em(2026, 12, 20, hora) }), ms(2026, 12, 23, h, min));
  assert.equal(as(10, 0, 19), em(2026, 12, 23, 19)); assert.equal(as(10, 20), em(2026, 12, 23, 11)); assert.equal(as(10, 0), em(2026, 12, 23, 11)); assert.equal(as(10, 59), em(2026, 12, 23, 12), '11:00 está a um minuto: não dá pra agendar');
  assert.equal(as(23, 30), em(2026, 12, 23, 23, 59), 'a próxima hora cheia já seria amanhã');
  const virada = comHora('2026-12-31', video('editando'), ms(2026, 12, 31, 23, 30)); assert.equal(virada, em(2026, 12, 31, 23, 59));
});

// ---- the field of "Agendar" ----
test('Agendar começa no dia marcado, também quando ele já passou; sem dia, na sugestão', async () => {
  const { pintarPublicar } = await import('../src/publicar.js'), campo = { value: '' }, bloco = { querySelectorAll: () => [], querySelector: s => (s.includes('data-campo="quando"') ? campo : null) };
  globalThis.document = { activeElement: null }; const daqui = d => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), x.getDate() + d, 23, 30); }, local = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T23:30`;
  const mostra = (id, dataPlanejada, horario) => { pintarPublicar({ querySelector: s => (s === '.publicar' ? bloco : null) }, { id, dataPlanejada, postagem: { horario } }); return campo.value; };
  try {
    assert.equal(mostra('a', daqui(3).toISOString(), daqui(1).toISOString()), local(daqui(3))); assert.equal(mostra('b', daqui(-3).toISOString(), daqui(1).toISOString()), local(daqui(-3)));
    assert.equal(mostra('c', null, daqui(1).toISOString()), local(daqui(1))); assert.equal(mostra('d', undefined, daqui(1).toISOString()), local(daqui(1)));
  } finally { delete globalThis.document; }
});

test('publicar na hora é só com um clique em "Publicar agora": com dia marcado o começo é Agendar, e a hora que chega não muda isso', async () => {
  const { cuidarDasContas, mudouPublicar, pintarPublicar } = await import('../src/publicar.js'), radio = quando => ({ dataset: { quando }, checked: false, closest: () => ({ classList: { toggle() {} } }) }), agora = radio('agora'), agendar = radio('agendar'), campo = { value: '', dataset: {} }, btn = { textContent: '', dataset: {} };
  const bloco = { querySelectorAll: s => (s.includes('data-quando') ? [agora, agendar] : []), querySelector: s => (s.includes('data-campo="quando"') ? campo : s.includes('data-conta]:checked') ? {} : null) }, el = { querySelectorAll: () => [], querySelector: s => (s === '.publicar' ? bloco : s.includes('data-acao="publicar"') ? btn : null) };
  const v = (id, dataPlanejada, etapa = 'aprovacao-pacote') => ({ id, etapa, dataPlanejada, postagem: { horario: em(2099, 1, 1) } }), diz = x => { pintarPublicar(el, x); return `${btn.textContent}|${agora.checked ? 'agora' : 'agendar'}`; }, ja = new Date(Date.now() - 1000).toISOString(), vem = new Date(Date.now() + 9e6).toISOString();
  globalThis.document = { activeElement: null };
  try {
    assert.equal(diz(v('h1', vem)), 'Agendar|agendar'); assert.equal(diz(v('h1', ja)), 'Escolher outro horário|agendar', 'a hora chegou com a tela aberta'); assert.equal(diz(v('h2', null)), 'Publicar|agora', 'sem dia, como sempre');
    mudouPublicar(agora, el, v('h1', ja)); assert.equal(diz(v('h1', ja)), 'Publicar|agora', 'ela clicou'); cuidarDasContas({ conexoes: {}, videos: [v('h1', vem)] }); assert.equal(diz(v('h1', vem)), 'Agendar|agendar', 'outro dia marcado depois');
    mudouPublicar(agora, el, v('h1', vem)); cuidarDasContas({ conexoes: {}, videos: [v('h1', vem, 'publicando')] }); assert.equal(diz(v('h1', vem)), 'Agendar|agendar', 'o "agora" de uma aprovação não vale pra seguinte');
  } finally { delete globalThis.document; }
});

test('sem dia marcado, a tela abre no jeito da última vez; com dia, em Agendar', async () => {
  const { cuidarDasContas, pintarPublicar } = await import('../src/publicar.js'), radio = quando => ({ dataset: { quando }, checked: false, closest: () => ({ classList: { toggle() {} } }) }), agora = radio('agora'), agendar = radio('agendar'), campo = { value: '', dataset: {} };
  const bloco = { querySelectorAll: s => (s.includes('data-quando') ? [agora, agendar] : []), querySelector: s => (s.includes('data-campo="quando"') ? campo : null) }, el = { querySelector: s => (s === '.publicar' ? bloco : null) }, abre = (id, dataPlanejada = null) => { pintarPublicar(el, { id, etapa: 'aprovacao-pacote', dataPlanejada, postagem: { horario: em(2099, 1, 1) } }); return agora.checked ? 'agora' : 'agendar'; };
  const foi = (quando, h) => ({ ...video('agendado', { publicacao: publicacao(quando) }), historico: [{ em: h, etapa: 'publicando', nota: 'aprovado pra publicar' }] }), ler = (...videos) => cuidarDasContas({ conexoes: {}, videos }); globalThis.document = { activeElement: null };
  try { ler(foi(em(2099, 1, 5), 10)); assert.equal(abre('j1'), 'agendar'); ler(foi(em(2099, 1, 5), 10), foi(null, 20)); assert.equal(abre('j2'), 'agora'); assert.equal(abre('j3', em(2099, 2, 2)), 'agendar'); ler(foi(em(2099, 1, 5), 30), foi(null, 20)); assert.equal(abre('j4'), 'agendar'); ler(foi(null, 40)); } finally { delete globalThis.document; }
});

test('Agendar: a hora digitada vale até a pessoa marcar outro dia no calendário ou aprovar', async () => {
  const { cuidarDasContas, mudouPublicar, pintarPublicar } = await import('../src/publicar.js'), campo = { value: '', dataset: { campo: 'quando' } }, bloco = { querySelectorAll: () => [], querySelector: s => (s.includes('data-campo="quando"') ? campo : null) }, el = { querySelector: s => (s === '.publicar' ? bloco : null) };
  const v = (dataPlanejada, etapa = 'aprovacao-pacote') => ({ id: 'digitado', etapa, dataPlanejada, postagem: { horario: em(2099, 1, 1, 18) } }), digitar = (valor, x) => { campo.value = valor; mudouPublicar(campo, el, x); }, pintar = x => { pintarPublicar(el, x); return campo.value; };
  globalThis.document = { activeElement: null };
  try {
    digitar('2099-02-02T10:00', v(null)); assert.equal(pintar(v(null)), '2099-02-02T10:00'); assert.equal(pintar(v(undefined)), '2099-02-02T10:00', 'ficha de antes, sem o campo');
    document.activeElement = campo; assert.equal(pintar(v(em(2099, 3, 3, 9))), '2099-03-03T09:00', 'mesmo com o cursor no campo'); document.activeElement = null; assert.equal(pintar(v(null)), '2099-01-01T18:00', 'e não volta depois');
    digitar('2099-02-02T10:00', v(em(2099, 3, 3, 9))); assert.equal(pintar(v(em(2099, 3, 3, 9))), '2099-02-02T10:00', 'digitada depois de marcar, vale');
    cuidarDasContas({ conexoes: {}, videos: [v(em(2099, 3, 3, 9), 'agendado')] }); assert.equal(pintar(v(em(2099, 3, 3, 9))), '2099-03-03T09:00', 'aprovou: a próxima vez começa do dia marcado');
  } finally { delete globalThis.document; }
});

test('redes com datas diferentes: cada uma diz a sua, e a que ninguém sabe também', async () => {
  const { redesDaPublicacao } = await import('../src/publicar.js'), html = redesDaPublicacao({ publicacao: publicacao(em(2099, 1, 5), { a: conta('esperando', { quando: em(2099, 1, 5, 9) }), b: conta('esperando', { quando: null }), c: conta('esperando') }) });
  assert.match(html, /esperando sair em [^<]*05\/01[^<]*09:00</); assert.match(html, /esperando sair, data por confirmar</); assert.match(html, /esperando sair</);
});

test('o calendário não importa nada do node: a página usa o mesmo arquivo', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(import.meta.dirname, '..', 'lib', 'calendario.mjs'), 'utf8'), /['"]node:|toISOString\(\)\.slice/);
});
