import { useEffect, useState } from 'react';
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2, UserPlus, Users as UsersIcon } from 'lucide-react';
import Modal from '../components/Modal';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import type { UserItem, UserListResponse } from '../types';
import { fmtDateTime } from '../lib/format';
import { useAuth } from '../lib/auth';

const ROLE_DESC: Record<string, string> = {
  admin: '可管理账号、平台设置与全部业务数据',
  operator: '可处理告警、维护机器人与数据源，不能管理账号',
  viewer: '只能查看数据，不能执行任何写操作',
};

interface CreateForm {
  username: string;
  displayName: string;
  password: string;
  role: string;
}

const EMPTY: CreateForm = { username: '', displayName: '', password: '', role: 'operator' };

export default function Users() {
  const [data, setData] = useState<UserListResponse | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<CreateForm>(EMPTY);
  const [editing, setEditing] = useState<UserItem | null>(null);
  const [editForm, setEditForm] = useState({ displayName: '', role: 'operator' });
  const [resetting, setResetting] = useState<UserItem | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<UserItem | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const { user } = useAuth();

  const load = async () => {
    try {
      const r = await api.get<UserListResponse>('/users');
      setData(r);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '加载失败', 'error');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const create = async () => {
    if (!form.username.trim() || !form.password) {
      toast.push('请填写账号与初始密码', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.post('/users', form);
      toast.push(`账号 ${form.username} 已创建`, 'success');
      setCreateOpen(false);
      setForm(EMPTY);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '创建失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await api.put(`/users/${editing.id}`, editForm);
      toast.push('账号信息已更新', 'success');
      setEditing(null);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const resetPassword = async () => {
    if (!resetting) return;
    if (newPassword.length < 6) {
      toast.push('新密码至少 6 位', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/users/${resetting.id}/password`, { password: newPassword });
      toast.push(`已重置 ${resetting.username} 的密码`, 'success');
      setResetting(null);
      setNewPassword('');
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '重置失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirmDelete) return;
    try {
      await api.del(`/users/${confirmDelete.id}`);
      toast.push(`账号 ${confirmDelete.username} 已删除`, 'success');
      setConfirmDelete(null);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : '删除失败', 'error');
    }
  };

  const roleBadge = (role: string) =>
    role === 'admin' ? 'cyan' : role === 'operator' ? 'green' : 'purple';

  return (
    <div>
      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
        {[
          { role: 'admin', label: '管理员', count: data?.items.filter((u) => u.role === 'admin').length ?? 0 },
          { role: 'operator', label: '运维人员', count: data?.items.filter((u) => u.role === 'operator').length ?? 0 },
          { role: 'viewer', label: '只读观察员', count: data?.items.filter((u) => u.role === 'viewer').length ?? 0 },
        ].map((r) => (
          <div className="stat-card" key={r.role} style={{ ['--accent' as string]: 'rgba(34,211,238,0.2)' }}>
            <div className="stat-label">
              <ShieldCheck size={14} /> {r.label}
            </div>
            <div className="stat-value">
              {r.count}
              <small>个账号</small>
            </div>
            <div className="stat-foot">{ROLE_DESC[r.role]}</div>
          </div>
        ))}
      </div>

      <div className="panel" style={{ marginTop: 14 }}>
        <div className="panel-head">
          <div className="panel-title">
            账号列表 <span className="panel-sub">登录账号由管理员在此创建，登录页不开放注册</span>
          </div>
          <button className="btn btn-primary" onClick={() => { setForm(EMPTY); setCreateOpen(true); }}>
            <UserPlus size={15} /> 新建账号
          </button>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>账号</th>
                <th>姓名</th>
                <th>角色</th>
                <th>创建时间</th>
                <th style={{ textAlign: 'right' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items || []).map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="row" style={{ gap: 10 }}>
                      <div className="avatar" style={{ width: 28, height: 28, fontSize: 11 }}>
                        {(u.displayName || u.username).slice(0, 1)}
                      </div>
                      <span className="mono" style={{ color: '#bfe9ff', fontSize: 12.5 }}>
                        {u.username}
                      </span>
                      {u.username === user?.username && (
                        <span className="badge" style={{ height: 18, fontSize: 10 }}>
                          当前账号
                        </span>
                      )}
                    </div>
                  </td>
                  <td>{u.displayName}</td>
                  <td>
                    <span className={`badge ${roleBadge(u.role)}`}>{u.roleLabel}</span>
                  </td>
                  <td className="mono dim" style={{ fontSize: 11.5 }}>
                    {fmtDateTime(u.createdAt)}
                  </td>
                  <td>
                    <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() => {
                          setEditing(u);
                          setEditForm({ displayName: u.displayName, role: u.role });
                        }}
                      >
                        <Pencil size={13} /> 编辑
                      </button>
                      <button className="btn btn-sm btn-ghost" onClick={() => { setResetting(u); setNewPassword(''); }}>
                        <KeyRound size={13} /> 重置密码
                      </button>
                      <button
                        className="icon-btn"
                        title="删除账号"
                        onClick={() => setConfirmDelete(u)}
                        disabled={u.username === user?.username}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!data && (
                <tr className="table-empty">
                  <td colSpan={5}>正在加载…</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 14 }}>
        <div className="panel-body row" style={{ gap: 10, fontSize: 12.5, color: '#9fb6d2' }}>
          <UsersIcon size={15} color="#57738f" />
          <span>
            角色权限：管理员可管理账号与平台设置；运维人员可处理告警、维护机器人与数据源；只读观察员只能查询，写操作会被服务端拒绝。
          </span>
        </div>
      </div>

      <Modal
        open={createOpen}
        title="新建账号"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <button className="btn" onClick={() => setCreateOpen(false)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={create} disabled={saving}>
              {saving ? '创建中…' : '创建账号'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>登录账号 *</label>
            <input
              className="input mono"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              placeholder="如 zhang.san"
            />
            <div className="hint">3~32 位字母、数字、下划线、点或短横线，创建后不可修改</div>
          </div>
          <div className="field">
            <label>姓名</label>
            <input className="input" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} placeholder="如 张三" />
          </div>
          <div className="field">
            <label>初始密码 *</label>
            <input
              className="input"
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="至少 6 位"
            />
          </div>
          <div className="field">
            <label>角色</label>
            <select className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {(data?.roles || []).map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field span-2">
            <div className="hint">{ROLE_DESC[form.role]}</div>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!editing}
        title={`编辑账号 · ${editing?.username || ''}`}
        width={520}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button className="btn" onClick={() => setEditing(null)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={saveEdit} disabled={saving}>
              保存
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>姓名</label>
            <input className="input" value={editForm.displayName} onChange={(e) => setEditForm({ ...editForm, displayName: e.target.value })} />
          </div>
          <div className="field">
            <label>角色</label>
            <select className="select" value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}>
              {(data?.roles || []).map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field span-2">
            <div className="hint">{ROLE_DESC[editForm.role]}</div>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!resetting}
        title={`重置密码 · ${resetting?.username || ''}`}
        width={460}
        onClose={() => setResetting(null)}
        footer={
          <>
            <button className="btn" onClick={() => setResetting(null)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={resetPassword} disabled={saving}>
              确认重置
            </button>
          </>
        }
      >
        <div className="field">
          <label>新密码</label>
          <input
            className="input"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="至少 6 位"
          />
          <div className="hint">重置后请把新密码告知使用者，对方可在「系统设置」中自行修改。</div>
        </div>
      </Modal>

      <Modal
        open={!!confirmDelete}
        title="删除账号"
        width={440}
        onClose={() => setConfirmDelete(null)}
        footer={
          <>
            <button className="btn" onClick={() => setConfirmDelete(null)}>
              取消
            </button>
            <button className="btn btn-danger" onClick={remove}>
              确认删除
            </button>
          </>
        }
      >
        <div style={{ fontSize: 13, lineHeight: 1.8 }}>
          确认删除账号 <b style={{ color: '#bfe9ff' }}>{confirmDelete?.username}</b>？该账号会立即失效，已登录的会话将在下一次请求时被拒绝。
        </div>
      </Modal>
    </div>
  );
}
