import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { DEFAULT_CATEGORIES } from '../domain/categories';
import { DEFAULT_SETTINGS } from '../domain/pricing';
import type { Category, PlatformSettings, Profile } from '../domain/types';
import { backend } from '../services/backend';
import type { Session } from '../services/backend/types';
import { runDemoStep } from '../services/demo/simulator';

interface AppCtx {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  settings: PlatformSettings;
  categories: Category[];
  unread: { notifications: number; messages: number };
  refreshProfile: () => Promise<void>;
  refreshUnread: () => Promise<void>;
  refreshReference: () => Promise<void>;
}

const Ctx = createContext<AppCtx | null>(null);
export const useApp = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('AppProvider missing');
  return c;
};

/** How often (ms) the simulator and timers run while the app is open. */
const DEMO_INTERVAL = 3000;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [unread, setUnread] = useState({ notifications: 0, messages: 0 });
  const sessionRef = useRef<Session | null>(null);

  const refreshReference = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([backend.getSettings(), backend.listCategories()]);
      setSettings(s);
      setCategories(c);
    } catch {
      /* keep defaults */
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!sessionRef.current) return setProfile(null);
    try {
      setProfile(await backend.getMyProfile());
    } catch {
      /* ignore */
    }
  }, []);

  const refreshUnread = useCallback(async () => {
    if (!sessionRef.current) return;
    try {
      setUnread(await backend.unreadCounts());
    } catch {
      /* ignore */
    }
  }, []);

  // Session bootstrap + auth changes
  useEffect(() => {
    let alive = true;
    (async () => {
      const s = await backend.getSession().catch(() => null);
      if (!alive) return;
      sessionRef.current = s;
      setSession(s);
      if (s) await Promise.all([refreshProfile(), refreshReference()]);
      else await refreshReference();
      setReady(true);
    })();
    const off = backend.onAuthChange(async (s) => {
      sessionRef.current = s;
      setSession(s);
      if (s) {
        await refreshProfile();
        await refreshReference();
      } else setProfile(null);
    });
    return () => {
      alive = false;
      off();
    };
  }, [refreshProfile, refreshReference]);

  // Background loop while the app is in the foreground: timers, demo simulator, unread counts.
  useEffect(() => {
    if (!session) return;
    let active = AppState.currentState === 'active';
    let cancelled = false;
    const loop = async () => {
      if (cancelled || !active) return;
      try {
        await backend.tick();
        if (settings.betaToolsEnabled) await runDemoStep(backend, session.userId);
      } catch {
        /* the next pass will retry */
      }
      refreshUnread();
    };
    loop();
    const iv = setInterval(loop, DEMO_INTERVAL);
    const sub = AppState.addEventListener('change', (st) => {
      active = st === 'active';
      if (active) loop();
    });
    const unsub = backend.subscribe(() => refreshUnread());
    return () => {
      cancelled = true;
      clearInterval(iv);
      sub.remove();
      unsub();
    };
  }, [session, settings.betaToolsEnabled, refreshUnread]);

  return <Ctx.Provider value={{ ready, session, profile, settings, categories, unread, refreshProfile, refreshUnread, refreshReference }}>{children}</Ctx.Provider>;
}
