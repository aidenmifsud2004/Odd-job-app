/**
 * Runs after `expo export --platform web`. Prepares dist/ for static hosting:
 *  • fills in the base path in index.html and the web app manifest,
 *  • copies index.html to 404.html so deep links (e.g. /job/123) open the app
 *    on hosts without rewrites, such as GitHub Pages,
 *  • adds .nojekyll so folders starting with "_" (like _expo) are served,
 *  • stamps a build id into index.html and writes version.json, so open copies
 *    of the app (including iPhone home-screen apps) can notice a new version
 *    and reload — see src/services/updates.ts.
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
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const build = `${version}-${(process.env.GITHUB_SHA || 'local').slice(0, 8)}-${Date.now().toString(36)}`;
for (const file of ['index.html', 'manifest.webmanifest']) {
  const p = `${dist}/${file}`;
  if (existsSync(p)) writeFileSync(p, readFileSync(p, 'utf8').replaceAll('%BASE_URL%', base).replaceAll('%BUILD_ID%', build));
}
writeFileSync(`${dist}/version.json`, JSON.stringify({ build, version }) + '\n');
copyFileSync(`${dist}/index.html`, `${dist}/404.html`);
writeFileSync(`${dist}/.nojekyll`, '');
const mode = process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ? 'shared beta (Supabase)' : 'demo mode (data stays on each device)';
console.log(`Web app ${build} ready in dist/ — base path "${base || '/'}", ${mode}.`);
