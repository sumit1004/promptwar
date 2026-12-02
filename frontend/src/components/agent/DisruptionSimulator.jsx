import { useState } from 'react';
import { AlertTriangle, Camera, RotateCcw, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAuth } from '../../hooks/useAuth.jsx';

export default function DisruptionSimulator({ onDisruptionComplete }) {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();

  const [busyAction, setBusyAction] = useState('');
  const [feedback, setFeedback] = useState(null);

  const handleDisrupt = async (type) => {
    setBusyAction(type);
    setFeedback(null);
    try {
      const data = await api.post('/api/demo/disrupt', { type });
      setFeedback({
        kind: 'success',
        message:
          type === 'WITHDRAW_TEAMS'
            ? `Withdrew ${data.withdrawnTeams?.length || 3} teams and triggered autonomous recovery run #${data.agentRun?.run?.id || ''}.`
            : `Simulated disputed scoreboard extraction on Match #${data.visionResult?.matchId} (${data.visionResult?.anomalies?.length || 0} anomalies flagged).`,
      });
      if (onDisruptionComplete) {
        onDisruptionComplete(type, data);
      }
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Disruption simulation failed' });
    } finally {
      setBusyAction('');
    }
  };

  const handleReset = async () => {
    setBusyAction('RESET');
    setFeedback(null);
    try {
      await api.post('/api/demo/reset');
      await refreshUser();
      navigate('/login', { replace: true });
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Reset failed' });
      setBusyAction('');
    }
  };

  return (
    <div className="card">
      <div className="card-header" style={{ marginBottom: 'var(--space-3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <Zap size={17} color="var(--status-warning)" />
          <h2 className="card-title">1-Click Demo Disruption Simulator</h2>
        </div>
        <span className="badge badge-warning">Stage Demo Controls</span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <button
          type="button"
          className="btn btn-danger"
          disabled={Boolean(busyAction)}
          onClick={() => handleDisrupt('WITHDRAW_TEAMS')}
        >
          <AlertTriangle size={15} />
          {busyAction === 'WITHDRAW_TEAMS' ? 'Simulating Withdrawals...' : 'Simulate 3 Team Withdrawals'}
        </button>

        <button
          type="button"
          className="btn btn-secondary"
          disabled={Boolean(busyAction)}
          onClick={() => handleDisrupt('DISPUTED_SCREENSHOT')}
        >
          <Camera size={15} />
          {busyAction === 'DISPUTED_SCREENSHOT'
            ? 'Simulating Vision Audit...'
            : 'Simulate Disputed Scoreboard Vision'}
        </button>

        <button
          type="button"
          className="btn btn-ghost"
          disabled={Boolean(busyAction)}
          onClick={handleReset}
        >
          <RotateCcw size={15} />
          {busyAction === 'RESET' ? 'Resetting Seed...' : 'Reset Seed Data'}
        </button>
      </div>

      {feedback && (
        <div
          className={`alert ${feedback.kind === 'danger' ? 'alert-danger' : 'alert-success'}`}
          style={{ marginTop: 'var(--space-3)' }}
        >
          {feedback.message}
        </div>
      )}
    </div>
  );
}
