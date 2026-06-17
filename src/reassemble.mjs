// Rebuild output/*.json from the cached per-endpoint extractions, without a browser.
// Use after editing assemble.mjs; for a fresh extraction run src/crawl.mjs instead.
import fs from 'node:fs';
import path from 'node:path';
import { assemble } from './assemble.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const CACHE = path.join(ROOT, 'cache');
const OUT = path.join(ROOT, 'output');
const groups = ['site-manager', 'network', 'protect', 'mobility'];

for (const g of groups) {
  const dir = path.join(CACHE, g);
  if (!fs.existsSync(dir)) { console.log(`${g}: no cache, skipped`); continue; }
  const ops = fs.readdirSync(dir).filter(f => f.endsWith('.json'))
    .map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const version = ops.map(o => (o.url.match(new RegExp(`/${g}/([^/]+)/`)) || [])[1]).find(Boolean) || 'unknown';
  const doc = assemble(g, version, ops);
  fs.writeFileSync(path.join(OUT, `${g}.json`), JSON.stringify(doc, null, 2));
  const n = Object.values(doc.paths).reduce((a, i) => a + Object.keys(i).length, 0);
  console.log(`${g}: ${n} ops, ${Object.keys(doc.components.schemas).length} schemas (v${version})`);
}
