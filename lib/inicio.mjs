// The first visit: the student sees the guide of the rooms once, right after the onboarding. Whoever saw it before the
// carousels is not sent through it again: gets a notice, once. The invitation to click on a room ("convite") goes on until the first
// one opens, also for who already used the Oficina. Kept on disk (not in the browser), so changing browsers brings nothing back.
import fs from 'node:fs';
import path from 'node:path';

const NOVIDADE = '0.8.0'; // the version of the last news worth a notice
const arquivo = dados => path.join(dados, 'inicio.json');
const ler = dados => { try { const d = JSON.parse(fs.readFileSync(arquivo(dados), 'utf8')); return d && typeof d === 'object' ? d : {}; } catch { return {}; } };
const gravar = (dados, d) => { fs.mkdirSync(dados, { recursive: true }); fs.writeFileSync(arquivo(dados), JSON.stringify(d, null, 2)); };

export function lerInicio(dados) { const d = ler(dados); return { guia: !!d.guiaVistoEm, novidade: !!d.guiaVistoEm && d.novidade !== NOVIDADE, convite: !d.salaAbertaEm }; }
export function marcarNovidadeVista(dados) { const d = ler(dados); if (d.novidade !== NOVIDADE) gravar(dados, { ...d, novidade: NOVIDADE }); }
// The guide of today already tells the news.
export function marcarGuiaVisto(dados, agora = new Date()) { const d = ler(dados); if (!d.guiaVistoEm || d.novidade !== NOVIDADE) gravar(dados, { ...d, guiaVistoEm: d.guiaVistoEm || agora.toISOString(), novidade: NOVIDADE }); }
export function marcarSalaAberta(dados, agora = new Date()) { const d = ler(dados); if (!d.salaAbertaEm) gravar(dados, { ...d, salaAbertaEm: agora.toISOString() }); }
