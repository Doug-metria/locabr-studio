import crypto from 'node:crypto';
import fs from 'node:fs';
import { parseLocres } from './locres';
import { parseMsbt } from './msbt';
import { parseFmg } from './fmg';
import { parseBethesdaStrings } from './bethesda';
import { extractPlaceholders } from './placeholders';
import type { DetectedFile, TranslationEntry } from './types';

function makeId(relPath: string, keyPath: string): string {
  return crypto.createHash('sha1').update(`${relPath}::${keyPath}`).digest('hex').slice(0, 14);
}

function isTranslatableString(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) return false;
  if (/^[a-f0-9-]{24,}$/i.test(trimmed)) return false;
  if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) return false;
  if (/^\d+(\.\d+)?$/.test(trimmed)) return false;
  // Must contain at least one letter
  return /[a-zA-ZÀ-ÿ]/.test(trimmed);
}

// ── Generic JSON ──────────────────────────────────────────────────────────
function extractJson(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const data = JSON.parse(content);

  function visit(node: unknown, keyPath: string) {
    if (typeof node === 'string') {
      if (isTranslatableString(node)) {
        entries.push({
          id: makeId(file.relativePath, keyPath),
          fileRelativePath: file.relativePath,
          format: 'json',
          keyPath,
          source: node,
          target: '',
          status: 'pending',
          placeholders: extractPlaceholders(node),
        });
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, idx) => visit(item, `${keyPath}[${idx}]`));
      return;
    }
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        // Skip obvious technical keys
        if (/^(id|uuid|guid|key|icon|sprite|image|sound|audio|bgm|sfx|se|file|path|url|color|font|version)$/i.test(k)) {
          continue;
        }
        visit(v, keyPath ? `${keyPath}.${k}` : k);
      }
    }
  }

  visit(data, '');
  return entries;
}

// ── RPG Maker MV/MZ JSON ──────────────────────────────────────────────────
const RPG_TRANSLATABLE_FIELDS = new Set([
  'name',
  'nickname',
  'profile',
  'description',
  'message1',
  'message2',
  'message3',
  'message4',
  'gameTitle',
  'currencyUnit',
]);

