import { useEffect, useState } from 'react';

export type NetworkProbeState = 'CHECKING' | 'OK' | 'FAILED';

interface NetworkDiagnostics {
  latencyMs: number | null;
  requestFailureRate: number | null;
  sampleCount: number;
  lastResult: NetworkProbeState;
  lastCheckedAt: string | null;
  isChecking: boolean;
}

/** Measures real same-origin health requests; this is not IP packet loss. */
export function useNetworkDiagnostics(
  endpoint = '/api/health',
  intervalMs = 15_000,
  timeoutMs = 5_000,
  windowSize = 20
): NetworkDiagnostics {
  const [samples, setSamples] = useState<boolean[]>([]);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lastResult, setLastResult] = useState<NetworkProbeState>('CHECKING');
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let activeController: AbortController | null = null;

    const probe = async () => {
      if (disposed) return;
      const controller = new AbortController();
      activeController = controller;
      const startedAt = performance.now();
      setIsChecking(true);
      let succeeded = false;

      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(endpoint, {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        succeeded = response.ok;
        setLatencyMs(succeeded ? Math.max(0, Math.round(performance.now() - startedAt)) : null);
      } catch {
        setLatencyMs(null);
      } finally {
        clearTimeout(timeout);
        if (!disposed) {
          setSamples((previous) => [...previous, succeeded].slice(-Math.max(1, windowSize)));
          setLastResult(succeeded ? 'OK' : 'FAILED');
          setLastCheckedAt(new Date().toISOString());
          setIsChecking(false);
          timer = setTimeout(() => void probe(), intervalMs);
        }
      }
    };

    void probe();
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      activeController?.abort();
    };
  }, [endpoint, intervalMs, timeoutMs, windowSize]);

  const requestFailureRate =
    samples.length > 0
      ? Math.round((samples.filter((succeeded) => !succeeded).length / samples.length) * 100)
      : null;

  return {
    latencyMs,
    requestFailureRate,
    sampleCount: samples.length,
    lastResult,
    lastCheckedAt,
    isChecking,
  };
}
