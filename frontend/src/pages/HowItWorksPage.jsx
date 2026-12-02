import { Link } from 'react-router-dom';
import { PublicNavbar } from './LandingPage.jsx';

export default function HowItWorksPage() {
  const stages = [
    {
      title: '1. Deterministic Domain Engine',
      body: 'Every tournament operation — roster validation, snake-seeded group generation, conflict-free scheduling, and tie-breaker scoring — runs in transactional MySQL services.',
    },
    {
      title: '2. Bounded 16-Tool AI Orchestrator',
      body: 'Gemini plans multi-step operations using only 16 allowlisted, Zod-validated tools. No arbitrary SQL or unguarded mutations are ever permitted.',
    },
    {
      title: '3. Human-in-the-Loop Approval Gate',
      body: 'High-impact actions like publishing live standings, broadcasting announcements, or altering live schedules pause for organizer review with full before/after diffs.',
    },
    {
      title: '4. Gemini Vision Scoreboard Audit',
      body: 'Upload post-match screenshots to extract placements and kills with confidence scores and automatic anomaly detection for low-confidence or unregistered players.',
    },
  ];

  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--bg-canvas)' }}>
      <PublicNavbar />
      <main className="public-container">
        <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700, marginBottom: '0.5rem' }}>
          How OpsPulse Studio Works
        </h1>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 'var(--space-6)' }}>
          Deterministic reliability paired with bounded agentic autonomy.
        </p>

        <div className="grid-2">
          {stages.map((s) => (
            <div key={s.title} className="card">
              <h2 className="card-title" style={{ marginBottom: '0.5rem' }}>
                {s.title}
              </h2>
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{s.body}</p>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 'var(--space-6)' }}>
          <Link to="/login" className="btn btn-primary">
            Try Demo Control Room
          </Link>
        </div>
      </main>
    </div>
  );
}
