/**
 * Classic ROM-hacking character table (.tbl) decoder & encoder module.
 * Supports PS1, PS2, SNES, GBA, NDS, and Mega Drive uncompressed text blocks.
 *
 * Example .tbl format:
 *   00=A
 *   01=B
 *   20= 
 *   FE=\n
 *   FF=[END]
 */

export interface CharTable {
  hexToChar: Map<string, string>;
  charToHex: Map<string, string>;
  maxByteLen: number;
  endTokenHex?: string;
}

export interface TblStringEntry {
  offset: number;
  byteLength: number;
  text: string;
}

export function parseTbl(content: string): CharTable {
  const hexToChar = new Map<string, string>();
  const charToHex = new Map<string, string>();
  let maxByteLen = 1;
  let endTokenHex: string | undefined;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;

    const hex = line.slice(0, eq).trim().toUpperCase();
    if (!/^[0-9A-F]+$/.test(hex) || hex.length % 2 !== 0) continue;

    let mapped = line.slice(eq + 1);
    if (mapped === '\\n') mapped = '\n';

    hexToChar.set(hex, mapped);
    if (!charToHex.has(mapped)) {
      charToHex.set(mapped, hex);
    }

    const byteLen = hex.length / 2;
    if (byteLen > maxByteLen) maxByteLen = byteLen;
    if (mapped === '[END]' || mapped === '<END>' || mapped === '[00]') {
      endTokenHex = hex;
    }
  }

  return { hexToChar, charToHex, maxByteLen, endTokenHex };
}

export function decodeWithTbl(
  buffer: Buffer,
  table: CharTable,
  options: { startOffset?: number; endOffset?: number; minLength?: number } = {}
): TblStringEntry[] {
  const start = options.startOffset ?? 0;
  const end = options.endOffset ?? buffer.length;
  const minLen = options.minLength ?? 2;
  const entries: TblStringEntry[] = [];

  let cursor = start;
  let segStart = cursor;
  let current = '';

  const flush = (segEnd: number) => {
    const cleaned = current.trim();
    if (cleaned.length >= minLen && /[a-zA-ZÀ-ÿ]/.test(cleaned)) {
      entries.push({
        offset: segStart,
        byteLength: segEnd - segStart,
        text: cleaned,
      });
    }
    current = '';
  };

  while (cursor < end) {
    let matched = false;
    // Try longest hex code first (supports 2-byte / DTE / MTE tables)
    for (let len = table.maxByteLen; len >= 1; len--) {
      if (cursor + len > end) continue;
      const hex = buffer.subarray(cursor, cursor + len).toString('hex').toUpperCase();
      const ch = table.hexToChar.get(hex);
      if (ch === undefined) continue;

      if (hex === table.endTokenHex || ch === '[END]' || ch === '<END>') {
        flush(cursor);
        cursor += len;
        segStart = cursor;
      } else {
        if (!current) segStart = cursor;
        current += ch;
        cursor += len;
      }
      matched = true;
      break;
    }

    if (!matched) {
      flush(cursor);
      cursor += 1;
      segStart = cursor;
    }
  }

  flush(end);
  return entries;
}

export function encodeWithTbl(
  text: string,
  table: CharTable,
  options: { appendEnd?: boolean; maxBytes?: number } = {}
): { buffer: Buffer; overflow: boolean } {
  const bytes: number[] = [];
  let i = 0;

  // Build keys sorted longest-first for DTE/MTE or escape tags
  const sortedKeys = Array.from(table.charToHex.keys()).sort((a, b) => b.length - a.length);

  while (i < text.length) {
    let matched = false;
    for (const k of sortedKeys) {
      if (k.length === 0) continue;
      if (text.startsWith(k, i)) {
        const hex = table.charToHex.get(k)!;
        for (let h = 0; h < hex.length; h += 2) {
          bytes.push(parseInt(hex.slice(h, h + 2), 16));
        }
        i += k.length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      // Fallback: ASCII byte if unmapped
      const code = text.charCodeAt(i);
      bytes.push(code <= 0xff ? code : 0x20);
      i += 1;
    }
  }

  if (options.appendEnd && table.endTokenHex) {
    for (let h = 0; h < table.endTokenHex.length; h += 2) {
      bytes.push(parseInt(table.endTokenHex.slice(h, h + 2), 16));
    }
  }

  const maxBytes = options.maxBytes;
  if (maxBytes !== undefined && bytes.length > maxBytes) {
    return { buffer: Buffer.from(bytes.slice(0, maxBytes)), overflow: true };
  }

  if (maxBytes !== undefined && bytes.length < maxBytes) {
    // Pad remaining space with 0x00 (or end token)
    while (bytes.length < maxBytes) {
      bytes.push(0x00);
    }
  }

  return { buffer: Buffer.from(bytes), overflow: false };
}
