// Signing in to Zernio with a button: the browser goes there, the person says yes, and it comes back to this computer with a code that is worth nothing without
// what only this server knows. Docs: https://docs.zernio.com/oauth (OAuth 2.1, public client, PKCE).
// Kept in <dados>/config.json, under `zernio`: `registro` (this installation, registered the first time the button is clicked), `conta` ("<user.id>:<workspace.id>"),
// `nome`, and `acesso` (1 hour), `venceEm` and `renovacao` (30 days, another one at each renewal). With `conta` and no `renovacao`, the login is over and she has
// to sign in again. Only the server reads any of it, and no error here repeats what the service answered.
import { createHash, randomBytes } from 'node:crypto';
import { lerConfig, mudarConfig } from './conexoes.mjs';
import { ErroDoServico } from './erro-do-servico.mjs';
import { baseZernio } from './zernio.mjs';

const enderecoDoLogin = () => (process.env.OFC_ZERNIO_LOGIN_URL || 'https://zernio.com').replace(/\/+$/, '');
const ESCOPOS = 'posts:read posts:write accounts:read analytics:read';
const PRECISA = ['posts:write', 'accounts:read', 'analytics:read']; // she may untick any of them over there; writing posts includes reading them
const VOLTA_VALE_MS = 10 * 60_000, ANTES_DE_VENCER_MS = 5 * 60_000, TEMPO_MS = 15_000;

const recusa = mensagem => new ErroDoServico('RECUSADO', mensagem);
const semResposta = () => new ErroDoServico('SEM_CONEXAO', 'Não consegui falar com o Zernio agora. Confira a internet e tente de novo.');
const semLogin = () => new ErroDoServico('CHAVE', 'O seu login no Zernio acabou. Entre de novo.');
const COMECAR = 'volte pra Oficina e clique em Entrar com o Zernio de novo.', DE_NOVO = `V${COMECAR.slice(1)}`;

// → { status, dados }. A 429, a 5xx or no answer at all: nobody knows, and it is said the same way.
async function falar(endereco, { form, json, acesso } = {}) {
  let r, texto;
  try {
    r = await fetch(endereco, { method: form || json ? 'POST' : 'GET', signal: AbortSignal.timeout(TEMPO_MS), body: form ? new URLSearchParams(form) : json && JSON.stringify(json),
      headers: { accept: 'application/json', ...(json && { 'content-type': 'application/json' }), ...(acesso && { authorization: `Bearer ${acesso}` }) } });
    texto = await r.text();
  } catch { throw semResposta(); }
  if (r.status === 429 || r.status >= 500) throw semResposta();
  let dados; try { dados = JSON.parse(texto); } catch {}
  return { status: r.status, dados: dados || {} };
}
const noLogin = (caminho, opcoes) => falar(enderecoDoLogin() + caminho, opcoes);
const loginDe = dados => lerConfig(dados).zernio ?? {};
function guardar(dados, fn) {
  try { mudarConfig(dados, fn); } catch { throw new ErroDoServico('SEM_CONEXAO', 'Não consegui guardar o login do Zernio neste computador. Confira se tem espaço no disco e tente de novo.'); }
}
const esquecerRegistro = dados => guardar(dados, c => { const { registro, ...z } = c.zernio ?? {}; return { ...c, zernio: z }; });
// What the service gave, as it is kept, or null: it was not an answer of theirs.
const doisCodigos = ({ access_token: acesso, refresh_token: renovacao, expires_in: dura }, pedidoEm) => (acesso && renovacao ? { acesso, renovacao, venceEm: pedidoEm + (Number(dura) || 3600) * 1000 } : null);

// One at a time for each data folder: whoever arrives meanwhile gets the same answer.
const umaPorVez = fn => { const andando = new Map(); return (dados, ...resto) => { if (!andando.has(dados)) andando.set(dados, fn(dados, ...resto).finally(() => andando.delete(dados))); return andando.get(dados); }; };

// ---- going there ----
const registrar = umaPorVez(async (dados, volta) => {
  const r = await noLogin('/api/oauth/register', { json: { client_name: 'Oficina de Conteúdo com IA', redirect_uris: [volta], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], scope: ESCOPOS } });
  const registro = r.dados.client_id; if (!registro) throw recusa('O Zernio não deixou começar o login agora. Tente de novo mais tarde.');
  guardar(dados, c => ({ ...c, zernio: { ...c.zernio, registro } })); return registro;
});

// The logins waiting for their way back, by folder and `state`. In memory: closing the Oficina in the middle is starting again, and the verifier never touches the disk.
const abertos = new Map();
const lugar = (dados, state) => `${state} ${dados}`;

// `volta`: http://127.0.0.1:<port>/zernio/volta. Zernio takes any port there, so the registration survives another one.
export async function iniciarLogin({ dados, volta }) {
  const registro = loginDe(dados).registro ?? await registrar(dados, volta);
  for (const [k, a] of abertos) if (Date.now() - a.em > VOLTA_VALE_MS) abertos.delete(k);
  const state = randomBytes(32).toString('base64url'), verificador = randomBytes(48).toString('base64url');
  abertos.set(lugar(dados, state), { em: Date.now(), registro, volta, verificador });
  const q = new URLSearchParams({ response_type: 'code', client_id: registro, redirect_uri: volta, scope: ESCOPOS, state, code_challenge: createHash('sha256').update(verificador).digest('base64url'), code_challenge_method: 'S256' });
  return { endereco: `${enderecoDoLogin()}/oauth/authorize?${q.toString().replaceAll('+', '%20')}` };
}

