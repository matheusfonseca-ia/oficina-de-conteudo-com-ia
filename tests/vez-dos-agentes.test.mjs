import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../config.mjs';
import { comVez, esperandoVez } from '../lib/vez-dos-agentes.mjs';
import { pedirJSON, rodarSala } from '../lib/runner-sala.mjs';
import { rodarEdicao } from '../lib/runner-edicao.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Orquestrador } from '../lib/orquestrador.mjs';
import { Pesquisador } from '../lib/pesquisador.mjs';
import { BancoDeIdeias } from '../lib/banco-de-ideias.mjs';
import { BancoDeEstilos } from '../lib/banco-de-estilos.mjs';
import { Estilista } from '../lib/estilista.mjs';
import { ExecutionLimiter } from '../lib/execution.mjs';
import { criarFicha } from '../lib/ficha.mjs';

const respiro = () => new Promise(r => setTimeout(r, 5)), tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-vez-'));
const config = (agentesJuntos = 1, dados = tmp()) => ({ dados, agentesJuntos, claude: { command: 'x', prefixArgs: [] }, skillsDir: '/s', maquinaDir: '/m' });
// Agents that only end when told to. `juntos`: the most that were at it at the same time.
function agentes() {
  const fila = [], a = { comecaram: [], agora: 0, juntos: 0, run: args => new Promise((ok, falha) => {
    a.comecaram.push(args.entrada?.split('\n')[0]); a.juntos = Math.max(a.juntos, ++a.agora); const fim = (f, v) => { a.agora--; f(v); };
    args.signal?.addEventListener('abort', () => fim(falha, args.signal.reason), { once: true }); fila.push(texto => fim(ok, { text: texto })); }), soltar: async (texto = '{}') => { fila.shift()(texto); await respiro(); } };
  return a;
}
const segurar = c => { let soltar; const p = comVez(c, () => new Promise(r => { soltar = r; })); return async () => { soltar(); await p; await respiro(); }; };

test('config: agentesJuntos do config.json ou da variável; sem ele, ou sem sentido, não há limite', () => {
  const dados = tmp(), de = (v, env = {}) => { fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ agentesJuntos: v })); return loadConfig({ OFC_DATA: dados, ...env }).agentesJuntos; };
  assert.equal(loadConfig({ OFC_DATA: tmp() }).agentesJuntos, null); assert.equal(de(2), 2); assert.equal(de('3'), 3); for (const v of [0, -1, 1.5, 'dois', null, true, {}]) assert.equal(de(v), null, String(v)); assert.equal(de(5, { OFC_AGENTES_JUNTOS: '2' }), 2); assert.equal(de(5, { OFC_AGENTES_JUNTOS: '' }), 5);
});
test('sem limite: ninguém espera, e o agente começa na mesma hora de sempre', () => {
  const a = agentes(), c = config(null); for (let i = 0; i < 9; i++) rodarSala({ prompt: `p${i}`, config: c, run: a.run }); assert.equal(a.agora, 9); let comecou = false; comVez(c, () => { comecou = true; }); assert.equal(comecou, true);
});
test('salas e edição na mesma fila: nunca mais que o limite, na ordem, e o tempo de cada um só conta quando começa', async () => {
  const a = agentes(), c = config(2), pasta = tmp(), tempos = []; const run = args => { tempos.push(args.timeout); return a.run(args); };
  const l = [rodarSala({ prompt: 'um', config: c, run }), rodarEdicao({ pastaVideo: pasta, ficha: { id: 'v' }, comando: 'PREPARAR', config: c, run }).catch(() => {}), rodarSala({ prompt: 'dois', config: c, run }), pedirJSON({ prompt: 'três', ler: JSON.parse, config: c, run })]; await respiro();
  assert.equal(a.comecaram.length, 2); assert.equal(tempos.length, 2, 'quem espera nem abriu o programa'); for (let i = 0; i < 4; i++) await a.soltar(); await Promise.all(l); assert.equal(a.juntos, 2); assert.deepEqual(a.comecaram.map(x => x.split(' ')[0]), ['um', '/oficina-de-conteudo-motor', 'dois', 'três']);
});
test('quem falha devolve a vez; quem é cancelado esperando sai da fila sem começar', async () => {
  const c = config(1), solta = segurar(c), ctrl = new AbortController(), a = agentes(), cancelado = rodarSala({ prompt: 'x', config: c, signal: ctrl.signal, run: a.run }), depois = rodarSala({ prompt: 'y', config: c, run: a.run }); await respiro();
  assert.equal(esperandoVez(c, ctrl.signal), true); ctrl.abort(new Error('Edição cancelada.')); await assert.rejects(cancelado, /cancelada/); assert.equal(esperandoVez(c, ctrl.signal), false); await solta(); assert.deepEqual(a.comecaram, ['y']); await a.soltar('ok'); assert.equal(await depois, 'ok');
  await assert.rejects(comVez(c, () => { throw new Error('quebrou'); }), /quebrou/); assert.equal(await comVez(c, () => 'segue'), 'segue'); await assert.rejects(comVez(c, () => assert.fail(), { signal: AbortSignal.abort(new Error('antes')) }), /antes/); assert.equal(await comVez(c, () => 'segue'), 'segue');
});
test('o que ela espera na tela passa na frente do que o relógio pediu', async () => {
  const c = config(1), solta = segurar(c), ordem = [], por = (n, ordemDele) => comVez(c, async () => { ordem.push(n); }, { ordem: ordemDele }); const l = [por('números', 'fundo'), por('legenda'), por('resumo', 'fundo'), por('roteiro'), por('pastas', 'frente')]; await respiro(); await solta(); await Promise.all(l); assert.deepEqual(ordem, ['pastas', 'legenda', 'roteiro', 'números', 'resumo']);
});
test('um trabalho que chama vários agentes, com outros no meio, nunca trava', async () => {
  const c = config(1), a = { n: 0 }, run = async () => { a.n++; await respiro(); return { text: '{}' }; }, sala = async () => { for (let i = 0; i < 4; i++) await Promise.all([rodarSala({ prompt: 'a', config: c, run }), rodarSala({ prompt: 'b', config: c, run })]); };
  await Promise.all([sala(), sala(), sala()]); assert.equal(a.n, 24);
});

