// The real server, in a process of its own, with the fake panel. PORT, OFC_DATA and the rest: the ones of config.mjs.
import './relogio.mjs';
import path from 'node:path';
const { criarServidor } = await import('../../serve.mjs'), app = criarServidor({ checagem: () => ({ ok: true, mensagem: null, itens: [] }), painelScript: path.join(import.meta.dirname, 'painel-falso.mjs'), relogio: false });
app.server.listen(Number(process.env.PORT), '127.0.0.1', () => { app.iniciar(); console.log('NO AR'); });
