#!/usr/bin/env node
// Ferramenta do modo lote da Máquina de Edição (ver referencias/lote.md).
//
//   node lote.mjs preparar --pasta <pasta do lote>
//   node lote.mjs estado   --pasta <pasta> --video <arquivo original> --estado <estado> [--motivo "..."] [--subpasta "Nome"]
//   node lote.mjs retomar  --pasta <pasta>
//   node lote.mjs resumo   --pasta <pasta>
//
// Saídas (uma linha): LOTE_PREPARADO <lote.md> · ESTADO_SALVO <arquivo> <estado>
// · LOTE_RETOMADO <json> · RESUMO <json> · ERRO <CODIGO> <mensagem> (código 1; 4 se o lote já existe).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ESTADOS, subpastaLivre, resolverVideo, montarLote, gerarMd, retomar, resumir } from './estado.mjs';

export class ErroLote extends Error {
  constructor(codigo, mensagem) { super(mensagem); this.codigo = codigo; }
}

const arqJson = (pasta) => path.join(pasta, 'edit-lote', 'lote.json');

function lerLote(pasta) {
  if (!fs.existsSync(arqJson(pasta))) throw new ErroLote('SEM_LOTE', 'Esta pasta não tem lote (falta edit-lote/lote.json).');
  return JSON.parse(fs.readFileSync(arqJson(pasta), 'utf8'));
}

