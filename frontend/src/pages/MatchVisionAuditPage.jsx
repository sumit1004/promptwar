import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertTriangle, Camera, Check, Plus } from 'lucide-react';
import { api } from '../services/api.js';

function confidenceBadge(conf) {
  const num = Number(conf ?? 1);
  if (num >= 0.85) return 'badge-success';
  if (num >= 0.7) return 'badge-warning';
  return 'badge-danger';
}

export default function MatchVisionAuditPage() {
  const { id } = useParams();

  const [matches, setMatches] = useState([]);
  const [teams, setTeams] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [submissions, setSubmissions] = useState([]);
  const [activeSubmission, setActiveSubmission] = useState(null);
  const [editableEntries, setEditableEntries] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [previewUrl, setPreviewUrl] = useState('');
  const [screenshotFile, setScreenshotFile] = useState(null);
  const [manualTeamId, setManualTeamId] = useState('');
  const [manualPlacement, setManualPlacement] = useState(1);
  const [manualKills, setManualKills] = useState(0);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const loadMatchesAndTeams = useCallback(async () => {
    const [mRes, tRes] = await Promise.all([
      api.get(`/api/tournaments/${id}/matches`),
      api.get(`/api/tournaments/${id}/teams`),
    ]);
    const mList = mRes?.matches || [];
    const tList = (tRes?.teams || []).filter((t) => t.status === 'ACTIVE');
    setMatches(mList);
    setTeams(tList);
    if (mList.length > 0 && !selectedMatchId) {
      setSelectedMatchId(String(mList[0].id));
    }
    if (tList.length > 0 && !manualTeamId) {
      setManualTeamId(String(tList[0].id));
    }
  }, [id, selectedMatchId, manualTeamId]);

  const loadSubmissions = useCallback(async () => {
    if (!selectedMatchId) return;
    const data = await api.get(`/api/tournaments/${id}/matches/${selectedMatchId}/results`);
    const list = data?.submissions || [];
    setSubmissions(list);
    if (list.length > 0) {
      const latest = list[0];
      setActiveSubmission(latest);
      const raw =
        typeof latest.raw_extraction_json === 'string'
          ? JSON.parse(latest.raw_extraction_json)
          : latest.raw_extraction_json;
      setEditableEntries(raw?.parsed_results || []);
      setAnomalies(raw?.anomalies || []);
    } else {
      setActiveSubmission(null);
      setEditableEntries([]);
      setAnomalies([]);
    }
  }, [id, selectedMatchId]);

  useEffect(() => {
    loadMatchesAndTeams();
  }, [loadMatchesAndTeams]);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  const handleScreenshotSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScreenshotFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleVisionUpload = async () => {
    if (!screenshotFile || !selectedMatchId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('screenshot', screenshotFile);
      const res = await api.post(
        `/api/tournaments/${id}/matches/${selectedMatchId}/results/vision`,
        formData
      );
      setEditableEntries(res.entries || []);
      setAnomalies(res.anomalies || []);
      setFeedback({
        kind: 'success',
        message: `Vision extraction saved as Submission #${res.submissionId} (Confidence ${(res.avgConfidence * 100).toFixed(0)}%).`,
      });
      await loadSubmissions();
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Vision upload failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (!selectedMatchId || !manualTeamId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const team = teams.find((t) => Number(t.id) === Number(manualTeamId));
      await api.post(`/api/tournaments/${id}/matches/${selectedMatchId}/results`, {
        sourceType: 'MANUAL',
        entries: [
          {
            team_id: Number(manualTeamId),
            extracted_team_name: team?.name || `Team ${manualTeamId}`,
            placement: Number(manualPlacement),
            kills: Number(manualKills),
          },
        ],
      });
      setFeedback({ kind: 'success', message: 'Manual draft result saved.' });
      await loadSubmissions();
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Manual submit failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleEntryChange = (idx, field, value) => {
    setEditableEntries((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleConfirmScores = async () => {
    if (!activeSubmission) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.post(
        `/api/tournaments/${id}/results/${activeSubmission.id}/confirm`,
        { entries: editableEntries }
      );
      setFeedback({
        kind: 'success',
        message: `Confirmed Match #${res.matchId}! Wrote ${res.scoresWritten} deterministic score entries.`,
      });
      await loadSubmissions();
      await loadMatchesAndTeams();
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Confirm failed' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="card">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Camera size={17} color="var(--accent-primary)" />
            <h2 className="card-title">Scoreboard Vision &amp; Manual Result Entry</h2>
          </div>

          <div style={{ minWidth: 260 }}>
            <select
              className="select"
              value={selectedMatchId}
              onChange={(e) => setSelectedMatchId(e.target.value)}
            >
              <option value="" disabled>
                Select Match...
              </option>
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  Match #{m.id} — {m.group_name} ({m.map_name}) [{m.status}]
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div className="form-label">Upload Scoreboard Screenshot (Gemini Vision)</div>
            <input type="file" accept="image/*" onChange={handleScreenshotSelect} />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !screenshotFile || !selectedMatchId}
              onClick={handleVisionUpload}
            >
              {busy ? 'Extracting...' : 'Run Gemini Vision Extractor'}
            </button>
          </div>

          <form onSubmit={handleManualSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div className="form-label">Manual Result Fallback</div>
            <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
              <select
                className="select"
                value={manualTeamId}
                onChange={(e) => setManualTeamId(e.target.value)}
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                className="input"
                style={{ width: 90 }}
                min={1}
                value={manualPlacement}
                onChange={(e) => setManualPlacement(e.target.value)}
                title="Placement"
              />
              <input
                type="number"
                className="input"
                style={{ width: 90 }}
                min={0}
                value={manualKills}
                onChange={(e) => setManualKills(e.target.value)}
                title="Kills"
              />
              <button type="submit" className="btn btn-secondary btn-sm" disabled={busy || !selectedMatchId}>
                <Plus size={14} />
                Draft
              </button>
            </div>
          </form>
        </div>

        {feedback && (
          <div
            className={`alert ${feedback.kind === 'danger' ? 'alert-danger' : 'alert-success'}`}
            style={{ marginTop: 'var(--space-4)' }}
          >
            {feedback.message}
          </div>
        )}
      </div>

      <div className="split-grid">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Scoreboard Evidence Preview</h3>
            {activeSubmission && (
              <span className="badge badge-info">
                Submission #{activeSubmission.id} ({activeSubmission.status})
              </span>
            )}
          </div>
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Uploaded scoreboard"
              style={{ width: '100%', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}
            />
          ) : (
            <div
              style={{
                height: 240,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px dashed var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--text-muted)',
                fontSize: 'var(--text-sm)',
              }}
            >
              Upload a screenshot or run &ldquo;Simulate Disputed Scoreboard Vision&rdquo; to inspect extraction audit.
            </div>
          )}

          {anomalies.length > 0 && (
            <div style={{ marginTop: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              <div className="form-label" style={{ color: '#fcd34d' }}>
                Anomaly Flags ({anomalies.length})
              </div>
              {anomalies.map((a, idx) => (
                <div key={idx} className="alert alert-warning" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <AlertTriangle size={15} />
                  <span>
                    <strong>{a.code}:</strong> {a.message}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Extracted Candidate Rows</h3>
            {activeSubmission && activeSubmission.status !== 'CONFIRMED' && editableEntries.length > 0 && (
              <button className="btn btn-success btn-sm" disabled={busy} onClick={handleConfirmScores}>
                <Check size={14} />
                Confirm &amp; Calculate Scores
              </button>
            )}
          </div>

          {editableEntries.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
              No candidate entries for the selected match yet.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Place</th>
                    <th>Team</th>
                    <th>Kills</th>
                    <th>Confidence</th>
                  </tr>
                </thead>
                <tbody>
                  {editableEntries.map((entry, idx) => (
                    <tr key={idx}>
                      <td>
                        <input
                          type="number"
                          className="input"
                          style={{ width: 64 }}
                          value={entry.placement}
                          onChange={(e) => handleEntryChange(idx, 'placement', Number(e.target.value))}
                        />
                      </td>
                      <td>
                        <select
                          className="select"
                          value={entry.team_id || ''}
                          onChange={(e) => handleEntryChange(idx, 'team_id', Number(e.target.value))}
                        >
                          <option value="">-- Match Team --</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                          OCR: {entry.raw_team_name || entry.extracted_team_name}
                        </div>
                      </td>
                      <td>
                        <input
                          type="number"
                          className="input"
                          style={{ width: 72 }}
                          value={entry.kills}
                          onChange={(e) => handleEntryChange(idx, 'kills', Number(e.target.value))}
                        />
                      </td>
                      <td>
                        <span className={`badge ${confidenceBadge(entry.confidence)}`}>
                          {((entry.confidence ?? 1) * 100).toFixed(0)}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {submissions.length > 1 && (
            <div style={{ marginTop: 'var(--space-4)', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
              Total submissions for this match: {submissions.length}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
