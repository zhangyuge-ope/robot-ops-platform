import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BatteryCharging,
  CircleAlert,
  Cpu,
  MapPin,
  Plus,
  Radio,
  SlidersHorizontal,
  Trash2,
  Wifi,
} from 'lucide-react';
import Chart from '../components/Chart';
import Modal from '../components/Modal';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import type { MetricDef, RobotItem } from '../types';
import { fmtDateTime, fmtTime, relTime, STATUS_TEXT } from '../lib/format';
import { axisBase, palette, tooltipBase } from '../lib/charts';
import type { EChartsOption } from 'echarts';

const CATEGORIES = [
  { value: 'controller', label: '控制器' },
  { value: 'motor', label: '驱动/电机' },
  { value: 'joint', label: '关节' },
  { value: 'sensor', label: '传感器' },
  { value: 'vision', label: '视觉' },
  { value: 'power', label: '电源' },
  { value: 'comm', label: '通信' },
  { value: 'actuator', label: '执行器' },
];

const RANGES = [
  { label: '30 分钟', minutes: 30, bucket: 30 },
  { label: '1 小时', minutes: 60, bucket: 60 },
  { label: '6 小时', minutes: 360, bucket: 180 },
  { label: '24 小时', minutes: 1440, bucket: 600 },
];

