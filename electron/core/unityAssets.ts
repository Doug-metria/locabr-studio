import fs from 'node:fs';
import path from 'node:path';

export interface UnityExtractionResult {
  extractedFiles: string[];
  extractedDir: string;
  assetsScanned: number;
  bundlesFound: number;
  compressedBundles: number;
  stringsFound: number;
  warnings: string[];
}

const STREAMING_TEXT_EXTS = new Set([
  '.json',
  '.csv',
  '.tsv',
  '.xml',
  '.srt',
  '.vtt',
  '.txt',
  '.po',
]);

const SKIP_STRING_RE =
  /^(?:UnityEngine|UnityEditor|System\.|Microsoft\.|TMPro|Newtonsoft|Assembly-|mscorlib|globalgamemanagers|sharedassets|resources\.assets|__|[0-9a-f]{8}-[0-9a-f]{4}-|http:|https:|file:|www\.|Assets\/|Packages\/|Library\/|StreamingAssets\/|Shader|Hidden\/|Legacy Shaders|Sprites\/|UI\/|Standard|Mobile\/|Particles\/|Skybox\/|GUI\/)/i;

function isLikelyGameText(s: string): boolean {
  const trimmed = s.trim();
  if (trimmed.length < 4 || trimmed.length > 500) return false;
  if (!/[A-Za-zÀ-ÿ\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af]/.test(trimmed)) return false;
  if (SKIP_STRING_RE.test(trimmed)) return false;
  // Reject file paths, extensions, GUIDs, control chars
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(trimmed)) return false;
  if (/\\|\.(?:png|jpg|jpeg|webp|tga|psd|mp3|wav|ogg|mp4|webm|avi|mov|prefab|mat|asset|controller|anim|shader|ttf|otf|dll|exe|so|bundle|meta|cs|js)$/i.test(trimmed)) {
    return false;
  }
  if (/^[A-Za-z0-9_./:-]+$/.test(trimmed)) {
    // Allow single real words only if Capitalized normal word (not snake_case / UPPER_SNAKE / camelCase)
    if (/_/.test(trimmed) || /[./:]/.test(trimmed)) return false;
    if (/^[a-z]/.test(trimmed)) return false;
    if (trimmed.length > 22) return false;
    if (/[a-z][A-Z]/.test(trimmed)) return false;
    if (!/^[A-Z][a-z]+$/.test(trimmed)) return false;
    // Skip common Unity component/property single words
    if (
      /^(?:Transform|Camera|Canvas|Button|Image|Text|Panel|Light|Audio|Color|Scale|Speed|Width|Height|Depth|Value|Index|Count|Order|Layer|Alpha|Float|Point|Angle|Start|Pause|Close|Clear|Reset|Debug|Error|Empty|False|Input|Event|State|Group|Child|Mouse|Touch|Frame|Blend|Clamp|Pivot|Align|Title|Items|Asset|Sound|Music|Video|Movie|Scene|World|Space|Local|Force|Noise|Curve|Shape|Trail|Mesh|Bone|Skin|Clip|Play|Stop|Loop|Mute|None|Null|True|Type|Name|Data|Info|List|Mode|Path|Size|Time|Hash|Seed|Mask|Blur|Glow|Fade|Move|Jump|Walk|Idle|Hurt|Dead|Fall|Turn|Look|Open|Lock|Save|Load|Back|Next|Menu|Help|Info|Copy|Drag|Drop|Bind|Show|Hide|Root|Main|Core|Base|Auto|Unit|Part|Node|Slot|Pool|Grid|Cell|Card|Icon|Font|Rect|Edge|Line|Face|Body|Head|Hand|Foot|Left|Right)$/.test(
        trimmed
      )
    ) {
      return false;
    }
    return false; // Prefer sentences/phrases (with space) from raw binary assets to avoid noise
  }
  // Must have at least one space (real phrase/dialogue/menu label)
  if (!/\s/.test(trimmed)) return false;
  // Require mostly printable characters
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;
  // Reject code/CSS/shader/SQL fragments
  if (/[{};]{2,}|=>|==|!=|&&|\|\||#include|#define|void\s+\w+\(|float[234]\b|vec[234]\b|SELECT\s+.*FROM/i.test(trimmed)) {
    return false;
  }
  return true;
}

function extractAlignedUtf8Strings(buf: Buffer, maxStrings = 4000): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const limit = buf.length - 8;

  for (let off = 0; off < limit && out.length < maxStrings; off += 4) {
    const len = buf.readUInt32LE(off);
    if (len < 6 || len > 512 || off + 4 + len > buf.length) continue;

    // Quick printable ASCII/UTF-8 start byte check
    const first = buf[off + 4];
    if (first < 0x20 || first === 0x7f) continue;

    const slice = buf.subarray(off + 4, off + 4 + len);
    // Reject NUL bytes inside string
    if (slice.indexOf(0) !== -1) continue;

    let decoded = '';
    try {
      decoded = slice.toString('utf8');
    } catch {
      continue;
    }

    // Skip invalid UTF-8 replacement chars
    if (decoded.includes('\uFFFD')) continue;
    // Skip duplicate or non-game strings
    const clean = decoded.trim();
    if (seen.has(clean)) continue;
    if (!isLikelyGameText(clean)) continue;

    // Verify 4-byte padding is zeros (strong Unity SerializedFile signal)
    const pad = (4 - (len % 4)) % 4;
    let padOk = true;
    for (let p = 0; p < pad; p++) {
      const idx = off + 4 + len + p;
      if (idx < buf.length && buf[idx] !== 0) {
        padOk = false;
        break;
      }
    }
    if (!padOk) continue;

    seen.add(clean);
    out.push(clean);
    // Advance past this string so we don't re-read inside it
    off += 4 + len + pad - 4;
  }

  return out;
}

