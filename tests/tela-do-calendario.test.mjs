// What the calendar of the Postagem draws, without the page: the name of the period, the days, the cards and the empty day it suggests. The clock is given and is the
// one of Brazil in this whole file.
process.env.TZ = 'America/Sao_Paulo';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { criarCarrossel, criarFicha } from '../lib/ficha.mjs';
import { atrasados, diaPraProgramar, nomeDoPeriodo, porExtenso, telaDoCalendario } from '../src/calendario.js';

const em = (a, m, d, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString(), ms = (...a) => Date.parse(em(...a)), AGORA = ms(2026, 12, 23, 10); // a Wednesday
let n = 0; const video = (tema, etapa, extra = {}) => ({ ...criarFicha({ id: `v${++n}`, porta: 'ideia', tema, agora: n }), etapa, ...extra });
const conta = (status, extra = {}) => ({ plataforma: 'tiktok', usuario: '@a', status, postId: 'p1', ...extra });
const agendado = (tema, quando, extra = {}) => video(tema, 'agendado', { publicacao: { pedido: { contas: [], quando }, contas: { a: conta('esperando') }, postIds: ['p1'], publicadoEm: null, erro: null, ...extra } });
const tela = (videos, opcoes = {}) => telaDoCalendario({ videos }, { agora: AGORA, ...opcoes });
const dias = html => [...html.matchAll(/<div class="dia([^"]*)" data-dia="([\d-]+)"/g)].map(m => ({ dia: m[2], classes: m[1].trim().split(' ').filter(Boolean) }));
const doDia = (html, dia) => html.split(/(?=<div class="dia[^"]*" data-dia=)/).find(p => p.includes(`data-dia="${dia}"`)).split('data-parte="sem-data"')[0];
const cartao = (html, v) => html.split(/(?=<article )/).find(p => p.startsWith('<article') && p.includes(`data-id="${v.id}"`));

test('o nome do período: o mês, e os dois quando a semana passa de um pro outro', () => {
  assert.equal(nomeDoPeriodo('semana', '2026-12-23'), 'dezembro de 2026'); assert.equal(nomeDoPeriodo('mes', '2026-12-31'), 'dezembro de 2026');
  assert.equal(nomeDoPeriodo('semana', '2026-12-02'), 'novembro e dezembro de 2026'); assert.equal(nomeDoPeriodo('semana', '2026-12-31'), 'dezembro de 2026 e janeiro de 2027');
  assert.equal(porExtenso('2026-12-23'), 'quarta-feira, 23 de dezembro');
});

test('semana: sete dias a partir do domingo, com o nome em português, hoje destacado e o que passou apagado', () => {
  const html = tela([video('A', 'editando', { dataPlanejada: em(2026, 12, 24, 19) })]), d = dias(html);
  assert.deepEqual(d.map(x => x.dia), ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
  assert.deepEqual([...html.matchAll(/<span class="(\w*)">((?:Dom|Seg|Ter|Qua|Qui|Sex|Sáb) \d+)<\/span>/g)].map(m => `${m[2]}${m[1] && ` ${m[1]}`}`), ['Dom 20 passado', 'Seg 21 passado', 'Ter 22 passado', 'Qua 23 hoje', 'Qui 24', 'Sex 25', 'Sáb 26']);
  assert.ok(d[2].classes.includes('passado') && d[3].classes.includes('hoje') && !d[3].classes.includes('passado') && d[4].classes.includes('tem') && !d[5].classes.includes('tem'));
  for (const x of d) assert.equal(new RegExp(`data-programar="${x.dia}"`).test(html), x.dia >= '2026-12-23', `${x.dia}: só dá pra programar de hoje em diante`);
});

test('o cartão diz a hora, o tipo, o nome e o estado escrito, e abre o conteúdo', () => {
  const v = video('Cobrar <sem> medo', 'editando', { dataPlanejada: em(2026, 12, 24, 19, 30) }), c = { ...criarCarrossel({ id: 'c', tema: 'Bolo', agora: 1 }), etapa: 'aprovacao-pacote', dataPlanejada: em(2026, 12, 24, 8) }, html = tela([v, c]), a = cartao(html, v);
  assert.match(a, /19:30/); assert.match(a, /Vídeo/); assert.match(a, /Cobrar &lt;sem> medo|Cobrar &lt;sem&gt; medo/); assert.match(a, /Em produção/); assert.match(a, /data-estado="producao"/); assert.match(a, new RegExp(`data-acao="ver-video" data-video="${v.id}"`)); assert.match(a, new RegExp(`data-mudar-data="${v.id}"`));
  assert.match(cartao(html, c), /Carrossel/); assert.match(cartao(html, c), /Aprovar carrossel/); assert.match(cartao(html, c), /data-estado="espera"/); const dia = doDia(html, '2026-12-24'); assert.ok(dia.indexOf('data-id="c"') < dia.indexOf(`data-id="${v.id}"`), 'na ordem da hora');
  const img = cartao(tela([{ ...v, exportadoEm: 5 }]), v); assert.match(img, /<span class="mini"><img src="\/api\/videos\/[^"]+miniatura/);
});

test('o que não pode mudar não tem o botão nem se arrasta; o que está mudando ou sendo conferido diz isso, no mesmo lugar', () => {
  const saiu = video('Saiu', 'concluido', { publicacao: { pedido: { contas: [], quando: null }, contas: { a: conta('publicado', { plataforma: 'youtube' }) }, postIds: [], publicadoEm: em(2026, 12, 21), erro: null } }), vai = agendado('Vai', em(2026, 12, 25, 18)), html = tela([saiu, vai]);
  assert.match(cartao(html, saiu), /No ar/); assert.doesNotMatch(cartao(html, saiu), /data-mudar-data|data-move/); assert.match(cartao(html, vai), /data-move/); assert.match(cartao(html, vai), /Agendado/);
  const indo = tela([vai], { mudando: new Set([vai.id]) }); assert.match(cartao(doDia(indo, '2026-12-25'), vai), /Mudando…/); assert.doesNotMatch(cartao(indo, vai), /data-move|data-mudar-data/);
  const conferindo = agendado('Outra', em(2026, 12, 25, 18), { conferirData: 5 }); assert.match(cartao(tela([conferindo]), conferindo), /Conferindo a data/);
  const cancelando = agendado('Mais uma', em(2026, 12, 25, 18), { cancelando: 5 }); assert.match(cartao(tela([cancelando]), cancelando), /Cancelando no Post for Me…/); assert.doesNotMatch(cartao(tela([cancelando]), cancelando), /data-move/);
});

test('o cartão conta o que sobrou de um envio sem resposta, o rascunho do TikTok e o agendado que ninguém confirmou', () => {
  const v = (envioAnterior, etapa = 'aprovacao-pacote') => { const x = video('V', etapa, { envioAnterior, dataPlanejada: em(2026, 12, 25) }); return cartao(tela([x]), x); };
  assert.match(v({ semResposta: true }), /Pode haver um envio antigo no Post for Me/); assert.match(v({ semResposta: true, saiu: { em: em(2026, 12, 22), redes: [] } }, 'editando'), /O envio anterior saiu mesmo assim</); assert.match(v({ semResposta: false, saiu: { em: em(2026, 12, 22), redes: [{ plataforma: 'instagram' }, { plataforma: 'youtube' }, { plataforma: 'tiktok' }] } }, 'editando'), /O envio anterior saiu no Instagram e no YouTube e chegou como rascunho no TikTok</); for (const x of [{ semResposta: false }, undefined]) assert.doesNotMatch(v(x), /envio ant/);
  const tarde = outraConta => { const x = video('V', 'aguardando-numeros', { tardios: [{ nome: 'v:1', em: 1, contas: [], ...(outraConta && { outraConta }) }], publicacao: { pedido: { contas: [], quando: null }, contas: {}, postIds: [], publicadoEm: em(2026, 12, 23), erro: null } }); return cartao(tela([x]), x); };
  assert.match(tarde(true), /Pode haver um envio antigo em outra conta do Post for Me/); assert.doesNotMatch(tarde(false), /envio antigo/, 'a Oficina ainda vai conferir');
  const saiu = video('T', 'aguardando-numeros', { publicacao: { pedido: { contas: [], quando: null }, contas: { a: conta('publicado'), b: conta('publicado', { plataforma: 'youtube' }) }, postIds: [], publicadoEm: em(2026, 12, 21), erro: null } }); assert.match(cartao(tela([saiu]), saiu), />No ar<.*>Falta publicar no TikTok</);
  const mudo = agendado('Mudo', em(2026, 12, 23, 8)), html = tela([mudo]); assert.match(cartao(html, mudo), /Sem confirmação/); assert.match(cartao(html, mudo), /data-estado="espera"/); assert.doesNotMatch(cartao(html, mudo), /data-move|Mudar data/); assert.doesNotMatch(cartao(tela([mudo], { agora: ms(2026, 12, 23, 8, 50) }), mudo), /Sem confirmação/, 'com menos de uma hora ainda pode sair');
  assert.deepEqual(atrasados([mudo], AGORA), [mudo], 'conta entre os que passaram do dia');
});

test('passou do dia: só o plano que não saiu; e o dia sugerido diz que é sugestão', () => {
  const v = video('Atrasado', 'editando', { dataPlanejada: em(2026, 12, 21, 18) }), s = video('Pronto', 'pronto-pra-postar', { postagem: { horario: em(2026, 12, 24, 18) } }), html = tela([v, s]);
  assert.match(cartao(html, v), /Passou do dia/); assert.match(cartao(html, v), /data-mudar-data/); assert.doesNotMatch(cartao(html, v), /Dia sugerido/);
  assert.match(cartao(html, s), /Dia sugerido/); assert.doesNotMatch(cartao(html, s), /Passou do dia/);
  assert.match(cartao(tela([s], { agora: ms(2026, 12, 25, 0, 1), onde: '2026-12-24' }), s), /Passou do dia/, 'a página aberta na virada da meia-noite');
});

test('a meia-noite leva o hoje e, sem ninguém ter andado, a semana', () => {
  const sabado = ms(2026, 12, 26, 23, 59); assert.equal(dias(tela([], { agora: sabado })).at(-1).classes.includes('hoje'), true);
  const d = dias(tela([], { agora: sabado + 60_000 })); assert.equal(d[0].dia, '2026-12-27'); assert.ok(d[0].classes.includes('hoje'));
  assert.equal(dias(tela([], { agora: sabado + 60_000, onde: '2026-12-23' }))[0].dia, '2026-12-20', 'quem andou fica onde está');
});

test('mês: semanas inteiras, os de fora apagados, três cartões e "mais N", que leva à semana', () => {
  const cinco = [8, 10, 12, 14, 16].map(h => video(`Às ${h}`, 'editando', { dataPlanejada: em(2026, 12, 24, h) })), html = tela(cinco, { visao: 'mes' }), d = dias(html), la = doDia(html, '2026-12-24');
  assert.equal(d.length, 35); assert.equal(d[0].dia, '2026-11-29'); assert.ok(d[0].classes.includes('fora') && !d[2].classes.includes('fora'));
  assert.equal([...la.matchAll(/<article /g)].length, 5); assert.equal([...la.matchAll(/<article class="[^"]*a-mais/g)].length, 2, 'os que passam de três só aparecem na lista da tela estreita'); assert.match(la, /data-mais="2026-12-24"[^>]*>mais 2</);
  assert.doesNotMatch(tela(cinco.slice(0, 3), { visao: 'mes' }), /data-mais/); assert.doesNotMatch(tela(cinco), /data-mais|a-mais/, 'na semana aparecem todos');
});

test('sem data: embaixo, com o que é só um plano escrito sempre', () => {
  const v = video('Solto', 'editando'), html = tela([v]), baixo = html.slice(html.indexOf('data-parte="sem-data"'));
  assert.match(baixo, /Sem data \(1\)/); assert.match(cartao(baixo, v), /data-move/); assert.match(cartao(baixo, v), /Marcar data/);
  const semNenhum = tela([video('Com', 'editando', { dataPlanejada: em(2026, 12, 24) })]); assert.doesNotMatch(semNenhum, /Sem data/); for (const h of [html, semNenhum]) assert.match(h, /só um plano: nada sai sem você aprovar/);
  const comAgendado = tela([v, agendado('Vai', em(2026, 12, 24))]); assert.doesNotMatch(comAgendado, /nada sai sem você aprovar/); assert.match(comAgendado, /só um plano, menos no que está <b>Agendado<\/b>: esse sai sozinho/);
  assert.doesNotMatch(tela([video('Foi', 'cancelado')]), /Foi/);
});

test('o que passou do dia antes do que está na tela não some: uma linha diz quantos, com Ver', () => {
  const velho = (n, etapa = 'editando') => video(`V${n}`, etapa, { dataPlanejada: em(2026, 12, n) }), linha = html => html.match(/(\d+ conteúdos? pass\w+ do dia)[^<]*<\/span><button[^>]*data-atrasados/)?.[1] ?? null;
  assert.equal(linha(tela([velho(18), velho(19), velho(22)])), '2 conteúdos passaram do dia', 'o da semana na tela já aparece nela'); assert.equal(linha(tela([velho(18)])), '1 conteúdo passou do dia'); assert.equal(linha(tela([velho(22)])), null);
  assert.equal(linha(tela([velho(22)], { onde: '2026-12-30' })), '1 conteúdo passou do dia', 'na semana seguinte'); assert.equal(linha(tela([velho(22)], { agora: ms(2026, 12, 27, 0, 1) })), '1 conteúdo passou do dia', 'virou domingo'); assert.equal(linha(tela([velho(2)], { visao: 'mes' })), null); assert.equal(linha(tela([video('N', 'editando', { dataPlanejada: em(2026, 11, 30) })], { visao: 'mes' })), '1 conteúdo passou do dia');
  assert.equal(linha(tela([velho(18, 'cancelado')])), null, 'cancelado não é atraso'); assert.equal(linha(tela([agendado('A', em(2026, 12, 17))])), '1 conteúdo passou do dia', 'agendado sem confirmação é'); assert.deepEqual(atrasados([velho(19), velho(18), velho(25)], AGORA).map(v => v.tema), ['V18', 'V19'], 'do mais antigo pro mais novo');
});

test('mês: a hora está escrita no cartão, e no nome do botão', () => {
  const v = video('Cobrar', 'editando', { dataPlanejada: em(2026, 12, 24, 19, 30) }), html = cartao(tela([v], { visao: 'mes' }), v); assert.match(html, /<span class="hora-no-mes">19:30<\/span>/);
});

test('vazio: uma frase, um botão, e só ele é o forte', () => {
  const html = tela([]); assert.match(html, /vazio-de-tudo/); assert.equal([...html.matchAll(/class="forte"/g)].length, 1); assert.equal([...html.matchAll(/>Programar conteúdo</g)].length, 2);
  assert.doesNotMatch(tela([video('Longe', 'editando', { dataPlanejada: em(2027, 5, 1) })]), /vazio-de-tudo/, 'uma semana vazia não é um calendário vazio');
});

test('o dia em que Programar conteúdo abre: o primeiro vazio à vista, de hoje em diante', () => {
  const quarta = video('A', 'editando', { dataPlanejada: em(2026, 12, 23, 19) }), qual = (videos, o = {}) => diaPraProgramar({ videos }, { agora: AGORA, ...o });
  assert.equal(qual([]), '2026-12-23'); assert.equal(qual([quarta]), '2026-12-24'); assert.equal(qual([quarta], { onde: '2026-12-30' }), '2026-12-27'); assert.equal(qual([quarta], { onde: '2026-12-10' }), '2026-12-23', 'numa semana que já passou, hoje');
  assert.equal(qual([], { visao: 'mes', onde: '2027-01-15' }), '2027-01-01', 'do mês à vista, e não do fim do anterior'); assert.equal(qual([23, 24, 25, 26].map(d => video('x', 'editando', { dataPlanejada: em(2026, 12, d) }))), '2026-12-23', 'com todos cheios, o primeiro');
});

test('a gravação leva o dia no cabeçalho, e sem dia não leva nada', async t => {
  const { api } = await import('../src/api.js'), idas = [], era = globalThis.fetch; t.after(() => { globalThis.fetch = era; });
  globalThis.fetch = async (_, o) => { idas.push(o.headers['x-data-planejada']); return new Response('{}'); };
  await api.upload({ name: 'a.mp4' }, em(2026, 12, 24)); await api.upload({ name: 'a.mp4' }); assert.deepEqual(idas, [em(2026, 12, 24), undefined]);
});

test('o motivo que a rede deu em inglês diz quem está falando', async () => {
  const { motivoDaFalha, nomesDasRedes, porQueNaoSaiu } = await import('../src/publicar.js');
  for (const t of ['Invalid media URL', 'The video is too long', 'Your access token has expired']) assert.equal(motivoDaFalha(t), `A rede recusou: ${t}`);
  for (const t of ['Esse agendamento não existe mais no Post for Me.', 'O envio anterior já tinha saído sem esta rede.', 'Não deu certo.', 'Sem espaço.']) assert.equal(motivoDaFalha(t), t); assert.equal(motivoDaFalha(null), 'O Post for Me não conseguiu postar.');
  const post = (contas, erro) => porQueNaoSaiu(video('X', 'aprovacao-pacote', { publicacao: { contas, erro } }));
  assert.match(post({ a: conta('falhou', { plataforma: 'youtube', usuario: 'Ana', erro: 'Invalid media' }), b: conta('manual', { plataforma: 'instagram' }) }, 'O Post for Me não conseguiu postar: Invalid media'), /YouTube · Ana\. A rede recusou: Invalid media<\/div><\/div>$/, 'só quem falhou');
  const sumiu = 'Esse agendamento não existe mais no Post for Me. Escolha outra data.'; assert.ok(post({ a: conta('falhou', { erro: sumiu }) }, sumiu).includes(`>${sumiu}<`)); assert.ok(post({ a: conta('enviando') }, 'A hora marcada já passou. Escolha outra.').includes('>A hora marcada já passou. Escolha outra.<')); assert.equal(post({}, null), '');
  const c = (plataforma, usuario) => ({ plataforma, usuario }); assert.equal(nomesDasRedes([c('youtube', 'a'), c('instagram', 'b')]), 'YouTube e Instagram'); assert.equal(nomesDasRedes([c('youtube', 'a')]), 'YouTube'); assert.equal(nomesDasRedes([c('instagram', '@a'), c('instagram', '@b'), c('threads', '@a')]), 'Instagram (@a), Instagram (@b) e Threads');
});

test('nada de jargão nem de travessão na tela nova', () => {
  for (const f of ['src/calendario.js', 'src/programar.js']) { const semComentario = fs.readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, ''); assert.doesNotMatch(semComentario, /—/, f); }
});
