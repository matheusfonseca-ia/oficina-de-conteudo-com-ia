// Which service each post goes through. New ones go through Zernio when it is on; one that was already sent stays with the service it left by.
import { chaveDe, contaNoZernio } from './conexoes.mjs';
import { criarPostForMe } from './postforme.mjs';
import { criarZernio } from './zernio.mjs';
import { acessoDoZernio } from './zernio-login.mjs';

// The client of a service, or null: it is not connected. A ficha from before the 0.12.0 does not say which: it is Post for Me.
export function clienteDe(dados, servico = 'postForMe') {
  if (servico === 'zernio') { const conta = contaNoZernio(dados); return conta && criarZernio({ acesso: acessoDoZernio(dados, conta), conta }); }
  const chave = chaveDe(dados, 'postForMe'); return chave && criarPostForMe({ chave });
}

// A login that is over still counts: the posts do not change service by themselves, she is asked to sign in again.
export const servicoAtivo = dados => (contaNoZernio(dados) ? 'zernio' : chaveDe(dados, 'postForMe') ? 'postForMe' : null);

// Of an account of Zernio that is not the one signed in: it goes out there, and from here nobody can touch it nor read its numbers. → f(ficha)
export function deOutraConta(dados) {
  const agora = clienteDe(dados, 'zernio')?.impressao;
  return ({ etapa, publicacao }) => !!agora && ['publicando', 'agendado', 'aguardando-numeros', 'analise'].includes(etapa) && publicacao?.servico === 'zernio' && !!publicacao.chave && publicacao.chave !== agora;
}

export const clienteDaFicha = (dados, ficha) => clienteDe(dados, ficha.publicacao?.servico);
