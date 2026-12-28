export type SupportedEngine =
  | 'unreal'
  | 'unity'
  | 'rpgmaker-mz'
  | 'rpgmaker-mv'
  | 'renpy'
  | 'godot'
  | 'generic';

export type FileFormat =
  | 'json'
  | 'rpgmaker-json'
  | 'csv'
  | 'tsv'
  | 'ini'
  | 'properties'
  | 'strings'
  | 'po'
  | 'xml'
  | 'renpy'
  | 'locres'
  | 'msbt'
  | 'fmg'
  | 'bethesda'
  | 'tbl'
  | 'srt'
  | 'txt';

export type EntryStatus = 'pending' | 'translated' | 'reviewed' | 'flagged';
export type TranslationProvider = 'gemini' | 'ollama' | 'deepl' | 'demo';

export type ActiveTab = 'dashboard' | 'scanner' | 'editor' | 'glossary' | 'export';

export interface DetectedFile {
  id: string;
  relativePath: string;
  absolutePath: string;
  format: FileFormat;
  sizeBytes: number;
  estimatedStrings: number;
  selected: boolean;
}

export interface PackedArchiveSummary {
  pakCount: number;
  utocCount: number;
  ucasCount: number;
  locresCount: number;
  rpaCount?: number;
  unityAssetsCount?: number;
  unityBundlesCount?: number;
  samplePaths: string[];
}

export interface ScanResult {
  gameFolder: string;
  gameName: string;
  engine: SupportedEngine;
  engineLabel: string;
  engineConfidence: 'alta' | 'média' | 'genérica';
  files: DetectedFile[];
  warnings: string[];
  packedInfo?: PackedArchiveSummary;
}

export interface TranslationEntry {
  id: string;
  fileRelativePath: string;
  format: FileFormat;
  keyPath: string;
  speaker?: string;
  context?: string;
  source: string;
  target: string;
  previousTarget?: string;
  changedByReview?: boolean;
  status: EntryStatus;
  placeholders: string[];
  notes?: string;
  updatedAt?: string;
  lineNumber?: number;
  meta?: Record<string, string | number | boolean>;
}

export interface GlossaryTerm {
  id: string;
  source: string;
  target: string;
  category: 'personagem' | 'item' | 'local' | 'termo' | 'ui';
  notes?: string;
}

export interface BackupRecord {
  id: string;
  createdAt: string;
  backupDir: string;
  fileCount: number;
  label: string;
}

export interface LocaBRProject {
  version: number;
  id: string;
  name: string;
  gameFolder: string;
  engine: SupportedEngine;
  engineLabel: string;
  sourceLang: string;
  targetLang: string;
  createdAt: string;
  updatedAt: string;
  toneInstruction: string;
  entries: TranslationEntry[];
  glossary: GlossaryTerm[];
  backups: BackupRecord[];
}

export interface AppSettings {
  provider: TranslationProvider;
  geminiApiKey: string;
  geminiModel: string;
  ollamaUrl: string;
  ollamaModel: string;
  deeplApiKey: string;
  deeplFreeTier: boolean;
  batchSize: number;
  defaultTone: string;
  autoBackupBeforeInject: boolean;
  useTranslationMemory: boolean;
}

export interface PakExtractionResult {
  extractedFiles: string[];
  extractedDir: string;
  encryptedPaks: string[];
  iostorePaks: number;
  usedExternalTool?: string;
  warnings: string[];
}

export interface PackModResult {
  success: boolean;
  pakPath: string;
  filesPacked: number;
  stringsApplied: number;
  error?: string;
}

export interface PatchMergeResult {
  matched: number;
  addedGlossary: number;
  skippedEmpty: number;
}

export interface TranslateBatchRequest {
  mode?: 'translate' | 'review';
  entryIds: string[];
  entries: TranslationEntry[];
  glossary: GlossaryTerm[];
  sourceLang: string;
  targetLang: string;
  toneInstruction: string;
  settings: AppSettings;
}

