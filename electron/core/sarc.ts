/**
 * Native Nintendo SARC archive reader (uncompressed .sarc / .pack / .szs-extracted).
 * Extracts inner .msbt files safely with path-traversal guards.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface SarcNode {
  name: string;
  data: Buffer;
}

export function parseSarc(buffer: Buffer): SarcNode[] {
  if (buffer.length < 32 || buffer.subarray(0, 4).toString('ascii') !== 'SARC') {
    throw new Error('Arquivo SARC inválido.');
  }
  const bom = buffer.readUInt16BE(6);
  const le = bom === 0xfeff ? false : true;
  const rU16 = (o: number) => (le ? buffer.readUInt16LE(o) : buffer.readUInt16BE(o));
  const rU32 = (o: number) => (le ? buffer.readUInt32LE(o) : buffer.readUInt32BE(o));

  const headerSize = rU16(4);
  const dataOffset = rU32(12);
  const sfatOffset = headerSize;

  if (buffer.subarray(sfatOffset, sfatOffset + 4).toString('ascii') !== 'SFAT') {
    throw new Error('Cabeçalho SFAT não encontrado no SARC.');
  }
  const sfatHeaderSize = rU16(sfatOffset + 4);
  const nodeCount = rU16(sfatOffset + 6);
  const sfntOffset = sfatOffset + sfatHeaderSize + nodeCount * 16;

  if (buffer.subarray(sfntOffset, sfntOffset + 4).toString('ascii') !== 'SFNT') {
    throw new Error('Cabeçalho SFNT não encontrado no SARC.');
  }
  const sfntDataOffset = sfntOffset + 8;

  const nodes: SarcNode[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const pos = sfatOffset + sfatHeaderSize + i * 16;
    const nameAttr = rU32(pos + 4);
    const startOff = rU32(pos + 8);
    const endOff = rU32(pos + 12);

    const hasName = (nameAttr & 0x01000000) !== 0;
    let name = `file_${i}`;
    if (hasName) {
      const strPos = sfntDataOffset + (nameAttr & 0x00ffffff) * 4;
      let strEnd = strPos;
      while (strEnd < buffer.length && buffer[strEnd] !== 0) strEnd++;
      name = buffer.subarray(strPos, strEnd).toString('utf8');
    }

    const absStart = dataOffset + startOff;
    const absEnd = dataOffset + endOff;
    if (absStart < buffer.length && absEnd <= buffer.length && absEnd >= absStart) {
      nodes.push({
        name: name.replace(/\\/g, '/').replace(/^\/+/, ''),
        data: buffer.subarray(absStart, absEnd),
      });
    }
  }

  return nodes;
}

export function extractMsbtFromSarc(sarcPath: string, outDir: string): string[] {
  const nodes = parseSarc(fs.readFileSync(sarcPath));
  const resolvedOut = path.resolve(outDir);
  const extracted: string[] = [];

  for (const node of nodes) {
    if (!node.name.toLowerCase().endsWith('.msbt')) continue;
    const dst = path.resolve(resolvedOut, node.name);
    if (!dst.startsWith(resolvedOut + path.sep)) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, node.data);
    extracted.push(dst);
  }
  return extracted;
}
