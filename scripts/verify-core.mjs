import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { scanGameFolder } = require('../dist-electron/core/scanner.js');
const { extractStringsFromFiles } = require('../dist-electron/core/extractor.js');
const { translateEntries } = require('../dist-electron/core/translator.js');
const { injectTranslations } = require('../dist-electron/core/injector.js');
const { validatePlaceholders } = require('../dist-electron/core/placeholders.js');
const { parseLocres, serializeLocres } = require('../dist-electron/core/locres.js');
const { parseMsbt, serializeMsbt } = require('../dist-electron/core/msbt.js');
const { parseFmg, serializeFmg } = require('../dist-electron/core/fmg.js');
const { parseBethesdaStrings, serializeBethesdaStrings } = require('../dist-electron/core/bethesda.js');
const { parseTbl, decodeWithTbl, encodeWithTbl } = require('../dist-electron/core/tbl.js');
const { extractRenpyArchives } = require('../dist-electron/core/renpyRpa.js');
const { execFileSync } = require('node:child_process');
const { buildCommunityPatch, mergeCommunityPatch } = require('../dist-electron/core/communityPatch.js');

// -2. Test Ren'Py RPA-3.0 automatic extraction
const fakeRpaDir = path.resolve('.verify-rpa');
fs.rmSync(fakeRpaDir, { recursive: true, force: true });
fs.mkdirSync(path.join(fakeRpaDir, 'game'), { recursive: true });
const rpaOut = path.join(fakeRpaDir, 'game', 'archive.rpa');
execFileSync('python', [
  '-c',
  `import zlib, pickle; data=b'e "Hello RenPy!"\\n'; key=0x123456; hdr_len=len(b'RPA-3.0 0000000000000000 00123456\\n'); off=hdr_len+len(data); idx=zlib.compress(pickle.dumps({'script.rpy': [(hdr_len^key, len(data)^key, b'')]})); hdr=f'RPA-3.0 {off:016x} {key:08x}\\n'.encode(); open(r'${rpaOut}','wb').write(hdr+data+idx)`,
]);
const rpaRes = await extractRenpyArchives(fakeRpaDir);
if (rpaRes.extractedFiles.length !== 1 || !fs.readFileSync(rpaRes.extractedFiles[0], 'utf8').includes('Hello RenPy!')) {
  throw new Error(`RPA-3.0 test failed: ${JSON.stringify(rpaRes)}`);
}
fs.rmSync(fakeRpaDir, { recursive: true, force: true });
console.log("Ren'Py RPA-3.0 extraction: OK (1 script.rpy)");

// -1.5. Security test: malicious pickle payload in .rpa MUST be blocked by SafeUnpickler
const evilRpaDir = path.resolve('.verify-rpa-evil');
fs.rmSync(evilRpaDir, { recursive: true, force: true });
fs.mkdirSync(path.join(evilRpaDir, 'game'), { recursive: true });
const evilRpaPath = path.join(evilRpaDir, 'game', 'evil.rpa');
const pwnMarker = path.join(evilRpaDir, 'PWNED.txt');
execFileSync('python', [
  '-c',
  `import zlib, pickle, os
class Evil:
    def __reduce__(self):
        return (open, (r'${pwnMarker}', 'w'))
hdr_len = len(b'RPA-3.0 0000000000000000 00000000\\n')
idx = zlib.compress(pickle.dumps(Evil()))
hdr = f'RPA-3.0 {hdr_len:016x} 00000000\\n'.encode()
open(r'${evilRpaPath}', 'wb').write(hdr + idx)`,
]);
await extractRenpyArchives(evilRpaDir);
if (fs.existsSync(pwnMarker)) {
  throw new Error('SECURITY FAILURE: pickle payload executed!');
}
fs.rmSync(evilRpaDir, { recursive: true, force: true });
console.log("Security: malicious .rpa pickle BLOCKED OK!");

// -1. Test classic ROM-hacking .tbl character table module
const sampleTbl = parseTbl('48=H\n49=I\n4F=O\n4C=L\n41=A\n20= \nFF=[END]\n');
const rawRom = Buffer.from([0x48, 0x49, 0xff, 0x4f, 0x4c, 0x41, 0xff]);
const tblEntries = decodeWithTbl(rawRom, sampleTbl);
const reEncoded = encodeWithTbl('OLA', sampleTbl, { appendEnd: true });
if (tblEntries.length !== 2 || tblEntries[0].text !== 'HI' || tblEntries[1].text !== 'OLA' || reEncoded.buffer[0] !== 0x4f) {
  throw new Error(`TBL check failed: ${JSON.stringify(tblEntries)}`);
}
console.log('Classic .tbl round-trip: OK (2 entries)');

