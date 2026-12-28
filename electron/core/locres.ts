/**
 * Native Unreal Engine .locres binary reader & writer.
 * Supports Legacy (v0), Compact (v1), Optimized (v2), and Optimized_CityHash64 (v3).
 */

const LOCRES_MAGIC = Buffer.from([
  0x0e, 0x14, 0x74, 0x75, 0x67, 0x4a, 0x03, 0xfc,
  0x4a, 0x15, 0x90, 0x9d, 0xc3, 0x37, 0x7f, 0x1b,
]);

export interface LocresEntry {
  namespace: string;
  key: string;
  hash: number;
  value: string;
  namespaceHash?: number;
  keyHash?: number;
}

export interface LocresDocument {
  version: number; // 0 = Legacy, 1 = Compact, 2 = Optimized, 3 = CityHash64
  entries: LocresEntry[];
}

class BinaryReader {
  private buf: Buffer;
  public offset = 0;

  constructor(buf: Buffer) {
    this.buf = buf;
  }

  get length(): number {
    return this.buf.length;
  }

  readBytes(n: number): Buffer {
    const slice = this.buf.subarray(this.offset, this.offset + n);
    this.offset += n;
    return slice;
  }

  readUInt8(): number {
    const v = this.buf.readUInt8(this.offset);
    this.offset += 1;
    return v;
  }

  readInt32(): number {
    const v = this.buf.readInt32LE(this.offset);
    this.offset += 4;
    return v;
  }

  readUInt32(): number {
    const v = this.buf.readUInt32LE(this.offset);
    this.offset += 4;
    return v;
  }

  readBigUInt64(): bigint {
    const v = this.buf.readBigUInt64LE(this.offset);
    this.offset += 8;
    return v;
  }

  readFString(): string {
    const len = this.readInt32();
    if (len === 0) return '';
    if (len > 0) {
      // UTF-8 / ASCII null-terminated string
      const raw = this.readBytes(len);
      return raw.subarray(0, Math.max(0, len - 1)).toString('utf8');
    }
    // Negative length = UTF-16LE string
    const charCount = -len;
    const raw = this.readBytes(charCount * 2);
    return raw.subarray(0, Math.max(0, (charCount - 1) * 2)).toString('utf16le');
  }
}

class BinaryWriter {
  private chunks: Buffer[] = [];
  private totalLength = 0;

  get offset(): number {
    return this.totalLength;
  }

  writeBytes(buf: Buffer): void {
    this.chunks.push(buf);
    this.totalLength += buf.length;
  }

  writeUInt8(v: number): void {
    const b = Buffer.allocUnsafe(1);
    b.writeUInt8(v, 0);
    this.writeBytes(b);
  }

  writeInt32(v: number): void {
    const b = Buffer.allocUnsafe(4);
    b.writeInt32LE(v, 0);
    this.writeBytes(b);
  }

  writeUInt32(v: number): void {
    const b = Buffer.allocUnsafe(4);
    b.writeUInt32LE(v >>> 0, 0);
    this.writeBytes(b);
  }

  writeBigUInt64(v: bigint): void {
    const b = Buffer.allocUnsafe(8);
    b.writeBigUInt64LE(v, 0);
    this.writeBytes(b);
  }

  writeFString(str: string): void {
    if (!str) {
      this.writeInt32(0);
      return;
    }
    const isAscii = /^[\x00-\x7F]*$/.test(str);
    if (isAscii) {
      const encoded = Buffer.from(str + '\0', 'utf8');
      this.writeInt32(encoded.length);
      this.writeBytes(encoded);
    } else {
      const encoded = Buffer.from(str + '\0', 'utf16le');
      this.writeInt32(-(str.length + 1));
      this.writeBytes(encoded);
    }
  }

  toBuffer(): Buffer {
    return Buffer.concat(this.chunks, this.totalLength);
  }
}

function readLocalizedStringTable(reader: BinaryReader): string[] {
  const count = reader.readInt32();
  const list: string[] = [];
  for (let i = 0; i < count; i++) {
    const text = reader.readFString();
    // Skip refCount (uint32)
    reader.readUInt32();
    list.push(text);
  }
  return list;
}

