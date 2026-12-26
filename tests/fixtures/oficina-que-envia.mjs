// Test fixture: the real server with one content ready to be approved, and the fake services (dois-servicos.mjs) it may send to. `servico` is connected from the start;
// with `tambem`, the other one also exists, and `ligar({ postForMe, zernio })` says who is signed in to each from then on ('a', 'renovada', 'b', 'recusada'; without it, it
// is not connected). `falsos[servico]`, and `pfm` is the one of `servico`. At the end (`fim`), no content was ever in two living posts of the same network, not even one in each service.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarServidor } from '../../serve.mjs';
import { loadConfig } from '../../config.mjs';
import { criarFicha } from '../../lib/ficha.mjs';
import { contarDobras, SERVICOS } from './dois-servicos.mjs';

export const MIN = 60_000, H = 60 * MIN, rede = (conta, plataforma, usuario) => ({ id: `spc_${conta}`, plataforma, usuario }), TT = rede('tt', 'tiktok', '@teste'), YT = rede('yt', 'youtube', 'Teste');
export const emDias = (d, h = 18) => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), x.getDate() + d, h).toISOString(); }, daqui = ms => new Date(Date.now() + ms).toISOString();
export const POSTAGEM = { opcoes: [{ numero: 1, angulo: '', titulo: 'T', legenda: 'Oi', hashtags: [], recusada: false }], escolhida: 0, titulo: 'T', legenda: 'Oi', hashtags: [], horario: emDias(1), motivoHorario: '' };
export const CRIAR = ({ metodo, caminho }) => metodo === 'POST' && caminho.endsWith('posts');

export async function subirOficina(t, { servico, tambem, modo, fim = true, relogio = false }) {
  const falsos = {}; for (const s of [servico, tambem].filter(Boolean)) falsos[s] = await SERVICOS[s].iniciar({ modo });
  const pfm = falsos[servico], todos = Object.values(falsos), NINGUEM = 'http://127.0.0.1:1', antes = {}, por_ = { OFC_ZERNIO_LOGIN_URL: falsos.zernio?.z.login ?? NINGUEM }; for (const [s, { variavel }] of Object.entries(SERVICOS)) por_[variavel] = falsos[s]?.base ?? NINGUEM;
  for (const [k, v] of Object.entries(por_)) { antes[k] = process.env[k]; process.env[k] = v; }
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-envios-')), config = loadConfig({ OFC_DATA: dados, PORT: '0', OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([path.resolve('tests/fixtures/claude-falso.mjs')]), OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina') });
  const ligar = quem => fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify(Object.assign({}, ...Object.entries(quem).map(([s, q]) => SERVICOS[s].config(q))))), comChave = quem => ligar({ [servico]: quem }); comChave('a');
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio }), { store } = app.orquestrador;
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); app.iniciar();
  t.after(async () => {
    await app.fechar(); for (const f of todos) await f.fechar(); for (const [k, v] of Object.entries(antes)) if (v === undefined) delete process.env[k]; else process.env[k] = v; fs.rmSync(dados, { recursive: true, force: true });
    const dobras = todos.flatMap(f => f.dobras); if (tambem) contarDobras(todos, dobras, 'tudo'); if (fim) assert.deepEqual(dobras, [], 'dois vivos ao mesmo tempo');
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
  // Time goes by for everybody: what is written on the ficha and what the services have are that much older.
  const passar = ms => {
    const f = ficha(), p = f.publicacao, antes = iso => (iso ? new Date(Date.parse(iso) - ms).toISOString() : iso);
    for (const h of f.historico) h.em -= ms; f.dataPlanejada = antes(f.dataPlanejada); if (f.erro) f.erro.em -= ms; if (f.envioAnterior?.em) f.envioAnterior.em -= ms; for (const x of f.tardios || []) x.em -= ms; if (p?.desistiu) p.desistiu.em -= ms;
    if (p) { p.pedido.quando = antes(p.pedido.quando); p.publicadoEm = antes(p.publicadoEm); for (const k of ['cancelando', 'conferirData']) if (p[k]) p[k] -= ms; if (p.perdido) p.perdido.em -= ms; }
    for (const k of ['tentarEm', 'semNumerosDesde']) if (f.analise?.[k]) f.analise[k] -= ms;
    store.salvar(f); for (const s of todos) for (const x of s.vivos()) if (x.scheduled_at) s.mudarPost(x.id, { scheduled_at: antes(x.scheduled_at) }); return f;
  };
  const aprovar = (quando, contas = [TT]) => ev('aprovou', { publicar: { contas, quando } }), status = (f = ficha()) => Object.fromEntries(Object.entries(f.publicacao.contas).map(([k, c]) => [k, c.status])), apagou = () => pfm.chamadas.filter(c => c.metodo === 'DELETE').length;
  // The send that was done and whose answer never came.
  const perder = async (quando = emDias(2), contas = [TT]) => { pfm.defeito = x => (CRIAR(x) ? 'faz-e-cai' : undefined); const f = await aprovar(quando, contas); assert.ok(f.erro); pfm.defeito = null; return f; };
  const semRede = () => { pfm.defeito = () => 'cai'; }, comRede = () => { pfm.defeito = null; }, estado = async () => (await fetch(`${base}/api/estado`)).json();
  return { dizerSim, base, falsos, ligar, comChave, app, pfm, store, id, ficha, pedir, ev, por, passar, aprovar, perder, semRede, comRede, status, apagou, quieto, volta, estado };
}
