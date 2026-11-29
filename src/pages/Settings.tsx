import { useEffect, useState } from 'react';
import { History, KeyRound, RefreshCw, Save, Settings2, ShieldCheck } from 'lucide-react';
import { useToast } from '../components/Toast';
import { api, setToken } from '../lib/api';
import type { AuditLog } from '../types';
import { fmtDateTime, relTime } from '../lib/format';
import { useAuth } from '../lib/auth';

interface SettingsState {
  siteName: string;
  refreshInterval: number;
  simulate: boolean;
  autoResolveMinutes: number;
}

export default function Settings() {
  const [settings, setSettings] = useState<SettingsState>({
    siteName: '机器人在线管理平台',
    refreshInterval: 2000,
    simulate: true,
    autoResolveMinutes: 10,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pwd, setPwd] = useState({ oldPassword: '', newPassword: '', confirm: '' });
  const [changing, setChanging] = useState(false);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const toast = useToast();
  const { user } = useAuth();

  useEffect(() => {
    api
      .get<{ settings: SettingsState }>('/settings')
      .then((r) => setSettings((s) => ({ ...s, ...r.settings })))
      .catch((e) => toast.push(e instanceof Error ? e.message : '加载失败', 'error'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadLogs = () => {
    api
      .get<{ items: AuditLog[] }>('/audit?limit=120')
      .then((r) => setLogs(r.items))
      .catch(() => undefined);
  };

  useEffect(() => {
    loadLogs();
    const t = setInterval(loadLogs, 20000);
    return () => clearInterval(t);
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const r = await api.put<{ settings: SettingsState }>('/settings', settings);
      setSettings((s) => ({ ...s, ...r.settings }));
      if (r.settings.siteName) document.title = `${r.settings.siteName} · 运行监控`;
      toast.push('设置已保存', 'success');
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const changePwd = async () => {
    if (!pwd.oldPassword || !pwd.newPassword) {
      toast.push('请填写原密码与新密码', 'error');
      return;
    }
    if (pwd.newPassword.length < 6) {
      toast.push('新密码至少 6 位', 'error');
      return;
    }
    if (pwd.newPassword !== pwd.confirm) {
      toast.push('两次输入的新密码不一致', 'error');
      return;
    }
    setChanging(true);
    try {
      const r = await api.post<{ token: string }>('/auth/password', {
        oldPassword: pwd.oldPassword,
        newPassword: pwd.newPassword,
      });
      if (r.token) setToken(r.token);
      setPwd({ oldPassword: '', newPassword: '', confirm: '' });
      toast.push('密码已修改，其他会话需重新登录', 'success');
      loadLogs();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '修改失败', 'error');
    } finally {
      setChanging(false);
    }
  };

  return (
    <div className="dash-grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(340px,0.9fr)', marginTop: 0, alignItems: 'start' }}>
      <div className="stack" style={{ gap: 14 }}>
        <div className="panel">
          <div className="panel-head">
            <div className="panel-title">
              平台设置 <span className="panel-sub">影响前端刷新与服务端模拟</span>
            </div>
            <Settings2 size={15} color="#57738f" />
          </div>
          <div className="panel-body stack" style={{ gap: 18 }}>
            <div className="form-grid">
              <div className="field">
                <label>平台名称</label>
                <input
                  className="input"
                  value={settings.siteName}
                  onChange={(e) => setSettings({ ...settings, siteName: e.target.value })}
                  disabled={loading}
                />
              </div>
              <div className="field">
                <label>前端刷新间隔（毫秒）</label>
                <input
                  className="input"
                  type="number"
                  min={1000}
                  step={500}
                  value={settings.refreshInterval}
                  onChange={(e) => setSettings({ ...settings, refreshInterval: Number(e.target.value) })}
                  disabled={loading}
                />
                <div className="hint">建议 2000；仅供前端轮询使用</div>
              </div>
              <div className="field">
                <label>告警自动恢复窗口（分钟）</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  value={settings.autoResolveMinutes}
                  onChange={(e) => setSettings({ ...settings, autoResolveMinutes: Number(e.target.value) })}
                  disabled={loading}
                />
                <div className="hint">指标回到正常范围后自动标记恢复</div>
              </div>
              <div className="field">
                <label>模拟数据引擎</label>
                <div className="row" style={{ height: 36, gap: 10 }}>
                  <button
                    className={`switch ${settings.simulate ? 'on' : ''}`}
                    onClick={() => setSettings({ ...settings, simulate: !settings.simulate })}
                  />
                  <span style={{ fontSize: 12.5, color: settings.simulate ? '#34d399' : '#fbbf24' }}>
                    {settings.simulate ? '运行中（示例机器人持续产生数据）' : '已停止（仅真实 API 数据源更新）'}
                  </span>
                </div>
              </div>
            </div>

            <div className="row">
              <button className="btn btn-primary" onClick={save} disabled={saving}>
                <Save size={15} /> {saving ? '保存中…' : '保存设置'}
              </button>
              <span className="tiny dim">停止模拟后，示例机器人将保持最后状态不再变化。</span>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div className="panel-title">
              修改登录密码 <span className="panel-sub">当前账号 {user?.username}</span>
            </div>
            <KeyRound size={15} color="#57738f" />
          </div>
          <div className="panel-body">
            <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              <div className="field">
                <label>原密码</label>
                <input className="input" type="password" value={pwd.oldPassword} onChange={(e) => setPwd({ ...pwd, oldPassword: e.target.value })} />
              </div>
              <div className="field">
                <label>新密码</label>
                <input className="input" type="password" value={pwd.newPassword} onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })} />
              </div>
              <div className="field">
                <label>确认新密码</label>
                <input className="input" type="password" value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} />
              </div>
            </div>
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn" onClick={changePwd} disabled={changing}>
                <ShieldCheck size={15} /> {changing ? '提交中…' : '更新密码'}
              </button>
              <span className="tiny dim">密码使用 scrypt 加盐摘要存储，不会明文落库。</span>
            </div>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div className="panel-title">
            操作日志 <span className="panel-sub">最近 120 条</span>
          </div>
          <button className="icon-btn" onClick={loadLogs} title="刷新">
            <RefreshCw size={14} />
          </button>
        </div>
        <div className="table-wrap" style={{ maxHeight: 'calc(100vh - 210px)' }}>
          <table className="table">
            <thead>
              <tr>
                <th>时间</th>
                <th>操作人</th>
                <th>动作</th>
                <th>对象</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="mono dim" style={{ fontSize: 11 }}>
                    {fmtDateTime(l.ts).slice(5)}
                  </td>
                  <td style={{ fontSize: 12 }}>{l.actor}</td>
                  <td style={{ fontSize: 12 }}>{l.action}</td>
                  <td className="muted" style={{ fontSize: 11.5, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {l.target || l.detail || '—'}
                  </td>
                </tr>
              ))}
              {!logs.length && (
                <tr className="table-empty">
                  <td colSpan={4}>暂无操作日志</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="panel-body row" style={{ borderTop: '1px solid rgba(76,148,224,.12)', padding: '10px 16px' }}>
          <History size={13} color="#57738f" />
          <span className="tiny dim">最新一条 {logs.length ? relTime(logs[0].ts) : '—'}</span>
        </div>
      </div>
    </div>
  );
}