function extractRpgMakerJson(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const data = JSON.parse(content);
  const fileName = file.relativePath.split('/').pop()?.toLowerCase() || '';

  const push = (keyPath: string, source: string, context?: string, speaker?: string) => {
    if (!isTranslatableString(source)) return;
    entries.push({
      id: makeId(file.relativePath, keyPath),
      fileRelativePath: file.relativePath,
      format: 'rpgmaker-json',
      keyPath,
      source,
      target: '',
      status: 'pending',
      context,
      speaker,
      placeholders: extractPlaceholders(source),
    });
  };

  // System.json
  if (fileName === 'system.json' && data && typeof data === 'object') {
    if (typeof data.gameTitle === 'string') push('gameTitle', data.gameTitle, 'Título do jogo');
    if (typeof data.currencyUnit === 'string') push('currencyUnit', data.currencyUnit, 'Moeda');
    if (data.terms) {
      for (const group of ['basic', 'commands', 'params'] as const) {
        if (Array.isArray(data.terms[group])) {
          data.terms[group].forEach((val: unknown, idx: number) => {
            if (typeof val === 'string') push(`terms.${group}[${idx}]`, val, `Interface (${group})`);
          });
        }
      }
      if (data.terms.messages && typeof data.terms.messages === 'object') {
        for (const [k, v] of Object.entries(data.terms.messages)) {
          if (typeof v === 'string') push(`terms.messages.${k}`, v, 'Mensagem do sistema');
        }
      }
    }
    return entries;
  }

  // Maps (MapXXX.json) & CommonEvents.json
  const handleEventList = (list: unknown[], basePath: string, eventLabel: string) => {
    let i = 0;
    while (i < list.length) {
      const cmd = list[i] as { code?: number; parameters?: unknown[] } | null;
      if (!cmd || !Array.isArray(cmd.parameters)) {
        i++;
        continue;
      }
      // 101 = Show Text header (MZ may have speaker name at parameters[4])
      if (cmd.code === 101) {
        const speaker = typeof cmd.parameters[4] === 'string' ? cmd.parameters[4] : undefined;
        let j = i + 1;
        while (j < list.length) {
          const lineCmd = list[j] as { code?: number; parameters?: unknown[] } | null;
          if (!lineCmd || lineCmd.code !== 401 || !Array.isArray(lineCmd.parameters)) break;
          const text = lineCmd.parameters[0];
          if (typeof text === 'string') {
            push(`${basePath}[${j}].parameters[0]`, text, eventLabel, speaker);
          }
          j++;
        }
        i = j;
        continue;
      }
      // 102 = Show Choices
      if (cmd.code === 102 && Array.isArray(cmd.parameters[0])) {
        cmd.parameters[0].forEach((choice: unknown, idx: number) => {
          if (typeof choice === 'string') {
            push(`${basePath}[${i}].parameters[0][${idx}]`, choice, `${eventLabel} • Escolha`);
          }
        });
      }
      // 405 = Scrolling Text
      if (cmd.code === 405 && typeof cmd.parameters[0] === 'string') {
        push(`${basePath}[${i}].parameters[0]`, cmd.parameters[0], `${eventLabel} • Texto rolante`);
      }
      i++;
    }
  };

  if (fileName.startsWith('map') && Array.isArray(data?.events)) {
    if (typeof data.displayName === 'string' && data.displayName.trim()) {
      push('displayName', data.displayName, 'Nome do mapa');
    }
    data.events.forEach((ev: any, evIdx: number) => {
      if (!ev || !Array.isArray(ev.pages)) return;
      ev.pages.forEach((page: any, pIdx: number) => {
        if (Array.isArray(page?.list)) {
          handleEventList(
            page.list,
            `events[${evIdx}].pages[${pIdx}].list`,
            `${ev.name || `Evento ${evIdx}`} • Pág. ${pIdx + 1}`
          );
        }
      });
    });
    return entries;
  }

  if (fileName === 'commonevents.json' && Array.isArray(data)) {
    data.forEach((ev: any, idx: number) => {
      if (ev && Array.isArray(ev.list)) {
        handleEventList(ev.list, `[${idx}].list`, `Evento Comum: ${ev.name || idx}`);
      }
    });
    return entries;
  }

  // Database arrays (Actors, Items, Skills, Enemies, etc.)
  if (Array.isArray(data)) {
    data.forEach((item: any, idx: number) => {
      if (!item || typeof item !== 'object') return;
      for (const [k, v] of Object.entries(item)) {
        if (RPG_TRANSLATABLE_FIELDS.has(k) && typeof v === 'string') {
          push(`[${idx}].${k}`, v, `${item.name || `ID ${idx}`} • ${k}`);
        }
      }
    });
  }

  return entries;
}

// ── CSV (supports key,source[,target] or id,text) ─────────────────────────
export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function extractCsv(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const lines = content.split(/\r?\n/);
  if (lines.length < 2) return entries;

  const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const keyCol = headers.findIndex((h) => ['key', 'id', 'string_id', 'code'].includes(h));
  let srcCol = headers.findIndex((h) => ['source', 'en', 'english', 'text', 'original', 'dialogue'].includes(h));
  if (srcCol === -1) srcCol = headers.length >= 2 ? 1 : 0;
  const tgtCol = headers.findIndex((h) => ['pt-br', 'pt_br', 'pt', 'translation', 'target', 'portuguese'].includes(h));
  const speakerCol = headers.findIndex((h) => ['speaker', 'character', 'personagem', 'name'].includes(h));

  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cols = parseCsvLine(lines[i]);
    const source = cols[srcCol] ?? '';
    if (!isTranslatableString(source)) continue;
    const key = keyCol >= 0 && cols[keyCol] ? cols[keyCol] : `row_${i}`;
    const existingTarget = tgtCol >= 0 ? cols[tgtCol] ?? '' : '';
    const speaker = speakerCol >= 0 ? cols[speakerCol] : undefined;

    entries.push({
      id: makeId(file.relativePath, `${i}:${key}`),
      fileRelativePath: file.relativePath,
      format: 'csv',
      keyPath: key,
      source,
      target: existingTarget,
      status: existingTarget.trim() ? 'translated' : 'pending',
      speaker: speaker || undefined,
      lineNumber: i + 1,
      placeholders: extractPlaceholders(source),
      meta: { rowIndex: i, srcCol, tgtCol: tgtCol >= 0 ? tgtCol : srcCol },
    });
  }

  return entries;
}