export default function RobotDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [robot, setRobot] = useState<RobotItem | null>(null);
  const [nodeId, setNodeId] = useState('');
  const [metricKey, setMetricKey] = useState('');
  const [range, setRange] = useState(RANGES[1]);
  const [points, setPoints] = useState<{ t: number; v: number }[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [thresholdOpen, setThresholdOpen] = useState(false);
  const [draft, setDraft] = useState<MetricDef[]>([]);
  const [newNode, setNewNode] = useState({ name: '', category: 'sensor' });
  const [confirmNode, setConfirmNode] = useState(false);
  const metricRef = useRef(metricKey);
  metricRef.current = metricKey;

  const load = useCallback(async () => {
    try {
      const r = await api.get<RobotItem & { alarms: unknown[] }>(`/robots/${id}`);
      setRobot(r);
      if (!nodeId && r.nodes?.length) {
        setNodeId(r.nodes[0].id);
      }
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '加载失败', 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [load]);

  const node = useMemo(() => robot?.nodes?.find((n) => n.id === nodeId), [robot, nodeId]);
  const metric = useMemo(() => node?.metrics.find((m) => m.key === metricKey) || node?.metrics[0], [node, metricKey]);

  useEffect(() => {
    if (node && !node.metrics.find((m) => m.key === metricKey)) {
      setMetricKey(node.metrics[0]?.key || '');
    }
  }, [node, metricKey]);

  const loadSeries = useCallback(async () => {
    if (!nodeId || !metricKey) return;
    try {
      const r = await api.get<{ points: { t: number; v: number }[] }>(
        `/series?nodeId=${nodeId}&metric=${metricKey}&minutes=${range.minutes}&bucket=${range.bucket}`
      );
      setPoints(r.points);
    } catch {
      /* 忽略 */
    }
  }, [nodeId, metricKey, range]);

  useEffect(() => {
    setPoints([]);
    loadSeries();
    const t = setInterval(loadSeries, 15000);
    return () => clearInterval(t);
  }, [loadSeries]);

  const chartOption = useMemo<EChartsOption>(() => {
    if (!metric) return {};
    const isState = metric.unit === '' && metric.max <= 10;
    const color = palette.cyan;
    return {
      grid: { left: 48, right: 22, top: 34, bottom: 26 },
      tooltip: {
        ...tooltipBase(),
        formatter: (params: unknown) => {
          const p = (params as { value: [number, number] }[])[0];
          if (!p) return '';
          const d = new Date(p.value[0]);
          return `${fmtDateTime(p.value[0])}<br/><b style="color:#7de9ff">${Number(p.value[1]).toFixed(metric.decimals)} ${metric.unit}</b>`;
        },
      },
      xAxis: {
        type: 'time',
        ...axisBase,
        axisLabel: {
          color: palette.dim,
          fontSize: 9.5,
          formatter: (v: number) => {
            const d = new Date(v);
            return range.minutes > 360
              ? `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:00`
              : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          },
        },
      },
      yAxis: {
        type: 'value',
        name: metric.unit,
        nameTextStyle: { color: palette.dim, fontSize: 10 },
        scale: true,
        ...axisBase,
      },
      series: [
        {
          name: metric.label,
          type: 'line',
          showSymbol: false,
          smooth: true,
          data: points.map((p) => [p.t, p.v]),
          lineStyle: { width: 1.8, color },
          itemStyle: { color },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(34,211,238,0.28)' },
                { offset: 1, color: 'rgba(34,211,238,0)' },
              ],
            },
          },
          markLine: isState
            ? undefined
            : {
                silent: true,
                symbol: 'none' as const,
                label: { color: '#fb7185', fontSize: 9, formatter: '{b}' },
                lineStyle: { color: 'rgba(251,113,133,0.55)', type: 'dashed' as const },
                data: [
                  ...(metric.alarmHigh != null ? [{ name: `告警上限 ${metric.alarmHigh}`, yAxis: metric.alarmHigh }] : []),
                  ...(metric.alarmLow != null ? [{ name: `告警下限 ${metric.alarmLow}`, yAxis: metric.alarmLow }] : []),
                ],
              },
          markArea: isState
            ? undefined
            : {
                silent: true,
                itemStyle: { color: 'rgba(52,211,153,0.05)' },
                data: [
                  [
                    { yAxis: metric.normalLow ?? metric.min },
                    { yAxis: metric.normalHigh ?? metric.max },
                  ],
                ],
              },
        },
      ],
    };
  }, [metric, points, range.minutes]);

  if (!robot) {
    return <div className="panel"><div className="empty">正在加载机器人节点数据…</div></div>;
  }

  const groups = CATEGORIES.map((c) => ({
    ...c,
    nodes: (robot.nodes || []).filter((n) => n.category === c.value),
  })).filter((g) => g.nodes.length);

  const setStatus = async (status: string) => {
    try {
      await api.post(`/robots/${robot.id}/status`, { status });
      toast.push(`状态已切换为 ${STATUS_TEXT[status]}`, 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '操作失败', 'error');
    }
  };

  const openThreshold = () => {
    if (!node) return;
    setDraft(node.metrics.map((m) => ({ ...m })));
    setThresholdOpen(true);
  };

  const saveThreshold = async () => {
    if (!node) return;
    try {
      await api.put(`/nodes/${node.id}`, { metrics: draft });
      toast.push('阈值已更新，下一次采样生效', 'success');
      setThresholdOpen(false);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '保存失败', 'error');
    }
  };

  const addNode = async () => {
    if (!newNode.name.trim()) {
      toast.push('请输入节点名称', 'error');
      return;
    }
    try {
      const n = await api.post<{ id: string }>(`/robots/${robot.id}/nodes`, newNode);
      toast.push('节点已添加', 'success');
      setAddOpen(false);
      setNewNode({ name: '', category: 'sensor' });
      await load();
      setNodeId(n.id);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '添加失败', 'error');
    }
  };

  const removeNode = async () => {
    if (!node) return;
    try {
      await api.del(`/nodes/${node.id}`);
      toast.push('节点已删除', 'success');
      setConfirmNode(false);
      setNodeId('');
      setRobot({ ...robot, nodes: robot.nodes?.filter((n) => n.id !== node.id) });
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '删除失败', 'error');
    }
  };

  const worst = (n: { metrics: MetricDef[] }) =>
    n.metrics.some((m) => m.level === 'critical') ? 'alarm' : n.metrics.some((m) => m.level === 'warning') ? 'warning' : null;

  return (
    <div>
      <div className="panel detail-head">
        <button className="icon-btn" onClick={() => nav('/robots')} title="返回列表">
          <ArrowLeft size={17} />
        </button>
        <div className="detail-avatar">
          <Cpu size={22} />
        </div>
        <div>
          <div className="detail-title">{robot.name}</div>
          <div className="detail-sub">
            <span className="mono" style={{ color: '#8fd4ff' }}>
              {robot.code}
            </span>
            <span>{robot.typeLabel}</span>
            {robot.model && <span>{robot.model}</span>}
            <span className="row" style={{ gap: 4 }}>
              <MapPin size={11} /> {robot.location || '未设置位置'}
            </span>
            <span className={`badge ${robot.source === 'api' ? 'cyan' : 'purple'}`} style={{ height: 20 }}>
              {robot.source === 'api' ? '真实 API 数据' : '模拟数据'}
            </span>
          </div>
        </div>

        <div className="detail-stats">
          <div className="detail-stat">
            <span>运行状态</span>
            <b style={{ fontSize: 14 }}>
              <span className="row" style={{ gap: 6 }}>
                <i className={`dot ${robot.status}`} />
                {STATUS_TEXT[robot.status]}
              </span>
            </b>
          </div>
          <div className="detail-stat">
            <span>电量</span>
            <b style={{ color: robot.battery < 25 ? '#fb7185' : undefined }}>{robot.battery.toFixed(0)}%</b>
          </div>
          <div className="detail-stat">
            <span>节点 / 异常</span>
            <b>
              {robot.nodeCount} <span style={{ color: '#fb7185', fontSize: 13 }}>/{robot.nodeAlarm + robot.nodeWarning}</span>
            </b>
          </div>
          <div className="detail-stat">
            <span>活跃告警</span>
            <b style={{ color: robot.activeAlarms ? '#fb7185' : '#34d399' }}>{robot.activeAlarms}</b>
          </div>
        </div>

        <div className="row" style={{ gap: 5 }}>
          <button className="icon-btn" onClick={() => setStatus('online')} title="上线">
            <Wifi size={15} color={robot.status === 'online' ? '#34d399' : undefined} />
          </button>
          <button className="icon-btn" onClick={() => setStatus('maintenance')} title="维护">
            <SlidersHorizontal size={15} color={robot.status === 'maintenance' ? '#a78bfa' : undefined} />
          </button>
          <button className="icon-btn" onClick={() => setStatus('offline')} title="离线">
            <Radio size={15} color={robot.status === 'offline' ? '#fb7185' : undefined} />
          </button>
        </div>
      </div>

      <div className="detail-grid">
        <div className="panel">
          <div className="panel-head">
            <div className="panel-title">
              节点列表 <span className="panel-sub">{robot.nodeCount} 个</span>
            </div>
            <button className="icon-btn" onClick={() => setAddOpen(true)} title="添加节点">
              <Plus size={15} />
            </button>
          </div>
          <div className="node-list">
            {groups.map((g) => (
              <div key={g.value}>
                <div className="node-group-title">{g.label}</div>
                {g.nodes.map((n) => {
                  const w = worst(n);
                  const active = n.id === nodeId;
                  return (
                    <div key={n.id} className={`node-item ${active ? 'active' : ''}`} onClick={() => setNodeId(n.id)}>
                      <i className={`dot ${n.status === 'offline' ? 'offline' : w || 'online'}`} />
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="node-item-name">{n.name}</div>
                        <div className="node-item-sub">{n.metrics.length} 项指标 · {n.status === 'ok' ? '正常' : n.status === 'alarm' ? '告警' : n.status === 'warning' ? '预警' : '离线'}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
            {!groups.length && <div className="empty">该机器人还没有节点</div>}
          </div>
        </div>

        <div className="stack" style={{ gap: 14 }}>
          {node ? (
            <>
              <div className="panel">
                <div className="panel-head">
                  <div className="panel-title">
                    {node.name}
                    <span className="panel-sub">
                      {node.categoryLabel} · 更新于 {fmtTime(Date.now())}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <span className={`badge ${node.status === 'alarm' ? 'red' : node.status === 'warning' ? 'amber' : node.status === 'offline' ? '' : 'green'}`}>
                      {node.status === 'ok' ? '运行正常' : node.status === 'alarm' ? '存在告警' : node.status === 'warning' ? '存在预警' : '离线'}
                    </span>
                    <button className="btn btn-sm" onClick={openThreshold}>
                      <SlidersHorizontal size={13} /> 阈值
                    </button>
                    <button className="icon-btn" onClick={() => setConfirmNode(true)} title="删除节点">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <div className="panel-body">
                  <div className="metric-grid">
                    {node.metrics.map((m) => {
                      const v = m.value;
                      const span = Math.max(0.0001, m.max - m.min);
                      const pos = v == null ? 0 : ((v - m.min) / span) * 100;
                      const nl = m.normalLow ?? m.min;
                      const nh = m.normalHigh ?? m.max;
                      return (
                        <div key={m.key} className={`metric-card ${m.level || ''}`} onClick={() => setMetricKey(m.key)} style={{ cursor: 'pointer' }}>
                          <div className="metric-label">
                            <span>{m.label}</span>
                            {m.level === 'critical' && <CircleAlert size={12} color="#fb7185" />}
                            {m.level === 'warning' && <CircleAlert size={12} color="#fbbf24" />}
                          </div>
                          <div className="metric-value" style={{ color: m.level === 'critical' ? '#fb7185' : m.level === 'warning' ? '#fbbf24' : undefined }}>
                            {v == null ? '—' : Number(v).toFixed(m.decimals)}
                            <small>{m.unit}</small>
                          </div>
                          <div className="metric-range">
                            <div
                              className="metric-range-band"
                              style={{
                                left: `${((nl - m.min) / span) * 100}%`,
                                width: `${((nh - nl) / span) * 100}%`,
                              }}
                            />
                            {v != null && <div className="metric-range-mark" style={{ left: `calc(${Math.max(0, Math.min(100, pos))}% - 1px)` }} />}
                          </div>
                          <div className="metric-foot">
                            <span>
                              正常 {nl}~{nh}
                              {m.unit}
                            </span>
                            <span>告警 {m.alarmHigh ?? '—'}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <div className="panel-title">
                    历史曲线
                    <span className="panel-sub">
                      {metric?.label} {metric?.unit}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <select className="select" style={{ width: 120, height: 30 }} value={metricKey} onChange={(e) => setMetricKey(e.target.value)}>
                      {node.metrics.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <div className="chip-row">
                      {RANGES.map((r) => (
                        <button key={r.label} className={`chip ${range.label === r.label ? 'active' : ''}`} style={{ height: 28 }} onClick={() => setRange(r)}>
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div style={{ padding: '8px 12px 12px' }}>
                  <Chart option={chartOption} className="chart-box" />
                </div>
              </div>
            </>
          ) : (
            <div className="panel">
              <div className="empty">请选择左侧节点查看实时指标</div>
            </div>
          )}

          <div className="panel">
            <div className="panel-head">
              <div className="panel-title">
                该机器人告警记录 <span className="panel-sub">最近 20 条</span>
              </div>
              <span className="tiny dim">最后更新 {relTime(robot.updatedAt)}</span>
            </div>
            <div className="table-wrap" style={{ maxHeight: 260 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>级别</th>
                    <th>内容</th>
                    <th>开始时间</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {(robot.alarms || []).map((a) => (
                    <tr key={a.id}>
                      <td>
                        <span className={`badge ${a.level === 'critical' ? 'red' : 'amber'}`}>{a.level === 'critical' ? '严重' : '预警'}</span>
                      </td>
                      <td style={{ fontSize: 12.5 }}>{a.message}</td>
                      <td className="mono dim" style={{ fontSize: 11.5 }}>
                        {fmtDateTime(a.started_at)}
                      </td>
                      <td>
                        <span className={`badge ${a.status === 'active' ? 'red' : a.status === 'acked' ? 'amber' : 'green'}`}>
                          {a.status === 'active' ? '未处理' : a.status === 'acked' ? '已确认' : '已恢复'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!(robot.alarms || []).length && (
                    <tr className="table-empty">
                      <td colSpan={4}>暂无告警记录</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={thresholdOpen}
        title={`阈值配置 · ${node?.name || ''}`}
        onClose={() => setThresholdOpen(false)}
        footer={
          <>
            <button className="btn" onClick={() => setThresholdOpen(false)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={saveThreshold}>
              保存阈值
            </button>
          </>
        }
      >
        <div className="tiny dim" style={{ marginBottom: 12 }}>
          超出正常范围产生「预警」，越过告警上下限产生「严重」告警。留空表示不启用该阈值。
        </div>
        {(draft || []).map((m, i) => (
          <div key={m.key} style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px dashed rgba(76,148,224,.16)' }}>
            <div className="row" style={{ marginBottom: 8, justifyContent: 'space-between' }}>
              <b style={{ fontSize: 13 }}>
                {m.label} <span className="dim mono">({m.key})</span>
              </b>
              <span className="dim tiny">{m.unit}</span>
            </div>
            <div className="form-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {[
                ['normalLow', '正常下限'],
                ['normalHigh', '正常上限'],
                ['alarmLow', '告警下限'],
                ['alarmHigh', '告警上限'],
              ].map(([key, label]) => (
                <div className="field" key={key}>
                  <label style={{ fontSize: 11 }}>{label}</label>
                  <input
                    className="input"
                    style={{ height: 30, fontSize: 12 }}
                    type="number"
                    step="0.1"
                    value={(m as unknown as Record<string, number | null>)[key] ?? ''}
                    onChange={(e) => {
                      const next = [...draft];
                      const raw = e.target.value;
                      next[i] = { ...m, [key]: raw === '' ? null : Number(raw) };
                      setDraft(next);
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
      </Modal>

      <Modal
        open={addOpen}
        title="添加节点"
        width={480}
        onClose={() => setAddOpen(false)}
        footer={
          <>
            <button className="btn" onClick={() => setAddOpen(false)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={addNode}>
              添加
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>节点名称 *</label>
            <input className="input" value={newNode.name} onChange={(e) => setNewNode({ ...newNode, name: e.target.value })} placeholder="如 云台相机" />
          </div>
          <div className="field">
            <label>节点类别</label>
            <select className="select" value={newNode.category} onChange={(e) => setNewNode({ ...newNode, category: e.target.value })}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field span-2">
            <div className="hint">新节点默认包含「温度 / 电流 / 运行状态码」三项指标，可在阈值配置中调整。</div>
          </div>
        </div>
      </Modal>

      <Modal
        open={confirmNode}
        title="删除节点"
        width={420}
        onClose={() => setConfirmNode(false)}
        footer={
          <>
            <button className="btn" onClick={() => setConfirmNode(false)}>
              取消
            </button>
            <button className="btn btn-danger" onClick={removeNode}>
              确认删除
            </button>
          </>
        }
      >
        <div style={{ fontSize: 13, lineHeight: 1.8 }}>
          确认删除节点 <b style={{ color: '#bfe9ff' }}>{node?.name}</b>？该节点的历史读数与未处理告警会一并删除。
        </div>
      </Modal>
    </div>
  );
}
