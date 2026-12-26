// Routes of the Zernio login. serve.mjs calls this for the paths it does not know; `null` = not mine. The rules live in lib/zernio-login.mjs.
// The way back is a GET that zernio.com sends the browser to, so it cannot bring the `x-oficina` header: what protects it is the `state` of the login.
import { estadoConexoes } from './conexoes.mjs';
import { ErroDoServico } from './erro-do-servico.mjs';
import { iniciarLogin, sairDoZernio, terminarLogin } from './zernio-login.mjs';

// `texto` is always ours: nothing of the address gets here.
const pagina = (titulo, texto) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${titulo}</title>
<style>:root{color-scheme:light dark}body{font:18px/1.5 system-ui,sans-serif;max-width:32em;margin:15vh auto;padding:0 20px}h1{font-size:26px}</style>
<h1>${titulo}</h1><p>${texto}</p></html>`;
const DEU_CERTO = pagina('Pronto, você entrou no Zernio', 'Pode fechar esta página e voltar pra Oficina.');
const EM_OUTRO_LUGAR = 'Se você usa a Oficina num servidor, copie o endereço inteiro desta página e cole lá, em Conexões.';
const saindo = n => `${n === 1 ? 'Um post agendado ainda vai sair' : `${n} posts agendados ainda vão sair`} pelo Zernio. Se você sair, ${n === 1 ? 'ele sai na hora marcada' : 'eles saem na hora marcada'} do mesmo jeito, mas a Oficina não consegue mais cancelar, mudar a data nem ler os números até você entrar de novo. Quer sair mesmo assim?`;

// `porta()`: the one this server is listening on. `aoEntrar()`: right after a login that worked, by either way.
export function criarRotasZernio({ dados, store, porta, aoEntrar = () => {} }) {
  const ok = corpo => ({ status: 200, corpo });
  // Only the phrases written for her; anything else is ours to see.
  const falhou = e => { if (e instanceof ErroDoServico) return [e.code === 'SEM_CONEXAO' ? 502 : 400, e.message]; if (e.status) return [e.status, e.message]; console.error('login do Zernio:', e); return [500, 'Algo deu errado por aqui. Tente de novo.']; };
  const terminar = async url => { const r = await terminarLogin({ dados, url }); aoEntrar(); return r; };
  const ACOES = {
    entrar: () => iniciarLogin({ dados, volta: `http://127.0.0.1:${porta()}/zernio/volta` }),
    'colar-volta': async ({ url }) => { const { nome } = await terminar(url); return { nome, conexoes: estadoConexoes(dados) }; },
    sair: async () => { const { revogado } = await sairDoZernio(dados); return { revogado, conexoes: estadoConexoes(dados) }; },
  };
  return async (metodo, url, lerCorpo) => {
    if (metodo === 'GET' && url.pathname === '/zernio/volta') {
      try { await terminar(url.search); return { status: 200, pagina: DEU_CERTO }; }
      catch (e) { const [status, texto] = falhou(e); return { status, pagina: pagina('Ainda não deu certo', e.naoEDaqui ? `${texto}</p><p>${EM_OUTRO_LUGAR}` : texto) }; }
    }
    const acao = /^\/api\/zernio\/([a-z-]+)$/.exec(url.pathname)?.[1]; if (metodo !== 'POST' || !Object.hasOwn(ACOES, acao ?? '')) return null;
    try {
      const pedido = await lerCorpo();
      if (acao === 'sair' && pedido.mesmoAssim !== true) {
        const quantos = store.listar().filter(f => ['publicando', 'agendado'].includes(f.etapa) && f.publicacao?.servico === 'zernio').length;
        if (quantos) return { status: 409, corpo: { erro: saindo(quantos), codigo: 'AGENDADOS', quantos } };
      }
      return ok(await ACOES[acao](pedido));
    } catch (e) { const [status, erro] = falhou(e); return { status, corpo: { erro } }; }
  };
}
