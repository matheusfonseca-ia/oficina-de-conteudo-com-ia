// Stands in for the Máquina panel server: prints the URL, then exits with OFC_TEST_PAINEL_CODIGO (default 0).
// On exit 0 it writes the --saida file: OFC_TEST_PAINEL_ESCOLHAS (a JSON string) or, by default, {}.
const saida = process.argv[process.argv.indexOf('--saida') + 1];
if (!process.argv.includes('--sem-navegador')) { console.error('faltou --sem-navegador'); process.exit(9); }
console.log('PAINEL_ABERTO http://localhost:4517/');
setTimeout(async () => {
  const codigo = Number(process.env.OFC_TEST_PAINEL_CODIGO || 0);
  if (codigo === 0) { (await import('node:fs')).writeFileSync(saida, process.env.OFC_TEST_PAINEL_ESCOLHAS || '{}'); console.log('ESCOLHAS_SALVAS ' + saida); }
  process.exit(codigo);
}, Number(process.env.OFC_TEST_PAINEL_MS || 150));
