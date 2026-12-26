import type { GlossaryTerm, TranslationEntry } from '../types/app';

export interface NerCandidate {
  term: string;
  count: number;
  suggestedCategory: GlossaryTerm['category'];
  reason: 'speaker' | 'mid-sentence';
  selected: boolean;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our',
  'out', 'are', 'has', 'his', 'how', 'man', 'new', 'now', 'old', 'see', 'two', 'way', 'who',
  'boy', 'did', 'its', 'let', 'put', 'say', 'she', 'too', 'use', 'yes', 'yet', 'may', 'own',
  'any', 'day', 'get', 'got', 'him', 'his', 'off', 'got', 'let', 'hey', 'well', 'wait', 'what',
  'when', 'where', 'which', 'while', 'with', 'would', 'could', 'should', 'there', 'their',
  'they', 'them', 'then', 'than', 'that', 'this', 'these', 'those', 'have', 'here', 'just',
  'like', 'look', 'make', 'more', 'most', 'much', 'must', 'need', 'next', 'only', 'over',
  'said', 'same', 'some', 'such', 'take', 'tell', 'than', 'time', 'very', 'want', 'were',
  'will', 'with', 'work', 'your', 'from', 'into', 'about', 'after', 'again', 'been', 'before',
  'being', 'below', 'between', 'both', 'does', 'doing', 'done', 'down', 'during', 'each',
  'even', 'ever', 'every', 'first', 'found', 'good', 'great', 'help', 'keep', 'kind', 'know',
  'last', 'left', 'life', 'long', 'made', 'many', 'mine', 'miss', 'name', 'near', 'never',
  'nice', 'none', 'once', 'open', 'other', 'part', 'play', 'please', 'right', 'room', 'save',
  'seem', 'seen', 'self', 'show', 'side', 'since', 'soon', 'still', 'stop', 'sure', 'talk',
  'thank', 'thanks', 'thing', 'think', 'through', 'today', 'told', 'took', 'true', 'turn',
  'under', 'until', 'upon', 'used', 'very', 'well', 'went', 'back', 'come', 'came', 'away',
  'best', 'better', 'call', 'called', 'care', 'come', 'could', 'dear', 'else', 'eyes', 'face',
  'feel', 'find', 'fine', 'full', 'game', 'give', 'goes', 'going', 'gone', 'hand', 'hard',
  'head', 'hear', 'heard', 'heart', 'high', 'home', 'hope', 'hour', 'house', 'idea', 'left',
  'level', 'light', 'line', 'little', 'live', 'load', 'love', 'menu', 'mind', 'money', 'morning',
  'night', 'nothing', 'option', 'options', 'pause', 'point', 'power', 'press', 'quit', 'ready',
  'real', 'rest', 'return', 'exit', 'cancel', 'confirm', 'close', 'start', 'continue', 'settings',
  'item', 'items', 'skill', 'skills', 'status', 'equip', 'equipment', 'attack', 'defense',
  'magic', 'gold', 'exp', 'hp', 'mp', 'tp', 'sp', 'lv', 'ok', 'id', 'ui', 'hud', 'fps',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'english', 'japanese', 'spanish', 'french', 'german', 'italian', 'portuguese', 'korean', 'chinese',
  'press', 'enter', 'space', 'shift', 'ctrl', 'alt', 'tab', 'esc', 'windows', 'steam', 'error', 'warning',
  // Common RPG elements / generic nouns / titles that should normally be translated
  'water', 'waters', 'fire', 'fires', 'wind', 'winds', 'earth', 'ice', 'lightning', 'thunder',
  'light', 'dark', 'darkness', 'crystal', 'crystals', 'god', 'gods', 'goddess', 'majesty',
  'lord', 'lady', 'king', 'queen', 'prince', 'princess', 'emperor', 'empress', 'captain',
  'sir', 'madam', 'holy', 'shadow', 'shadows', 'spirit', 'spirits', 'soul', 'souls',
  'world', 'heaven', 'hell', 'nature', 'order', 'chaos', 'death', 'war', 'peace', 'fate',
  'destiny', 'void', 'abyss', 'star', 'stars', 'moon', 'sun', 'sky', 'sea', 'ocean',
  'blood', 'iron', 'steel', 'silver', 'stone', 'flame', 'flames', 'frost', 'storm',
]);