// ── INI ───────────────────────────────────────────────────────────────────
function extractIni(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const lines = content.split(/\r?\n/);
  let currentSection = 'default';

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('#')) return;
    const secMatch = trimmed.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      currentSection = secMatch[1];
      return;
    }
    const eqIndex = rawLine.indexOf('=');
    if (eqIndex <= 0) return;
    const key = rawLine.slice(0, eqIndex).trim();
    const rawVal = rawLine.slice(eqIndex + 1).trim();
    const quoted = rawVal.length >= 2 && rawVal.startsWith('"') && rawVal.endsWith('"');
    const value = quoted ? rawVal.slice(1, -1) : rawVal;
    if (!isTranslatableString(value)) return;

    const keyPath = `${currentSection}.${key}`;
    entries.push({
      id: makeId(file.relativePath, keyPath),
      fileRelativePath: file.relativePath,
      format: 'ini',
      keyPath,
      context: `Seção [${currentSection}]`,
      source: value,
      target: '',
      status: 'pending',
      lineNumber: idx + 1,
      placeholders: extractPlaceholders(value),
      meta: { lineIndex: idx, rawKey: key, quoted },
    });
  });

  return entries;
}

// ── PO (Gettext) ──────────────────────────────────────────────────────────
function unescapePo(str: string): string {
  return str.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\\\/g, '\\');
}

function extractPo(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const lines = content.split(/\r?\n/);

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    const idMatch = line.match(/^msgid\s+"(.*)"$/);
    if (!idMatch) {
      i++;
      continue;
    }

    const startLine = i;
    let source = unescapePo(idMatch[1]);
    i++;
    while (i < lines.length && lines[i].trim().startsWith('"')) {
      const cont = lines[i].trim().match(/^"(.*)"$/);
      if (cont) source += unescapePo(cont[1]);
      i++;
    }

    let target = '';
    let msgstrLine = i;
    if (i < lines.length && lines[i].trim().startsWith('msgstr')) {
      msgstrLine = i;
      const strMatch = lines[i].trim().match(/^msgstr\s+"(.*)"$/);
      if (strMatch) target = unescapePo(strMatch[1]);
      i++;
      while (i < lines.length && lines[i].trim().startsWith('"')) {
        const cont = lines[i].trim().match(/^"(.*)"$/);
        if (cont) target += unescapePo(cont[1]);
        i++;
      }
    }

    if (source.trim() && isTranslatableString(source)) {
      entries.push({
        id: makeId(file.relativePath, `po_${startLine}`),
        fileRelativePath: file.relativePath,
        format: 'po',
        keyPath: `L${startLine + 1}`,
        source,
        target,
        status: target.trim() ? 'translated' : 'pending',
        lineNumber: startLine + 1,
        placeholders: extractPlaceholders(source),
        meta: { msgstrLine, msgstrEndLine: i - 1 },
      });
    }
  }

  return entries;
}

