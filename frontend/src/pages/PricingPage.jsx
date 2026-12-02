import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { PublicNavbar } from './LandingPage.jsx';

const PLANS = [
  {
    name: 'Free',
    price: '₹0',
    period: '/month',
    badge: 'Community',
    features: [
      'Up to 2 active tournaments',
      'CSV / XLSX roster validation',
      'Balanced group & schedule generator',
      'Public event hub & registration page',
    ],
  },
  {
    name: 'Pro',
    price: '₹1,499',
    period: '/month',
    badge: 'Most Popular',
    featured: true,
    features: [
      'Unlimited tournaments & rule versions',
      'Autonomous 16-tool AI Orchestrator',
      'Gemini Vision scoreboard extraction',
      '1920x1080 real-time OBS Browser Source',
    ],
  },
  {
    name: 'Agency',
    price: '₹4,999',
    period: '/month',
    badge: 'Broadcast Scale',
    features: [
      'Multi-operator RBAC workspace',
      'Priority Gemini Vision throughput',
      'Custom OBS broadcast overlays',
      'Full immutable audit & dispute exports',
    ],
  },
];

export default function PricingPage() {
  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--bg-canvas)' }}>
      <PublicNavbar />
      <main className="public-container">
        <div style={{ textAlign: 'center', marginBottom: 'var(--space-8)' }}>
          <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700, marginBottom: '0.5rem' }}>
            Transparent Operational Pricing
          </h1>
          <p style={{ color: 'var(--text-secondary)' }}>
            Start free for campus qualifiers or scale to full broadcast operations.
          </p>
        </div>

        <div className="grid-3">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className="card"
              style={{
                borderColor: plan.featured ? 'var(--accent-primary)' : 'var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 'var(--space-5)',
              }}
            >
              <div>
                <div className="card-header">
                  <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700 }}>{plan.name}</h2>
                  <span className={`badge ${plan.featured ? 'badge-primary' : 'badge-neutral'}`}>
                    {plan.badge}
                  </span>
                </div>
                <div style={{ marginBottom: 'var(--space-4)' }}>
                  <span style={{ fontSize: '2rem', fontWeight: 700 }}>{plan.price}</span>
                  <span style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                    {plan.period}
                  </span>
                </div>
                <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                  {plan.features.map((f) => (
                    <li key={f} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Check size={15} color="var(--status-success)" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to="/register"
                className={`btn ${plan.featured ? 'btn-primary' : 'btn-secondary'}`}
                style={{ width: '100%' }}
              >
                Get Started with {plan.name}
              </Link>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
