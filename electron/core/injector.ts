import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseCsvLine } from './extractor';
import { parseLocres, serializeLocres } from './locres';
import { parseMsbt, serializeMsbt } from './msbt';
import { parseFmg, serializeFmg } from './fmg';
import { parseBethesdaStrings, serializeBethesdaStrings } from './bethesda';
import { encodeWithTbl, parseTbl } from './tbl';
import type { BackupRecord, InjectResult, LocaBRProject, TranslationEntry } from './types';

function safeResolveInside(rootDir: string, relativePath: string): string | null {
  if (!relativePath || path.isAbsolute(relativePath)) return null;
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, relativePath);
  if (resolvedTarget === resolvedRoot || !resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

function getOrSavePristineSource(gameFolder: string, relPath: string, gameFilePath: string): string {
  const originalsRoot = path.join(gameFolder, '.locabr_originals');
  const pristinePath = safeResolveInside(originalsRoot, relPath);
  if (!pristinePath) return gameFilePath;
  if (!fs.existsSync(pristinePath) && fs.existsSync(gameFilePath)) {
    fs.mkdirSync(path.dirname(pristinePath), { recursive: true });
    fs.copyFileSync(gameFilePath, pristinePath);
  }
  return fs.existsSync(pristinePath) ? pristinePath : gameFilePath;
}

function setValueByPath(obj: any, keyPath: string, value: string): boolean {
  const tokens: (string | number)[] = [];
  const regex = /([^.[\]]+)|\[(\d+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(keyPath)) !== null) {
    if (m[1] !== undefined) tokens.push(m[1]);
    else if (m[2] !== undefined) tokens.push(Number(m[2]));
  }
  if (tokens.length === 0) return false;

  let cur = obj;
  for (let i = 0; i < tokens.length - 1; i++) {
    const t = tokens[i];
    if (cur == null || typeof cur !== 'object' || !(t in cur)) return false;
    cur = cur[t];
  }
  const last = tokens[tokens.length - 1];
  if (cur == null || typeof cur !== 'object') return false;
  cur[last] = value;
  return true;
}

function escapeCsvCell(val: string): string {
  if (val.includes('"') || val.includes(',') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

function escapePo(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\t/g, '\\t').replace(/\n/g, '\\n');
}

function applyEntriesToContent(
  content: string,
  format: TranslationEntry['format'],
  entries: TranslationEntry[]
): { content: string; appliedCount: number } {
  const translated = entries.filter((e) => e.target.trim().length > 0);
  if (translated.length === 0) return { content, appliedCount: 0 };

  let appliedCount = 0;

  if (format === 'json' || format === 'rpgmaker-json') {
    const data = JSON.parse(content);
    for (const entry of translated) {
      if (setValueByPath(data, entry.keyPath, entry.target)) {
        appliedCount++;
      }
    }
    return { content: JSON.stringify(data, null, 2), appliedCount };
  }

  if (format === 'csv') {
    const lines = content.split(/\r?\n/);
    for (const entry of translated) {
      const rowIdx = Number(entry.meta?.rowIndex);
      const tgtCol = Number(entry.meta?.tgtCol);
      if (Number.isNaN(rowIdx) || !lines[rowIdx]) continue;
      const cols = parseCsvLine(lines[rowIdx]);
      if (tgtCol >= 0) {
        cols[tgtCol] = entry.target;
        lines[rowIdx] = cols.map(escapeCsvCell).join(',');
        appliedCount++;
      }
    }
    return { content: lines.join('\n'), appliedCount };
  }

  if (format === 'tsv') {
    const lines = content.split(/\r?\n/);
    for (const entry of translated) {
      const rowIdx = Number(entry.meta?.rowIndex);
      const tgtCol = Number(entry.meta?.tgtCol);
      if (Number.isNaN(rowIdx) || !lines[rowIdx]) continue;
      const cols = lines[rowIdx].split('\t');
      if (tgtCol >= 0) {
        cols[tgtCol] = entry.target.replace(/\t/g, ' ');
        lines[rowIdx] = cols.join('\t');
        appliedCount++;
      }
    }
    return { content: lines.join('\n'), appliedCount };
  }

  if (format === 'ini' || format === 'properties') {
    const lines = content.split(/\r?\n/);
    for (const entry of translated) {
      const lineIdx = Number(entry.meta?.lineIndex);
      const rawKey = String(entry.meta?.rawKey || '');
      if (Number.isNaN(lineIdx) || !lines[lineIdx]) continue;
      const eq = lines[lineIdx].indexOf('=');
      if (eq > 0) {
        const quoted = Boolean(entry.meta?.quoted);
        const outVal = quoted ? `"${entry.target.replace(/"/g, '\\"')}"` : entry.target;
        lines[lineIdx] = `${rawKey}=${outVal}`;
        appliedCount++;
      }
    }
    return { content: lines.join('\n'), appliedCount };
  }

  if (format === 'strings') {
    const lines = content.split(/\r?\n/);
    for (const entry of translated) {
      const lineIdx = Number(entry.meta?.lineIndex);
      const rawKey = String(entry.meta?.rawKey || '');
      if (Number.isNaN(lineIdx) || !lines[lineIdx]) continue;
      const escaped = entry.target.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
      lines[lineIdx] = `"${rawKey}" = "${escaped}";`;
      appliedCount++;
    }
    return { content: lines.join('\n'), appliedCount };
  }

  if (format === 'srt') {
    const lines = content.split(/\r?\n/);
    const sorted = [...translated].sort(
      (a, b) => Number(b.meta?.startLine ?? 0) - Number(a.meta?.startLine ?? 0)
    );
    for (const entry of sorted) {
      const start = Number(entry.meta?.startLine);
      const end = Number(entry.meta?.endLine ?? start);
      if (Number.isNaN(start) || !lines[start]) continue;
      const newLines = entry.target.split(/\r?\n/);
      lines.splice(start, Math.max(1, end - start + 1), ...newLines);
      appliedCount++;
    }
    return { content: lines.join('\n'), appliedCount };
  }

  if (format === 'txt') {
    const lines = content.split(/\r?\n/);
    for (const entry of translated) {
      const lineIdx = Number(entry.meta?.lineIndex);
      if (Number.isNaN(lineIdx) || !lines[lineIdx]) continue;
      lines[lineIdx] = entry.target;
      appliedCount++;
    }
    return { content: lines.join('\n'), appliedCount };
  }

  if (format === 'po') {
    const lines = content.split(/\r?\n/);
    // Process from bottom to top so line indices don't shift
    const sorted = [...translated].sort(
      (a, b) => Number(b.meta?.msgstrLine ?? 0) - Number(a.meta?.msgstrLine ?? 0)
    );
    for (const entry of sorted) {
      const start = Number(entry.meta?.msgstrLine);
      const end = Number(entry.meta?.msgstrEndLine ?? start);
      if (Number.isNaN(start) || !lines[start]) continue;
      const deleteCount = Math.max(1, end - start + 1);
      lines.splice(start, deleteCount, `msgstr "${escapePo(entry.target)}"`);
      appliedCount++;
    }
    return { content: lines.join('\n'), appliedCount };
  }

  if (format === 'xml') {
    let updated = content;
    for (const entry of translated) {
      const escapedTarget = entry.target
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const tag = String(entry.meta?.tag || '');
      if (tag && updated.includes(`>${entry.source}</${tag}>`)) {
        updated = updated.replace(`>${entry.source}</${tag}>`, `>${escapedTarget}</${tag}>`);
        appliedCount++;
      }
    }
    return { content: updated, appliedCount };
  }

  if (format === 'renpy') {
    const lines = content.split(/\r?\n/);
    for (const entry of translated) {
      const lineIdx = Number(entry.meta?.lineIndex);
      if (Number.isNaN(lineIdx) || !lines[lineIdx]) continue;
      const escaped = entry.target.replace(/"/g, '\\"');
      const oldLine = lines[lineIdx];
      const updatedLine = oldLine.replace(/"((?:[^"\\]|\\.)*)"/, `"${escaped}"`);
      if (updatedLine !== oldLine) {
        lines[lineIdx] = updatedLine;
        appliedCount++;
      }
    }
    return { content: lines.join('\n'), appliedCount };
  }

  return { content, appliedCount };
}

export function injectTranslations(
  project: LocaBRProject,
  options: { mode: 'in-place' | 'patch'; createBackup: boolean; patchDir?: string }
): { result: InjectResult; backup?: BackupRecord } {
  const byFile = new Map<string, TranslationEntry[]>();
  for (const entry of project.entries) {
    if (!entry.target.trim()) continue;
    const list = byFile.get(entry.fileRelativePath) ?? [];
    list.push(entry);
    byFile.set(entry.fileRelativePath, list);
  }

  const errors: string[] = [];
  let filesWritten = 0;
  let stringsApplied = 0;
  let backupRecord: BackupRecord | undefined;

  const targetRoot =
    options.mode === 'patch'
      ? options.patchDir || path.join(project.gameFolder, 'locabr_patch')
      : project.gameFolder;

  if (options.mode === 'in-place' && options.createBackup && byFile.size > 0) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const backupDir = path.join(project.gameFolder, '.locabr_backups', stamp);
    fs.mkdirSync(backupDir, { recursive: true });
    let backedUp = 0;

    for (const relPath of byFile.keys()) {
      const src = safeResolveInside(project.gameFolder, relPath);
      const dst = safeResolveInside(backupDir, relPath);
      if (src && dst && fs.existsSync(src)) {
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
        backedUp++;
      }
    }

    backupRecord = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      backupDir,
      fileCount: backedUp,
      label: `Backup automático (${stamp})`,
    };
  }

  for (const [relPath, entries] of byFile.entries()) {
    const gameSrcPath = safeResolveInside(project.gameFolder, relPath);
    const outPath = safeResolveInside(targetRoot, relPath);

    if (!gameSrcPath || !outPath) {
      errors.push(`Caminho inseguro ignorado: ${relPath}`);
      continue;
    }

    try {
      if (!fs.existsSync(gameSrcPath)) {
        errors.push(`Arquivo original não encontrado: ${relPath}`);
        continue;
      }

      // Always read from the pristine baseline copy so applying translations 2x/3x NEVER corrupts .srt/.po
      const srcPath = getOrSavePristineSource(project.gameFolder, relPath, gameSrcPath);

      if (entries[0].format === 'locres') {
        const doc = parseLocres(fs.readFileSync(srcPath));
        const byIndex = new Map<number, string>();
        const byNsKey = new Map<string, string>();
        for (const e of entries) {
          if (!e.target.trim()) continue;
          if (e.meta?.entryIndex !== undefined) {
            byIndex.set(Number(e.meta.entryIndex), e.target);
          }
          const ns = String(e.meta?.namespace ?? '');
          const k = String(e.meta?.key ?? '');
          byNsKey.set(`${ns}::${k}`, e.target);
        }

        let appliedCount = 0;
        doc.entries.forEach((item, idx) => {
          const replacement = byIndex.get(idx) ?? byNsKey.get(`${item.namespace}::${item.key}`);
          if (replacement !== undefined) {
            item.value = replacement;
            appliedCount++;
          }
        });

        const updatedBuf = serializeLocres(doc);
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, updatedBuf);
        filesWritten++;
        stringsApplied += appliedCount;
        continue;
      }

      if (entries[0].format === 'msbt') {
        const doc = parseMsbt(fs.readFileSync(srcPath));
        const byIndex = new Map<number, string>();
        for (const e of entries) {
          if (e.target.trim() && e.meta?.entryIndex !== undefined) {
            byIndex.set(Number(e.meta.entryIndex), e.target);
          }
        }
        let appliedCount = 0;
        doc.entries.forEach((item) => {
          const replacement = byIndex.get(item.index);
          if (replacement !== undefined) {
            item.text = replacement;
            appliedCount++;
          }
        });
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, serializeMsbt(doc));
        filesWritten++;
        stringsApplied += appliedCount;
        continue;
      }

      if (entries[0].format === 'fmg') {
        const doc = parseFmg(fs.readFileSync(srcPath));
        const byId = new Map<number, string>();
        for (const e of entries) {
          if (e.target.trim() && e.meta?.fmgId !== undefined) {
            byId.set(Number(e.meta.fmgId), e.target);
          }
        }
        let appliedCount = 0;
        doc.entries.forEach((item) => {
          const replacement = byId.get(item.id);
          if (replacement !== undefined) {
            item.text = replacement;
            appliedCount++;
          }
        });
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, serializeFmg(doc));
        filesWritten++;
        stringsApplied += appliedCount;
        continue;
      }

      if (entries[0].format === 'bethesda') {
        const kind = relPath.toLowerCase().endsWith('.ilstrings') ? 'ilstrings' : 'dlstrings';
        const doc = parseBethesdaStrings(fs.readFileSync(srcPath), kind);
        const byId = new Map<number, string>();
        for (const e of entries) {
          if (e.target.trim() && e.meta?.bethId !== undefined) {
            byId.set(Number(e.meta.bethId), e.target);
          }
        }
        let appliedCount = 0;
        doc.entries.forEach((item) => {
          const replacement = byId.get(item.id);
          if (replacement !== undefined) {
            item.text = replacement;
            appliedCount++;
          }
        });
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, serializeBethesdaStrings(doc));
        filesWritten++;
        stringsApplied += appliedCount;
        continue;
      }

      if (entries[0].format === 'tbl') {
        const tblPath = String(entries[0].meta?.tblPath || '');
        if (!tblPath || !fs.existsSync(tblPath)) {
          errors.push(`Tabela .tbl não encontrada para ${relPath}`);
          continue;
        }
        const table = parseTbl(fs.readFileSync(tblPath, 'utf8'));
        const romBuf = Buffer.from(fs.readFileSync(srcPath));
        let appliedCount = 0;
        let overflowCount = 0;

        for (const e of entries) {
          if (!e.target.trim()) continue;
          const offset = Number(e.meta?.offset);
          const byteLength = Number(e.meta?.byteLength);
          if (Number.isNaN(offset) || Number.isNaN(byteLength) || byteLength <= 0) continue;
          const { buffer: enc, overflow } = encodeWithTbl(e.target, table, { maxBytes: byteLength });
          if (overflow) overflowCount++;
          enc.copy(romBuf, offset, 0, Math.min(enc.length, byteLength));
          appliedCount++;
        }

        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, romBuf);
        filesWritten++;
        stringsApplied += appliedCount;
        if (overflowCount > 0) {
          errors.push(`Aviso: ${overflowCount} linha(s) em ${relPath} foram cortadas para caber no espaço original da ROM.`);
        }
        continue;
      }

      const originalContent = fs.readFileSync(srcPath, 'utf8');
      const { content: updatedContent, appliedCount } = applyEntriesToContent(
        originalContent,
        entries[0].format,
        entries
      );
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, updatedContent, 'utf8');
      filesWritten++;
      stringsApplied += appliedCount;
    } catch (err) {
      errors.push(`Erro em ${relPath}: ${(err as Error).message}`);
    }
  }

  return {
    result: {
      success: errors.length === 0,
      filesWritten,
      stringsApplied,
      backupDir: backupRecord?.backupDir,
      outputDir: targetRoot,
      errors,
    },
    backup: backupRecord,
  };
}

export function restoreBackup(gameFolder: string, backup: BackupRecord): { restoredFiles: number } {
  let restoredFiles = 0;

  function copyRecursive(srcDir: string, dstDir: string) {
    const items = fs.readdirSync(srcDir, { withFileTypes: true });
    for (const item of items) {
      const srcPath = path.join(srcDir, item.name);
      const dstPath = path.join(dstDir, item.name);
      if (item.isDirectory()) {
        fs.mkdirSync(dstPath, { recursive: true });
        copyRecursive(srcPath, dstPath);
      } else {
        fs.mkdirSync(path.dirname(dstPath), { recursive: true });
        fs.copyFileSync(srcPath, dstPath);
        restoredFiles++;
      }
    }
  }

  if (!fs.existsSync(backup.backupDir)) {
    throw new Error('Pasta de backup não encontrada.');
  }

  copyRecursive(backup.backupDir, gameFolder);
  return { restoredFiles };
}
