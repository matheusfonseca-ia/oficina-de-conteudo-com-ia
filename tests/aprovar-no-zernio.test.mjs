// The approval, when what the page knew is not what is on any more, and when she says yes to a send that may go out twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DE_B, emDias, subirOficina, TT } from './fixtures/oficina-que-envia.mjs';

const DIA = 86_400_000;
test('o sim do "pode sair duas vezes" vale só pro envio em que ela disse: se ele falhou, a próxima vez pergunta de novo', async t => {
  const s = await subirOficina(t, { fim: false }); s.por({ envioAnterior: { semResposta: true, em: Date.now() - DIA, contas: ['spc_tt'], por: { nome: 'Outro Serviço', site: 'outro.exemplo' } } });
  const aprovar = (sabe = [], contas = [TT]) => s.pedir('evento', { tipo: 'aprovou', opcao: 0, publicar: { contas, quando: emDias(2), sabe } });
  const { codigo, envio } = await aprovar(); assert.equal(codigo, 'pode-haver-outro'); const falhou = await aprovar([envio], []); assert.equal(falhou.status, 409); assert.equal(falhou.codigo, undefined);
  assert.equal((await aprovar()).codigo, 'pode-haver-outro', 'o que falhou não deixou o sim pra trás'); assert.equal(s.ficha().etapa, 'aprovacao-pacote'); assert.equal(s.zernio.posts.length, 0);
  assert.equal((await aprovar([envio])).status, 200); await s.quieto(); assert.equal(s.ficha().etapa, 'agendado'); assert.equal(s.zernio.posts.length, 1);
});
test('trocou de conta do Zernio com a lista aberta: nada vai, e a frase diz o que fazer', async t => {
  const s = await subirOficina(t); s.por(); const redes = async () => (await fetch(`${s.base}/api/redes`)).json(), { deQuem } = await redes(); assert.ok(deQuem);
  const aprovar = quem => s.pedir('evento', { tipo: 'aprovou', opcao: 0, publicar: { deQuem: quem, contas: [TT], quando: emDias(2) } }); s.ligar('b'); const r = await aprovar(deQuem);
  assert.deepEqual([r.status, r.codigo, r.erro], [409, 'outra-conta', 'Agora você está em outra conta do Zernio. Escolha de novo onde postar.']); assert.equal(s.zernio.posts.length, 0); assert.notEqual((await redes()).deQuem, deQuem);
  s.ligar('renovada'); assert.equal((await aprovar(deQuem)).status, 200, 'a mesma conta, com outro login, é a mesma'); await s.quieto(); assert.equal(s.ficha().publicacao.pedido.deQuem, undefined);
});
test('aprovar um post que já foi, em outra página: diz que já foi', async t => {
  const s = await subirOficina(t); s.por(); const aprovar = () => s.pedir('evento', { tipo: 'aprovou', opcao: 0, publicar: { contas: [TT], quando: emDias(2) } }); assert.equal((await aprovar()).status, 200); await s.quieto();
  let r = await aprovar(); assert.deepEqual([r.status, r.codigo], [409, 'ja-foi']); assert.match(r.erro, /já está agendado/); s.store.salvar({ ...s.ficha(), etapa: 'aguardando-numeros' }); r = await aprovar(); assert.equal(r.codigo, 'ja-foi'); assert.match(r.erro, /já saiu/); assert.equal(s.zernio.posts.length, 1);
});
test('dois pedidos de publicar de uma vez, como num clique duplo sem pergunta no meio: um post só', async t => {
  const s = await subirOficina(t); s.por(); const aprovar = () => s.pedir('evento', { tipo: 'aprovou', opcao: 0, publicar: { contas: [TT], quando: null } });
  const r = await Promise.all([aprovar(), aprovar()]); await s.quieto(); assert.deepEqual(r.map(x => x.status).sort(), [200, 409]); assert.equal(s.zernio.posts.length, 1);
});
test('o post foi criado e só a ficha não gravou: aprovar por outra conta pergunta antes, e Tentar de novo não deixa dois', async t => {
  for (const tentar of [true, false]) {
    const s = await subirOficina(t, { fim: false }); s.por(); const { store } = s, salvar = store.salvar.bind(store); let presas = 1; store.salvar = (f, ...r) => { if (f.etapa === 'agendado' && presas-- > 0) throw new Error('EBUSY'); return salvar(f, ...r); };
    await s.aprovar(emDias(3)); assert.equal(s.zernio.vivos().length, 1); if (tentar) { const f = await s.ev('tentar-de-novo'); assert.deepEqual([f.etapa, s.zernio.vivos().length], ['agendado', 1]); continue; }
    s.semRede(); await s.ev('voltar-pra-aprovacao'); s.comRede(); s.passar(10 * 60_000); s.app.orquestrador.aoSobrarEnvio = null; s.ligar('b'); const r = await s.pedir('evento', { tipo: 'aprovou', opcao: 0, publicar: { contas: [DE_B], quando: emDias(6) } }); assert.deepEqual([r.status, r.codigo, s.zernio.posts.length], [409, 'pode-haver-outro', 1]);
  }
});
