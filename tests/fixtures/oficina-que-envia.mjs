// Test fixture: the real server with one content ready to be approved, and the fake Zernio (zernio-de-envios.mjs) it sends to, signed in from the start. `ligar(quem)`: whoever
// is signed in from then on ('a', 'renovada', 'b', 'recusada'; null, nobody). `antes({ por, dados })`: what was already on the disk when it opened. At the end (`fim`), no content was ever in two living posts of the same network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarServidor } from '../../serve.mjs';
import { loadConfig } from '../../config.mjs';
import { criarFicha } from '../../lib/ficha.mjs';
import { config as daConta, iniciar } from './zernio-de-envios.mjs';

export const MIN = 60_000, H = 60 * MIN, rede = (conta, plataforma, usuario) => ({ id: `spc_${conta}`, plataforma, usuario }), TT = rede('tt', 'tiktok', '@teste'), YT = rede('yt', 'youtube', 'Teste'), IG = rede('ig', 'instagram', '@teste'), FB = rede('fb', 'facebook', 'Teste'), DE_B = rede('b_tt', 'tiktok', '@outra'); // the last one is of the account 'b'
export const emDias = (d, h = 18) => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), x.getDate() + d, h).toISOString(); }, daqui = ms => new Date(Date.now() + ms).toISOString();
export const POSTAGEM = { opcoes: [{ numero: 1, angulo: '', titulo: 'T', legenda: 'Oi', hashtags: [], recusada: false }], escolhida: 0, titulo: 'T', legenda: 'Oi', hashtags: [], horario: emDias(1), motivoHorario: '' };
export const CRIAR = ({ metodo, caminho }) => metodo === 'POST' && caminho.endsWith('posts');

export async function subirOficina(t, { modo, fim = true, relogio = false, antes: jaTinha } = {}) {
  const zernio = await iniciar({ modo }), antes = {}, por_ = { OFC_ZERNIO_URL: zernio.base, OFC_ZERNIO_LOGIN_URL: zernio.z.login };
  for (const [k, v] of Object.entries(por_)) { antes[k] = process.env[k]; process.env[k] = v; }
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-envios-')), config = loadConfig({ OFC_DATA: dados, PORT: '0', OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([path.resolve('tests/fixtures/claude-falso.mjs')]), OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina') });
  const ligar = quem => fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify(quem ? daConta(quem) : {})); ligar('a');
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio }), { store } = app.orquestrador;
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  t.after(async () => {
    await app.fechar(); await zernio.fechar(); for (const [k, v] of Object.entries(antes)) if (v === undefined) delete process.env[k]; else process.env[k] = v; fs.rmSync(dados, { recursive: true, force: true });
    if (fim) assert.deepEqual(zernio.dobras, [], 'dois vivos ao mesmo tempo');
  });
  const base = `http://127.0.0.1:${app.server.address().port}`, id = 'post', ficha = (qual = id) => store.carregar(qual);
  // "Pode sair duas vezes": the page sends, with the approval, which sends she said yes to. `dizerSim()`: yes to the one of the last question.
  let sabe = [], pergunta = null; const dizerSim = () => { assert.ok(pergunta, 'ninguém perguntou nada'); sabe.push(pergunta); };
  const pedir = async (acao, corpo = {}, qual = id) => {
    const aprova = corpo.tipo === 'aprovou' && corpo.publicar; if (aprova && sabe.length) corpo = { ...corpo, publicar: { sabe, ...corpo.publicar } };
    const r = await mandar(acao, corpo, qual); if (aprova) { pergunta = r.envio ?? null; if (r.status === 200) sabe = []; } return r;
  };
  const mandar = async (acao, corpo, qual) => { const r = await fetch(`${base}/api/videos/${qual}/${acao}`, { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(corpo) }); return { status: r.status, ...(await r.json()) }; };
  const quieto = async () => { await app.orquestrador.esperarOcioso(); await app.relogio.ocioso(); }, volta = async () => { await app.relogio.volta(); await quieto(); return ficha(); };
  const ev = async (tipo, mais = {}) => { const r = await pedir('evento', { tipo, ...mais }); assert.equal(r.status, 200, r.erro); await quieto(); return ficha(); };
  const por = (extra = {}, qual = id) => { fs.mkdirSync(path.join(store.pasta(qual), 'edit'), { recursive: true }); fs.writeFileSync(path.join(store.pasta(qual), 'edit', 'final.mp4'), 'mp4'); fs.writeFileSync(path.join(store.pasta(qual), 'bruto.mp4'), 'x'); return store.salvar({ ...criarFicha({ id: qual, porta: 'bruto', bruto: 'bruto.mp4', tema: 'T' }), etapa: 'aprovacao-pacote', postagem: POSTAGEM, ...extra }); };
  jaTinha?.({ por, dados }); app.iniciar();
  // Time goes by for everybody: what is written on the ficha and what Zernio has are that much older.
  const passar = ms => {
    const f = ficha(), p = f.publicacao, antes = iso => (iso ? new Date(Date.parse(iso) - ms).toISOString() : iso);
    for (const h of f.historico) h.em -= ms; f.dataPlanejada = antes(f.dataPlanejada); if (f.erro) f.erro.em -= ms; if (f.envioAnterior?.em) f.envioAnterior.em -= ms; for (const x of f.tardios || []) x.em -= ms; if (p?.desistiu) p.desistiu.em -= ms;
    if (p) { p.pedido.quando = antes(p.pedido.quando); p.publicadoEm = antes(p.publicadoEm); for (const k of ['cancelando', 'conferirData']) if (p[k]) p[k] -= ms; if (p.perdido) p.perdido.em -= ms; }
    for (const k of ['tentarEm', 'semNumerosDesde']) if (f.analise?.[k]) f.analise[k] -= ms;
    store.salvar(f); for (const x of zernio.vivos()) if (x.scheduled_at) zernio.mudarPost(x.id, { scheduled_at: antes(x.scheduled_at) }); return f;
  };
  const aprovar = (quando, contas = [TT]) => ev('aprovou', { publicar: { contas, quando } }), status = (f = ficha()) => Object.fromEntries(Object.entries(f.publicacao.contas).map(([k, c]) => [k, c.status])), apagou = () => zernio.chamadas.filter(c => c.metodo === 'DELETE').length;
  // The send that was done and whose answer never came.
  const perder = async (quando = emDias(2), contas = [TT]) => { zernio.defeito = x => (CRIAR(x) ? 'faz-e-cai' : undefined); const f = await aprovar(quando, contas); assert.ok(f.erro); zernio.defeito = null; return f; };
  const semRede = () => { zernio.defeito = () => 'cai'; }, comRede = () => { zernio.defeito = null; }, estado = async () => (await fetch(`${base}/api/estado`)).json();
  return { dizerSim, base, ligar, app, zernio, store, id, ficha, pedir, ev, por, passar, aprovar, perder, semRede, comRede, status, apagou, quieto, volta, estado };
}
