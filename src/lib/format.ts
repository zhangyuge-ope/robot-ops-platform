export const pad = (n: number) => String(n).padStart(2, '0');

export function fmtTime(ts: number | null | undefined): string {
  if (!ts) return '--:--:--';
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function fmtDateTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function fmtShortDate(ts: number | null | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function relTime(ts: number | null | undefined): string {  if (!ts) return '—';
  const diff = Date.now() - ts;
  if (diff < 0) return '刚刚';
  const s = Math.floor(diff / 1000);
  if (s < 10) return '刚刚';
  if (s < 60) return `${s} 秒前`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时前`;
  return `${Math.floor(h / 24)} 天前`;
}

export function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  if (total < 60) return `${total} 秒`;
  const m = Math.floor(total / 60);
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时 ${m % 60} 分`;
  return `${Math.floor(h / 24)} 天 ${h % 24} 小时`;
}

export function fmtValue(v: number | null | undefined, decimals = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return Number(v).toFixed(decimals);
}

export const STATUS_TEXT: Record<string, string> = {
  online: '在线',
  offline: '离线',
  maintenance: '维护中',
  ok: '正常',
  warning: '预警',
  alarm: '告警',
};

export const LEVEL_TEXT: Record<string, string> = {
  critical: '严重',
  warning: '预警',
};

export function statusClass(status?: string | null): string {
  if (!status) return 'offline';
  if (status === 'active') return 'critical';
  if (status === 'acked') return 'warning';
  return status;
}

export function typeIconText(type?: string): string {
  switch (type) {
    case 'mobile':
      return 'AGV';
    case 'arm':
      return 'ARM';
    case 'humanoid':
      return 'HUM';
    case 'hybrid':
      return 'HYB';
    default:
      return 'BOT';
  }
}

export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function minutesAgo(ts: number): string {
  const m = Math.round((Date.now() - ts) / 60000);
  return `${m} 分钟前`;
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

export function percent(v: number) {
  return `${clamp(v, 0, 100).toFixed(1)}%`;
}