function gravarLote(pasta, lote) {
  fs.mkdirSync(path.join(pasta, 'edit-lote'), { recursive: true });
  const tmp = `${arqJson(pasta)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(lote, null, 2), 'utf8');
  fs.renameSync(tmp, arqJson(pasta));
  fs.writeFileSync(path.join(pasta, 'lote.md'), gerarMd(lote), 'utf8');
}

export function prepararLote(pasta, { mover = fs.renameSync, gravar = fs.writeFileSync, agora = () => new Date().toISOString() } = {}) {
  if (fs.existsSync(arqJson(pasta))) throw new ErroLote('LOTE_JA_EXISTE', 'Esta pasta já tem um lote em andamento. Use "retomar".');
  const arqEscolhas = path.join(pasta, 'edit-lote', 'escolhas.json');
  if (!fs.existsSync(arqEscolhas)) throw new ErroLote('SEM_ESCOLHAS', 'Falta edit-lote/escolhas.json: o painel ainda não salvou as escolhas.');
  const escolhas = JSON.parse(fs.readFileSync(arqEscolhas, 'utf8').replace(/^﻿/, ''));
  if (escolhas.modo !== 'lote' || !Array.isArray(escolhas.lote?.videos) || escolhas.lote.videos.length < 2) {
    throw new ErroLote('NAO_E_LOTE', 'As escolhas salvas não são de um lote com dois vídeos ou mais.');
  }

  const usados = new Set();
  const planos = escolhas.lote.videos.map((item) => {
    for (const a of [item.arquivo, ...(item.audios || [])]) {
      if (!fs.existsSync(path.join(pasta, a))) throw new ErroLote('ARQUIVO_SUMIU', `Não achei ${a} na pasta do lote.`);
    }
    const sub = subpastaLivre(item.arquivo, (n) => fs.existsSync(path.join(pasta, n)), usados);
    usados.add(sub.toLowerCase());
    return { item, sub };
  });

  // Desfaz tudo que este run fez: devolve os brutos, apaga o que foi escrito
  // e só remove pastas vazias (rmdirSync falha se tiver qualquer coisa dentro).
  const desfazer = (movidos, escritos, criados) => {
    for (const arq of escritos.reverse()) { try { fs.unlinkSync(arq); } catch {} }
    for (const arq of criados) { try { fs.unlinkSync(arq); } catch {} }
    const naoVoltaram = [];
    for (const [de, para] of movidos.reverse()) { try { fs.renameSync(para, de); } catch { naoVoltaram.push([de, para]); } }
    for (const { sub } of planos) {
      for (const d of [path.join(pasta, sub, 'edit'), path.join(pasta, sub)]) { try { fs.rmdirSync(d); } catch {} }
    }
    return naoVoltaram;
  };
  // Se algum arquivo não voltou, a mensagem diz qual e onde ele está agora.
  const situacao = (naoVoltaram) => (naoVoltaram.length
    ? `Estes arquivos não voltaram pro lugar: ${naoVoltaram.map(([de, para]) => `${path.basename(de)} (está em ${para})`).join('; ')}. Devolva-os à mão pra pasta do lote antes de tentar de novo.`
    : 'Os arquivos voltaram pro lugar.');

  const movidos = [];
  try {
    for (const { item, sub } of planos) {
      fs.mkdirSync(path.join(pasta, sub, 'edit'), { recursive: true });
      for (const a of [item.arquivo, ...(item.audios || [])]) {
        const de = path.join(pasta, a);
        const para = path.join(pasta, sub, a);
        mover(de, para);
        movidos.push([de, para]);
      }
    }
  } catch (e) {
    const naoVoltaram = desfazer(movidos, [], []);
    throw new ErroLote('NAO_MOVEU', `Não consegui mover os arquivos (${e.message}). Feche o vídeo se ele estiver aberto em outro programa e tente de novo. ${situacao(naoVoltaram)}`);
  }

  // Daqui pra frente, qualquer falha (disco cheio, antivírus travando) também volta tudo.
  const loteMdExistia = fs.existsSync(path.join(pasta, 'lote.md'));
  const escritos = [];
  try {
    for (const { item, sub } of planos) {
      const arq = path.join(pasta, sub, 'edit', 'escolhas.json');
      escritos.push(arq);
      gravar(arq, JSON.stringify(resolverVideo(escolhas, item), null, 2), 'utf8');
    }
    const lote = montarLote(escolhas, planos, agora());
    gravarLote(pasta, lote);
    return lote;
  } catch (e) {
    const criados = [arqJson(pasta), `${arqJson(pasta)}.tmp`];
    if (!loteMdExistia) criados.push(path.join(pasta, 'lote.md'));
    const naoVoltaram = desfazer(movidos, escritos, criados);
    throw new ErroLote('NAO_GRAVOU', `Não consegui gravar as escolhas do lote (${e.message}). ${situacao(naoVoltaram)}`);
  }
}

export function atualizarEstado(pasta, arquivo, estado, { motivo = null, subpasta = null } = {}) {
  if (!ESTADOS[estado]) throw new ErroLote('ESTADO_INVALIDO', `Estado desconhecido: ${estado}. Use: ${Object.keys(ESTADOS).join(', ')}.`);
  const lote = lerLote(pasta);
  const v = lote.videos.find((x) => x.arquivo === arquivo);
  if (!v) throw new ErroLote('VIDEO_FORA_DO_LOTE', `${arquivo} não faz parte deste lote.`);
  if (subpasta) {
    if (!fs.existsSync(path.join(pasta, subpasta))) throw new ErroLote('SUBPASTA_SUMIU', `Não achei a pasta ${subpasta}.`);
    v.subpasta = subpasta;
  }
  v.estado = estado;
  v.motivo = estado === 'falhou' ? motivo || 'sem motivo informado' : null;
  gravarLote(pasta, lote);
  return lote;
}

export function retomarLote(pasta) {
  const lote = retomar(lerLote(pasta));
  gravarLote(pasta, lote);
  return resumir(lote);
}

function argumento(args, nome) {
  const i = args.indexOf(`--${nome}`);
  return i === -1 ? null : args[i + 1] ?? null;
}

function principal(args) {
  const [comando] = args;
  const pasta = path.resolve(argumento(args, 'pasta') || '.');
  try {
    if (comando === 'preparar') {
      prepararLote(pasta);
      console.log(`LOTE_PREPARADO ${path.join(pasta, 'lote.md')}`);
    } else if (comando === 'estado') {
      const video = argumento(args, 'video');
      const estado = argumento(args, 'estado');
      atualizarEstado(pasta, video, estado, { motivo: argumento(args, 'motivo'), subpasta: argumento(args, 'subpasta') });
      console.log(`ESTADO_SALVO ${video} ${estado}`);
    } else if (comando === 'retomar') {
      console.log(`LOTE_RETOMADO ${JSON.stringify(retomarLote(pasta))}`);
    } else if (comando === 'resumo') {
      console.log(`RESUMO ${JSON.stringify(resumir(lerLote(pasta)))}`);
    } else {
      throw new ErroLote('COMANDO', 'Use: preparar, estado, retomar ou resumo.');
    }
    return 0;
  } catch (e) {
    console.log(`ERRO ${e.codigo || 'INESPERADO'} ${e.message}`);
    return e.codigo === 'LOTE_JA_EXISTE' ? 4 : 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = principal(process.argv.slice(2));
}
