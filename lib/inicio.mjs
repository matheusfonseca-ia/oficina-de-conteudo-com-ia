// The first visit: the student sees the guide of the rooms once, right after the onboarding. Whoever saw it before the
// rooms had windows is not sent through it again: gets a notice, once. The invitation to click on a room ("convite") goes on until the first
// one opens, also for who already used the Oficina. `abertura`: the welcome was seen. `tema`: the light or the dark mode. `som`: the sounds, off until they are turned on. Kept on disk (not in the browser), so changing browsers brings nothing back.
import fs from 'node:fs';
import path from 'node:path';

const NOVIDADE = '0.12.0'; // the version of the last news worth a notice
const arquivo = dados => path.join(dados, 'inicio.json');
const ler = dados => { try { const d = JSON.parse(fs.readFileSync(arquivo(dados), 'utf8')); return d && typeof d === 'object' ? d : {}; } catch { return {}; } };
const gravar = (dados, d) => { fs.mkdirSync(dados, { recursive: true }); fs.writeFileSync(arquivo(dados), JSON.stringify(d, null, 2)); };

export function lerInicio(dados) { const d = ler(dados); return { guia: !!d.guiaVistoEm, novidade: !!d.guiaVistoEm && d.novidade !== NOVIDADE, convite: !d.salaAbertaEm, abertura: !!d.aberturaVistaEm, tema: d.tema === 'claro' ? 'claro' : 'escuro', som: d.som === true }; }
// When the onboarding ended, in ms (the first guide comes right after it). null: not seen yet.
export function quandoViuOGuia(dados) { const ms = Date.parse(ler(dados).guiaVistoEm ?? ''); return Number.isFinite(ms) ? ms : null; }
export function marcarNovidadeVista(dados) { const d = ler(dados); if (d.novidade !== NOVIDADE) gravar(dados, { ...d, novidade: NOVIDADE }); }
// The guide of today already tells the news.
export function marcarGuiaVisto(dados, agora = new Date()) { const d = ler(dados); if (!d.guiaVistoEm || d.novidade !== NOVIDADE) gravar(dados, { ...d, guiaVistoEm: d.guiaVistoEm || agora.toISOString(), novidade: NOVIDADE }); }
export function marcarSalaAberta(dados, agora = new Date()) { const d = ler(dados); if (!d.salaAbertaEm) gravar(dados, { ...d, salaAbertaEm: agora.toISOString() }); }
export function marcarAberturaVista(dados, agora = new Date()) { const d = ler(dados); if (!d.aberturaVistaEm) gravar(dados, { ...d, aberturaVistaEm: agora.toISOString() }); }
export function gravarSom(dados, som) {
  if (typeof som !== 'boolean') throw Object.assign(new Error('Diga se os sons ficam ligados ou desligados.'), { status: 400 });
  gravar(dados, { ...ler(dados), som });
}
export function gravarTema(dados, tema) {
  if (tema !== 'claro' && tema !== 'escuro') throw Object.assign(new Error('Escolha o modo claro ou o modo escuro.'), { status: 400 });
  gravar(dados, { ...ler(dados), tema });
}