// ── XML (simple text-node extractor) ──────────────────────────────────────
function extractXml(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const tagRegex = /<([a-zA-Z0-9_:-]+)([^>]*)>([^<]+)<\/\1>/g;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tagRegex.exec(content)) !== null) {
    const tag = match[1];
    const attrs = match[2];
    const value = match[3].trim();
    if (!isTranslatableString(value)) continue;
    const keyAttr = attrs.match(/(?:name|id|key)="([^"]+)"/i)?.[1];
    const keyPath = keyAttr ? `${tag}#${keyAttr}` : `${tag}[${idx}]`;

    entries.push({
      id: makeId(file.relativePath, `${idx}:${keyPath}`),
      fileRelativePath: file.relativePath,
      format: 'xml',
      keyPath,
      source: value,
      target: '',
      status: 'pending',
      placeholders: extractPlaceholders(value),
      meta: { matchIndex: idx, start: match.index, length: match[0].length, tag },
    });
    idx++;
  }

  return entries;
}

// ── Ren'Py (.rpy) ─────────────────────────────────────────────────────────
function extractRenpy(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const lines = content.split(/\r?\n/);

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('image ') || trimmed.startsWith('define ')) {
      return;
    }

    // Character dialogue: e "Hello {player}!"
    const dlgMatch = rawLine.match(/^(\s*)([a-zA-Z_][a-zA-Z0-9_]*)\s+"((?:[^"\\]|\\.)*)"(\s*.*)$/);
    if (dlgMatch && !['label', 'scene', 'show', 'play', 'stop', 'voice', 'return', 'jump', 'call'].includes(dlgMatch[2])) {
      const speaker = dlgMatch[2];
      const text = dlgMatch[3].replace(/\\"/g, '"');
      if (isTranslatableString(text)) {
        entries.push({
          id: makeId(file.relativePath, `L${idx + 1}`),
          fileRelativePath: file.relativePath,
          format: 'renpy',
          keyPath: `L${idx + 1}`,
          speaker,
          context: "Diálogo Ren'Py",
          source: text,
          target: '',
          status: 'pending',
          lineNumber: idx + 1,
          placeholders: extractPlaceholders(text),
          meta: { lineIndex: idx, kind: 'dialogue', speaker },
        });
      }
      return;
    }

    // Narration: "It was a dark night."
    const narrMatch = rawLine.match(/^(\s*)"((?:[^"\\]|\\.)*)"(\s*.*)$/);
    if (narrMatch) {
      const text = narrMatch[2].replace(/\\"/g, '"');
      if (isTranslatableString(text)) {
        entries.push({
          id: makeId(file.relativePath, `L${idx + 1}`),
          fileRelativePath: file.relativePath,
          format: 'renpy',
          keyPath: `L${idx + 1}`,
          context: "Narração Ren'Py",
          source: text,
          target: '',
          status: 'pending',
          lineNumber: idx + 1,
          placeholders: extractPlaceholders(text),
          meta: { lineIndex: idx, kind: 'narration' },
        });
      }
    }
  });

  return entries;
}

function extractLocresFile(file: DetectedFile): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const doc = parseLocres(fs.readFileSync(file.absolutePath));

  doc.entries.forEach((item, idx) => {
    if (!isTranslatableString(item.value)) return;
    const keyPath = item.namespace ? `${item.namespace}::${item.key}` : item.key;
    entries.push({
      id: makeId(file.relativePath, `${idx}:${keyPath}`),
      fileRelativePath: file.relativePath,
      format: 'locres',
      keyPath,
      context: item.namespace ? `Namespace: ${item.namespace}` : 'Unreal Engine .locres',
      source: item.value,
      target: '',
      status: 'pending',
      placeholders: extractPlaceholders(item.value),
      meta: {
        locresVersion: doc.version,
        namespace: item.namespace,
        key: item.key,
        entryIndex: idx,
      },
    });
  });

  return entries;
}

function extractMsbtFile(file: DetectedFile): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const doc = parseMsbt(fs.readFileSync(file.absolutePath));

  doc.entries.forEach((item) => {
    if (!isTranslatableString(item.text)) return;
    entries.push({
      id: makeId(file.relativePath, `${item.index}:${item.label}`),
      fileRelativePath: file.relativePath,
      format: 'msbt',
      keyPath: item.label,
      context: 'Nintendo 3DS/Wii U/Switch (.msbt)',
      source: item.text,
      target: '',
      status: 'pending',
      placeholders: extractPlaceholders(item.text),
      meta: { entryIndex: item.index, label: item.label },
    });
  });

  return entries;
}

