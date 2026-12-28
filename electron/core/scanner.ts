import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseLocres } from './locres';
import { parseMsbt } from './msbt';
import { parseFmg } from './fmg';
import { parseBethesdaStrings } from './bethesda';
import type {
  DetectedFile,
  FileFormat,
  PackedArchiveSummary,
  ScanResult,
  SupportedEngine,
} from './types';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  '__pycache__',
  'saves',
  'save',
  'cache',
  'logs',
  'log',
  '.locabr_backups',
  '.locabr_originals',
  'locabr_patch',
  'crashreportclient',
  // Mod loaders / .NET / Unity runtime / redist junk
  'bepinex',
  'melonloader',
  'monobleedingedge',
  'mono',
  'il2cpp_data',
  'managed',
  'dotnet',
  'patchers',
  'redist',
  '_commonredist',
  'directx',
  'vcredist',
  'steamworks',
  'thirdparty',
  'crashhandler',
  'licenses',
  'legal',
  'docs',
  'doc',
  'sdk',
  'tools',
  'updater',
  'cef',
  'swiftshader',
  'shaders',
]);

const IGNORED_INI_FILES = new Set([
  'steam_api.ini',
  'steam_api64.ini',
  'steam_emu.ini',
  'epic_emu.ini',
  'codex.ini',
  'goldberg.ini',
  'configs.app.ini',
  'configs.user.ini',
  'configs.main.ini',
  'configs.overlay.ini',
  'flt.ini',
  'rune.ini',
  'tenoke.ini',
  'engine.ini',
  'gameusersettings.ini',
  'input.ini',
  'scalability.ini',
  'compat.ini',
  'deviceprofiles.ini',
  'lightmass.ini',
  'hardware.ini',
  'editor.ini',
  'editorperprojectusersettings.ini',
  'runtimeoptions.ini',
]);

const TEXT_EXTENSIONS = new Set([
  '.json',
  '.csv',
  '.tsv',
  '.ini',
  '.int',
  '.eng',
  '.loc',
  '.properties',
  '.strings',
  '.po',
  '.xml',
  '.rpy',
  '.locres',
  '.msbt',
  '.fmg',
  '.dlstrings',
  '.ilstrings',
  '.srt',
  '.vtt',
  '.txt',
]);
const MAX_FILE_SIZE_BYTES = 16 * 1024 * 1024; // 16 MB safety limit

function detectEngine(gameFolder: string, packed: PackedArchiveSummary): {
  engine: SupportedEngine;
  label: string;
  confidence: 'alta' | 'média' | 'genérica';
} {
  const exists = (rel: string) => fs.existsSync(path.join(gameFolder, rel));

  // Unreal Engine detection
  if (
    exists('Engine/Binaries') ||
    packed.pakCount > 0 ||
    packed.utocCount > 0 ||
    packed.ucasCount > 0 ||
    packed.locresCount > 0
  ) {
    return {
      engine: 'unreal',
      label: 'Unreal Engine (UE4/UE5)',
      confidence: exists('Engine/Binaries') || packed.locresCount > 0 ? 'alta' : 'média',
    };
  }
  if (exists('data/System.json') && exists('js/rmmz_core.js')) {
    return { engine: 'rpgmaker-mz', label: 'RPG Maker MZ', confidence: 'alta' };
  }
  if (exists('www/data/System.json') && (exists('www/js/rpg_core.js') || exists('Game.exe'))) {
    return { engine: 'rpgmaker-mv', label: 'RPG Maker MV', confidence: 'alta' };
  }
  if (exists('www/data/System.json') || exists('data/System.json')) {
    return { engine: 'rpgmaker-mv', label: 'RPG Maker MV/MZ', confidence: 'média' };
  }
  if (exists('game') && fs.existsSync(path.join(gameFolder, 'renpy'))) {
    return { engine: 'renpy', label: "Ren'Py Visual Novel", confidence: 'alta' };
  }
  if (exists('game/script.rpy') || exists('script.rpy') || (packed.rpaCount ?? 0) > 0) {
    return { engine: 'renpy', label: "Ren'Py Visual Novel", confidence: 'alta' };
  }
  if (exists('project.godot')) {
    return { engine: 'godot', label: 'Godot Engine', confidence: 'alta' };
  }
  // Unity detection (*_Data folder or .assets/.bundle files)
  let hasUnityDataDir = false;
  try {
    hasUnityDataDir = fs
      .readdirSync(gameFolder, { withFileTypes: true })
      .some((e) => e.isDirectory() && e.name.toLowerCase().endsWith('_data'));
  } catch {
    hasUnityDataDir = false;
  }
  if (
    hasUnityDataDir ||
    (packed.unityAssetsCount ?? 0) > 0 ||
    (packed.unityBundlesCount ?? 0) > 0
  ) {
    return {
      engine: 'unity',
      label: 'Unity Engine',
      confidence: hasUnityDataDir ? 'alta' : 'média',
    };
  }

  return {
    engine: 'generic',
    label: 'Arquivos Genéricos (JSON/CSV/INI/PO/XML/RPY/LOCRES)',
    confidence: 'genérica',
  };
}