export interface TranslateBatchProgress {
  done: number;
  total: number;
  batchIndex: number;
  totalBatches: number;
  message: string;
}

export interface InjectResult {
  success: boolean;
  filesWritten: number;
  stringsApplied: number;
  backupDir?: string;
  outputDir: string;
  errors: string[];
}

export interface RecentProjectInfo {
  name: string;
  filePath: string;
  gameFolder: string;
  engineLabel: string;
  updatedAt: string;
}

export interface LocaBRBridge {
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  selectFolder: (title?: string) => Promise<string | null>;
  selectFile: (
    title?: string,
    filters?: Array<{ name: string; extensions: string[] }>
  ) => Promise<string | null>;
  extractTblRom: (romPath: string, tblPath: string, minLength?: number) => Promise<TranslationEntry[]>;
  getSampleGamePath: () => Promise<string>;
  openPath: (targetPath: string) => Promise<boolean>;
  scanGameFolder: (gameFolder: string) => Promise<ScanResult>;
  extractUnrealPaks: (gameFolder: string) => Promise<PakExtractionResult>;
  extractRenpyRpa: (gameFolder: string) => Promise<{
    extractedFiles: string[];
    extractedDir: string;
    rpaCount: number;
    warnings: string[];
  }>;
  extractUnityTexts: (gameFolder: string) => Promise<{
    extractedFiles: string[];
    extractedDir: string;
    assetsScanned: number;
    bundlesFound: number;
    compressedBundles: number;
    stringsFound: number;
    warnings: string[];
  }>;
  packUnrealMod: (project: LocaBRProject) => Promise<PackModResult>;
  installUnrealMod: (gameFolder: string, pakPath: string) => Promise<{ installedPath: string; modsDir: string }>;
  uninstallUnrealMod: (gameFolder: string) => Promise<{ removed: boolean; removedPath?: string }>;
  extractStrings: (files: DetectedFile[]) => Promise<TranslationEntry[]>;
  translateBatch: (req: TranslateBatchRequest) => Promise<Array<{ id: string; target: string; fromTm?: boolean }>>;
  cancelTranslation: () => Promise<boolean>;
  getTmStats: () => Promise<{ count: number }>;
  listOllamaModels: (ollamaUrl?: string) => Promise<{ online: boolean; models: string[] }>;
  exportCommunityPatch: (project: LocaBRProject) => Promise<{ filePath: string; count: number } | null>;
  importCommunityPatch: (project: LocaBRProject) => Promise<{ updatedProject: LocaBRProject; stats: PatchMergeResult } | null>;
  onTranslateProgress: (callback: (progress: TranslateBatchProgress) => void) => () => void;
  onTranslateBatchResult: (
    callback: (items: Array<{ id: string; target: string; fromTm?: boolean }>) => void
  ) => () => void;
  injectTranslations: (
    project: LocaBRProject,
    options: { mode: 'in-place' | 'patch'; createBackup: boolean; patchDir?: string }
  ) => Promise<{ result: InjectResult; backup?: BackupRecord }>;
  restoreBackup: (gameFolder: string, backup: BackupRecord) => Promise<{ restoredFiles: number }>;
  loadSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<boolean>;
  saveProjectDialog: (project: LocaBRProject) => Promise<string | null>;
  openProjectDialog: () => Promise<{ filePath: string; project: LocaBRProject } | null>;
  openProjectByPath: (filePath: string) => Promise<LocaBRProject>;
  getRecentProjects: () => Promise<RecentProjectInfo[]>;
  autosaveProject: (project: LocaBRProject) => Promise<boolean>;
  loadAutosave: () => Promise<LocaBRProject | null>;
  exportCsvDialog: (project: LocaBRProject) => Promise<string | null>;
}

declare global {
  interface Window {
    locabr?: LocaBRBridge;
  }
}
