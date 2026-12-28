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

export interface CommunityPatchFile {
  format: 'locabr-community-patch';
  version: number;
  gameName: string;
  engine: SupportedEngine;
  createdAt: string;
  author?: string;
  glossary: GlossaryTerm[];
  translations: Array<{
    fileRelativePath: string;
    keyPath: string;
    source: string;
    target: string;
    status: EntryStatus;
  }>;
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
