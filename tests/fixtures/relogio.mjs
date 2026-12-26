// A clock that a test moves: OFC_TEST_RELOGIO is a file with how many ms it is ahead. Import it before anything else.
import fs from 'node:fs';
const arquivo = process.env.OFC_TEST_RELOGIO, mais = () => { try { return Number(fs.readFileSync(arquivo, 'utf8')) || 0; } catch { return 0; } }, data = Date.now, passou = performance.now.bind(performance);
if (arquivo) { Date.now = () => data() + mais(); Object.defineProperty(performance, 'now', { value: () => passou() + mais() }); }
