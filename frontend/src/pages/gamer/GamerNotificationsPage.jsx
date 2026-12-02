import { useCallback, useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { api } from '../../services/api.js';

export default function GamerNotificationsPage() {
  const [notifications, setNotifications] = useState([]);

  const loadNotifications = useCallback(async () => {
    const data = await api.get('/api/gamer/notifications');
    setNotifications(data?.notifications || []);
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id) => {
    await api.post(`/api/gamer/notifications/${id}/read`);
    await loadNotifications();
  };

  return (
    <>
      <div>
        <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Notifications &amp; Announcements</h1>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
          Schedule updates, payment confirmations, and tournament announcements
        </p>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        {notifications.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>No notifications yet.</p>
        ) : (
          notifications.map((n) => (
            <div key={n.id} style={{ padding: 'var(--space-4)', backgroundColor: 'var(--bg-elevated)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)' }}>
              <div>
                <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', marginBottom: '0.25rem' }}>
                  <span className="badge badge-info">{n.type}</span>
                  {!n.is_read && <span className="badge badge-warning">UNREAD</span>}
                </div>
                <div style={{ fontWeight: 600 }}>{n.title}</div>
                <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{n.message}</div>
              </div>
              {!n.is_read && (
                <button className="btn btn-secondary btn-sm" onClick={() => handleMarkRead(n.id)}>
                  <Check size={13} />
                  Mark Read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </>
  );
}
