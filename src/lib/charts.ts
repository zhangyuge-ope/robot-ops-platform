export const palette = {
  cyan: '#22d3ee',
  blue: '#3b82f6',
  green: '#34d399',
  amber: '#fbbf24',
  red: '#fb7185',
  purple: '#a78bfa',
  text: '#e6f1ff',
  muted: '#7e9ac0',
  dim: '#57738f',
};

export const tooltipBase = () => ({
  trigger: 'axis' as const,
  backgroundColor: 'rgba(8,17,31,0.96)',
  borderColor: 'rgba(76,148,224,0.35)',
  borderWidth: 1,
  padding: [8, 12],
  textStyle: { color: palette.text, fontSize: 12 },
  axisPointer: {
    type: 'line' as const,
    lineStyle: { color: 'rgba(34,211,238,0.55)', width: 1, type: 'dashed' as const },
  },
});

export const axisBase = {
  axisLine: { lineStyle: { color: 'rgba(126,154,192,0.28)' } },
  axisTick: { show: false },
  axisLabel: { color: palette.dim, fontSize: 10 },
  splitLine: { lineStyle: { color: 'rgba(126,154,192,0.1)', type: 'dashed' as const } },
};

export const legendBase = {
  textStyle: { color: palette.muted, fontSize: 11 },
  itemWidth: 10,
  itemHeight: 6,
  top: 0,
  right: 8,
};

export function timeLabel(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
