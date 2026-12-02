import { Link } from 'react-router-dom';
import { ArrowRight, Bot, CheckCircle2, ShieldCheck, Zap } from 'lucide-react';

export function PublicNavbar() {
  return (
    <header className="public-nav">
      <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
        <div className="auth-brand-icon" style={{ width: 34, height: 34 }}>
          <ShieldCheck size={18} />
        </div>
        <span style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>OpsPulse Studio</span>
      </Link>

      <nav style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
        <Link to="/how-it-works" style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
          How It Works
        </Link>
        <Link to="/pricing" style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
          Pricing
        </Link>
        <Link to="/t/bgmi-campus-masters-2026" style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
          Live Event Hub
        </Link>
        <Link to="/gamer/login" className="btn btn-secondary btn-sm">
          Player Portal
        </Link>
        <Link to="/login" className="btn btn-primary btn-sm">
          Organizer Login
        </Link>
      </nav>
    </header>
  );
}

export default function LandingPage() {
  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--bg-canvas)' }}>
      <PublicNavbar />

      <main className="public-container">
        <section style={{ padding: 'var(--space-8) 0', maxWidth: 820 }}>
          <span className="badge badge-info" style={{ marginBottom: 'var(--space-4)' }}>
            <Bot size={13} />
            Autonomous Esports Operations
          </span>
          <h1
            style={{
              fontSize: 'clamp(2rem, 4vw, 3rem)',
              fontWeight: 700,
              lineHeight: 1.15,
              marginBottom: 'var(--space-4)',
            }}
          >
            Tell OpsPulse what outcome you need. It plans, executes, verifies and adapts.
          </h1>
          <p style={{ fontSize: 'var(--text-lg)', color: 'var(--text-secondary)', marginBottom: 'var(--space-6)' }}>
            From 48-team CSV roster validation and snake-seeded group balancing to Gemini Vision scoreboard auditing and 1920x1080 OBS broadcast overlays — governed by a strict human-in-the-loop approval gate.
          </p>

          <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
            <Link to="/login" className="btn btn-primary">
              Launch Control Room
              <ArrowRight size={16} />
            </Link>
            <Link to="/t/bgmi-campus-masters-2026" className="btn btn-secondary">
              View Demo Tournament Hub
            </Link>
          </div>
        </section>

        <section className="card" style={{ marginBottom: 'var(--space-8)' }}>
          <div className="card-header">
            <h2 className="card-title">Closed-Loop Agent Architecture</h2>
            <span className="badge badge-primary">Bounded 16-Tool Registry</span>
          </div>
          <div className="grid-kpi" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            {[
              { step: '1. GOAL', desc: 'Natural-language operator command or live disruption event.' },
              { step: '2. PLAN', desc: 'Gemini 2.5 Flash compiles a bounded, Zod-validated step graph.' },
              { step: '3. EXECUTE', desc: 'Deterministic domain services run inside MySQL transactions.' },
              { step: '4. VERIFY', desc: 'Invariant checks + human approval gate before live publish.' },
            ].map((item) => (
              <div key={item.step} className="card-elevated">
                <div className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--accent-primary)', fontWeight: 700, marginBottom: '0.4rem' }}>
                  {item.step}
                </div>
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Before OpsPulse</h3>
              <span className="badge badge-danger">Manual Chaos</span>
            </div>
            <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
              <li>• Broken Google Sheets with duplicate in-game IDs</li>
              <li>• Hours spent manually re-seeding groups after withdrawals</li>
              <li>• Error-prone manual kill/placement transcription from Discord screenshots</li>
              <li>• Out-of-sync stream graphics and delayed standings</li>
            </ul>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">With OpsPulse Studio</h3>
              <span className="badge badge-success">
                <Zap size={12} />
                Autonomous Control
              </span>
            </div>
            <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
              <li>
                <CheckCircle2 size={14} color="var(--status-success)" style={{ marginRight: 6 }} />
                Instant deterministic validation &amp; waitlist promotion
              </li>
              <li>
                <CheckCircle2 size={14} color="var(--status-success)" style={{ marginRight: 6 }} />
                Conflict-free schedule &amp; snake-seeded group invariants
              </li>
              <li>
                <CheckCircle2 size={14} color="var(--status-success)" style={{ marginRight: 6 }} />
                Gemini Vision scoreboard extraction with anomaly flagging
              </li>
              <li>
                <CheckCircle2 size={14} color="var(--status-success)" style={{ marginRight: 6 }} />
                Real-time Socket.IO 1920x1080 OBS Browser Source overlay
              </li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
