import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Cpu, Eye, EyeOff, Lock, Radio, ShieldCheck, Sparkles, User, Workflow, Zap } from 'lucide-react';
import { useAuth } from '../lib/auth';

const FEATURES = [
  { icon: Workflow, title: '节点级状态监控', desc: '底盘 / 关节 / 传感器逐点采集' },
  { icon: Radio, title: '实时告警闭环', desc: '越限判定、确认与处理留痕' },
  { icon: Zap, title: '真实 API 接入', desc: '界面配置数据源，后端代理轮询' },
  { icon: ShieldCheck, title: '权限与审计', desc: '会话鉴权、操作日志可追溯' },
];

export default function Login() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const location = useLocation() as { state?: { from?: string } };
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [online, setOnline] = useState(false);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  if (user) return <Navigate to={location.state?.from || '/'} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('请输入用户名和密码');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(username.trim(), password);
      setOnline(true);
      nav(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(
    now.getSeconds()
  ).padStart(2, '0')}`;

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="orbital" aria-hidden>
          <svg viewBox="0 0 400 400" fill="none">
            <circle cx="200" cy="200" r="188" stroke="rgba(34,211,238,0.16)" strokeDasharray="3 9" />
            <circle cx="200" cy="200" r="140" stroke="rgba(59,130,246,0.18)" strokeDasharray="18 12" />
            <circle cx="200" cy="200" r="92" stroke="rgba(34,211,238,0.24)" />
            <circle cx="200" cy="200" r="34" stroke="rgba(125,233,255,0.55)" />
            <circle cx="200" cy="200" r="6" fill="#22d3ee" />
            <circle cx="340" cy="200" r="4" fill="#7de9ff" />
            <circle cx="95" cy="95" r="3.5" fill="#60a5fa" />
            <circle cx="300" cy="320" r="3" fill="#a78bfa" />
            <circle cx="200" cy="12" r="3" fill="#22d3ee" />
            <path d="M200 200 L340 200 M200 200 L95 95 M200 200 L300 320" stroke="rgba(34,211,238,0.18)" strokeDasharray="4 6" />
          </svg>
        </div>

        <div className="hero-inner">
          <div className="hero-eyebrow">
            <Sparkles size={13} /> ROBOT OPERATIONS PLATFORM · V{__APP_VERSION__}
          </div>
          <h1 className="hero-title">
            机器人在线
            <br />
            <em>管理平台</em>
          </h1>
          <p className="hero-desc">
            面向移动机器人、机械臂、人形与复合机型的集群监控平台。以节点为单位采集运行状态、识别异常趋势、闭环处理告警，
            并支持在界面中接入真实机器人 API 替代模拟数据。
          </p>

          <div className="hero-features">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div className="hero-feature" key={f.title}>
                  <Icon className="hero-feature-icon" size={17} />
                  <div>
                    <b>{f.title}</b>
                    <span>{f.desc}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hero-metrics">
            <div className="hero-metric">
              <b>4</b>
              <span>支持机型</span>
            </div>
            <div className="hero-metric">
              <b>8</b>
              <span>节点类别</span>
            </div>
            <div className="hero-metric">
              <b>7×24</b>
              <span>连续采集</span>
            </div>
          </div>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="row" style={{ gap: 10 }}>
            <div className="brand-mark" style={{ width: 42, height: 42 }}>
              <Cpu size={22} />
            </div>
            <div>
              <h2>欢迎回来</h2>
              <div className="sub">请登录后进入机器人监控控制台</div>
            </div>
          </div>

          <form className="login-form" onSubmit={submit}>
            <div className="field">
              <label>账号</label>
              <div className="login-input">
                <User size={16} />
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="请输入账号"
                  autoComplete="username"
                  autoFocus
                />
              </div>
            </div>

            <div className="field">
              <label>密码</label>
              <div className="login-input">
                <Lock size={16} />
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="请输入密码"
                  autoComplete="current-password"
                />
                <button type="button" className="icon-btn" onClick={() => setShowPwd((v) => !v)} tabIndex={-1}>
                  {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="login-error">
                <AlertCircle size={15} /> {error}
              </div>
            )}

            <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
              {loading ? '正在验证…' : '登录进入控制台'}
              {!loading && <ArrowRight size={16} />}
            </button>
          </form>

          <div className="login-foot">
            <div>
              演示账号 <code>admin</code> 密码 <code>admin123</code>
            </div>
            <div className="row" style={{ gap: 6, color: '#4c6480' }}>
              <span className={`dot ${online ? 'online' : 'warning'}`} />
              平台状态 {online ? '认证通过' : '等待登录'} · {clock}
            </div>
          </div>
        </div>
        <div className="login-copyright">机器人在线管理平台 v{__APP_VERSION__} · 演示环境 · 数据每 2 秒刷新</div>
      </section>
    </div>
  );
}
