// The approval, when what the page knew is not what is on any more, and when she says yes to a send that may go out twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emDias, subirOficina, TT } from './fixtures/oficina-que-envia.mjs';

const DIA = 86_400_000;
test('o sim do "pode sair duas vezes" vale só pro envio em que ela disse: se ele falhou, a próxima vez pergunta de novo', async t => {
  const s = await subirOficina(t, { servico: 'zernio', tambem: 'postForMe', fim: false }); s.por({ envioAnterior: { semResposta: true, em: Date.now() - DIA, contas: ['spc_tt'] } });
  const aprovar = mais => s.pedir('evento', { tipo: 'aprovou', opcao: 0, publicar: { servico: 'zernio', contas: [TT], quando: emDias(2) }, ...mais });
  assert.equal((await aprovar({ outro: true })).codigo, 'pode-haver-outro', 'dizer sim sem ter lido a pergunta não vale'); assert.equal((await aprovar()).codigo, 'pode-haver-outro');
  const falhou = await aprovar({ outro: true, publicar: { servico: 'zernio', contas: [], quando: emDias(2) } }); assert.equal(falhou.status, 409); assert.equal(falhou.codigo, undefined);
  assert.equal((await aprovar()).codigo, 'pode-haver-outro', 'o que falhou não deixou o sim pra trás'); assert.equal(s.ficha().etapa, 'aprovacao-pacote'); assert.equal(s.falsos.zernio.posts.length, 0);
  assert.equal((await aprovar({ outro: true })).status, 200); await s.quieto(); assert.equal(s.ficha().etapa, 'agendado'); assert.equal(s.falsos.zernio.posts.length, 1); assert.equal(s.ficha().publicacao.pedido.outro, undefined);
});
test('trocou de conta do Zernio com a lista aberta: nada vai, e a frase diz o que fazer', async t => {
  const s = await subirOficina(t, { servico: 'zernio' }); s.por(); const redes = async () => (await fetch(`${s.base}/api/redes`)).json(), { deQuem } = await redes(); assert.ok(deQuem);
  const aprovar = quem => s.pedir('evento', { tipo: 'aprovou', opcao: 0, publicar: { servico: 'zernio', deQuem: quem, contas: [TT], quando: emDias(2) } }); s.comChave('b'); const r = await aprovar(deQuem);
  assert.deepEqual([r.status, r.codigo, r.erro], [409, 'outra-conta', 'Agora você está em outra conta do Zernio. Escolha de novo onde postar.']); assert.equal(s.falsos.zernio.posts.length, 0); assert.notEqual((await redes()).deQuem, deQuem);
  s.comChave('renovada'); assert.equal((await aprovar(deQuem)).status, 200, 'a mesma conta, com outro login, é a mesma'); await s.quieto(); assert.equal(s.ficha().publicacao.pedido.deQuem, undefined);
});
test('a chave nova da mesma conta do Post for Me não atrapalha', async t => { const s = await subirOficina(t, { servico: 'postForMe' }); s.por(); const { deQuem } = await (await fetch(`${s.base}/api/redes`)).json(); s.comChave('renovada'); assert.equal((await s.pedir('evento', { tipo: 'aprovou', opcao: 0, publicar: { servico: 'postForMe', deQuem, contas: [TT], quando: emDias(2) } })).status, 200); await s.quieto(); });
