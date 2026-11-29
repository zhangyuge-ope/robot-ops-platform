import { useEffect, useState } from 'react';
import { CalendarDays, Download, FileSpreadsheet, Printer, RefreshCw, TriangleAlert } from 'lucide-react';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import type { ReportResponse } from '../types';
import { fmtDateTime, todayStr } from '../lib/format';

export default function Reports() {
  const [date, setDate] = useState(todayStr());
  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  const load = async (d = date) => {
    setLoading(true);
    try {
      const r = await api.get<ReportResponse>(`/report?date=${d}`);
      setData(r);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '生成报表失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportCsv = () => {
    if (!data) return;
    const header = ['机器人编号', '名称', '机型', '状态', '告警数', '严重告警', '平均电量(%)', '在线分钟', '节点数', '异常节点'];
    const lines = data.rows.map((r) =>
      [r.code, r.name, r.type, r.status, r.alarms, r.critical, r.avgBattery ?? '', r.onlineMinutes, r.nodes, r.nodeAlarm].join(',')
    );
    const csv = '\uFEFF' + [header.join(','), ...lines].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `robot-report-${data.date}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.push('报表 CSV 已下载', 'success');
  };

  return (
    <div>
      <div className="panel no-print">
        <div className="panel-head">
          <div className="panel-title">
            运行日报 <span className="panel-sub">按自然日（Asia/Shanghai）统计机器人运行与告警</span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <div className="row" style={{ gap: 8 }}>
              <CalendarDays size={15} color="#57738f" />
              <input className="input" type="date" style={{ width: 150 }} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <button className="btn btn-sm" onClick={() => load(date)} disabled={loading}>
              <RefreshCw size={13} /> {loading ? '生成中…' : '生成'}
            </button>
            <button className="btn btn-sm" onClick={exportCsv} disabled={!data}>
              <Download size={13} /> 导出 CSV
            </button>
            <button className="btn btn-sm" onClick={() => window.print()}>
              <Printer size={13} /> 打印 / PDF
            </button>
          </div>
        </div>

        {data && (
          <div className="panel-body">
            <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
              <div className="stat-card" style={{ boxShadow: 'none' }}>
                <div className="stat-label">统计日期</div>
                <div className="stat-value" style={{ fontSize: 22 }}>
                  {data.date}
                </div>
                <div className="stat-foot">
                  {fmtDateTime(data.start).slice(5)} — {fmtDateTime(data.end - 1).slice(5)}
                </div>
              </div>
              <div className="stat-card" style={{ boxShadow: 'none' }}>
                <div className="stat-label">机器人</div>
                <div className="stat-value">
                  {data.totals.robots}
                  <small>台</small>
                </div>
                <div className="stat-foot">在线 {data.totals.online} 台</div>
              </div>
              <div className="stat-card" style={{ boxShadow: 'none' }}>
                <div className="stat-label">告警总数</div>
                <div className="stat-value" style={{ color: data.totals.alarms ? '#fb7185' : undefined }}>
                  {data.totals.alarms}
                </div>
                <div className="stat-foot">
                  严重 {data.totals.critical} · 预警 {data.totals.warning}
                </div>
              </div>
              <div className="stat-card" style={{ boxShadow: 'none' }}>
                <div className="stat-label">平均电量</div>
                <div className="stat-value">
                  {data.totals.avgBattery ?? '—'}
                  <small>%</small>
                </div>
                <div className="stat-foot">按在线机器人电量采样</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {data && (
        <>
          <div className="panel" style={{ marginTop: 14 }}>
            <div className="panel-head">
              <div className="panel-title">
                机器人明细 <span className="panel-sub">告警 / 电量 / 在线时长</span>
              </div>
              <FileSpreadsheet size={15} color="#57738f" />
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>机器人</th>
                    <th>机型</th>
                    <th>状态</th>
                    <th style={{ textAlign: 'right' }}>告警数</th>
                    <th style={{ textAlign: 'right' }}>严重</th>
                    <th style={{ textAlign: 'right' }}>平均电量</th>
                    <th style={{ textAlign: 'right' }}>在线分钟</th>
                    <th style={{ textAlign: 'right' }}>异常节点</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span className="mono" style={{ color: '#bfe9ff', fontSize: 12.5 }}>
                          {r.code}
                        </span>
                        <span className="dim" style={{ marginLeft: 8, fontSize: 12 }}>
                          {r.name}
                        </span>
                      </td>
                      <td className="muted">{r.type}</td>
                      <td>{r.status === 'online' ? '在线' : r.status === 'maintenance' ? '维护中' : '离线'}</td>
                      <td className="num" style={{ textAlign: 'right', color: r.alarms ? '#fb7185' : undefined }}>
                        {r.alarms}
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {r.critical}
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {r.avgBattery != null ? `${r.avgBattery}%` : '—'}
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {r.onlineMinutes}
                      </td>
                      <td className="num" style={{ textAlign: 'right', color: r.nodeAlarm ? '#fb7185' : undefined }}>
                        {r.nodeAlarm} / {r.nodes}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel" style={{ marginTop: 14 }}>
            <div className="panel-head">
              <div className="panel-title">
                当日告警摘录 <span className="panel-sub">最近 10 条</span>
              </div>
              <TriangleAlert size={15} color="#57738f" />
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 80 }}>级别</th>
                    <th>内容</th>
                    <th style={{ width: 150 }}>时间</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topAlarms.map((a, i) => (
                    <tr key={i}>
                      <td>
                        <span className={`badge ${a.level === 'critical' ? 'red' : 'amber'}`}>{a.level === 'critical' ? '严重' : '预警'}</span>
                      </td>
                      <td style={{ fontSize: 12.5 }}>{a.message}</td>
                      <td className="mono dim" style={{ fontSize: 11.5 }}>
                        {fmtDateTime(a.ts)}
                      </td>
                    </tr>
                  ))}
                  {!data.topAlarms.length && (
                    <tr className="table-empty">
                      <td colSpan={3}>当日无告警记录</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
