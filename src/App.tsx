import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import { useAuth } from './lib/auth';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Robots from './pages/Robots';
import RobotDetail from './pages/RobotDetail';
import Alarms from './pages/Alarms';
import DataSources from './pages/DataSources';
import History from './pages/History';
import Reports from './pages/Reports';
import Settings from './pages/Settings';
import Users from './pages/Users';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  const location = useLocation();

  if (!ready) {
    return (
      <div style={{ height: '100vh', display: 'grid', placeItems: 'center', color: '#7e9ac0', fontSize: 13 }}>
        <div className="stack" style={{ alignItems: 'center' }}>
          <div className="brand-mark" style={{ width: 52, height: 52 }}>
            <span className="pulse" style={{ color: '#22d3ee' }} />
          </div>
          <span style={{ letterSpacing: '0.2em' }}>正在验证会话…</span>
        </div>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<Dashboard />} />
        <Route path="/robots" element={<Robots />} />
        <Route path="/robots/:id" element={<RobotDetail />} />
        <Route path="/alarms" element={<Alarms />} />
        <Route path="/datasources" element={<DataSources />} />
        <Route path="/history" element={<History />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/users" element={<Users />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
