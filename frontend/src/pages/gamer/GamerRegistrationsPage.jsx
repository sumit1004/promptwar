import { useCallback, useEffect, useState } from 'react';
import { QrCode } from 'lucide-react';
import { api } from '../../services/api.js';

export default function GamerRegistrationsPage() {
  const [registrations, setRegistrations] = useState([]);
  const [selectedReg, setSelectedReg] = useState(null);
  const [utr, setUtr] = useState('');
  const [feedback, setFeedback] = useState(null);

  const loadRegs = useCallback(async () => {
    const data = await api.get('/api/gamer/registrations');
    setRegistrations(data?.registrations || []);
  }, []);

  useEffect(() => {
    loadRegs();
  }, [loadRegs]);

  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    if (!selectedReg) return;
    setFeedback(null);
    try {
      await api.post(`/api/gamer/registrations/${selectedReg.id}/payment`, { utrReference: utr });
      setFeedback({ kind: 'success', message: 'Payment reference submitted for organizer verification.' });
      setSelectedReg(null);
      setUtr('');
      await loadRegs();
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Payment submission failed' });
    }
  };

  return (
    <>
      <div>
        <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>My Registrations</h1>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
          Track squad approval, waitlist position, and QR payment verification status
        </p>
      </div>

      {feedback && (
        <div className={`alert ${feedback.kind === 'danger' ? 'alert-danger' : 'alert-success'}`}>
          {feedback.message}
        </div>
      )}

      <div className="card">
        {registrations.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
            You have not registered any squads yet.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tournament</th>
                  <th>Squad</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {registrations.map((r) => (
                  <tr key={r.id}>
                    <td>{r.tournament_name}</td>
                    <td>{r.team_name} [{r.team_tag}]</td>
                    <td><span className="badge badge-info">{r.status}</span></td>
                    <td><span className="badge badge-warning">{r.payment_status}</span></td>
                    <td>
                      {r.payment_status === 'PAYMENT_PENDING' && (
                        <button className="btn btn-primary btn-sm" onClick={() => setSelectedReg(r)}>
                          <QrCode size={13} />
                          Submit Payment UTR
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedReg && (
        <div className="modal-overlay">
          <div className="modal-card">
            <h2 className="card-title" style={{ marginBottom: 'var(--space-3)' }}>
              Complete Entry Payment — {selectedReg.tournament_name}
            </h2>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginBottom: 'var(--space-3)' }}>
              Amount: <strong>{selectedReg.currency} {selectedReg.entry_fee}</strong>
            </p>
            {selectedReg.payment_qr_url && (
              <img src={selectedReg.payment_qr_url} alt="Tournament Payment QR" style={{ maxWidth: 220, marginBottom: 'var(--space-3)' }} />
            )}
            {selectedReg.payment_instructions && (
              <div className="alert alert-info" style={{ marginBottom: 'var(--space-3)' }}>
                {selectedReg.payment_instructions}
              </div>
            )}
            <form onSubmit={handleSubmitPayment} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              <div className="form-group">
                <label className="form-label">Transaction Reference / UTR</label>
                <input className="input" required minLength={4} value={utr} onChange={(e) => setUtr(e.target.value)} placeholder="UTR1234567890" />
              </div>
              <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setSelectedReg(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Submit for Verification</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
