// The owner's profile: the choices of the onboarding, its rules and the text the rooms read.
// Pure (no node:* imports): the page bundles it too, so a screen checks the same rules the server does.
export const PERSONALIDADES = {
  direto: { nome: 'Direto e provocador', descricao: 'Vai reto ao ponto, dá opinião e cutuca quem assiste.' },
  didatico: { nome: 'Didático e calmo', descricao: 'Explica passo a passo, sem pressa, com exemplo simples.' },
  divertido: { nome: 'Divertido e próximo', descricao: 'Conversa como amigo, faz graça e conta história.' },
};
export const REFERENCIAS = {
  formatos: { nome: 'Formatos de conteúdo', dica: 'Tipos de vídeo que você gosta. Ex.: lista rápida, react, tutorial de tela', exemplo: 'Link ou nome' },
  pessoas: { nome: 'Pessoas', dica: 'Quem você admira. A Pesquisa olha primeiro pra elas.', exemplo: '@perfil ou link' },
  edicao: { nome: 'Edição de vídeo', dica: 'Vídeos com a edição que você gosta.', exemplo: 'Link ou @perfil' },
  estatico: { nome: 'Design estático', dica: 'Posts de uma imagem só. Ajuda nos títulos da capa.', exemplo: 'Link ou @perfil' },
  carrossel: { nome: 'Design de carrossel', dica: 'Carrosséis que você salvaria.', exemplo: 'Link ou @perfil' },
};
export const MAX_REFERENCIAS = 3;
export const MAX_PASTAS = 8;

export const VERSAO_PERFIL = 2;
// `campo`: which answer is wrong, so the onboarding knows which screen to stay on. validarPerfil checks in the order of the screens.
class ErroDoPerfil extends Error { constructor(campo, mensagem) { super(mensagem); this.campo = campo; } }
const LIMITE = 600;
const LIMITE_CURTO = 200;
const LINK = /^https?:\/\/\S+$/i;
const ARROBA = /^@?[A-Za-z0-9._]{1,30}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LINK_INSTAGRAM = /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i;

function texto(campo, valor, faltando, limite = LIMITE) {
  const v = String(valor ?? '').trim();
  if (faltando && !v) throw new ErroDoPerfil(campo, faltando);
  if (v.length > limite) throw new ErroDoPerfil(campo, `Cada resposta pode ter até ${limite} caracteres.`);
  return v;
}
// Three short answers, all of them.
function tres(campo, valor, faltando) {
  const lista = (Array.isArray(valor) ? valor : []).slice(0, 3).map(v => texto(campo, v, null, LIMITE_CURTO));
  if (lista.filter(Boolean).length < 3) throw new ErroDoPerfil(campo, faltando);
  return lista;
}
// "@eu", "eu" or the link of the profile → "@eu"
export function arrobaDe(valor) {
  const v = String(valor ?? '').trim();
  if (!v) return '';
  const u = v.match(LINK_INSTAGRAM)?.[1] || v;
  if (!ARROBA.test(u)) throw new ErroDoPerfil('instagram', 'O Instagram parece errado. Exemplo: @seuperfil');
  return u.startsWith('@') ? u : '@' + u;
}
function referenciasDe(dados) {
  return Object.fromEntries(Object.entries(REFERENCIAS).map(([chave, { nome }]) => {
    const lista = (Array.isArray(dados?.[chave]) ? dados[chave] : []).map(v => texto('referencias', v, null, LIMITE_CURTO)).filter(Boolean);
    if (lista.length > MAX_REFERENCIAS) throw new ErroDoPerfil('referencias', `No máximo ${MAX_REFERENCIAS} referências em "${nome}".`);
    // A person is an @ or a link; the other lists take any text.
    if (chave !== 'pessoas') return [chave, lista];
    if (lista.some(u => !(LINK.test(u) || ARROBA.test(u)))) throw new ErroDoPerfil('referencias', 'Em "Pessoas", use o @ (exemplo: @perfil) ou o link do perfil (começando com http).');
    return [chave, lista.map(u => (LINK.test(u) || u.startsWith('@') ? u : '@' + u))];
  }));
}

