import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { api } from '../services/api.js';
import { useSocket } from '../hooks/useSocket.js';
import ApprovalCard from '../components/approvals/ApprovalCard.jsx';

export default function ApprovalInboxPage() {
  const [approvals, setApprovals] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const path = filter === 'ALL' ? '/api/approvals' : `/api/approvals?status=${filter}`;
      const data = await api.get(path);
      setApprovals(data?.approvals || []);
    } catch (err) {
      setError(err.message || 'Failed to load approvals');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  const socketHandlers = useMemo(
    () => ({
      'approval:created': () => loadApprovals(),
      'approval:decided': () => loadApprovals(),
    }),
    [loadApprovals]
  );
  useSocket({ handlers: socketHandlers });

  const handleDecide = async (approvalId, body) => {
    try {
      await api.post(`/api/approvals/${approvalId}/decision`, body);
      await loadApprovals();
    } catch (err) {
      setError(err.message || 'Failed to process approval decision');
    }
  };

  const pendingCount = approvals.filter((a) => a.status === 'PENDING').length;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Approval Inbox</h1>
            <span className="badge badge-warning">{pendingCount} Pending</span>
          </div>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
            Human-in-the-loop gate for live schedules, leaderboard publishing, and AI Vision audits
          </p>
        </div>

        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          {['ALL', 'PENDING', 'APPROVED', 'REJECTED'].map((st) => (
            <button
              key={st}
              className={`btn btn-sm ${filter === st ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilter(st)}
            >
              {st}
            </button>
          ))}
          <button className="btn btn-ghost btn-sm" onClick={loadApprovals}>
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <div className="card">
          <p style={{ color: 'var(--text-secondary)' }}>Loading approval queue...</p>
        </div>
      ) : approvals.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 'var(--space-8)' }}>
          <CheckCircle2 size={32} color="var(--status-success)" style={{ marginBottom: '0.5rem' }} />
          <p style={{ color: 'var(--text-secondary)' }}>No approvals matching filter &ldquo;{filter}&rdquo;.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          {approvals.map((app) => (
            <ApprovalCard key={app.id} approval={app} onDecide={handleDecide} />
          ))}
        </div>
      )}
    </>
  );
}
