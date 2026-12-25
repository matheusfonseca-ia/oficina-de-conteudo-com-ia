// A carousel style that starts from a carousel the student admires: the prints they send, how many are missing, which ones did not get in and
// the links of their own profile, to go there and take them. The server keeps each print as it arrives, so a style left halfway is all
// there later; what was refused in the last sending is only on this screen.
import { MAX_PRINTS, MIN_PRINTS } from '../lib/carrossel.mjs';
import { api } from './api.js';
import { botaoDeArquivo, campoDeArquivo, receberSoltos } from './arquivo.js';
import { camadaDeCima } from './camadas.js';
import { comBarra, leitura, voltar } from './cartoes.js';
import { avisar, comeco, esc, plural, tambemGuarda, urlSegura } from './util.js';

export const NAO_ENXERGA = 'O agente que você usa não enxerga imagens.', NOME = 'De um carrossel que admiro';
const CHEIO = `sem lugar, porque o máximo são ${MAX_PRINTS} prints.`, CAIU = 'Não consegui enviar. Mande de novo.', E_VIDEO = 'Isso é um vídeo. Aqui entram só os prints; a gravação vai em Mandar gravação.';
const ehVideo = f => /^video\//.test(f.type) || /\.(mp4|mov|mkv|webm|m4v)$/i.test(f.name);
export const juntando = e => e?.rascunho?.estado === 'juntando';
// The one to go on with: of several left halfway, the one with more prints.
export const oComecado = l => l.filter(juntando).sort((a, b) => b.prints.length - a.prints.length)[0] || null;
const quantosFaltam = e => Math.max(0, MIN_PRINTS - e.prints.length), falta = n => (n === 1 ? 'falta 1' : `faltam ${n}`);
export const situacaoDosPrints = e => (!e.prints.length ? 'Faltam os prints' : `${plural(e.prints.length, 'print', 'prints')}${quantosFaltam(e) ? `, ${falta(quantosFaltam(e))}` : ''}`);
const endereco = (e, p) => `/api/estilos-de-carrossel/${encodeURIComponent(e.id)}/prints/${p.n}?v=${p.em}`;
export const primeiroPrint = e => (e.prints?.length ? `<img src="${esc(endereco(e, e.prints[0]))}" alt="">` : '');

// What was refused, by reason: `lista` is [{ nome, motivo }]. Many names of the same reason are one line.
export function recusas(lista) {
  if (!lista?.length) return '';
  const por = new Map(); for (const { nome, motivo } of lista) por.set(motivo, [...(por.get(motivo) || []), comeco(nome, 60)]);
  return `<div class="erro fotos-recusadas" role="alert">${[...por].map(([motivo, nomes]) => `<div><b>${esc(nomes.slice(0, 4).join(', '))}${nomes.length > 4 ? ` e mais ${nomes.length - 4}` : ''}</b>: ${esc(motivo)}</div>`).join('')}</div>`;
}

// ---- sending ----
const envios = new Map(); // style → { fila, feitos, total, andando, recusados }: the last sending of each one
export const esquecerEnvio = id => envios.delete(id); // thrown away, or gone to the Edição: what was still going up stops there
let meu = null; // { s, estilo(id), aberto(), enxerga() }, from src/estilos-de-carrossel.js
// One at a time, in the order they were chosen. More of them in the middle go to the end of the line.
async function mandarPrints(arquivos, id) {
  let envio = envios.get(id); if (!arquivos.length || !juntando(meu.estilo(id))) return;
  if (envio?.andando) { envio.fila.push(...arquivos); envio.total += arquivos.length; return meu.s.desenhar(); }
  envios.set(id, envio = { fila: [...arquivos], feitos: 0, total: arquivos.length, andando: true, recusados: [] });
  while (envio.fila.length) {
    const arquivo = envio.fila.shift(), recusar = motivo => envio.recusados.push({ nome: arquivo.name, motivo }); meu.s.desenhar();
    if (ehVideo(arquivo)) recusar(E_VIDEO);
    else if (meu.estilo(id)?.prints.length >= MAX_PRINTS) recusar(CHEIO);
    else try { const { prints } = await api.uploadPrint(id, arquivo), e = meu.estilo(id); if (!prints) throw new TypeError('no answer'); if (e) e.prints = prints; }
    catch (e) { recusar(e instanceof TypeError || e.name === 'TimeoutError' ? CAIU : e.message); } // TypeError: the sending itself fell, in the browser's English (or the answer was cut)
    if (envios.get(id) !== envio) return;
    envio.feitos++;
  }
  envio.andando = false; meu.s.desenhar();
  if (envio.recusados.length && meu.aberto()?.id === id) meu.s.el.querySelector('.area-de-prints .fotos-recusadas')?.scrollIntoView({ block: 'nearest' }); // whoever is at the end of the prints sees it too
}

