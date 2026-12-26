/**
 * Native FromSoftware .fmg (File Message Group) binary reader & writer.
 * Used in Bloodborne, Dark Souls 1/2/3, Demon's Souls, Sekiro, and Elden Ring.
 * Supports Version 1 (32-bit offsets, UTF-16LE) and Version 2 (64-bit offsets, UTF-16LE).
 */

export interface FmgEntry {
  id: number;
  text: string;
}

export interface FmgDocument {
  version: number; // 1 (32-bit) or 2 (64-bit)
  bigEndian: boolean;
  entries: FmgEntry[];
}

function readUtf16Z(buf: Buffer, offset: number, bigEndian: boolean): string {
  const chars: number[] = [];
  let pos = offset;
  while (pos + 1 < buf.length) {
    const code = bigEndian ? buf.readUInt16BE(pos) : buf.readUInt16LE(pos);
    if (code === 0) break;
    chars.push(code);
    pos += 2;
  }
  return String.fromCharCode(...chars);
}

function writeUtf16Z(text: string, bigEndian: boolean): Buffer {
  const buf = Buffer.alloc((text.length + 1) * 2, 0);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (bigEndian) buf.writeUInt16BE(code, i * 2);
    else buf.writeUInt16LE(code, i * 2);
  }
  return buf;
}

export function parseFmg(buffer: Buffer): FmgDocument {
  if (buffer.length < 28) {
    throw new Error('Arquivo .fmg inválido ou muito pequeno.');
  }

  const version = buffer.readUInt8(1); // 0=DeS, 1=DS1/DS2/BB, 2=DS3/Sekiro/ER
  const bigEndian = buffer.readUInt8(2) === 1;

  const rI32 = (off: number) => (bigEndian ? buffer.readInt32BE(off) : buffer.readInt32LE(off));
  const rU32 = (off: number) => (bigEndian ? buffer.readUInt32BE(off) : buffer.readUInt32LE(off));
  const rU64 = (off: number) =>
    Number(bigEndian ? buffer.readBigUInt64BE(off) : buffer.readBigUInt64LE(off));

  const groupCount = rI32(12);
  const stringCount = rI32(16);
  const stringOffsetsOffset = version >= 2 ? rU64(24) : rU32(20);
  const groupHeaderSize = version >= 2 ? 16 : 12;
  const groupsStart = version >= 2 ? 40 : 28;

  const stringOffsets: number[] = [];
  for (let i = 0; i < stringCount; i++) {
    const pos = stringOffsetsOffset + i * (version >= 2 ? 8 : 4);
    if (pos + (version >= 2 ? 8 : 4) > buffer.length) break;
    stringOffsets.push(version >= 2 ? rU64(pos) : rU32(pos));
  }

  const entries: FmgEntry[] = [];
  for (let g = 0; g < groupCount; g++) {
    const gPos = groupsStart + g * groupHeaderSize;
    if (gPos + groupHeaderSize > buffer.length) break;
    const offsetIndex = rI32(gPos);
    const firstId = rI32(gPos + 4);
    const lastId = rI32(gPos + 8);
    const count = lastId - firstId + 1;

    for (let k = 0; k < count; k++) {
      const idx = offsetIndex + k;
      if (idx < 0 || idx >= stringOffsets.length) continue;
      const strOff = stringOffsets[idx];
      if (strOff <= 0 || strOff >= buffer.length) continue;
      entries.push({
        id: firstId + k,
        text: readUtf16Z(buffer, strOff, bigEndian),
      });
    }
  }

  return { version: version >= 2 ? 2 : 1, bigEndian, entries };
}

export function serializeFmg(doc: FmgDocument): Buffer {
  const version = doc.version >= 2 ? 2 : 1;
  const le = !doc.bigEndian;
  const sorted = [...doc.entries].sort((a, b) => a.id - b.id);

  // Build contiguous ID groups
  const groups: Array<{ offsetIndex: number; firstId: number; lastId: number }> = [];
  let i = 0;
  while (i < sorted.length) {
    const startIdx = i;
    const firstId = sorted[i].id;
    let lastId = firstId;
    i++;
    while (i < sorted.length && sorted[i].id === lastId + 1) {
      lastId = sorted[i].id;
      i++;
    }
    groups.push({ offsetIndex: startIdx, firstId, lastId });
  }

  const headerSize = version >= 2 ? 40 : 28;
  const groupEntrySize = version >= 2 ? 16 : 12;
  const groupsSize = groups.length * groupEntrySize;
  const stringOffsetsOffset = headerSize + groupsSize;
  const stringOffsetsSize = sorted.length * (version >= 2 ? 8 : 4);
  const stringsStart = stringOffsetsOffset + stringOffsetsSize;

  const stringBuffers = sorted.map((e) => writeUtf16Z(e.text, doc.bigEndian));
  const stringOffsets: number[] = [];
  let cursor = stringsStart;
  for (const b of stringBuffers) {
    stringOffsets.push(cursor);
    cursor += b.length;
  }

  const out = Buffer.alloc(cursor, 0);
  const wU32 = (v: number, off: number) => (le ? out.writeUInt32LE(v >>> 0, off) : out.writeUInt32BE(v >>> 0, off));
  const wI32 = (v: number, off: number) => (le ? out.writeInt32LE(v, off) : out.writeInt32BE(v, off));
  const wU64 = (v: bigint, off: number) => (le ? out.writeBigUInt64LE(v, off) : out.writeBigUInt64BE(v, off));

  out.writeUInt8(0, 0);
  out.writeUInt8(version, 1);
  out.writeUInt8(doc.bigEndian ? 1 : 0, 2);
  out.writeUInt8(0, 3);
  wU32(cursor, 4); // fileSize
  out.writeUInt8(1, 8);
  out.writeUInt8(version >= 2 ? 255 : 0, 9);
  wI32(groups.length, 12);
  wI32(sorted.length, 16);

  if (version >= 2) {
    wU32(0xff, 20);
    wU64(BigInt(stringOffsetsOffset), 24);
    wU64(0n, 32);
  } else {
    wU32(stringOffsetsOffset, 20);
    wU32(0, 24);
  }

  groups.forEach((g, idx) => {
    const pos = headerSize + idx * groupEntrySize;
    wI32(g.offsetIndex, pos);
    wI32(g.firstId, pos + 4);
    wI32(g.lastId, pos + 8);
    if (version >= 2) wI32(0, pos + 12);
  });

  stringOffsets.forEach((sOff, idx) => {
    const pos = stringOffsetsOffset + idx * (version >= 2 ? 8 : 4);
    if (version >= 2) wU64(BigInt(sOff), pos);
    else wU32(sOff, pos);
  });

  let strCursor = stringsStart;
  for (const b of stringBuffers) {
    b.copy(out, strCursor);
    strCursor += b.length;
  }

  return out;
}
