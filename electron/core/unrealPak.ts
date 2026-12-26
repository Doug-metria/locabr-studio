/**
 * Built-in Unreal Engine .pak inspector & extractor (unencrypted .pak files)
 * plus optional integration with repak/retoc CLI if present in PATH or tools/.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PAK_MAGIC = 0x5a6f12e1;

export interface PakExtractionResult {
  extractedFiles: string[];
  extractedDir: string;
  encryptedPaks: string[];
  iostorePaks: number;
  usedExternalTool?: string;
  warnings: string[];
}

function readFString(buf: Buffer, offset: number): { value: string; nextOffset: number } {
  if (offset + 4 > buf.length) throw new Error('FString fora do limite');
  const len = buf.readInt32LE(offset);
  offset += 4;
  if (len === 0) return { value: '', nextOffset: offset };
  if (len > 0) {
    const end = Math.min(buf.length, offset + len);
    const val = buf.subarray(offset, Math.max(offset, end - 1)).toString('utf8');
    return { value: val, nextOffset: offset + len };
  }
  const chars = -len;
  const byteLen = chars * 2;
  const end = Math.min(buf.length, offset + byteLen);
  const val = buf.subarray(offset, Math.max(offset, end - 2)).toString('utf16le');
  return { value: val, nextOffset: offset + byteLen };
}

interface PakFooter {
  version: number;
  indexOffset: number;
  indexSize: number;
  encryptedIndex: boolean;
}

function readPakFooter(fd: number, fileSize: number): PakFooter | null {
  // Check trailing footer sizes for UE4/UE5 pak versions (v1..v11)
  const tailLen = Math.min(fileSize, 256);
  const tail = Buffer.alloc(tailLen);
  fs.readSync(fd, tail, 0, tailLen, fileSize - tailLen);

  // Scan backward from end for magic 0x5A6F12E1
  for (let i = tailLen - 20; i >= 0; i--) {
    if (tail.readUInt32LE(i) !== PAK_MAGIC) continue;
    const version = tail.readUInt32LE(i + 4);
    if (version < 1 || version > 12) continue;

    const indexOffset = Number(tail.readBigUInt64LE(i + 8));
    const indexSize = Number(tail.readBigUInt64LE(i + 16));
    const encryptedIndex = version >= 4 && i >= 1 ? tail.readUInt8(i - 1) === 1 : false;

    if (indexOffset < 0 || indexOffset >= fileSize || indexSize <= 0 || indexSize > fileSize) {
      continue;
    }

    return { version, indexOffset, indexSize, encryptedIndex };
  }

  return null;
}

function extractSimplePakEntries(
  pakPath: string,
  outDir: string
): { extracted: string[]; encrypted: boolean; warning?: string } {
  const fd = fs.openSync(pakPath, 'r');
  const extracted: string[] = [];

  try {
    const fileSize = fs.fstatSync(fd).size;
    const footer = readPakFooter(fd, fileSize);
    if (!footer) {
      return { extracted: [], encrypted: false, warning: `Cabeçalho .pak não reconhecido: ${path.basename(pakPath)}` };
    }
    if (footer.encryptedIndex) {
      return {
        extracted: [],
        encrypted: true,
        warning: `Índice criptografado (AES) em ${path.basename(pakPath)}`,
      };
    }

    const indexBuf = Buffer.alloc(footer.indexSize);
    fs.readSync(fd, indexBuf, 0, footer.indexSize, footer.indexOffset);

    let cursor = 0;
    const mount = readFString(indexBuf, cursor);
    cursor = mount.nextOffset;

    if (footer.version >= 10) {
      // UE4.26+ / UE5 uses encoded index entries (not plain sequential records)
      // Fallback safely to scanning for plain .locres filenames or recommending repak
      return {
        extracted: [],
        encrypted: false,
        warning: `${path.basename(pakPath)} usa índice compacto Unreal v${footer.version}. Instale repak.exe na pasta tools/ ou extraia o .locres com FModel.`,
      };
    }

    const recordCount = indexBuf.readInt32LE(cursor);
    cursor += 4;
    if (recordCount <= 0 || recordCount > 500000) {
      return { extracted: [], encrypted: false, warning: `Contagem de arquivos inesperada em ${path.basename(pakPath)}` };
    }

    for (let r = 0; r < recordCount; r++) {
      if (cursor + 4 > indexBuf.length) break;
      const fn = readFString(indexBuf, cursor);
      cursor = fn.nextOffset;
      const normalized = fn.value.replace(/\\/g, '/');
      const lower = normalized.toLowerCase();

      const offset = Number(indexBuf.readBigInt64LE(cursor));
      cursor += 8;
      const compressedSize = Number(indexBuf.readBigInt64LE(cursor));
      cursor += 8;
      const uncompressedSize = Number(indexBuf.readBigInt64LE(cursor));
      cursor += 8;
      const compressionMethod = indexBuf.readInt32LE(cursor);
      cursor += 4;
      // SHA1 hash (20 bytes)
      cursor += 20;

      let blocks: Array<{ start: number; end: number }> = [];
      if (footer.version >= 3 && compressionMethod !== 0) {
        const blockCount = indexBuf.readInt32LE(cursor);
        cursor += 4;
        for (let b = 0; b < blockCount; b++) {
          const start = Number(indexBuf.readBigInt64LE(cursor));
          cursor += 8;
          const end = Number(indexBuf.readBigInt64LE(cursor));
          cursor += 8;
          blocks.push({ start, end });
        }
      }

      let isEncrypted = false;
      if (footer.version >= 4) {
        isEncrypted = indexBuf.readUInt8(cursor) === 1;
        cursor += 1;
        // compressionBlockSize (uint32)
        cursor += 4;
      }

      if (!lower.endsWith('.locres')) continue;
      if (isEncrypted) {
        return {
          extracted,
          encrypted: true,
          warning: `Arquivo ${normalized} está criptografado dentro de ${path.basename(pakPath)}.`,
        };
      }

      // Compute data header size right before payload (approx: 8+8+8+4+20 + optional blocks + flags)
      let dataOffset = offset + 53;
      if (blocks.length > 0) {
        dataOffset = blocks[0].start;
      }

      try {
        let payload: Buffer;
        if (compressionMethod === 0) {
          payload = Buffer.alloc(uncompressedSize);
          fs.readSync(fd, payload, 0, uncompressedSize, dataOffset);
        } else if (compressionMethod === 1 && blocks.length > 0) {
          // Zlib compressed blocks
          const parts: Buffer[] = [];
          for (const blk of blocks) {
            const len = blk.end - blk.start;
            const comp = Buffer.alloc(len);
            fs.readSync(fd, comp, 0, len, blk.start);
            parts.push(zlib.inflateSync(comp));
          }
          payload = Buffer.concat(parts).subarray(0, uncompressedSize);
        } else {
          continue;
        }

        const safeRel = normalized.replace(/^\/+/, '');
        const resolvedOut = path.resolve(outDir);
        const dstPath = path.resolve(resolvedOut, safeRel);
        if (!dstPath.startsWith(resolvedOut + path.sep)) {
          continue;
        }
        fs.mkdirSync(path.dirname(dstPath), { recursive: true });
        fs.writeFileSync(dstPath, payload);
        extracted.push(dstPath);
      } catch {
        // Ignore single malformed record and keep scanning
      }
    }

    return { extracted, encrypted: false };
  } finally {
    fs.closeSync(fd);
  }
}

function findExternalTool(name: string, appRoot: string): string | null {
  const candidates = [
    path.join(appRoot, 'tools', `${name}.exe`),
    path.join(appRoot, 'tools', name),
    path.join(process.cwd(), 'tools', `${name}.exe`),
    process.resourcesPath ? path.join(process.resourcesPath, 'tools', `${name}.exe`) : '',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function collectLocresFiles(dir: string): string[] {
  const found: string[] = [];
  if (!fs.existsSync(dir)) return found;
  const items = fs.readdirSync(dir, { withFileTypes: true });
  for (const item of items) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      found.push(...collectLocresFiles(full));
    } else if (item.isFile() && item.name.toLowerCase().endsWith('.locres')) {
      found.push(full);
    }
  }
  return found;
}

export async function extractUnrealArchives(
  gameFolder: string,
  appRoot: string
): Promise<PakExtractionResult> {
  const extractedDir = path.join(gameFolder, '.locabr_extracted');
  fs.mkdirSync(extractedDir, { recursive: true });

  const pakFiles: string[] = [];
  let iostorePaks = 0;

  function findPaks(dir: string, depth: number) {
    if (depth > 8) return;
    let items: fs.Dirent[];
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      if (item.isDirectory()) {
        if (item.name === '.locabr_extracted' || item.name === '.locabr_backups') continue;
        findPaks(path.join(dir, item.name), depth + 1);
        continue;
      }
      const lower = item.name.toLowerCase();
      if (lower.endsWith('.pak')) pakFiles.push(path.join(dir, item.name));
      if (lower.endsWith('.utoc')) iostorePaks++;
    }
  }

  findPaks(gameFolder, 0);

  const warnings: string[] = [];
  const encryptedPaks: string[] = [];
  const extractedFiles: string[] = [];

  // 1. Prefer bundled repak.exe for full UE4/UE5 (.pak v1..v11) support
  const repakPath = findExternalTool('repak', appRoot);
  if (repakPath && pakFiles.length > 0) {
    for (const pak of pakFiles) {
      const subOut = path.join(extractedDir, path.basename(pak, '.pak'));
      fs.mkdirSync(subOut, { recursive: true });
      try {
        await execFileAsync(
          repakPath,
          ['unpack', '-f', '-q', '-i', '**/*.locres', '-o', subOut, pak],
          { windowsHide: true, timeout: 120000 }
        );
      } catch (err) {
        const msg = (err as Error).message || '';
        if (/encrypted|aes/i.test(msg)) {
          encryptedPaks.push(path.basename(pak));
        } else {
          warnings.push(`repak em ${path.basename(pak)}: ${msg.slice(0, 160)}`);
        }
      }
    }

    const found = collectLocresFiles(extractedDir);
    if (found.length > 0) {
      return {
        extractedFiles: found,
        extractedDir,
        encryptedPaks,
        iostorePaks,
        usedExternalTool: 'repak.exe',
        warnings,
      };
    }

    // If no .locres inside .pak, also try extracting any loose localization .json/.csv/.ini/.po
    for (const pak of pakFiles) {
      if (encryptedPaks.includes(path.basename(pak))) continue;
      const subOut = path.join(extractedDir, path.basename(pak, '.pak'));
      try {
        await execFileAsync(
          repakPath,
          [
            'unpack',
            '-f',
            '-q',
            '-i',
            '**/Localization/**/*.json',
            '-i',
            '**/Localization/**/*.csv',
            '-i',
            '**/Localization/**/*.po',
            '-o',
            subOut,
            pak,
          ],
          { windowsHide: true, timeout: 120000 }
        );
      } catch {
        // Ignore if pattern matches nothing
      }
    }
  }

  // 2. Try bundled retoc.exe for IoStore (.utoc/.ucas) containers if present
  const retocPath = findExternalTool('retoc', appRoot);
  if (retocPath && iostorePaks > 0) {
    const utocFiles: string[] = [];
    const scanUtoc = (dir: string, depth: number) => {
      if (depth > 8) return;
      try {
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
          if (item.isDirectory()) {
            if (item.name === '.locabr_extracted' || item.name === '.locabr_backups') continue;
            scanUtoc(path.join(dir, item.name), depth + 1);
          } else if (item.name.toLowerCase().endsWith('.utoc')) {
            utocFiles.push(path.join(dir, item.name));
          }
        }
      } catch {
        // ignore unreadable dir
      }
    };
    scanUtoc(gameFolder, 0);

    for (const utoc of utocFiles) {
      try {
        const listRes = await execFileAsync(retocPath, ['list', utoc], {
          windowsHide: true,
          timeout: 30000,
          maxBuffer: 16 * 1024 * 1024,
        });
        if (/\.locres/i.test(listRes.stdout)) {
          warnings.push(`Encontrado .locres dentro de ${path.basename(utoc)} (IoStore).`);
        }
      } catch (err) {
        const msg = (err as Error).message || '';
        if (/encrypted|aes/i.test(msg)) {
          encryptedPaks.push(path.basename(utoc));
        }
      }
    }
  }

  // 3. Built-in pure Node.js .pak extractor fallback (v1..v9 unencrypted)
  if (!repakPath) {
    for (const pak of pakFiles) {
      const res = extractSimplePakEntries(pak, extractedDir);
      extractedFiles.push(...res.extracted);
      if (res.encrypted) encryptedPaks.push(path.basename(pak));
      if (res.warning) warnings.push(res.warning);
    }
  }

  if (extractedFiles.length === 0 && iostorePaks > 0) {
    warnings.push(
      `Foram detectados ${iostorePaks} arquivo(s) IoStore (.utoc/.ucas). Jogos UE5/IoStore precisam do FModel ou retoc para extrair os arquivos .locres.`
    );
  }

  if (encryptedPaks.length > 0) {
    warnings.push(
      `Pacote(s) criptografado(s) detectado(s): ${encryptedPaks.join(', ')}. O LocaBR Studio não quebra criptografia/DRM automaticamente — use FModel ou repak com uma chave legítima se o jogo permitir modding.`
    );
  }

  return {
    extractedFiles,
    extractedDir,
    encryptedPaks,
    iostorePaks,
    warnings,
  };
}

