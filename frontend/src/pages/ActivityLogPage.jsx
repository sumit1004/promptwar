import { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { api } from '../services/api.js';

function actorBadge(actorType) {
  if (actorType === 'AGENT') return 'badge-info';
  if (actorType === 'USER') return 'badge-primary';
  return 'badge-neutral';
}

export default function ActivityLogPage() {
  const [logs, setLogs] = useState([]);
  const [actorFilter, setActorFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const path =
        actorFilter === 'ALL'
          ? '/api/organizations/activity'
          : `/api/organizations/activity?actorType=${actorFilter}`;
      const data = await api.get(path);
      setLogs(data?.logs || []);
    } finally {
      setLoading(false);
    }
  }, [actorFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Activity size={20} color="var(--accent-primary)" />
            <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Activity &amp; Audit Log</h1>
          </div>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
            Immutable audit trail of organizer, AI agent, and system state transitions
          </p>
        </div>

        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          {['ALL', 'AGENT', 'USER', 'SYSTEM'].map((type) => (
            <button
              key={type}
              className={`btn btn-sm ${actorFilter === type ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setActorFilter(type)}
            >
              {type}
            </button>
          ))}
          <button className="btn btn-ghost btn-sm" onClick={loadLogs}>
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <p style={{ color: 'var(--text-secondary)' }}>Loading audit logs...</p>
        ) : logs.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)' }}>No activity logs recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Actor</th>
                  <th>Event</th>
                  <th>Tournament</th>
                  <th>Message</th>
                  <th>Diff</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const meta =
                    typeof log.metadata_json === 'string'
                      ? JSON.parse(log.metadata_json)
                      : log.metadata_json;
                  const isOpen = expandedId === log.id;

                  return (
                    <>
                      <tr key={log.id}>
                        <td className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td>
                          <span className={`badge ${actorBadge(log.actor_type)}`}>
                            {log.actor_type}
                          </span>
                          {log.actor_user_name && (
                            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                              {log.actor_user_name}
                            </div>
                          )}
                        </td>
                        <td className="mono" style={{ fontSize: 'var(--text-xs)' }}>
                          {log.event_type}
                        </td>
                        <td>{log.tournament_name || '—'}</td>
                        <td>{log.message}</td>
                        <td>
                          {meta ? (
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => setExpandedId(isOpen ? null : log.id)}
                            >
                              {isOpen ? 'Hide' : 'JSON'}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                      {isOpen && meta && (
                        <tr key={`${log.id}-meta`}>
                          <td colSpan={6}>
                            <pre className="code-block">{JSON.stringify(meta, null, 2)}</pre>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
