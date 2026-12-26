/**
 * Automatic Ren'Py .rpa (RPA-2.0 / RPA-3.0) extractor.
 * Extracts .rpy / .rpym scripts directly from .rpa archives using zero third-party packages.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RpaExtractionResult {
  extractedFiles: string[];
  extractedDir: string;
  rpaCount: number;
  warnings: string[];
}

const PY_EXTRACTOR = `
import sys, os, io, zlib, pickle

class SafeUnpickler(pickle.Unpickler):
    def find_class(self, module, name):
        if (module, name) == ('_codecs', 'encode'):
            return super().find_class(module, name)
        raise pickle.UnpicklingError(f'Bloqueado por seguranca: {module}.{name}')

rpa_path, out_dir = sys.argv[1], os.path.realpath(sys.argv[2])
with open(rpa_path, 'rb') as f:
    header = f.readline().decode('utf-8', errors='ignore').strip()
    parts = header.split()
    if parts[0] == 'RPA-3.0':
        offset = int(parts[1], 16)
        key = int(parts[2], 16)
    elif parts[0] == 'RPA-2.0':
        offset = int(parts[1], 16)
        key = 0
    else:
        print('UNSUPPORTED:' + parts[0])
        sys.exit(0)

    f.seek(offset)
    raw_idx = zlib.decompress(f.read())
    index = SafeUnpickler(io.BytesIO(raw_idx), encoding='bytes').load()
    extracted = []
    for raw_name, entries in index.items():
        name = raw_name.decode('utf-8', errors='ignore') if isinstance(raw_name, bytes) else str(raw_name)
        norm = name.replace('\\\\', '/').lstrip('/')
        if not norm.lower().endswith(('.rpy', '.rpym')):
            continue
        dst = os.path.realpath(os.path.join(out_dir, norm))
        if os.path.commonpath([out_dir, dst]) != out_dir:
            continue
        data = b''
        for item in entries:
            e_off = item[0] ^ key
            e_len = item[1] ^ key
            prefix = item[2] if len(item) >= 3 else b''
            if isinstance(prefix, str):
                prefix = prefix.encode('latin-1')
            f.seek(e_off)
            data += prefix + f.read(e_len - len(prefix))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        with open(dst, 'wb') as out_f:
            out_f.write(data)
        extracted.append(dst)
    print('COUNT:' + str(len(extracted)))
`;

function collectRpyFiles(dir: string): string[] {
  const found: string[] = [];
  if (!fs.existsSync(dir)) return found;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) found.push(...collectRpyFiles(full));
    else if (item.isFile() && /\.(rpy|rpym)$/i.test(item.name)) found.push(full);
  }
  return found;
}

export async function extractRenpyArchives(gameFolder: string): Promise<RpaExtractionResult> {
  const extractedDir = path.join(gameFolder, '.locabr_extracted');
  fs.mkdirSync(extractedDir, { recursive: true });

  const rpaFiles: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 6) return;
    try {
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        if (item.isDirectory()) {
          if (item.name === '.locabr_extracted' || item.name === '.locabr_backups') continue;
          walk(path.join(dir, item.name), depth + 1);
        } else if (item.isFile() && item.name.toLowerCase().endsWith('.rpa')) {
          rpaFiles.push(path.join(dir, item.name));
        }
      }
    } catch {
      // ignore unreadable
    }
  };
  walk(gameFolder, 0);

  const warnings: string[] = [];
  const pythonBins = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
  let workingPy: string | null = null;

  for (const bin of pythonBins) {
    try {
      await execFileAsync(bin, ['--version'], { windowsHide: true, timeout: 5000 });
      workingPy = bin;
      break;
    } catch {
      // try next
    }
  }

  if (!workingPy) {
    warnings.push(
      'Python 3 não encontrado no sistema para extrair arquivos .rpa automaticamente. Instale o Python 3 ou extraia os .rpy com unrpa.'
    );
    return { extractedFiles: [], extractedDir, rpaCount: rpaFiles.length, warnings };
  }

  for (const rpa of rpaFiles) {
    const subOut = path.join(extractedDir, 'game');
    fs.mkdirSync(subOut, { recursive: true });
    try {
      const { stdout } = await execFileAsync(workingPy, ['-c', PY_EXTRACTOR, rpa, subOut], {
        windowsHide: true,
        timeout: 120000,
      });
      if (stdout.includes('UNSUPPORTED:')) {
        warnings.push(`Formato não suportado em ${path.basename(rpa)}: ${stdout.trim()}`);
      }
    } catch (err) {
      warnings.push(`Falha ao extrair ${path.basename(rpa)}: ${(err as Error).message.slice(0, 140)}`);
    }
  }

  const extractedFiles = collectRpyFiles(extractedDir);
  if (extractedFiles.length === 0 && warnings.length === 0) {
    warnings.push('Nenhum script .rpy encontrado dentro dos arquivos .rpa.');
  }

  return { extractedFiles, extractedDir, rpaCount: rpaFiles.length, warnings };
}
