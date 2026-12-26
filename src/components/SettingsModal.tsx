import React, { useEffect, useState } from 'react';
import { X, KeyRound, Sparkles, Save, Cpu, Globe2, Database, RefreshCw } from 'lucide-react';
import type { AppSettings, TranslationProvider } from '../types/app';

interface SettingsModalProps {
  settings: AppSettings;
  tmCount?: number;
  onSave: (settings: AppSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  tmCount = 0,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<AppSettings>({ ...settings });
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [ollamaOnline, setOllamaOnline] = useState<boolean | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);

  const fetchOllamaModels = async (url?: string) => {
    if (!window.locabr) return;
    setLoadingModels(true);
    try {
      const res = await window.locabr.listOllamaModels(url || draft.ollamaUrl);
      setOllamaOnline(res.online);
      setOllamaModels(res.models);
      if (res.models.length > 0 && !res.models.includes(draft.ollamaModel)) {
        const preferred = res.models.find((m) => m.includes('qwen')) || res.models[0];
        setDraft((d) => ({ ...d, ollamaModel: preferred }));
      }
    } finally {
      setLoadingModels(false);
    }
  };

  useEffect(() => {
    if (draft.provider === 'ollama') {
      fetchOllamaModels(draft.ollamaUrl);
    }
  }, [draft.provider]);

