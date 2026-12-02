import { useState } from 'react';
import { Play, Sparkles } from 'lucide-react';

const PRESET_CHIPS = [
  'Prepare this tournament: validate registrations, create balanced groups, generate match schedule, and prepare leaderboard',
  'Check waitlisted teams and rebalance groups after withdrawals',
  'Compute current standings and prepare leaderboard snapshot for review',
];

export default function CommandBar({
  tournaments = [],
  selectedTournamentId,
  onSelectTournament,
  onRunGoal,
  running = false,
}) {
  const [goal, setGoal] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!goal.trim() || running) return;
    onRunGoal(goal.trim());
  };

  return (
    <div className="card">
      <div className="card-header" style={{ marginBottom: 'var(--space-3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <Sparkles size={17} color="var(--accent-primary)" />
          <h2 className="card-title">Goal Command Bar</h2>
        </div>

        <div style={{ minWidth: 260 }}>
          <select
            className="select"
            value={selectedTournamentId || ''}
            onChange={(e) => onSelectTournament(Number(e.target.value))}
            aria-label="Target tournament"
          >
            <option value="" disabled>
              Select target tournament...
            </option>
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.status})
              </option>
            ))}
          </select>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'center', flexWrap: 'wrap' }}
      >
        <input
          type="text"
          className="input"
          style={{ flex: 1, minWidth: 280 }}
          placeholder="Tell OpsPulse what outcome you need (e.g. Create balanced groups and generate match schedule)..."
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          disabled={running}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={running || !goal.trim() || !selectedTournamentId}
        >
          <Play size={15} />
          {running ? 'Running Agent...' : 'Execute Goal'}
        </button>
      </form>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 'var(--space-2)',
          marginTop: 'var(--space-3)',
        }}
      >
        {PRESET_CHIPS.map((preset) => (
          <button
            key={preset}
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setGoal(preset)}
            disabled={running}
            style={{ fontWeight: 500, textAlign: 'left' }}
          >
            {preset}
          </button>
        ))}
      </div>
    </div>
  );
}
