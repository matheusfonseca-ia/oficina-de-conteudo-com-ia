// The small drawings of the page: one path each, 24 by 24, only lines. The same ones go on the scene (src/pacote.js draws them on a canvas).
export const ICONES = {
  Vídeo: 'M4 7h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM15 11l6-3v8l-6-3z',
  Carrossel: 'M8 5h8a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 8v8M21 8v8',
  pesquisa: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
  roteiro: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  edicao: 'M5 4h14v16H5zM9 4v16M15 4v16M5 9h4M5 15h4M15 9h4M15 15h4',
  postagem: 'M21 3L10 14M21 3l-7 18-4-7-7-4z',
  analise: 'M5 20v-7M12 20V4M19 20v-11',
  chefe: 'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z',
};
export const icone = nome => `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONES[nome]}"/></svg>`;
