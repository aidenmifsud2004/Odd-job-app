import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useLayoutEffect } from 'react';
import { backend } from '../services/backend';
import { friendlyError } from '../services/backend/errors';

/**
 * Loads data from the backend and keeps it fresh:
 *  • reloads when the screen regains focus,
 *  • reloads when the backend reports a change (realtime / local writes),
 *  • exposes pull-to-refresh state.
 */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = [], opts: { live?: boolean; interval?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const fnRef = useRef(fn);
  useLayoutEffect(() => {
    fnRef.current = fn;
  });
  const mounted = useRef(true);
  const inflight = useRef(false);
  const hasData = useRef(false);

  const load = useCallback(async (mode: 'initial' | 'refresh' | 'silent' = 'silent') => {
    if (inflight.current && mode === 'silent') return;
    inflight.current = true;
    if (mode === 'refresh') setRefreshing(true);
    try {
      const d = await fnRef.current();
      if (mounted.current) {
        hasData.current = true;
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (mounted.current && (mode !== 'silent' || !hasData.current)) setError(friendlyError(e));
    } finally {
      inflight.current = false;
      if (mounted.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data load; state is set after the request resolves
    load('initial');
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useFocusEffect(
    useCallback(() => {
      load('silent');
      if (opts.live === false) return;
      let t: ReturnType<typeof setTimeout> | null = null;
      const unsub = backend.subscribe(() => {
        if (t) clearTimeout(t);
        t = setTimeout(() => load('silent'), 120);
      });
      const iv = opts.interval ? setInterval(() => load('silent'), opts.interval) : null;
      return () => {
        unsub();
        if (t) clearTimeout(t);
        if (iv) clearInterval(iv);
      };
    }, [load, opts.live, opts.interval]),
  );

  return { data, error, loading, refreshing, reload: () => load('silent'), refresh: () => load('refresh'), setData };
}
