// The livelier look, live, in your own browser and without touching your data: `node scripts/ver-visual.mjs` (`--primeira`: the first visit, with the welcome;
// `--sem-abrir`: only says the address). Everything in it is made up, in a temporary folder that goes away with Ctrl+C, and the programs are the fake
// ones: nothing is spent and nothing is published. Two rooms are always at work and, from time to time, a video gets ready and a post goes out.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { abrir, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const primeira = process.argv.includes('--primeira'), dados = pastaTemporaria('ver-visual'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4')); process.env.OFC_TEST_MP4 = MP4;
const { app, page, url } = await abrir({ dados, jaEntrou: !primeira }); await page.context().browser().close(); // the one of the tests: this is for yours
const { store, por, roteiro, postagem, publicacao, conta, leitura } = fichasDeTeste(app, dados, MP4, '{}'), DIA = 24 * 3600e3, ha = dias => new Date(Date.now() - dias * DIA).toISOString();
const noAr = quando => publicacao({ c: conta('publicado', { plataforma: 'instagram' }) }, { publicadoEm: quando }), TEMAS = ['3 erros na vitrine', 'O que ninguém fala de preço', 'Antes de contratar, veja isto', 'Como respondo cliente bravo'];
if (!primeira) {
  por('5 erros que afastam cliente', 'aprovacao-video', {}, { previa: true }); por('Como cobrar mais caro', 'aprovacao-roteiro', { roteiro });
  [14200, 11900, 17800, 15600, 48210].forEach((v, i) => por(i === 4 ? '3 frases que vendem' : `Post de antes ${i + 1}`, 'concluido', { postagem, publicacao: noAr(ha(30 - i * 6)), analise: { proxima: null, leituras: [leitura('48h', { numeros: { total: { visualizacoes: v, curtidas: Math.round(v * 0.066), comentarios: Math.round(v * 0.009), compartilhamentos: Math.round(v * 0.019), salvamentos: Math.round(v * 0.032) } } })] } }));
}
// In front of the Oficina: the same answers, with two videos being worked on.
const comeco = Date.now(), trabalhos = () => { const p = ((Date.now() - comeco) / 90_000) % 1; return [{ id: 'j1', tema: 'Antes e depois da loja', etapa: 'editando', andamento: { progresso: +p.toFixed(2), mensagem: p < 0.5 ? 'Cortando os erros' : 'Colocando as legendas', passos: [] }, tempo: { texto: p < 0.8 ? `Faltam uns ${Math.ceil((1 - p) * 9)} min` : 'Falta menos de 1 min' } }, { id: 'j2', tema: 'Três ideias pra vitrine', etapa: 'pesquisa', andamento: { progresso: null, mensagem: 'Procurando vídeos que deram certo' }, tempo: null }].map(v => ({ pular: [], historico: [], criadaEm: 1, erro: null, trabalhando: true, ...v })); };
const { hostname, port } = new URL(url), frente = http.createServer((req, res) => {
  const ida = http.request({ hostname, port, path: req.url, method: req.method, headers: { ...req.headers, host: `${hostname}:${port}`, ...(req.headers.origin && { origin: `http://${hostname}:${port}` }), 'accept-encoding': 'identity' } }, volta => {
    if (primeira || req.url !== '/api/estado' || volta.statusCode !== 200) { res.writeHead(volta.statusCode, volta.headers); return void volta.pipe(res); }
    const l = []; volta.on('data', d => l.push(d)).on('end', () => { const j = JSON.parse(Buffer.concat(l)); j.videos.push(...trabalhos()); Object.assign(j.inicio, { convite: false, novidade: false }); res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(j)); });
  }); ida.on('error', () => res.destroy()); req.pipe(ida);
});
await new Promise(r => frente.listen(0, '127.0.0.1', r)); const onde = `http://127.0.0.1:${frente.address().port}/`;
// A video leaves the Edição with its party and, a little later, its post goes out.
let n = 0; const passos = async () => {
  const id = por(`${TEMAS[n % TEMAS.length]}${n >= TEMAS.length ? ` ${n + 1}` : ''}`, 'exportando'), gravar = mais => store.salvar({ ...store.carregar(id), ...mais }), espera = s => new Promise(r => setTimeout(r, s * 1000)); n++;
  await espera(4); fs.copyFileSync(MP4, path.join(store.pasta(id), 'edit', 'final.mp4')); gravar({ etapa: 'aprovacao-pacote', postagem }); await espera(14); gravar({ etapa: 'concluido', publicacao: noAr(new Date().toISOString()) }); await espera(14);
};
console.log(`\nA Oficina de demonstração está em ${onde}\nTudo nela é inventado. Pra fechar: Ctrl+C.\n`); if (!process.argv.includes('--sem-abrir')) spawn(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [onde], { stdio: 'ignore' }).on('error', () => {});
const sair = async () => { frente.closeAllConnections?.(); frente.close(); await app.fechar().catch(() => {}); fs.rmSync(dados, { recursive: true, force: true }); process.exit(0); }; process.on('SIGINT', sair); process.on('SIGTERM', sair);
if (!primeira) for (;;) await passos(); else setInterval(() => {}, 1e9);