// 0. Test native Nintendo .msbt binary round-trip (3DS/Wii U/Switch)
const msbtDoc = {
  byteOrder: 'LE',
  version: 3,
  encoding: 1,
  entries: [
    { index: 0, label: 'NPC_001', text: 'Welcome to Pallet Town!' },
    { index: 1, label: 'ITEM_002', text: 'Potion restored HP.' },
  ],
  rawSections: [
    { magic: 'TXT2', data: Buffer.alloc(0) },
  ],
};
const msbtBuf = serializeMsbt(msbtDoc);
const msbtParsed = parseMsbt(msbtBuf);
if (msbtParsed.entries.length !== 2 || msbtParsed.entries[0].text !== 'Welcome to Pallet Town!') {
  throw new Error(`MSBT round-trip failed: ${JSON.stringify(msbtParsed.entries)}`);
}
console.log('Nintendo .msbt round-trip: OK (2 entries)');

// 0.5. Test native FromSoftware .fmg binary round-trip (Bloodborne / Souls / Elden Ring)
const fmgBuf = serializeFmg({
  version: 2,
  bigEndian: false,
  entries: [
    { id: 100, text: 'Fear the old blood.' },
    { id: 101, text: 'YOU DIED' },
  ],
});
const fmgParsed = parseFmg(fmgBuf);
if (fmgParsed.entries.length !== 2 || fmgParsed.entries[0].text !== 'Fear the old blood.' || fmgParsed.entries[1].id !== 101) {
  throw new Error(`FMG round-trip failed: ${JSON.stringify(fmgParsed.entries)}`);
}
console.log('FromSoftware .fmg round-trip: OK (2 entries)');

// 0.6. Test native Bethesda .dlstrings binary round-trip (Skyrim/Fallout/Starfield)
const bethBuf = serializeBethesdaStrings({
  kind: 'dlstrings',
  entries: [
    { id: 10, text: 'War. War never changes.' },
    { id: 11, text: 'Hey, you. You are finally awake.' },
  ],
});
const bethParsed = parseBethesdaStrings(bethBuf, 'dlstrings');
if (bethParsed.entries.length !== 2 || bethParsed.entries[0].text !== 'War. War never changes.') {
  throw new Error(`Bethesda round-trip failed: ${JSON.stringify(bethParsed.entries)}`);
}
console.log('Bethesda .dlstrings round-trip: OK (2 entries)');

// 1. Test native Unreal Engine .locres round-trip (parse -> translate -> serialize -> re-parse)
const sampleLocresPath = path.resolve('sample-game/game/localization/Game.locres');
const origBuf = serializeLocres({
  version: 1,
  entries: [
    { namespace: 'UI', key: 'Play', hash: 101, value: 'Start Adventure' },
    { namespace: 'Dialogue', key: 'Greeting', hash: 102, value: 'Welcome, {player}! Find the crystal.' },
  ],
});
fs.mkdirSync(path.dirname(sampleLocresPath), { recursive: true });
fs.writeFileSync(sampleLocresPath, origBuf);
const parsedBack = parseLocres(fs.readFileSync(sampleLocresPath));
if (parsedBack.entries.length !== 2) {
  throw new Error(`Expected 2 locres entries, got ${parsedBack.entries.length}`);
}
console.log('Locres round-trip: OK (2 entries)');

// 2. Test Unreal Engine steam_api.ini exclusion + packed .pak detection
const fakeUeDir = path.resolve('.verify-unreal');
fs.rmSync(fakeUeDir, { recursive: true, force: true });
fs.mkdirSync(path.join(fakeUeDir, 'Engine/Binaries/ThirdParty/Steamworks/Steamv157/Win64'), { recursive: true });
fs.mkdirSync(path.join(fakeUeDir, 'Game/Content/Paks'), { recursive: true });
fs.writeFileSync(
  path.join(fakeUeDir, 'Engine/Binaries/ThirdParty/Steamworks/Steamv157/Win64/steam_api.ini'),
  '[Game]\nLanguage=english\n[User]\nUserName=test\n'
);
fs.writeFileSync(path.join(fakeUeDir, 'Game/Content/Paks/Game.pak'), 'FAKEPAK');
const ueScan = scanGameFolder(fakeUeDir);
fs.rmSync(fakeUeDir, { recursive: true, force: true });
if (ueScan.engine !== 'unreal' || ueScan.files.length !== 0 || ueScan.packedInfo?.pakCount !== 1) {
  throw new Error(`Unreal scan check failed: ${JSON.stringify(ueScan)}`);
}
console.log('Unreal detection + steam_api.ini ignore: OK');

// 3. Full scan/extract/translate/inject test on sample-game (including .locres!)
const sampleDir = path.resolve('sample-game');
const scan = scanGameFolder(sampleDir);
console.log('Engine:', scan.engine, '| Label:', scan.engineLabel, '| Files:', scan.files.length);

