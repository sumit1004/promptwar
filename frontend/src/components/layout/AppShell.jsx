import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bot,
  CheckCircle2,
  Database,
  LayoutDashboard,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { api } from '../../services/api.js';
import { useAuth } from '../../hooks/useAuth.jsx';

const NAV_ITEMS = [
  { to: '/app', label: 'Command Center', icon: LayoutDashboard, end: true },
  { to: '/app/agent', label: 'Agent Console', icon: Bot },
  { to: '/app/approvals', label: 'Approvals', icon: CheckCircle2 },
  { to: '/app/tournaments', label: 'Tournaments', icon: Trophy },
  { to: '/app/activity', label: 'Activity Log', icon: Activity },
];

export default function AppShell() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [health, setHealth] = useState({ status: 'checking', database: 'checking' });
  const [resetting, setResetting] = useState(false);

  const checkHealth = async () => {
    try {
      const data = await api.get('/api/health');
      setHealth({
        status: data.status || 'healthy',
        database: data.database || 'connected',
      });
    } catch {
      setHealth({ status: 'degraded', database: 'disconnected' });
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      await api.post('/api/demo/reset');
      // Truncating tables clears active sessions, so refresh auth state cleanly
      await refreshUser();
      navigate('/login', { replace: true });
    } catch (err) {
      alert(err.message || 'Failed to reset demo data');
    } finally {
      setResetting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const isHealthy = health.status === 'healthy' && health.database === 'connected';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div>
          <div className="sidebar-logo">
            <div className="auth-brand-icon" style={{ width: 34, height: 34 }}>
              <ShieldCheck size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>OpsPulse</div>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Studio v1</div>
            </div>
          </div>

          <nav className="sidebar-nav">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 'var(--space-4)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-3)',
          }}
        >
          <div>
            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>{user?.name}</div>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
              {user?.orgRole} · {user?.email}
            </div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={handleLogout} style={{ justifyContent: 'flex-start' }}>
            <LogOut size={15} />
            Sign Out
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
              {user?.orgName || 'Workspace'}
            </span>
            <span className="badge badge-neutral">{user?.orgPlan || 'PRO'}</span>
          </div>

          <div className="topbar-right">
            <span className={`badge ${isHealthy ? 'badge-success' : 'badge-danger'}`}>
              <Database size={12} />
              API: {health.status} · DB: {health.database}
            </span>

            <button
              className="btn btn-secondary btn-sm"
              onClick={handleResetDemo}
              disabled={resetting}
              title="Truncate all tables and re-seed demo tournament data"
            >
              <RotateCcw size={14} />
              {resetting ? 'Resetting...' : 'Reset Demo Data'}
            </button>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
