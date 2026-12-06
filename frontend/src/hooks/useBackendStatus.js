import { useState, useEffect, useCallback } from 'react';
import { testBackendConnection } from '../services/api';

/**
 * Tracks backend readiness by reusing the app's /api/health wake-up ping.
 * Supports manual retries when the server is unreachable.
 */
export const useBackendStatus = () => {
  const [backendStatus, setBackendStatus] = useState('checking');
  const [connectionTestResult, setConnectionTestResult] = useState(null);
  const [connectionError, setConnectionError] = useState('');

  const runCheck = useCallback(async ({ force = false } = {}) => {
    setBackendStatus('checking');
    setConnectionError('');
    if (force) {
      setConnectionTestResult(null);
    }

    try {
      const result = await testBackendConnection({ force });
      setConnectionTestResult(result);

      if (result.success) {
        setBackendStatus('connected');
      } else {
        setBackendStatus('disconnected');
        setConnectionError(result.message || 'Cannot connect to backend server. Please try again.');
      }
      return result;
    } catch {
      setBackendStatus('disconnected');
      setConnectionError('Cannot connect to backend server. Please try again.');
      return { success: false };
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    testBackendConnection()
      .then((result) => {
        if (!mounted) return;
        setConnectionTestResult(result);
        if (result.success) {
          setBackendStatus('connected');
        } else {
          setBackendStatus('disconnected');
          setConnectionError(result.message || 'Cannot connect to backend server. Please try again.');
        }
      })
      .catch(() => {
        if (!mounted) return;
        setBackendStatus('disconnected');
        setConnectionError('Cannot connect to backend server. Please try again.');
      });

    return () => {
      mounted = false;
    };
  }, []);

  const retryConnection = useCallback(() => runCheck({ force: true }), [runCheck]);

  return {
    backendStatus,
    connectionTestResult,
    connectionError,
    isBackendReady: backendStatus === 'connected',
    retryConnection,
  };
};