const entries = extractStringsFromFiles(scan.files);
console.log('Extracted entries:', entries.length);

const translated = await translateEntries({
  entryIds: entries.map((e) => e.id),
  entries,
  glossary: [{ id: 'g1', source: 'Elderwood', target: 'Bosque Ancião', category: 'local' }],
  sourceLang: 'Inglês',
  targetLang: 'Português do Brasil',
  toneInstruction: 'Natural PT-BR',
  settings: {
    provider: 'demo',
    geminiApiKey: '',
    geminiModel: 'gemini-3.6-flash',
    batchSize: 15,
    defaultTone: '',
    autoBackupBeforeInject: true,
  },
});

const trMap = new Map(translated.map((t) => [t.id, t.target]));
const updatedEntries = entries.map((e) => ({
  ...e,
  target: trMap.get(e.id) || e.target,
}));

for (const e of updatedEntries) {
  const check = validatePlaceholders(e.source, e.target);
  if (!check.valid) {
    throw new Error(`Placeholder mismatch: ${e.source} => ${e.target}`);
  }
}
console.log('Placeholder preservation: OK (0 broken)');

const patchDir = path.resolve('.verify-patch');
fs.rmSync(patchDir, { recursive: true, force: true });
const { result } = injectTranslations(
  {
    version: 1,
    id: 'test',
    name: 'Echoes Test',
    gameFolder: sampleDir,
    engine: scan.engine,
    engineLabel: scan.engineLabel,
    sourceLang: 'en',
    targetLang: 'pt-BR',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    toneInstruction: '',
    entries: updatedEntries,
    glossary: [],
    backups: [],
  },
  { mode: 'patch', createBackup: false, patchDir }
);

const patchedLocres = parseLocres(fs.readFileSync(path.join(patchDir, 'game/localization/Game.locres')));
if (!patchedLocres.entries[0].value.includes('Iniciar Aventura')) {
  throw new Error(`Expected translated .locres value, got: ${patchedLocres.entries[0].value}`);
}
console.log('Patched .locres verified:', patchedLocres.entries.map((e) => e.value));

fs.rmSync(patchDir, { recursive: true, force: true });

// 6. Test double-injection on .srt does NOT corrupt timestamps or duplicate lines
const srtDir = path.resolve('.verify-srt');
fs.rmSync(srtDir, { recursive: true, force: true });
fs.mkdirSync(srtDir, { recursive: true });
const srtPath = path.join(srtDir, 'test.srt');
fs.writeFileSync(srtPath, '1\n00:00:01,000 --> 00:00:03,000\nHello world\n\n2\n00:00:04,000 --> 00:00:06,000\nGoodbye\n', 'utf8');
const srtScan = scanGameFolder(srtDir);
const srtEntries = extractStringsFromFiles(srtScan.files).map((e, i) => ({
  ...e,
  target: i === 0 ? 'Linha 1\nLinha 2' : 'Adeus',
  status: 'translated',
}));
const srtProj = {
  version: 1,
  id: 'srt',
  name: 'SRT Test',
  gameFolder: srtDir,
  engine: 'generic',
  engineLabel: 'Generic',
  sourceLang: 'en',
  targetLang: 'pt-BR',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  toneInstruction: '',
  entries: srtEntries,
  glossary: [],
  backups: [],
};
injectTranslations(srtProj, { mode: 'in-place', createBackup: false });
const after1 = fs.readFileSync(srtPath, 'utf8');
injectTranslations(srtProj, { mode: 'in-place', createBackup: false });
const after2 = fs.readFileSync(srtPath, 'utf8');
fs.rmSync(srtDir, { recursive: true, force: true });
if (after1 !== after2 || !after2.includes('00:00:04,000 --> 00:00:06,000')) {
  throw new Error(`SRT double-injection corruption!\nAfter1:\n${after1}\nAfter2:\n${after2}`);
}
console.log('SRT double-injection safety: OK (identical output)');

// 4. Verify Translation Memory (TM) exact-match reuse
const tmResult = await translateEntries(
  {
    entryIds: [entries[0].id],
    entries: [entries[0]],
    glossary: [],
    sourceLang: 'en',
    targetLang: 'pt-BR',
    toneInstruction: '',
    settings: {
      provider: 'demo',
      geminiApiKey: '',
      geminiModel: 'gemini-3.6-flash',
      ollamaUrl: 'http://localhost:11434',
      ollamaModel: 'llama3.2',
      deeplApiKey: '',
      deeplFreeTier: true,
      batchSize: 15,
      defaultTone: '',
      autoBackupBeforeInject: true,
      useTranslationMemory: true,
    },
  },
  undefined,
  { [entries[0].source.trim()]: 'TEXTO_VIND0_DA_TM' }
);
if (tmResult[0]?.target !== 'TEXTO_VIND0_DA_TM' || !tmResult[0]?.fromTm) {
  throw new Error(`TM reuse check failed: ${JSON.stringify(tmResult)}`);
}
console.log('Translation Memory (TM) reuse: OK');

