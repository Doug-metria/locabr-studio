/**
 * Native Nintendo MSBT (Message Studio Binary Text) reader & writer.
 * Used across Nintendo 3DS, Wii U, and Switch titles (Zelda, Mario, Animal Crossing, etc.).
 * Supports UTF-16LE (standard LE) and preserves control tags safely as inline tokens.
 */

const MSBT_MAGIC = 'MsgStdBn';

export interface MsbtEntry {
  label: string;
  text: string;
  index: number;
}

export interface MsbtDocument {
  byteOrder: 'LE' | 'BE';
  version: number;
  encoding: number; // 0 = UTF-8, 1 = UTF-16
  entries: MsbtEntry[];
  rawSections: Array<{ magic: string; data: Buffer }>;
}

function readU16(buf: Buffer, off: number, le: boolean): number {
  return le ? buf.readUInt16LE(off) : buf.readUInt16BE(off);
}
function readU32(buf: Buffer, off: number, le: boolean): number {
  return le ? buf.readUInt32LE(off) : buf.readUInt32BE(off);
}
function writeU16(buf: Buffer, val: number, off: number, le: boolean): void {
  if (le) buf.writeUInt16LE(val, off);
  else buf.writeUInt16BE(val, off);
}
function writeU32(buf: Buffer, val: number, off: number, le: boolean): void {
  if (le) buf.writeUInt32LE(val >>> 0, off);
  else buf.writeUInt32BE(val >>> 0, off);
}

function pad16(size: number): number {
  const rem = size % 16;
  return rem === 0 ? 0 : 16 - rem;
}

function decodeUtf16String(buf: Buffer, le: boolean): string {
  // Replace Nintendo 0x000E control codes with readable placeholders so they aren't lost
  const chars: string[] = [];
  let i = 0;
  while (i + 1 < buf.length) {
    const code = readU16(buf, i, le);
    if (code === 0) break;
    if (code === 0x000e && i + 7 < buf.length) {
      const group = readU16(buf, i + 2, le);
      const type = readU16(buf, i + 4, le);
      const dataLen = readU16(buf, i + 6, le);
      const hex = buf.subarray(i + 8, i + 8 + dataLen).toString('hex');
      chars.push(`<MSBT:${group}:${type}:${hex}>`);
      i += 8 + dataLen;
      continue;
    }
    if (code === 0x000f && i + 5 < buf.length) {
      const group = readU16(buf, i + 2, le);
      const type = readU16(buf, i + 4, le);
      chars.push(`</MSBT:${group}:${type}>`);
      i += 6;
      continue;
    }
    chars.push(String.fromCharCode(code));
    i += 2;
  }
  return chars.join('');
}

function encodeUtf16String(str: string, le: boolean): Buffer {
  const parts: Buffer[] = [];
  const tokenRegex = /<MSBT:(\d+):(\d+):([0-9a-fA-F]*)>|<\/MSBT:(\d+):(\d+)>/g;
  let last = 0;
  let m: RegExpExecArray | null;

  const pushPlain = (txt: string) => {
    for (let i = 0; i < txt.length; i++) {
      const b = Buffer.allocUnsafe(2);
      writeU16(b, txt.charCodeAt(i), 0, le);
      parts.push(b);
    }
  };

  while ((m = tokenRegex.exec(str)) !== null) {
    if (m.index > last) pushPlain(str.slice(last, m.index));
    if (m[1] !== undefined) {
      const group = Number(m[1]);
      const type = Number(m[2]);
      const payload = m[3] ? Buffer.from(m[3], 'hex') : Buffer.alloc(0);
      const hdr = Buffer.allocUnsafe(8);
      writeU16(hdr, 0x000e, 0, le);
      writeU16(hdr, group, 2, le);
      writeU16(hdr, type, 4, le);
      writeU16(hdr, payload.length, 6, le);
      parts.push(hdr, payload);
    } else {
      const group = Number(m[4]);
      const type = Number(m[5]);
      const endTag = Buffer.allocUnsafe(6);
      writeU16(endTag, 0x000f, 0, le);
      writeU16(endTag, group, 2, le);
      writeU16(endTag, type, 4, le);
      parts.push(endTag);
    }
    last = m.index + m[0].length;
  }

  if (last < str.length) pushPlain(str.slice(last));
  parts.push(Buffer.from([0, 0])); // null terminator
  return Buffer.concat(parts);
}