export function validarPerfil(dados) {
  const nome = texto('nome', dados?.nome, 'Escreva o seu nome.', LIMITE_CURTO);
  const email = texto('email', dados?.email, 'Escreva o seu e-mail.', LIMITE_CURTO);
  if (!EMAIL.test(email)) throw new ErroDoPerfil('email', 'O e-mail parece errado. Exemplo: voce@email.com');
  const instagram = arrobaDe(dados?.instagram);
  const quem = texto('quem', dados?.quem, 'Conte quem é você.');
  const empresa = texto('empresa', dados?.empresa, 'Conte o que a sua empresa faz.');
  const publico = texto('publico', dados?.publico, 'Conte quem é o seu público.');
  const porque = texto('porque', dados?.porque, 'Conte por que você faz o que faz.');
  const fortes = tres('fortes', dados?.fortes, 'Escreva os seus 3 pontos fortes.');
  const fracos = tres('fracos', dados?.fracos, 'Escreva os seus 3 pontos fracos.');
  const personalidade = String(dados?.personalidade ?? '');
  if (!Object.hasOwn(PERSONALIDADES, personalidade)) throw new ErroDoPerfil('personalidade', 'Escolha a sua personalidade.');
  const referencias = referenciasDe(dados?.referencias);
  const n = dados?.negocio || {};
  if (typeof n.tem !== 'boolean') throw new ErroDoPerfil('negocio', 'Diga se você já tem produto.');
  const negocio = n.tem === false ? { tem: false, esteira: '', ticket: '', produtos: '' } : {
    tem: true,
    esteira: texto('negocio', n.esteira, 'Conte se você tem uma esteira de produtos.'),
    ticket: texto('negocio', n.ticket, 'Conte o seu ticket médio.', LIMITE_CURTO),
    produtos: texto('negocio', n.produtos, 'Explique os seus produtos.', 1500),
  };
  return { versao: VERSAO_PERFIL, nome, email, instagram, quem, empresa, publico, porque, fortes, fracos, personalidade, referencias, negocio };
}

export function perfilEmTexto(p) {
  const lista = itens => (itens?.length ? itens.map(i => `- ${i}`) : ['(nenhuma)']);
  const tom = PERSONALIDADES[p.personalidade];
  return ['# Quem eu sou', '', p.quem, '', '## O que a minha empresa faz', p.empresa, '', '## Público', p.publico, '',
    '## Por que eu faço isso', p.porque, '', '## Pontos fortes', ...lista(p.fortes), '',
    '## Pontos fracos (evite me colocar em situações que dependam deles)', ...lista(p.fracos), '',
    '## Tom de voz', `${tom.nome}. ${tom.descricao}`, '', '## Perfil', p.instagram || '(não informado)', '',
    '## Produtos', ...(p.negocio.tem
      ? [`Esteira: ${p.negocio.esteira}`, `Ticket médio: ${p.negocio.ticket}`, p.negocio.produtos]
      : ['Ainda não tenho produto: o objetivo agora é crescer a audiência.']), '',
    ...Object.entries(REFERENCIAS).flatMap(([chave, r]) => [`## Referências de ${r.nome.toLowerCase()}`, ...lista(p.referencias[chave]), '']),
  ].join('\n');
}

// Whatever was saved before → the fields of today's form. The first interview (nicho, publico, tom, arroba,
// referencias) becomes a starting point, so nobody types it all again.
export function perfilParaFormulario(perfil) {
  if (!perfil || perfil.versao === VERSAO_PERFIL) return perfil || null;
  return { instagram: perfil.arroba || '', empresa: perfil.nicho || '', publico: perfil.publico || '',
    referencias: { pessoas: Array.isArray(perfil.referencias) ? perfil.referencias.slice(0, MAX_REFERENCIAS) : [] } };
}
