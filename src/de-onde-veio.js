// What a carousel says and where it came from: the story, its facts and the pages of the images, the task it gives to whoever reads and the
// warnings that are still open. The words and the addresses come from the internet: esc() and urlSegura() on all of them.
import { comeco, esc, plural, urlSegura } from './util.js';

const siteDe = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const link = (u, texto) => { const h = urlSegura(u); return h ? `<a href="${h}" target="_blank" rel="noopener noreferrer">${esc(texto)}</a>` : ''; };
const daPagina = f => link(f.link, comeco(f.pagina) || siteDe(f.link));
// → [{ quais: [1, 3], pagina, titulo }]: the images of the internet that the slides show now, each one once.
function imagensUsadas(d) {
  const usadas = new Map();
  d.slides.forEach((x, i) => { for (const ref of [x.foto, x.segunda?.foto]) if (d.daWeb?.[ref] && urlSegura(d.daWeb[ref].pagina)) usadas.set(ref, [...(usadas.get(ref) || []), i + 1]); });
  return [...usadas].map(([ref, quais]) => ({ ...d.daWeb[ref], quais }));
}
export function deOndeVeio(d, aberto) {
  const fatos = d.fatos || [], imagens = imagensUsadas(d); if (!d.historia && !fatos.length && !imagens.length) return '';
  const conta = [fatos.length && plural(fatos.length, 'fato', 'fatos'), imagens.length && plural(imagens.length, 'imagem', 'imagens')].filter(Boolean).join(' e ');
  return `<details class="ficha dobra" data-dobra="veio"${aberto ? ' open' : ''}><summary><b>De onde veio</b>${conta ? ` <span>${conta}</span>` : ''}</summary>${d.historia ? `<p class="a-historia">${esc(d.historia)}</p>` : ''}
    ${fatos.length ? `<ul class="fontes-da-historia">${fatos.map(f => `<li>${esc(f.fato)} ${daPagina(f)}</li>`).join('')}</ul>` : ''}
    ${imagens.length ? `<div class="titulo-campo">Imagens da internet</div><ul class="fontes-da-historia">${imagens.map(i => `<li>${i.quais.length > 1 ? 'Slides' : 'Slide'} ${i.quais.join(' e ')}: ${link(i.pagina, comeco(i.titulo) || siteDe(i.pagina))} <small>${esc(siteDe(i.pagina))}</small></li>`).join('')}</ul>` : ''}</details>`;
}

// ---- the task: only in a story that the Oficina looked for. In a pasted text, or a video, it is the owner who said it. ----
export const tarefaDe = d => (d.podeContarOutra && d.tarefa?.frase && d.slides.some(x => x.id === d.tarefa.slide) ? d.tarefa : null);
// The server does not say which of the pages is behind the task, so these are all of them, one link for each site.
function paginas(d) {
  const por = new Map(); for (const f of d.fatos || []) { const nome = comeco(f.pagina) || siteDe(f.link); if (urlSegura(f.link) && !por.has(nome)) por.set(nome, link(f.link, nome)); }
  const l = [...por.values()]; return l.length ? `<div class="paginas-lidas">Páginas que a Oficina leu: ${l.slice(0, 4).join(', ')}${l.length > 4 ? ' e outras, em De onde veio' : ''}.</div>` : '';
}
export const daTarefa = d => `<div class="da-tarefa">Você é quem entende do assunto. Confira se é isso mesmo que você recomenda:<blockquote>${esc(tarefaDe(d).frase)}</blockquote>${paginas(d)}</div>`;

// The story is about somebody real, and who posts it is the one to answer for it. `gente`: { nome, ano }, either of them may be null.
const daGente = ({ nome, ano }) => `<p>A história é de gente de verdade${nome ? `: ${esc(comeco(nome))}` : ''}${ano ? `, contada em ${esc(ano)}` : ''}. Abra a página antes de postar.</p>`;

// ---- the warnings ----
// In a Tweet there is one text, so its warnings do not have to say which field they are about.
export const motivoDe = (d, a) => (d.visual !== 'tweet' ? a.motivo : a.codigo === 'falta-texto' ? 'Este slide está sem texto.' : a.codigo === 'limite' ? a.motivo.replace(/^Texto: /, 'O texto ') : a.motivo);
// The messages of the Oficina, one by one, without what he already solved: the first slide has an image now. (The sentence is CAPA_SEM_IMAGEM, in lib/arte-do-tweet.mjs.)
export const recadosDeAgora = d => (d.recado || '').replace(d.slides[0]?.temFoto ? /O primeiro slide ficou sem imagem[^.]*\.(?: Você pode pôr uma foto sua antes de aprovar\.)?/ : '', '').split('\n').map(r => r.replace(/ {2,}/g, ' ').trim()).filter(Boolean);
export const comAviso = d => d.slides.flatMap((x, i) => (x.avisos.length ? [{ id: x.id, n: i + 1, motivos: x.avisos.map(a => motivoDe(d, a)) }] : []));
export const listaDeAvisos = d => { const l = comAviso(d); return l.length ? `<div class="conferir-antes"><span>${l.length === 1 ? 'Um slide pede a sua conferência:' : `${l.length} slides pedem a sua conferência:`}</span>${l.map(x => `<button data-slide="${esc(x.id)}" data-foco="aviso-${esc(x.id)}">Slide ${x.n}</button>`).join('')}</div>` : ''; };
// What has to be seen before a Tweet goes out: '' = nothing, and approving is one click. `recados`: what the Oficina said and nobody said to have read.
export function antesDeAprovar(d, recados) {
  const l = comAviso(d), tarefa = tarefaDe(d), gente = d.podeContarOutra ? d.gente : null;
  return [l.length && `<h3>${l.length === 1 ? 'Um slide tem aviso' : `${l.length} slides têm aviso`}</h3><ul class="avisos-abertos">${l.map(x => `<li><button type="button" data-ir-pro-slide="${esc(x.id)}">Slide ${x.n}</button><div>${x.motivos.map(m => `<p>${esc(m)}</p>`).join('')}</div></li>`).join('')}</ul>`,
    recados.length && `<h3>A Oficina avisou</h3><ul class="recados">${recados.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`,
    tarefa && `<h3>No slide ${d.slides.findIndex(x => x.id === tarefa.slide) + 1}, o seu post manda a pessoa fazer isto</h3><blockquote>${esc(tarefa.frase)}</blockquote><p><b>Você recomendaria isso a um cliente seu? Pode fazer mal a alguém?</b></p>`,
    gente && `${tarefa ? '' : '<h3>De quem é a história</h3>'}${daGente(gente)}`, (tarefa || gente) && paginas(d)].filter(Boolean).join('');
}
