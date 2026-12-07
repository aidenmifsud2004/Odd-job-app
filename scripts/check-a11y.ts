/**
 * Accessibility check of the implemented colour themes.
 * Run with: npm run test:a11y   (add --write to refresh the table in ACCESSIBILITY.md)
 *
 * 1. WCAG 2.2 AA contrast for every text / control colour pair the UI uses:
 *    normal text ≥ 4.5:1, large text and meaningful graphics ≥ 3:1.
 * 2. Colour-vision deficiency simulation (Machado, Oliveira & Fernandes 2009,
 *    full severity) for protanopia, deuteranopia and tritanopia, plus
 *    achromatopsia for reduced colour perception. Contrast must still hold
 *    after simulation, and status colours are reported by how far apart they
 *    look (ΔE). Status meaning never relies on colour alone: badges and notices
 *    always carry a text label and an icon (checked below in the source).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { PALETTES, type Palette, type ThemeId } from '../src/theme/palettes';

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const s = h.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as RGB;
};
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLin = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const lin = (c: RGB) => c.map(toLin) as RGB;
const lum = (c: RGB) => {
  const [r, g, b] = lin(c);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: RGB, b: RGB) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const MATRICES: Record<string, number[][]> = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
type Vision = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'achromatopsia';
const VISIONS: Vision[] = ['normal', 'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
function simulate(c: RGB, v: Vision): RGB {
  if (v === 'normal') return c;
  const l = lin(c);
  if (v === 'achromatopsia') {
    const y = 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
    return [y, y, y].map((x) => fromLin(clamp(x))) as RGB;
  }
  const m = MATRICES[v];
  return m.map((row) => fromLin(clamp(row[0] * l[0] + row[1] * l[1] + row[2] * l[2]))) as RGB;
}
function lab(c: RGB): RGB {
  const [r, g, b] = lin(c);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const deltaE = (a: RGB, b: RGB) => {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

/** Every foreground/background pair the interface draws. min = required ratio. */
type Pair = { fg: keyof Palette; bg: keyof Palette; min: 4.5 | 3; use: string };
const TEXT_BGS: (keyof Palette)[] = ['background', 'backgroundDeep', 'surface', 'surfacePressed', 'field', 'selectedSurface'];
const PAIRS: Pair[] = [
  ...(['text', 'textSecondary', 'textMuted', 'primaryDark'] as const).flatMap((fg) => TEXT_BGS.map((bg) => ({ fg, bg, min: 4.5 as const, use: 'text' }))),
  { fg: 'text', bg: 'primarySoft', min: 4.5, use: 'notice text' },
  { fg: 'primaryDark', bg: 'primarySoft', min: 4.5, use: 'secondary button, chips' },
  { fg: 'primaryDark', bg: 'primarySoftPressed', min: 4.5, use: 'secondary button (pressed)' },
  { fg: 'onPrimary', bg: 'primary', min: 4.5, use: 'primary button, selected chip' },
  { fg: 'onPrimary', bg: 'primaryPressed', min: 4.5, use: 'primary button (pressed)' },
  { fg: 'bubbleMeta', bg: 'primary', min: 4.5, use: 'own chat bubble time' },
  { fg: 'text', bg: 'neutralSoft', min: 4.5, use: 'neutral badge' },
  { fg: 'textSecondary', bg: 'mutedSoft', min: 4.5, use: 'muted badge' },
  { fg: 'success', bg: 'successSoft', min: 4.5, use: 'success badge / notice' },
  { fg: 'success', bg: 'surface', min: 4.5, use: 'success text' },
  { fg: 'warning', bg: 'warningSoft', min: 4.5, use: 'warning badge / notice' },
  { fg: 'warning', bg: 'surface', min: 4.5, use: 'warning text' },
  { fg: 'danger', bg: 'dangerSoft', min: 4.5, use: 'error badge, danger button' },
  { fg: 'danger', bg: 'dangerSoftPressed', min: 4.5, use: 'danger button (pressed)' },
  { fg: 'danger', bg: 'surface', min: 4.5, use: 'error text' },
  { fg: 'danger', bg: 'background', min: 4.5, use: 'error text' },
  { fg: 'danger', bg: 'field', min: 4.5, use: 'error under text box' },
  { fg: 'text', bg: 'successSoft', min: 4.5, use: 'notice body' },
  { fg: 'text', bg: 'warningSoft', min: 4.5, use: 'notice body' },
  { fg: 'text', bg: 'dangerSoft', min: 4.5, use: 'notice body' },
  { fg: 'onToast', bg: 'toast', min: 4.5, use: 'toast' },
  { fg: 'onSuccess', bg: 'success', min: 4.5, use: 'tick on success circle' },
  { fg: 'toastErrorIcon', bg: 'toast', min: 3, use: 'toast error icon' },
  { fg: 'primary', bg: 'surface', min: 3, use: 'icons, active tab, focus ring' },
  { fg: 'primary', bg: 'background', min: 3, use: 'icons, Post a job button' },
  { fg: 'borderStrong', bg: 'field', min: 3, use: 'text box outline' },
  { fg: 'borderStrong', bg: 'surface', min: 3, use: 'outline button / chip outline' },
  { fg: 'borderStrong', bg: 'background', min: 3, use: 'outline button on page' },
  { fg: 'textSecondary', bg: 'surface', min: 3, use: 'inactive tab icon' },
];

