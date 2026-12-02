import { useEffect } from 'react';
import { getSocket } from '../services/socket.js';

/**
 * Subscribe to Socket.IO rooms and events with automatic cleanup on unmount.
 */
export function useSocket({ tournamentId = null, runId = null, handlers = {} } = {}) {
  useEffect(() => {
    const socket = getSocket();

    if (tournamentId) {
      socket.emit('join:tournament', tournamentId);
    }
    if (runId) {
      socket.emit('join:run', runId);
    }

    const entries = Object.entries(handlers);
    for (const [eventName, fn] of entries) {
      if (typeof fn === 'function') {
        socket.on(eventName, fn);
      }
    }

    return () => {
      if (tournamentId) {
        socket.emit('leave:tournament', tournamentId);
      }
      if (runId) {
        socket.emit('leave:run', runId);
      }
      for (const [eventName, fn] of entries) {
        if (typeof fn === 'function') {
          socket.off(eventName, fn);
        }
      }
    };
  }, [tournamentId, runId, handlers]);
}
