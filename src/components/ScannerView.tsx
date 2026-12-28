import React, { useState } from 'react';
import {
  FolderSearch,
  CheckSquare,
  Square,
  AlertTriangle,
  FileJson,
  FileText,
  Sparkles,
  Loader2,
  Gamepad2,
  Archive,
  Binary,
  Info,
} from 'lucide-react';
import type { DetectedFile, ScanResult } from '../types/app';

interface ScannerViewProps {
  scanResult: ScanResult | null;
  onScanFolder: (folderPath?: string) => Promise<void>;
  onExtractUnrealPaks: () => Promise<void>;
  onExtractRenpyRpa: () => Promise<void>;
  onExtractUnityTexts: () => Promise<void>;
  onOpenTblRom: (romPath: string, tblPath: string) => Promise<void>;
  onTrySampleGame: () => Promise<void>;
  onToggleFile: (fileId: string) => void;
  onToggleAll: (selected: boolean) => void;
  onCreateProject: (projectName: string, toneInstruction: string) => Promise<void>;
  defaultTone: string;
  isBusy: boolean;
  pakWarnings?: string[];
}

const FORMAT_BADGES: Record<DetectedFile['format'], string> = {
  locres: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
  msbt: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  fmg: 'bg-red-500/15 text-red-300 border-red-400/30',
  bethesda: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  tbl: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/30',
  'rpgmaker-json': 'bg-purple-500/15 text-purple-300 border-purple-400/25',
  renpy: 'bg-pink-500/15 text-pink-300 border-pink-400/25',
  json: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/25',
  csv: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
  tsv: 'bg-teal-500/15 text-teal-300 border-teal-400/25',
  ini: 'bg-amber-500/15 text-amber-300 border-amber-400/25',
  properties: 'bg-lime-500/15 text-lime-300 border-lime-400/25',
  strings: 'bg-violet-500/15 text-violet-300 border-violet-400/25',
  po: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/25',
  xml: 'bg-orange-500/15 text-orange-300 border-orange-400/25',
  srt: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/25',
  txt: 'bg-zinc-500/15 text-zinc-300 border-zinc-400/25',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ScannerView: React.FC<ScannerViewProps> = ({
  scanResult,
  onScanFolder,
  onExtractUnrealPaks,
  onExtractRenpyRpa,
  onExtractUnityTexts,
  onOpenTblRom,
  onTrySampleGame,
  onToggleFile,
  onToggleAll,
  onCreateProject,
  defaultTone,
  isBusy,
  pakWarnings = [],
}) => {
  const [projectName, setProjectName] = useState('');
  const [tone, setTone] = useState(defaultTone);
  const [romPath, setRomPath] = useState('');
  const [tblPath, setTblPath] = useState('');

  const selectedFiles = scanResult?.files.filter((f) => f.selected) ?? [];
  const totalEstStrings = selectedFiles.reduce((acc, f) => acc + f.estimatedStrings, 0);
  const effectiveName = projectName.trim() || scanResult?.gameName || 'Meu Jogo';

  const isUnrealPacked =
    scanResult?.engine === 'unreal' &&
    scanResult.files.length === 0 &&
    Boolean(scanResult.packedInfo);

  return (
    <div className="h-full overflow-y-auto px-8 py-7">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-white tracking-tight">Scanner de Jogo</h2>
            <p className="text-sm text-slate-400 mt-1">
              Detecta automaticamente a engine, arquivos <code className="text-sky-300">.locres</code>, diálogos e ignora configs da Steam.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => onTrySampleGame()}
              disabled={isBusy}
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-xs font-semibold text-slate-200 transition-colors disabled:opacity-50"
            >
              Usar Jogo de Exemplo
            </button>
            <button
              onClick={() => onScanFolder()}
              disabled={isBusy}
              className="btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-sm disabled:opacity-50"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderSearch className="w-4 h-4" />
              )}
              Selecionar Pasta
            </button>
          </div>
        </div>

        {!scanResult ? (
          <div className="glass-panel rounded-3xl border-dashed border-2 border-white/10 p-16 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/10 border border-emerald-400/20 text-emerald-300 flex items-center justify-center">
              <Gamepad2 className="w-8 h-8" />
            </div>
            <div>
              <p className="text-white font-semibold text-base">Nenhuma pasta analisada ainda</p>
              <p className="text-xs text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
                Clique em <strong className="text-slate-200">Selecionar Pasta</strong> para escolher um jogo ou uma pasta com arquivos <code className="text-sky-300">.locres</code> extraídos, ou teste com o <strong className="text-slate-200">Jogo de Exemplo</strong>.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Detected Engine Banner */}
            <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] uppercase tracking-[0.14em] font-semibold text-slate-400">
                    Engine Detectada
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${
                      scanResult.engine === 'unreal'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-400/25'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                    }`}
                  >
                    Confiança: {scanResult.engineConfidence}
                  </span>
                </div>
                <p className="text-lg font-bold text-white">{scanResult.engineLabel}</p>
                <p className="text-[11px] font-mono text-slate-400 truncate" title={scanResult.gameFolder}>
                  {scanResult.gameFolder}
                </p>
              </div>
              <div className="flex items-center gap-7 text-right">
                <div>
                  <p className="text-[11px] text-slate-400">Arquivos</p>
                  <p className="text-xl font-bold text-white">
                    {selectedFiles.length}
                    <span className="text-sm text-slate-500 font-normal">/{scanResult.files.length}</span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Linhas estimadas</p>
                  <p className="text-xl font-bold text-emerald-300">~{totalEstStrings}</p>
                </div>
              </div>
            </div>

            {/* Dedicated Unreal Engine Packed Archive Card */}
            {isUnrealPacked && scanResult.packedInfo && (
              <div className="rounded-2xl border border-sky-400/30 bg-gradient-to-br from-sky-950/50 via-[#0d1626] to-[#0a101b] p-6 space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/25 text-sky-300 flex items-center justify-center shrink-0">
                    <Archive className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 flex-1">
                    <h3 className="text-sm font-bold text-white">
                      Textos compactados detectados (Unreal Engine)
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Encontramos pacotes compactados onde os diálogos ficam guardados. Como o arquivo <code className="text-amber-300">steam_api.ini</code> foi ignorado automaticamente, nenhum texto falso apareceu.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-black/25 border border-white/[0.06] px-4 py-3">
                    <p className="text-[10px] uppercase text-slate-400 font-semibold">Pacotes .pak</p>
                    <p className="text-xl font-bold text-sky-300 mt-0.5">{scanResult.packedInfo.pakCount}</p>
                  </div>
                  <div className="rounded-xl bg-black/25 border border-white/[0.06] px-4 py-3">
                    <p className="text-[10px] uppercase text-slate-400 font-semibold">Índices .utoc</p>
                    <p className="text-xl font-bold text-cyan-300 mt-0.5">{scanResult.packedInfo.utocCount}</p>
                  </div>
                  <div className="rounded-xl bg-black/25 border border-white/[0.06] px-4 py-3">
                    <p className="text-[10px] uppercase text-slate-400 font-semibold">Dados .ucas</p>
                    <p className="text-xl font-bold text-indigo-300 mt-0.5">{scanResult.packedInfo.ucasCount}</p>
                  </div>
                </div>

                <div className="rounded-xl bg-sky-500/10 border border-sky-400/20 p-3.5 text-xs text-sky-100 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                  <div className="space-y-1 flex-1">
                    <p className="font-semibold text-white">Como traduzir este jogo:</p>
                    <p className="text-sky-200/90 leading-relaxed">
                      1. Clique em <strong>Extrair Textos (.pak)</strong> abaixo — o app tenta extrair os <code className="text-white">.locres</code> automaticamente (suporta <code className="text-white">.pak</code> não criptografados e <code className="text-white">repak.exe</code> na pasta <code className="text-white">tools/</code>).<br />
                      2. Se o jogo usar pacotes criptografados ou IoStore (<code className="text-white">.utoc/.ucas</code>), extraia o <code className="text-white">.locres</code> com <strong>FModel</strong> e selecione a pasta extraída aqui.
                    </p>
                  </div>
                </div>

                {pakWarnings.length > 0 && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-3.5 space-y-1">
                    {pakWarnings.map((pw, idx) => (
                      <p key={idx} className="text-xs text-amber-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        {pw}
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                  <button
                    disabled={isBusy}
                    onClick={() => onExtractUnrealPaks()}
                    className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50"
                  >
                    {isBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    Extrair Textos (.pak) Automaticamente
                  </button>
                </div>
              </div>
            )}

            {/* Ren'Py .rpa Packed Archive Card */}
            {scanResult.engine === 'renpy' && (scanResult.packedInfo?.rpaCount ?? 0) > 0 && (
              <div className="rounded-2xl border border-pink-400/30 bg-gradient-to-br from-pink-950/45 via-[#18101c] to-[#0e0a12] p-6 space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-pink-500/15 border border-pink-400/25 text-pink-300 flex items-center justify-center shrink-0">
                    <Archive className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 flex-1">
                    <h3 className="text-sm font-bold text-white">
                      Pacotes Ren'Py detectados ({scanResult.packedInfo?.rpaCount} arquivo(s) .rpa)
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Os scripts <code className="text-pink-300">.rpy</code> desta Visual Novel podem estar dentro de arquivos <code className="text-white">.rpa</code>. Clique abaixo para extrair automaticamente sem precisar de ferramentas externas!
                    </p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    disabled={isBusy}
                    onClick={() => onExtractRenpyRpa()}
                    className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50"
                  >
                    {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    Extrair Scripts (.rpa) Automaticamente
                  </button>
                </div>
              </div>
            )}

            {/* Unity Engine (.assets / .bundle / StreamingAssets) Card */}
            {scanResult.engine === 'unity' && (
              <div className="rounded-2xl border border-emerald-400/30 bg-gradient-to-br from-emerald-950/45 via-[#0c1a17] to-[#0a1012] p-6 space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 flex items-center justify-center shrink-0">
                    <Archive className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 flex-1">
                    <h3 className="text-sm font-bold text-white">
                      Jogo Unity detectado (*_Data)
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Arquivos técnicos como <code className="text-amber-300">Steamworks.NET.txt</code> e <code className="text-amber-300">configs.app.ini</code> foram ignorados automaticamente. Clique abaixo para varrer <code className="text-emerald-300">StreamingAssets/</code> e <code className="text-emerald-300">.assets</code> não compactados em busca dos textos reais do jogo!
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-black/25 border border-white/[0.06] px-4 py-3">
                    <p className="text-[10px] uppercase text-slate-400 font-semibold">Arquivos .assets</p>
                    <p className="text-xl font-bold text-emerald-300 mt-0.5">
                      {scanResult.packedInfo?.unityAssetsCount ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-black/25 border border-white/[0.06] px-4 py-3">
                    <p className="text-[10px] uppercase text-slate-400 font-semibold">Pacotes .bundle</p>
                    <p className="text-xl font-bold text-cyan-300 mt-0.5">
                      {scanResult.packedInfo?.unityBundlesCount ?? 0}
                    </p>
                  </div>
                </div>
                {pakWarnings.length > 0 && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-3.5 space-y-1">
                    {pakWarnings.map((pw, idx) => (
                      <p key={idx} className="text-xs text-amber-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        {pw}
                      </p>
                    ))}
                  </div>
                )}
                <div className="flex justify-end">
                  <button
                    disabled={isBusy}
                    onClick={() => onExtractUnityTexts()}
                    className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50"
                  >
                    {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    Extrair Textos Unity (.assets / .bundle)
                  </button>
                </div>
              </div>
            )}

            {/* Regular warnings */}
            {!isUnrealPacked && scanResult.warnings.length > 0 && (
              <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4 space-y-1">
                {scanResult.warnings.map((w, idx) => (
                  <p key={idx} className="text-xs text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    {w}
                  </p>
                ))}
              </div>
            )}

            {/* Files List */}
            {scanResult.files.length > 0 && (
              <>
                <div className="glass-panel rounded-2xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-white/[0.06] flex items-center justify-between bg-white/[0.02]">
                    <span className="text-xs font-semibold text-slate-200">
                      Arquivos encontrados para extração
                    </span>
                    <div className="flex items-center gap-3 text-xs">
                      <button
                        onClick={() => onToggleAll(true)}
                        className="text-emerald-300 hover:text-emerald-200 font-medium"
                      >
                        Marcar todos
                      </button>
                      <button
                        onClick={() => onToggleAll(false)}
                        className="text-slate-400 hover:text-slate-200"
                      >
                        Desmarcar
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-white/[0.05] max-h-80 overflow-y-auto">
                    {scanResult.files.map((file) => (
                      <button
                        key={file.id}
                        onClick={() => onToggleFile(file.id)}
                        className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-white/[0.03] transition-colors text-left"
                      >
                        {file.selected ? (
                          <CheckSquare className="w-4 h-4 text-rose-400 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-600 shrink-0" />
                        )}
                        {file.format === 'locres' ? (
                          <Binary className="w-4 h-4 text-sky-300 shrink-0" />
                        ) : file.format.includes('json') ? (
                          <FileJson className="w-4 h-4 text-cyan-300 shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="flex-1 text-xs font-mono text-slate-200 truncate">
                          {file.relativePath}
                        </span>
                        <span
                          className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-md border ${
                            FORMAT_BADGES[file.format]
                          }`}
                        >
                          {file.format}
                        </span>
                        <span className="text-[11px] text-slate-400 w-16 text-right">
                          {formatBytes(file.sizeBytes)}
                        </span>
                        <span className="text-[11px] text-slate-200 w-20 text-right font-semibold">
                          ~{file.estimatedStrings} linhas
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Project Config & CTA */}
                <div className="glass-panel rounded-2xl p-5 space-y-4">
                  <div className="grid md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Nome do Projeto
                      </label>
                      <input
                        type="text"
                        value={projectName}
                        onChange={(e) => setProjectName(e.target.value)}
                        placeholder={scanResult.gameName}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.08] text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400/50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Diretriz de Tom (para a IA)
                      </label>
                      <input
                        type="text"
                        value={tone}
                        onChange={(e) => setTone(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.08] text-sm text-white focus:outline-none focus:border-emerald-400/50"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      disabled={selectedFiles.length === 0 || isBusy}
                      onClick={() => onCreateProject(effectiveName, tone)}
                      className="btn-primary inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      Extrair Linhas & Abrir Editor
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* Retro ROM + .tbl Tool Card (NES/SNES/Mega Drive/GBA/NDS/PS1/PS2) */}
        <div className="glass-panel rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">
                Modo Retrô — ROM + Tabela de Caracteres (.tbl)
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Para jogos clássicos não compactados de <strong className="text-zinc-200">NES/Famicom, SNES, Mega Drive, GBA, NDS, PS1 e PS2</strong>.
              </p>
            </div>
            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-400/25">
              ROM Hacking
            </span>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={romPath}
                placeholder="Arquivo da ROM (.nes, .sfc, .md, .gba, .nds, .bin)..."
                className="flex-1 px-3 py-2 rounded-xl bg-black/35 border border-white/[0.08] text-xs font-mono text-zinc-200 placeholder:text-zinc-600"
              />
              <button
                type="button"
                onClick={async () => {
                  const p = await window.locabr?.selectFile('Selecione a ROM do jogo', [
                    { name: 'ROMs Clássicas', extensions: ['nes', 'sfc', 'smc', 'md', 'gen', 'bin', 'gba', 'gb', 'gbc', 'nds', 'iso'] },
                    { name: 'Todos os arquivos', extensions: ['*'] },
                  ]);
                  if (p) setRomPath(p);
                }}
                className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 shrink-0"
              >
                Escolher ROM
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={tblPath}
                placeholder="Tabela de caracteres (.tbl)..."
                className="flex-1 px-3 py-2 rounded-xl bg-black/35 border border-white/[0.08] text-xs font-mono text-zinc-200 placeholder:text-zinc-600"
              />
              <button
                type="button"
                onClick={async () => {
                  const p = await window.locabr?.selectFile('Selecione a tabela .tbl', [
                    { name: 'Tabela de Caracteres', extensions: ['tbl', 'txt'] },
                  ]);
                  if (p) setTblPath(p);
                }}
                className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 shrink-0"
              >
                Escolher .tbl
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              disabled={!romPath || !tblPath || isBusy}
              onClick={() => onOpenTblRom(romPath, tblPath)}
              className="btn-primary inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Extrair Textos da ROM (.tbl)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
