import React from 'react';
import {
  FolderSearch,
  Languages,
  BookMarked,
  PackageCheck,
  ArrowRight,
  FolderOpen,
  Cpu,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import type { ActiveTab, AppSettings, LocaBRProject, RecentProjectInfo } from '../types/app';

interface DashboardViewProps {
  project: LocaBRProject | null;
  settings: AppSettings;
  recentProjects: RecentProjectInfo[];
  hasAutosave: boolean;
  onRestoreAutosave: () => void;
  onOpenRecent: (filePath: string) => void;
  onStartScan: () => void;
  onTrySampleGame: () => void;
  onOpenProject: () => void;
  onNavigate: (tab: ActiveTab) => void;
  flaggedCount: number;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  project,
  settings,
  recentProjects,
  hasAutosave,
  onRestoreAutosave,
  onOpenRecent,
  onStartScan,
  onTrySampleGame,
  onOpenProject,
  onNavigate,
  flaggedCount,
}) => {
  const total = project?.entries.length ?? 0;
  const translated = project ? project.entries.filter((e) => e.target.trim().length > 0).length : 0;
  const reviewed = project ? project.entries.filter((e) => e.status === 'reviewed').length : 0;
  const pct = total > 0 ? Math.round((translated / total) * 100) : 0;

  const providerName =
    settings.provider === 'gemini'
      ? 'Gemini API'
      : settings.provider === 'ollama'
      ? settings.ollamaModel || 'Qwen 2.5'
      : settings.provider === 'deepl'
      ? 'DeepL API'
      : 'Modo Demo';

  const providerMeta =
    settings.provider === 'ollama'
      ? 'Local • Grátis • Offline'
      : settings.provider === 'gemini' && settings.geminiApiKey
      ? 'Nuvem • Alta Qualidade'
      : settings.provider === 'deepl' && settings.deeplApiKey
      ? 'Neural • Rápido'
      : 'Configure uma IA nas opções';

  return (
    <div className="h-full overflow-y-auto px-7 py-6">
      <div className="max-w-6xl mx-auto h-full flex flex-col justify-center">
        {/* Bento Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 auto-rows-[minmax(190px,auto)]">
          {/* HERO BENTO (spans 2 cols) */}
          <div className="md:col-span-2 rounded-[28px] p-8 md:p-9 border border-rose-500/30 bg-gradient-to-br from-rose-500/20 via-[#14141c] to-[#0e0e14] flex flex-col justify-between shadow-2xl relative overflow-hidden">
            <div className="absolute -right-20 -top-20 w-72 h-72 rounded-full bg-rose-500/15 blur-3xl pointer-events-none" />
            <div className="relative z-10 space-y-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.14em] text-rose-300 uppercase">
                <Sparkles className="w-3.5 h-3.5" />
                {project ? `Projeto Ativo • ${project.engineLabel}` : 'Hub de Tradução PT-BR'}
              </span>
              <h2 className="text-3xl md:text-4xl font-extrabold text-white tracking-tight leading-[1.1]">
                {project ? project.name : 'Traduza qualquer jogo para Português do Brasil.'}
              </h2>
              <p className="text-sm text-zinc-300 max-w-xl leading-relaxed">
                {project
                  ? `${total.toLocaleString('pt-BR')} falas extraídas • ${reviewed.toLocaleString('pt-BR')} revisadas manualmente • Pronto para continuar.`
                  : 'Extração automática de Unreal Engine (.pak / .locres), RPG Maker, Ren\'Py, JSON, CSV e PO com IA local gratuita ou Gemini.'}
              </p>
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-3 mt-7">
              {project ? (
                <>
                  <button
                    onClick={() => onNavigate('editor')}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-white hover:bg-zinc-100 text-zinc-950 font-extrabold text-sm transition-all shadow-lg"
                  >
                    Continuar Revisão
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={onStartScan}
                    className="btn-primary inline-flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm"
                  >
                    <FolderSearch className="w-4 h-4" />
                    Abrir Outro Jogo
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={onStartScan}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-white hover:bg-zinc-100 text-zinc-950 font-extrabold text-sm transition-all shadow-lg"
                  >
                    <FolderSearch className="w-4 h-4" />
                    Selecionar Pasta do Jogo
                  </button>
                  <button
                    onClick={onTrySampleGame}
                    className="btn-primary inline-flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm"
                  >
                    Testar Jogo de Exemplo
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={onOpenProject}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 font-semibold text-sm transition-colors"
                  >
                    <FolderOpen className="w-4 h-4" />
                    Abrir Projeto
                  </button>
                </>
              )}
            </div>
          </div>

          {/* PROGRESS BENTO */}
          <button
            onClick={() => project && onNavigate('editor')}
            className="glass-panel glass-panel-hover rounded-[28px] p-7 text-left flex flex-col justify-between"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-400">
              <span>Progresso Geral</span>
              <Languages className="w-4 h-4 text-rose-400" />
            </div>
            <div>
              <div className="text-5xl font-extrabold tracking-tight text-rose-400 leading-none">
                {pct}%
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/[0.08] mt-4 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-500 to-orange-400 transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-xs text-zinc-400 mt-2.5">
                {project
                  ? `${translated.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')} falas`
                  : 'Nenhum projeto aberto'}
              </p>
            </div>
          </button>

          {/* AI ENGINE BENTO */}
          <div className="glass-panel rounded-[28px] p-7 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-400">
              <span>Motor de IA</span>
              <Cpu className="w-4 h-4 text-orange-400" />
            </div>
            <div>
              <div className="text-2xl font-extrabold text-white tracking-tight truncate">
                {providerName}
              </div>
              <p className="text-xs text-emerald-400 font-medium mt-1.5 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
                {providerMeta}
              </p>
            </div>
          </div>

          {/* GLOSSARY BENTO */}
          <button
            onClick={() => project && onNavigate('glossary')}
            className="glass-panel glass-panel-hover rounded-[28px] p-7 text-left flex flex-col justify-between"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-400">
              <span>Glossário & QA</span>
              <BookMarked className="w-4 h-4 text-zinc-300" />
            </div>
            <div>
              <div className="flex items-baseline gap-3">
                <span className="text-4xl font-extrabold text-white tracking-tight">
                  {project?.glossary.length ?? 0}
                </span>
                {flaggedCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full">
                    <AlertTriangle className="w-3 h-3" /> {flaggedCount} avisos
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-1.5">
                termos travados para consistência
              </p>
            </div>
          </button>

          {/* EXPORT / MOD .PAK BENTO */}
          <button
            onClick={() => (project ? onNavigate('export') : onStartScan())}
            className="rounded-[28px] p-7 text-left flex flex-col justify-between border border-emerald-400/30 bg-gradient-to-br from-emerald-500/18 via-[#11191a] to-[#0b0e12] hover:border-emerald-400/50 transition-all hover:-translate-y-0.5 shadow-xl"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
              <span>Exportação Direta</span>
              <PackageCheck className="w-4 h-4 text-emerald-300" />
            </div>
            <div>
              <div className="text-xl font-extrabold text-white tracking-tight">
                LocaBR_PTBR_P.pak
              </div>
              <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
                Gere o mod pronto para <code className="text-emerald-300">~mods/</code> ou exporte patch da comunidade.
              </p>
            </div>
          </button>
        </div>

        {/* Autosave Restore & Recent Projects Strip */}
        {(hasAutosave && !project) || recentProjects.length > 0 ? (
          <div className="mt-5 glass-panel rounded-[24px] p-5 flex flex-wrap items-center justify-between gap-4">
            {hasAutosave && !project ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-zinc-300">
                  Encontramos um <strong className="text-white">auto-salvamento</strong> da sua última sessão.
                </span>
                <button
                  onClick={onRestoreAutosave}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs transition-colors"
                >
                  Retomar Projeto
                </button>
              </div>
            ) : null}

            {recentProjects.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] uppercase tracking-wider text-zinc-500 font-bold mr-1">
                  Recentes:
                </span>
                {recentProjects.slice(0, 4).map((rp) => (
                  <button
                    key={rp.filePath}
                    onClick={() => onOpenRecent(rp.filePath)}
                    className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 transition-colors"
                    title={rp.filePath}
                  >
                    {rp.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
