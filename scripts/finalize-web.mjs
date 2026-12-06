/**
 * Runs after `expo export --platform web`. Prepares dist/ for static hosting:
 *  • fills in the base path in index.html and the web app manifest,
 *  • copies index.html to 404.html so deep links (e.g. /job/123) open the app
 *    on hosts without rewrites, such as GitHub Pages,
 *  • adds .nojekyll so folders starting with "_" (like _expo) are served.
 *
 *   EXPO_BASE_URL=/Odd-job-app node scripts/finalize-web.mjs
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const dist = 'dist';
const base = (process.env.EXPO_BASE_URL || '').replace(/\/+$/, '');
if (!existsSync(`${dist}/index.html`)) {
  console.error('dist/index.html not found — run `npx expo export --platform web` first.');
  process.exit(1);
}
for (const file of ['index.html', 'manifest.webmanifest']) {
  const p = `${dist}/${file}`;
  if (existsSync(p)) writeFileSync(p, readFileSync(p, 'utf8').replaceAll('%BASE_URL%', base));
}
copyFileSync(`${dist}/index.html`, `${dist}/404.html`);
writeFileSync(`${dist}/.nojekyll`, '');
const mode = process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ? 'shared beta (Supabase)' : 'demo mode (data stays on each device)';
console.log(`Web app ready in dist/ — base path "${base || '/'}", ${mode}.`);
