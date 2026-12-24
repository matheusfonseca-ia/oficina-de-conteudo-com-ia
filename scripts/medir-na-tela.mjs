// What scripts/conferir-visibilidade.mjs runs inside the page: how big a text shows up, how much it stands out from what is really painted
// behind it, and where the keyboard is. The rules (and what stays out of them) are here, in one place. `olho` goes to the page as text:
// it cannot use anything from outside of it.
export function olho() {
  const LEITURA = 'dd, p, li, textarea, .folha, #leitura-texto', PLACA = '.badge, .pill'; // reading 14, cards and names 12, the rest 13
  const minimo = el => (el.closest(PLACA) ? 12 : el.closest(LEITURA) ? 14 : 13);
  const FIGURA = 'img, video, canvas:not(#scene), iframe, svg';

  // ---- colours ----
  const ler = t => { const m = t.match(/^(rgba?|color)\((?:srgb )?([^)]+)\)$/); if (!m) return null; const v = m[2].split(/[\s,/]+/).filter(Boolean).map(Number), k = m[1] === 'color' ? 255 : 1; return [v[0] * k, v[1] * k, v[2] * k, v[3] ?? 1]; };
  const sobre = (fundo, cor, alfa = cor[3]) => [0, 1, 2].map(i => fundo[i] + (cor[i] - fundo[i]) * alfa);
  const luz = c => { const [r, g, b] = c.map(x => { const v = x / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // What an element paints: a colour, the stops of a gradient or, for a picture and for the scene, anything between black and white.
  const QUALQUER = [[0, 0, 0, 1], [255, 255, 255, 1]];
  function camadasDe(el, pseudo) {
    if (!pseudo && el.id === 'scene') return [{ cores: QUALQUER, cena: true }];
    if (!pseudo && el.matches(FIGURA)) return [{ cores: QUALQUER, figura: true }];
    const s = getComputedStyle(el, pseudo), l = [], cor = ler(s.backgroundColor); if (cor?.[3]) l.push({ cores: [cor] });
    if (s.backgroundImage.includes('gradient')) l.push({ cores: s.backgroundImage.match(/(?:rgba?|color)\([^)]+\)/g).map(ler) }); else if (s.backgroundImage !== 'none') l.push({ cores: QUALQUER, figura: true });
    return l;
  }
  const opacos = el => { const l = []; for (let c = el; c; c = c.parentElement) if (+getComputedStyle(c).opacity < 1) l.unshift(c); return l; };
  // From the bottom up. An element with opacity fades with everything it holds: its group is painted whole and only then laid over what is under it.
  function compor(camadas, qual, fundo = [255, 255, 255], nivel = 0) {
    for (let i = 0; i < camadas.length;) {
      const grupo = camadas[i].grupos[nivel];
      if (!grupo) { const { cores } = camadas[i++]; fundo = sobre(fundo, cores.length < 2 ? cores[0] : [...cores].sort((a, b) => luz(a) - luz(b)).at(qual)); continue; }
      let fim = i; while (fim < camadas.length && camadas[fim].grupos[nivel] === grupo) fim++;
      fundo = sobre(fundo, compor(camadas.slice(i, fim), qual, fundo, nivel + 1), +getComputedStyle(grupo).opacity); i = fim;
    }
    return fundo;
  }
  // Where a text can really be seen: the start, the middle and the end of its first and of its last line. The boxes that scroll bring it into
  // view first. Empty: a box of its own cuts all of it, and then only its parents are known.
  function pontosDe(el, onde) {
    const procurar = () => { const l = onde(); return [...new Set([l[0], l.at(-1)])].filter(Boolean).flatMap(r => [Math.min(r.width / 2, 8), r.width / 2, r.width - Math.min(r.width / 2, 8)].map(x => [r.left + x, r.top + r.height / 2])).filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && document.elementsFromPoint(x, y).includes(el)); };
    const ja = procurar(); if (ja.length) return ja; el.scrollIntoView({ block: 'center', inline: 'nearest' }); return procurar();
  }
  // Everything under a point of `el`, from the bottom up: who is behind without being its parent counts too.
  function atras(el, x, y) {
    const pilha = document.elementsFromPoint(x, y), i = pilha.indexOf(el), donos = []; for (let c = el; c; c = c.parentElement) donos.push(c);
    return (i < 0 ? donos : pilha.slice(i)).reverse().flatMap(c => camadasDe(c).map(k => ({ ...k, grupos: opacos(c) })));
  }
  // The worst case: over the darkest and over the lightest that can be there. `figura`: straight over a picture, nothing in between.
  function destaque(el, cor, camadas) {
    let figura = false; for (const c of camadas) figura = c.figura || (figura && c.cores.every(k => !k[3]));
    const texto = { cores: [cor], grupos: opacos(el) };
    return { figura, valor: Math.min(...[0, -1].map(q => contraste(compor([...camadas, texto], q), compor(camadas, q)))) };
  }

  // ---- texts ----
  const nome = el => { const um = c => (c.id ? `#${c.id}` : c.tagName.toLowerCase() + [...c.classList].slice(0, 2).map(k => `.${k}`).join('')), l = []; for (let c = el; c && c !== document.body && l.length < 4; c = c.parentElement) { l.unshift(um(c)); if (c.id) break; } return l.join(' > '); };
  function escala(el) { let k = 1; for (let c = el; c; c = c.parentElement) { const s = getComputedStyle(c); if (s.transform !== 'none') { const m = new DOMMatrix(s.transform); k *= Math.min(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)); } if (s.scale !== 'none') k *= parseFloat(s.scale); if (s.zoom) k *= +s.zoom; } return k; }
  const visivel = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }), desligado = el => !!el.closest(':disabled, [aria-disabled="true"]') || !!el.closest('label')?.querySelector(':disabled');
  const linhas = no => { const r = document.createRange(); r.selectNodeContents(no); return [...r.getClientRects()].filter(c => c.width > 1 && c.height > 1); };
  function* textos(raiz) {
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const no = w.currentNode, el = no.parentElement; if (no.data.trim() && !el.matches('script, style, textarea, option') && visivel(el) && Math.min(el.offsetWidth || 9, el.offsetHeight || 9) > 1 && linhas(no).length) yield { el, texto: no.data.trim(), onde: () => linhas(no) }; }
    for (const el of raiz.querySelectorAll('input:not([type=radio], [type=checkbox], [type=color], [type=file], [type=range]), textarea, select')) if (visivel(el)) {
      const cheio = el.value; if (cheio || el.placeholder) yield { el, texto: cheio || el.placeholder, pseudo: cheio ? null : '::placeholder', onde: () => [el.getBoundingClientRect()] };
    }
    for (const el of raiz.querySelectorAll('*')) for (const pseudo of ['::before', '::after']) { const c = getComputedStyle(el, pseudo).content; if (/^".*\S.*"$/.test(c) && c !== '"\u00a0"' && visivel(el)) yield { el, texto: c.slice(1, -1), pseudo, onde: () => [el.getBoundingClientRect()] }; }
  }
  // Everything still, each animation where it fades the most; the mouse and the clicks that go through count as what is painted.
  function parar() {
    const s = document.createElement('style'); s.textContent = '* { pointer-events: auto !important; transition: none !important; }'; document.head.append(s);
    for (const a of document.getAnimations()) { const t = a.effect.getComputedTiming(); if (t.iterations === Infinity) { a.pause(); a.currentTime = t.delay + t.duration * 0.9999; } else a.finish(); }
    return () => { s.remove(); for (const a of document.getAnimations()) if (a.playState === 'paused') a.play(); };
  }
  // → { quantos, ruins: [{ onde, texto, regra, medida, pede }] }
  function medir(raizes) {
    const soltar = parar(), ruins = new Map(), falha = (el, texto, regra, medida, pede) => { const onde = nome(el), k = `${regra} ${onde} ${medida}`; if (!ruins.has(k)) ruins.set(k, { onde, texto: texto.replace(/\s+/g, ' ').slice(0, 50), regra, medida, pede }); };
    let quantos = 0, sobreFigura = 0, soPais = 0;
    for (const raiz of raizes.flatMap(r => [...document.querySelectorAll(r)])) for (const { el, texto, pseudo, onde } of textos(raiz)) {
      quantos++; const s = getComputedStyle(el, pseudo), letra = +(parseFloat(s.fontSize) * escala(el)).toFixed(2), pede = minimo(el);
      if (letra < pede - 0.01) falha(el, texto, 'letra', `${letra} px`, `${pede} px`);
      if (desligado(el)) continue;
      const pontos = pontosDe(el, onde), cor = ler(s.webkitTextFillColor || s.color), l = (pontos.length ? pontos : [[-1, -1]]).map(([x, y]) => destaque(el, cor, atras(el, x, y))), contam = l.filter(d => !d.figura), valor = Math.min(...contam.map(d => d.valor));
      if (!pontos.length) soPais++; if (!contam.length) sobreFigura++; else if (valor < 4.5) falha(el, texto, 'contraste', (Math.floor(valor * 100) / 100).toFixed(2), '4.5');
    }
    soltar(); return { quantos, sobreFigura, soPais, ruins: [...ruins.values()] };
  }
  // The cards, the names, the button of the boss and the balloon: two on the same place (px of the smaller overlap).
  function batem(seletor) {
    const l = [...document.querySelectorAll(seletor)].filter(visivel).map(el => ({ el, r: el.getBoundingClientRect() })), n = [];
    l.forEach((a, i) => l.slice(i + 1).forEach(b => { const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top); if (w > 1 && h > 1) n.push(`${a.el.innerText.split('\n')[0]} e ${b.el.innerText.split('\n')[0]}: ${Math.round(Math.min(w, h))} px`); })); return n;
  }

  // ---- the keyboard ----
  // Where Tab has to stop: one stop for a group of radios.
  const paradas = raiz => [...raiz.querySelectorAll('a[href], button, input, textarea, select, summary, video[controls], iframe, [tabindex]')].filter(c => !c.disabled && c.getAttribute('tabindex') !== '-1' && c.checkVisibility({ visibilityProperty: true })
    && !(c.type === 'radio' && c !== ([...raiz.querySelectorAll(`input[name="${c.name}"]`)].find(x => x.checked) || raiz.querySelector(`input[name="${c.name}"]`))));
  const marcas = el => [el, el.closest('label'), el.querySelector('.capa')].filter(Boolean).map(c => { const s = getComputedStyle(c); return [s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 ? s.outlineColor : null, s.borderTopWidth !== '0px' ? s.borderTopColor : null, ...(s.boxShadow.match(/(?:rgba?|color)\([^)]+\)/g) || [])]; });
  // Shows where it is: something new around it, that stands out 3 to 1 from what is there, and nothing over it.
  function comoAparece(el) {
    const r = el.getBoundingClientRect(), alvo = el.closest('label') || el, a = alvo.getBoundingClientRect(), com = marcas(el);
    el.blur(); const sem = marcas(el); el.focus({ preventScroll: true });
    const camadas = atras(alvo.parentElement, a.left + a.width / 2, a.top + 1), fundo = compor(camadas, 0);
    const novas = com.flatMap((l, i) => l.filter((c, j) => c && c !== sem[i][j])).map(ler).map(c => contraste(sobre(fundo, c), fundo)), forca = Math.max(0, ...novas);
    const pontos = [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.2], [0.5, 0.8]].map(([x, y]) => [a.left + a.width * x, a.top + a.height * y]), vistos = pontos.filter(([x, y]) => { const c = document.elementFromPoint(x, y); return c && (alvo.contains(c) || el.contains(c)); }).length;
    return { forca: +forca.toFixed(2), vistos, tamanho: `${Math.round(r.width)}x${Math.round(r.height)}` };
  }
  // Follows the Tab inside `raiz`: who got the focus, how it shows and if it ever left.
  let volta = null;
  // A reading of the state may draw one of them again, with another count or another name, or take it away: then there was nowhere to stop.
  // For the message of a button that is covered: what is over it and how far its column is scrolled, then and a moment later.
  const quemCobre = el => { const r = el.getBoundingClientRect(), c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), rola = el.closest('.rolagem, .lado-detalhe, .lado-lista, #painel'), q = rola?.getBoundingClientRect(); return `por cima: ${c ? nome(c) : 'nada, fora da tela'}; botão de ${Math.round(r.top)} a ${Math.round(r.bottom)}, coluna de ${Math.round(q?.top)} a ${Math.round(q?.bottom)}, rolada ${Math.round(rola?.scrollTop)} de ${rola?.scrollHeight}${el.isConnected ? '' : ', já redesenhado'}`; };
  const semNumero = c => c.textContent.replace(/\d+/g, ''), igual = (c, el) => c === el || (!c.isConnected && c.tagName === el.tagName && JSON.stringify(c.dataset) === JSON.stringify(el.dataset) && (Object.keys(c.dataset).length > 0 || semNumero(c) === semNumero(el)));
  const aindaLa = c => [...volta.raiz.querySelectorAll(c.tagName)].some(x => igual(c, x) && !x.disabled && x.checkVisibility({ visibilityProperty: true }));
  addEventListener('keyup', e => { if (!volta || e.key !== 'Tab') return; const el = document.activeElement, i = volta.lista.findIndex(c => igual(c, el));
    if (!volta.raiz.contains(el)) volta.fora.push(el === document.body ? 'body' : nome(el)); else if (i >= 0 && !volta.vistos.has(i)) { volta.vistos.add(i); const antes = quemCobre(el), c = comoAparece(el), l = volta.apagados; if (c.vistos < 3) { const n = l.length; setTimeout(() => { l[n] += `\n      ${antes}\n      400 ms depois: ${quemCobre(el)}`; }, 400); } if (c.forca < 3 || c.vistos < 3) l.push(`${nome(el)} “${(el.innerText || el.ariaLabel || el.placeholder || '').slice(0, 30)}” (${c.forca < 3 ? `destaque ${c.forca}, pede 3` : `coberto: ${c.vistos} de 5 pontos à vista`})`); } }, true);
  const seguir = s => { const raiz = document.querySelector(s); volta = { raiz, lista: paradas(raiz), vistos: new Set(), fora: [], apagados: [], comeco: raiz.contains(document.activeElement) }; return volta.lista.length; };
  const perdidos = () => volta.lista.filter((c, i) => !volta.vistos.has(i) && aindaLa(c)), faltam = () => perdidos().length;
  const chegou = async () => { const v = volta, sem = perdidos(); volta = null; if (v.apagados.some(x => x.includes('coberto'))) await new Promise(k => setTimeout(k, 450)); return { total: v.lista.length, comeco: v.comeco, fora: [...new Set(v.fora)], apagados: v.apagados, perdidos: sem.map(c => `${nome(c)} “${(c.innerText || c.ariaLabel || c.placeholder || '').slice(0, 30)}”`) }; };
  // After something changed by itself: did the focus end on the button that says the same but belongs to something else? One Enter there would
  // do it to the wrong one. `guardar()` while it is on the right one.
  let antes = null;
  const deQuem = c => { const d = c.closest('[data-id], [data-servico]'); return d ? d.dataset.id || d.dataset.servico : null; }, oQueDiz = c => `${c.tagName} ${(c.innerText || c.ariaLabel || c.placeholder || '').trim()}`;
  const guardar = () => { const el = document.activeElement; antes = { diz: oQueDiz(el), dono: deQuem(el), gemeos: [...document.querySelectorAll(el.tagName)].filter(c => c !== el && oQueDiz(c) === oQueDiz(el)) }; return `${antes.diz} (${antes.dono})`; };
  // → null when it is fine; otherwise, whose button it is.
  const noGemeo = () => { const el = document.activeElement; return antes.gemeos.includes(el) || (oQueDiz(el) === antes.diz && deQuem(el) !== antes.dono) ? `${oQueDiz(el)} (${deQuem(el)})` : null; };
  window.__olho = { guardar, noGemeo, medir, batem, seguir, faltam, chegou };
}
