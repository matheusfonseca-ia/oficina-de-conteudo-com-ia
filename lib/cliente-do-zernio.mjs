// The client of Zernio, made for each operation and never kept: she may sign in to another account between two of them.
import { contaNoZernio } from './conexoes.mjs';
import { doZernio } from './ficha.mjs';
import { criarZernio } from './zernio.mjs';
import { acessoDoZernio } from './zernio-login.mjs';

// null: nobody is signed in. A login that is over still counts: she is asked to sign in again.
export function clienteDe(dados) { const conta = contaNoZernio(dados); return conta && criarZernio({ acesso: acessoDoZernio(dados, conta), conta }); }

// Of an account of Zernio that is not the one signed in: it goes out there, and from here nobody can touch it nor read its numbers. → f(ficha)
export function deOutraConta(dados) {
  const agora = clienteDe(dados)?.impressao;
  return ({ etapa, publicacao }) => !!agora && ['publicando', 'agendado', 'aguardando-numeros', 'analise'].includes(etapa) && doZernio(publicacao) && !!publicacao.chave && publicacao.chave !== agora;
}
