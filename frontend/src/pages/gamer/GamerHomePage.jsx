import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Calendar, Compass, Trophy, Users } from 'lucide-react';
import { api } from '../../services/api.js';

export default function GamerHomePage() {
  const [home, setHome] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/api/gamer/home')
      .then((data) => setHome(data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="card">Loading Gamer Home...</div>;
  }

  const stats = home?.stats || {};

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <div>
          <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Gamer Home</h1>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
            Upcoming tournaments, active squads, match schedules &amp; career achievements
          </p>
        </div>
        <Link to="/gamer/discover" className="btn btn-primary btn-sm">
          <Compass size={14} />
          Browse Tournaments
        </Link>
      </div>

      <div className="grid-kpi" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="card">
          <div className="kpi-label"><Users size={13} /> Active Registrations</div>
          <div className="kpi-value">{stats.activeRegistrations ?? 0}</div>
        </div>
        <div className="card">
          <div className="kpi-label"><Calendar size={13} /> Upcoming Matches</div>
          <div className="kpi-value">{stats.upcomingMatchesCount ?? 0}</div>
        </div>
        <div className="card">
          <div className="kpi-label"><Bell size={13} /> Unread Alerts</div>
          <div className="kpi-value">{home?.unreadNotifications ?? 0}</div>
        </div>
        <div className="card">
          <div className="kpi-label"><Trophy size={13} /> Achievements</div>
          <div className="kpi-value">{stats.achievementsCount ?? 0}</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Upcoming Tournaments</h2>
            <Link to="/gamer/discover" className="btn btn-ghost btn-sm">View All</Link>
          </div>
          {(home?.upcomingTournaments || []).length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>No open tournaments right now.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {home.upcomingTournaments.slice(0, 5).map((t) => (
                <div key={t.id} style={{ padding: 'var(--space-3)', backgroundColor: 'var(--bg-elevated)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{t.name}</div>
                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                      {t.game_title} · {Number(t.entry_fee || 0) > 0 ? `${t.currency} ${t.entry_fee}` : 'FREE'}
                    </div>
                  </div>
                  <Link to={`/t/${t.slug}`} className="btn btn-secondary btn-sm">Details</Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Recent Notifications</h2>
            <Link to="/gamer/notifications" className="btn btn-ghost btn-sm">Inbox</Link>
          </div>
          {(home?.notifications || []).length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>No notifications yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {home.notifications.slice(0, 5).map((n) => (
                <div key={n.id} style={{ padding: 'var(--space-3)', backgroundColor: 'var(--bg-elevated)', borderRadius: 'var(--radius-md)' }}>
                  <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{n.title}</div>
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>{n.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
