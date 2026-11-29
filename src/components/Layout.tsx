import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BellRing,
  Bot,
  ChevronRight,
  Cpu,
  FileText,
  LayoutDashboard,
  LineChart,
  LogOut,
  PlugZap,
  Settings,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtTime } from '../lib/format';

const NAV = [
  { group: '监控中心', items: [{ to: '/', label: '运行总览', icon: LayoutDashboard, end: true }] },
  { group: '资产管理', items: [
    { to: '/robots', label: '机器人管理', icon: Bot },
    { to: '/datasources', label: '数据接入', icon: PlugZap },
  ] },
  { group: '数据分析', items: [
    { to: '/alarms', label: '告警中心', icon: BellRing, badge: true },
    { to: '/history', label: '历史曲线', icon: LineChart },
    { to: '/reports', label: '运行报表', icon: FileText },
  ] },
  { group: '系统', items: [
    { to: '/users', label: '账号管理', icon: Users, adminOnly: true },
    { to: '/settings', label: '系统设置', icon: Settings },
  ] },
];

function pageMeta(pathname: string): { title: string; sub: string } {
  if (pathname === '/') return { title: '运行总览', sub: 'Operations Overview' };
  if (pathname.startsWith('/robots/')) return { title: '单机节点监控', sub: 'Robot Node Monitor' };
  if (pathname.startsWith('/robots')) return { title: '机器人管理', sub: 'Robot Fleet' };
  if (pathname.startsWith('/alarms')) return { title: '告警中心', sub: 'Alarm Center' };
  if (pathname.startsWith('/datasources')) return { title: '数据接入', sub: 'API Data Sources' };
  if (pathname.startsWith('/history')) return { title: '历史曲线', sub: 'History & Trends' };
  if (pathname.startsWith('/reports')) return { title: '运行报表', sub: 'Reports' };
  if (pathname.startsWith('/settings')) return { title: '系统设置', sub: 'Settings & Audit' };
  if (pathname.startsWith('/users')) return { title: '账号管理', sub: 'Accounts & Roles' };
  return { title: '机器人在线管理平台', sub: '' };
}

export default function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const meta = pageMeta(location.pathname);
  const [clock, setClock] = useState(Date.now());
  const [alarmCount, setAlarmCount] = useState(0);
  const [siteName, setSiteName] = useState('机器人在线管理平台');
  const [simulate, setSimulate] = useState(true);
  const [onlineCount, setOnlineCount] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [alarms, settings] = await Promise.all([
          api.get<{ stats: { active: number } }>('/alarms?limit=1&days=1'),
          api.get<{ settings: Record<string, unknown> }>('/settings'),
        ]);
        if (!alive) return;
        setAlarmCount(alarms.stats.active);
        if (typeof settings.settings.siteName === 'string') {
          setSiteName(settings.settings.siteName);
          document.title = `${settings.settings.siteName} · 运行监控`;
        }
        if (typeof settings.settings.simulate === 'boolean') setSimulate(settings.settings.simulate);
      } catch {
        /* 静默失败，不打断界面 */
      }
    };
    load();
    const t = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    api
      .get<{ stats: { online: number } }>('/overview')
      .then((r) => alive && setOnlineCount(r.stats.online))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [location.pathname]);

  const doLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Cpu size={21} />
          </div>
          <div className="brand-text">
            <div className="brand-title">{siteName}</div>
            <div className="brand-sub">Robot Ops Center</div>
          </div>
        </div>

        <nav className="nav">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="nav-group">{g.group}</div>
              {g.items
                .filter((item) => !('adminOnly' in item) || !item.adminOnly || user?.role === 'admin')
                .map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={'end' in item ? (item as { end?: boolean }).end : false}
                    className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                    {'badge' in item && alarmCount > 0 && <span className="nav-badge">{alarmCount > 99 ? '99+' : alarmCount}</span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="sys-state">
            <span className={`dot ${simulate ? 'online' : 'warning'}`} />
            <span>{simulate ? '模拟数据运行中' : '已接入真实数据源'}</span>
          </div>
          <div className="user-chip" onClick={doLogout} title="退出登录">
            <div className="avatar">{(user?.displayName || user?.username || 'A').slice(0, 1)}</div>
            <div className="grow u-text">
              <div style={{ fontSize: 12.5, color: '#d7e8fa' }}>{user?.displayName || user?.username}</div>
              <div style={{ fontSize: 10.5, color: '#4c6480' }}>
                {user?.role === 'admin' ? '系统管理员' : user?.role === 'viewer' ? '只读观察员' : '运维人员'}
              </div>
            </div>
            <LogOut size={15} color="#57738f" />
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div>
            <div className="topbar-title">{meta.title}</div>
            <div className="topbar-crumb">{meta.sub}</div>
          </div>
          <div className="grow" />
          <div className={`live-pill ${simulate ? '' : 'paused'}`}>
            <i className="pulse" />
            {simulate ? '实时刷新' : '真实数据'}
          </div>
          <div className="row" style={{ gap: 6, color: '#7e9ac0', fontSize: 12 }}>
            <Activity size={14} />
            <span className="mono">{onlineCount} 台在线</span>
          </div>
          <div className="clock">{fmtTime(clock)}</div>
          <div className="row" style={{ gap: 4 }}>
            <span className="topbar-crumb">机器人</span>
            <ChevronRight size={13} color="#4c6480" />
            <span style={{ fontSize: 12, color: '#bfe9ff' }}>{meta.title}</span>
          </div>
        </header>
        <main className="content">
          <div className="page-enter">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
