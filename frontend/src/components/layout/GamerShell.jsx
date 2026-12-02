import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  Calendar,
  Compass,
  FileText,
  Gamepad2,
  Home,
  LogOut,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.jsx';

const GAMER_NAV = [
  { to: '/gamer', label: 'Gamer Home', icon: Home, end: true },
  { to: '/gamer/discover', label: 'Discover Tournaments', icon: Compass },
  { to: '/gamer/registrations', label: 'My Registrations', icon: FileText },
  { to: '/gamer/team', label: 'My Team', icon: Users },
  { to: '/gamer/matches', label: 'Match Center', icon: Calendar },
  { to: '/gamer/results', label: 'Results & Standings', icon: Trophy },
  { to: '/gamer/notifications', label: 'Notifications', icon: Bell },
  { to: '/gamer/profile', label: 'Gamer Profile', icon: User },
];

export default function GamerShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/gamer/login', { replace: true });
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div>
          <div className="sidebar-logo">
            <div className="auth-brand-icon" style={{ width: 34, height: 34, color: 'var(--status-info)' }}>
              <Gamepad2 size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>EvoQ</div>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Player Hub</div>
            </div>
          </div>

          <nav className="sidebar-nav">
            {GAMER_NAV.map((item) => {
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

        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div>
            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>@{user?.gamerUsername || user?.name}</div>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>{user?.email}</div>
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
            <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>EvoQ Esports Platform</span>
            <span className="badge badge-info">GAMER</span>
          </div>
          <div className="topbar-right">
            <span className="badge badge-neutral">@{user?.gamerUsername || 'Player'}</span>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