// 5. Verify Community Patch export & merge
const baseProject = {
  version: 1,
  id: 'p1',
  name: 'Echoes Test',
  gameFolder: sampleDir,
  engine: scan.engine,
  engineLabel: scan.engineLabel,
  sourceLang: 'en',
  targetLang: 'pt-BR',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  toneInstruction: '',
  entries: updatedEntries,
  glossary: [{ id: 'g1', source: 'Elderwood', target: 'Bosque Ancião', category: 'local' }],
  backups: [],
};
const communityPatch = buildCommunityPatch(baseProject, 'Tester');
const freshProject = {
  ...baseProject,
  entries: entries.map((e) => ({ ...e, target: '', status: 'pending' })),
  glossary: [],
};
const merged = mergeCommunityPatch(freshProject, communityPatch);
if (merged.stats.matched !== updatedEntries.length || merged.stats.addedGlossary !== 1) {
  throw new Error(`Community patch merge failed: ${JSON.stringify(merged.stats)}`);
}
console.log('Community Patch export/merge: OK', merged.stats);

// 7. Verify scanner ignores BepInEx, C# XML docs, and browscap/user-agent INI files
const junkDir = path.resolve('.verify-junk-scan');
fs.rmSync(junkDir, { recursive: true, force: true });
fs.mkdirSync(path.join(junkDir, 'BepInEx', 'core'), { recursive: true });
fs.mkdirSync(path.join(junkDir, 'Localization'), { recursive: true });
fs.writeFileSync(
  path.join(junkDir, 'BepInEx', 'core', '0Harmony.xml'),
  '<?xml version="1.0"?><doc><assembly><name>0Harmony</name></assembly><members><member name="T:HarmonyLib.Harmony"><summary>Harmony doc</summary></member></members></doc>',
  'utf8'
);
fs.writeFileSync(
  path.join(junkDir, 'browscap.ini'),
  '[* (compatible; Googlebot-Mobile/2]\nParent=DefaultProperties\nBrowser=Googlebot\n',
  'utf8'
);
fs.writeFileSync(
  path.join(junkDir, 'random_lib.xml'),
  '<?xml version="1.0"?><doc><assembly><name>Lib</name></assembly></doc>',
  'utf8'
);
fs.writeFileSync(
  path.join(junkDir, 'Localization', 'dialogues.json'),
  JSON.stringify({ greeting: 'Welcome back, hero!' }),
  'utf8'
);
const junkScan = scanGameFolder(junkDir);
const junkRelPaths = junkScan.files.map((f) => f.relativePath.replace(/\\/g, '/'));
fs.rmSync(junkDir, { recursive: true, force: true });
if (
  junkRelPaths.some((p) => p.includes('0Harmony.xml') || p.includes('browscap.ini') || p.includes('random_lib.xml')) ||
  !junkRelPaths.some((p) => p.includes('dialogues.json'))
) {
  throw new Error(`Scanner junk filter failed! Found: ${JSON.stringify(junkRelPaths)}`);
}
console.log('Scanner junk filter (BepInEx/XML docs/browscap): OK');

// 8. Verify Unity detection + Steamworks.NET.txt & configs.app.ini ignore
const unityDir = path.resolve('.verify-unity-scan');
fs.rmSync(unityDir, { recursive: true, force: true });
fs.mkdirSync(path.join(unityDir, 'MilkGame_Data', 'Plugins'), { recursive: true });
fs.writeFileSync(path.join(unityDir, 'MilkGame_Data', 'Plugins', 'Steamworks.NET.txt'), 'Steamworks.NET Version: 20.2.0', 'utf8');
fs.writeFileSync(path.join(unityDir, 'configs.app.ini'), '[app::general]\nbranch_name=public\n', 'utf8');
fs.writeFileSync(path.join(unityDir, 'MilkGame_Data', 'resources.assets'), Buffer.alloc(64));
const unityScan = scanGameFolder(unityDir);
fs.rmSync(unityDir, { recursive: true, force: true });
if (unityScan.engine !== 'unity' || unityScan.files.length !== 0) {
  throw new Error(`Unity scan check failed! engine=${unityScan.engine} files=${JSON.stringify(unityScan.files.map((f) => f.relativePath))}`);
}
console.log('Unity detection + Steamworks/configs.app.ini ignore: OK');

console.log('Patch export result:', result);
console.log('ALL CORE CHECKS PASSED!');
