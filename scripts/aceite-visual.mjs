// The pictures of the livelier look, in the two modes: `node scripts/aceite-visual.mjs --saida=folder [--partes=a,b]`. Everything is made up here (names, covers,
// numbers), in a temporary data folder, with the fake programs: nothing of the owner's is read or written. It looks at nothing by itself: the checks are in
// scripts/fumaca-visual.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { abrir, abrirNaSala, fecharASala, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const arg = nome => process.argv.find(a => a.startsWith(`--${nome}=`))?.split('=').slice(1).join('='), saida = path.resolve(arg('saida') || pastaTemporaria('aceite-visual')), partes = arg('partes')?.split(',');
fs.mkdirSync(saida, { recursive: true });
const dados = pastaTemporaria('visual'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4')); process.env.OFC_TEST_MP4 = MP4;
const { app, page: p, novaPagina, esperar, url, ok, terminar } = await abrir({ dados });
const { store, por, roteiro, postagem, publicacao, conta, leitura } = fichasDeTeste(app, dados, MP4, '{}');
const CORES = [['0xE0245E', '0x6A25C4'], ['0xF59E0B', '0xE0245E'], ['0x0891B2', '0x3446DB'], ['0x059669', '0x0B5FA8'], ['0x8127D6', '0x1E1B4B'], ['0xDC2626', '0xF59E0B']]; let c = 0;
function capa(id, nome) { const [a, b] = CORES[c++ % CORES.length]; spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `gradients=size=360x640:c0=${a}:c1=${b}:x0=0:y0=0:x1=360:y1=640:speed=0.00001:rate=5`, '-t', '1', '-pix_fmt', 'yuv420p', path.join(store.pasta(id), 'edit', nome)]); return id; }
const DIA = 24 * 3600e3, quando = dias => new Date(Date.now() - dias * DIA).toISOString(), numeros = (v, k = 1) => ({ total: { visualizacoes: v, curtidas: Math.round(v * 0.065 * k), comentarios: Math.round(v * 0.0085 * k), compartilhamentos: Math.round(v * 0.018 * k), salvamentos: Math.round(v * 0.031 * k) } });
const post = (dias, v, k) => ({ postagem, publicacao: publicacao({ spc_ig: conta('publicado', { plataforma: 'instagram', link: 'https://example.com/ig' }) }, { publicadoEm: quando(dias) }), analise: { proxima: null, leituras: [leitura('48h', { numeros: numeros(v, k), resumo: 'O gancho com número segurou as pessoas nos primeiros segundos.', funcionou: ['Gancho com número', 'Chamada curta'], melhorar: ['Final mais rápido'] })] } });
capa(por('5 erros que afastam cliente', 'aprovacao-video', {}, { previa: true }), 'previa.mp4'); por('Como cobrar mais caro', 'aprovacao-roteiro', { roteiro });
const legenda = capa(por('Minha rotina em 30 segundos', 'aprovacao-pacote', { postagem }), 'final.mp4'); capa(por('O cliente sumiu e agora', 'pronto-pra-postar', { postagem }), 'final.mp4');
for (const [i, v] of [14200, 11900, 17800, 15600].entries()) capa(por(`Post de antes ${i + 1}`, 'concluido', post(30 - i * 5, v, 1 + (i % 3) * 0.12)), 'final.mp4');
const melhor = capa(por('3 frases que vendem', 'concluido', post(4, 48210, 1.05)), 'final.mp4');