// ---- the screen ----
let referencias = []; // "Design de carrossel", from the profile
const lerReferencias = () => api.get('/api/cerebro').then(r => { referencias = (r.perfil?.referencias?.carrossel || []).filter(Boolean); }).catch(e => console.warn('perfil:', e.message));
const doPerfil = r => { const url = urlSegura(r), nome = esc(comeco(r.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, ''), 34)); return url ? `<a class="botao" href="${url}" target="_blank" rel="noopener noreferrer">${nome} ↗</a>` : `<span>${esc(r)}</span>`; };
// Whoever never took one. The file has to end up in a folder: the ways that only copy to the clipboard are of no use here.
const COMO = /Mac/i.test(navigator.platform) ? 'No Mac, aperte Shift + Command + 4 e marque o slide com o mouse. O print fica na Mesa.' : /Win/i.test(navigator.platform) ? 'No Windows, aperte a tecla do Windows + Print Screen. O print fica em Imagens, na pasta Capturas de Tela.' : '';
function aoLado() {
  const dele = referencias.length ? `<div class="ficha das-referencias"><h3>Do seu perfil</h3><div class="etapa">Abra uma das suas referências, tire os prints dos slides e volte aqui.</div>${referencias.map(doPerfil).join('')}</div>` : '';
  return `${dele}<div class="ficha"><h3>Como tirar um print</h3><div class="etapa">${COMO ? `${COMO} ` : ''}Print do celular também serve: passe pro computador e mande aqui.</div></div>`;
}
// The colours and the font that were chosen in "Sua marca" win over the ones of the prints.
const daMarca = m => { const o = [m.cores.length && 'as cores', m.fonte && 'a fonte'].filter(Boolean).join(' e '); return o ? ` ${o[0].toUpperCase()}${o.slice(1)} que você escolheu na sua marca entram no lugar das dele.` : ''; };
function area(e, envio) {
  const n = e.prints.length;
  const um = (p, i) => `<div class="print"><img src="${esc(endereco(e, p))}" alt="Print ${i + 1}" draggable="false"><i>${i + 1}</i><button data-tirar-print="${p.n}" aria-label="Tirar o print ${i + 1}" title="Tirar">×</button></div>`;
  const vagas = Array.from({ length: quantosFaltam(e) }, (_, i) => `<span class="vaga-de-print" data-arquivo="prints" aria-hidden="true">${n + i + 1}</span>`).join('');
  return `<div class="ficha area-de-prints" data-parte="prints">${recusas(envio?.recusados)}<div class="prints">${e.prints.map(um).join('')}${vagas}</div>${n < MAX_PRINTS ? '<div class="etapa">Dá pra escolher vários de uma vez, ou arrastar os prints pra cá.</div>' : ''}</div>`;
}
function recado(e, envio, enxerga) {
  const n = e.prints.length, cabe = MAX_PRINTS - n;
  if (envio?.andando) return envio.total > 1 ? `Enviando ${Math.min(envio.feitos + 1, envio.total)} de ${envio.total}…` : 'Enviando…';
  if (!enxerga) return NAO_ENXERGA;
  if (n < MIN_PRINTS) return MIN_PRINTS - n === 1 ? 'Falta 1 print pra criar.' : `Faltam ${MIN_PRINTS - n} prints pra criar.`;
  return `Já dá pra criar. ${cabe ? `Se quiser, mande mais ${cabe}.` : 'São 10 prints, o máximo.'}`;
}
export function htmlDosPrints(e, { marca, enxerga, dono, pasta }) {
  const envio = envios.get(e.id), enviando = !!envio?.andando, n = e.prints.length, pronto = enxerga && !enviando && !quantosFaltam(e);
  // The two things to do, always in view: the main one is to send while there are prints missing, and then to create.
  const mandar = n < MAX_PRINTS || enviando ? botaoDeArquivo('prints', enviando ? 'Enviando…' : n ? 'Mandar mais prints' : 'Mandar os prints', { classe: !enviando && quantosFaltam(e) ? 'forte' : '', ocupado: enviando }) : '';
  return comBarra(dono, `<div class="de-carrossel">${voltar(NOME, '', pasta)}<div class="etapa explica">Abra um carrossel que você admira, tire um print de cada slide e mande aqui, de ${MIN_PRINTS} a ${MAX_PRINTS}. A Edição desenha o seu estilo com esse jeito.</div>
    ${leitura(`${area(e, envio)}<div class="etapa explica">A Edição segue a organização, os tamanhos, as cores e o jeito dele, e nunca copia o logo, o @, as fotos, o rosto nem o texto.${daMarca(marca)}</div>`, aoLado())}
    <button class="link" data-carrossel="cancelar-prints">Cancelar este estilo</button></div>`,
  `<div><span role="status">${recado(e, envio, enxerga)}</span>${mandar}<button${pronto ? ' class="forte"' : ' disabled'} data-carrossel="desenhar">Criar meu estilo</button></div>`);
}

export function iniciarPrints(ligacao) {
  meu = ligacao;
  campoDeArquivo('prints', { aceita: 'image/*', varios: true, alvo: () => meu.aberto()?.id, sumiu: id => (juntando(meu.estilo(id)) ? null : 'Esse estilo não está mais esperando prints.'), enviar: mandarPrints });
  // Dropped anywhere while this screen is the one in front.
  // On the question of where to start from, and on a style already drawn, prints have nowhere to go yet: one notice says where.
  receberSoltos(() => {
    const { s } = meu, e = meu.aberto(); if (!s.aberta?.startsWith('carrossel:') || camadaDeCima()?.id !== 'sala' || !s.vendo(s.aberta)) return null;
    if (juntando(e)) return { texto: 'Solte os prints aqui', enviar: l => { mandarPrints(l, e.id); } };
    return { enviar: l => { if (l.some(f => !ehVideo(f))) avisar(meu.enxerga() ? `Escolha “${NOME}” e solte os prints lá.` : NAO_ENXERGA); return l.filter(ehVideo); } };
  });
  tambemGuarda(() => [...envios.values()].some(x => x.andando)); // a reload would leave behind what is still going up
  lerReferencias(); addEventListener('perfil-salvo', () => lerReferencias().then(meu.s.desenhar));
}
