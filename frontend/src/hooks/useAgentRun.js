import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api.js';
import { useSocket } from './useSocket.js';

export function useAgentRun(initialRunId = null, tournamentId = null) {
  const [activeRunId, setActiveRunId] = useState(initialRunId);
  const [runData, setRunData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchRun = useCallback(async (id) => {
    if (!id) return null;
    setLoading(true);
    setError('');
    try {
      const data = await api.get(`/api/agent/runs/${id}`);
      setRunData(data);
      return data;
    } catch (err) {
      setError(err.message || 'Failed to load agent run');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialRunId) {
      setActiveRunId(initialRunId);
      fetchRun(initialRunId);
    }
  }, [initialRunId, fetchRun]);

  const startRun = useCallback(
    async ({ goal, targetTournamentId }) => {
      setLoading(true);
      setError('');
      try {
        const data = await api.post('/api/agent/runs', {
          goal,
          tournamentId: targetTournamentId || tournamentId || undefined,
        });
        setRunData(data);
        if (data?.run?.id) {
          setActiveRunId(data.run.id);
        }
        return data;
      } catch (err) {
        setError(err.message || 'Failed to launch agent run');
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [tournamentId]
  );

  const cancelRun = useCallback(async () => {
    if (!activeRunId) return;
    const data = await api.post(`/api/agent/runs/${activeRunId}/cancel`);
    setRunData(data);
    return data;
  }, [activeRunId]);

  const socketHandlers = useMemo(
    () => ({
      'agent:run_updated': (payload) => {
        if (payload?.id && Number(payload.id) === Number(activeRunId)) {
          fetchRun(activeRunId);
        }
      },
      'agent:step_updated': (payload) => {
        if (payload?.run_id && Number(payload.run_id) === Number(activeRunId)) {
          fetchRun(activeRunId);
        }
      },
    }),
    [activeRunId, fetchRun]
  );

  useSocket({
    tournamentId,
    runId: activeRunId,
    handlers: socketHandlers,
  });

  return {
    activeRunId,
    setActiveRunId,
    runData,
    setRunData,
    loading,
    error,
    fetchRun,
    startRun,
    cancelRun,
  };
}
