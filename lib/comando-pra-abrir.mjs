// The command that opens the program of the student's computer (ajudante.mjs), from any folder, ready to paste in a Terminal that has just been opened. Pure: the
// program says it, and so does the page, from the folder that the computer tells. That folder came from outside, and she is going to paste this: whatever it
// is, it stays a name between quotes, or is left out.
export const DA_PASTA = 'node --disable-warning=ExperimentalWarning ajudante.mjs'; // works from the folder of the Oficina
export function comandoPraAbrir(pasta, windows) {
  // cmd and PowerShell read $, ` and % even between double quotes, and there is no quote that serves the two.
  if (typeof pasta !== 'string' || !pasta || /[\x00-\x1f\x7f-\x9f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(pasta) || (windows && /["$`%]/.test(pasta))) return DA_PASTA;
  const arquivo = windows ? `${pasta.replace(/[\\/]+$/, '')}\\ajudante.mjs` : `${pasta.replace(/\/+$/, '')}/ajudante.mjs`;
  return DA_PASTA.replace('ajudante.mjs', () => (windows ? `"${arquivo}"` : `'${arquivo.replaceAll("'", "'\\''")}'`));
}
