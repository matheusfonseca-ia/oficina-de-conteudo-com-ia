// What the engine runs, in its folder, to look at the style it is drawing: node ver-estilo.mjs
// Reads edit/estilo, writes the pictures in edit/olhar and says in plain words what was refused and what is wrong. Changes nothing else.
import fs from 'node:fs';
import path from 'node:path';
import { lerEstilo } from './pagina-de-slides.mjs';
import { renderizar } from './render-slides.mjs';
import { fazerExemplos, imagemDificil, testarEstilo } from './testar-estilo.mjs';

const edit = path.resolve('edit'), olhar = path.join(edit, 'olhar'), trabalho = path.join(edit, '.olhar');
const { estilo, recusados } = lerEstilo(path.join(edit, 'estilo'));
fs.rmSync(olhar, { recursive: true, force: true }); fs.mkdirSync(olhar, { recursive: true });
if (recusados.length) { console.log(`RECUSADO (corrija antes de olhar):\n${recusados.map(r => `- ${r}`).join('\n')}`); process.exit(1); }
try {
  const pastaImagens = path.join(trabalho, 'imagens'), imagem = imagemDificil(pastaImagens);
  const prontos = await fazerExemplos({ estilo, pastaSaida: trabalho, pastaImagens, imagem, fixos: { arroba: '@perfil', logo: null }, renderizar });
  for (const [tipo, arq] of Object.entries(prontos)) fs.copyFileSync(arq, path.join(olhar, `${tipo}.png`));
  const defeitos = Object.entries(await testarEstilo({ estilo, pastaSaida: trabalho, renderizar }));
  console.log(`Olhe as imagens em edit/olhar (${Object.keys(prontos).join(', ')}). A foto quadriculada é de teste: a pessoa vai usar fotos de verdade.`);
  console.log(defeitos.length ? `DEFEITOS:\n${defeitos.flatMap(([tipo, l]) => l.map(d => `- ${tipo} (${d.caso}): ${d.motivo}`)).join('\n')}` : 'Nenhum defeito medido.');
} finally { fs.rmSync(trabalho, { recursive: true, force: true }); }
