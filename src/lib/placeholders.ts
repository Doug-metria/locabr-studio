const PLACEHOLDER_REGEX =
  /(\{\{[^}]+\}\}|\{[^}\r\n]{1,40}\}|%\d*\$?[sdifuxXo]|\\[nrt]|\\[NCVGIP]\[\d+\]|\\[.!|^><$]|<[^>]{1,40}>|\[[^\]]{1,30}\](?=[^\s]*))/g;

export function extractPlaceholders(text: string): string[] {
  const matches: string[] = [];
  const seen = new Set<string>();
  const regex = new RegExp(PLACEHOLDER_REGEX.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const token = m[0];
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

export function checkPlaceholders(
  source: string,
  target: string
): { valid: boolean; missing: string[]; extra: string[] } {
  if (!target.trim()) return { valid: true, missing: [], extra: [] };
  const srcTokens = extractPlaceholders(source);
  const tgtTokens = extractPlaceholders(target);
  const missing = srcTokens.filter((t) => !target.includes(t));
  const extra = tgtTokens.filter((t) => !srcTokens.includes(t));
  return { valid: missing.length === 0 && extra.length === 0, missing, extra };
}
