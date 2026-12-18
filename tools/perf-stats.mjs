/**
 * Frame statistics for tools/perf.mjs: from the intervals between consecutive drawn frames (ms), how many
 * frames, the mean rate, and the median and 95th-percentile interval (nearest rank, so each is an interval
 * that really happened). An empty list gives zeros.
 */
export function summarize(intervalsMs) {
  const n = intervalsMs.length;
  if (n === 0) return { frames: 0, fps: 0, p50: 0, p95: 0 };
  const sorted = [...intervalsMs].sort((a, b) => a - b);
  const rank = (p) => sorted[Math.max(0, Math.ceil(p * n) - 1)];
  const mean = intervalsMs.reduce((s, x) => s + x, 0) / n;
  return { frames: n, fps: Math.round((1000 / mean) * 10) / 10, p50: rank(0.5), p95: rank(0.95) };
}
