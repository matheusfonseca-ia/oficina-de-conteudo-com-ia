// Runs inside the page of slides, in the browser: applies the size adjustments and measures every text and the image.
// Each slide goes out as one console line ("OFC-MEDIDA {json}"), which `hyperframes check` hands back.
(() => {
  const LARGURA = 1080;
  for (const el of document.querySelectorAll('[data-tamanho]')) el.style.setProperty('font-size', parseFloat(getComputedStyle(el).fontSize) * Number(el.dataset.tamanho) + 'px', 'important');

  // A Tweet: its image, or its pair, takes the height the text leaves, between the least and the most that `data-encaixe` says. The letters
  // never shrink. One image alone keeps its proportion, so it is never cropped. It runs right away and again with the fonts loaded.
  const alturaLivre = quadro => { const { paddingTop, paddingBottom } = getComputedStyle(quadro); return quadro.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom); };
  function encaixar() {
    for (const el of document.querySelectorAll('[data-encaixe]')) {
      const tudo = el.parentElement, quadro = tudo.parentElement, [menos, mais] = el.dataset.encaixe.split(' ').map(Number), proporcao = Number(el.dataset.proporcao); el.style.height = '0';
      const altura = Math.min(mais, Math.max(menos, alturaLivre(quadro) - tudo.offsetHeight)), largura = proporcao ? Math.min(tudo.clientWidth, altura * proporcao) : tudo.clientWidth;
      el.style.width = largura + 'px'; el.style.height = (proporcao ? largura / proporcao : altura) + 'px';
    }
  }
  encaixar();

  const tela = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  // Any way CSS writes a colour → [r, g, b, opacity]. null when it is not a plain colour (a gradient inside a drawing).
  function corDe(css, opacidade) {
    if (!CSS.supports('color', css)) return null;
    tela.clearRect(0, 0, 1, 1); tela.fillStyle = css; tela.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = tela.getImageData(0, 0, 1, 1).data;
    return [r, g, b, +((a / 255) * opacidade).toFixed(3)];
  }
  const acima = (el, folha) => { const l = []; for (let p = el; p && p !== folha.parentElement; p = p.parentElement) l.push(p); return l; };
  // How much the boxes around it (and itself) stretch each side.
  function esticao(el, folha) {
    const m = acima(el, folha).reduce((t, p) => { const { transform } = getComputedStyle(p); return transform === 'none' ? t : new DOMMatrix(transform).multiply(t); }, new DOMMatrix());
    return [Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)];
  }
  const arredondar = n => Math.round(n * 10) / 10;

  function medir(folha, slide) {
    const base = folha.getBoundingClientRect(), k = base.width / LARGURA;
    const daFolha = r => [(r.left - base.left) / k, (r.top - base.top) / k, r.width / k, r.height / k];
    // What is left of the slide for this element, after every box around it that hides what goes past it.
    function areaVisivel(el) {
      let [x1, y1, x2, y2] = [0, 0, base.width / k, base.height / k];
      for (const p of acima(el, folha)) {
        const { overflowX, overflowY } = getComputedStyle(p); if (overflowX === 'visible' && overflowY === 'visible') continue;
        const [x, y, w, h] = daFolha(p.getBoundingClientRect());
        if (overflowX !== 'visible') { x1 = Math.max(x1, x); x2 = Math.min(x2, x + w); }
        if (overflowY !== 'visible') { y1 = Math.max(y1, y); y2 = Math.min(y2, y + h); }
      }
      return [x1, y1, x2, y2];
    }
    // A word that did not fit its line and went on in the next one, without a hyphen ("Acompanhame / nto").
    function palavraPartida(el) {
      if (el instanceof SVGElement || getComputedStyle(el).hyphens === 'auto') return null;
      const nos = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), faixa = document.createRange();
      while (nos.nextNode()) for (const p of nos.currentNode.data.matchAll(/[\p{L}\p{N}]{2,}/gu)) {
        faixa.setStart(nos.currentNode, p.index); faixa.setEnd(nos.currentNode, p.index + p[0].length);
        const r = [...faixa.getClientRects()].filter(x => x.width > 0.5); if (r.some(x => x.top >= r[0].bottom - r[0].height / 2)) return p[0].slice(0, 40);
      }
      return null;
    }
    function texto(el, campo, indice) {
      const estilo = getComputedStyle(el), noDesenho = el instanceof SVGElement, m = noDesenho ? el.getScreenCTM() : null;
      const px = parseFloat(estilo.fontSize) * (m ? Math.hypot(m.c, m.d) / k : esticao(el, folha)[1]), faixa = document.createRange(), pedacos = [], nos = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (nos.nextNode()) if (nos.currentNode.data.trim()) { faixa.selectNodeContents(nos.currentNode); pedacos.push(...faixa.getClientRects()); } // the letters, never the boxes around them
      const [x1, y1, x2, y2] = areaVisivel(el);
      // The browser's box of a line has room above and below the letters: keep the height of the letters.
      const linhas = pedacos.map(daFolha).filter(([, , w, h]) => w > 0.5 && h > 0.5).map(([x, y, w, h]) => { const alto = Math.min(h, px); return [x, y + (h - alto) / 2, w, alto].map(arredondar); });
      const opacidade = acima(el, folha).reduce((o, p) => o * Number(getComputedStyle(p).opacity), 1);
      return { campo, indice, px: arredondar(px), cor: corDe(noDesenho ? estilo.fill : estilo.color, opacidade * (noDesenho ? Number(estilo.fillOpacity) : 1)), linhas, partida: palavraPartida(el),
        cortado: linhas.some(([x, y, w, h]) => x < x1 - 2 || y < y1 - 2 || x + w > x2 + 2 || y + h > y2 + 2) };
    }
    const textos = [];
    for (const el of folha.querySelectorAll('[data-campo], [data-fixo]')) {
      if (el.dataset.fixo === 'logo') continue;
      const item = el.closest('[data-item]'), lista = item?.closest('[data-lista]');
      textos.push(texto(el, el.dataset.fixo || (lista ? lista.dataset.lista : el.dataset.campo), item ? [...item.parentElement.children].indexOf(item) : null));
    }
    [...folha.querySelectorAll('[data-visual] svg text')].forEach((el, i) => textos.push(texto(el, 'desenho', i)));

    const [visual = null, segunda = null] = [...folha.querySelectorAll('[data-visual]')].map(lugar => {
      const imagem = lugar.querySelector('img'), [sx, sy] = esticao(lugar, folha), caixa = [lugar.clientWidth * sx, lugar.clientHeight * sy], zoom = Number(imagem?.dataset.zoom || 1);
      const natural = imagem ? [imagem.naturalWidth, imagem.naturalHeight] : null;
      return { de: imagem ? 'imagem' : 'desenho', caixa: caixa.map(arredondar), natural, escala: natural ? +(Math.max(caixa[0] / natural[0], caixa[1] / natural[1]) * zoom).toFixed(3) : 1, esticado: Math.abs(sx / sy - 1) > 0.02 };
    });
    // How much of a Tweet went past the margins (a style has no margins of its own to compare with).
    const tweet = folha.querySelector('.quadro.tweet'), sobra = folha.dataset.tipo === 'tweet' ? tweet.firstElementChild.offsetHeight - alturaLivre(tweet) : 0;
    return { slide, tipo: folha.dataset.tipo, textos: textos.filter(t => t.linhas.length), visual, segunda, sobra };
  }

  const fontes = Promise.all(['FonteTitulo', 'FonteTexto'].map(f => document.fonts.load(`40px ${f}`)));
  const imagens = Promise.all([...document.images].map(i => i.decode().catch(() => {})));
  fontes.then(encaixar);
  Promise.all([fontes, imagens]).then(() => document.fonts.ready).then(() => {
    for (const folha of document.querySelectorAll('[data-slide]')) console.error('OFC-MEDIDA ' + JSON.stringify(medir(folha, Number(folha.dataset.slide))));
  });
})();