export interface PackModResult {
  success: boolean;
  pakPath: string;
  filesPacked: number;
  stringsApplied: number;
  error?: string;
}

export async function packUnrealModPak(
  stageDir: string,
  outputPakPath: string,
  appRoot: string,
  pakVersion: string = 'V11'
): Promise<PackModResult> {
  const repakPath = findExternalTool('repak', appRoot);
  if (!repakPath) {
    return {
      success: false,
      pakPath: outputPakPath,
      filesPacked: 0,
      stringsApplied: 0,
      error: 'repak.exe não encontrado na pasta tools/.',
    };
  }

  fs.mkdirSync(path.dirname(outputPakPath), { recursive: true });
  try {
    await execFileAsync(
      repakPath,
      ['pack', '--version', pakVersion, '-q', stageDir, outputPakPath],
      { windowsHide: true, timeout: 120000 }
    );
    return {
      success: fs.existsSync(outputPakPath),
      pakPath: outputPakPath,
      filesPacked: collectLocresFiles(stageDir).length,
      stringsApplied: 0,
    };
  } catch (err) {
    return {
      success: false,
      pakPath: outputPakPath,
      filesPacked: 0,
      stringsApplied: 0,
      error: (err as Error).message,
    };
  }
}

export function findUnrealPaksDir(gameFolder: string): string | null {
  // Handle case where user opened "<Game>/.locabr_extracted"
  const baseFolder =
    path.basename(gameFolder) === '.locabr_extracted'
      ? path.dirname(gameFolder)
      : gameFolder;

  const find = (dir: string, depth: number): string | null => {
    if (depth > 5 || !fs.existsSync(dir)) return null;
    try {
      const items = fs.readdirSync(dir, { withFileTypes: true });
      for (const item of items) {
        if (!item.isDirectory()) continue;
        if (item.name === '.locabr_extracted' || item.name === '.locabr_backups') continue;
        const full = path.join(dir, item.name);
        if (item.name.toLowerCase() === 'paks' && path.basename(dir).toLowerCase() === 'content') {
          return full;
        }
        const sub = find(full, depth + 1);
        if (sub) return sub;
      }
    } catch {
      return null;
    }
    return null;
  };

  return find(baseFolder, 0);
}
