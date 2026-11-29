import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, CircleAlert, Pencil, Plus, RefreshCw, Search, Trash2, Wifi, WifiOff } from 'lucide-react';
import Modal from '../components/Modal';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import type { RobotItem, RobotListResponse } from '../types';
import { relTime, STATUS_TEXT, statusClass } from '../lib/format';

interface FormState {
  code: string;
  name: string;
  model: string;
  type: string;
  location: string;
  ip: string;
  battery: number;
  tags: string;
  note: string;
}

const EMPTY: FormState = {
  code: '',
  name: '',
  model: '',
  type: 'mobile',
  location: '',
  ip: '',
  battery: 100,
  tags: '',
  note: '',
};

const TYPES = [
  { value: 'mobile', label: '移动机器人' },
  { value: 'arm', label: '机械臂' },
  { value: 'humanoid', label: '人形机器人' },
  { value: 'hybrid', label: '复合机器人' },
];

export default function Robots() {
  const [items, setItems] = useState<RobotItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('');
  const [modal, setModal] = useState<{ open: boolean; editing: RobotItem | null }>({ open: false, editing: null });
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<RobotItem | null>(null);
  const toast = useToast();
  const nav = useNavigate();

  const load = async () => {
    try {
      const r = await api.get<RobotListResponse>(`/robots?q=${encodeURIComponent(q)}&type=${type}`);
      setItems(r.items);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, type]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = useMemo(() => {
    if (status === 'all') return items;
    if (status === 'alarm') return items.filter((r) => r.activeAlarms > 0);
    return items.filter((r) => r.status === status);
  }, [items, status]);

  const counts = useMemo(
    () => ({
      all: items.length,
      online: items.filter((r) => r.status === 'online').length,
      alarm: items.filter((r) => r.activeAlarms > 0).length,
      offline: items.filter((r) => r.status === 'offline').length,
      maintenance: items.filter((r) => r.status === 'maintenance').length,
    }),
    [items]
  );

  const openCreate = () => {
    setForm(EMPTY);
    setModal({ open: true, editing: null });
  };

  const openEdit = (r: RobotItem) => {
    setForm({
      code: r.code,
      name: r.name,
      model: r.model,
      type: r.type,
      location: r.location,
      ip: r.ip,
      battery: r.battery,
      tags: r.tags.join(','),
      note: r.note,
    });
    setModal({ open: true, editing: r });
  };

  const save = async () => {
    if (!form.code.trim() || !form.name.trim()) {
      toast.push('编号和名称必填', 'error');
      return;
    }
    setSaving(true);
    const payload = {
      ...form,
      code: form.code.trim(),
      name: form.name.trim(),
      battery: Number(form.battery),
      tags: form.tags
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean),
    };
    try {
      if (modal.editing) {
        await api.put(`/robots/${modal.editing.id}`, payload);
        toast.push('机器人信息已更新', 'success');
      } else {
        await api.post('/robots', payload);
        toast.push('机器人已添加，并创建默认主控节点', 'success');
      }
      setModal({ open: false, editing: null });
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (r: RobotItem) => {
    const next = r.status === 'online' ? 'offline' : 'online';
    try {
      await api.post(`/robots/${r.id}/status`, { status: next });
      toast.push(`${r.code} 已${next === 'online' ? '上线' : '下线'}`, 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '操作失败', 'error');
    }
  };

  const remove = async () => {
    if (!confirm) return;
    try {
      await api.del(`/robots/${confirm.id}`);
      toast.push(`${confirm.code} 已删除`, 'success');
      setConfirm(null);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '删除失败', 'error');
    }
  };

  return (
    <div>
      <div className="panel">
        <div className="filter-bar">
          <div className="chip-row">
            {[
              ['all', '全部', counts.all],
              ['online', '在线', counts.online],
              ['alarm', '告警中', counts.alarm],
              ['offline', '离线', counts.offline],
              ['maintenance', '维护中', counts.maintenance],
            ].map(([value, label, n]) => (
              <button key={String(value)} className={`chip ${status === value ? 'active' : ''}`} onClick={() => setStatus(String(value))}>
                {label}
                <span className="mono" style={{ opacity: 0.7, fontSize: 11 }}>
                  {n as number}
                </span>
              </button>
            ))}
          </div>
          <div className="grow" />
          <div style={{ position: 'relative', width: 220 }}>
            <Search size={14} style={{ position: 'absolute', left: 11, top: 11, color: '#57738f' }} />
            <input
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder="搜索编号 / 名称 / 位置"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select className="select" style={{ width: 140 }} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">全部机型</option>
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <button className="icon-btn" onClick={load} title="刷新">
            <RefreshCw size={15} />
          </button>
          <button className="btn btn-primary" onClick={openCreate}>
            <Plus size={15} /> 新增机器人
          </button>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>机器人</th>
                <th>机型</th>
                <th>安装位置</th>
                <th>状态</th>
                <th>电量</th>
                <th>节点</th>
                <th>告警</th>
                <th>数据源</th>
                <th>最后在线</th>
                <th style={{ textAlign: 'right' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="row" style={{ gap: 10 }}>
                      <div className="detail-avatar" style={{ width: 32, height: 32, borderRadius: 9 }}>
                        <Bot size={16} />
                      </div>
                      <div>
                        <div className="mono" style={{ color: '#bfe9ff', fontSize: 12.5 }}>
                          {r.code}
                        </div>
                        <div className="dim" style={{ fontSize: 11.5 }}>
                          {r.name}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>{r.typeLabel}</td>
                  <td className="muted">{r.location || '—'}</td>
                  <td>
                    <span className="row" style={{ gap: 6 }}>
                      <i className={`dot ${statusClass(r.status)}`} />
                      <span style={{ fontSize: 12.5 }}>{STATUS_TEXT[r.status]}</span>
                    </span>
                  </td>
                  <td>
                    <div className="row" style={{ gap: 8 }}>
                      <div className="battery-track" style={{ width: 54 }}>
                        <div
                          className={`battery-fill ${r.battery < 25 ? 'low' : ''}`}
                          style={{ width: `${Math.max(2, r.battery)}%` }}
                        />
                      </div>
                      <span className="mono muted" style={{ fontSize: 11.5 }}>
                        {r.battery.toFixed(0)}%
                      </span>
                    </div>
                  </td>
                  <td className="num">{r.nodeCount}</td>
                  <td>
                    {r.activeAlarms > 0 ? (
                      <span className="badge red">
                        <CircleAlert size={11} /> {r.activeAlarms}
                      </span>
                    ) : (
                      <span className="badge green">正常</span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${r.source === 'api' ? 'cyan' : 'purple'}`}>{r.source === 'api' ? 'API' : '模拟'}</span>
                  </td>
                  <td className="mono dim" style={{ fontSize: 11.5 }}>
                    {relTime(r.lastSeen)}
                  </td>
                  <td>
                    <div className="row" style={{ gap: 2, justifyContent: 'flex-end' }}>
                      <button className="btn btn-sm btn-ghost" onClick={() => nav(`/robots/${r.id}`)}>
                        监控
                      </button>
                      <button className="icon-btn" onClick={() => openEdit(r)} title="编辑">
                        <Pencil size={14} />
                      </button>
                      <button className="icon-btn" onClick={() => toggleStatus(r)} title={r.status === 'online' ? '下线' : '上线'}>
                        {r.status === 'online' ? <WifiOff size={14} /> : <Wifi size={14} />}
                      </button>
                      <button className="icon-btn" onClick={() => setConfirm(r)} title="删除">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!visible.length && (
                <tr className="table-empty">
                  <td colSpan={10}>{loading ? '正在加载…' : '没有符合条件的机器人'}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modal.open}
        title={modal.editing ? `编辑机器人 · ${modal.editing.code}` : '新增机器人'}
        onClose={() => setModal({ open: false, editing: null })}
        footer={
          <>
            <button className="btn" onClick={() => setModal({ open: false, editing: null })}>
              取消
            </button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>机器人编号 *</label>
            <input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="如 AGV-004" />
          </div>
          <div className="field">
            <label>名称 *</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="如 AGV 转运车 04" />
          </div>
          <div className="field">
            <label>机型</label>
            <select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>型号</label>
            <input className="input" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="如 AGV-T500" />
          </div>
          <div className="field">
            <label>安装位置</label>
            <input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="如 一号车间 · A 区" />
          </div>
          <div className="field">
            <label>IP 地址</label>
            <input className="input" value={form.ip} onChange={(e) => setForm({ ...form, ip: e.target.value })} placeholder="如 10.10.21.14" />
          </div>
          <div className="field">
            <label>电量（%）</label>
            <input
              className="input"
              type="number"
              min={0}
              max={100}
              value={form.battery}
              onChange={(e) => setForm({ ...form, battery: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>标签（逗号分隔）</label>
            <input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="转运, 锂电" />
          </div>
          <div className="field span-2">
            <label>备注</label>
            <textarea className="textarea" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="现场信息、负责班组等" />
          </div>
          {!modal.editing && (
            <div className="field span-2">
              <div className="hint">新增后会自动创建一个「主控单元」节点（温度 / 电流 / 状态码），可在监控页继续添加节点。</div>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={!!confirm}
        title="删除机器人"
        width={440}
        onClose={() => setConfirm(null)}
        footer={
          <>
            <button className="btn" onClick={() => setConfirm(null)}>
              取消
            </button>
            <button className="btn btn-danger" onClick={remove}>
              确认删除
            </button>
          </>
        }
      >
        <div style={{ fontSize: 13, lineHeight: 1.8 }}>
          确认删除 <b style={{ color: '#bfe9ff' }}>{confirm?.code}</b>？该机器人的节点、历史读数与告警记录将一并删除，操作不可撤销。
        </div>
      </Modal>
    </div>
  );
}
