// Test fixture: the two services that post, with one vocabulary (the one of postforme-falso.mjs), for the tests of what happens to a send to run against both.
// The networks have the same ids in each, and so do the posts ("sp_1"...). Never touches the network.
// `SERVICOS[servico]`: `nome`, `site`, `iniciar({ modo })` → the fake one, and `config(quem)` → what goes in config.json: 'a' (the account), 'renovada' (the same account,
// with another key or login), 'b' (another account of the same service) or 'recusada' (nobody).
import { CHAVE_DE_OUTRA_CONTA, CHAVE_PFM, CHAVE_RENOVADA, iniciarPostForMeFalso } from './postforme-falso.mjs';
import { criarZernioFalso } from './zernio-falso.mjs';

const CHAVES = { a: CHAVE_PFM, renovada: CHAVE_RENOVADA, b: CHAVE_DE_OUTRA_CONTA, recusada: 'pfm_chave_recusada_000' };
const DONOS = { a: 'usr_1:wsp_1', renovada: 'usr_1:wsp_1', b: 'usr_2:wsp_2', recusada: 'usr_1:wsp_1' };
const rede = (id, platform, username, dono = 'a') => ({ id, platform, username, displayName: username, status: 'connected', isActive: true, isEnabled: true, needsReconnection: false, dono });

async function iniciarZernio() {
  const z = await criarZernioFalso({ prefixo: 'sp_', contas: [rede('spc_tt', 'tiktok', '@teste'), rede('spc_yt', 'youtube', 'Teste'), rede('spc_ig', 'instagram', '@teste'), rede('spc_fb', 'facebook', 'Teste'), rede('spc_b_tt', 'tiktok', '@outra', 'b')] });
  z.donos.set('zat_a', 'a').set('zat_renovada', 'a').set('zat_b', 'b'); for (const t of z.donos.keys()) z.tokens.add(t);
  const publicadosNaHora = [], comoLa = p => ({ id: p.id, status: p.status, external_id: p.externalId, scheduled_at: p.agora ? null : p.scheduledFor, social_accounts: p.platforms.map(l => l.accountId), caption: p.content });
  const falso = { z, base: z.base, chamadas: z.pedidos, publicadosNaHora, dobras: [], get posts() { return z.posts.map(comoLa); }, vivos: () => z.vivos().map(comoLa), chegar: z.chegar, adiantar: z.adiantar, segurar: z.segurar, soltar: z.soltar, falharEm: z.recusarEm,
    get defeito() { return z.defeito; }, set defeito(f) { z.defeito = f; }, apagar(id) { z.posts.find(p => p.id === id).apagado = true; },
    mudarPost(id, { status, scheduled_at }) { const p = z.posts.find(x => x.id === id); if (scheduled_at !== undefined) p.scheduledFor = scheduled_at; if (status === 'scheduled') { p.travado = true; p.status = 'scheduled'; for (const l of p.platforms) l.status = 'pending'; } },
    fechar: z.fechar };
  z.aoAcabar = depoisDe => {
    for (const p of z.posts) if (p.agora === undefined) { p.agora = Date.parse(p.scheduledFor) <= Date.parse(p.createdAt); if (p.agora) publicadosNaHora.push(p.id); }
    contarDobras([falso], falso.dobras, depoisDe);
  };
  return falso;
}
// Every time one network of one ficha was in two living posts, in these services all together (one that refused does not count).
export function contarDobras(falsos, dobras, depoisDe) {
  const por = new Map();
  for (const f of falsos) for (const p of f.vivos()) for (const c of p.social_accounts) {
    const l = f.z?.posts.find(x => x.id === p.id).platforms.find(x => x.accountId === c); if (!p.external_id || ['failed', 'cancelled'].includes(l?.status) || f.recusou?.(p.id, c)) continue;
    const k = `${p.external_id.replace(/:\d+$/, '')} ${c}`; por.set(k, [...(por.get(k) || []), p.id]);
  }
  for (const [k, ids] of por) if (ids.length > 1) dobras.push(`${k}: ${ids.join(' e ')} depois de ${depoisDe}`);
}

export const SERVICOS = {
  postForMe: { nome: 'Post for Me', site: 'app.postforme.dev', variavel: 'OFC_POSTFORME_URL', iniciar: iniciarPostForMeFalso, config: (quem = 'a') => ({ postForMe: CHAVES[quem] }) },
  zernio: { nome: 'Zernio', site: 'zernio.com', variavel: 'OFC_ZERNIO_URL', iniciar: iniciarZernio,
    config: (quem = 'a') => ({ zernio: { registro: 'reg_1', conta: DONOS[quem], nome: 'Ana Teste', acesso: `zat_${quem}`, renovacao: `zrt_${quem}`, venceEm: Date.now() + 3600e3 } }) },
};
