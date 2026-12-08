import { useState, useEffect, useRef, useCallback } from 'react';
import { SpotifyNowPlaying } from '@/types';

interface SpotifyStatusResponse extends SpotifyNowPlaying {
  error?: string;
  diagnostic?: string;
  status?: string;
}

const POLL_INTERVAL_MS = 5_000;
const TRANSITION_INTERVAL_MS = 1_000;
const TRANSITION_WINDOW_MS = 4_000;
const SKIP_INTERVAL_MS = 200;

export function useSpotify() {
  const [spotify, setSpotify] = useState<SpotifyNowPlaying | null>(null);
  const failCount = useRef(0);
  const lastDiagnostic = useRef<string | null>(null);
  const refreshAfterSkip = useRef<(previous: SpotifyNowPlaying) => void>(() => {});
  const MAX_FAILS = 5; // Allow ~25 seconds of hiccups before clearing UI

  const reportDiagnostic = useCallback((kind: 'info' | 'warn' | 'error', key: string, message: string) => {
    if (lastDiagnostic.current === key) return;
    lastDiagnostic.current = key;

    if (kind === 'error') console.error(`[Spotify] ${message}`);
    else if (kind === 'warn') console.warn(`[Spotify] ${message}`);
    else console.info(`[Spotify] ${message}`);
  }, []);

  const fetchSpotify = useCallback(async (signal: AbortSignal): Promise<{
    playback?: SpotifyNowPlaying | null;
    retryAfterMs?: number;
  }> => {
    try {
      const res = await fetch('/api/spotify/now-playing', { cache: 'no-store', signal });
      if (signal.aborted) return {};
      const contentType = res.headers.get('content-type') || '';

      if (!contentType.includes('application/json')) {
        failCount.current++;
        reportDiagnostic('warn', `http:${res.status}:non-json`, `Now-playing endpoint returned HTTP ${res.status} with a non-JSON response.`);
        if (failCount.current >= MAX_FAILS) setSpotify(null);
        return {};
      }

      const data = await res.json() as SpotifyStatusResponse;
      if (signal.aborted) return {};

      if (!res.ok) {
        failCount.current++;
        reportDiagnostic(
          'error',
          `http:${res.status}:${data.error || data.diagnostic || 'unknown'}`,
          `Now-playing endpoint failed with HTTP ${res.status}: ${data.diagnostic || data.error || 'Unknown error'}`,
        );
        if (failCount.current >= MAX_FAILS) setSpotify(null);
        if (res.status === 429) {
          const retryAfterSeconds = Number(res.headers.get('retry-after'));
          const retryAfterMs = Number.isFinite(retryAfterSeconds) ? retryAfterSeconds * 1_000 : 0;
          return { retryAfterMs: Math.max(POLL_INTERVAL_MS, retryAfterMs) };
        }
        return {};
      }

      if (data.error) {
        failCount.current++;
        reportDiagnostic(
          'error',
          `api:${data.error}:${data.diagnostic || ''}`,
          `${data.error}${data.diagnostic ? ` — ${data.diagnostic}` : ''}`,
        );
        if (failCount.current >= MAX_FAILS) setSpotify(null);
        return {};
      }

      // Success Logic:
      // 1. If it's playing, we are happy.
      // 2. If it's NOT playing but has a title, it's just paused - we are also happy.
      if (data.isPlaying || data.title) {
        if (lastDiagnostic.current) {
          console.info('[Spotify] Connection recovered and now-playing data is available again.');
        }
        lastDiagnostic.current = null;
        setSpotify(data);
        failCount.current = 0;
        return { playback: data };
      } else {
        // No song and not playing = truly inactive. Log only when the state changes so
        // polling does not fill the persistent console buffer with duplicates.
        failCount.current++;
        reportDiagnostic(
          'info',
          `inactive:${data.status || 'unknown'}`,
          `No active Spotify item${data.status ? ` (${data.status})` : ''}.`,
        );
        if (failCount.current >= MAX_FAILS) {
          setSpotify(null);
        }
        return { playback: null };
      }
    } catch (error) {
      if (signal.aborted) return {};
      failCount.current++;
      const message = error instanceof Error ? error.message : String(error);
      reportDiagnostic('error', `fetch:${message}`, `Failed to call the now-playing endpoint: ${message}`);
      if (failCount.current >= MAX_FAILS) setSpotify(null);
      return {};
    }
  }, [reportDiagnostic]);

  useEffect(() => {
    const controller = new AbortController();
    let pollTimer: ReturnType<typeof setTimeout>;
    let polling = false;
    let transitionUntil = 0;
    let retryAfter = 0;
    let pendingSkip: { previous: SpotifyNowPlaying; until: number } | null = null;

    const poll = async () => {
      polling = true;
      const skip = pendingSkip;
      const { playback, retryAfterMs } = await fetchSpotify(controller.signal);
      polling = false;
      if (controller.signal.aborted) return;

      const now = performance.now();
      let delay = POLL_INTERVAL_MS;
      if (playback) {
        const remaining = playback.durationMs - playback.progressMs;
        if (!playback.isPlaying || playback.durationMs <= 0 || remaining >= POLL_INTERVAL_MS) {
          transitionUntil = 0;
        } else {
          // Set the deadline once so a stale response cannot keep fast polling alive.
          if (!transitionUntil) {
            delay = Math.max(TRANSITION_INTERVAL_MS, remaining);
            transitionUntil = now + delay + TRANSITION_WINDOW_MS;
          } else if (now < transitionUntil) {
            delay = TRANSITION_INTERVAL_MS;
          }
        }
      } else if (playback === null && now < transitionUntil) {
        // Spotify can briefly report no item during a handoff.
        delay = TRANSITION_INTERVAL_MS;
      }

      if (skip && skip === pendingSkip && playback && (
        playback.title !== skip.previous.title || playback.artist !== skip.previous.artist
        || playback.progressMs < skip.previous.progressMs - TRANSITION_INTERVAL_MS
      )) {
        pendingSkip = null;
      }
      if (pendingSkip && now >= pendingSkip.until) pendingSkip = null;
      if (pendingSkip && playback !== undefined) delay = Math.min(delay, SKIP_INTERVAL_MS);

      retryAfter = retryAfterMs ? now + retryAfterMs : 0;
      pollTimer = setTimeout(poll, Math.max(delay, retryAfterMs ?? 0));
    };

    refreshAfterSkip.current = previous => {
      const now = performance.now();
      pendingSkip = { previous, until: now + TRANSITION_WINDOW_MS };
      if (polling || now < retryAfter) return;
      clearTimeout(pollTimer);
      pollTimer = setTimeout(poll, SKIP_INTERVAL_MS);
    };
    pollTimer = setTimeout(poll, 0);

    const progressTimer = setInterval(() => {
      setSpotify(prev => {
        if (!prev || !prev.isPlaying || prev.progressMs >= prev.durationMs) return prev;
        return { ...prev, progressMs: Math.min(prev.progressMs + 100, prev.durationMs) };
      });
    }, 100);

    return () => {
      controller.abort();
      refreshAfterSkip.current = () => {};
      clearTimeout(pollTimer);
      clearInterval(progressTimer);
    };
  }, [fetchSpotify]);

  const handleAction = async (action: 'play' | 'pause' | 'next') => {
    if (!spotify) return;

    if (action === 'play' || action === 'pause') {
      setSpotify({ ...spotify, isPlaying: action === 'play' });
    }

    try {
      const response = await fetch('/api/spotify/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: unknown } | null;
        console.error(`[Spotify] Playback control "${action}" failed with HTTP ${response.status}.`, body?.error || '');
        return;
      }

      if (action === 'next') {
        refreshAfterSkip.current(spotify);
      }
    } catch (error) {
      console.error('[Spotify] Playback control request failed:', error);
    }
  };

  return { spotify, handleAction };
}
