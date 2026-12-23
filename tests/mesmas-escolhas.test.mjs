import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { orientacaoDe, resumoDaEscolha, guardarUltimas, lerUltimas, adaptar, aplicarMesmas } from '../lib/mesmas-escolhas.mjs';

const EXP = { resolucao: '1080p', nome: 'Full HD', largura: 1080, altura: 1920, fps: 60 };
const formatoPronto = (extra = {}) => ({
  versao: 1, caminho: 'formato-pronto', video: 'bruto.mp4',
  audios: [], formato: { id: 'reels-de-negocio', nome: 'Reels de Negócio' }, estiloVisual: { id: 'pixelado', nome: 'Pixelado' },
  respostas: { musica: 'A do estilo', efeitos: 'Os do estilo', corDestaque: 'A do estilo', corMarca: null, aplicarAjustesFixos: null, cortes: null, broll: null },
  resumo: [['Vídeo', 'bruto.mp4 (gravação vertical, 0:40)'], ['Formato', 'Reels de Negócio'], ['Estilo visual', 'Pixelado'], ['Imagens enviadas', '1 imagem na pasta imagens/']],
  observacoes: 'corta a tosse do começo', imagensEnviadas: ['imagens/print.png'], brollEnviados: [],
  exportacao: EXP, salvoEm: '2026-12-02T10:00:00.000Z', ...extra,
});
const doZero = (extra = {}) => ({
  versao: 1, caminho: 'do-zero', video: 'bruto.mp4', audios: [], padraoCompleto: false,
  respostas: { proporcao: 'Vertical 9:16', nivel: 'Completo com motion', estiloVisual: { id: 'claro', nome: 'Claro tecnológico' }, musica: 'Eletrônica minimalista', efeitos: 'Completos' },
  resumo: [['Vídeo', 'bruto.mp4'], ['Proporção', 'Vertical 9:16'], ['Nível', 'Completo com motion'], ['Exportação', 'Full HD 1080p (1080 × 1920), 60 fps']],
  observacoes: null, imagensEnviadas: [], brollEnviados: [], exportacao: EXP, ...extra,
});
const ctx = (orientacao, formatos = ['reels-de-negocio', 'youtube-educativo']) => ({ videos: [{ arquivo: 'bruto.mov', orientacao }], formatos });
const ultimas = (escolhas, orientacao = 'vertical') => ({ escolhas, orientacao, resumo: resumoDaEscolha(escolhas), salvoEm: 'x' });

function pastaVideo({ escolhas, contexto } = {}) {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'mesmas-'));
  fs.mkdirSync(path.join(p, 'edit'));
  if (escolhas !== undefined) fs.writeFileSync(path.join(p, 'edit', 'escolhas.json'), JSON.stringify(escolhas));
  if (contexto !== undefined) fs.writeFileSync(path.join(p, 'edit', 'painel-contexto.json'), JSON.stringify(contexto));
  return p;
}

test('orientacaoDe usa o campo ou a resolução', () => {
  assert.equal(orientacaoDe({ orientacao: 'horizontal' }), 'horizontal');
  assert.equal(orientacaoDe({ resolucao: '1080x1920' }), 'vertical');
  assert.equal(orientacaoDe({ resolucao: '1080x1080' }), null);
  assert.equal(orientacaoDe(undefined), null);
});

test('resumoDaEscolha', () => {
  assert.equal(resumoDaEscolha(formatoPronto()), 'Reels de Negócio + Pixelado');
  assert.equal(resumoDaEscolha(doZero()), 'Do zero + Claro tecnológico');
  assert.equal(resumoDaEscolha({ caminho: 'repetir-ultimo' }), 'Repetir o último vídeo');
});

