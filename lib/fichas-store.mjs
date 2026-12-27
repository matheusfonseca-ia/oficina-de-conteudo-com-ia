import fs from 'node:fs';
import path from 'node:path';
import { diaLocal } from './dia.mjs';
import { gravarInteiro } from './gravar.mjs';
import { atualizarFicha } from './ficha.mjs';
import { mensagemAmigavel } from './mensagens-erro.mjs';

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class FichasStore {
  constructor(dadosDir) {
    this.dados = dadosDir;
    this.videosDir = path.join(dadosDir, 'videos');
    this.caixaDir = path.join(dadosDir, 'caixa-de-entrada');
    this.cerebroDir = path.join(dadosDir, 'cerebro');
  }
  garantirPastas() { for (const d of [this.videosDir, this.caixaDir, this.cerebroDir]) fs.mkdirSync(d, { recursive: true }); }
  idValido(id) { return typeof id === 'string' && ID.test(id); }
  pasta(id) { if (!this.idValido(id)) throw new Error('Identificador de vídeo inválido'); return path.join(this.videosDir, id); }
  novoId(nomeArquivo, agora = Date.now()) { return this.idDe(path.parse(nomeArquivo).name, agora); }
  // Ideia digitada: o texto inteiro vira o slug (um ponto no meio não é extensão).
  novoIdDeTexto(texto, agora = Date.now()) { return this.idDe(String(texto), agora); }
  idDe(textoBase, agora) {
    const dia = diaLocal(new Date(agora));
    const base = textoBase.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-+|-+$/g, '') || 'video';
    let id = `${dia}-${base}`, n = 2;
    while (fs.existsSync(path.join(this.videosDir, id))) id = `${dia}-${base}-${n++}`;
    return id;
  }
  // `jaNoDisco`: not even turning the computer off right after loses it.
  salvar(ficha, { jaNoDisco = false } = {}) {
    gravarInteiro(path.join(this.pasta(ficha.id), 'ficha.json'), JSON.stringify(ficha, null, 2), undefined, jaNoDisco);
    return ficha;
  }
  carregar(id) {
    if (!this.idValido(id)) return null;
    try {
      const f = atualizarFicha(JSON.parse(fs.readFileSync(path.join(this.pasta(id), 'ficha.json'), 'utf8')));
      // A failure written by an older version may still be in English. One of a sending is what Zernio said, never the AI.
      return f.erro?.mensagem && f.etapa !== 'publicando' ? { ...f, erro: { ...f.erro, mensagem: mensagemAmigavel(f.erro.mensagem) } } : f;
    } catch { return null; }
  }
  listar() {
    let nomes = [];
    try { nomes = fs.readdirSync(this.videosDir); } catch { return []; }
    return nomes.filter(n => this.idValido(n)).map(n => this.carregar(n)).filter(Boolean)
      .sort((a, b) => b.criadaEm - a.criadaEm);
  }
}