function extractTsv(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const lines = content.split(/\r?\n/);
  if (lines.length < 2) return entries;
  const headers = lines[0].split('\t').map((h) => h.trim().toLowerCase());
  const keyCol = headers.findIndex((h) => ['key', 'id', 'code'].includes(h));
  let srcCol = headers.findIndex((h) => ['source', 'en', 'english', 'text', 'original'].includes(h));
  if (srcCol === -1) srcCol = headers.length >= 2 ? 1 : 0;
  const tgtCol = headers.findIndex((h) => ['pt-br', 'pt_br', 'pt', 'translation', 'target'].includes(h));

  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cols = lines[i].split('\t');
    const source = cols[srcCol] ?? '';
    if (!isTranslatableString(source)) continue;
    const key = keyCol >= 0 && cols[keyCol] ? cols[keyCol] : `row_${i}`;
    entries.push({
      id: makeId(file.relativePath, `${i}:${key}`),
      fileRelativePath: file.relativePath,
      format: 'tsv',
      keyPath: key,
      source,
      target: tgtCol >= 0 ? cols[tgtCol] ?? '' : '',
      status: tgtCol >= 0 && cols[tgtCol]?.trim() ? 'translated' : 'pending',
      lineNumber: i + 1,
      placeholders: extractPlaceholders(source),
      meta: { rowIndex: i, tgtCol: tgtCol >= 0 ? tgtCol : srcCol },
    });
  }
  return entries;
}

function extractProperties(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  content.split(/\r?\n/).forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) return;
    const eq = rawLine.indexOf('=');
    if (eq <= 0) return;
    const key = rawLine.slice(0, eq).trim();
    const val = rawLine.slice(eq + 1).trim();
    if (!isTranslatableString(val)) return;
    entries.push({
      id: makeId(file.relativePath, key),
      fileRelativePath: file.relativePath,
      format: 'properties',
      keyPath: key,
      source: val,
      target: '',
      status: 'pending',
      lineNumber: idx + 1,
      placeholders: extractPlaceholders(val),
      meta: { lineIndex: idx, rawKey: key },
    });
  });
  return entries;
}

function extractStringsFile(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  content.split(/\r?\n/).forEach((rawLine, idx) => {
    const m = rawLine.match(/^\s*"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"\s*;/);
    if (!m) return;
    const key = m[1];
    const val = m[2].replace(/\\"/g, '"').replace(/\\n/g, '\n');
    if (!isTranslatableString(val)) return;
    entries.push({
      id: makeId(file.relativePath, key),
      fileRelativePath: file.relativePath,
      format: 'strings',
      keyPath: key,
      source: val,
      target: '',
      status: 'pending',
      lineNumber: idx + 1,
      placeholders: extractPlaceholders(val),
      meta: { lineIndex: idx, rawKey: key },
    });
  });
  return entries;
}

function extractSrt(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const lines = content.split(/\r?\n/);
  let i = 0;
  let cue = 1;
  while (i < lines.length) {
    if (!lines[i].includes('-->')) {
      i++;
      continue;
    }
    const timeLine = lines[i].trim();
    const startLine = i + 1;
    const textLines: string[] = [];
    i++;
    while (i < lines.length && lines[i].trim() !== '') {
      textLines.push(lines[i]);
      i++;
    }
    const endLine = i - 1;
    const source = textLines.join('\n').trim();
    if (isTranslatableString(source)) {
      entries.push({
        id: makeId(file.relativePath, `cue_${cue}`),
        fileRelativePath: file.relativePath,
        format: 'srt',
        keyPath: `Legenda #${cue}`,
        context: timeLine,
        source,
        target: '',
        status: 'pending',
        lineNumber: startLine + 1,
        placeholders: extractPlaceholders(source),
        meta: { startLine, endLine },
      });
    }
    cue++;
  }
  return entries;
}

function extractPlainTxt(file: DetectedFile, content: string): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  content.split(/\r?\n/).forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!isTranslatableString(trimmed)) return;
    entries.push({
      id: makeId(file.relativePath, `L${idx + 1}`),
      fileRelativePath: file.relativePath,
      format: 'txt',
      keyPath: `L${idx + 1}`,
      source: trimmed,
      target: '',
      status: 'pending',
      lineNumber: idx + 1,
      placeholders: extractPlaceholders(trimmed),
      meta: { lineIndex: idx },
    });
  });
  return entries;
}