function classifyFormat(relPath: string, engine: SupportedEngine): FileFormat | null {
  const normalized = relPath.replace(/\\/g, '/').toLowerCase();
  const ext = path.extname(normalized);

  if (ext === '.locres') return 'locres';
  if (ext === '.msbt') return 'msbt';
  if (ext === '.fmg') return 'fmg';
  if (ext === '.dlstrings' || ext === '.ilstrings') return 'bethesda';
  if (ext === '.rpy') return 'renpy';
  if (ext === '.csv') return 'csv';
  if (ext === '.tsv') return 'tsv';
  if (ext === '.ini' || ext === '.int' || ext === '.eng' || ext === '.loc') return 'ini';
  if (ext === '.properties') return 'properties';
  if (ext === '.strings') return 'strings';
  if (ext === '.po') return 'po';
  if (ext === '.xml') return 'xml';
  if (ext === '.srt' || ext === '.vtt') return 'srt';
  if (ext === '.txt') {
    const base = path.basename(normalized);
    if (/^(readme|license|changelog|credits|notice|authors|install|copying|manifest|todo|notes)\.txt$/i.test(base)) {
      return null;
    }
    return 'txt';
  }
  if (ext === '.json') {
    if (
      (engine === 'rpgmaker-mv' || engine === 'rpgmaker-mz') &&
      (normalized.includes('/data/') || normalized.startsWith('data/'))
    ) {
      const base = path.basename(normalized);
      if (
        /^map\d+\.json$/.test(base) ||
        [
          'system.json',
          'actors.json',
          'classes.json',
          'skills.json',
          'items.json',
          'weapons.json',
          'armors.json',
          'enemies.json',
          'states.json',
          'commonevents.json',
        ].includes(base)
      ) {
        return 'rpgmaker-json';
      }
    }
    return 'json';
  }
  return null;
}

