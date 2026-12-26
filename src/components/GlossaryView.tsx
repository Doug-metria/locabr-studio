import React, { useState } from 'react';
import {
  BookMarked,
  Plus,
  Trash2,
  ScanSearch,
  Lock,
  CheckSquare,
  Square,
  X,
} from 'lucide-react';
import { detectProperNouns, type NerCandidate } from '../lib/ner';
import type { GlossaryTerm, TranslationEntry } from '../types/app';

interface GlossaryViewProps {
  terms: GlossaryTerm[];
  entries: TranslationEntry[];
  onAddTerm: (term: Omit<GlossaryTerm, 'id'>) => void;
  onAddManyTerms: (terms: Array<Omit<GlossaryTerm, 'id'>>) => void;
  onDeleteTerm: (id: string) => void;
}

const CATEGORIES: Array<{ value: GlossaryTerm['category']; label: string }> = [
  { value: 'personagem', label: 'Personagem' },
  { value: 'item', label: 'Item' },
  { value: 'local', label: 'Local' },
  { value: 'termo', label: 'Termo / Lore' },
  { value: 'ui', label: 'Interface' },
];

export const GlossaryView: React.FC<GlossaryViewProps> = ({
  terms,
  entries,
  onAddTerm,
  onAddManyTerms,
  onDeleteTerm,
}) => {
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [category, setCategory] = useState<GlossaryTerm['category']>('personagem');
  const [notes, setNotes] = useState('');

  const [nerResults, setNerResults] = useState<NerCandidate[] | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!source.trim() || !target.trim()) return;
    onAddTerm({
      source: source.trim(),
      target: target.trim(),
      category,
      notes: notes.trim() || undefined,
    });
    setSource('');
    setTarget('');
    setNotes('');
  };

  const handleRunNer = () => {
    const found = detectProperNouns(entries, terms);
    setNerResults(found);
  };

  const toggleCandidate = (term: string) => {
    setNerResults((prev) =>
      prev ? prev.map((c) => (c.term === term ? { ...c, selected: !c.selected } : c)) : null
    );
  };

  const toggleAllCandidates = (selected: boolean) => {
    setNerResults((prev) => (prev ? prev.map((c) => ({ ...c, selected })) : null));
  };

  const handleLockSelected = () => {
    if (!nerResults) return;
    const chosen = nerResults.filter((c) => c.selected);
    if (chosen.length === 0) return;
    onAddManyTerms(
      chosen.map((c) => ({
        source: c.term,
        target: c.term,
        category: c.suggestedCategory,
        notes: `Auto-NER (${c.count}x): não traduzir`,
      }))
    );
    setNerResults(null);
  };

  const selectedNerCount = nerResults ? nerResults.filter((c) => c.selected).length : 0;

  return (
    <div className="h-full overflow-y-auto p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-extrabold text-white flex items-center gap-2.5 tracking-tight">
              <BookMarked className="w-6 h-6 text-rose-400" />
              Glossário do Jogo
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              Trave nomes de personagens, cidades, itens e expressões para que a IA mantenha consistência durante todo o jogo.
            </p>
          </div>
          <button
            onClick={handleRunNer}
            className="btn-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold"
          >
            <ScanSearch className="w-4 h-4" />
            Detectar Nomes & Locais (Auto-NER)
          </button>
        </div>

        {/* Auto-NER Results Panel */}
        {nerResults !== null && (
          <div className="rounded-3xl border border-rose-500/35 bg-gradient-to-br from-rose-500/12 via-[#121218] to-[#0d0d12] p-6 space-y-4 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ScanSearch className="w-4 h-4 text-rose-400" />
                  Sugestões Auto-NER ({nerResults.length} encontradas)
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Marque os nomes próprios que <strong className="text-zinc-200">não devem ser traduzidos</strong> pela IA.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <button
                  onClick={() => toggleAllCandidates(true)}
                  className="text-rose-300 hover:text-rose-200 font-semibold"
                >
                  Marcar todos
                </button>
                <button
                  onClick={() => toggleAllCandidates(false)}
                  className="text-zinc-400 hover:text-white"
                >
                  Desmarcar
                </button>
                <button
                  onClick={() => setNerResults(null)}
                  className="text-zinc-500 hover:text-white"
                  title="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {nerResults.length === 0 ? (
              <p className="text-xs text-zinc-400 py-4 text-center">
                Nenhum novo nome próprio recorrente foi encontrado neste projeto.
              </p>
            ) : (
              <>
                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
                  {nerResults.map((c) => (
                    <button
                      key={c.term}
                      onClick={() => toggleCandidate(c.term)}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all ${
                        c.selected
                          ? 'bg-rose-500/15 border-rose-400/40 text-white'
                          : 'bg-black/30 border-white/[0.07] text-zinc-400 hover:border-white/20'
                      }`}
                    >
                      {c.selected ? (
                        <CheckSquare className="w-4 h-4 text-rose-400 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-zinc-600 shrink-0" />
                      )}
                      <span className="flex-1 text-xs font-semibold truncate">{c.term}</span>
                      <span className="text-[10px] font-mono text-zinc-400">{c.count}x</span>
                    </button>
                  ))}
                </div>

                <div className="flex justify-end pt-2 border-t border-white/[0.07]">
                  <button
                    disabled={selectedNerCount === 0}
                    onClick={handleLockSelected}
                    className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-40"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Travar {selectedNerCount} Selecionado(s) como "Não Traduzir"
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Manual Add Form */}
        <form onSubmit={handleSubmit} className="glass-panel rounded-3xl p-5 space-y-4">
          <div className="grid md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-zinc-300 mb-1.5 font-medium">Termo Original</label>
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Ex: Elderwood"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-rose-400/60"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1.5 font-medium">Tradução Fixa (PT-BR)</label>
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="Ex: Bosque Ancião (ou igual p/ não traduzir)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-rose-400/60"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1.5 font-medium">Categoria</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GlossaryTerm['category'])}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-zinc-200 focus:outline-none focus:border-rose-400/60"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nota opcional (ex: não traduzir se for nome próprio)..."
              className="flex-1 min-w-[200px] px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-rose-400/60"
            />
            <button
              type="submit"
              disabled={!source.trim() || !target.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-40 text-zinc-950 font-bold text-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              Adicionar ao Glossário
            </button>
          </div>
        </form>

        {/* Glossary Table */}
        <div className="glass-panel rounded-3xl overflow-hidden">
          {terms.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-500">
              Nenhum termo cadastrado ainda. Clique em <strong className="text-zinc-300">Detectar Nomes & Locais (Auto-NER)</strong> acima para encontrar automaticamente!
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-white/[0.02] text-[11px] uppercase tracking-wider text-zinc-400 border-b border-white/[0.06]">
                <tr>
                  <th className="px-5 py-3">Original</th>
                  <th className="px-5 py-3">PT-BR / Travado</th>
                  <th className="px-5 py-3">Categoria</th>
                  <th className="px-5 py-3">Notas</th>
                  <th className="px-5 py-3 w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {terms.map((term) => {
                  const isLocked = term.source.toLowerCase() === term.target.toLowerCase();
                  return (
                    <tr key={term.id} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-3 font-medium text-zinc-200">{term.source}</td>
                      <td className="px-5 py-3 font-semibold text-rose-300 flex items-center gap-1.5">
                        {isLocked && <Lock className="w-3 h-3 text-rose-400" />}
                        {term.target}
                      </td>
                      <td className="px-5 py-3">
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/[0.05] text-zinc-300 border border-white/[0.08] capitalize">
                          {term.category}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs text-zinc-400">{term.notes || '—'}</td>
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => onDeleteTerm(term.id)}
                          className="text-zinc-500 hover:text-rose-400 transition-colors"
                          title="Remover termo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