// ---- on the screen ----
test('vídeo esperando a vez do agente: "na fila", sem contar tempo, e dá pra cancelar', async () => {
  let t = 1000; const c = config(1), solta = segurar(c), a = agentes(), store = new FichasStore(c.dados); store.garantirPastas(); fs.mkdirSync(store.pasta('v')); store.salvar({ ...criarFicha({ id: 'v', porta: 'bruto', bruto: 'b.mp4' }), etapa: 'editando' });
  const o = new Orquestrador({ store, config: c, cerebroDir: store.cerebroDir, runners: { edicao: x => rodarEdicao({ ...x, run: a.run }) } }); o.cronometro.agora = () => t; o.acordar(); await respiro(); assert.equal(o.naFila('v'), true); assert.equal(o.tempo('v'), null); t += 60_000;
  await solta(); assert.equal(o.naFila('v'), false); assert.equal(a.agora, 1); t += 500; assert.deepEqual(o.cronometro.andando('v'), { tipo: 'edicao', ms: 500 }); o.evento('v', { tipo: 'cancelou-edicao' }); await o.esperarOcioso(); assert.equal(a.agora, 0);
  const de_novo = segurar(c); await respiro(); o.evento('v', { tipo: 'voltar-pra-edicao' }); await respiro(); assert.equal(o.naFila('v'), true); o.evento('v', { tipo: 'cancelou-edicao' }); await o.esperarOcioso(); assert.equal(store.carregar('v').erro, null); assert.equal(a.comecaram.length, 1); await de_novo();
});
test('banco de ideias e estilos: esperando a vez, a página diz que estão na fila e fica sabendo quando começam', async () => {
  const c = config(1), solta = segurar(c), a = agentes(), store = new FichasStore(c.dados); store.garantirPastas(); const banco = new BancoDeIdeias(c.dados); banco.salvarPastas([{ nome: 'Vendas' }]); const limites = { pesquisa: new ExecutionLimiter(1), roteiro: new ExecutionLimiter(1) };
  const p = new Pesquisador({ banco, store, config: c, cerebroDir: store.cerebroDir, limites, runners: { ideias: async ({ config: cfg, signal }) => { await rodarSala({ prompt: 'ideias', config: cfg, signal, run: a.run }); return { ideias: [], aviso: null }; } } });
  const e = new Estilista({ banco: new BancoDeEstilos(c.dados), store, config: c, limite: new ExecutionLimiter(1), runners: { baixar: async ({ pasta }) => fs.writeFileSync(path.join(pasta, 'referencia.mp4'), 'x'), conferir: async () => { await rodarSala({ prompt: 'estilo', config: c, signal: [...e.rodando.values()][0].ctrl.signal, run: a.run }); throw new Error('chega'); } } });
  const { id } = p.pesquisar({ texto: 'x' }); await respiro(); const pedido = e.aprenderDoLink({ link: 'https://www.instagram.com/reel/A/' }); e.dizer(pedido.id, 'Estudando a edição'); await respiro();
  assert.deepEqual(p.estado().trabalhando, []); assert.equal(e.estado().pedidos[0].passo, null); const antes = [p.rev, e.rev]; await solta(); assert.deepEqual(p.estado().trabalhando, [`pedido:${id}`]); assert.notEqual(p.rev, antes[0]); await a.soltar(); assert.ok(e.estado().pedidos[0].passo); assert.notEqual(e.rev, antes[1]); await a.soltar(); await Promise.all([p.pararTudo(), e.pararTudo()]);
});
