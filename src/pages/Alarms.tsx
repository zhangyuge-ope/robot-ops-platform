import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, CheckCheck, CircleAlert, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import type { Alarm, RobotItem } from '../types';
import { fmtDateTime, fmtDuration } from '../lib/format';

const LEVELS = [
  { value: '', label: '全部级别' },
  { value: 'critical', label: '严重' },
  { value: 'warning', label: '预警' },
];

const STATUSES = [
  { value: '', label: '全部状态' },
  { value: 'active', label: '未处理' },
  { value: 'acked', label: '已确认' },
  { value: 'resolved', label: '已恢复' },
];

export default function Alarms() {
  const [items, setItems] = useState<Alarm[]>([]);
  const [robots, setRobots] = useState<RobotItem[]>([]);
  const [stats, setStats] = useState<{ active: number; critical: number; today: number; total: number }>({
    active: 0,
    critical: 0,
    today: 0,
    total: 0,
  });
  const [level, setLevel] = useState('');
  const [status, setStatus] = useState('');
  const [robotId, setRobotId] = useState('');
  const [q, setQ] = useState('');
  const [days, setDays] = useState(7);
  const toast = useToast();
  const nav = useNavigate();

  const load = async () => {
    try {
      const r = await api.get<{ items: Alarm[]; stats: typeof stats }>(
        `/alarms?level=${level}&status=${status}&robotId=${robotId}&q=${encodeURIComponent(q)}&days=${days}`
      );
      setItems(r.items);
      setStats(r.stats);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '加载失败', 'error');
    }
  };

  useEffect(() => {
    api.get<{ items: RobotItem[] }>('/robots').then((r) => setRobots(r.items)).catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, status, robotId, days]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const grouped = useMemo(
    () => ({
      critical: items.filter((a) => a.level === 'critical' && a.status === 'active').length,
      warning: items.filter((a) => a.level === 'warning' && a.status === 'active').length,
    }),
    [items]
  );

  const act = async (a: Alarm, action: 'ack' | 'resolve') => {
    try {
      await api.post(`/alarms/${a.id}/${action}`);
      toast.push(action === 'ack' ? '告警已确认' : '告警已标记处理', 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '操作失败', 'error');
    }
  };

  return (
    <div>
      <div className="stat-grid">
        <div className="stat-card" style={{ ['--accent' as string]: 'rgba(251,113,133,.26)' }}>
          <div className="stat-label">
            <CircleAlert size={14} /> 未处理告警
          </div>
          <div className="stat-value">{stats.active}</div>
          <div className="stat-foot">其中严重 {grouped.critical} 条</div>
        </div>
        <div className="stat-card" style={{ ['--accent' as string]: 'rgba(251,191,36,.24)' }}>
          <div className="stat-label">
            <BellRing size={14} /> 今日新增
          </div>
          <div className="stat-value">{stats.today}</div>
          <div className="stat-foot">近 24 小时触发</div>
        </div>
        <div className="stat-card" style={{ ['--accent' as string]: 'rgba(52,211,153,.24)' }}>
          <div className="stat-label">
            <ShieldCheck size={14} /> 累计记录
          </div>
          <div className="stat-value">{stats.total}</div>
          <div className="stat-foot">含已恢复与已确认</div>
        </div>
        <div className="stat-card" style={{ ['--accent' as string]: 'rgba(34,211,238,.24)' }}>
          <div className="stat-label">
            <CheckCheck size={14} /> 当前筛选
          </div>
          <div className="stat-value">{items.length}</div>
          <div className="stat-foot">近 {days} 天记录</div>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 14 }}>
        <div className="filter-bar">
          <div className="chip-row">
            {STATUSES.map((s) => (
              <button key={s.value} className={`chip ${status === s.value ? 'active' : ''}`} onClick={() => setStatus(s.value)}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="grow" />
          <select className="select" style={{ width: 116 }} value={level} onChange={(e) => setLevel(e.target.value)}>
            {LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
          <select className="select" style={{ width: 150 }} value={robotId} onChange={(e) => setRobotId(e.target.value)}>
            <option value="">全部机器人</option>
            {robots.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code}
              </option>
            ))}
          </select>
          <select className="select" style={{ width: 110 }} value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={1}>近 1 天</option>
            <option value={7}>近 7 天</option>
            <option value={30}>近 30 天</option>
          </select>
          <div style={{ position: 'relative', width: 200 }}>
            <Search size={14} style={{ position: 'absolute', left: 11, top: 11, color: '#57738f' }} />
            <input className="input" style={{ paddingLeft: 32 }} placeholder="搜索告警内容" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className="icon-btn" onClick={load} title="刷新">
            <RefreshCw size={15} />
          </button>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 74 }}>级别</th>
                <th>告警内容</th>
                <th style={{ width: 128 }}>机器人</th>
                <th style={{ width: 138 }}>开始时间</th>
                <th style={{ width: 104 }}>持续</th>
                <th style={{ width: 92 }}>状态</th>
                <th style={{ width: 150, textAlign: 'right' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td>
                    <span className={`badge ${a.level === 'critical' ? 'red' : 'amber'}`}>
                      <i className={`dot ${a.level === 'critical' ? 'critical' : 'warning'}`} style={{ width: 6, height: 6 }} />
                      {a.level === 'critical' ? '严重' : '预警'}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontSize: 12.8 }}>{a.message}</div>
                    <div className="tiny dim" style={{ marginTop: 2 }}>
                      节点 {a.node_name} · 指标 {a.metric_label} · 阈值 {a.threshold ?? '—'}
                    </div>
                  </td>
                  <td>
                    <button className="btn btn-sm btn-ghost" onClick={() => nav(`/robots/${a.robot_id}`)}>
                      {a.robotCode}
                    </button>
                  </td>
                  <td className="mono dim" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                    {fmtDateTime(a.started_at).slice(5)}
                  </td>
                  <td className="mono muted" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                    {fmtDuration((a.resolved_at ?? Date.now()) - a.started_at)}
                  </td>
                  <td>
                    <span
                      className={`badge ${a.status === 'active' ? 'red' : a.status === 'acked' ? 'amber' : 'green'}`}
                      title={a.status === 'acked' ? `确认人：${a.acked_by || '—'}` : a.status === 'resolved' ? `处理人：${a.resolved_by || '—'}` : '待处理'}
                    >
                      {a.status === 'active' ? '未处理' : a.status === 'acked' ? '已确认' : '已恢复'}
                    </span>
                  </td>
                  <td>
                    <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                      {a.status === 'active' && (
                        <button className="btn btn-sm" onClick={() => act(a, 'ack')}>
                          确认
                        </button>
                      )}
                      {a.status !== 'resolved' && (
                        <button className="btn btn-sm btn-primary" onClick={() => act(a, 'resolve')}>
                          处理
                        </button>
                      )}
                      {a.status === 'resolved' && <span className="tiny dim">{a.resolved_by === 'system' ? '自动恢复' : a.resolved_by}</span>}
                    </div>
                  </td>
                </tr>
              ))}
              {!items.length && (
                <tr className="table-empty">
                  <td colSpan={7}>当前筛选条件下没有告警记录</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