function extractFmgFile(file: DetectedFile): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const doc = parseFmg(fs.readFileSync(file.absolutePath));

  doc.entries.forEach((item) => {
    if (!isTranslatableString(item.text)) return;
    entries.push({
      id: makeId(file.relativePath, `fmg_${item.id}`),
      fileRelativePath: file.relativePath,
      format: 'fmg',
      keyPath: `ID #${item.id}`,
      context: 'FromSoftware (.fmg — Bloodborne/Souls/Elden Ring)',
      source: item.text,
      target: '',
      status: 'pending',
      placeholders: extractPlaceholders(item.text),
      meta: { fmgId: item.id },
    });
  });

  return entries;
}

function extractBethesdaFile(file: DetectedFile): TranslationEntry[] {
  const entries: TranslationEntry[] = [];
  const kind = file.relativePath.toLowerCase().endsWith('.ilstrings') ? 'ilstrings' : 'dlstrings';
  const doc = parseBethesdaStrings(fs.readFileSync(file.absolutePath), kind);

  doc.entries.forEach((item) => {
    if (!isTranslatableString(item.text)) return;
    entries.push({
      id: makeId(file.relativePath, `beth_${item.id}`),
      fileRelativePath: file.relativePath,
      format: 'bethesda',
      keyPath: `ID #${item.id}`,
      context: `Bethesda (.${kind} — Skyrim/Fallout/Starfield)`,
      source: item.text,
      target: '',
      status: 'pending',
      placeholders: extractPlaceholders(item.text),
      meta: { bethId: item.id, kind },
    });
  });

  return entries;
}

export function extractStringsFromFiles(files: DetectedFile[]): TranslationEntry[] {
  const allEntries: TranslationEntry[] = [];

  for (const file of files) {
    if (!file.selected) continue;

    if (file.format === 'locres') {
      allEntries.push(...extractLocresFile(file));
      continue;
    }
    if (file.format === 'msbt') {
      allEntries.push(...extractMsbtFile(file));
      continue;
    }
    if (file.format === 'fmg') {
      allEntries.push(...extractFmgFile(file));
      continue;
    }
    if (file.format === 'bethesda') {
      allEntries.push(...extractBethesdaFile(file));
      continue;
    }

    const content = fs.readFileSync(file.absolutePath, 'utf8');

    switch (file.format) {
      case 'json':
        allEntries.push(...extractJson(file, content));
        break;
      case 'rpgmaker-json':
        allEntries.push(...extractRpgMakerJson(file, content));
        break;
      case 'csv':
        allEntries.push(...extractCsv(file, content));
        break;
      case 'tsv':
        allEntries.push(...extractTsv(file, content));
        break;
      case 'ini':
        allEntries.push(...extractIni(file, content));
        break;
      case 'properties':
        allEntries.push(...extractProperties(file, content));
        break;
      case 'strings':
        allEntries.push(...extractStringsFile(file, content));
        break;
      case 'po':
        allEntries.push(...extractPo(file, content));
        break;
      case 'xml':
        allEntries.push(...extractXml(file, content));
        break;
      case 'renpy':
        allEntries.push(...extractRenpy(file, content));
        break;
      case 'srt':
        allEntries.push(...extractSrt(file, content));
        break;
      case 'txt':
        allEntries.push(...extractPlainTxt(file, content));
        break;
    }
  }

  return allEntries;
}
