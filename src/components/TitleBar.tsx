import React, { useState } from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';

interface TitleBarProps {
  projectName?: string;
}

export const TitleBar: React.FC<TitleBarProps> = ({ projectName }) => {
  const [maximized, setMaximized] = useState(false);

  const handleToggleMax = async () => {
    if (!window.locabr) return;
    const isMax = await window.locabr.toggleMaximizeWindow();
    setMaximized(isMax);
  };

  return (
    <header
      className="h-9 shrink-0 bg-[#09090d]/95 border-b border-white/[0.07] flex items-center justify-between select-none z-40"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div className="flex items-center gap-2.5 pl-4 min-w-0">
        <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.85)]" />
        <span className="text-[12px] font-bold tracking-tight text-white">
          LocaBR <span className="text-zinc-400 font-medium">Studio</span>
        </span>
        {projectName && (
          <>
            <span className="text-zinc-700 text-xs">/</span>
            <span className="text-[11px] font-medium text-zinc-400 truncate max-w-[280px]">
              {projectName}
            </span>
          </>
        )}
      </div>

      <div
        className="flex items-center h-full"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <button
          onClick={() => window.locabr?.minimizeWindow()}
          className="h-full w-11 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
          title="Minimizar"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleToggleMax}
          className="h-full w-11 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
          title={maximized ? 'Restaurar' : 'Maximizar'}
        >
          {maximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
        </button>
        <button
          onClick={() => window.locabr?.closeWindow()}
          className="h-full w-11 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-rose-600 transition-colors"
          title="Fechar"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
