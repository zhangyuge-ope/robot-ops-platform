import { useEffect, useState } from 'react';
import {
  Activity,
  CircleAlert,
  Pencil,
  Play,
  PlugZap,
  Plus,
  Trash2,
  Waves,
  Zap,
} from 'lucide-react';
import Modal from '../components/Modal';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import type { DataSource } from '../types';
import { fmtDateTime, relTime } from '../lib/format';

const DEFAULT_MAPPING = {
  robotsPath: 'robots',
  codePath: 'code',
  namePath: 'name',
  statusPath: 'status',
  batteryPath: 'battery',
  locationPath: 'location',
  nodesPath: 'nodes',
  nodeKeyPath: 'key',
  nodeNamePath: 'name',
  nodeStatusPath: 'status',
  nodeMetricsPath: 'metrics',
  statusMap: {
    online: 'online',
    running: 'online',
    idle: 'online',
    working: 'online',
    offline: 'offline',
    stop: 'offline',
    stopped: 'offline',
    maintenance: 'maintenance',
    charging: 'online',
    fault: 'alarm',
    error: 'alarm',
  },
};

const SAMPLE = `{
  "robots": [
    {
      "code": "AGV-001",
      "name": "转运车 01",
      "status": "online",
      "battery": 82,
      "location": "一号车间",
      "nodes": [
        {
          "key": "chassis",
          "name": "底盘",
          "status": "ok",
          "metrics": { "speed": 1.2, "temp": 41.5 }
        }
      ]
    }
  ]
}`;

interface Form {
  name: string;
  url: string;
  method: string;
  auth_type: 'none' | 'bearer' | 'header';
  header_name: string;
  token: string;
  poll_interval: number;
  enabled: boolean;
  auto_create: boolean;
  mapping: string;
}

const EMPTY: Form = {
  name: '',
  url: '',
  method: 'GET',
  auth_type: 'none',
  header_name: 'X-API-Key',
  token: '',
  poll_interval: 60,
  enabled: true,
  auto_create: true,
  mapping: JSON.stringify(DEFAULT_MAPPING, null, 2),
};

interface TestResult {
  ok: boolean;
  ms?: number;
  status?: number;
  error?: string;
  preview?: string;
  parsed?: { robots: number; codes: string[]; nodes: number; error?: string };
}

