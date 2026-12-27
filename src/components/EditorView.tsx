import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Wand2,
  Copy,
  Replace,
  Loader2,
  Filter,
  Tag,
  ChevronUp,
  ChevronDown,
  Square,
} from 'lucide-react';
import { checkPlaceholders } from '../lib/placeholders';
import { computeWordDiff } from '../lib/diff';
import { RotateCcw } from 'lucide-react';
import type {
  AppSettings,
  EntryStatus,
  LocaBRProject,
  TranslateBatchProgress,
  TranslationEntry,
} from '../types/app';

interface EditorViewProps {
  project: LocaBRProject;
  settings: AppSettings;
  onUpdateEntry: (id: string, patch: Partial<TranslationEntry>) => void;
  onTranslateIds: (entryIds: string[], mode?: 'translate' | 'review') => Promise<void>;
  onCancelTranslation: () => void;
  onBatchReplace: (find: string, replaceWith: string, onlyFilteredIds: string[]) => number;
  isTranslating: boolean;
  progress: TranslateBatchProgress | null;
}

type StatusFilter = 'all' | 'done' | 'ai-changed' | EntryStatus | 'tag-error';

export const EditorView: React.FC<EditorViewProps> = ({
  project,
  settings,
  onUpdateEntry,
  onTranslateIds,
  onCancelTranslation,
  onBatchReplace,
  isTranslating,
  progress,
}) => {
  const PAGE_SIZE = 100;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [fileFilter, setFileFilter] = useState<string>('all');
  const [namespaceFilter, setNamespaceFilter] = useState<string>('all');
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(
    project.entries[0]?.id ?? null
  );
  const [showReplace, setShowReplace] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [emptyApproveWarning, setEmptyApproveWarning] = useState(false);
  const [previewWidth, setPreviewWidth] = useState<42 | 54 | 68>(54);

  // Multi-select checkboxes (with Shift+Click range support)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const lastClickedRef = useRef<string | null>(null);

  // Live Elapsed Time & ETA counter during translate / review
  const [runStartMs, setRunStartMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(Date.now());

  useEffect(() => {
    if (isTranslating) {
      setRunStartMs((prev) => prev ?? Date.now());
      setNowMs(Date.now());
      const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
      return () => window.clearInterval(timer);
    }
    setRunStartMs(null);
  }, [isTranslating]);

  const formatDuration = (totalSec: number) => {
    const s = Math.max(0, Math.round(totalSec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  };

  const etaInfo = useMemo(() => {
    if (!isTranslating || !progress || !runStartMs) return null;
    const elapsedSec = Math.max(1, (nowMs - runStartMs) / 1000);
    const done = progress.done || 0;
    const total = progress.total || 0;
    const linesPerMin = done > 0 ? (done / elapsedSec) * 60 : 0;
    const remaining = Math.max(0, total - done);
    const etaSec = done >= 3 && linesPerMin > 0 ? (remaining / linesPerMin) * 60 : null;
    return {
      elapsed: formatDuration(elapsedSec),
      eta: etaSec !== null ? `~${formatDuration(etaSec)}` : 'calculando...',
      speed: done > 0 ? `${linesPerMin < 10 ? linesPerMin.toFixed(1) : Math.round(linesPerMin)} linhas/min` : null,
    };
  }, [isTranslating, progress, runStartMs, nowMs]);

  const selectedArray = useMemo(() => Array.from(selectedIds), [selectedIds]);
  const selectedTranslatedIds = useMemo(
    () =>
      project.entries
        .filter((e) => selectedIds.has(e.id) && e.target.trim().length > 0)
        .map((e) => e.id),
    [project.entries, selectedIds]
  );
  const selectedUndoableEntries = useMemo(
    () =>
      project.entries.filter(
        (e) => selectedIds.has(e.id) && e.changedByReview && e.previousTarget
      ),
    [project.entries, selectedIds]
  );

  const filesList = useMemo(() => {
    return Array.from(new Set(project.entries.map((e) => e.fileRelativePath))).sort();
  }, [project.entries]);

  const namespaceList = useMemo(() => {
    const ns = new Set<string>();
    for (const e of project.entries) {
      let group = '';
      if (e.keyPath.includes('::')) {
        group = e.keyPath.split('::')[0];
      } else if (e.keyPath.includes('.')) {
        group = e.keyPath.split('.')[0];
      }
      group = group.trim();
      // Ignore noisy technical/regex/URL group names
      if (
        !group ||
        group.length > 42 ||
        /[*@();/\\]|http/i.test(group)
      ) {
        continue;
      }
      ns.add(group);
    }
    return Array.from(ns).sort().slice(0, 120);
  }, [project.entries]);

  const counts = useMemo(() => {
    let pending = 0;
    let done = 0;
    let aiChanged = 0;
    let reviewed = 0;
    let issues = 0;
    for (const e of project.entries) {
      if (e.target.trim().length > 0) done++;
      else pending++;
      if (e.changedByReview) aiChanged++;
      if (e.status === 'reviewed') reviewed++;
      if (e.status === 'flagged' || !checkPlaceholders(e.source, e.target).valid) issues++;
    }
    return { all: project.entries.length, pending, done, aiChanged, reviewed, issues };
  }, [project.entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return project.entries.filter((entry) => {
      if (fileFilter !== 'all' && entry.fileRelativePath !== fileFilter) return false;
      if (namespaceFilter !== 'all') {
        const entryNs = entry.keyPath.includes('::')
          ? entry.keyPath.split('::')[0]
          : entry.keyPath.split('.')[0];
        if (entryNs !== namespaceFilter) return false;
      }
      if (statusFilter === 'done') {
        if (!entry.target.trim()) return false;
      } else if (statusFilter === 'ai-changed') {
        if (!entry.changedByReview) return false;
      } else if (statusFilter === 'tag-error') {
        if (checkPlaceholders(entry.source, entry.target).valid) return false;
      } else if (statusFilter !== 'all') {
        if (entry.status !== statusFilter) return false;
      }
      if (q) {
        const hay = `${entry.source} ${entry.target} ${entry.keyPath} ${entry.speaker || ''} ${entry.fileRelativePath}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [project.entries, search, statusFilter, fileFilter, namespaceFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedEntries = useMemo(() => {
    const start = safePage * PAGE_SIZE;
    return filteredEntries.slice(start, start + PAGE_SIZE);
  }, [filteredEntries, safePage]);

  const toggleMultiSelect = (id: string, shiftKey: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedRef.current) {
        const idxA = pagedEntries.findIndex((e) => e.id === lastClickedRef.current);
        const idxB = pagedEntries.findIndex((e) => e.id === id);
        if (idxA >= 0 && idxB >= 0) {
          const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
          for (let i = start; i <= end; i++) next.add(pagedEntries[i].id);
          lastClickedRef.current = id;
          return next;
        }
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      lastClickedRef.current = id;
      return next;
    });
  };

  const allPageChecked =
    pagedEntries.length > 0 && pagedEntries.every((e) => selectedIds.has(e.id));

  const toggleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageChecked) {
        for (const e of pagedEntries) next.delete(e.id);
      } else {
        for (const e of pagedEntries) next.add(e.id);
      }
      return next;
    });
  };

  const selectedIndex = useMemo(
    () => filteredEntries.findIndex((e) => e.id === selectedId),
    [filteredEntries, selectedId]
  );

  const selectedEntry = useMemo(
    () => (selectedIndex >= 0 ? filteredEntries[selectedIndex] : pagedEntries[0] ?? null),
    [filteredEntries, selectedIndex, pagedEntries]
  );

  const selectedCheck = selectedEntry
    ? checkPlaceholders(selectedEntry.source, selectedEntry.target)
    : { valid: true, missing: [], extra: [] };

  const pendingFilteredIds = useMemo(
    () => filteredEntries.filter((e) => !e.target.trim()).map((e) => e.id),
    [filteredEntries]
  );

  const pendingPageIds = useMemo(
    () => pagedEntries.filter((e) => !e.target.trim()).map((e) => e.id),
    [pagedEntries]
  );

  const translatedFilteredIds = useMemo(
    () => filteredEntries.filter((e) => e.target.trim().length > 0).map((e) => e.id),
    [filteredEntries]
  );

  const translatedPageIds = useMemo(
    () => pagedEntries.filter((e) => e.target.trim().length > 0).map((e) => e.id),
    [pagedEntries]
  );

  const reviewedFilteredIds = useMemo(
    () =>
      filteredEntries
        .filter((e) => e.target.trim().length > 0 && (e.status === 'reviewed' || e.changedByReview))
        .map((e) => e.id),
    [filteredEntries]
  );

  const isReviewedTab = statusFilter === 'reviewed' || statusFilter === 'ai-changed';

  const goToRelative = (delta: number) => {
    if (!selectedEntry || filteredEntries.length === 0) return;
    const idx = filteredEntries.findIndex((e) => e.id === selectedEntry.id);
    const nextIdx = Math.max(0, Math.min(filteredEntries.length - 1, idx + delta));
    setSelectedId(filteredEntries[nextIdx].id);
    setPage(Math.floor(nextIdx / PAGE_SIZE));
    setEmptyApproveWarning(false);
  };

  // Prevent approving blank translations as "reviewed"
  const handleMarkReviewedAndNext = () => {
    if (!selectedEntry) return;
    if (!selectedEntry.target.trim()) {
      setEmptyApproveWarning(true);
      return;
    }
    setEmptyApproveWarning(false);
    onUpdateEntry(selectedEntry.id, { status: 'reviewed' });
    const idx = filteredEntries.findIndex((e) => e.id === selectedEntry.id);
    if (idx >= 0 && idx < filteredEntries.length - 1) {
      const nextIdx = idx + 1;
      setSelectedId(filteredEntries[nextIdx].id);
      setPage(Math.floor(nextIdx / PAGE_SIZE));
    }
  };

  const handleSetStatus = (val: EntryStatus) => {
    if (!selectedEntry) return;
    if (val === 'reviewed' && !selectedEntry.target.trim()) {
      setEmptyApproveWarning(true);
      return;
    }
    setEmptyApproveWarning(false);
    onUpdateEntry(selectedEntry.id, { status: val });
  };

  const statusBadge = (entry: TranslationEntry) => {
    const ph = checkPlaceholders(entry.source, entry.target);
    if (!ph.valid) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/25">
          <AlertTriangle className="w-3 h-3" /> Tag
        </span>
      );
    }
    switch (entry.status) {
      case 'reviewed':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
            <CheckCircle2 className="w-3 h-3" /> Revisada
          </span>
        );
      case 'translated':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-400/25">
            <Sparkles className="w-3 h-3" /> Auto
          </span>
        );
      case 'flagged':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-400/25">
            <AlertTriangle className="w-3 h-3" /> Atenção
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/[0.04] text-slate-400 border border-white/[0.08]">
            <Clock className="w-3 h-3" /> Pendente
          </span>
        );
    }
  };

  const charRatio =
    selectedEntry && selectedEntry.source.length > 0 && selectedEntry.target.trim().length > 0
      ? Math.round((selectedEntry.target.length / selectedEntry.source.length) * 100)
      : null;

  const prevEntry = useMemo(() => {
    if (!selectedEntry) return null;
    const idx = project.entries.findIndex((e) => e.id === selectedEntry.id);
    if (idx <= 0) return null;
    const candidate = project.entries[idx - 1];
    return candidate.fileRelativePath === selectedEntry.fileRelativePath ? candidate : null;
  }, [project.entries, selectedEntry]);

  const previewLines = useMemo(() => {
    if (!selectedEntry) return [];
    const text = selectedEntry.target.trim() || selectedEntry.source;
    const out: string[] = [];
    for (const para of text.split(/\r?\n/)) {
      const words = para.split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        out.push('');
        continue;
      }
      let cur = '';
      for (const w of words) {
        if (!cur) cur = w;
        else if (cur.length + 1 + w.length <= previewWidth) cur += ' ' + w;
        else {
          out.push(cur);
          cur = w;
        }
      }
      if (cur) out.push(cur);
    }
    return out;
  }, [selectedEntry, previewWidth]);

  const origLineCount = selectedEntry ? selectedEntry.source.split(/\r?\n/).length : 0;
  const widestPreviewLine = previewLines.reduce((m, l) => Math.max(m, l.length), 0);
  const qaOverflow = widestPreviewLine > previewWidth;
  const qaMissingGlossary = useMemo(() => {
    if (!selectedEntry || !selectedEntry.target.trim()) return [];
    const missing: string[] = [];
    for (const g of project.glossary) {
      if (!g.source || !g.target) continue;
      const re = new RegExp(`\\b${g.source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      if (re.test(selectedEntry.source) && !selectedEntry.target.includes(g.target)) {
        missing.push(`${g.source} → ${g.target}`);
      }
    }
    return missing.slice(0, 3);
  }, [selectedEntry, project.glossary]);
  const qaAllOk =
    Boolean(selectedEntry?.target.trim()) &&
    selectedCheck.valid &&
    !qaOverflow &&
    qaMissingGlossary.length === 0;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Toolbar */}
      <div className="px-6 py-4 border-b border-white/[0.06] bg-[#080b12]/80 backdrop-blur-xl space-y-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight leading-tight">
              Editor & Revisão Manual
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {filteredEntries.length} de {project.entries.length} linha(s) • <kbd className="px-1.5 py-0.5 rounded bg-white/[0.07] text-slate-300 font-mono text-[10px]">Ctrl+Enter</kbd> aprova e avança
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowReplace((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                showReplace
                  ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/30'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 border-white/[0.08]'
              }`}
            >
              <Replace className="w-3.5 h-3.5" />
              Substituir
            </button>
            {isTranslating ? (
              <button
                onClick={onCancelTranslation}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition-colors shadow-lg"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Parar
              </button>
            ) : (
              <>
                <button
                  disabled={translatedFilteredIds.length === 0}
                  onClick={() => onTranslateIds(translatedFilteredIds, 'review')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 disabled:opacity-40 text-xs font-semibold text-cyan-200 transition-colors"
                  title={
                    isReviewedTab
                      ? 'Re-revisar com a IA todas as linhas já revisadas desta aba'
                      : 'Pedir para a IA revisar TODAS as linhas já traduzidas do filtro atual'
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-cyan-300" />
                  {isReviewedTab
                    ? `Re-revisar Tudo (${translatedFilteredIds.length})`
                    : `Revisar Tudo com IA (${translatedFilteredIds.length})`}
                </button>
                {!isReviewedTab && reviewedFilteredIds.length > 0 && (
                  <button
                    disabled={reviewedFilteredIds.length === 0}
                    onClick={() => onTranslateIds(reviewedFilteredIds, 'review')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-xs font-semibold text-emerald-200 transition-colors"
                    title="Re-revisar apenas as linhas que já foram revisadas anteriormente"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-emerald-300" />
                    Re-revisar ({reviewedFilteredIds.length})
                  </button>
                )}
                <button
                  disabled={translatedPageIds.length === 0}
                  onClick={() => onTranslateIds(translatedPageIds, 'review')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-40 text-xs font-semibold text-zinc-200 transition-colors"
                  title={
                    isReviewedTab
                      ? 'Re-revisar apenas as linhas desta página (até 100)'
                      : 'Revisar apenas as linhas traduzidas desta página (até 100)'
                  }
                >
                  {isReviewedTab
                    ? `Re-revisar Página (${translatedPageIds.length})`
                    : `Revisar Página (${translatedPageIds.length})`}
                </button>
                <button
                  disabled={pendingPageIds.length === 0}
                  onClick={() => onTranslateIds(pendingPageIds, 'translate')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-40 text-xs font-semibold text-white transition-colors"
                  title="Traduzir apenas as linhas pendentes desta página (até 100)"
                >
                  <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                  Traduzir Página ({pendingPageIds.length})
                </button>
                <button
                  disabled={pendingFilteredIds.length === 0}
                  onClick={() => onTranslateIds(pendingFilteredIds)}
                  className="btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Traduzir Tudo ({pendingFilteredIds.length})
                  <span className="text-[10px] opacity-80">
                    [
                    {settings.provider === 'demo'
                      ? 'Demo'
                      : settings.provider === 'ollama'
                      ? 'Ollama'
                      : settings.provider === 'deepl'
                      ? 'DeepL'
                      : 'Gemini'}
                    ]
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Quick Status Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Todas', count: counts.all },
              { id: 'pending', label: 'Pendentes', count: counts.pending },
              { id: 'done', label: 'Já Traduzidas', count: counts.done },
              { id: 'ai-changed', label: 'Alteradas (IA)', count: counts.aiChanged },
              { id: 'reviewed', label: 'Revisadas', count: counts.reviewed },
              { id: 'tag-error', label: 'Erro de Tag', count: counts.issues },
            ] as Array<{ id: StatusFilter; label: string; count: number }>
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(0);
                }}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                  active
                    ? 'bg-rose-500/20 border-rose-400/45 text-white shadow-sm'
                    : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-white hover:bg-white/[0.07]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                    active ? 'bg-rose-500/30 text-rose-100' : 'bg-white/[0.06] text-zinc-400'
                  }`}
                >
                  {tab.count.toLocaleString('pt-BR')}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Buscar no original, tradução, personagem ou chave..."
              className="w-full pl-10 pr-3 py-2 rounded-xl bg-black/35 border border-white/[0.08] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400/50"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as StatusFilter);
                setPage(0);
              }}
              className="px-3 py-2 rounded-xl bg-[#121218] border border-white/[0.08] text-xs text-slate-200 focus:outline-none focus:border-rose-400/50"
            >
              <option className="bg-[#121218] text-white" value="all">Todos os status</option>
              <option className="bg-[#121218] text-white" value="done">Já traduzidas ({counts.done})</option>
              <option className="bg-[#121218] text-white" value="pending">Pendentes</option>
              <option className="bg-[#121218] text-white" value="translated">Auto-traduzidas</option>
              <option className="bg-[#121218] text-white" value="reviewed">Revisadas</option>
              <option className="bg-[#121218] text-white" value="flagged">Com atenção</option>
              <option className="bg-[#121218] text-white" value="tag-error">Com erro de tag</option>
            </select>
          </div>

          <select
            value={fileFilter}
            onChange={(e) => {
              setFileFilter(e.target.value);
              setPage(0);
            }}
            className="px-3 py-2 rounded-xl bg-[#121218] border border-white/[0.08] text-xs text-slate-200 max-w-[200px] truncate focus:outline-none focus:border-rose-400/50"
          >
            <option className="bg-[#121218] text-white" value="all">
              Todos os arquivos ({filesList.length})
            </option>
            {filesList.map((f) => (
              <option className="bg-[#121218] text-white" key={f} value={f}>
                {f.split('/').pop()}
              </option>
            ))}
          </select>

          {namespaceList.length > 1 && (
            <select
              value={namespaceFilter}
              onChange={(e) => {
                setNamespaceFilter(e.target.value);
                setPage(0);
              }}
              className="px-3 py-2 rounded-xl bg-[#121218] border border-white/[0.08] text-xs text-cyan-200 max-w-[210px] truncate focus:outline-none focus:border-rose-400/50"
              title="Filtrar por Namespace (Diálogos, Menus, Itens, etc.)"
            >
              <option className="bg-[#121218] text-white" value="all">
                Todos os grupos ({namespaceList.length})
              </option>
              {namespaceList.map((ns) => (
                <option className="bg-[#121218] text-white" key={ns} value={ns}>
                  {ns}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Find & Replace Drawer */}
        {showReplace && (
          <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-black/40 border border-white/[0.08]">
            <input
              type="text"
              value={findText}
              onChange={(e) => setFindText(e.target.value)}
              placeholder="Localizar em PT-BR..."
              className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg bg-[#0d121d] border border-white/[0.08] text-xs text-white focus:outline-none focus:border-cyan-400/50"
            />
            <input
              type="text"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              placeholder="Substituir por..."
              className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg bg-[#0d121d] border border-white/[0.08] text-xs text-white focus:outline-none focus:border-cyan-400/50"
            />
            <button
              disabled={!findText}
              onClick={() =>
                onBatchReplace(
                  findText,
                  replaceText,
                  filteredEntries.map((e) => e.id)
                )
              }
              className="px-3.5 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-[#03131b] text-xs font-bold transition-colors"
            >
              Aplicar nos filtrados
            </button>
          </div>
        )}

        {/* Progress Bar with Live Elapsed Time, Speed & ETA */}
        {isTranslating && progress && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/20 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200 font-medium">
              <span className="truncate">{progress.message}</span>
              <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
                {etaInfo && (
                  <>
                    <span className="text-zinc-300" title="Tempo decorrido">
                      ⏱ {etaInfo.elapsed}
                    </span>
                    {etaInfo.speed && (
                      <span className="text-cyan-300" title="Velocidade média">
                        {etaInfo.speed}
                      </span>
                    )}
                    <span className="text-amber-300" title="Estimativa de tempo restante">
                      Resta: {etaInfo.eta}
                    </span>
                  </>
                )}
                <span className="text-white font-bold">
                  {progress.done}/{progress.total}
                </span>
              </div>
            </div>
            <div className="w-full h-1.5 rounded-full bg-black/40 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-300"
                style={{
                  width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Multi-Select Bulk Action Bar */}
        {selectedIds.size > 0 && !isTranslating && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-rose-500/12 border border-rose-400/35">
            <span className="text-xs font-bold text-rose-100">
              {selectedIds.size} linha(s) selecionada(s)
              <span className="text-[10.5px] font-normal text-rose-200/75 ml-2">
                (dica: use Shift+Clique para selecionar uma faixa)
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => onTranslateIds(selectedArray, 'translate')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-bold transition-colors"
              >
                <Wand2 className="w-3 h-3" /> Traduzir Sel.
              </button>
              <button
                disabled={selectedTranslatedIds.length === 0}
                onClick={() => onTranslateIds(selectedTranslatedIds, 'review')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/35 disabled:opacity-40 text-cyan-100 text-[11px] font-semibold transition-colors"
              >
                <CheckCircle2 className="w-3 h-3" /> Revisar Sel. ({selectedTranslatedIds.length})
              </button>
              <button
                disabled={selectedTranslatedIds.length === 0}
                onClick={() => {
                  for (const id of selectedTranslatedIds) {
                    onUpdateEntry(id, { status: 'reviewed' });
                  }
                  setSelectedIds(new Set());
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 disabled:opacity-40 text-emerald-100 text-[11px] font-semibold transition-colors"
              >
                Aprovar Sel.
              </button>
              {selectedUndoableEntries.length > 0 && (
                <button
                  onClick={() => {
                    for (const e of selectedUndoableEntries) {
                      onUpdateEntry(e.id, {
                        target: e.previousTarget || e.target,
                        previousTarget: undefined,
                        changedByReview: false,
                      });
                    }
                    setSelectedIds(new Set());
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-amber-100 text-[11px] font-semibold transition-colors"
                >
                  <RotateCcw className="w-3 h-3" /> Desfazer IA ({selectedUndoableEntries.length})
                </button>
              )}
              <button
                onClick={() => setSelectedIds(new Set())}
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 text-[11px] font-semibold transition-colors"
              >
                Limpar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Split Pane */}
      <div className="flex-1 flex overflow-hidden">
        {/* Dual Column Segment List (Paginated for 60fps on huge RPGs) */}
        <div className="flex-1 flex flex-col overflow-hidden border-r border-white/[0.06]">
          {pagedEntries.length > 0 && (
            <div className="shrink-0 px-5 py-1.5 border-b border-white/[0.05] bg-[#0a0d16]/70 flex items-center justify-between text-[10.5px] text-zinc-400">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none hover:text-white">
                <input
                  type="checkbox"
                  checked={allPageChecked}
                  onChange={toggleSelectPage}
                  className="accent-rose-500 w-3.5 h-3.5 rounded cursor-pointer"
                />
                <span>
                  {allPageChecked
                    ? `Desmarcar página (${pagedEntries.length})`
                    : `Selecionar página (${pagedEntries.length})`}
                </span>
              </label>
              <span>Shift+Clique seleciona uma faixa</span>
            </div>
          )}
          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
            {pagedEntries.length === 0 ? (
              <div className="p-14 text-center text-sm text-slate-500">
                Nenhuma linha corresponde ao filtro atual.
              </div>
            ) : (
              pagedEntries.map((entry) => {
                const isSelected = selectedEntry?.id === entry.id;
                const isChecked = selectedIds.has(entry.id);
                return (
                  <button
                    key={entry.id}
                    onClick={(e) => {
                      if (e.shiftKey) {
                        e.preventDefault();
                        toggleMultiSelect(entry.id, true);
                      }
                      setSelectedId(entry.id);
                      setEmptyApproveWarning(false);
                    }}
                    className={`relative w-full text-left px-5 py-3.5 transition-all grid grid-cols-12 gap-4 items-start ${
                      isChecked
                        ? 'bg-rose-500/12'
                        : isSelected
                        ? 'bg-gradient-to-r from-rose-500/14 via-orange-500/[0.04] to-transparent'
                        : 'hover:bg-white/[0.025]'
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-gradient-to-b from-rose-400 to-orange-400" />
                    )}
                    <div className="col-span-5 min-w-0 space-y-1.5 flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMultiSelect(entry.id, e.shiftKey);
                        }}
                        onChange={() => {}}
                        className="mt-0.5 accent-rose-500 w-3.5 h-3.5 shrink-0 cursor-pointer"
                        title="Marcar para ação em lote (Shift+Clique para faixa)"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono truncate">
                          <span className="truncate">{entry.fileRelativePath.split('/').pop()}</span>
                          <span>•</span>
                          <span className="text-slate-400 truncate">{entry.keyPath}</span>
                          {entry.speaker && (
                            <span className="px-1.5 py-0.5 rounded-md bg-purple-500/15 text-purple-300 font-sans font-semibold border border-purple-400/20">
                              {entry.speaker}
                            </span>
                          )}
                        </div>
                        <p className="text-[12.5px] text-slate-200 line-clamp-2 leading-relaxed">
                          {entry.source}
                        </p>
                      </div>
                    </div>

                    <div className="col-span-5 min-w-0">
                      {entry.target.trim() ? (
                        entry.changedByReview && entry.previousTarget ? (
                          <div className="mt-5 space-y-1">
                            <p className="text-[12px] leading-relaxed line-clamp-2">
                              {computeWordDiff(entry.previousTarget, entry.target).map((seg, idx) => (
                                <span
                                  key={idx}
                                  className={
                                    seg.type === 'removed'
                                      ? 'bg-rose-500/25 text-rose-300 line-through px-0.5 rounded'
                                      : seg.type === 'added'
                                      ? 'bg-emerald-500/20 text-emerald-200 font-semibold px-0.5 rounded'
                                      : 'text-zinc-200'
                                  }
                                >
                                  {seg.value}
                                </span>
                              ))}
                            </p>
                          </div>
                        ) : (
                          <p className="text-[12.5px] text-emerald-100 line-clamp-2 leading-relaxed mt-5">
                            {entry.target}
                          </p>
                        )
                      ) : (
                        <p className="text-xs text-slate-600 italic mt-5">Sem tradução ainda...</p>
                      )}
                    </div>

                    <div className="col-span-2 flex flex-col items-end gap-1.5 mt-4">
                      {statusBadge(entry)}
                      {entry.changedByReview && (
                        <span className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-400/35">
                          Alterada
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {totalPages > 1 && (
            <div className="shrink-0 px-5 py-2.5 border-t border-white/[0.06] bg-[#080b12]/90 flex items-center justify-between text-xs text-slate-400">
              <span>
                Mostrando <strong className="text-slate-200">{safePage * PAGE_SIZE + 1}</strong>–
                <strong className="text-slate-200">
                  {Math.min((safePage + 1) * PAGE_SIZE, filteredEntries.length)}
                </strong>{' '}
                de <strong className="text-white">{filteredEntries.length.toLocaleString('pt-BR')}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={safePage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="px-3 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-35 text-slate-200 font-medium transition-colors"
                >
                  Anterior
                </button>
                <span className="font-mono text-[11px] text-slate-300 px-1">
                  {safePage + 1}/{totalPages}
                </span>
                <button
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="px-3 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-35 text-slate-200 font-medium transition-colors"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Detail Inspector */}
        <div className="w-[420px] shrink-0 bg-[#080b12]/90 backdrop-blur-xl overflow-y-auto p-5 flex flex-col gap-4">
          {!selectedEntry ? (
            <div className="m-auto text-center text-xs text-slate-500">
              Selecione uma linha à esquerda para revisar.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/[0.06]">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase tracking-[0.14em] font-bold text-slate-400">
                      Revisão Individual
                    </span>
                    {statusBadge(selectedEntry)}
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 break-all">
                    {selectedEntry.fileRelativePath} → {selectedEntry.keyPath}
                  </p>
                  {(selectedEntry.speaker || selectedEntry.context) && (
                    <p className="text-[11px] text-cyan-300/90 font-medium">
                      {selectedEntry.speaker ? `Personagem: ${selectedEntry.speaker}` : ''}
                      {selectedEntry.speaker && selectedEntry.context ? ' • ' : ''}
                      {selectedEntry.context || ''}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => goToRelative(-1)}
                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-slate-300"
                    title="Linha anterior"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => goToRelative(1)}
                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-slate-300"
                    title="Próxima linha"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Previous Line Context (Prev:) */}
              {prevEntry && (
                <div className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-[11px] text-zinc-400 truncate">
                  <span className="font-bold text-zinc-500 uppercase tracking-wider mr-1.5">Prev:</span>
                  {prevEntry.speaker && (
                    <span className="text-rose-300 font-semibold mr-1">{prevEntry.speaker}:</span>
                  )}
                  <span className="text-zinc-300">{prevEntry.target.trim() || prevEntry.source}</span>
                </div>
              )}

              {/* Original Box */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300">Texto Original</label>
                  <button
                    onClick={() => {
                      setEmptyApproveWarning(false);
                      onUpdateEntry(selectedEntry.id, {
                        target: selectedEntry.source,
                        status: 'translated',
                      });
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white transition-colors"
                    title="Copiar original para PT-BR"
                  >
                    <Copy className="w-3 h-3" /> Copiar
                  </button>
                </div>
                <div className="p-3.5 rounded-2xl bg-black/35 border border-white/[0.07] text-[13px] text-slate-200 leading-relaxed whitespace-pre-wrap select-text">
                  {selectedEntry.source}
                </div>
              </div>

              {/* Protected Placeholders */}
              {selectedEntry.placeholders.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/[0.06] border border-amber-400/20 space-y-1.5">
                  <p className="text-[11px] font-semibold text-amber-200 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-amber-400" />
                    Tags protegidas (mantenha exatamente iguais)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedEntry.placeholders.map((ph) => {
                      const kept =
                        !selectedEntry.target.trim() || selectedEntry.target.includes(ph);
                      return (
                        <code
                          key={ph}
                          className={`text-[11px] px-2 py-0.5 rounded-md border font-mono ${
                            kept
                              ? 'bg-emerald-500/12 text-emerald-300 border-emerald-400/25'
                              : 'bg-rose-500/15 text-rose-300 border-rose-400/30'
                          }`}
                        >
                          {ph}
                        </code>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* AI Review Diff Card (red = removed/old, green = new) */}
              {selectedEntry.changedByReview && selectedEntry.previousTarget && (
                <div className="p-3.5 rounded-2xl bg-rose-500/[0.08] border border-rose-400/30 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-rose-300">
                      Alterações da Revisão por IA
                    </span>
                    <button
                      onClick={() =>
                        onUpdateEntry(selectedEntry.id, {
                          target: selectedEntry.previousTarget || selectedEntry.target,
                          previousTarget: undefined,
                          changedByReview: false,
                        })
                      }
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-zinc-200 hover:text-white bg-white/[0.08] hover:bg-white/[0.14] px-2 py-0.5 rounded-lg transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" /> Desfazer
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed whitespace-pre-wrap">
                    {computeWordDiff(selectedEntry.previousTarget, selectedEntry.target).map((seg, idx) => (
                      <span
                        key={idx}
                        className={
                          seg.type === 'removed'
                            ? 'bg-rose-500/30 text-rose-200 line-through px-0.5 rounded'
                            : seg.type === 'added'
                            ? 'bg-emerald-500/25 text-emerald-200 font-semibold px-0.5 rounded'
                            : 'text-zinc-200'
                        }
                      >
                        {seg.value}
                      </span>
                    ))}
                  </p>
                </div>
              )}

              {/* PT-BR Editor */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-emerald-300">Tradução (PT-BR)</label>
                    {charRatio !== null && (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                          charRatio > 140
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-white/[0.06] text-slate-400'
                        }`}
                        title="Proporção de tamanho em relação ao original"
                      >
                        {charRatio}%
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    {selectedEntry.target.trim().length > 0 && (
                      <button
                        disabled={isTranslating}
                        onClick={() => onTranslateIds([selectedEntry.id], 'review')}
                        className="inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:text-emerald-200 font-semibold disabled:opacity-40"
                        title={
                          selectedEntry.status === 'reviewed' || selectedEntry.changedByReview
                            ? 'Pedir para a IA revisar novamente esta linha já revisada'
                            : 'Pedir para a IA revisar e melhorar a tradução atual'
                        }
                      >
                        <CheckCircle2 className="w-3 h-3" />{' '}
                        {selectedEntry.status === 'reviewed' || selectedEntry.changedByReview
                          ? 'Re-revisar com IA'
                          : 'Revisar com IA'}
                      </button>
                    )}
                    <button
                      disabled={isTranslating}
                      onClick={() => onTranslateIds([selectedEntry.id], 'translate')}
                      className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 font-semibold disabled:opacity-40"
                    >
                      <Sparkles className="w-3 h-3" /> Traduzir esta linha
                    </button>
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={selectedEntry.target}
                  onChange={(e) => {
                    setEmptyApproveWarning(false);
                    onUpdateEntry(selectedEntry.id, {
                      target: e.target.value,
                      status: e.target.value.trim() ? 'translated' : 'pending',
                    });
                  }}
                  onKeyDown={(e) => {
                    if (e.ctrlKey && e.key === 'Enter') {
                      e.preventDefault();
                      handleMarkReviewedAndNext();
                    } else if (e.ctrlKey && e.key.toLowerCase() === 't') {
                      e.preventDefault();
                      if (!isTranslating) onTranslateIds([selectedEntry.id]);
                    } else if (e.altKey && e.key === 'ArrowDown') {
                      e.preventDefault();
                      goToRelative(1);
                    } else if (e.altKey && e.key === 'ArrowUp') {
                      e.preventDefault();
                      goToRelative(-1);
                    }
                  }}
                  placeholder="Digite ou revise a tradução em português do Brasil..."
                  className="w-full p-3.5 rounded-2xl bg-black/40 border border-white/[0.12] focus:border-emerald-400/60 focus:outline-none text-[13px] text-white leading-relaxed resize-y"
                />
                {emptyApproveWarning && (
                  <p className="text-[11px] text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Preencha ou traduza a linha antes de marcar como Revisada.
                  </p>
                )}
                {!selectedCheck.valid && (
                  <p className="text-[11px] text-amber-300 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      Tag(s) ausente(s):{' '}
                      <code className="font-mono">{selectedCheck.missing.join(', ')}</code>
                      {selectedCheck.extra.length > 0 && (
                        <>
                          {' '}
                          • extra(s):{' '}
                          <code className="font-mono">{selectedCheck.extra.join(', ')}</code>
                        </>
                      )}
                    </span>
                  </p>
                )}
              </div>

              {/* In-Game Dialogue Box Preview + Live QA Bar */}
              <div className="rounded-2xl border border-white/[0.09] bg-[#0b0b10] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="uppercase tracking-wider font-bold text-zinc-400">
                    Preview da Caixa no Jogo
                  </span>
                  <div className="flex items-center gap-1">
                    {([42, 54, 68] as const).map((w) => (
                      <button
                        key={w}
                        onClick={() => setPreviewWidth(w)}
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] transition-colors ${
                          previewWidth === w
                            ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                            : 'bg-white/[0.04] text-zinc-500 hover:text-zinc-200'
                        }`}
                        title={`Limite de ${w} caracteres por linha`}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Stylized Game Dialog Box */}
                <div className="relative rounded-xl bg-gradient-to-br from-[#13131b] to-[#08080c] border border-white/15 px-3.5 pt-4 pb-3 shadow-inner">
                  {(selectedEntry.speaker || selectedEntry.keyPath.includes('::')) && (
                    <span className="absolute -top-2.5 left-3 px-2 py-0.5 rounded-md bg-white text-zinc-950 font-extrabold text-[10px] uppercase tracking-wide shadow">
                      {selectedEntry.speaker || selectedEntry.keyPath.split('::')[0]}
                    </span>
                  )}
                  <div
                    className={`font-sans text-[12.5px] leading-snug space-y-0.5 ${
                      qaOverflow ? 'border-r-2 border-rose-500 pr-2' : ''
                    }`}
                  >
                    {previewLines.slice(0, 5).map((ln, idx) => (
                      <p
                        key={idx}
                        className={`${
                          selectedEntry.target.trim() ? 'text-white' : 'text-zinc-500 italic'
                        } ${ln.length > previewWidth ? 'text-rose-300' : ''}`}
                      >
                        {ln || '\u00A0'}
                      </p>
                    ))}
                  </div>
                </div>

                {/* Live QA Status Strip */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-zinc-400">
                    <span>
                      Orig: {origLineCount}l · PT-BR: {previewLines.length}l · Máx: {widestPreviewLine}/{previewWidth}
                    </span>
                  </div>
                  {selectedEntry.target.trim() && qaAllOk ? (
                    <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/12 border border-emerald-400/25 text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      QA aprovado — tags, glossário e largura OK!
                    </div>
                  ) : selectedEntry.target.trim() ? (
                    <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/12 border border-amber-400/25 text-[11px] text-amber-200 space-y-0.5">
                      {qaOverflow && (
                        <p>• Linha excede o limite de {previewWidth} caracteres.</p>
                      )}
                      {!selectedCheck.valid && (
                        <p>• Tag(s) ausente(s)/extra(s): {selectedCheck.missing.join(', ')}</p>
                      )}
                      {qaMissingGlossary.length > 0 && (
                        <p>• Glossário: {qaMissingGlossary.join(' | ')}</p>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Status buttons */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-400">Status da Revisão</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['reviewed', 'Aprovada / Revisada'],
                      ['translated', 'Auto-traduzida'],
                      ['flagged', 'Marcar p/ Atenção'],
                      ['pending', 'Pendente'],
                    ] as Array<[EntryStatus, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      onClick={() => handleSetStatus(val)}
                      className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors ${
                        selectedEntry.status === val
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                          : 'bg-black/30 border-white/[0.07] text-slate-400 hover:text-white hover:border-white/[0.14]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reviewer notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400">Notas do Revisor</label>
                <input
                  type="text"
                  value={selectedEntry.notes || ''}
                  onChange={(e) => onUpdateEntry(selectedEntry.id, { notes: e.target.value })}
                  placeholder="Ex: conferir gíria no contexto da cena..."
                  className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/[0.08] text-xs text-slate-200 focus:outline-none focus:border-cyan-400/50"
                />
              </div>

              <button
                onClick={handleMarkReviewedAndNext}
                className="btn-primary w-full mt-auto py-2.5 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                Aprovar & Ir para Próxima (Ctrl+Enter)
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
