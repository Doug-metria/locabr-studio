import React, { useState } from 'react';
import {
  PackageCheck,
  ShieldCheck,
  FolderOutput,
  FileSpreadsheet,
  RotateCcw,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import type { BackupRecord, InjectResult, LocaBRProject, PackModResult } from '../types/app';

interface ExportViewProps {
  project: LocaBRProject;
  autoBackupDefault: boolean;
  onInject: (options: { mode: 'in-place' | 'patch'; createBackup: boolean }) => Promise<InjectResult | null>;
  onPackUnrealMod: () => Promise<PackModResult | null>;
  onInstallUnrealMod: (pakPath: string) => Promise<void>;
  onUninstallUnrealMod: () => Promise<void>;
  onRestoreBackup: (backup: BackupRecord) => Promise<void>;
  onExportCsv: () => Promise<void>;
  onExportCommunityPatch: () => Promise<void>;
  onImportCommunityPatch: () => Promise<void>;
  onOpenFolder: (folderPath: string) => Promise<void>;
  isBusy: boolean;
}

export const ExportView: React.FC<ExportViewProps> = ({
  project,
  autoBackupDefault,
  onInject,
  onPackUnrealMod,
  onInstallUnrealMod,
  onUninstallUnrealMod,
  onRestoreBackup,
  onExportCsv,
  onExportCommunityPatch,
  onImportCommunityPatch,
  onOpenFolder,
  isBusy,
}) => {
  const [mode, setMode] = useState<'patch' | 'in-place'>('patch');
  const [createBackup, setCreateBackup] = useState(autoBackupDefault);
  const [lastResult, setLastResult] = useState<InjectResult | null>(null);
  const [lastPak, setLastPak] = useState<PackModResult | null>(null);

  const translatedCount = project.entries.filter((e) => e.target.trim().length > 0).length;
  const reviewedCount = project.entries.filter((e) => e.status === 'reviewed').length;

  const handleApply = async () => {
    const res = await onInject({ mode, createBackup });
    if (res) setLastResult(res);
  };

  return (
    <div className="h-full overflow-y-auto p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <PackageCheck className="w-6 h-6 text-brand-400" />
            Aplicar Tradução & Exportar Patch
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Gere uma pasta de patch segura para compartilhar com a comunidade ou aplique diretamente no jogo com backup automático.
          </p>
        </div>

        {/* Readiness stats */}
        <div className="grid grid-cols-3 gap-4">
          <div className="glass-panel rounded-2xl p-4">
            <p className="text-xs text-slate-400">Prontas para aplicar</p>
            <p className="text-2xl font-bold text-brand-400 mt-1">{translatedCount}</p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <p className="text-xs text-slate-400">Revisadas manualmente</p>
            <p className="text-2xl font-bold text-accent-400 mt-1">{reviewedCount}</p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <p className="text-xs text-slate-400">Backups salvos</p>
            <p className="text-2xl font-bold text-white mt-1">{project.backups.length}</p>
          </div>
        </div>

        {/* Mode Selection */}
        <div className="glass-panel rounded-2xl p-6 space-y-5">
          <div className="grid md:grid-cols-2 gap-4">
            <button
              onClick={() => setMode('patch')}
              className={`p-4 rounded-2xl border text-left transition-all ${
                mode === 'patch'
                  ? 'bg-brand-500/10 border-brand-500/40'
                  : 'bg-obsidian-950 border-white/10 hover:border-white/20'
              }`}
            >
              <FolderOutput className="w-5 h-5 text-brand-400 mb-2" />
              <h4 className="font-semibold text-white text-sm">Exportar Patch (Recomendado)</h4>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Cria os arquivos traduzidos em <code className="text-slate-200">locabr_patch/</code> sem modificar o jogo original. Ideal para testar e distribuir para a comunidade.
              </p>
            </button>

            <button
              onClick={() => setMode('in-place')}
              className={`p-4 rounded-2xl border text-left transition-all ${
                mode === 'in-place'
                  ? 'bg-amber-500/10 border-amber-500/40'
                  : 'bg-obsidian-950 border-white/10 hover:border-white/20'
              }`}
            >
              <ShieldCheck className="w-5 h-5 text-amber-400 mb-2" />
              <h4 className="font-semibold text-white text-sm">Aplicar Direto no Jogo</h4>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Substitui os arquivos na pasta original do jogo. Recomenda-se manter o backup automático ativado.
              </p>
            </button>
          </div>

          {mode === 'in-place' && (
            <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={createBackup}
                onChange={(e) => setCreateBackup(e.target.checked)}
                className="accent-brand-500 w-4 h-4"
              />
              Criar backup automático dos arquivos originais em <code className="text-amber-300">.locabr_backups/</code> antes de gravar
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/5">
            <button
              onClick={onExportCsv}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-obsidian-800 hover:bg-obsidian-700 border border-white/10 text-xs font-medium text-slate-200 transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 text-brand-400" />
              Exportar Planilha CSV
            </button>

            <button
              disabled={isBusy || translatedCount === 0}
              onClick={handleApply}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-400 disabled:opacity-40 text-obsidian-950 font-semibold text-sm transition-colors shadow-lg shadow-brand-500/20"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <PackageCheck className="w-4 h-4" />
              )}
              {mode === 'patch' ? 'Gerar Pasta de Patch' : 'Aplicar Tradução no Jogo'}
            </button>
          </div>
        </div>

        {/* Unreal Mod .pak Generator Card */}
        {project.engine === 'unreal' && (
          <div className="rounded-2xl border border-sky-400/30 bg-gradient-to-br from-sky-950/45 via-[#0c1423] to-[#0a0f19] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-lg">
                <h4 className="text-sm font-bold text-white">Gerar Mod Unreal Engine (LocaBR_PTBR_P.pak)</h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Empacota automaticamente seus <code className="text-sky-300">.locres</code> traduzidos usando o <code className="text-sky-300">repak.exe</code> embutido — pronto para copiar na pasta <code className="text-white">Content/Paks/~mods/</code> do jogo!
                </p>
              </div>
              <button
                disabled={isBusy || translatedCount === 0}
                onClick={async () => {
                  const res = await onPackUnrealMod();
                  if (res) setLastPak(res);
                }}
                className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs disabled:opacity-40"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PackageCheck className="w-4 h-4" />}
                Gerar LocaBR_PTBR_P.pak
              </button>
            </div>
            {lastPak && (
              <div className={`text-xs rounded-xl p-3 border ${lastPak.success ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200' : 'border-rose-400/30 bg-rose-500/10 text-rose-200'}`}>
                {lastPak.success ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>
                      Mod gerado com <strong>{lastPak.stringsApplied}</strong> tradução(ões): <code className="font-mono text-white">{lastPak.pakPath}</code>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => onInstallUnrealMod(lastPak.pakPath)}
                        className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#03150e] font-bold text-[11px]"
                      >
                        Instalar em ~mods/
                      </button>
                      <button
                        onClick={() => onUninstallUnrealMod()}
                        className="px-3 py-1 rounded-lg bg-white/[0.08] hover:bg-rose-500/30 text-zinc-200 font-medium text-[11px]"
                      >
                        Remover
                      </button>
                      <button
                        onClick={() => onOpenFolder(lastPak.pakPath.replace(/[\\/][^\\/]+$/, ''))}
                        className="inline-flex items-center gap-1 text-emerald-300 hover:underline"
                      >
                        Abrir pasta <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <span>Erro ao gerar mod: {lastPak.error}</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Community Patch Card */}
        <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-lg">
            <h4 className="text-sm font-bold text-white">Patch da Comunidade (.locabr-patch.json)</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              Compartilhe apenas as traduções e o glossário em um arquivo leve — ou importe um patch de outro tradutor para mesclar automaticamente no seu projeto (mesmo após updates do jogo).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onImportCommunityPatch}
              className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-xs font-semibold text-slate-200 transition-colors"
            >
              Importar & Mesclar
            </button>
            <button
              disabled={translatedCount === 0}
              onClick={onExportCommunityPatch}
              className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 disabled:opacity-40 text-xs font-semibold text-cyan-200 transition-colors"
            >
              Exportar Patch
            </button>
          </div>
        </div>

        {/* Last Result */}
        {lastResult && (
          <div
            className={`rounded-2xl border p-5 space-y-2 ${
              lastResult.success
                ? 'border-brand-500/30 bg-brand-500/10'
                : 'border-amber-500/30 bg-amber-500/10'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-white flex items-center gap-2">
                {lastResult.success ? (
                  <CheckCircle2 className="w-4 h-4 text-brand-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                )}
                {lastResult.filesWritten} arquivo(s) gravado(s) • {lastResult.stringsApplied} linha(s) aplicada(s)
              </p>
              <button
                onClick={() => onOpenFolder(lastResult.outputDir)}
                className="inline-flex items-center gap-1 text-xs text-brand-300 hover:text-brand-200 font-medium"
              >
                Abrir pasta <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs font-mono text-slate-300">{lastResult.outputDir}</p>
            {lastResult.errors.map((err, i) => (
              <p key={i} className="text-xs text-rose-300">
                • {err}
              </p>
            ))}
          </div>
        )}

        {/* Backups History */}
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5 bg-obsidian-850/60">
            <h4 className="text-xs font-semibold text-slate-300">Backups disponíveis</h4>
          </div>
          {project.backups.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Nenhum backup criado ainda. Backups são gerados automaticamente ao aplicar diretamente no jogo.
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {project.backups.map((b) => (
                <div key={b.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">{b.label}</p>
                    <p className="text-[11px] font-mono text-slate-400 truncate">{b.backupDir}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-400">{b.fileCount} arq.</span>
                    <button
                      onClick={() => onRestoreBackup(b)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-obsidian-800 hover:bg-obsidian-700 border border-white/10 text-xs text-slate-200"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restaurar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
