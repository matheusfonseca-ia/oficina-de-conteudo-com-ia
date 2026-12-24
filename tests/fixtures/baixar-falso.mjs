// Stands in for lib/baixar-imagem.mjs: writes a picture into the folder without going to the internet. The first letter of the host names it:
// https://a.example/1 → web-aaaaaaaaaaaa.png. `casos`: address → the code of a refusal, an Error, or what changes in the answer.
import fs from 'node:fs';
import path from 'node:path';
import { RecusaDeImagem } from '../../lib/baixar-imagem.mjs';
import { fazerPNG } from './png.mjs';

export function baixarFalso(casos = {}, medidas = { largura: 1600, altura: 2000 }) {
  const f = async ({ endereco, pasta, larguraMinima, signal }) => {
    signal?.throwIfAborted(); f.pedidos.push({ endereco, larguraMinima }); f.juntos = Math.max(f.juntos, ++f.agora);
    try {
      await new Promise(r => setTimeout(r, 2)); signal?.throwIfAborted();
      const caso = casos[endereco]; if (typeof caso === 'string') throw new RecusaDeImagem(caso); if (caso instanceof Error) throw caso;
      const r = { arquivo: `web-${new URL(endereco).hostname[0].repeat(12)}.png`, ...medidas, pagina: endereco, titulo: `Título de ${endereco}`, ...caso };
      fs.mkdirSync(pasta, { recursive: true }); fs.writeFileSync(path.join(pasta, r.arquivo), fazerPNG(8, 10, () => [90, 120, 40])); return r;
    } finally { f.agora--; }
  };
  return Object.assign(f, { pedidos: [], agora: 0, juntos: 0 });
}