test('guardarUltimas grava a escolha do painel e lerUltimas devolve; escolha vazia ou sem caminho é ignorada', () => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'dados-'));
  assert.equal(lerUltimas(dados), null);
  assert.equal(guardarUltimas(dados, pastaVideo({ escolhas: {} })), null);
  assert.equal(lerUltimas(dados), null);
  const u = guardarUltimas(dados, pastaVideo({ escolhas: formatoPronto(), contexto: ctx('vertical') }), new Date('2026-12-02T12:00:00Z'));
  assert.equal(u.resumo, 'Reels de Negócio + Pixelado');
  assert.equal(u.orientacao, 'vertical');
  assert.deepEqual(lerUltimas(dados), u);
});

test('adaptar com formato: limpa o que era do outro vídeo e mantém o resto', () => {
  const r = adaptar(ultimas(formatoPronto()), ctx('vertical'), 'bruto.mov');
  assert.equal(r.ok, true);
  const e = r.escolhas;
  assert.equal(e.video, 'bruto.mov');
  assert.equal(e.observacoes, null);
  assert.deepEqual(e.imagensEnviadas, []);
  assert.deepEqual(e.brollEnviados, []);
  assert.deepEqual(e.audios, []);
  assert.equal(e.salvoEm, undefined);
  assert.equal(e.formato.id, 'reels-de-negocio');
  assert.equal(e.estiloVisual.id, 'pixelado');
  assert.deepEqual(e.exportacao, EXP);
  assert.deepEqual(e.resumo, [['Vídeo', 'bruto.mov'], ['Formato', 'Reels de Negócio'], ['Estilo visual', 'Pixelado']]);
});

test('adaptar com formato recusa gravação de outra orientação; sem orientação conhecida aplica', () => {
  assert.deepEqual(adaptar(ultimas(formatoPronto()), ctx('horizontal'), 'b.mov'), { ok: false, motivo: 'Esse vídeo é horizontal e o formato do último vídeo é vertical. Escolha no painel.' });
  assert.equal(adaptar(ultimas(formatoPronto()), ctx(null), 'b.mov').ok, true);
  assert.equal(adaptar(ultimas(formatoPronto()), {}, 'b.mov').ok, true);
});

test('adaptar do zero segue a gravação do vídeo novo', () => {
  const r = adaptar(ultimas(doZero()), ctx('horizontal'), 'b.mov');
  assert.equal(r.ok, true);
  assert.equal(r.escolhas.respostas.proporcao, 'Horizontal 16:9');
  assert.deepEqual(r.escolhas.exportacao, { ...EXP, largura: 1920, altura: 1080 });
  assert.deepEqual(r.escolhas.resumo, [['Vídeo', 'b.mov'], ['Proporção', 'Horizontal 16:9'], ['Nível', 'Completo com motion'], ['Exportação', 'Full HD 1080p (1920 × 1080), 60 fps']]);
  assert.match(r.escolhas.resumo.find(([k]) => k === 'Exportação')[1], /1920 × 1080/);
  const v = adaptar(ultimas(doZero()), ctx('vertical'), 'b.mov');
  assert.equal(v.escolhas.respostas.proporcao, 'Vertical 9:16');
  assert.deepEqual(v.escolhas.exportacao, EXP);
});

test('adaptar recusa música da pasta, clipes da pasta e formato não instalado', () => {
  const musica = formatoPronto({ audios: [{ arquivo: 'trilha.mp3', uso: 'musica', usoTexto: 'música que quero usar' }] });
  assert.deepEqual(adaptar(ultimas(musica), ctx('vertical'), 'b.mov'), { ok: false, motivo: 'O último vídeo usou uma música da pasta dele. Escolha no painel.' });
  for (const broll of ['Usar os clipes da pasta broll/', 'Usar os clipes que subi pela página (pasta broll/)']) {
    const e = formatoPronto({ formato: { id: 'reels-de-negocio', nome: 'Reels de Negócio' }, respostas: { ...formatoPronto().respostas, broll } });
    assert.deepEqual(adaptar(ultimas(e), ctx('vertical'), 'b.mov'), { ok: false, motivo: 'O último vídeo usou clipes da pasta dele. Escolha no painel.' });
  }
  assert.equal(adaptar(ultimas(formatoPronto({ respostas: { ...formatoPronto().respostas, broll: 'Buscar clipes na internet' } })), ctx('vertical'), 'b.mov').ok, true);
  assert.deepEqual(adaptar(ultimas(formatoPronto()), ctx('vertical', ['youtube-educativo']), 'b.mov'), { ok: false, motivo: 'O formato do último vídeo não está instalado. Escolha no painel.' });
});

