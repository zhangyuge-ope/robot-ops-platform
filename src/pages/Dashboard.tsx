import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BatteryCharging,
  BellRing,
  Bot,
  CircleAlert,
  MapPin,
  RefreshCw,
  ServerCog,
  ShieldCheck,
} from 'lucide-react';
import Chart from '../components/Chart';
import { api } from '../lib/api';
import type { OverviewResponse } from '../types';
import { fmtTime, relTime, STATUS_TEXT, statusClass } from '../lib/format';
import { axisBase, legendBase, palette, timeLabel, tooltipBase } from '../lib/charts';
import type { EChartsOption } from 'echarts';

const CAT_LABEL: Record<string, string> = {
  controller: '控制器',
  motor: '驱动电机',
  joint: '关节',
  sensor: '传感器',
  vision: '视觉',
  power: '电源',
  comm: '通信',
  actuator: '执行器',
};

const METRIC_LABEL: Record<string, string> = { temp: '温度', soc: '电量', cpu: 'CPU 负载' };

export default function Dashboard() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState('');
  const [spin, setSpin] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(0);
  const [refreshMs, setRefreshMs] = useState(2500);
  const timer = useRef<number | null>(null);
  const nav = useNavigate();

  useEffect(() => {
    api
      .get<{ settings: Record<string, unknown> }>('/settings')
      .then((r) => {
        const v = Number(r.settings.refreshInterval);
        if (Number.isFinite(v) && v >= 1000) setRefreshMs(Math.min(10000, v));
      })
      .catch(() => undefined);
  }, []);

  const load = async (manual = false) => {
    if (manual) setSpin(true);
    try {
      const r = await api.get<OverviewResponse>('/overview');
      setData(r);
      setLastUpdate(Date.now());
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      if (manual) setTimeout(() => setSpin(false), 400);
    }
  };

  useEffect(() => {
    load();
    timer.current = window.setInterval(() => load(), refreshMs);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshMs]);

  const trendOption = useMemo<EChartsOption>(() => {
    const trend = data?.trend || [];
    return {
      grid: { left: 38, right: 34, top: 34, bottom: 26 },
      tooltip: {
        ...tooltipBase(),
        formatter: (params: unknown) => {
          const arr = params as { axisValue: string; seriesName: string; value: number; color: string }[];
          if (!arr?.length) return '';
          const rows = arr
            .map(
              (p) =>
                `<div style="display:flex;gap:10px;justify-content:space-between"><span>${p.color}●</span><span style="color:#9fb6d2">${p.seriesName}</span><b style="margin-left:14px">${p.value}${p.seriesName.includes('温度') ? '℃' : ' 台'}</b></div>`
            )
            .join('');
          return `<div style="font-size:11px;color:#7e9ac0;margin-bottom:4px">${arr[0].axisValue}</div>${rows}`;
        },
      },
      legend: { ...legendBase, top: 2 },
      xAxis: {
        type: 'category',
        data: trend.map((t) => timeLabel(t.t)),
        ...axisBase,
        splitLine: { show: false },
        axisLabel: { color: palette.dim, fontSize: 9.5, interval: Math.max(0, Math.floor(trend.length / 8)) },
      },
      yAxis: [
        {
          ...axisBase,
          type: 'value',
          minInterval: 1,
          axisLabel: { color: palette.dim, fontSize: 10, formatter: '{value} 台' },
        },
        {
          ...axisBase,
          type: 'value',
          splitLine: { show: false },
          axisLabel: { color: palette.dim, fontSize: 10, formatter: '{value}°' },
        },
      ],
      series: [
        {
          name: '在线机器人',
          type: 'line',
          smooth: true,
          showSymbol: false,
          data: trend.map((t) => t.online),
          lineStyle: { width: 2, color: palette.cyan },
          itemStyle: { color: palette.cyan },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(34,211,238,0.32)' },
                { offset: 1, color: 'rgba(34,211,238,0)' },
              ],
            },
          },
        },
        {
          name: '平均温度',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          showSymbol: false,
          data: trend.map((t) => Number(t.temp.toFixed(1))),
          lineStyle: { width: 1.5, color: palette.amber, type: 'dashed' },
          itemStyle: { color: palette.amber },
        },
      ],
    };
  }, [data]);

  const stats = data?.stats;
  const onlineRate = stats && stats.total ? Math.round((stats.online / stats.total) * 100) : 0;

  return (
    <div>
      <div className="stat-grid">
        <div className="stat-card" style={{ ['--accent' as string]: 'rgba(34,211,238,0.25)' }}>
          <div className="stat-label">
            <Bot size={14} /> 接入机器人
          </div>
          <div className="stat-value">
            {stats?.total ?? '—'}
            <small>台</small>
          </div>
          <div className="stat-foot">
            <span className="row" style={{ gap: 5 }}>
              <i className="dot online" /> 在线 {stats?.online ?? 0}
            </span>
            <span className="row" style={{ gap: 5 }}>
              <i className="dot offline" /> 离线 {stats?.offline ?? 0}
            </span>
          </div>
        </div>

        <div className="stat-card" style={{ ['--accent' as string]: 'rgba(251,113,133,0.28)' }}>
          <div className="stat-label">
            <BellRing size={14} /> 活跃告警
          </div>
          <div className="stat-value" style={{ color: stats?.activeAlarms ? '#fb7185' : undefined }}>
            {stats?.activeAlarms ?? '—'}
            <small>条</small>
          </div>
          <div className="stat-foot">
            <span className="row" style={{ gap: 5 }}>
              <i className="dot critical" /> 严重 {stats?.criticalAlarms ?? 0}
            </span>
            <span>告警机器人 {stats?.alarmRobots ?? 0}</span>
          </div>
        </div>

        <div className="stat-card" style={{ ['--accent' as string]: 'rgba(52,211,153,0.24)' }}>
          <div className="stat-label">
            <Activity size={14} /> 在线率
          </div>
          <div className="stat-value">
            {onlineRate}
            <small>%</small>
          </div>
          <div className="stat-foot">
            <span className="row" style={{ gap: 5 }}>
              <ShieldCheck size={12} /> 维护中 {stats?.maintenance ?? 0}
            </span>
          </div>
        </div>

        <div className="stat-card" style={{ ['--accent' as string]: 'rgba(167,139,250,0.24)' }}>
          <div className="stat-label">
            <BatteryCharging size={14} /> 平均电量
          </div>
          <div className="stat-value">
            {stats?.avgBattery ?? '—'}
            <small>%</small>
          </div>
          <div className="stat-foot">
            <span className="row" style={{ gap: 5 }}>
              <ServerCog size={12} /> 监控节点 {stats?.nodes ?? 0} 个
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div className="panel" style={{ marginTop: 14, borderColor: 'rgba(251,113,133,.35)' }}>
          <div className="panel-body row" style={{ color: '#fb7185', gap: 8 }}>
            <CircleAlert size={16} /> {error}
            <button className="btn btn-sm right" onClick={() => load(true)}>
              重试
            </button>
          </div>
        </div>
      )}

      <div className="dash-grid">
        <div className="panel">
          <div className="panel-head">
            <div className="panel-title">
              机器人节点状态 <span className="panel-sub">节点级实时采样 · {fmtTime(lastUpdate)}</span>
            </div>
            <div className="row">
              <button className={`icon-btn ${spin ? 'spin' : ''}`} onClick={() => load(true)} title="立即刷新">
                <RefreshCw size={15} className={spin ? 'spin' : ''} />
              </button>
              <button className="btn btn-sm" onClick={() => nav('/robots')}>
                全部机器人 <ArrowRight size={13} />
              </button>
            </div>
          </div>
          <div className="robot-grid">
            {(data?.robots || []).map((r) => {
              const alarm = r.activeAlarms > 0;
              return (
                <div
                  key={r.id}
                  className={`robot-card ${alarm ? 'is-alarm' : ''} ${r.status === 'offline' ? 'is-offline' : ''}`}
                  onClick={() => nav(`/robots/${r.id}`)}
                >
                  <div className="robot-card-head">
                    <div className="grow">
                      <div className="robot-code">{r.code}</div>
                      <div className="robot-name">{r.name}</div>
                    </div>
                    <span className="badge" style={{ height: 20, fontSize: 10.5 }}>
                      <i className={`dot ${statusClass(r.status)}`} />
                      {STATUS_TEXT[r.status] || r.status}
                    </span>
                  </div>
                  <div className="robot-card-body">
                    <div className="battery">
                      <div className="battery-track">
                        <div
                          className={`battery-fill ${r.battery < 25 ? 'low' : ''}`}
                          style={{ width: `${Math.max(2, Math.min(100, r.battery))}%` }}
                        />
                      </div>
                    </div>
                    <div className="battery-text">{r.battery.toFixed(0)}%</div>
                  </div>
                  <div className="robot-meta">
                    <span className="row" style={{ gap: 4 }}>
                      <MapPin size={11} /> {r.location || '未设置位置'}
                    </span>
                    <span className="tag">{r.source === 'api' ? '真实 API' : r.typeLabel}</span>
                  </div>
                  <div className="robot-card-foot">
                    <span>
                      节点 {r.nodeCount} · 异常{' '}
                      <b style={{ color: r.nodeAlarm ? '#fb7185' : r.nodeWarning ? '#fbbf24' : '#34d399' }}>
                        {r.nodeAlarm + r.nodeWarning}
                      </b>
                    </span>
                    <span className="mono">{relTime(r.lastSeen || r.updatedAt)}</span>
                  </div>
                </div>
              );
            })}
            {!data && <div className="empty" style={{ gridColumn: '1/-1' }}>正在加载机器人状态…</div>}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div className="panel-title">
              实时告警 <span className="panel-sub">最近 7 天</span>
            </div>
            <button className="btn btn-sm btn-ghost" onClick={() => nav('/alarms')}>
              告警中心 <ArrowRight size={13} />
            </button>
          </div>
          <div className="alarm-stream">
            {(data?.alarms || []).length === 0 && (
              <div className="alarm-empty">
                <div className="alarm-empty-ring">
                  <ShieldCheck size={22} />
                </div>
                <div style={{ fontSize: 13, color: '#cfe1f5', marginTop: 12 }}>当前没有活跃告警</div>
                <div className="tiny dim" style={{ marginTop: 4, maxWidth: 240, textAlign: 'center' }}>
                  平台每 2 秒评估一次节点指标，越限会在这里实时出现
                </div>
              </div>
            )}
            {(data?.alarms || []).map((a) => (
              <div key={a.id} className={`alarm-item ${a.level}`} onClick={() => nav('/alarms')}>
                <i className={`dot ${a.level === 'critical' ? 'critical' : 'warning'} alarm-dot`} />
                <div className="alarm-text">
                  {a.message}
                  {a.status === 'acked' && (
                    <span className="badge amber" style={{ height: 18, fontSize: 10, marginLeft: 6 }}>
                      已确认
                    </span>
                  )}
                </div>
                <div className="alarm-time">{relTime(a.started_at)}</div>
              </div>
            ))}
            {(data?.recentAlarms || []).length > 0 && (
              <>
                <div className="alarm-divider">
                  <span>最近恢复</span>
                </div>
                {(data?.recentAlarms || []).map((a) => (
                  <div key={a.id} className="alarm-item resolved">
                    <i className="dot online alarm-dot" />
                    <div className="alarm-text" style={{ color: '#8aa5c2' }}>
                      {a.message}
                    </div>
                    <div className="alarm-time">{relTime(a.resolved_at)}</div>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="dash-grid">
        <div className="panel">
          <div className="panel-head">
            <div className="panel-title">
              平台运行趋势 <span className="panel-sub">近 30 分钟 · 在线数与平均温度</span>
            </div>
          </div>
          <div style={{ padding: '8px 12px 12px' }}>
            <Chart option={trendOption} className="chart-box sm" />
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div className="panel-title">
              节点健康分布 <span className="panel-sub">按节点类别</span>
            </div>
          </div>
          <div className="cat-health">
            {(data?.nodeStats || []).map((c) => {
              const total = c.total || 1;
              return (
                <div className="cat-row" key={c.category}>
                  <span className="muted">{CAT_LABEL[c.category] || c.category}</span>
                  <div className="cat-bar">
                    <i className="ok" style={{ width: `${(c.ok / total) * 100}%` }} />
                    <i className="warning" style={{ width: `${(c.warning / total) * 100}%` }} />
                    <i className="alarm" style={{ width: `${(c.alarm / total) * 100}%` }} />
                    <i className="offline" style={{ width: `${(c.offline / total) * 100}%` }} />
                  </div>
                  <span className="cat-num">
                    {c.ok}/{c.total}
                  </span>
                </div>
              );
            })}
            {!data && <div className="empty">加载中…</div>}
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 14 }}>
        <div className="panel-head">
          <div className="panel-title">
            最近上报 <span className="panel-sub">温度 / 电量 / CPU 采样</span>
          </div>
          <span className="tiny dim">每 60 秒落库 · 实时值每 2 秒刷新</span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 100 }}>时间</th>
                <th>机器人</th>
                <th>节点</th>
                <th>指标</th>
                <th style={{ textAlign: 'right' }}>数值</th>
              </tr>
            </thead>
            <tbody>
              {(data?.latest || []).map((row, i) => (
                <tr key={i}>
                  <td className="mono muted">{fmtTime(row.ts)}</td>
                  <td>
                    <span className="mono" style={{ color: '#bfe9ff' }}>
                      {row.robot_code}
                    </span>
                    <span className="dim" style={{ marginLeft: 8, fontSize: 12 }}>
                      {row.robot_name}
                    </span>
                  </td>
                  <td>{row.node_name}</td>
                  <td>
                    <span className="badge cyan" style={{ height: 20, fontSize: 10.5 }}>
                      {METRIC_LABEL[row.metric] || row.metric}
                    </span>
                  </td>
                  <td className="num" style={{ textAlign: 'right' }}>
                    {row.value.toFixed(1)}
                    {row.metric === 'soc' ? '%' : row.metric === 'cpu' ? '%' : '℃'}
                  </td>
                </tr>
              ))}
              {!data?.latest?.length && (
                <tr className="table-empty">
                  <td colSpan={5}>暂无上报数据</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
