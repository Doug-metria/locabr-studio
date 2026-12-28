import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  BackupRecord,
  DetectedFile,
  LocaBRProject,
  TranslateBatchProgress,
  TranslateBatchRequest,
} from './core/types';

contextBridge.exposeInMainWorld('locabr', {
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggleMaximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),

  selectFolder: (title?: string) => ipcRenderer.invoke('dialog:selectFolder', title),
  selectFile: (title?: string, filters?: Electron.FileFilter[]) =>
    ipcRenderer.invoke('dialog:selectFile', title, filters),
  extractTblRom: (romPath: string, tblPath: string, minLength?: number) =>
    ipcRenderer.invoke('tbl:extract', romPath, tblPath, minLength),
  getSampleGamePath: () => ipcRenderer.invoke('app:getSampleGamePath'),
  openPath: (targetPath: string) => ipcRenderer.invoke('shell:openPath', targetPath),

  scanGameFolder: (gameFolder: string) => ipcRenderer.invoke('scanner:scan', gameFolder),
  extractUnrealPaks: (gameFolder: string) => ipcRenderer.invoke('unreal:extractPaks', gameFolder),
  extractRenpyRpa: (gameFolder: string) => ipcRenderer.invoke('renpy:extractRpa', gameFolder),
  extractUnityTexts: (gameFolder: string) => ipcRenderer.invoke('unity:extractTexts', gameFolder),
  packUnrealMod: (project: LocaBRProject) => ipcRenderer.invoke('unreal:packMod', project),
  installUnrealMod: (gameFolder: string, pakPath: string) =>
    ipcRenderer.invoke('unreal:installMod', gameFolder, pakPath),
  uninstallUnrealMod: (gameFolder: string) =>
    ipcRenderer.invoke('unreal:uninstallMod', gameFolder),
  extractStrings: (files: DetectedFile[]) => ipcRenderer.invoke('extractor:extract', files),

  translateBatch: (req: TranslateBatchRequest) => ipcRenderer.invoke('translator:batch', req),
  cancelTranslation: () => ipcRenderer.invoke('translator:cancel'),
  getTmStats: () => ipcRenderer.invoke('tm:stats'),
  listOllamaModels: (ollamaUrl?: string) => ipcRenderer.invoke('ollama:listModels', ollamaUrl),
  exportCommunityPatch: (project: LocaBRProject) =>
    ipcRenderer.invoke('patch:exportCommunity', project),
  importCommunityPatch: (project: LocaBRProject) =>
    ipcRenderer.invoke('patch:importCommunity', project),
  onTranslateProgress: (callback: (progress: TranslateBatchProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: TranslateBatchProgress) =>
      callback(progress);
    ipcRenderer.on('translator:progress', handler);
    return () => ipcRenderer.removeListener('translator:progress', handler);
  },
  onTranslateBatchResult: (
    callback: (items: Array<{ id: string; target: string; fromTm?: boolean }>) => void
  ) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      items: Array<{ id: string; target: string; fromTm?: boolean }>
    ) => callback(items);
    ipcRenderer.on('translator:batchResult', handler);
    return () => ipcRenderer.removeListener('translator:batchResult', handler);
  },

  injectTranslations: (
    project: LocaBRProject,
    options: { mode: 'in-place' | 'patch'; createBackup: boolean; patchDir?: string }
  ) => ipcRenderer.invoke('injector:inject', project, options),
  restoreBackup: (gameFolder: string, backup: BackupRecord) =>
    ipcRenderer.invoke('injector:restoreBackup', gameFolder, backup),

  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (settings: AppSettings) => ipcRenderer.invoke('settings:save', settings),

  saveProjectDialog: (project: LocaBRProject) =>
    ipcRenderer.invoke('project:saveDialog', project),
  openProjectDialog: () => ipcRenderer.invoke('project:openDialog'),
  openProjectByPath: (filePath: string) => ipcRenderer.invoke('project:openByPath', filePath),
  getRecentProjects: () => ipcRenderer.invoke('project:getRecent'),
  autosaveProject: (project: LocaBRProject) => ipcRenderer.invoke('project:autosave', project),
  loadAutosave: () => ipcRenderer.invoke('project:loadAutosave'),
  exportCsvDialog: (project: LocaBRProject) =>
    ipcRenderer.invoke('project:exportCsv', project),
});
