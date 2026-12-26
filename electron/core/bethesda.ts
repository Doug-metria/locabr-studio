/**
 * Native Bethesda String Table binary reader & writer.
 * Supports .strings (null-terminated) and .dlstrings / .ilstrings (length-prefixed)
 * used in Skyrim, Fallout 4, Fallout 76, and Starfield.
 */

export interface BethesdaStringEntry {
  id: number;
  text: string;
}

export interface BethesdaStringsDoc {
  kind: 'strings' | 'dlstrings' | 'ilstrings';
  entries: BethesdaStringEntry[];
}

export function parseBethesdaStrings(
  buffer: Buffer,
  kind: BethesdaStringsDoc['kind']
): BethesdaStringsDoc {
  if (buffer.length < 8) {
    throw new Error('Arquivo Bethesda strings inválido.');
  }

  const count = buffer.readUInt32LE(0);
  const dataSize = buffer.readUInt32LE(4);
  const dirStart = 8;
  const dataStart = dirStart + count * 8;

  if (dataStart > buffer.length || dataStart + dataSize > buffer.length) {
    throw new Error('Tabela Bethesda strings corrompida ou truncada.');
  }

  const entries: BethesdaStringEntry[] = [];
  for (let i = 0; i < count; i++) {
    const id = buffer.readUInt32LE(dirStart + i * 8);
    const relOff = buffer.readUInt32LE(dirStart + i * 8 + 4);
    const absOff = dataStart + relOff;
    if (absOff >= buffer.length) continue;

    let text = '';
    if (kind === 'strings') {
      let end = absOff;
      while (end < buffer.length && buffer[end] !== 0) end++;
      text = buffer.subarray(absOff, end).toString('utf8');
    } else {
      if (absOff + 4 > buffer.length) continue;
      const len = buffer.readUInt32LE(absOff);
      const strStart = absOff + 4;
      const strEnd = Math.min(buffer.length, strStart + len);
      const slice = buffer.subarray(strStart, strEnd);
      text = slice.length > 0 && slice[slice.length - 1] === 0
        ? slice.subarray(0, slice.length - 1).toString('utf8')
        : slice.toString('utf8');
    }

    entries.push({ id, text });
  }

  return { kind, entries };
}

export function serializeBethesdaStrings(doc: BethesdaStringsDoc): Buffer {
  const count = doc.entries.length;
  const dirSize = count * 8;
  const dataChunks: Buffer[] = [];
  const offsets: number[] = [];
  let dataCursor = 0;

  for (const entry of doc.entries) {
    offsets.push(dataCursor);
    const encoded = Buffer.from(entry.text + '\0', 'utf8');
    if (doc.kind === 'strings') {
      dataChunks.push(encoded);
      dataCursor += encoded.length;
    } else {
      const lenHdr = Buffer.allocUnsafe(4);
      lenHdr.writeUInt32LE(encoded.length, 0);
      dataChunks.push(lenHdr, encoded);
      dataCursor += 4 + encoded.length;
    }
  }

  const header = Buffer.allocUnsafe(8 + dirSize);
  header.writeUInt32LE(count, 0);
  header.writeUInt32LE(dataCursor, 4);
  for (let i = 0; i < count; i++) {
    header.writeUInt32LE(doc.entries[i].id >>> 0, 8 + i * 8);
    header.writeUInt32LE(offsets[i] >>> 0, 8 + i * 8 + 4);
  }

  return Buffer.concat([header, ...dataChunks]);
}