// What only lasts while a room works, put in the readings of the page.
const TRABALHANDO = [{ id: 'j1', tema: 'Antes e depois da loja', etapa: 'editando', andamento: { progresso: 0.62, mensagem: 'Colocando as legendas', passos: [] }, tempo: { texto: 'Faltam uns 6 min' } }, { id: 'j2', tema: 'Três ideias pra vitrine', etapa: 'pesquisa', andamento: { progresso: null, mensagem: 'Procurando vídeos que deram certo' }, tempo: null }];
const tema = (q, claro) => q.evaluate(c => { if (document.body.classList.contains('claro') !== c) document.querySelector('#ver-tema').click(); }, claro);
async function nova(viewport = { width: 1440, height: 900 }, { trabalha = true, reduz = false } = {}) {
  const q = await novaPagina(); await q.setViewportSize(viewport); if (reduz) await q.emulateMedia({ reducedMotion: 'reduce' });
  await q.route('**/api/estado', async r => { const x = await r.fetch(), j = await x.json(); if (trabalha) j.videos.push(...TRABALHANDO.map(v => ({ pular: [], historico: [], criadaEm: 1, erro: null, trabalhando: true, ...v }))); Object.assign(j.inicio, { convite: false, novidade: false }); q.mexer?.(j); await r.fulfill({ response: x, json: j }); });
  await q.goto(url); await q.waitForFunction(() => !!window.ESC?.ultimoEstado); await tema(q, false); await q.waitForTimeout(1600); return q;
}
const foto = (q, nome) => q.screenshot({ path: path.join(saida, `${nome}.png`) });
const nosDois = async (q, nome, antes = null) => { for (const claro of [false, true]) { await tema(q, claro); await antes?.(); await q.waitForTimeout(500); await foto(q, `${nome}-${claro ? 'claro' : 'escuro'}`); } await tema(q, false); };
const parte = async (nome, fn) => { if (partes && !partes.includes(nome)) return; try { await fn(); ok(true, nome); } catch (e) { ok(false, `${nome}: ${String(e.message).split('\n')[0]}`); } };

await parte('geral', async () => { const q = await nova(); await nosDois(q, '1-geral'); await q.close(); });
await parte('sala', async () => { const q = await nova(); for (const [k, zoom] of [['edicao', 2.3], ['pesquisa', 2.3]]) await nosDois(q, `2-sala-${k}`, async () => { await q.evaluate(([s, z]) => { window.ESC.entrar(s); }, [k, zoom]); await q.waitForFunction(() => window.ESC.parada()); await q.waitForTimeout(700); }); await q.close(); });
await parte('viagem', async () => { const q = await nova(); await nosDois(q, '3-viagem', async () => { await q.evaluate(capa => { window.ESC.pacotes.aoMudar('x', 'edicao', 'postagem', { capa }); window.ESC.pacotes.aoMudar('y', 'pesquisa', 'roteiro'); }, `/api/videos/${legenda}/miniatura.jpg`); await q.waitForTimeout(1250); }); await q.close(); });
const semFesta = q => q.waitForFunction(() => { const { festa } = window.ESC.efeitos.estado(); return !festa.sala && !festa.naFila; });
await parte('festa', async () => { const q = await nova(); await nosDois(q, '4-festa', async () => { await semFesta(q); await q.evaluate(() => window.ESC.efeitos.festejar({ sala: 'edicao', frase: 'Vídeo pronto!', nome: '5 erros que afastam cliente' })); await q.waitForTimeout(900); }); await semFesta(q); await q.evaluate(() => window.ESC.efeitos.festejar({ sala: 'postagem', frase: 'Post publicado!', nome: 'O cliente sumiu e agora' })); await q.waitForTimeout(1200); await foto(q, '4-festa-post'); await q.close(); });
await parte('janelas', async () => { const q = await nova(); for (const s of ['pesquisa', 'roteiro', 'edicao', 'postagem']) await nosDois(q, `5-janela-${s}`, async () => { if (!await q.locator(`#sec-${s}`).isVisible()) await abrirNaSala(q, s); }); await fecharASala(q); await q.close(); });
await parte('numeros', async () => { const q = await nova(); await abrirNaSala(q, 'analise', melhor); await q.waitForTimeout(1100); await nosDois(q, '6-numeros'); await q.close(); });
await parte('coluna', async () => { const q = await nova(); await nosDois(q, '7-coluna'); for (const [w, h] of [[1280, 720], [960, 800], [390, 800]]) { await q.setViewportSize({ width: w, height: h }); await q.waitForTimeout(700); await foto(q, `7-coluna-${w}x${h}`); } await q.close(); });
await parte('calmo', async () => { const q = await nova(undefined, { reduz: true }); await nosDois(q, '8-menos-movimento'); await q.close(); });
await parte('robos', async () => { const q = await nova(undefined, { trabalha: false }); for (let i = 0; i < 3; i++) { await foto(q, `9-robos-${i + 1}`); await q.waitForTimeout(5000); } await q.close(); });
await terminar();
