// Regex patterns for common game engine placeholders, escape codes, and markup tags
const PLACEHOLDER_REGEX =
  /(\{\{[^}]+\}\}|\{[^}\r\n]{1,40}\}|%\d*\$?[sdifuxXo]|\\[nrt]|\\[NCVGIP]\[\d+\]|\\[.!|^><$]|<[^>]{1,40}>|\[[^\]]{1,30}\](?=[^\s]*))/g;

export function extractPlaceholders(text: string): string[] {
  const matches: string[] = [];
  const seen = new Set<string>();
  const regex = new RegExp(PLACEHOLDER_REGEX.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const token = m[0];
    // Ignore very simple bracketed words that look like plain dialogue unless known tag style
    if (token.startsWith('[') && !/[\[\]_0-9=/:#]/.test(token.slice(1, -1)) && token.length > 16) {
      continue;
    }
    if (!seen.has(token)) {
      seen.add(token);
      matches.push(token);
    }
  }
  return matches;
}

export interface ProtectedText {
  masked: string;
  tokens: Map<string, string>;
}

export function maskPlaceholders(text: string): ProtectedText {
  const tokens = new Map<string, string>();
  let idx = 0;
  const masked = text.replace(new RegExp(PLACEHOLDER_REGEX.source, 'g'), (match) => {
    const key = `__TAG_${idx++}__`;
    tokens.set(key, match);
    return key;
  });
  return { masked, tokens };
}

export function unmaskPlaceholders(masked: string, tokens: Map<string, string>): string {
  let result = masked;
  for (const [key, value] of tokens.entries()) {
    result = result.split(key).join(value);
  }
  return result;
}

export function validatePlaceholders(
  source: string,
  target: string
): { valid: boolean; missing: string[]; extra: string[] } {
  if (!target.trim()) {
    return { valid: true, missing: [], extra: [] };
  }
  const srcTokens = extractPlaceholders(source);
  const tgtTokens = extractPlaceholders(target);

  const missing = srcTokens.filter((t) => !target.includes(t));
  const extra = tgtTokens.filter((t) => !srcTokens.includes(t));

  return {
    valid: missing.length === 0 && extra.length === 0,
    missing,
    extra,
  };
}
