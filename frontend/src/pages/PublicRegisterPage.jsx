import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../services/api.js';
import { PublicNavbar } from './LandingPage.jsx';

export default function PublicRegisterPage() {
  const { slug } = useParams();

  const [teamName, setTeamName] = useState('');
  const [teamTag, setTeamTag] = useState('');
  const [captainName, setCaptainName] = useState('');
  const [captainEmail, setCaptainEmail] = useState('');
  const [players, setPlayers] = useState([
    { in_game_name: '', in_game_id: '', role: 'MAIN', is_captain: true },
    { in_game_name: '', in_game_id: '', role: 'MAIN', is_captain: false },
    { in_game_name: '', in_game_id: '', role: 'MAIN', is_captain: false },
    { in_game_name: '', in_game_id: '', role: 'MAIN', is_captain: false },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const updatePlayer = (idx, field, value) => {
    setPlayers((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  };

  const addSubstitute = () => {
    if (players.length >= 5) return;
    setPlayers((prev) => [
      ...prev,
      { in_game_name: '', in_game_id: '', role: 'SUBSTITUTE', is_captain: false },
    ]);
  };

  const removePlayer = (idx) => {
    if (players.length <= 1) return;
    setPlayers((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const res = await api.post(`/api/public/tournaments/${slug}/register`, {
        team_name: teamName,
        team_tag: teamTag,
        captain_name: captainName,
        captain_email: captainEmail,
        players,
      });
      const isWaitlist = (res.summary?.waitlistedCount || 0) > 0;
      setSuccess(
        isWaitlist
          ? `Squad "${teamName}" registered and placed on the tournament waitlist!`
          : `Squad "${teamName}" registered and approved for the tournament!`
      );
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--bg-canvas)' }}>
      <PublicNavbar />
      <main className="public-container" style={{ maxWidth: 760 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
          <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Squad Registration</h1>
          <Link to={`/t/${slug}`} className="btn btn-secondary btn-sm">
            Back to Event Hub
          </Link>
        </div>

        {error && (
          <div className="alert alert-danger" style={{ marginBottom: 'var(--space-4)' }}>
            {error}
          </div>
        )}
        {success && (
          <div className="alert alert-success" style={{ marginBottom: 'var(--space-4)' }}>
            {success}
          </div>
        )}

        <form className="card" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Team Name</label>
              <input className="input" required value={teamName} onChange={(e) => setTeamName(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Team Tag</label>
              <input className="input" required maxLength={10} value={teamTag} onChange={(e) => setTeamTag(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Captain Name</label>
              <input className="input" required value={captainName} onChange={(e) => setCaptainName(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Captain Email</label>
              <input type="email" className="input" required value={captainEmail} onChange={(e) => setCaptainEmail(e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'var(--space-2)' }}>
            <h2 className="card-title">Roster ({players.length} Players)</h2>
            {players.length < 5 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={addSubstitute}>
                <Plus size={14} />
                Add Substitute
              </button>
            )}
          </div>

          {players.map((p, idx) => (
            <div key={idx} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ flex: 1, minWidth: 160 }}
                placeholder={`Player ${idx + 1} IGN`}
                required
                value={p.in_game_name}
                onChange={(e) => updatePlayer(idx, 'in_game_name', e.target.value)}
              />
              <input
                className="input"
                style={{ flex: 1, minWidth: 160 }}
                placeholder="In-Game ID"
                required
                value={p.in_game_id}
                onChange={(e) => updatePlayer(idx, 'in_game_id', e.target.value)}
              />
              <select
                className="select"
                style={{ width: 130 }}
                value={p.role}
                onChange={(e) => updatePlayer(idx, 'role', e.target.value)}
              >
                <option value="MAIN">MAIN</option>
                <option value="SUBSTITUTE">SUBSTITUTE</option>
              </select>
              {idx >= 4 && (
                <button type="button" className="btn btn-danger btn-sm" onClick={() => removePlayer(idx)}>
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Submitting Registration...' : 'Submit Squad Registration'}
          </button>
        </form>
      </main>
    </div>
  );
}