export default function DataSources() {
  const [items, setItems] = useState<DataSource[]>([]);
  const [modal, setModal] = useState<{ open: boolean; editing: DataSource | null }>({ open: false, editing: null });
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [showSample, setShowSample] = useState(false);
  const [confirm, setConfirm] = useState<DataSource | null>(null);
  const toast = useToast();

  const load = async () => {
    try {
      const r = await api.get<{ items: DataSource[] }>('/datasources');
      setItems(r.items);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '加载失败', 'error');
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, []);

  const openCreate = () => {
    setForm(EMPTY);
    setModal({ open: true, editing: null });
  };

  const openEdit = (s: DataSource) => {
    setForm({
      name: s.name,
      url: s.url,
      method: s.method,
      auth_type: s.auth_type,
      header_name: s.header_name,
      token: '',
      poll_interval: s.poll_interval,
      enabled: s.enabled,
      auto_create: s.auto_create,
      mapping: s.mapping,
    });
    setModal({ open: true, editing: s });
  };

  const payload = () => {
    const p: Record<string, unknown> = { ...form, poll_interval: Number(form.poll_interval) };
    if (modal.editing && !form.token) delete p.token;
    return p;
  };

  const save = async () => {
    if (!form.name.trim() || !form.url.trim()) {
      toast.push('名称与接口地址必填', 'error');
      return;
    }
    try {
      JSON.parse(form.mapping);
    } catch {
      toast.push('字段映射不是合法 JSON', 'error');
      return;
    }
    setSaving(true);
    try {
      if (modal.editing) {
        await api.put(`/datasources/${modal.editing.id}`, payload());
        toast.push('数据源已更新', 'success');
      } else {
        await api.post('/datasources', payload());
        toast.push('数据源已创建，启用后将按间隔自动拉取', 'success');
      }
      setModal({ open: false, editing: null });
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const test = async (s?: DataSource) => {
    setTesting(true);
    setTestResult(null);
    setTestOpen(true);
    try {
      if (s) {
        // 已保存的数据源：直接用服务端保存的配置与密钥测试
        const r = await api.post<TestResult>(`/datasources/${s.id}/test`);
        setTestResult(r);
      } else {
        const body = {
          url: form.url,
          method: form.method,
          auth_type: form.auth_type,
          header_name: form.header_name,
          token: form.token,
          mapping: form.mapping,
          reuseId: modal.editing?.id,
        };
        const r = await api.post<TestResult>('/datasources/test', body);
        setTestResult(r);
      }
    } catch (e) {
      setTestResult({ ok: false, error: e instanceof Error ? e.message : '测试失败' });
    } finally {
      setTesting(false);
    }
  };

  const pollNow = async (s: DataSource) => {
    try {
      const r = await api.post<{ ok: boolean; error?: string; robots?: number; nodes?: number }>(`/datasources/${s.id}/poll`);
      if (r.ok) toast.push(`拉取成功：机器人 ${r.robots} 台，节点 ${r.nodes} 个`, 'success');
      else toast.push(r.error || '拉取失败', 'error');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '拉取失败', 'error');
    }
  };

  const toggle = async (s: DataSource) => {
    try {
      await api.put(`/datasources/${s.id}`, { enabled: !s.enabled });
      toast.push(s.enabled ? '已停用自动拉取' : '已启用自动拉取', 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '操作失败', 'error');
    }
  };

  const remove = async () => {
    if (!confirm) return;
    try {
      await api.del(`/datasources/${confirm.id}`);
      toast.push('数据源已删除', 'success');
      setConfirm(null);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '删除失败', 'error');
    }
  };

  return (
    <div>
      <div className="panel">
        <div className="panel-head">
          <div className="panel-title">
            真实机器人 API 接入 <span className="panel-sub">后端代理轮询 · 字段映射 · 自动建模</span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-sm" onClick={() => setShowSample((v) => !v)}>
              <Waves size={13} /> {showSample ? '收起接口格式' : '查看接口格式'}
            </button>
            <button className="btn btn-primary" onClick={openCreate}>
              <Plus size={15} /> 新增数据源
            </button>
          </div>
        </div>
        <div className="panel-body">
          <div className="row wrap" style={{ gap: 22, fontSize: 12.5, color: '#9fb6d2' }}>
            <span className="row" style={{ gap: 6 }}>
              <b className="mono" style={{ color: '#22d3ee' }}>01</b> 填写机器人服务商提供的 JSON 接口地址与鉴权方式
            </span>
            <span className="row" style={{ gap: 6 }}>
              <b className="mono" style={{ color: '#22d3ee' }}>02</b> 用字段映射把返回结构对到平台字段，先「测试连接」验证
            </span>
            <span className="row" style={{ gap: 6 }}>
              <b className="mono" style={{ color: '#22d3ee' }}>03</b> 启用后按轮询间隔拉取，节点状态与告警自动更新
            </span>
          </div>
          {showSample && (
            <div style={{ marginTop: 14 }}>
              <div className="tiny dim" style={{ marginBottom: 6 }}>
                平台识别的标准返回格式（字段名不一致时无需改接口，改映射即可）：
              </div>
              <pre className="code">{SAMPLE}</pre>
            </div>
          )}
        </div>
      </div>

      <div className="ds-grid" style={{ marginTop: 14 }}>
        {items.map((s) => (
          <div className="panel ds-card" key={s.id}>
            <div className="between">
              <div className="row" style={{ gap: 8 }}>
                <div className="detail-avatar" style={{ width: 34, height: 34, borderRadius: 9 }}>
                  <Zap size={16} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{s.name}</div>
                  <div className="tiny dim">{s.method} · 每 {s.poll_interval}s</div>
                </div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <span className={`badge ${s.last_status === 'ok' ? 'green' : s.last_status === 'error' ? 'red' : ''}`}>
                  {s.last_status === 'ok' ? '连接正常' : s.last_status === 'error' ? '拉取失败' : '未拉取'}
                </span>
                <button className={`switch ${s.enabled ? 'on' : ''}`} onClick={() => toggle(s)} title={s.enabled ? '停用' : '启用'} />
              </div>
            </div>

            <div className="ds-url">{s.url}</div>

            {s.last_error && (
              <div className="row" style={{ gap: 7, color: '#fb7185', fontSize: 11.5, alignItems: 'flex-start' }}>
                <CircleAlert size={13} style={{ marginTop: 2, flex: 'none' }} />
                <span>{s.last_error}</span>
              </div>
            )}

            <dl className="kv" style={{ margin: 0 }}>
              <dt>鉴权方式</dt>
              <dd>{s.auth_type === 'none' ? '无' : s.auth_type === 'bearer' ? 'Bearer Token' : `请求头 ${s.header_name}`}</dd>
              <dt>自动建模</dt>
              <dd>{s.auto_create ? '开启（新机器人自动创建）' : '关闭（只更新已存在）'}</dd>
              <dt>最近拉取</dt>
              <dd>
                {s.last_poll_at ? `${fmtDateTime(s.last_poll_at)}（${relTime(s.last_poll_at)}）` : '尚未拉取'}
              </dd>
              <dt>机器人数量</dt>
              <dd>{s.robot_count} 台</dd>
            </dl>

            <div className="row" style={{ gap: 6, marginTop: 'auto' }}>
              <button className="btn btn-sm" onClick={() => test(s)}>
                <Activity size={13} /> 测试
              </button>
              <button className="btn btn-sm" onClick={() => pollNow(s)}>
                <Play size={13} /> 立即拉取
              </button>
              <div className="grow" />
              <button className="icon-btn" onClick={() => openEdit(s)} title="编辑">
                <Pencil size={14} />
              </button>
              <button className="icon-btn" onClick={() => setConfirm(s)} title="删除">
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}

        {!items.length && (
          <div className="panel" style={{ gridColumn: '1/-1' }}>
            <div className="alarm-empty" style={{ padding: '52px 24px' }}>
              <div className="alarm-empty-ring" style={{ color: '#22d3ee', borderColor: 'rgba(34,211,238,.3)', background: 'radial-gradient(circle, rgba(34,211,238,.16), rgba(34,211,238,.02) 70%)' }}>
                <PlugZap size={22} />
              </div>
              <div style={{ fontSize: 14, color: '#cfe1f5', marginTop: 14 }}>还没有接入真实机器人</div>
              <div className="tiny dim" style={{ marginTop: 6, maxWidth: 420, textAlign: 'center', lineHeight: 1.9 }}>
                当前展示的是后端模拟引擎生成的示例数据。填写机器人厂商的 HTTP 接口地址、鉴权方式与字段映射后，
                平台会按设定间隔拉取真实状态替换模拟值。
              </div>
              <div className="row" style={{ marginTop: 18 }}>
                <button className="btn btn-primary btn-sm" onClick={openCreate}>
                  <Plus size={14} /> 添加第一个数据源
                </button>
                <button className="btn btn-sm" onClick={() => setShowSample(true)}>
                  <Waves size={14} /> 查看接口格式
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <Modal
        open={modal.open}
        title={modal.editing ? `编辑数据源 · ${modal.editing.name}` : '新增数据源'}
        width={700}
        onClose={() => setModal({ open: false, editing: null })}
        footer={
          <>
            <button className="btn" onClick={() => test()} disabled={!form.url}>
              <Activity size={14} /> 测试连接
            </button>
            <div className="grow" />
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
            <label>数据源名称 *</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="如 厂商机器人开放平台" />
          </div>
          <div className="field">
            <label>请求方法</label>
            <select className="select" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
              <option value="GET">GET</option>
              <option value="POST">POST</option>
            </select>
          </div>
          <div className="field span-2">
            <label>接口地址 *</label>
            <input className="input mono" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://api.example.com/v1/robots/status" />
            <div className="hint">由后端服务器发起请求（可跨域），密钥不会下发到浏览器。</div>
          </div>
          <div className="field">
            <label>鉴权方式</label>
            <select
              className="select"
              value={form.auth_type}
              onChange={(e) => setForm({ ...form, auth_type: e.target.value as Form['auth_type'] })}
            >
              <option value="none">无需鉴权</option>
              <option value="bearer">Bearer Token</option>
              <option value="header">自定义请求头</option>
            </select>
          </div>
          {form.auth_type === 'header' && (
            <div className="field">
              <label>请求头名称</label>
              <input className="input mono" value={form.header_name} onChange={(e) => setForm({ ...form, header_name: e.target.value })} />
            </div>
          )}
          <div className="field">
            <label>{modal.editing ? '更新密钥（留空保持不变）' : '密钥 / Token'}</label>
            <input
              className="input mono"
              type="password"
              value={form.token}
              onChange={(e) => setForm({ ...form, token: e.target.value })}
              placeholder={modal.editing ? '••••••••（不修改请留空）' : '粘贴 Token'}
            />
          </div>
          <div className="field">
            <label>轮询间隔（秒）</label>
            <input
              className="input"
              type="number"
              min={5}
              value={form.poll_interval}
              onChange={(e) => setForm({ ...form, poll_interval: Number(e.target.value) })}
            />
          </div>
          <div className="field span-2">
            <div className="row wrap" style={{ gap: 24 }}>
              <label className="row" style={{ gap: 9, cursor: 'pointer' }}>
                <button type="button" className={`switch ${form.enabled ? 'on' : ''}`} onClick={() => setForm({ ...form, enabled: !form.enabled })} />
                <span style={{ fontSize: 12.5 }}>启用自动拉取</span>
              </label>
              <label className="row" style={{ gap: 9, cursor: 'pointer' }}>
                <button
                  type="button"
                  className={`switch ${form.auto_create ? 'on' : ''}`}
                  onClick={() => setForm({ ...form, auto_create: !form.auto_create })}
                />
                <span style={{ fontSize: 12.5 }}>未知机器人自动创建</span>
              </label>
            </div>
          </div>
          <div className="field span-2">
            <div className="between">
              <label>字段映射（JSON）</label>
              <button className="btn btn-sm btn-ghost" onClick={() => setForm({ ...form, mapping: JSON.stringify(DEFAULT_MAPPING, null, 2) })}>
                恢复默认映射
              </button>
            </div>
            <textarea className="textarea mono" rows={12} value={form.mapping} onChange={(e) => setForm({ ...form, mapping: e.target.value })} />
            <div className="hint">路径用点号表示层级，如 <code>data.list</code>；statusMap 把厂商状态码映射为 online / offline / maintenance / alarm。</div>
          </div>
        </div>
      </Modal>

      <Modal open={testOpen} title="连接测试结果" width={640} onClose={() => setTestOpen(false)} footer={<button className="btn" onClick={() => setTestOpen(false)}>关闭</button>}>
        {testing && <div className="empty">正在请求接口…</div>}
        {!testing && testResult && (
          <div className="stack" style={{ gap: 12 }}>
            <div className="row" style={{ gap: 10 }}>
              <span className={`badge ${testResult.ok ? 'green' : 'red'}`}>{testResult.ok ? `HTTP ${testResult.status}` : '请求失败'}</span>
              {testResult.ms != null && <span className="tiny dim">耗时 {testResult.ms} ms</span>}
            </div>
            {testResult.error && <div style={{ color: '#fb7185', fontSize: 12.5 }}>{testResult.error}</div>}
            {testResult.parsed?.error && <div style={{ color: '#fbbf24', fontSize: 12.5 }}>格式解析：{testResult.parsed.error}</div>}
            {testResult.parsed && !testResult.parsed.error && (
              <div style={{ fontSize: 12.5, color: '#9fb6d2' }}>
                解析到 <b style={{ color: '#34d399' }}>{testResult.parsed.robots}</b> 台机器人、
                <b style={{ color: '#34d399' }}> {testResult.parsed.nodes}</b> 个节点
                {testResult.parsed.codes?.length > 0 && (
                  <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                    {testResult.parsed.codes.map((c) => (
                      <span className="tag mono" key={c}>
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            {testResult.preview && (
              <>
                <div className="tiny dim">返回内容预览（前 3000 字符）</div>
                <pre className="code">{testResult.preview}</pre>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={!!confirm}
        title="删除数据源"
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
          确认删除数据源 <b style={{ color: '#bfe9ff' }}>{confirm?.name}</b>？已接入的机器人及其节点数据会保留，但不再更新。
        </div>
      </Modal>
    </div>
  );
}
