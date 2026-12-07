/**
 * Work that must finish before the web app reloads itself (after an appearance
 * change or when a new version is installed) or is hidden/closed — e.g. writing
 * demo-mode data that is waiting to be saved. Nothing here may be slow.
 */
const hooks = new Set<() => void>();

export function onBeforeReload(fn: () => void): () => void {
  hooks.add(fn);
  return () => hooks.delete(fn);
}

export function runBeforeReload() {
  hooks.forEach((fn) => {
    try {
      fn();
    } catch {
      // Never block a reload.
    }
  });
}

/** Reload the web app safely (saves pending data first). */
export function reloadApp() {
  runBeforeReload();
  if (typeof window !== 'undefined') window.location.reload();
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  // iPhone home-screen apps can be closed at any time once hidden: save straight away.
  window.addEventListener('pagehide', runBeforeReload);
  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState === 'hidden') runBeforeReload();
  });
}
