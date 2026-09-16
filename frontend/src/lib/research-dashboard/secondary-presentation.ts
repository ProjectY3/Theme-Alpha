/** Display-only policy: truncate to hundredths after stabilizing binary arithmetic at 12 decimals. */
export function formatDemoScore(value: number): string {
  const stable = value.toFixed(12);
  const [whole, fraction = ''] = stable.split('.');
  return `${whole}.${fraction.slice(0, 2).padEnd(2, '0')}`;
}

/** SVG user units track its measured CSS width, so labels retain their actual pixel size. */
export function relativePlotGeometry(width: number) {
  return { width, height: 300, left: 36, right: width - 12, top: 24, bottom: 264, fontSize: 12 };
}

export function relativeCoverageLabel(count: number, shared: boolean, locale: 'zh' | 'en') {
  if (count === 0) return locale === 'zh' ? '个股记录 · 待接入' : 'Stock records · not connected';
  return locale === 'zh'
    ? `${count} ${shared ? '共同记录' : '个股记录'} · PARTIAL`
    : `${count} ${shared ? 'shared' : 'stock'} records · PARTIAL`;
}
