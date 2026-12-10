// Regenerates src/theme/chess-theme.css with the UI library's own theme generator.
// The generator lives in the (unpublished) UI repo, so point at a local clone:
//   UI_REPO=/path/to/thehoperitual-ui node scripts/generate-theme.mjs
// It bundles projects/core/theme with esbuild into a temp dir (nothing is copied into this repo),
// runs generateTheme({ primary: '#00bcd4', secondary: '#aeea00' }) + themeToCss, writes the CSS and
// prints the auditTheme() contrast results (exit code 1 if any check fails).
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const repo = process.env.UI_REPO ?? process.argv[2];
if (!repo) {
  console.error('Set UI_REPO (or pass as the first argument) to a clone of thehoperitual-ui');
  process.exit(2);
}
const out = resolve(import.meta.dirname, '../src/theme/chess-theme.css');
const tmp = mkdtempSync(join(tmpdir(), 'chess-theme-'));
const bundle = join(tmp, 'theme.mjs');
await build({
  entryPoints: [join(repo, 'projects/core/theme/index.ts')],
  bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'error',
});
const { generateTheme, themeToCss, auditTheme } = await import(pathToFileURL(bundle).href);
const theme = generateTheme({ primary: '#00bcd4', secondary: '#aeea00' });
writeFileSync(out, themeToCss(theme));
const checks = auditTheme(theme);
const failed = checks.filter((c) => !c.pass);
console.log(`wrote ${out}; ${checks.length} contrast checks, ${failed.length} failing`);
for (const c of failed) {
  console.log(`FAIL [${c.mode}] ${c.label}: ${c.foreground} on ${c.background} = ${c.ratio.toFixed(2)} (need ${c.required})`);
}
process.exit(failed.length ? 1 : 0);