export function parseMsbt(buffer: Buffer): MsbtDocument {
  if (buffer.length < 32 || buffer.subarray(0, 8).toString('ascii') !== MSBT_MAGIC) {
    throw new Error('Arquivo .msbt inválido (magic MsgStdBn não encontrado).');
  }

  const bom = buffer.readUInt16BE(8);
  const le = bom === 0xfffe;
  const encoding = buffer.readUInt8(12); // 0=UTF-8, 1=UTF-16
  const version = buffer.readUInt8(13);
  const sectionCount = readU16(buffer, 14, le);

  let offset = 32;
  const rawSections: Array<{ magic: string; data: Buffer }> = [];
  const labelMap = new Map<number, string>();
  let txt2Data: Buffer | null = null;

  for (let s = 0; s < sectionCount; s++) {
    if (offset + 16 > buffer.length) break;
    const magic = buffer.subarray(offset, offset + 4).toString('ascii');
    const size = readU32(buffer, offset + 4, le);
    const dataStart = offset + 16;
    const data = buffer.subarray(dataStart, dataStart + size);
    rawSections.push({ magic, data: Buffer.from(data) });

    if (magic === 'LBL1' && data.length >= 4) {
      const bucketCount = readU32(data, 0, le);
      for (let b = 0; b < bucketCount; b++) {
        const entryOff = 4 + b * 8;
        if (entryOff + 8 > data.length) break;
        const count = readU32(data, entryOff, le);
        let pos = readU32(data, entryOff + 4, le);
        for (let k = 0; k < count; k++) {
          if (pos + 1 > data.length) break;
          const strLen = data.readUInt8(pos);
          pos += 1;
          const label = data.subarray(pos, pos + strLen).toString('ascii');
          pos += strLen;
          const idx = readU32(data, pos, le);
          pos += 4;
          labelMap.set(idx, label);
        }
      }
    } else if (magic === 'TXT2') {
      txt2Data = data;
    }

    offset = dataStart + size + pad16(size);
  }

  const entries: MsbtEntry[] = [];
  if (txt2Data && txt2Data.length >= 4) {
    const count = readU32(txt2Data, 0, le);
    const offsets: number[] = [];
    for (let i = 0; i < count; i++) {
      offsets.push(readU32(txt2Data, 4 + i * 4, le));
    }
    for (let i = 0; i < count; i++) {
      const start = offsets[i];
      const end = i + 1 < count ? offsets[i + 1] : txt2Data.length;
      const slice = txt2Data.subarray(start, end);
      const text =
        encoding === 1
          ? decodeUtf16String(slice, le)
          : slice.subarray(0, Math.max(0, slice.indexOf(0) >= 0 ? slice.indexOf(0) : slice.length)).toString('utf8');

      entries.push({
        index: i,
        label: labelMap.get(i) || `msg_${i}`,
        text,
      });
    }
  }

  return { byteOrder: le ? 'LE' : 'BE', version, encoding, entries, rawSections };
}

export function serializeMsbt(doc: MsbtDocument): Buffer {
  const le = doc.byteOrder === 'LE';
  const sorted = [...doc.entries].sort((a, b) => a.index - b.index);

  // Rebuild TXT2 section
  const encodedStrings = sorted.map((e) =>
    doc.encoding === 1
      ? encodeUtf16String(e.text, le)
      : Buffer.concat([Buffer.from(e.text, 'utf8'), Buffer.from([0])])
  );

  const count = encodedStrings.length;
  const headerLen = 4 + count * 4;
  let cursor = headerLen;
  const offsets: number[] = [];
  for (const b of encodedStrings) {
    offsets.push(cursor);
    cursor += b.length;
  }
  const txt2 = Buffer.allocUnsafe(cursor);
  writeU32(txt2, count, 0, le);
  for (let i = 0; i < count; i++) {
    writeU32(txt2, offsets[i], 4 + i * 4, le);
  }
  let pos = headerLen;
  for (const b of encodedStrings) {
    b.copy(txt2, pos);
    pos += b.length;
  }

  const sectionChunks: Buffer[] = [];
  for (const sec of doc.rawSections) {
    const data = sec.magic === 'TXT2' ? txt2 : sec.data;
    const secHeader = Buffer.alloc(16, 0);
    secHeader.write(sec.magic, 0, 'ascii');
    writeU32(secHeader, data.length, 4, le);
    const pad = Buffer.alloc(pad16(data.length), 0xab);
    sectionChunks.push(secHeader, data, pad);
  }

  const body = Buffer.concat(sectionChunks);
  const fileHeader = Buffer.alloc(32, 0);
  fileHeader.write(MSBT_MAGIC, 0, 'ascii');
  fileHeader.writeUInt16BE(le ? 0xfffe : 0xfeff, 8);
  fileHeader.writeUInt8(doc.encoding, 12);
  fileHeader.writeUInt8(doc.version, 13);
  writeU16(fileHeader, doc.rawSections.length, 14, le);
  writeU32(fileHeader, fileHeader.length + body.length, 18, le);

  return Buffer.concat([fileHeader, body]);
}
