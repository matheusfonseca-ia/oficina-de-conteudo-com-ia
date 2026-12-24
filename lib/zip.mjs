// A .zip without compression (PNG does not get smaller anyway), so nothing has to be installed for it.
import zlib from 'node:zlib';

export function fazerZip(arquivos, agora = new Date()) {
  const hora = (agora.getHours() << 11) | (agora.getMinutes() << 5) | (agora.getSeconds() >> 1), dia = ((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate();
  const partes = [], indice = []; let onde = 0;
  for (const { nome, dados: d } of arquivos) {
    const n = Buffer.from(nome, 'utf8'), dados = Buffer.from(d), comum = Buffer.alloc(26);
    comum.writeUInt16LE(20, 0); comum.writeUInt16LE(0x0800, 2); /* names in UTF-8 */ comum.writeUInt16LE(hora, 6); comum.writeUInt16LE(dia, 8);
    comum.writeUInt32LE(zlib.crc32(dados), 10); comum.writeUInt32LE(dados.length, 14); comum.writeUInt32LE(dados.length, 18); comum.writeUInt16LE(n.length, 22);
    partes.push(Buffer.from('PK\x03\x04', 'latin1'), comum, n, dados);
    const resto = Buffer.alloc(14); resto.writeUInt32LE(onde, 10);
    indice.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), comum, resto, n);
    onde += 30 + n.length + dados.length;
  }
  const lista = Buffer.concat(indice), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10); fim.writeUInt32LE(lista.length, 12); fim.writeUInt32LE(onde, 16);
  return Buffer.concat([...partes, lista, fim]);
}
