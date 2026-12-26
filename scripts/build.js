// The site is plain static files in public/, so there is nothing to compile yet.
// This fails the deploy if index.html is missing or links to a local file that doesn't exist.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', 'public');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="(\/[^/"#?][^"#?]*)/g)].map((m) => m[1]);
const missing = refs.filter((ref) => !existsSync(join(root, ref)));

if (missing.length) {
  console.error(`Missing files referenced by index.html: ${missing.join(', ')}`);
  process.exit(1);
}
console.log(`Build OK (${refs.length} local reference(s) checked)`);