function estimateStringsInFile(filePath: string, format: FileFormat): number {
  try {
    if (format === 'locres') {
      const doc = parseLocres(fs.readFileSync(filePath));
      return doc.entries.length;
    }
    if (format === 'msbt') {
      const doc = parseMsbt(fs.readFileSync(filePath));
      return doc.entries.length;
    }
    if (format === 'fmg') {
      const doc = parseFmg(fs.readFileSync(filePath));
      return doc.entries.length;
    }
    if (format === 'bethesda') {
      const kind = filePath.toLowerCase().endsWith('.ilstrings') ? 'ilstrings' : 'dlstrings';
      const doc = parseBethesdaStrings(fs.readFileSync(filePath), kind);
      return doc.entries.length;
    }
    const content = fs.readFileSync(filePath, 'utf8');
    if (format === 'po') {
      return (content.match(/^msgid\s+".+"/gm) || []).length;
    }
    if (format === 'ini' || format === 'properties') {
      return content.split(/\r?\n/).filter((line) => {
        const t = line.trim();
        return t && !t.startsWith(';') && !t.startsWith('#') && !t.startsWith('[') && t.includes('=');
      }).length;
    }
    if (format === 'strings') {
      return (content.match(/^\s*"[^"]+"\s*=\s*"[^"]*"/gm) || []).length;
    }
    if (format === 'srt') {
      return (content.match(/-->/g) || []).length;
    }
    if (format === 'txt') {
      return content.split(/\r?\n/).filter((l) => l.trim() && /[a-zA-ZÀ-ÿ]/.test(l)).length;
    }
    if (format === 'csv' || format === 'tsv') {
      return Math.max(0, content.split(/\r?\n/).filter((l) => l.trim()).length - 1);
    }
    if (format === 'renpy') {
      return (content.match(/^\s*(?:[a-zA-Z0-9_]+\s+)?"[^"]+"/gm) || []).length;
    }
    if (format === 'xml') {
      return (content.match(/>[^<\r\n]+</g) || []).length;
    }
    return Math.max(0, (content.match(/:\s*"[^"\r\n]{2,}"/g) || []).length);
  } catch {
    return 0;
  }
}

function shouldSkipJsonFile(relPath: string): boolean {
  const base = path.basename(relPath).toLowerCase();
  return (
    [
      'package.json',
      'package-lock.json',
      'tsconfig.json',
      'manifest.json',
      'animations.json',
      'tilesets.json',
      'mapinfos.json',
      'settings.json',
      'config.json',
      'metadata.json',
      'version.json',
    ].includes(base) ||
    base.endsWith('.locabr.json') ||
    base.endsWith('.deps.json') ||
    base.endsWith('.runtimeconfig.json')
  );
}

function shouldSkipXmlFile(fullPath: string, relPath: string): boolean {
  const base = path.basename(relPath).toLowerCase();
  if (
    /(harmony|monomod|newtonsoft|unityengine|microsoft|system\.|bepinex|config|manifest|settings|assembly|policy|licenses|thirdparty|browser|browscap)/.test(
      base
    )
  ) {
    return true;
  }
  // Detect C#/.NET XML documentation files (<doc><assembly>...)
  try {
    const head = fs.readFileSync(fullPath, 'utf8').slice(0, 800);
    if (/<doc>\s*<assembly>/i.test(head) || /<member\s+name="[TMFP]:/i.test(head)) {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function shouldSkipTxtFile(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/').toLowerCase();
  const base = path.basename(normalized);
  if (
    /(steamworks|license|licença|thirdparty|readme|changelog|credits|version|notice|copyright|eula)/.test(
      base
    )
  ) {
    return true;
  }
  if (normalized.includes('/plugins/') || normalized.includes('_data/plugins/')) {
    return true;
  }
  return false;
}

function shouldSkipIniFile(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/').toLowerCase();
  const base = path.basename(normalized);
  if (IGNORED_INI_FILES.has(base)) return true;
  if (/browscap|useragent|uadata|crawlers|bots/.test(base)) return true;
  if (
    normalized.includes('/steamworks/') ||
    normalized.includes('/thirdparty/') ||
    normalized.includes('/binaries/') ||
    normalized.includes('/saved/config/')
  ) {
    return true;
  }
  return false;
}

export function scanGameFolder(gameFolder: string): ScanResult {
  if (!fs.existsSync(gameFolder) || !fs.statSync(gameFolder).isDirectory()) {
    throw new Error('A pasta selecionada não existe ou não é um diretório válido.');
  }

  const warnings: string[] = [];
  const rawFiles: Array<{ fullPath: string; relPath: string; ext: string; size: number }> = [];
  const packed: PackedArchiveSummary = {
    pakCount: 0,
    utocCount: 0,
    ucasCount: 0,
    locresCount: 0,
    rpaCount: 0,
    unityAssetsCount: 0,
    unityBundlesCount: 0,
    samplePaths: [],
  };

  function walk(dir: string, depth: number) {
    if (depth > 8) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      warnings.push(`Sem permissão para ler: ${dir}`);
      return;
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name.toLowerCase())) continue;
        walk(path.join(dir, entry.name), depth + 1);
        continue;
      }

      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      const fullPath = path.join(dir, entry.name);
      const relPath = path.relative(gameFolder, fullPath).replace(/\\/g, '/');

      if (ext === '.pak') {
        packed.pakCount++;
        if (packed.samplePaths.length < 4) packed.samplePaths.push(relPath);
        continue;
      }
      if (ext === '.utoc') {
        packed.utocCount++;
        if (packed.samplePaths.length < 4) packed.samplePaths.push(relPath);
        continue;
      }
      if (ext === '.ucas') {
        packed.ucasCount++;
        continue;
      }
      if (ext === '.rpa') {
        packed.rpaCount = (packed.rpaCount ?? 0) + 1;
        if (packed.samplePaths.length < 4) packed.samplePaths.push(relPath);
        continue;
      }
      if (ext === '.assets') {
        packed.unityAssetsCount = (packed.unityAssetsCount ?? 0) + 1;
        if (packed.samplePaths.length < 4) packed.samplePaths.push(relPath);
        continue;
      }
      if (ext === '.bundle') {
        packed.unityBundlesCount = (packed.unityBundlesCount ?? 0) + 1;
        if (packed.samplePaths.length < 4) packed.samplePaths.push(relPath);
        continue;
      }
      if (ext === '.locres') {
        packed.locresCount++;
      }

      if (!TEXT_EXTENSIONS.has(ext)) continue;

      if (ext === '.json' && shouldSkipJsonFile(relPath)) continue;
      if (ext === '.ini' && shouldSkipIniFile(relPath)) continue;
      if (ext === '.xml' && shouldSkipXmlFile(fullPath, relPath)) continue;
      if (ext === '.txt' && shouldSkipTxtFile(relPath)) continue;

      const stats = fs.statSync(fullPath);
      if (stats.size > MAX_FILE_SIZE_BYTES) {
        warnings.push(`Ignorado (muito grande > 16MB): ${relPath}`);
        continue;
      }

      rawFiles.push({ fullPath, relPath, ext, size: stats.size });
    }
  }

  walk(gameFolder, 0);

  const { engine, label, confidence } = detectEngine(gameFolder, packed);
  const files: DetectedFile[] = [];

  for (const rf of rawFiles) {
    const format = classifyFormat(rf.relPath, engine);
    if (!format) continue;

    const estimatedStrings = estimateStringsInFile(rf.fullPath, format);
    if (estimatedStrings === 0 && format !== 'rpgmaker-json') continue;

    files.push({
      id: crypto.createHash('sha1').update(rf.relPath).digest('hex').slice(0, 12),
      relativePath: rf.relPath,
      absolutePath: rf.fullPath,
      format,
      sizeBytes: rf.size,
      estimatedStrings,
      selected: true,
    });
  }

  files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  // If real game localization files exist, automatically uncheck stray non-localization XML/INI/TXT files
  const isDedicatedGameText = (f: DetectedFile) =>
    ['locres', 'msbt', 'fmg', 'bethesda', 'rpgmaker-json', 'renpy', 'po'].includes(f.format) ||
    /(^|\/)(localiz|locale|lang|language|dialogue|dialog|subtitle|text|msg|story|script)/i.test(
      f.relativePath
    );
  const dedicatedFiles = files.filter(isDedicatedGameText);
  if (dedicatedFiles.length > 0 && dedicatedFiles.length < files.length) {
    for (const f of files) {
      f.selected = isDedicatedGameText(f);
    }
  }

  // Smart auto-selection: when multiple .locres files exist, prefer only English Game.locres
  const locresFiles = files.filter((f) => f.format === 'locres');
  if (locresFiles.length > 1) {
    const isEnglish = (p: string) => /(^|\/)(en|en-us|en_us|eng|english)(\/|$)/i.test(p);
    const isEngineInternal = (p: string) =>
      /(^|\/)(engine|editor|core|plugins\/engine|debugmenu)\//i.test(p) ||
      /(^|\/)(engine|editor|debugmenu)\.locres$/i.test(p);

    const englishLocres = locresFiles.filter((f) => isEnglish(f.relativePath));
    const englishGameLocres = englishLocres.filter((f) => !isEngineInternal(f.relativePath));

    if (englishGameLocres.length > 0) {
      for (const f of locresFiles) {
        f.selected = isEnglish(f.relativePath) && !isEngineInternal(f.relativePath);
      }
      warnings.push(
        `Detectados ${locresFiles.length} arquivos .locres. Selecionamos automaticamente apenas os textos reais do jogo em inglês (${englishGameLocres.length} arquivo(s)), ignorando arquivos internos da engine (Engine.locres) e outros idiomas.`
      );
    } else if (englishLocres.length > 0) {
      for (const f of locresFiles) {
        f.selected = isEnglish(f.relativePath);
      }
      warnings.push(
        `Detectados ${locresFiles.length} arquivos .locres de idiomas diferentes. Selecionamos automaticamente apenas o inglês (${englishLocres.length} arquivo(s)).`
      );
    }
  }

  if (engine === 'unreal' && packed.locresCount === 0 && (packed.pakCount > 0 || packed.utocCount > 0)) {
    warnings.push(
      `Jogo Unreal Engine detectado com ${packed.pakCount} arquivo(s) .pak, ${packed.utocCount} .utoc e ${packed.ucasCount} .ucas. Os diálogos reais estão compactados dentro desses pacotes. Extraia os arquivos .locres (ex.: com FModel ou repak) para uma pasta e abra-a aqui — o LocaBR Studio já lê e re-injeta .locres nativamente!`
    );
  } else if (files.length === 0) {
    warnings.push(
      'Nenhum arquivo de texto traduzível solto (.locres, .json, .csv, .ini, .po, .xml, .rpy) foi encontrado. Arquivos de sistema/Steam (como steam_api.ini) são ignorados automaticamente.'
    );
  }

  const gameName = path.basename(gameFolder) || 'Jogo Sem Nome';
  const hasPacked =
    packed.pakCount > 0 ||
    packed.utocCount > 0 ||
    packed.ucasCount > 0 ||
    packed.locresCount > 0 ||
    (packed.rpaCount ?? 0) > 0;

  return {
    gameFolder,
    gameName,
    engine,
    engineLabel: label,
    engineConfidence: confidence,
    files,
    warnings,
    packedInfo: hasPacked ? packed : undefined,
  };
}
