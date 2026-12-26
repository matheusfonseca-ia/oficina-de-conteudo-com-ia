// Test fixture: the login of Zernio (docs.zernio.com/oauth), served by zernio-falso.mjs at `falso.login`. Never touches the network.
// `autorizar(endereco, { escopos, negar })`: what the person does on the consent screen → the address the browser is sent back to.
// As strict as the real one: PKCE S256, the same redirect_uri (only the port may differ from the registered one), a code works once, and a refresh token
// goes on working until the one that replaced it is used. `registros`, `concessoes` ({ id, quem, scope, revogada }) and `renovacoes` are there to be
// read; `vencerAcessos()`: every access token given so far stops working; `quem`: whose account signs in (`workspace` may be null, and `readOnly` is a viewer).
// GET /auth/verify answers with every field of the v2 (ref: docs.zernio.com/v2/auth/verify-auth).
import { createHash, randomBytes } from 'node:crypto';

const novo = prefixo => prefixo + randomBytes(8).toString('hex'), semPorta = u => { const x = new URL(u); x.port = ''; return x.href; };

export function criarLoginFalso({ tokens, origem }) {
  const registros = new Map(), codigos = new Map(), renovacoes = new Map(), acessos = new Map(), concessoes = [];
  const login = { registros, renovacoes, concessoes, quem: { user: { id: 'usr_1', name: 'Ana Teste' }, workspace: { id: 'wsp_1', name: 'Loja da Ana' }, readOnly: false }, duraS: 3600,
    vencerAcessos() { for (const a of acessos.keys()) tokens.delete(a); },
    autorizar(endereco, { escopos, negar } = {}) {
      const u = new URL(endereco), q = u.searchParams, cliente = registros.get(q.get('client_id')), volta = q.get('redirect_uri');
      if (u.origin !== origem() || u.pathname !== '/oauth/authorize' || q.get('response_type') !== 'code') throw new Error('authorize: endereço errado');
      if (!cliente) throw new Error('authorize: invalid_client');
      if (!cliente.redirect_uris.some(r => semPorta(r) === semPorta(volta))) throw new Error('authorize: redirect_uri');
      if (!q.get('code_challenge') || q.get('code_challenge_method') !== 'S256') throw new Error('authorize: code_challenge is required for public clients');
      const pedidos = q.get('scope').split(' '); if (pedidos.some(s => !cliente.scope.split(' ').includes(s))) throw new Error('authorize: invalid_scope');
      const de = new URLSearchParams({ state: q.get('state') });
      if (negar) return `${volta}?error=access_denied&${de}`;
      const code = novo('late_ac_'); codigos.set(code, { cliente: q.get('client_id'), volta, desafio: q.get('code_challenge'), scope: (escopos ?? pedidos).join(' '), quem: structuredClone(login.quem) });
      return `${volta}?${new URLSearchParams({ code, state: q.get('state'), iss: origem() })}`;
    } };

  function dar(concessao, substitui) {
    const acesso = novo('late_at_'), renovacao = novo('late_rt_'); tokens.add(acesso); acessos.set(acesso, concessao); renovacoes.set(renovacao, { concessao, substitui, trocada: false });
    return [200, { access_token: acesso, token_type: 'bearer', expires_in: login.duraS, refresh_token: renovacao, scope: concessao.scope }];
  }
  const daConta = cabecalhos => { const t = (cabecalhos.authorization || '').replace(/^Bearer /, ''); return tokens.has(t) ? acessos.get(t) : null; };
  const recusa = (error, status = 400) => [status, { error, error_description: `${error} (em inglês)` }];

  // A token that did not come from a login here (the fixed one of the client tests) is of who signs in too.
  login.verificar = cabecalhos => {
    const { quem, scope = 'posts:read posts:write accounts:read analytics:read', cliente = null } = daConta(cabecalhos) ?? { quem: login.quem };
    return [200, { apiKeyId: null, key: null, oauthToken: { clientId: cliente, scopes: scope.split(' '), audience: null }, user: { ...quem.user, email: null }, team: { ownerId: quem.user.id, inviterId: null, plan: 'free' }, workspace: quem.workspace,
      access: { disabledResourceGroups: [], readOnlyResourceGroups: ['accounts', 'analytics'], readOnly: quem.readOnly, restricted: true }, limits: { requestsPerMinute: 60, remaining: null, resetAt: null } }];
  };
  // → [status, corpo], or null: not of the login.
  login.responder = ({ metodo, caminho, corpo }) => {
    if (metodo !== 'POST') return null;
    if (caminho === '/api/oauth/register') {
      const d = JSON.parse(corpo); if (d.token_endpoint_auth_method !== 'none' || !d.redirect_uris?.length || !d.client_name) return recusa('invalid_client_metadata');
      const client_id = novo('late_cid_'); registros.set(client_id, d);
      return [201, { client_id, client_secret: novo('segredo_'), ...d, registration_access_token: novo('registro_'), registration_client_uri: `${origem()}/api/oauth/register/${client_id}` }];
    }
    if (!['/api/oauth/token', '/api/oauth/revoke'].includes(caminho)) return null;
    const q = new URLSearchParams(corpo); if (!registros.has(q.get('client_id'))) return recusa('invalid_client', 401);
    if (caminho === '/api/oauth/revoke') {
      const c = renovacoes.get(q.get('token'))?.concessao; if (c) { c.revogada = true; for (const [a, dela] of acessos) if (dela === c) tokens.delete(a); }
      return [200, ''];
    }
    if (q.get('grant_type') === 'authorization_code') {
      const c = codigos.get(q.get('code')); codigos.delete(q.get('code'));
      if (!c || c.cliente !== q.get('client_id') || c.volta !== q.get('redirect_uri') || createHash('sha256').update(q.get('code_verifier') || '').digest('base64url') !== c.desafio) return recusa('invalid_grant');
      const concessao = { id: concessoes.length + 1, quem: c.quem, scope: c.scope, cliente: c.cliente, revogada: false }; concessoes.push(concessao); return dar(concessao);
    }
    const r = renovacoes.get(q.get('refresh_token')); if (!r || r.trocada || r.concessao.revogada) return recusa('invalid_grant');
    if (r.substitui) renovacoes.get(r.substitui).trocada = true; // the new one was used: the old one is over
    return dar(r.concessao, q.get('refresh_token'));
  };
  return login;
}
