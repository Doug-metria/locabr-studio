import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { scanGameFolder } from './core/scanner';
import { extractStringsFromFiles } from './core/extractor';
import { injectTranslations, restoreBackup } from './core/injector';
import { translateEntries } from './core/translator';
import { extractUnrealArchives, findUnrealPaksDir, packUnrealModPak } from './core/unrealPak';
import { extractRenpyArchives } from './core/renpyRpa';
import { extractUnityTexts } from './core/unityAssets';
import { decodeWithTbl, parseTbl } from './core/tbl';
import crypto from 'node:crypto';
import {
  buildCommunityPatch,
  loadTranslationMemory,
  mergeCommunityPatch,
  saveTranslationMemory,
} from './core/communityPatch';
import {
  addRecentProject,
  getAutosavePath,
  loadProjectFromFile,
  loadRecentProjects,
  loadSettings,
  projectToCsv,
  saveProjectToFile,
  saveSettings,
} from './core/projectStore';
import type {
  AppSettings,
  BackupRecord,
  CommunityPatchFile,
  DetectedFile,
  LocaBRProject,
  TranslateBatchRequest,
} from './core/types';

let mainWindow: BrowserWindow | null = null;
let cancelTranslationFlag = false;

function getSampleGamePath(): string {
  const candidates = [
    path.join(app.getAppPath(), 'sample-game'),
    path.join(process.cwd(), 'sample-game'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#05070c',
    title: 'LocaBR Studio',
    frame: false,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });
  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle('dialog:selectFolder', async (_event, title?: string) => {
    const result = await dialog.showOpenDialog({
      title: title || 'Selecione a pasta do jogo',
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(
    'dialog:selectFile',
    async (_event, title?: string, filters?: Electron.FileFilter[]) => {
      const result = await dialog.showOpenDialog({
        title: title || 'Selecione um arquivo',
        properties: ['openFile'],
        filters: filters || [{ name: 'Todos os arquivos', extensions: ['*'] }],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      return result.filePaths[0];
    }
  );

  ipcMain.handle('tbl:extract', (_event, romPath: string, tblPath: string, minLength = 3) => {
    const romBuf = fs.readFileSync(romPath);
    const tblContent = fs.readFileSync(tblPath, 'utf8');
    const table = parseTbl(tblContent);
    const decoded = decodeWithTbl(romBuf, table, { minLength });
    const relName = path.basename(romPath);

    return decoded.map((item, idx) => ({
      id: crypto.createHash('sha1').update(`${relName}:${item.offset}`).digest('hex').slice(0, 14),
      fileRelativePath: relName,
      format: 'tbl' as const,
      keyPath: `0x${item.offset.toString(16).toUpperCase()}`,
      context: `ROM + .tbl (${item.byteLength} bytes)`,
      source: item.text,
      target: '',
      status: 'pending' as const,
      placeholders: [],
      meta: {
        offset: item.offset,
        byteLength: item.byteLength,
        tblPath,
        index: idx,
      },
    }));
  });

  ipcMain.handle('app:getSampleGamePath', () => getSampleGamePath());

  ipcMain.handle('shell:openPath', async (_event, targetPath: string) => {
    if (targetPath && fs.existsSync(targetPath)) {
      await shell.openPath(targetPath);
      return true;
    }
    return false;
  });

  ipcMain.handle('scanner:scan', (_event, gameFolder: string) => {
    return scanGameFolder(gameFolder);
  });

  ipcMain.handle('unreal:extractPaks', async (_event, gameFolder: string) => {
    return extractUnrealArchives(gameFolder, app.getAppPath());
  });

  ipcMain.handle('renpy:extractRpa', async (_event, gameFolder: string) => {
    return extractRenpyArchives(gameFolder);
  });

  ipcMain.handle('unity:extractTexts', async (_event, gameFolder: string) => {
    return extractUnityTexts(gameFolder);
  });

  ipcMain.handle('unreal:packMod', async (_event, project: LocaBRProject) => {
    const modDir = path.join(project.gameFolder, 'locabr_mod');
    const stageDir = path.join(modDir, '_stage');
    fs.rmSync(stageDir, { recursive: true, force: true });
    fs.mkdirSync(stageDir, { recursive: true });

    const { result } = injectTranslations(project, {
      mode: 'patch',
      createBackup: false,
      patchDir: stageDir,
    });

    if (result.filesWritten === 0) {
      return {
        success: false,
        pakPath: '',
        filesPacked: 0,
        stringsApplied: 0,
        error: 'Nenhuma linha traduzida encontrada para empacotar.',
      };
    }

    // If stageDir contains ".locabr_extracted/<PakName>/..." unwrap so pak root starts at Game/Content/...
    let packRoot = stageDir;
    const findContentParent = (dir: string, depth: number): string | null => {
      if (depth > 5 || !fs.existsSync(dir)) return null;
      const items = fs.readdirSync(dir, { withFileTypes: true });
      for (const item of items) {
        if (!item.isDirectory()) continue;
        if (item.name.toLowerCase() === 'content') {
          return path.dirname(dir);
        }
        const sub = findContentParent(path.join(dir, item.name), depth + 1);
        if (sub) return sub;
      }
      return null;
    };
    const unwrapped = findContentParent(stageDir, 0);
    if (unwrapped && fs.existsSync(unwrapped)) {
      packRoot = unwrapped;
    }

    const pakPath = path.join(modDir, 'LocaBR_PTBR_P.pak');
    const packed = await packUnrealModPak(packRoot, pakPath, app.getAppPath(), 'V11');
    fs.rmSync(stageDir, { recursive: true, force: true });
    return {
      ...packed,
      filesPacked: result.filesWritten,
      stringsApplied: result.stringsApplied,
    };
  });

  ipcMain.handle('unreal:installMod', (_event, gameFolder: string, pakPath: string) => {
    const paksDir = findUnrealPaksDir(gameFolder);
    if (!paksDir) {
      throw new Error('Pasta Content/Paks não encontrada automaticamente neste jogo.');
    }
    const modsDir = path.join(paksDir, '~mods');
    fs.mkdirSync(modsDir, { recursive: true });
    const destPath = path.join(modsDir, 'LocaBR_PTBR_P.pak');
    fs.copyFileSync(pakPath, destPath);
    return { installedPath: destPath, modsDir };
  });

  ipcMain.handle('unreal:uninstallMod', (_event, gameFolder: string) => {
    const paksDir = findUnrealPaksDir(gameFolder);
    if (!paksDir) return { removed: false };
    const destPath = path.join(paksDir, '~mods', 'LocaBR_PTBR_P.pak');
    if (fs.existsSync(destPath)) {
      fs.rmSync(destPath, { force: true });
      return { removed: true, removedPath: destPath };
    }
    return { removed: false };
  });

  ipcMain.handle('translator:cancel', () => {
    cancelTranslationFlag = true;
    return true;
  });

  ipcMain.handle('extractor:extract', (_event, files: DetectedFile[]) => {
    return extractStringsFromFiles(files);
  });

  ipcMain.handle('translator:batch', async (event, req: TranslateBatchRequest) => {
    cancelTranslationFlag = false;
    const userData = app.getPath('userData');
    // When user clicks "Traduzir esta linha" (single entry), bypass TM so switching models always re-translates fresh
    const useTm = req.settings.useTranslationMemory && req.entryIds.length > 1;
    const tm = useTm ? loadTranslationMemory(userData) : undefined;
    const entryMap = new Map(req.entries.map((e) => [e.id, e.source]));

    const results = await translateEntries(
      req,
      (progress) => {
        event.sender.send('translator:progress', progress);
      },
      tm,
      () => cancelTranslationFlag,
      (batchItems) => {
        // Stream every finished batch LIVE to the UI so nothing is ever lost!
        event.sender.send('translator:batchResult', batchItems);
        // Also persist to Translation Memory immediately per batch
        if (req.settings.useTranslationMemory && req.settings.provider !== 'demo') {
          const pairs = batchItems
            .filter((r) => !r.fromTm)
            .map((r) => ({ source: entryMap.get(r.id) || '', target: r.target }))
            .filter((p) => p.source && p.target);
          if (pairs.length > 0) {
            saveTranslationMemory(userData, pairs);
          }
        }
      }
    );
    return results;
  });

  ipcMain.handle('tm:stats', () => {
    const tm = loadTranslationMemory(app.getPath('userData'));
    return { count: Object.keys(tm).length };
  });

  ipcMain.handle('ollama:listModels', async (_event, ollamaUrl?: string) => {
    const baseUrl = (ollamaUrl || 'http://localhost:11434').replace(/\/+$/, '');
    try {
      const res = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) return { online: false, models: [] as string[] };
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      const models = (data.models || [])
        .map((m) => m.name || '')
        .filter(Boolean);
      return { online: true, models };
    } catch {
      return { online: false, models: [] as string[] };
    }
  });

  ipcMain.handle('patch:exportCommunity', async (_event, project: LocaBRProject) => {
    const result = await dialog.showSaveDialog({
      title: 'Exportar Patch da Comunidade LocaBR',
      defaultPath: `${project.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.locabr-patch.json`,
      filters: [{ name: 'Patch da Comunidade LocaBR', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return null;
    const patch = buildCommunityPatch(project);
    fs.writeFileSync(result.filePath, JSON.stringify(patch, null, 2), 'utf8');
    return { filePath: result.filePath, count: patch.translations.length };
  });

  ipcMain.handle('patch:importCommunity', async (_event, project: LocaBRProject) => {
    const result = await dialog.showOpenDialog({
      title: 'Importar Patch da Comunidade LocaBR',
      properties: ['openFile'],
      filters: [{ name: 'Patch da Comunidade LocaBR', extensions: ['json'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const raw = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8')) as CommunityPatchFile;
    if (raw.format !== 'locabr-community-patch' || !Array.isArray(raw.translations)) {
      throw new Error('Arquivo selecionado não é um patch válido do LocaBR Studio.');
    }
    return mergeCommunityPatch(project, raw);
  });

  ipcMain.handle(
    'injector:inject',
    (
      _event,
      project: LocaBRProject,
      options: { mode: 'in-place' | 'patch'; createBackup: boolean; patchDir?: string }
    ) => {
      return injectTranslations(project, options);
    }
  );

  ipcMain.handle(
    'injector:restoreBackup',
    (_event, gameFolder: string, backup: BackupRecord) => {
      return restoreBackup(gameFolder, backup);
    }
  );

  ipcMain.handle('settings:load', () => loadSettings(app.getPath('userData')));
  ipcMain.handle('settings:save', (_event, settings: AppSettings) => {
    saveSettings(app.getPath('userData'), settings);
    return true;
  });

  ipcMain.handle('project:saveDialog', async (_event, project: LocaBRProject) => {
    const result = await dialog.showSaveDialog({
      title: 'Salvar projeto LocaBR Studio',
      defaultPath: `${project.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.locabr.json`,
      filters: [{ name: 'Projeto LocaBR', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return null;
    saveProjectToFile(result.filePath, project);
    addRecentProject(app.getPath('userData'), {
      name: project.name,
      filePath: result.filePath,
      gameFolder: project.gameFolder,
      engineLabel: project.engineLabel,
      updatedAt: new Date().toISOString(),
    });
    return result.filePath;
  });

  ipcMain.handle('project:openDialog', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Abrir projeto LocaBR Studio',
      properties: ['openFile'],
      filters: [{ name: 'Projeto LocaBR', extensions: ['json'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const project = loadProjectFromFile(filePath);
    addRecentProject(app.getPath('userData'), {
      name: project.name,
      filePath,
      gameFolder: project.gameFolder,
      engineLabel: project.engineLabel,
      updatedAt: new Date().toISOString(),
    });
    return { filePath, project };
  });

  ipcMain.handle('project:openByPath', (_event, filePath: string) => {
    if (!fs.existsSync(filePath)) {
      throw new Error('Arquivo do projeto não encontrado.');
    }
    return loadProjectFromFile(filePath);
  });

  ipcMain.handle('project:getRecent', () => loadRecentProjects(app.getPath('userData')));

  ipcMain.handle('project:autosave', (_event, project: LocaBRProject) => {
    const autoPath = getAutosavePath(app.getPath('userData'));
    saveProjectToFile(autoPath, project);
    return true;
  });

  ipcMain.handle('project:loadAutosave', () => {
    const autoPath = getAutosavePath(app.getPath('userData'));
    if (!fs.existsSync(autoPath)) return null;
    try {
      return loadProjectFromFile(autoPath);
    } catch {
      return null;
    }
  });

  ipcMain.handle('project:exportCsv', async (_event, project: LocaBRProject) => {
    const result = await dialog.showSaveDialog({
      title: 'Exportar traduções em CSV',
      defaultPath: `${project.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_pt-br.csv`,
      filters: [{ name: 'Arquivo CSV', extensions: ['csv'] }],
    });
    if (result.canceled || !result.filePath) return null;
    const csv = projectToCsv(project);
    fs.writeFileSync(result.filePath, '\uFEFF' + csv, 'utf8');
    return result.filePath;
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