export function extractUnityTexts(gameFolder: string): UnityExtractionResult {
  const extractedDir = path.join(gameFolder, '.locabr_extracted', 'unity');
  fs.mkdirSync(extractedDir, { recursive: true });

  const warnings: string[] = [];
  const extractedFiles: string[] = [];
  let assetsScanned = 0;
  let bundlesFound = 0;
  let compressedBundles = 0;
  const gathered: Record<string, string> = {};
  let stringsFound = 0;

  // Locate *_Data folder
  let dataDir: string | null = null;
  try {
    const top = fs.readdirSync(gameFolder, { withFileTypes: true });
    for (const item of top) {
      if (item.isDirectory() && item.name.toLowerCase().endsWith('_data')) {
        dataDir = path.join(gameFolder, item.name);
        break;
      }
    }
  } catch {
    warnings.push('Não foi possível ler a pasta do jogo.');
  }

  const scanRoot = dataDir || gameFolder;

  // 1. Copy readable localization/subtitle files from StreamingAssets / Resources
  const walkCopyText = (dir: string, depth: number) => {
    if (depth > 6 || !fs.existsSync(dir)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (/^(?:managed|monobleedingedge|il2cpp_data|plugins)$/i.test(entry.name)) continue;
        walkCopyText(full, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (STREAMING_TEXT_EXTS.has(ext)) {
          const base = entry.name.toLowerCase();
          if (/steamworks|license|readme|changelog|thirdparty|configs\.(app|user|main|overlay)/i.test(base)) {
            continue;
          }
          const stat = fs.statSync(full);
          if (stat.size > 0 && stat.size <= 16 * 1024 * 1024) {
            const rel = path.relative(scanRoot, full).replace(/\\/g, '_');
            const dst = path.join(extractedDir, rel);
            fs.copyFileSync(full, dst);
            extractedFiles.push(dst);
          }
        }
      }
    }
  };

  const streamingDir = path.join(scanRoot, 'StreamingAssets');
  if (fs.existsSync(streamingDir)) {
    walkCopyText(streamingDir, 0);
  }

  // 2. Scan uncompressed Unity .assets files (resources.assets, sharedassets*.assets) & check .bundle
  const walkAssets = (dir: string, depth: number) => {
    if (depth > 6 || !fs.existsSync(dir)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (/^(?:managed|monobleedingedge|il2cpp_data|plugins)$/i.test(entry.name)) continue;
        walkAssets(full, depth + 1);
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (lower.endsWith('.bundle')) {
          bundlesFound++;
          try {
            const fd = fs.openSync(full, 'r');
            const hdr = Buffer.alloc(64);
            fs.readSync(fd, hdr, 0, 64, 0);
            fs.closeSync(fd);
            if (hdr.subarray(0, 7).toString('ascii') === 'UnityFS') {
              compressedBundles++;
            }
          } catch {
            // ignore
          }
          continue;
        }
        if (
          lower === 'resources.assets' ||
          /^sharedassets\d+\.assets$/.test(lower)
        ) {
          const stat = fs.statSync(full);
          if (stat.size <= 0 || stat.size > 128 * 1024 * 1024) {
            warnings.push(`Arquivo ${entry.name} ignorado por ser muito grande (>128 MB).`);
            continue;
          }
          assetsScanned++;
          try {
            const buf = fs.readFileSync(full);
            const found = extractAlignedUtf8Strings(buf, 5000);
            const prefix = entry.name.replace(/\.assets$/i, '');
            found.forEach((txt, i) => {
              gathered[`${prefix}::${String(i + 1).padStart(4, '0')}`] = txt;
              stringsFound++;
            });
          } catch {
            warnings.push(`Não foi possível ler ${entry.name}.`);
          }
        }
      }
    }
  };

  walkAssets(scanRoot, 0);

  if (stringsFound > 0) {
    const outJson = path.join(extractedDir, 'unity_extracted_texts.json');
    fs.writeFileSync(outJson, JSON.stringify(gathered, null, 2), 'utf8');
    extractedFiles.push(outJson);
  }

  if (compressedBundles > 0) {
    warnings.push(
      `Foram encontrados ${compressedBundles} pacote(s) .bundle compactado(s) (UnityFS). Para extrair e re-injetar textos de bundles compactados ou jogos Unity/FMV (como Five Hearts Under One Roof), recomendamos UABEA / AssetStudio (para exportar em .json/.csv e abrir aqui) ou XUnity.AutoTranslator.`
    );
  } else if (extractedFiles.length === 0) {
    warnings.push(
      'Nenhum texto legível encontrado nos arquivos .assets soltos. Use UABEA ou AssetStudio para exportar os TextAssets/legendas da Unity em .json/.csv/.srt e selecione a pasta extraída no LocaBR.'
    );
  }

  return {
    extractedFiles,
    extractedDir,
    assetsScanned,
    bundlesFound,
    compressedBundles,
    stringsFound,
    warnings,
  };
}
