// What goes wrong when talking to the service that posts (Post for Me or Zernio), with the same codes for both, so whoever recovers a send has one logic.
// code: 'CHAVE' (the login was refused), 'SEM_CONEXAO' (no answer at all: offline, DNS, timeout), 'RECUSADO' (any other refusal), 'INCERTO' (something was
// asked and nobody knows what became of it: it says nothing of the connection), 'REDE' (one network has to be connected again; the login is fine) and
// 'COBRANCA' (the service wants a payment settled).
// status: the HTTP one. Below 500 it is a clear refusal: what was asked was not done. Without it, or from 500 on, it may have been.
// incerto: a change of date was sent, and nobody knows which one it has now. rede: which network, when it is known.
export class ErroDoServico extends Error {
  constructor(code, message, status) { super(message); this.name = 'ErroDoServico'; this.code = code; if (status) this.status = status; }
}