const PLACE_HINTS =
  /\b(village|town|city|castle|forest|woods|wood|mount|mountain|tower|temple|ruins|kingdom|empire|island|harbor|port|valley|desert|cavern|cave|palace|shrine|fort|keep|bridge|gate|citadel|sanctuary|plain|plains|lake|sea|river|hall)\b/i;

const ITEM_HINTS =
  /\b(sword|blade|shield|armor|helm|ring|amulet|potion|elixir|crystal|orb|staff|bow|spear|dagger|axe|crown|cloak|boots|gem|stone|scroll|key|relic|artifact|airship)\b/i;

function guessCategory(term: string, isSpeaker: boolean, seenAfterPrep: boolean): GlossaryTerm['category'] {
  if (isSpeaker) return 'personagem';
  if (PLACE_HINTS.test(term) || seenAfterPrep) return 'local';
  if (ITEM_HINTS.test(term)) return 'item';
  return 'personagem';
}

export function detectProperNouns(
  entries: TranslationEntry[],
  existingGlossary: GlossaryTerm[],
  maxResults = 60
): NerCandidate[] {
  const existingSet = new Set(existingGlossary.map((g) => g.source.trim().toLowerCase()));
  const stats = new Map<
    string,
    { count: number; isSpeaker: boolean; seenAfterPrep: boolean }
  >();

  const bump = (rawTerm: string, isSpeaker: boolean, seenAfterPrep = false) => {
    const term = rawTerm.trim().replace(/^['"`]+|['"`.,!?;:()[\]]+$/g, '');
    if (term.length < 3 || term.length > 36) return;
    if (!/^[A-Z]/.test(term)) return;
    // Skip ALL_CAPS technical identifiers
    if (term === term.toUpperCase() && term.length > 2) return;
    // Skip words with underscores or digits
    if (/[_\d{}%\\<>]/.test(term)) return;

    const lower = term.toLowerCase();
    if (STOPWORDS.has(lower)) return;
    if (existingSet.has(lower)) return;

    const prev = stats.get(term);
    if (prev) {
      prev.count += 1;
      prev.isSpeaker = prev.isSpeaker || isSpeaker;
      prev.seenAfterPrep = prev.seenAfterPrep || seenAfterPrep;
    } else {
      stats.set(term, { count: 1, isSpeaker, seenAfterPrep });
    }
  };

  // Match capitalized words (1 to 2 words) that are NOT at the start of a sentence
  const midSentenceRegex = /(?:[a-z,;:—–]\s+|\b(?:in|to|at|from|of|near|toward|towards|into|called|named)\s+)([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)/g;

  for (const entry of entries) {
    if (entry.speaker) {
      bump(entry.speaker, true);
    }

    // Strip placeholders before scanning
    const clean = entry.source
      .replace(/\{[^}]+\}/g, ' ')
      .replace(/\\[A-Za-z]\[\d+\]/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/%\d*\$?[sdifuxXo]/g, ' ');

    if (clean.length < 6) continue;

    let m: RegExpExecArray | null;
    midSentenceRegex.lastIndex = 0;
    while ((m = midSentenceRegex.exec(clean)) !== null) {
      const candidate = m[1];
      const prefix = m[0].slice(0, m[0].length - candidate.length).trim().toLowerCase();
      const afterPrep = /^(in|to|at|from|near|toward|towards|into)$/.test(prefix);
      // Skip if first word of 2-word match is a stopword (e.g. "The Village")
      const parts = candidate.split(/\s+/);
      if (parts.length > 1 && STOPWORDS.has(parts[0].toLowerCase())) {
        bump(parts[1], false, afterPrep);
      } else {
        bump(candidate, false, afterPrep);
      }
    }
  }

  const results: NerCandidate[] = [];
  for (const [term, info] of stats.entries()) {
    // Require speakers to appear >= 1 time, mid-sentence nouns >= 2 times (or 1 if very small sample)
    const minFreq = entries.length > 200 ? 3 : info.isSpeaker ? 1 : 2;
    if (info.count < minFreq) continue;

    results.push({
      term,
      count: info.count,
      suggestedCategory: guessCategory(term, info.isSpeaker, info.seenAfterPrep),
      reason: info.isSpeaker ? 'speaker' : 'mid-sentence',
      selected: info.isSpeaker || info.count >= 4,
    });
  }

  results.sort((a, b) => b.count - a.count);
  return results.slice(0, maxResults);
}
