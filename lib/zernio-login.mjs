// Signing in to Zernio with a button: the browser goes there, the person says yes, and it comes back to this computer with a code that is worth nothing without
// what only this server knows. Docs: https://docs.zernio.com/oauth (OAuth 2.1, public client, PKCE).
// Kept in <dados>/config.json, under `zernio`: `registro` (this installation, registered the first time the button is clicked), `conta` ("<user.id>:<workspace.id>"),
// `nome`, and `acesso` (1 hour), `venceEm` and `renovacao` (30 days, another one at each renewal). With `conta` and no `renovacao`, the login is over and she has
// to sign in again. `redes`: the networks ticked last time (lib/conexoes.mjs). Only the server reads any of it, and no error here repeats what the service answered.
import { createHash, randomBytes } from 'node:crypto';
import { contaNoZernio, lerConfig, mudarConfig, soDoDono } from './conexoes.mjs';
import { ErroDoServico } from './erro-do-servico.mjs';
import { baseZernio } from './zernio.mjs';

const enderecoDoLogin = () => (process.env.OFC_ZERNIO_LOGIN_URL || 'https://zernio.com').replace(/\/+$/, '');
const ESCOPOS = 'posts:read posts:write accounts:read analytics:read';
const PRECISA = ['posts:write', 'accounts:read', 'analytics:read']; // she may untick any of them over there; writing posts includes reading them
const VOLTA_VALE_MS = 10 * 60_000, UM_DIA_MS = 24 * 60 * 60_000, ANTES_DE_VENCER_MS = 5 * 60_000, TEMPO_MS = 15_000;

const recusa = mensagem => new ErroDoServico('RECUSADO', mensagem);
const semResposta = () => new ErroDoServico('SEM_CONEXAO', 'Não consegui falar com o Zernio agora. Confira a internet e tente de novo.');
const outraConta = () => Object.assign(new ErroDoServico('CHAVE', 'Você entrou em outra conta do Zernio enquanto isto andava. Tente de novo.'), { motivo: 'outra_conta' });
const semLogin = () => new ErroDoServico('CHAVE', 'O seu login no Zernio acabou. Entre de novo.');
const COMECAR = 'volte pra Oficina e clique em Entrar com o Zernio de novo.', DE_NOVO = `V${COMECAR.slice(1)}`;
// `/auth/verify` refused, right after signing in.
const NAO_DISSE = { 401: `O Zernio não aceitou o login que acabou de dar. ${DE_NOVO}`, 402: `Essa conta do Zernio está com uma cobrança pendente. Abra zernio.com e acerte por lá. Depois, ${COMECAR}`,
  403: `O Zernio não deixa a Oficina usar essa conta. Veja em zernio.com se você pode publicar por ela, ou escolha outra. Depois, ${COMECAR}` };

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
  try { mudarConfig(dados, fn); } catch (e) { throw new ErroDoServico('SEM_CONEXAO', e.code === 'CONFIG' ? e.message : 'Não consegui guardar o login do Zernio neste computador. Confira se tem espaço no disco e tente de novo.'); }
}
// The login is over, and what is left says whose it was. A registration that Zernio does not know (`semRegistro`) takes with it the login that was made with it.
const semAcesso = ({ acesso, renovacao, venceEm, registro, ...z }, semRegistro) => ({ ...(!semRegistro && { registro }), ...z });
const esquecerRegistro = (dados, registro) => guardar(dados, c => (c.zernio?.registro === registro ? { ...c, zernio: semAcesso(c.zernio, true) } : null)); // only that one: there may be a newer one
// What the service gave, as it is kept, or null: it was not an answer of theirs.
const doisCodigos = ({ access_token: acesso, refresh_token: renovacao, expires_in: dura }, pedidoEm) => (acesso && renovacao ? { acesso, renovacao, venceEm: pedidoEm + (Number(dura) || 3600) * 1000 } : null);

const revogar = (renovacao, registro) => noLogin('/api/oauth/revoke', { form: { token: renovacao, client_id: registro } }).then(r => r.status === 200, () => false);
// A login that nobody here will use again: nobody waits for it. Revoking one ends its whole authorization, and signing in twice with the same account may be a
// single one, so what may be of the login in use stays, and ends by itself in 30 days. `conta`: whose it is, when it is known.
function largar(dados, { renovacao, registro, conta }) {
  const emUso = loginDe(dados); if (!renovacao || (emUso.renovacao && emUso.registro === registro && (!conta || emUso.conta === conta))) return;
  revogar(renovacao, registro);
}