test('aplicarMesmas grava o edit/escolhas.json do vídeo novo, ou nada quando recusa', () => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'dados-'));
  const alvo = pastaVideo({ contexto: ctx('vertical') });
  assert.deepEqual(aplicarMesmas(dados, alvo, 'bruto.mp4'), { ok: false, motivo: 'Ainda não tem escolha guardada. Escolha no painel de um vídeo primeiro.' });
  guardarUltimas(dados, pastaVideo({ escolhas: formatoPronto(), contexto: ctx('vertical') }));
  assert.equal(aplicarMesmas(dados, alvo, 'bruto.mp4').ok, true);
  const gravada = JSON.parse(fs.readFileSync(path.join(alvo, 'edit', 'escolhas.json'), 'utf8'));
  assert.equal(gravada.video, 'bruto.mov');
  assert.equal(gravada.formato.id, 'reels-de-negocio');
  const semContexto = pastaVideo();
  assert.equal(aplicarMesmas(dados, semContexto, 'bruto.mp4').escolhas.video, 'bruto.mp4');
  const horizontal = pastaVideo({ contexto: ctx('horizontal') });
  assert.equal(aplicarMesmas(dados, horizontal, 'bruto.mp4').ok, false);
  assert.ok(!fs.existsSync(path.join(horizontal, 'edit', 'escolhas.json')));
});

test('adaptar recusa música da pasta escolhida pelo painel (respostas.musica)', () => {
  const motivo = { ok: false, motivo: 'O último vídeo usou uma música da pasta dele. Escolha no painel.' };
  const formatoPasta = formatoPronto({ respostas: { ...formatoPronto().respostas, musica: 'Usar a música que está na pasta' } });
  assert.deepEqual(adaptar(ultimas(formatoPasta), ctx('vertical'), 'b.mov'), motivo);
  const zeroPasta = doZero({ respostas: { ...doZero().respostas, musica: 'A música da pasta' } });
  assert.deepEqual(adaptar(ultimas(zeroPasta), ctx('vertical'), 'b.mov'), motivo);
});

test('guardarUltimas ignora escolha de lote e mantém a última salva', () => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'dados-'));
  const anterior = guardarUltimas(dados, pastaVideo({ escolhas: formatoPronto(), contexto: ctx('vertical') }), new Date('2026-12-02T12:00:00Z'));
  assert.ok(anterior);
  const lote = pastaVideo({ escolhas: formatoPronto({ modo: 'lote', lote: ['a.mov', 'b.mov'] }), contexto: ctx('vertical') });
  assert.equal(guardarUltimas(dados, lote), null);
  assert.deepEqual(lerUltimas(dados), anterior);
});

test('adaptar tira modo e lote da escolha nova', () => {
  const r = adaptar(ultimas(formatoPronto({ modo: 'lote', lote: ['a.mov'] })), ctx('vertical'), 'b.mov');
  assert.equal(r.ok, true);
  assert.equal('modo' in r.escolhas, false);
  assert.equal('lote' in r.escolhas, false);
});

test('adaptar não reescreve a exportação quando a resolução não é um número', () => {
  const exp = { resolucao: 'abc', nome: 'Full HD', largura: 1080, altura: 1920, fps: 60 };
  const r = adaptar(ultimas(doZero({ exportacao: exp })), ctx('horizontal'), 'b.mov');
  assert.equal(r.ok, true);
  assert.deepEqual(r.escolhas.exportacao, exp);
});
