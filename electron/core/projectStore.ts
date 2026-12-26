import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings, LocaBRProject } from './types';

export const DEFAULT_SETTINGS: AppSettings = {
  provider: 'demo',
  geminiApiKey: '',
  geminiModel: 'gemini-3.6-flash',
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'qwen2.5:7b',
  deeplApiKey: '',
  deeplFreeTier: true,
  batchSize: 15,
  defaultTone:
    'Português do Brasil natural e imersivo. Adapte gírias e expressões mantendo o estilo do jogo, sem soar literal ou robótico.',
  autoBackupBeforeInject: true,
  useTranslationMemory: true,
};

export function loadSettings(userDataDir: string): AppSettings {
  const filePath = path.join(userDataDir, 'locabr-settings.json');
  try {
    if (!fs.existsSync(filePath)) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function writeFileAtomic(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function saveSettings(userDataDir: string, settings: AppSettings): void {
  const filePath = path.join(userDataDir, 'locabr-settings.json');
  writeFileAtomic(filePath, JSON.stringify(settings, null, 2));
}

export function saveProjectToFile(filePath: string, project: LocaBRProject): void {
  const updated: LocaBRProject = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  writeFileAtomic(filePath, JSON.stringify(updated, null, 2));
}

export function loadProjectFromFile(filePath: string): LocaBRProject {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as LocaBRProject;
}

export function projectToCsv(project: LocaBRProject): string {
  const escape = (s: string) => {
    const val = s ?? '';
    if (val.includes('"') || val.includes(',') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };
  const header = ['id', 'arquivo', 'chave', 'personagem', 'status', 'original', 'pt_br'].join(',');
  const rows = project.entries.map((e) =>
    [e.id, e.fileRelativePath, e.keyPath, e.speaker || '', e.status, e.source, e.target]
      .map(escape)
      .join(',')
  );
  return [header, ...rows].join('\n');
}

export interface RecentProjectInfo {
  name: string;
  filePath: string;
  gameFolder: string;
  engineLabel: string;
  updatedAt: string;
}

export function loadRecentProjects(userDataDir: string): RecentProjectInfo[] {
  const p = path.join(userDataDir, 'locabr-recent.json');
  try {
    if (!fs.existsSync(p)) return [];
    return JSON.parse(fs.readFileSync(p, 'utf8')) as RecentProjectInfo[];
  } catch {
    return [];
  }
}

export function addRecentProject(userDataDir: string, info: RecentProjectInfo): RecentProjectInfo[] {
  fs.mkdirSync(userDataDir, { recursive: true });
  const list = loadRecentProjects(userDataDir).filter((r) => r.filePath !== info.filePath);
  const next = [info, ...list].slice(0, 6);
  fs.writeFileSync(path.join(userDataDir, 'locabr-recent.json'), JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export function getAutosavePath(userDataDir: string): string {
  return path.join(userDataDir, 'locabr-autosave.json');
}
