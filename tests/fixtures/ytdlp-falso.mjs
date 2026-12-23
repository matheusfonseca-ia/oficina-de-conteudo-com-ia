// Stands in for yt-dlp: OFC_TEST_YTDLP = ok | login | longo | erro | dns (only works through a proxy) | sem-internet. Never touches the network.
import fs from 'node:fs';
const args = process.argv.slice(2), saida = args[args.indexOf('-o') + 1].replace('%(ext)s', 'mp4'), link = args.at(-1);
if (args.at(-2) !== '--') { console.error('faltou o -- antes do link'); process.exit(9); }
if (process.env.OFC_TEST_LOG) fs.appendFileSync(process.env.OFC_TEST_LOG, JSON.stringify({ ytdlp: args }) + '\n');
const modo = process.env.OFC_TEST_YTDLP || 'ok';
if (modo === 'login') { console.error(`ERROR: [Instagram] ${link}: Requested content is not available, rate-limit reached or login required. Use --cookies`); process.exit(1); }
if (modo === 'longo') { console.log('[download] video does not pass filter (duration<=?900), skipping ..'); process.exit(0); }
if (modo === 'sem-internet' || (modo === 'dns' && !/^http:\/\/127\.0\.0\.1:\d+$/.test(args[args.indexOf('--proxy') + 1]))) { console.error('ERROR: [Instagram] abc: Unable to download webpage: Failed to perform, curl: (6) Could not resolve host: www.instagram.com (DNS server returned answer with no data)'); process.exit(1); }
if (modo === 'erro') { console.error('ERROR: Unsupported URL'); process.exit(1); }
if (process.env.OFC_TEST_MP4) fs.copyFileSync(process.env.OFC_TEST_MP4, saida); else fs.writeFileSync(saida, 'mp4');