export function parseLocres(buffer: Buffer): LocresDocument {
  if (buffer.length < 16) {
    throw new Error('Arquivo .locres inválido ou muito pequeno.');
  }

  const reader = new BinaryReader(buffer);
  const header = reader.readBytes(16);

  let version = 0;
  let stringTable: string[] = [];

  if (header.equals(LOCRES_MAGIC)) {
    version = reader.readUInt8();
    if (version < 1 || version > 3) {
      throw new Error(`Versão de .locres não suportada: v${version}`);
    }
    const stringTableOffset = Number(reader.readBigUInt64());
    const savedOffset = reader.offset;
    reader.offset = stringTableOffset;
    stringTable = readLocalizedStringTable(reader);
    reader.offset = savedOffset;
  } else {
    // Legacy format (v0) has no magic bytes
    reader.offset = 0;
    version = 0;
  }

  const entries: LocresEntry[] = [];

  // v2+ stores total entry count before namespaces
  if (version >= 2) {
    reader.readUInt32(); // totalEntries
  }

  const namespaceCount = reader.readUInt32();
  for (let n = 0; n < namespaceCount; n++) {
    const namespaceHash = version >= 2 ? reader.readUInt32() : undefined;
    const namespace = reader.readFString();
    const keyCount = reader.readUInt32();

    for (let k = 0; k < keyCount; k++) {
      const keyHash = version >= 2 ? reader.readUInt32() : undefined;
      const key = reader.readFString();
      const sourceHash = reader.readUInt32();

      let value = '';
      if (version === 0) {
        value = reader.readFString();
      } else {
        const stringIndex = reader.readInt32();
        if (stringIndex >= 0 && stringIndex < stringTable.length) {
          value = stringTable[stringIndex];
        }
      }

      entries.push({ namespace, key, hash: sourceHash, value, namespaceHash, keyHash });
    }
  }

  return { version, entries };
}

/**
 * Serializes a LocresDocument back to binary .locres format (writes v1 Compact or preserves v0 Legacy).
 * v1 Compact is universally supported by Unreal Engine 4.11+ and UE5 with exact Magic + String Table.
 */
export function serializeLocres(doc: LocresDocument): Buffer {
  const byNamespace = new Map<string, LocresEntry[]>();
  for (const entry of doc.entries) {
    const list = byNamespace.get(entry.namespace) ?? [];
    list.push(entry);
    byNamespace.set(entry.namespace, list);
  }

  if (doc.version === 0) {
    const writer = new BinaryWriter();
    writer.writeUInt32(byNamespace.size);
    for (const [ns, list] of byNamespace.entries()) {
      writer.writeFString(ns);
      writer.writeUInt32(list.length);
      for (const item of list) {
        writer.writeFString(item.key);
        writer.writeUInt32(item.hash);
        writer.writeFString(item.value);
      }
    }
    return writer.toBuffer();
  }

  // Build deduplicated string table with ref counts
  const stringMap = new Map<string, { index: number; refCount: number }>();
  const strings: string[] = [];
  const getStringIndex = (val: string): number => {
    const existing = stringMap.get(val);
    if (existing) {
      existing.refCount++;
      return existing.index;
    }
    const index = strings.length;
    strings.push(val);
    stringMap.set(val, { index, refCount: 1 });
    return index;
  };

  // Pre-build body (preserving exact version v2/v3 with totalEntries + namespace/key hashes)
  const outVersion = doc.version >= 2 ? doc.version : 1;
  const body = new BinaryWriter();
  if (outVersion >= 2) {
    body.writeUInt32(doc.entries.length); // totalEntries
  }
  body.writeUInt32(byNamespace.size);
  for (const [ns, list] of byNamespace.entries()) {
    if (outVersion >= 2) {
      body.writeUInt32(list[0]?.namespaceHash ?? 0);
    }
    body.writeFString(ns);
    body.writeUInt32(list.length);
    for (const item of list) {
      if (outVersion >= 2) {
        body.writeUInt32(item.keyHash ?? 0);
      }
      body.writeFString(item.key);
      body.writeUInt32(item.hash);
      body.writeInt32(getStringIndex(item.value));
    }
  }
  const bodyBuf = body.toBuffer();

  // Header: 16 bytes magic + 1 byte version + 8 bytes string table offset
  const headerSize = 16 + 1 + 8;
  const stringTableOffset = BigInt(headerSize + bodyBuf.length);

  const out = new BinaryWriter();
  out.writeBytes(LOCRES_MAGIC);
  out.writeUInt8(outVersion);
  out.writeBigUInt64(stringTableOffset);
  out.writeBytes(bodyBuf);

  // String table
  out.writeInt32(strings.length);
  for (const s of strings) {
    const meta = stringMap.get(s)!;
    out.writeFString(s);
    out.writeUInt32(meta.refCount);
  }

  return out.toBuffer();
}
