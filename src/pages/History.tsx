import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import Chart from '../components/Chart';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import type { NodeView, RobotItem } from '../types';
import { fmtDateTime, fmtTime } from '../lib/format';
import { axisBase, palette, tooltipBase } from '../lib/charts';
import type { EChartsOption } from 'echarts';

const RANGES = [
  { label: '近 1 小时', minutes: 60, bucket: 60 },
  { label: '近 6 小时', minutes: 360, bucket: 180 },
  { label: '近 24 小时', minutes: 1440, bucket: 600 },
  { label: '近 3 天', minutes: 4320, bucket: 1800 },
];

export default function History() {
  const [robots, setRobots] = useState<RobotItem[]>([]);
  const [nodes, setNodes] = useState<NodeView[]>([]);
  const [robotId, setRobotId] = useState('');
  const [nodeId, setNodeId] = useState('');
  const [metric, setMetric] = useState('');
  const [range, setRange] = useState(RANGES[2]);
  const [points, setPoints] = useState<{ t: number; v: number; lo: number; hi: number }[]>([]);
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  useEffect(() => {
    api
      .get<{ items: RobotItem[] }>('/robots')
      .then((r) => {
        setRobots(r.items);
        if (r.items.length) setRobotId((prev) => prev || r.items[0].id);
      })
      .catch((e) => toast.push(e instanceof Error ? e.message : '加载失败', 'error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const robot = robots.find((r) => r.id === robotId);

  useEffect(() => {
    if (!robotId) return;
    let alive = true;
    api
      .get<RobotItem>(`/robots/${robotId}`)
      .then((r) => {
        if (!alive) return;
        const list = r.nodes || [];
        setNodes(list);
        setNodeId(list[0]?.id || '');
        setMetric(list[0]?.metrics[0]?.key || '');
      })
      .catch(() => alive && setNodes([]));
    return () => {
      alive = false;
    };
  }, [robotId]);

  const node = nodes.find((n) => n.id === nodeId);
  const metricDef = node?.metrics.find((m) => m.key === metric);

  const load = async () => {
    if (!nodeId || !metric) return;
    setLoading(true);
    try {
      const r = await api.get<{ points: { t: number; v: number; lo: number; hi: number }[] }>(
        `/series?nodeId=${nodeId}&metric=${metric}&minutes=${range.minutes}&bucket=${range.bucket}`
      );
      setPoints(r.points);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId, metric, range]);

  const option = useMemo<EChartsOption>(() => {
    const unit = metricDef?.unit || '';
    return {
      grid: { left: 52, right: 26, top: 36, bottom: 30 },
      tooltip: {
        ...tooltipBase(),
        formatter: (params: unknown) => {
          const p = (params as { value: [number, number] }[])[0];
          if (!p) return '';
          return `${fmtDateTime(p.value[0])}<br/><b style="color:#7de9ff">${Number(p.value[1]).toFixed(metricDef?.decimals ?? 2)} ${unit}</b>`;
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
            return range.minutes > 1440
              ? `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
              : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          },
        },
      },
      yAxis: { type: 'value', scale: true, name: unit, nameTextStyle: { color: palette.dim, fontSize: 10 }, ...axisBase },
      series: [
        {
          name: metricDef?.label || metric,
          type: 'line',
          smooth: true,
          showSymbol: false,
          data: points.map((p) => [p.t, p.v]),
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
                { offset: 0, color: 'rgba(34,211,238,0.3)' },
                { offset: 1, color: 'rgba(34,211,238,0)' },
              ],
            },
          },
        },
      ],
    };
  }, [points, metricDef, metric, range.minutes]);

  const exportCsv = async () => {
    try {
      await api.download(
        `/export/readings.csv?robotId=${robotId}&nodeId=${nodeId}&metric=${metric}&minutes=${range.minutes}`,
        `${robot?.code || 'robot'}-${metric}-${Date.now()}.csv`
      );
      toast.push('CSV 已开始下载', 'success');
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '导出失败', 'error');
    }
  };

  return (
    <div>
      <div className="panel">
        <div className="panel-head">
          <div className="panel-title">
            历史数据查询 <span className="panel-sub">按机器人 / 节点 / 指标查询，可导出 CSV</span>
          </div>
          <button className="btn btn-sm" onClick={load}>
            <RefreshCw size={13} /> 刷新
          </button>
        </div>
        <div className="filter-bar">
          <select
            className="select"
            style={{ width: 190 }}
            value={robotId}
            onChange={(e) => {
              setRobotId(e.target.value);
              setNodeId('');
              setMetric('');
            }}
          >
            {robots.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} · {r.name}
              </option>
            ))}
          </select>
          <select
            className="select"
            style={{ width: 170 }}
            value={nodeId}
            onChange={(e) => {
              setNodeId(e.target.value);
              const n = nodes.find((x) => x.id === e.target.value);
              setMetric(n?.metrics[0]?.key || '');
            }}
          >
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
          <select className="select" style={{ width: 150 }} value={metric} onChange={(e) => setMetric(e.target.value)}>
            {(node?.metrics || []).map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}（{m.unit || '—'}）
              </option>
            ))}
          </select>
          <div className="chip-row">
            {RANGES.map((r) => (
              <button key={r.label} className={`chip ${range.label === r.label ? 'active' : ''}`} onClick={() => setRange(r)}>
                {r.label}
              </button>
            ))}
          </div>
          <div className="grow" />
          <button className="btn btn-sm" onClick={exportCsv}>
            <Download size={13} /> 导出 CSV
          </button>
        </div>
      </div>

      <div className="dash-grid" style={{ gridTemplateColumns: 'minmax(0,1.7fr) minmax(320px,1fr)' }}>
        <div className="panel">
          <div className="panel-head">
            <div className="panel-title">
              曲线 <span className="panel-sub">{(metricDef?.label || '—') + (metricDef ? `（${metricDef.unit}）` : '')}</span>
            </div>
            <span className="tiny dim">{loading ? '查询中…' : `${points.length} 个聚合点`}</span>
          </div>
          <div style={{ padding: '8px 12px 12px' }}>
            {nodeId && metric ? <Chart option={option} className="chart-box" /> : <div className="empty">请选择机器人节点与指标</div>}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div className="panel-title">
              数据明细 <span className="panel-sub">最近 200 条</span>
            </div>
            <BarChart3 size={15} color="#57738f" />
          </div>
          <div className="table-wrap" style={{ maxHeight: 420 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th style={{ textAlign: 'right' }}>均值</th>
                  <th style={{ textAlign: 'right' }}>区间</th>
                </tr>
              </thead>
              <tbody>
                {points
                  .slice(-200)
                  .reverse()
                  .map((p) => (
                    <tr key={p.t}>
                      <td className="mono dim" style={{ fontSize: 11.5 }}>
                        {fmtDateTime(p.t).slice(5)}
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {Number(p.v).toFixed(metricDef?.decimals ?? 2)}
                      </td>
                      <td className="mono dim" style={{ textAlign: 'right', fontSize: 11 }}>
                        {Number(p.lo).toFixed(metricDef?.decimals ?? 2)} ~ {Number(p.hi).toFixed(metricDef?.decimals ?? 2)}
                      </td>
                    </tr>
                  ))}
                {!points.length && (
                  <tr className="table-empty">
                    <td colSpan={3}>暂无历史数据</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