// ---- coming back ----
// `url`: the address the browser came back to, or what she pasted of it. It is only read, never opened. Anybody can send one: until `state` says that it is of a
// login started here, nothing happens, and the ones that are open stay as they were.
export async function terminarLogin({ dados, url }) {
  const texto = String(url ?? '').replace(/\s+/g, ''), q = new URLSearchParams(texto.slice(texto.indexOf('?') + 1).split('#')[0]), code = q.get('code');
  if (!code && !q.get('error')) throw recusa('Esse não é o endereço da volta do Zernio pra Oficina. Copie o endereço inteiro da página que apareceu depois que você autorizou.');
  const chave = lugar(dados, q.get('state')), a = abertos.get(chave); abertos.delete(chave); // before any wait: it is good for one time
  if (!a || Date.now() - a.em > VOLTA_VALE_MS) throw Object.assign(recusa(`Esse login já foi usado, passou de 10 minutos ou começou em outra Oficina. ${DE_NOVO}`), { naoEDaqui: true });
  if (!code) throw recusa(q.get('error') === 'access_denied' ? `Você não autorizou a Oficina no Zernio. Se foi sem querer, ${COMECAR}` : `O Zernio não deixou entrar. ${DE_NOVO}`);
  if (q.get('iss') !== enderecoDoLogin()) throw recusa(`Essa resposta não veio do Zernio. ${DE_NOVO}`);

  const em = Date.now(), r = await noLogin('/api/oauth/token', { form: { grant_type: 'authorization_code', code, redirect_uri: a.volta, client_id: a.registro, code_verifier: a.verificador } }), novos = doisCodigos(r.dados, em);
  if (r.dados.error === 'invalid_client') esquecerRegistro(dados);
  if (!novos) throw recusa(`O Zernio não aceitou esse login. ${DE_NOVO}`);
  const deu = r.dados.scope?.split(' ') ?? PRECISA; // not said: it is what was asked
  if (PRECISA.some(e => !deu.includes(e))) throw recusa(`Faltou uma permissão. A Oficina precisa publicar os posts, ver as suas redes e ler os números deles. ${DE_NOVO} No Zernio, deixe tudo marcado.`);
  // Whose it is decides which posts are of this login, so there is no login with half an answer.
  const { user, workspace, access } = (await falar(`${baseZernio().replace(/\/+$/, '')}/auth/verify`, { acesso: novos.acesso })).dados;
  if (!user?.id) throw recusa(`O Zernio não disse de quem é essa conta. ${DE_NOVO}`);
  if (!workspace?.id) throw recusa(`A sua conta no Zernio ainda não está pronta pra usar aqui. Abra zernio.com e termine o cadastro. Se ele já está completo, espere uns minutos. Depois, ${COMECAR}`);
  if (access?.readOnly) throw recusa(`Nessa conta do Zernio você só pode ver os posts, não publicar. Peça ao dono dela pra liberar, ou escolha uma conta sua. Depois, ${COMECAR}`); // a viewer; a pending bill is not this, it is a 402 when posting
  const nome = [user.name, workspace.name].filter((n, i, l) => n && l.indexOf(n) === i).map((n, i) => (i ? `(${n})` : n)).join(' ') || null; // the workspace is what she picked there: a wrong one shows
  guardar(dados, c => ({ ...c, zernio: { registro: a.registro, conta: `${user.id}:${workspace.id}`, nome, ...novos } }));
  return { nome };
}

// ---- the access ----
// The old `renovacao` goes on working until the new one is used, so nothing is lost with an answer that did not come, nor with the Oficina closed in the middle:
// the new one is written before anybody uses it. What is written meanwhile (she left, or signed in again) wins over what this renewal brings.
const renovar = umaPorVez(async dados => {
  const { renovacao, registro } = loginDe(dados); if (!renovacao) throw semLogin();
  const em = Date.now(), r = await noLogin('/api/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: renovacao, client_id: registro } }), novos = doisCodigos(r.dados, em), erro = r.dados.error;
  if (!novos && !['invalid_grant', 'invalid_client'].includes(erro)) throw semResposta(); // it says nothing of the login
  guardar(dados, c => {
    if (c.zernio?.renovacao !== renovacao) return null;
    const { conta, nome } = c.zernio; return { ...c, zernio: novos ? { ...c.zernio, ...novos } : { ...(erro === 'invalid_grant' && { registro }), conta, nome } };
  });
  const { acesso } = loginDe(dados); if (!acesso) throw semLogin();
  return acesso;
});

// What lib/zernio.mjs asks for a token. `renovar`: the last one given here was refused.
export function acessoDoZernio(dados) {
  let dado = null;
  return async ({ renovar: recusado = false } = {}) => {
    const { acesso, venceEm } = loginDe(dados), falta = acesso ? venceEm - Date.now() : 0, trocado = dado && acesso !== dado; // somebody else has already renewed it
    if (falta > ANTES_DE_VENCER_MS && (!recusado || trocado)) return dado = acesso;
    try { return dado = await renovar(dados); }
    catch (e) { if (e.code === 'SEM_CONEXAO' && !recusado && falta > 0) return dado = acesso; throw e; } // it was only early
  };
}

// ---- leaving ----
// Here first: she leaves even without internet. → { revogado }: whether Zernio knows it too. The registration stays, to sign in again.
export async function sairDoZernio(dados) {
  const { renovacao, registro } = loginDe(dados);
  guardar(dados, ({ redes, zernio, ...c }) => (zernio?.conta ? { ...c, zernio: { registro } } : null)); // the picked networks belong to that account
  if (!renovacao) return { revogado: true };
  return { revogado: await noLogin('/api/oauth/revoke', { form: { token: renovacao, client_id: registro } }).then(r => r.status === 200, () => false) };
}
