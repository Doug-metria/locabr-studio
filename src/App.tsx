import React, { useEffect, useMemo, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { TitleBar } from './components/TitleBar';
import { useRef } from 'react';
import { DashboardView } from './components/DashboardView';
import { ScannerView } from './components/ScannerView';
import { EditorView } from './components/EditorView';
import { GlossaryView } from './components/GlossaryView';
import { ExportView } from './components/ExportView';
import { SettingsModal } from './components/SettingsModal';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { checkPlaceholders } from './lib/placeholders';
import type {
  ActiveTab,
  AppSettings,
  BackupRecord,
  GlossaryTerm,
  InjectResult,
  LocaBRProject,
  PackModResult,
  RecentProjectInfo,
  ScanResult,
  TranslateBatchProgress,
  TranslationEntry,
} from './types/app';

const DEFAULT_SETTINGS: AppSettings = {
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

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);

  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [project, setProject] = useState<LocaBRProject | null>(null);

  const [isBusy, setIsBusy] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [progress, setProgress] = useState<TranslateBatchProgress | null>(null);
  const currentModeRef = useRef<'translate' | 'review'>('translate');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pakWarnings, setPakWarnings] = useState<string[]>([]);
  const [tmCount, setTmCount] = useState(0);
  const [recentProjects, setRecentProjects] = useState<RecentProjectInfo[]>([]);
  const [hasAutosave, setHasAutosave] = useState(false);

  const pushToast = (type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  useEffect(() => {
    if (!window.locabr) return;
    window.locabr.loadSettings().then((loaded) => {
      if (loaded) setSettings({ ...DEFAULT_SETTINGS, ...loaded });
    });
    window.locabr.getTmStats().then((s) => setTmCount(s?.count ?? 0));
    window.locabr.getRecentProjects().then((list) => setRecentProjects(list ?? []));
    window.locabr.loadAutosave().then((auto) => {
      if (auto && Array.isArray(auto.entries) && auto.entries.length > 0) {
        setHasAutosave(true);
        setProject(auto);
        pushToast('info', `Sessão anterior restaurada: "${auto.name}"`);
      }
    });
    const unsub = window.locabr.onTranslateProgress((p) => setProgress(p));
    const unsubBatch = window.locabr.onTranslateBatchResult((items) => {
      if (!items || items.length === 0) return;
      const map = new Map(items.map((r) => [r.id, r.target]));
      const isReview = currentModeRef.current === 'review';
      setProject((prev) => {
        if (!prev) return null;
        const next: LocaBRProject = {
          ...prev,
          updatedAt: new Date().toISOString(),
          entries: prev.entries.map((e) => {
            const tr = map.get(e.id);
            if (!tr) return e;
            const changed = isReview && e.target.trim().length > 0 && e.target.trim() !== tr.trim();
            return {
              ...e,
              previousTarget: changed ? e.target : e.previousTarget,
              changedByReview: changed ? true : isReview ? e.changedByReview : false,
              target: tr,
              status: checkPlaceholders(e.source, tr).valid ? 'translated' : 'flagged',
              updatedAt: new Date().toISOString(),
            };
          }),
        };
        // Persist immediately on every completed batch so closing the app never loses a line
        window.locabr?.autosaveProject(next);
        return next;
      });
    });
    return () => {
      unsub();
      unsubBatch();
    };
  }, []);

  // Debounced autosave + immediate flush when window closes
  useEffect(() => {
    if (!project || !window.locabr) return;
    const timer = setTimeout(() => {
      window.locabr?.autosaveProject(project);
      setHasAutosave(true);
    }, 600);
    const flushOnClose = () => {
      window.locabr?.autosaveProject(project);
    };
    window.addEventListener('beforeunload', flushOnClose);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('beforeunload', flushOnClose);
    };
  }, [project]);

  // Global Ctrl+S shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (project && window.locabr) {
          handleSaveProject();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [project]);

  const flaggedCount = useMemo(() => {
    if (!project) return 0;
    return project.entries.filter(
      (e) => e.status === 'flagged' || !checkPlaceholders(e.source, e.target).valid
    ).length;
  }, [project]);

  const handleScanFolder = async (folderPath?: string) => {
    if (!window.locabr) {
      pushToast('error', 'API desktop indisponível. Execute o app pelo Electron.');
      return;
    }
    try {
      const targetFolder = folderPath || (await window.locabr.selectFolder('Selecione a pasta do jogo'));
      if (!targetFolder) return;
      setIsBusy(true);
      setPakWarnings([]);
      const res = await window.locabr.scanGameFolder(targetFolder);
      setScanResult(res);
      setActiveTab('scanner');
      pushToast(
        res.files.length > 0 ? 'success' : 'info',
        res.files.length > 0
          ? `${res.files.length} arquivo(s) detectado(s) — ${res.engineLabel}`
          : res.engine === 'unreal'
          ? 'Unreal Engine detectada — clique em Extrair Textos (.pak) ou abra o .locres.'
          : 'Nenhum arquivo de texto suportado encontrado.'
      );
    } catch (err) {
      pushToast('error', (err as Error).message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleOpenTblRom = async (romPath: string, tblPath: string) => {
    if (!window.locabr) return;
    try {
      setIsBusy(true);
      const entries = await window.locabr.extractTblRom(romPath, tblPath, 3);
      if (entries.length === 0) {
        pushToast('info', 'Nenhum bloco de texto encontrado com essa tabela .tbl.');
        return;
      }
      const romName = romPath.split(/[\\/]/).pop() || 'ROM';
      const gameFolder = romPath.replace(/[\\/][^\\/]+$/, '');
      const newProject: LocaBRProject = {
        version: 1,
        id: crypto.randomUUID(),
        name: romName.replace(/\.[^.]+$/, ''),
        gameFolder,
        engine: 'generic',
        engineLabel: 'ROM Clássica (.tbl)',
        sourceLang: 'Inglês (en)',
        targetLang: 'Português do Brasil (pt-BR)',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        toneInstruction: settings.defaultTone,
        entries,
        glossary: [],
        backups: [],
      };
      setProject(newProject);
      setActiveTab('editor');
      pushToast('success', `${entries.length} bloco(s) extraído(s) da ROM via .tbl!`);
    } catch (err) {
      pushToast('error', `Erro ao ler ROM/.tbl: ${(err as Error).message}`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleExtractRenpyRpa = async () => {
    if (!window.locabr || !scanResult) return;
    try {
      setIsBusy(true);
      setPakWarnings([]);
      const res = await window.locabr.extractRenpyRpa(scanResult.gameFolder);
      if (res.warnings.length > 0) setPakWarnings(res.warnings);
      if (res.extractedFiles.length > 0) {
        pushToast(
          'success',
          `${res.extractedFiles.length} script(s) .rpy extraído(s)! Escaneando pasta...`
        );
        await handleScanFolder(res.extractedDir);
      } else {
        pushToast('info', res.warnings[0] || 'Nenhum script .rpy encontrado nos arquivos .rpa.');
      }
    } catch (err) {
      pushToast('error', (err as Error).message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleExtractUnityTexts = async () => {
    if (!window.locabr || !scanResult) return;
    try {
      setIsBusy(true);
      setPakWarnings([]);
      const res = await window.locabr.extractUnityTexts(scanResult.gameFolder);
      if (res.warnings.length > 0) setPakWarnings(res.warnings);
      if (res.extractedFiles.length > 0) {
        pushToast(
          'success',
          `${res.stringsFound > 0 ? `${res.stringsFound} frase(s) extraída(s)` : `${res.extractedFiles.length} arquivo(s) encontrado(s)`}! Escaneando...`
        );
        await handleScanFolder(res.extractedDir);
      } else {
        pushToast(
          'info',
          res.warnings[0] || 'Nenhum texto legível encontrado nos .assets soltos.'
        );
      }
    } catch (err) {
      pushToast('error', (err as Error).message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleExtractUnrealPaks = async () => {
    if (!window.locabr || !scanResult) return;
    try {
      setIsBusy(true);
      setPakWarnings([]);
      const res = await window.locabr.extractUnrealPaks(scanResult.gameFolder);
      if (res.warnings.length > 0) setPakWarnings(res.warnings);
      if (res.extractedFiles.length > 0) {
        pushToast(
          'success',
          `${res.extractedFiles.length} arquivo(s) .locres extraído(s)! Escaneando pasta...`
        );
        await handleScanFolder(res.extractedDir);
      } else {
        pushToast(
          'info',
          'Não foi possível extrair automaticamente (veja os detalhes no card azul).'
        );
      }
    } catch (err) {
      pushToast('error', (err as Error).message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportCommunityPatch = async () => {
    if (!window.locabr || !project) return;
    const saved = await window.locabr.exportCommunityPatch(project);
    if (saved) {
      pushToast('success', `Patch da comunidade exportado com ${saved.count} tradução(ões)!`);
    }
  };

  const handleImportCommunityPatch = async () => {
    if (!window.locabr || !project) return;
    try {
      const merged = await window.locabr.importCommunityPatch(project);
      if (!merged) return;
      setProject(merged.updatedProject);
      pushToast(
        'success',
        `Patch mesclado: ${merged.stats.matched} linha(s) aplicada(s) e ${merged.stats.addedGlossary} termo(s) no glossário!`
      );
    } catch (err) {
      pushToast('error', (err as Error).message);
    }
  };

  const handleTrySampleGame = async () => {
    if (!window.locabr) return;
    const samplePath = await window.locabr.getSampleGamePath();
    await handleScanFolder(samplePath);
  };

  const handleToggleFile = (fileId: string) => {
    setScanResult((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        files: prev.files.map((f) => (f.id === fileId ? { ...f, selected: !f.selected } : f)),
      };
    });
  };

  const handleToggleAll = (selected: boolean) => {
    setScanResult((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        files: prev.files.map((f) => ({ ...f, selected })),
      };
    });
  };

  const handleCreateProject = async (projectName: string, toneInstruction: string) => {
    if (!window.locabr || !scanResult) return;
    try {
      setIsBusy(true);
      const entries = await window.locabr.extractStrings(scanResult.files);
      if (entries.length === 0) {
        pushToast('info', 'Nenhuma string traduzível encontrada nos arquivos selecionados.');
        return;
      }

      const newProject: LocaBRProject = {
        version: 1,
        id: crypto.randomUUID(),
        name: projectName,
        gameFolder: scanResult.gameFolder,
        engine: scanResult.engine,
        engineLabel: scanResult.engineLabel,
        sourceLang: 'Inglês (en)',
        targetLang: 'Português do Brasil (pt-BR)',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        toneInstruction,
        entries,
        glossary: [],
        backups: [],
      };
      setProject(newProject);
      setActiveTab('editor');
      pushToast('success', `Projeto criado com ${entries.length} linha(s) extraída(s)!`);
    } catch (err) {
      pushToast('error', `Falha ao extrair: ${(err as Error).message}`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleUpdateEntry = (id: string, patch: Partial<TranslationEntry>) => {
    setProject((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        entries: prev.entries.map((e) =>
          e.id === id ? { ...e, ...patch, updatedAt: new Date().toISOString() } : e
        ),
      };
    });
  };

  const handleTranslateIds = async (entryIds: string[], mode: 'translate' | 'review' = 'translate') => {
    if (!window.locabr || !project || entryIds.length === 0) return;
    try {
      currentModeRef.current = mode;
      setIsTranslating(true);
      setProgress({
        done: 0,
        total: entryIds.length,
        batchIndex: 1,
        totalBatches: 1,
        message: mode === 'review' ? 'Preparando revisão com IA...' : 'Preparando tradução...',
      });
      const results = await window.locabr.translateBatch({
        mode,
        entryIds,
        entries: project.entries,
        glossary: project.glossary,
        sourceLang: project.sourceLang,
        targetLang: project.targetLang,
        toneInstruction: project.toneInstruction,
        settings,
      });

      pushToast(
        results.length > 0 ? 'success' : 'error',
        results.length > 0
          ? mode === 'review'
            ? `${results.length} linha(s) revisada(s) e salva(s) pela IA!`
            : `${results.length} linha(s) traduzida(s) e salva(s)!`
          : 'Nenhuma linha foi atualizada. Verifique se o Ollama/API está respondendo.'
      );
    } catch (err) {
      pushToast('error', (err as Error).message);
    } finally {
      setIsTranslating(false);
      setProgress(null);
    }
  };

  const handleBatchReplace = (find: string, replaceWith: string, onlyFilteredIds: string[]) => {
    if (!project || !find) return 0;
    const idSet = new Set(onlyFilteredIds);
    let count = 0;
    setProject((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        entries: prev.entries.map((e) => {
          if (!idSet.has(e.id) || !e.target.includes(find)) return e;
          count++;
          return {
            ...e,
            target: e.target.split(find).join(replaceWith),
            updatedAt: new Date().toISOString(),
          };
        }),
      };
    });
    pushToast('info', `${count} linha(s) atualizada(s) pela substituição.`);
    return count;
  };

  const handleAddGlossaryTerm = (term: Omit<GlossaryTerm, 'id'>) => {
    setProject((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        glossary: [...prev.glossary, { ...term, id: crypto.randomUUID() }],
      };
    });
    pushToast('success', `Termo "${term.source}" adicionado ao glossário.`);
  };

  const handleAddManyGlossaryTerms = (newTerms: Array<Omit<GlossaryTerm, 'id'>>) => {
    if (newTerms.length === 0) return;
    setProject((prev) => {
      if (!prev) return null;
      const existing = new Set(prev.glossary.map((g) => g.source.toLowerCase()));
      const unique = newTerms
        .filter((t) => !existing.has(t.source.toLowerCase()))
        .map((t) => ({ ...t, id: crypto.randomUUID() }));
      return {
        ...prev,
        glossary: [...prev.glossary, ...unique],
      };
    });
    pushToast('success', `${newTerms.length} nome(s) travado(s) no glossário (não traduzir)!`);
  };

  const handleDeleteGlossaryTerm = (id: string) => {
    setProject((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        glossary: prev.glossary.filter((g) => g.id !== id),
      };
    });
  };

  const handleCancelTranslation = () => {
    window.locabr?.cancelTranslation();
    pushToast('info', 'Solicitado parar tradução após o lote atual...');
  };

  const handleRestoreAutosave = async () => {
    if (!window.locabr) return;
    const auto = await window.locabr.loadAutosave();
    if (auto) {
      setProject(auto);
      setActiveTab('editor');
      pushToast('success', `Projeto "${auto.name}" restaurado do auto-salvamento!`);
    }
  };

  const handleOpenRecent = async (filePath: string) => {
    if (!window.locabr) return;
    try {
      const loaded = await window.locabr.openProjectByPath(filePath);
      setProject(loaded);
      setActiveTab('editor');
      pushToast('success', `Projeto "${loaded.name}" aberto!`);
    } catch (err) {
      pushToast('error', (err as Error).message);
    }
  };

  const handleInstallUnrealMod = async (pakPath: string) => {
    if (!window.locabr || !project) return;
    try {
      const res = await window.locabr.installUnrealMod(project.gameFolder, pakPath);
      pushToast('success', `Mod instalado em ${res.installedPath}!`);
    } catch (err) {
      pushToast('error', (err as Error).message);
    }
  };

  const handleUninstallUnrealMod = async () => {
    if (!window.locabr || !project) return;
    const res = await window.locabr.uninstallUnrealMod(project.gameFolder);
    pushToast(
      res.removed ? 'success' : 'info',
      res.removed ? 'Mod removido da pasta ~mods/ do jogo!' : 'Nenhum mod encontrado em ~mods/.'
    );
  };

  const handlePackUnrealMod = async (): Promise<PackModResult | null> => {
    if (!window.locabr || !project) return null;
    try {
      setIsBusy(true);
      const res = await window.locabr.packUnrealMod(project);
      pushToast(
        res.success ? 'success' : 'error',
        res.success
          ? `Mod LocaBR_PTBR_P.pak gerado com ${res.stringsApplied} tradução(ões)!`
          : res.error || 'Falha ao gerar o mod .pak.'
      );
      return res;
    } catch (err) {
      pushToast('error', (err as Error).message);
      return null;
    } finally {
      setIsBusy(false);
    }
  };

  const handleInject = async (options: {
    mode: 'in-place' | 'patch';
    createBackup: boolean;
  }): Promise<InjectResult | null> => {
    if (!window.locabr || !project) return null;
    try {
      setIsBusy(true);
      const { result, backup } = await window.locabr.injectTranslations(project, options);
      if (backup) {
        setProject((prev) =>
          prev ? { ...prev, backups: [backup, ...prev.backups] } : prev
        );
      }
      pushToast(
        result.success ? 'success' : 'error',
        result.success
          ? `${result.stringsApplied} tradução(ões) aplicada(s) em ${result.filesWritten} arquivo(s)!`
          : `Concluído com ${result.errors.length} erro(s).`
      );
      return result;
    } catch (err) {
      pushToast('error', (err as Error).message);
      return null;
    } finally {
      setIsBusy(false);
    }
  };

  const handleRestoreBackup = async (backup: BackupRecord) => {
    if (!window.locabr || !project) return;
    try {
      const { restoredFiles } = await window.locabr.restoreBackup(project.gameFolder, backup);
      pushToast('success', `Backup restaurado (${restoredFiles} arquivo(s)).`);
    } catch (err) {
      pushToast('error', (err as Error).message);
    }
  };

  const handleSaveProject = async () => {
    if (!window.locabr || !project) return;
    const savedPath = await window.locabr.saveProjectDialog(project);
    if (savedPath) pushToast('success', `Projeto salvo em ${savedPath}`);
  };

  const handleOpenProject = async () => {
    if (!window.locabr) return;
    const loaded = await window.locabr.openProjectDialog();
    if (loaded) {
      setProject(loaded.project);
      setActiveTab('editor');
      pushToast('success', `Projeto "${loaded.project.name}" carregado!`);
    }
  };

  const handleExportCsv = async () => {
    if (!window.locabr || !project) return;
    const savedPath = await window.locabr.exportCsvDialog(project);
    if (savedPath) pushToast('success', `CSV exportado para ${savedPath}`);
  };

  const handleSaveSettings = async (next: AppSettings) => {
    setSettings(next);
    if (window.locabr) {
      await window.locabr.saveSettings(next);
    }
    setShowSettings(false);
    pushToast('success', 'Configurações salvas!');
  };

  return (
    <div className="h-screen w-screen flex flex-col studio-bg text-slate-100 overflow-hidden">
      <TitleBar projectName={project?.name} />
      <div className="flex-1 flex overflow-hidden">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        project={project}
        settings={settings}
        onOpenSettings={() => setShowSettings(true)}
        onSaveProject={handleSaveProject}
        onOpenProject={handleOpenProject}
        flaggedCount={flaggedCount}
      />

      <main className="flex-1 h-full overflow-hidden">
        {activeTab === 'dashboard' && (
          <DashboardView
            project={project}
            settings={settings}
            recentProjects={recentProjects}
            hasAutosave={hasAutosave}
            onRestoreAutosave={handleRestoreAutosave}
            onOpenRecent={handleOpenRecent}
            onStartScan={() => handleScanFolder()}
            onTrySampleGame={handleTrySampleGame}
            onOpenProject={handleOpenProject}
            onNavigate={setActiveTab}
            flaggedCount={flaggedCount}
          />
        )}

        {activeTab === 'scanner' && (
          <ScannerView
            scanResult={scanResult}
            onScanFolder={handleScanFolder}
            onExtractUnrealPaks={handleExtractUnrealPaks}
            onExtractRenpyRpa={handleExtractRenpyRpa}
            onExtractUnityTexts={handleExtractUnityTexts}
            onOpenTblRom={handleOpenTblRom}
            onTrySampleGame={handleTrySampleGame}
            onToggleFile={handleToggleFile}
            onToggleAll={handleToggleAll}
            onCreateProject={handleCreateProject}
            defaultTone={settings.defaultTone}
            isBusy={isBusy}
            pakWarnings={pakWarnings}
          />
        )}

        {activeTab === 'editor' && project && (
          <EditorView
            project={project}
            settings={settings}
            onUpdateEntry={handleUpdateEntry}
            onTranslateIds={handleTranslateIds}
            onCancelTranslation={handleCancelTranslation}
            onBatchReplace={handleBatchReplace}
            isTranslating={isTranslating}
            progress={progress}
          />
        )}

        {activeTab === 'glossary' && project && (
          <GlossaryView
            terms={project.glossary}
            entries={project.entries}
            onAddTerm={handleAddGlossaryTerm}
            onAddManyTerms={handleAddManyGlossaryTerms}
            onDeleteTerm={handleDeleteGlossaryTerm}
          />
        )}

        {activeTab === 'export' && project && (
          <ExportView
            project={project}
            autoBackupDefault={settings.autoBackupBeforeInject}
            onInject={handleInject}
            onPackUnrealMod={handlePackUnrealMod}
            onInstallUnrealMod={handleInstallUnrealMod}
            onUninstallUnrealMod={handleUninstallUnrealMod}
            onRestoreBackup={handleRestoreBackup}
            onExportCsv={handleExportCsv}
            onExportCommunityPatch={handleExportCommunityPatch}
            onImportCommunityPatch={handleImportCommunityPatch}
            onOpenFolder={async (p) => {
              await window.locabr?.openPath(p);
            }}
            isBusy={isBusy}
          />
        )}
      </main>
      </div>

      {showSettings && (
        <SettingsModal
          settings={settings}
          tmCount={tmCount}
          onSave={handleSaveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
