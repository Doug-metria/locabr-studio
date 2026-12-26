import React from 'react';
import {
  LayoutDashboard,
  FolderSearch,
  Languages,
  BookMarked,
  PackageCheck,
  Settings,
  Save,
  FolderOpen,
} from 'lucide-react';
import type { ActiveTab, AppSettings, LocaBRProject } from '../types/app';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  project: LocaBRProject | null;
  settings: AppSettings;
  onOpenSettings: () => void;
  onSaveProject: () => void;
  onOpenProject: () => void;
  flaggedCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  project,
  settings,
  onOpenSettings,
  onSaveProject,
  onOpenProject,
  flaggedCount,
}) => {
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
    disabled?: boolean;
    badge?: number | string;
    badgeTone?: 'warn' | 'neutral';
  }> = [
    { id: 'dashboard', label: 'Bento Hub', icon: <LayoutDashboard className="w-[17px] h-[17px]" /> },
    { id: 'scanner', label: 'Scanner', icon: <FolderSearch className="w-[17px] h-[17px]" /> },
    {
      id: 'editor',
      label: 'Editor',
      icon: <Languages className="w-[17px] h-[17px]" />,
      disabled: !project,
      badge: flaggedCount > 0 ? flaggedCount : undefined,
      badgeTone: 'warn',
    },
    {
      id: 'glossary',
      label: 'Glossário',
      icon: <BookMarked className="w-[17px] h-[17px]" />,
      disabled: !project,
      badge: project?.glossary.length || undefined,
      badgeTone: 'neutral',
    },
    {
      id: 'export',
      label: 'Exportar / .pak',
      icon: <PackageCheck className="w-[17px] h-[17px]" />,
      disabled: !project,
    },
  ];

  const translatedCount = project
    ? project.entries.filter((e) => e.target.trim().length > 0).length
    : 0;
  const totalCount = project?.entries.length || 0;
  const pct = totalCount > 0 ? Math.round((translatedCount / totalCount) * 100) : 0;

  return (
    <aside className="w-[232px] shrink-0 h-full bg-[#0c0c12]/90 border-r border-white/[0.07] flex flex-col p-3 gap-2">
      <nav className="flex-1 space-y-1 pt-2 overflow-y-auto">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              disabled={item.disabled}
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-[13px] font-semibold transition-all ${
                active
                  ? 'bg-rose-500/18 text-white ring-1 ring-rose-500/40'
                  : item.disabled
                  ? 'text-zinc-600 cursor-not-allowed'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <span className={active ? 'text-rose-400' : item.disabled ? 'text-zinc-700' : 'text-zinc-500'}>
                {item.icon}
              </span>
              <span className="flex-1 text-left">{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    item.badgeTone === 'warn'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-white/[0.08] text-zinc-300'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        {project && (
          <div className="mt-5 p-4 rounded-2xl bg-white/[0.03] border border-white/[0.07] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">
                Progresso
              </span>
              <span className="text-xs font-extrabold text-rose-400">{pct}%</span>
            </div>
            <p className="text-xs font-semibold text-white truncate" title={project.name}>
              {project.name}
            </p>
            <div className="w-full h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-500 to-orange-400 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
      </nav>

      <div className="pt-2 border-t border-white/[0.07] space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={onOpenProject}
            className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-xs font-medium text-zinc-200 transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
            Abrir
          </button>
          <button
            onClick={onSaveProject}
            disabled={!project}
            className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-35 text-xs font-medium text-zinc-200 transition-colors"
          >
            <Save className="w-3.5 h-3.5 text-zinc-400" />
            Salvar
          </button>
        </div>

        <button
          onClick={onOpenSettings}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-white/[0.06] text-xs font-medium text-zinc-300 transition-colors"
        >
          <Settings className="w-4 h-4 text-zinc-400" />
          <span className="flex-1 text-left truncate">
            {settings.provider === 'ollama'
              ? `Ollama (${settings.ollamaModel})`
              : settings.provider === 'gemini'
              ? 'Gemini API'
              : settings.provider === 'deepl'
              ? 'DeepL API'
              : 'Modo Demo'}
          </span>
          <span
            className={`w-2 h-2 rounded-full ${
              settings.provider === 'demo' ? 'bg-amber-400' : 'bg-emerald-400'
            }`}
          />
        </button>
      </div>
    </aside>
  );
};
