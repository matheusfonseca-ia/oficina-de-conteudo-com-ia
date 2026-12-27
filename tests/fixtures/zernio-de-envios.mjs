// Test fixture: the fake Zernio (zernio-falso.mjs) with short names, for the tests of what happens to a send: networks "spc_tt", "spc_yt"..., posts "sp_1"..., read as the
// rest of the Oficina reads them (`external_id`, `scheduled_at`, `social_accounts`). Never touches the network.
// `iniciar({ modo })` → the fake one, and `config(quem)` → what goes in config.json: 'a' (the account), 'renovada' (the same account, with another login), 'b' (another
// account) or 'recusada' (nobody). `modo`: 'falha-youtube' (spc_yt refuses everything) or 'processando' (no network answers).
// `falso.z` is the one underneath. `falso.dobras`: every time, looked at after each request, that one network of one ficha was in two living posts.
import { criarZernio } from '../../lib/zernio.mjs';
import { criarZernioFalso } from './zernio-falso.mjs';

const DONOS = { a: 'usr_1:wsp_1', renovada: 'usr_1:wsp_1', b: 'usr_2:wsp_2', recusada: 'usr_1:wsp_1' };
const rede = (id, platform, username, dono = 'a') => ({ id, platform, username, displayName: username, status: 'connected', isActive: true, isEnabled: true, needsReconnection: false, dono });

export async function iniciar({ modo = 'ok' } = {}) {
  const z = await criarZernioFalso({ prefixo: 'sp_', contas: [rede('spc_tt', 'tiktok', '@teste'), rede('spc_yt', 'youtube', 'Teste'), rede('spc_ig', 'instagram', '@teste'), rede('spc_fb', 'facebook', 'Teste'), rede('spc_b_tt', 'tiktok', '@outra', 'b')] });
  z.donos.set('zat_a', 'a').set('zat_renovada', 'a').set('zat_b', 'b'); for (const t of z.donos.keys()) z.tokens.add(t);
  if (modo === 'falha-youtube') z.falharEm('spc_yt', { message: 'Video too short' }); if (modo === 'processando') for (const c of z.contas) z.segurarTudo(c.id);
  const publicadosNaHora = [], comoLa = p => ({ id: p.id, status: p.status, external_id: p.externalId, scheduled_at: p.agora ? null : p.scheduledFor, social_accounts: p.platforms.map(l => l.accountId), caption: p.content, media: p.mediaItems });
  const falso = { z, base: z.base, chamadas: z.pedidos, publicadosNaHora, dobras: [], get posts() { return z.posts.map(comoLa); }, vivos: () => z.vivos().map(comoLa), chegar: z.chegar, adiantar: z.adiantar, segurar: z.segurar, soltar: z.soltar, falharEm: z.recusarEm,
    get defeito() { return z.defeito; }, set defeito(f) { z.defeito = f; }, apagar(id) { z.posts.find(p => p.id === id).apagado = true; },
    mudarPost(id, { status, scheduled_at }) { const p = z.posts.find(x => x.id === id); if (scheduled_at !== undefined) p.scheduledFor = scheduled_at; if (status === 'processed') p.scheduledFor = new Date(z.agora() - 1000).toISOString(); /* its hour came: each network answers */ if (status === 'scheduled') { p.travado = true; p.status = 'scheduled'; for (const l of p.platforms) l.status = 'pending'; } },
    fechar: z.fechar };
  z.aoAcabar = depoisDe => {
    for (const p of z.posts) if (p.agora === undefined) { p.agora = Date.parse(p.scheduledFor) <= Date.parse(p.createdAt); if (p.agora) publicadosNaHora.push(p.id); }
    contarDobras(falso, depoisDe);
  };
  return falso;
}
// One that refused does not count.
function contarDobras(falso, depoisDe) {
  const por = new Map();
  for (const p of falso.vivos()) for (const c of p.social_accounts) {
    const l = falso.z.posts.find(x => x.id === p.id).platforms.find(x => x.accountId === c); if (!p.external_id || ['failed', 'cancelled'].includes(l?.status)) continue;
    const k = `${p.external_id.replace(/:\d+$/, '')} ${c}`; por.set(k, [...(por.get(k) || []), p.id]);
  }
  for (const [k, ids] of por) if (ids.length > 1) falso.dobras.push(`${k}: ${ids.join(' e ')} depois de ${depoisDe}`);
}

export const config = (quem = 'a') => ({ zernio: { registro: 'reg_1', conta: DONOS[quem], nome: 'Ana Teste', acesso: `zat_${quem}`, renovacao: `zrt_${quem}`, venceEm: Date.now() + 3600e3 } });
// The client of the account 'a', without a config.json, and a post made straight there: `contas` as the page has them.
export const clienteDe = (falso, { token = 'zat_a', base = falso.base } = {}) => criarZernio({ acesso: async () => token, conta: DONOS.a, base });
let midias = 0;
export const criarLa = (falso, contas, externalId, mais = { publishNow: true }) => clienteDe(falso).criarPost({ content: 'Oi', mediaItems: [{ type: 'video', url: `http://x/media/${midias++}` }], platforms: contas.map(c => ({ platform: c.plataforma, accountId: c.id })), externalId, ...mais });