  const providers: Array<[TranslationProvider, string, string, React.FC<{ className?: string }>]> = [
    ['gemini', 'Gemini API', 'IA em nuvem (Google)', Sparkles],
    ['ollama', 'Ollama Local', 'IA grátis no seu PC', Cpu],
    ['deepl', 'DeepL API', 'Tradução neural rápida', Globe2],
    ['demo', 'Modo Demo', 'Simulação offline', KeyRound],
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-3xl bg-[#0c111d] border border-white/10 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.06] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">Configurações de Tradução</h3>
            <p className="text-[11px] text-slate-400">Escolha o motor de IA, glossário e Memória de Tradução</p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Provider */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">Provedor de Tradução</label>
            <div className="grid grid-cols-2 gap-2.5">
              {providers.map(([id, label, sub, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, provider: id }))}
                  className={`flex items-start gap-3 px-3.5 py-3 rounded-2xl border text-left transition-all ${
                    draft.provider === id
                      ? 'bg-rose-500/15 border-rose-400/45 text-white'
                      : 'bg-black/30 border-white/[0.07] text-zinc-400 hover:text-white hover:border-white/[0.15]'
                  }`}
                >
                  <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold leading-tight">{label}</p>
                    <p className="text-[10px] opacity-75 mt-0.5">{sub}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {draft.provider === 'gemini' && (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Chave da API Gemini
                </label>
                <input
                  type="password"
                  value={draft.geminiApiKey}
                  onChange={(e) => setDraft((d) => ({ ...d, geminiApiKey: e.target.value }))}
                  placeholder="AIza..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white font-mono focus:outline-none focus:border-emerald-400/60"
                />
                <p className="text-[11px] text-slate-500">Salva localmente apenas no seu computador.</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Modelo Gemini / Gemma</label>
                  <select
                    value={
                      [
                        'gemma-4-31b-it',
                        'gemma-4-26b-a4b-it',
                        'gemini-3.6-flash',
                        'gemini-3.8-flash',
                        'gemini-3.5-flash-lite',
                        'gemini-3.1-flash-lite',
                      ].includes(draft.geminiModel)
                        ? draft.geminiModel
                        : '__custom__'
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== '__custom__') {
                        setDraft((d) => ({
                          ...d,
                          geminiModel: val,
                          // Keep Gemma 4 batches compact so free-tier 16K TPM isn't exceeded
                          batchSize: val.startsWith('gemma-') && d.batchSize > 10 ? 8 : d.batchSize,
                        }));
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-[#121218] border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-emerald-400/60"
                  >
                    <option value="gemma-4-31b-it" className="bg-[#121218] text-white">
                      gemma-4-31b-it (Grátis • 14.4K/dia)
                    </option>
                    <option value="gemma-4-26b-a4b-it" className="bg-[#121218] text-white">
                      gemma-4-26b-a4b-it (Grátis • 14.4K/dia)
                    </option>
                    <option value="gemini-3.6-flash" className="bg-[#121218] text-white">
                      gemini-3.6-flash (20/dia grátis)
                    </option>
                    <option value="gemini-3.8-flash" className="bg-[#121218] text-white">
                      gemini-3.8-flash (20/dia grátis)
                    </option>
                    <option value="gemini-3.5-flash-lite" className="bg-[#121218] text-white">
                      gemini-3.5-flash-lite (500/dia grátis)
                    </option>
                    <option value="gemini-3.1-flash-lite" className="bg-[#121218] text-white">
                      gemini-3.1-flash-lite (500/dia grátis)
                    </option>
                    <option value="__custom__" className="bg-[#121218] text-white">
                      Outro modelo (digitar abaixo)
                    </option>
                  </select>
                  <input
                    type="text"
                    value={draft.geminiModel}
                    onChange={(e) => setDraft((d) => ({ ...d, geminiModel: e.target.value }))}
                    placeholder="ex.: gemma-4-31b-it"
                    className="w-full px-3 py-1.5 rounded-xl bg-black/40 border border-white/10 text-[11px] text-slate-300 font-mono focus:outline-none focus:border-emerald-400/60"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Linhas por lote</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={draft.batchSize}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, batchSize: Number(e.target.value) || 15 }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400/60"
                  />
                  {draft.geminiModel.startsWith('gemma-') && (
                    <p className="text-[10.5px] text-emerald-300/90 leading-snug">
                      Dica: use 8–10 linhas por lote no Gemma 4 (limite grátis: 16K TPM e 14.4K req/dia).
                    </p>
                  )}
                </div>
              </div>
            </>
          )}

          {draft.provider === 'ollama' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-300">URL do Ollama</label>
                  <input
                    type="text"
                    value={draft.ollamaUrl}
                    onChange={(e) => setDraft((d) => ({ ...d, ollamaUrl: e.target.value }))}
                    placeholder="http://localhost:11434"
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-rose-400/60"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-zinc-300">Modelo local</label>
                    <button
                      type="button"
                      onClick={() => fetchOllamaModels(draft.ollamaUrl)}
                      className="text-[10px] text-rose-300 hover:text-rose-200 inline-flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                      Atualizar
                    </button>
                  </div>
                  {ollamaModels.length > 0 ? (
                    <select
                      value={draft.ollamaModel}
                      onChange={(e) => setDraft((d) => ({ ...d, ollamaModel: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-rose-400/60"
                    >
                      {ollamaModels.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={draft.ollamaModel}
                      onChange={(e) => setDraft((d) => ({ ...d, ollamaModel: e.target.value }))}
                      placeholder="qwen2.5:7b"
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-rose-400/60"
                    />
                  )}
                </div>
              </div>
              {ollamaOnline === true && (
                <p className="text-[11px] text-emerald-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Ollama online • {ollamaModels.length} modelo(s) detectado(s)
                </p>
              )}
              {ollamaOnline === false && (
                <p className="text-[11px] text-amber-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  Ollama offline — abra o aplicativo Ollama no Windows e clique em Atualizar.
                </p>
              )}
            </div>
          )}

          {draft.provider === 'deepl' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Chave DeepL API</label>
                <input
                  type="password"
                  value={draft.deeplApiKey}
                  onChange={(e) => setDraft((d) => ({ ...d, deeplApiKey: e.target.value }))}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white font-mono focus:outline-none focus:border-emerald-400/60"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.deeplFreeTier}
                  onChange={(e) => setDraft((d) => ({ ...d, deeplFreeTier: e.target.checked }))}
                  className="accent-emerald-500 w-4 h-4"
                />
                Usar endpoint gratuito (api-free.deepl.com)
              </label>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Tom padrão para novos projetos
            </label>
            <textarea
              rows={2}
              value={draft.defaultTone}
              onChange={(e) => setDraft((d) => ({ ...d, defaultTone: e.target.value }))}
              className="w-full px-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-emerald-400/60"
            />
          </div>

          <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
            <label className="flex items-center justify-between gap-3 text-xs text-slate-200 cursor-pointer">
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.useTranslationMemory}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, useTranslationMemory: e.target.checked }))
                  }
                  className="accent-emerald-500 w-4 h-4"
                />
                <Database className="w-3.5 h-3.5 text-cyan-300" />
                Ativar Memória de Tradução (reaproveita frases já traduzidas)
              </span>
              <span className="text-[11px] font-mono text-cyan-300 bg-cyan-500/10 px-2 py-0.5 rounded-full">
                {tmCount} frases
              </span>
            </label>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.autoBackupBeforeInject}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, autoBackupBeforeInject: e.target.checked }))
                }
                className="accent-emerald-500 w-4 h-4"
              />
              Ativar backup automático ao aplicar traduções direto no jogo
            </label>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/[0.06] flex justify-end gap-2.5 bg-black/25">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={() => onSave(draft)}
            className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 rounded-xl font-bold text-xs"
          >
            <Save className="w-3.5 h-3.5" />
            Salvar Configurações
          </button>
        </div>
      </div>
    </div>
  );
};