const STATUS: (keyof Palette)[] = ['primaryDark', 'success', 'warning', 'danger'];

let failures = 0;
const lines: string[] = [];
for (const id of Object.keys(PALETTES) as ThemeId[]) {
  const p = PALETTES[id];
  let worst = Infinity;
  let worstLabel = '';
  const simWorst: Record<string, number> = {};
  for (const v of VISIONS) {
    for (const pair of PAIRS) {
      const r = ratio(simulate(hex(p[pair.fg] as string), v), simulate(hex(p[pair.bg] as string), v));
      if (r < pair.min) {
        failures++;
        console.error(`✗ ${id} [${v}] ${String(pair.fg)} on ${String(pair.bg)} (${pair.use}): ${r.toFixed(2)} < ${pair.min}`);
      }
      if (v === 'normal' && r / pair.min < worst) {
        worst = r / pair.min;
        worstLabel = `${String(pair.fg)} on ${String(pair.bg)} ${r.toFixed(2)}:1 (needs ${pair.min})`;
      }
      simWorst[v] = Math.min(simWorst[v] ?? Infinity, r / pair.min);
    }
  }
  // How distinct the status colours look from each other under each vision type.
  const de: Record<string, number> = {};
  for (const v of VISIONS) {
    let m = Infinity;
    for (let i = 0; i < STATUS.length; i++)
      for (let j = i + 1; j < STATUS.length; j++) m = Math.min(m, deltaE(simulate(hex(p[STATUS[i]] as string), v), simulate(hex(p[STATUS[j]] as string), v)));
    de[v] = m;
  }
  lines.push(
    `| ${id} | ${PAIRS.length} pairs × ${VISIONS.length} visions | ${worstLabel} | ${VISIONS.slice(1).map((v) => (simWorst[v] >= 1 ? 'pass' : 'FAIL')).join(' / ')} | ${VISIONS.map((v) => de[v].toFixed(0)).join(' / ')} |`,
  );
  console.log(`${id}: tightest pair ${worstLabel}; status ΔE (normal/prot/deut/trit/achro) ${VISIONS.map((v) => de[v].toFixed(0)).join('/')}`);
}

// Colour is never the only signal: every status tone has a default icon, and badges always show text.
const badge = readFileSync('src/components/ui/Badge.tsx', 'utf8');
for (const tone of ['success', 'warning', 'danger']) {
  if (!new RegExp(`${tone}:\\s*{[^}]*icon:`).test(badge)) {
    failures++;
    console.error(`✗ Badge tone "${tone}" has no default icon (status must not rely on colour alone)`);
  }
}

const table = [
  '| Theme | Checked | Tightest pair (normal vision) | Contrast after simulation (prot / deut / trit / achro) | Smallest ΔE between status colours (normal / prot / deut / trit / achro) |',
  '|---|---|---|---|---|',
  ...lines,
].join('\n');
if (process.argv.includes('--write')) {
  const doc = readFileSync('ACCESSIBILITY.md', 'utf8');
  writeFileSync('ACCESSIBILITY.md', doc.replace(/<!-- results:start -->[\s\S]*<!-- results:end -->/, `<!-- results:start -->\n${table}\n<!-- results:end -->`));
  console.log('Updated ACCESSIBILITY.md');
}
if (failures) {
  console.error(`\n${failures} accessibility problem(s).`);
  process.exit(1);
}
console.log(`\nAll themes pass: ${PAIRS.length} colour pairs × ${VISIONS.length} vision types × ${Object.keys(PALETTES).length} themes.`);
