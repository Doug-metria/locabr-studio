import fs from 'node:fs';
import path from 'node:path';
import type { CommunityPatchFile, GlossaryTerm, LocaBRProject, PatchMergeResult } from './types';

export function buildCommunityPatch(project: LocaBRProject, author?: string): CommunityPatchFile {
  const translations = project.entries
    .filter((e) => e.target.trim().length > 0)
    .map((e) => ({
      fileRelativePath: e.fileRelativePath,
      keyPath: e.keyPath,
      source: e.source,
      target: e.target,
      status: e.status,
    }));

  return {
    format: 'locabr-community-patch',
    version: 1,
    gameName: project.name,
    engine: project.engine,
    createdAt: new Date().toISOString(),
    author: author || 'Comunidade LocaBR',
    glossary: project.glossary,
    translations,
  };
}

export function mergeCommunityPatch(
  project: LocaBRProject,
  patch: CommunityPatchFile
): { updatedProject: LocaBRProject; stats: PatchMergeResult } {
  const byFileKey = new Map<string, typeof patch.translations[number]>();
  const bySource = new Map<string, typeof patch.translations[number]>();

  for (const t of patch.translations) {
    if (!t.target?.trim()) continue;
    byFileKey.set(`${t.fileRelativePath}::${t.keyPath}`, t);
    if (!bySource.has(t.source.trim())) {
      bySource.set(t.source.trim(), t);
    }
  }

  let matched = 0;
  let skippedEmpty = 0;

  const entries = project.entries.map((e) => {
    const exact = byFileKey.get(`${e.fileRelativePath}::${e.keyPath}`) ?? bySource.get(e.source.trim());
    if (!exact) return e;
    if (!exact.target?.trim()) {
      skippedEmpty++;
      return e;
    }
    matched++;
    return {
      ...e,
      target: exact.target,
      status: (exact.status === 'reviewed' ? 'reviewed' : 'translated') as 'reviewed' | 'translated',
      updatedAt: new Date().toISOString(),
    };
  });

  const existingGlossary = new Set(project.glossary.map((g) => g.source.toLowerCase()));
  const newTerms: GlossaryTerm[] = [];
  for (const g of patch.glossary || []) {
    if (!existingGlossary.has(g.source.toLowerCase())) {
      newTerms.push(g);
      existingGlossary.add(g.source.toLowerCase());
    }
  }

  return {
    updatedProject: {
      ...project,
      updatedAt: new Date().toISOString(),
      entries,
      glossary: [...project.glossary, ...newTerms],
    },
    stats: {
      matched,
      addedGlossary: newTerms.length,
      skippedEmpty,
    },
  };
}

// Persistent Translation Memory (TM) stored in userData
export function loadTranslationMemory(userDataDir: string): Record<string, string> {
  const tmPath = path.join(userDataDir, 'locabr-tm.json');
  try {
    if (!fs.existsSync(tmPath)) return {};
    return JSON.parse(fs.readFileSync(tmPath, 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

export function saveTranslationMemory(
  userDataDir: string,
  pairs: Array<{ source: string; target: string }>
): number {
  fs.mkdirSync(userDataDir, { recursive: true });
  const tmPath = path.join(userDataDir, 'locabr-tm.json');
  const existing = loadTranslationMemory(userDataDir);
  let added = 0;

  for (const p of pairs) {
    const key = p.source.trim();
    const val = p.target.trim();
    if (!key || !val || key === val) continue;
    if (existing[key] !== val) {
      existing[key] = val;
      added++;
    }
  }

  fs.writeFileSync(tmPath, JSON.stringify(existing, null, 2), 'utf8');
  return added;
}
