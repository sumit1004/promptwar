import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Trophy } from 'lucide-react';
import { api } from '../services/api.js';

export default function CreateTournamentWizard() {
  const navigate = useNavigate();

  const [nlPrompt, setNlPrompt] = useState('');
  const [name, setName] = useState('');
  const [gameTitle, setGameTitle] = useState('BGMI');
  const [format, setFormat] = useState('BATTLE_ROYALE');
  const [maxTeams, setMaxTeams] = useState(48);
  const [teamSize, setTeamSize] = useState(4);
  const [maxSubstitutes, setMaxSubstitutes] = useState(1);
  const [prizePool, setPrizePool] = useState(50000);
  const [currency, setCurrency] = useState('INR');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleParseNlPrompt = () => {
    if (!nlPrompt.trim()) return;
    const text = nlPrompt.trim();

    const teamMatch = text.match(/(\d+)\s*(teams|squads)/i);
    if (teamMatch) setMaxTeams(Number(teamMatch[1]));

    const prizeMatch = text.match(/(\d[\d,]*)\s*(inr|usd|rs|₹|\$)/i);
    if (prizeMatch) setPrizePool(Number(prizeMatch[1].replace(/,/g, '')));

    if (/valorant/i.test(text)) {
      setGameTitle('VALORANT');
      setFormat('BRACKET');
      setTeamSize(5);
    } else if (/free\s*fire/i.test(text)) {
      setGameTitle('Free Fire');
      setFormat('BATTLE_ROYALE');
      setTeamSize(4);
    } else if (/bgmi|pubg/i.test(text)) {
      setGameTitle('BGMI');
      setFormat('BATTLE_ROYALE');
      setTeamSize(4);
    }

    if (!name) {
      setName(text.slice(0, 72));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await api.post('/api/tournaments', {
        name,
        game_title: gameTitle,
        format,
        max_teams: Number(maxTeams),
        team_size: Number(teamSize),
        max_substitutes: Number(maxSubstitutes),
        prize_pool: Number(prizePool),
        currency,
      });
      const newId = data?.tournament?.id;
      navigate(newId ? `/app/tournaments/${newId}` : '/app/tournaments');
    } catch (err) {
      setError(err.message || 'Failed to create tournament');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div>
        <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Create Tournament</h1>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
          Quick-fill from natural language or configure tournament parameters manually
        </p>
      </div>

      <div className="card">
        <div className="card-header" style={{ marginBottom: 'var(--space-3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Sparkles size={16} color="var(--accent-primary)" />
            <h2 className="card-title">AI Natural Language Quick-Create</h2>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="input"
            style={{ flex: 1, minWidth: 260 }}
            placeholder="e.g. BGMI Winter Cup 2026 for 48 teams with 50000 INR prize pool"
            value={nlPrompt}
            onChange={(e) => setNlPrompt(e.target.value)}
          />
          <button type="button" className="btn btn-secondary" onClick={handleParseNlPrompt}>
            Auto-Fill Form
          </button>
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <form className="card" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Trophy size={16} color="var(--status-warning)" />
            <h2 className="card-title">Tournament Configuration</h2>
          </div>
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Tournament Name</label>
            <input
              type="text"
              className="input"
              required
              minLength={3}
              placeholder="BGMI Campus Masters 2026"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Game Title</label>
            <input
              type="text"
              className="input"
              required
              value={gameTitle}
              onChange={(e) => setGameTitle(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Format</label>
            <select className="select" value={format} onChange={(e) => setFormat(e.target.value)}>
              <option value="BATTLE_ROYALE">BATTLE_ROYALE</option>
              <option value="BRACKET">BRACKET</option>
              <option value="LEAGUE">LEAGUE</option>
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Max Teams</label>
            <input
              type="number"
              className="input"
              min={2}
              max={512}
              value={maxTeams}
              onChange={(e) => setMaxTeams(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Main Squad Size</label>
            <input
              type="number"
              className="input"
              min={1}
              max={12}
              value={teamSize}
              onChange={(e) => setTeamSize(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Max Substitutes</label>
            <input
              type="number"
              className="input"
              min={0}
              max={5}
              value={maxSubstitutes}
              onChange={(e) => setMaxSubstitutes(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Prize Pool</label>
            <input
              type="number"
              className="input"
              min={0}
              value={prizePool}
              onChange={(e) => setPrizePool(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Currency</label>
            <input
              type="text"
              className="input"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-3)' }}>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/app/tournaments')}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Creating...' : 'Create Tournament'}
          </button>
        </div>
      </form>
    </>
  );
}
