import { useCallback, useEffect, useState } from 'react';
import { useOutletContext, useParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { Check, Upload, X } from 'lucide-react';
import { api } from '../services/api.js';

export default function RegistrationsAndImportPage() {
  const { id } = useParams();
  const { refreshTournamentContext } = useOutletContext();

  const [registrations, setRegistrations] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [previewRows, setPreviewRows] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const loadRegistrations = useCallback(async () => {
    try {
      const path =
        statusFilter === 'ALL'
          ? `/api/tournaments/${id}/registrations`
          : `/api/tournaments/${id}/registrations?status=${statusFilter}`;
      const data = await api.get(path);
      setRegistrations(data?.registrations || []);
    } catch (err) {
      setError(err.message || 'Failed to load registrations');
    }
  }, [id, statusFilter]);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setImportResult(null);
    setError('');

    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheet = workbook.SheetNames[0];
    const rows = firstSheet ? XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: '' }) : [];
    setPreviewRows(rows);
  };

  const handleImportSubmit = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      const result = await api.post(`/api/tournaments/${id}/imports`, formData);
      setImportResult(result);
      setSelectedFile(null);
      setPreviewRows([]);
      await loadRegistrations();
      if (refreshTournamentContext) refreshTournamentContext();
    } catch (err) {
      setError(err.message || 'Import failed');
    } finally {
      setUploading(false);
    }
  };

  const handleReview = async (regId, decision) => {
    try {
      await api.patch(`/api/tournaments/${id}/registrations/${regId}/review`, { decision });
      await loadRegistrations();
      if (refreshTournamentContext) refreshTournamentContext();
    } catch (err) {
      setError(err.message || 'Failed to update registration');
    }
  };

  const previewCols = previewRows.length > 0 ? Object.keys(previewRows[0]).slice(0, 6) : [];

  return (
    <>
      <div className="card">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Upload size={17} color="var(--accent-primary)" />
            <h2 className="card-title">CSV / XLSX Roster Import Wizard</h2>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFileChange} />
          {selectedFile && (
            <button className="btn btn-primary btn-sm" disabled={uploading} onClick={handleImportSubmit}>
              {uploading ? 'Validating & Importing...' : `Import ${previewRows.length} Rows`}
            </button>
          )}
        </div>

        {previewRows.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 'var(--space-4)' }}>
            <table className="data-table">
              <thead>
                <tr>
                  {previewCols.map((col) => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.slice(0, 5).map((row, idx) => (
                  <tr key={idx}>
                    {previewCols.map((col) => (
                      <td key={col}>{String(row[col] ?? '')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {importResult && (
          <div className="alert alert-success" style={{ marginTop: 'var(--space-4)' }}>
            Imported {importResult.summary?.totalRows} rows: {importResult.summary?.approvedCount} Approved,{' '}
            {importResult.summary?.waitlistedCount} Waitlisted, {importResult.summary?.rejectedCount} Rejected.
          </div>
        )}
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Registrations ({registrations.length})</h2>
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            {['ALL', 'APPROVED', 'ACCEPTED', 'WAITLISTED', 'REJECTED', 'WITHDRAWN'].map((st) => (
              <button
                key={st}
                className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setStatusFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Team</th>
                <th>Captain</th>
                <th>Status</th>
                <th>Validation / Waitlist</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {registrations.map((reg) => {
                const errs =
                  typeof reg.validation_errors_json === 'string'
                    ? JSON.parse(reg.validation_errors_json)
                    : reg.validation_errors_json;

                return (
                  <tr key={reg.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {reg.team_name}{' '}
                        {reg.team_tag && <span className="badge badge-neutral">{reg.team_tag}</span>}
                      </div>
                    </td>
                    <td>
                      <div>{reg.captain_name}</div>
                      <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                        {reg.captain_email}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          reg.status === 'APPROVED' || reg.status === 'ACCEPTED'
                            ? 'badge-success'
                            : reg.status === 'WAITLISTED'
                            ? 'badge-warning'
                            : reg.status === 'REJECTED'
                            ? 'badge-danger'
                            : 'badge-neutral'
                        }`}
                      >
                        {reg.status}
                      </span>
                    </td>
                    <td>
                      {reg.waitlist_position && (
                        <span className="badge badge-warning">Queue #{reg.waitlist_position}</span>
                      )}
                      {Array.isArray(errs) && errs.length > 0 && (
                        <div style={{ fontSize: 'var(--text-xs)', color: '#fca5a5' }}>
                          {errs.map((e) => e.message || e.code).join(' | ')}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                        {reg.status !== 'APPROVED' && reg.status !== 'ACCEPTED' && (
                          <button
                            className="btn btn-success btn-sm"
                            onClick={() => handleReview(reg.id, 'APPROVED')}
                          >
                            <Check size={13} />
                            Approve
                          </button>
                        )}
                        {reg.status !== 'REJECTED' && (
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => handleReview(reg.id, 'REJECTED')}
                          >
                            <X size={13} />
                            Reject
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
