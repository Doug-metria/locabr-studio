export interface DiffSegment {
  type: 'same' | 'removed' | 'added';
  value: string;
}

/**
 * Simple, fast word-level diff between oldText and newText.
 * Used to highlight in red what was changed/removed by AI review.
 */
export function computeWordDiff(oldText: string, newText: string): DiffSegment[] {
  const a = oldText.split(/(\s+)/);
  const b = newText.split(/(\s+)/);

  const m = a.length;
  const n = b.length;

  // Guard for very long strings
  if (m * n > 25000) {
    return [
      { type: 'removed', value: oldText },
      { type: 'added', value: newText },
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const segments: DiffSegment[] = [];
  let i = 0;
  let j = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      segments.push({ type: 'same', value: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      segments.push({ type: 'removed', value: a[i] });
      i++;
    } else {
      segments.push({ type: 'added', value: b[j] });
      j++;
    }
  }

  while (i < m) segments.push({ type: 'removed', value: a[i++] });
  while (j < n) segments.push({ type: 'added', value: b[j++] });

  // Merge adjacent segments of the same type
  const merged: DiffSegment[] = [];
  for (const seg of segments) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) {
      prev.value += seg.value;
    } else {
      merged.push({ ...seg });
    }
  }

  return merged;
}
