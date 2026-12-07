/**
 * Web update check (GitHub Pages and other static hosts).
 *
 * Every web build writes `version.json` and stamps the same build id into
 * index.html (see scripts/finalize-web.mjs). The app compares the two without
 * using the browser cache. If a newer build is online, reloading picks it up.
 * A reload keeps everything saved on the device (localStorage), so drafts,
 * settings and demo data survive.
 *
 * There is no service worker, so nothing else can serve an old copy.
 */
import { Platform } from 'react-native';

export interface BuildInfo {
  build: string;
  version: string;
}

/** The build id of the page that is running, or null outside a web build. */
export function runningBuild(): string | null {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  const b = document.querySelector('meta[name="oddjob-build"]')?.getAttribute('content') || '';
  return b && !b.startsWith('%') ? b : null; // "%BUILD_ID%" means a development server
}

/** Base path, e.g. "/Odd-job-app", from the manifest link that finalize-web filled in. */
function basePath(): string {
  const href = document.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? '/manifest.webmanifest';
  return href.replace(/\/manifest\.webmanifest$/, '');
}

/** Fetches the latest build info, bypassing every cache. Null if offline or unavailable. */
export async function latestBuild(): Promise<BuildInfo | null> {
  if (runningBuild() == null) return null;
  try {
    const res = await fetch(`${basePath()}/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const j = (await res.json()) as Partial<BuildInfo>;
    return typeof j.build === 'string' && j.build ? { build: j.build, version: String(j.version ?? '') } : null;
  } catch {
    return null;
  }
}

const TRIED_KEY = 'oddjob.update.tried';

/** True if we already reloaded for this build in this session (avoids a reload loop while the host's cache catches up). */
export function alreadyTried(build: string): boolean {
  try {
    return sessionStorage.getItem(TRIED_KEY) === build;
  } catch {
    return false;
  }
}

/**
 * Loads the new version. Refreshes the cached page first so iPhone Safari and
 * home-screen apps don't reopen the old copy, then reloads. Saved data is kept.
 */
export async function applyUpdate(build: string) {
  try {
    sessionStorage.setItem(TRIED_KEY, build);
  } catch {}
  try {
    await fetch(window.location.pathname + window.location.search, { cache: 'reload' });
    await fetch(`${basePath()}/`, { cache: 'reload' });
  } catch {}
  window.location.reload();
}