// One at a time for each data folder: whoever arrives meanwhile gets the same answer.
const umaPorVez = fn => { const andando = new Map(); return (dados, ...resto) => { if (!andando.has(dados)) andando.set(dados, fn(dados, ...resto).finally(() => andando.delete(dados))); return andando.get(dados); }; };

// ---- going there ----
const registrar = umaPorVez(async (dados, volta) => {
  const r = await noLogin('/api/oauth/register', { json: { client_name: 'Oficina de Conteúdo com IA', redirect_uris: [volta], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], scope: ESCOPOS } });
  const registro = r.dados.client_id; if (!registro) throw recusa('O Zernio não deixou começar o login agora. Tente de novo mais tarde.');
  guardar(dados, c => ({ ...c, zernio: { ...c.zernio, registro } })); return registro;
});

// Whether Zernio still knows this installation. If it does not, its page shows an error and never comes back, so it is asked first, with a code that is nobody's: it
// refuses the code or the registration. Without an answer, it goes on with what there is. Not with a login in use: its own renewal finds out.
const conhecido = registro => noLogin('/api/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: 'conferindo', client_id: registro } }).then(r => r.dados.error !== 'invalid_client', () => true);

// The logins waiting for their way back, by folder and `state`; the ones that came back stay a while, with their answer (`fim`). In memory: closing the Oficina in the middle is starting again, and the verifier never touches the disk.
const abertos = new Map();
// The last one she began, for each folder, so that the page can say how it goes: { id, endereco, desde, naoEsta, situacao, erro }. `situacao`: 'esperando', 'entrou', 'cancelado' or 'recusado', with
// `erro` in the words of the other tab. `naoEsta`: the account she does not want, when she is changing it. What is not of this one (somebody else's address) says nothing here.
const andamentos = new Map();
const PASSOU = 'Passaram 10 minutos e o login não terminou. Clique em Tentar de novo.', CANCELADO = `Você cancelou este login na Oficina. Se quer entrar, ${COMECAR}`;
export function loginEmAndamento(dados) {
  const l = andamentos.get(dados); if (!l) return null; const { id, endereco, desde, naoEsta, situacao, erro } = l;
  if (Date.now() - desde > (situacao === 'esperando' ? UM_DIA_MS : 3 * VOLTA_VALE_MS)) return null; // one that never ended is told for longer: she may have left it open and gone away
  if (situacao === 'esperando' && Date.now() - desde > VOLTA_VALE_MS) return { id, endereco: null, situacao: 'recusado', erro: PASSOU, naoEsta };
  return { id, endereco: situacao === 'esperando' ? endereco : null, situacao, erro, naoEsta };
}
const terminou = (dados, a, erro) => { const l = andamentos.get(dados); if (l && (!erro || l.id === a.id)) Object.assign(l, { situacao: erro ? 'recusado' : 'entrou', erro: erro?.message.replace(/(v)olte pra Oficina e clique em Entrar com o Zernio de novo/i, (_, v) => `${v === 'V' ? 'C' : 'c'}lique em Tentar de novo`) ?? null }); };
// None of the ones that are open may sign her in any more, not even one that is ending right now.
export function cancelarLogin(dados) { for (const [k, a] of abertos) if (k.startsWith(`${dados} `)) a.cancelado = true; const l = andamentos.get(dados); if (l) Object.assign(l, { situacao: 'cancelado', erro: null }); }
const lugar = (dados, state) => `${dados} ${state}`;

// `volta`: http://127.0.0.1:<port>/zernio/volta. Zernio takes any port there, so the registration survives another one.
export async function iniciarLogin({ dados, volta, naoEsta }) {
  guardar(dados, () => null); // a file that cannot be understood is said before anything goes to Zernio
  const { registro: antes, renovacao } = loginDe(dados); if (antes && !renovacao && !(await conhecido(antes))) esquecerRegistro(dados, antes);
  const registro = loginDe(dados).registro ?? await registrar(dados, volta);
  for (const [k, a] of abertos) if (Date.now() - a.em > VOLTA_VALE_MS) abertos.delete(k);
  const state = randomBytes(32).toString('base64url'), verificador = randomBytes(48).toString('base64url');
  const id = randomBytes(8).toString('hex'); abertos.set(lugar(dados, state), { id, em: Date.now(), registro, volta, verificador });
  const q = new URLSearchParams({ response_type: 'code', client_id: registro, redirect_uri: volta, scope: ESCOPOS, state, code_challenge: createHash('sha256').update(verificador).digest('base64url'), code_challenge_method: 'S256' });
  const endereco = `${enderecoDoLogin()}/oauth/authorize?${q.toString().replaceAll('+', '%20')}`;
  andamentos.set(dados, { id, endereco, desde: Date.now(), naoEsta: typeof naoEsta === 'string' && naoEsta ? naoEsta : null, situacao: 'esperando', erro: null }); return { id, endereco };
}

// ---- coming back ----
// `url`: the address the browser came back to, or what she pasted of it. It is only read, never opened. Anybody can send one: until `state` says that it is of a
// login started here, nothing happens, and the ones that are open stay as they were.
// The code is exchanged once; the page reloaded, or the address pasted again, gets the same answer.
export async function terminarLogin({ dados, url }) {
  const texto = String(url ?? '').replace(/\s+/g, ''), q = new URLSearchParams(texto.slice(texto.indexOf('?') + 1).split('#')[0]), code = q.get('code');
  if (!code && !q.get('error')) throw recusa('Esse não é o endereço da volta do Zernio pra Oficina. Copie o endereço inteiro da página que apareceu depois que você autorizou.');
  const chave = lugar(dados, q.get('state')), a = abertos.get(chave);
  if (!code) { abertos.delete(chave); const e = recusa(q.get('error') === 'access_denied' ? `Você não autorizou a Oficina no Zernio. Se foi sem querer, ${COMECAR}` : `O Zernio não deixou entrar. ${DE_NOVO}`); if (a && !a.cancelado) terminou(dados, a, e); throw e; }
  if (a?.cancelado && !a.fim) throw recusa(CANCELADO);
  if (!a || Date.now() - a.em > VOLTA_VALE_MS || a.saiu) throw Object.assign(recusa(`Esse login já foi usado, passou de 10 minutos ou começou em outra Oficina. Se a sua conta já aparece em Conexões, está tudo certo. Se não, ${COMECAR}`), { naoEDaqui: true });
  return a.fim ??= trocar({ dados, a, code, iss: q.get('iss') }).then(r => { terminou(dados, a, null); return r; }, e => {
    const dito = e.code === 'SEM_CONEXAO' ? new ErroDoServico(e.code, e.message.replace(/ e tente de novo\.$/, `. Depois, ${COMECAR}`)) : e; if (!a.cancelado) terminou(dados, a, dito); throw dito; // trying again there would only repeat it
  });
}

async function trocar({ dados, a, code, iss }) {
  if (iss !== enderecoDoLogin()) throw recusa(`Essa resposta não veio do Zernio. ${DE_NOVO}`);
  const em = Date.now(), r = await noLogin('/api/oauth/token', { form: { grant_type: 'authorization_code', code, redirect_uri: a.volta, client_id: a.registro, code_verifier: a.verificador } }), novos = doisCodigos(r.dados, em);
  if (r.dados.error === 'invalid_client') esquecerRegistro(dados, a.registro);
  if (!novos) throw recusa(`O Zernio não aceitou esse login. ${DE_NOVO}`);
  let conta = null;
  try {
    const deu = r.dados.scope?.split(' ') ?? PRECISA; // not said: it is what was asked
    if (PRECISA.some(e => !deu.includes(e))) throw recusa(`Faltou uma permissão. A Oficina precisa publicar os posts, ver as suas redes e ler os números deles. ${DE_NOVO} No Zernio, deixe tudo marcado.`);
    // Whose it is decides which posts are of this login, so there is no login with half an answer.
    const { status, dados: { user, workspace, access } } = await falar(`${baseZernio().replace(/\/+$/, '')}/auth/verify`, { acesso: novos.acesso });
    if (NAO_DISSE[status]) throw recusa(NAO_DISSE[status]);
    if (!user?.id) throw recusa(`O Zernio não disse de quem é essa conta. ${DE_NOVO}`);
    if (!workspace?.id) throw recusa(`A sua conta no Zernio ainda não está pronta pra usar aqui. Abra zernio.com e termine o cadastro. Se ele já está completo, espere uns minutos. Depois, ${COMECAR}`);
    conta = `${user.id}:${workspace.id}`;
    if (access?.readOnly) throw recusa(`Nessa conta do Zernio você só pode ver os posts, não publicar. Peça ao dono dela pra liberar, ou escolha uma conta sua. Depois, ${COMECAR}`); // a viewer; a pending bill is not this, it is a 402 when posting
    if (a.cancelado) throw recusa(CANCELADO);
    if (a.saiu) throw recusa(`Você saiu do Zernio enquanto este login terminava. Se quer entrar, ${COMECAR}`);
    const nome = [user.name, workspace.name].filter((n, i, l) => n && l.indexOf(n) === i).map((n, i) => (i ? `(${n})` : n)).join(' ') || null; // the workspace is what she picked there: a wrong one shows
    const antes = loginDe(dados);
    guardar(dados, c => ({ ...c, zernio: { registro: a.registro, conta, nome, ...(antes.conta === conta && antes.redes && { redes: antes.redes }), ...novos } }));
    largar(dados, antes); return { nome };
  } catch (e) { largar(dados, { ...novos, registro: a.registro, conta }); throw e; }
}

// ---- the access ----
// The old `renovacao` goes on working until the new one is used, so nothing is lost with an answer that did not come, nor with the Oficina closed in the middle:
// the new one is written before anybody uses it. What is written meanwhile (she left, or signed in again) wins over what this renewal brings.
const ACABOU = ['invalid_grant', 'invalid_client'], DAQUI_A_POUCO = ['temporarily_unavailable', 'server_error', 'slow_down'];
const renovar = umaPorVez(async dados => {
  const { renovacao, registro } = loginDe(dados); if (!renovacao) throw semLogin();
  const em = Date.now(), r = await noLogin('/api/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: renovacao, client_id: registro } }), novos = doisCodigos(r.dados, em), erro = r.dados.error;
  if (!novos && !ACABOU.includes(erro)) throw typeof erro === 'string' && !DAQUI_A_POUCO.includes(erro) ? new ErroDoServico('CHAVE', 'O Zernio não quis renovar o seu login. Entre de novo.') : semResposta(); // what is here stays: it may still be good
  guardar(dados, c => (c.zernio?.renovacao !== renovacao ? null : { ...c, zernio: novos ? { ...c.zernio, ...novos } : semAcesso(c.zernio, erro === 'invalid_client') }));
});

// What lib/zernio.mjs asks for a token. `renovar`: the last one given here was refused. It is of one account: with another one signed in, that one's token would
// make every post of the first look like it is gone. It says CHAVE, which nobody reads as "it is not there" nor as "it may have been done".
// The server makes one when it opens.
export function acessoDoZernio(dados, conta = contaNoZernio(dados)) {
  let dado = null; if (conta) soDoDono(dados);
  const deAgora = () => { const l = loginDe(dados); if (l.conta && l.conta !== conta) throw outraConta(); return l; };
  return async ({ renovar: recusado = false } = {}) => {
    const { acesso, venceEm } = deAgora(), falta = acesso ? venceEm - Date.now() : 0, trocado = dado && acesso !== dado; // somebody else has already renewed it
    if (falta > ANTES_DE_VENCER_MS && (!recusado || trocado)) return dado = acesso;
    let falhou = null; try { await renovar(dados); } catch (e) { falhou = e; }
    const depois = deAgora(); if (falhou && !(depois.acesso && !recusado && depois.venceEm > Date.now())) throw falhou; // it was only early: what is there is still good
    if (!depois.acesso) throw semLogin();
    return dado = depois.acesso;
  };
}

// The Oficina that never closes, with no post to ask about: the login is not used, and Zernio would forget it. An access lasts 1 hour, so this is about once a day.
export async function manterLogin(dados, agora = Date.now()) { const { renovacao, venceEm } = loginDe(dados); if (renovacao && agora - venceEm > UM_DIA_MS) await acessoDoZernio(dados)(); }

// ---- leaving ----
// Here first: she leaves even without internet. → { revogado }: whether Zernio knows it too. The registration stays, to sign in again.
// A sign-in that is ending right now ends signed out too; one whose page is still open at Zernio may go on.
export async function sairDoZernio(dados) {
  const { renovacao, registro } = loginDe(dados);
  for (const [k, a] of abertos) if (a.fim && k.startsWith(`${dados} `)) a.saiu = true;
  guardar(dados, c => (c.zernio?.conta ? { ...c, zernio: { registro } } : null));
  return { revogado: !renovacao || await revogar(renovacao, registro) };
}
