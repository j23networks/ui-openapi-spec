// Orchestrator: enumerate groups, extract every endpoint (resumable cache), assemble OpenAPI.
import fs from 'node:fs';
import path from 'node:path';
import { connect } from './cdp.mjs';
import { GROUPS, enumerateGroup } from './groups.mjs';
import { extractOne } from './extractOne.mjs';
import { assemble } from './assemble.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const CACHE = path.join(ROOT, 'cache');
const OUT = path.join(ROOT, 'output');
fs.mkdirSync(OUT, { recursive: true });

const only = process.argv.slice(2); // optional group keys to restrict
const groups = only.length ? GROUPS.filter(g => only.includes(g.key)) : GROUPS;

const client = await connect();
try {
  for (const group of groups) {
    console.log(`\n=== GROUP ${group.key} ===`);
    const { version, endpoints } = await enumerateGroup(client, group);
    console.log(`version ${version}, ${endpoints.length} nav links`);
    const cacheDir = path.join(CACHE, group.key);
    fs.mkdirSync(cacheDir, { recursive: true });

    const ops = [];
    let i = 0;
    for (const ep of endpoints) {
      i++;
      const cacheFile = path.join(cacheDir, `${ep.slug}.json`);
      if (fs.existsSync(cacheFile)) {
        ops.push(JSON.parse(fs.readFileSync(cacheFile, 'utf8')));
        process.stdout.write(`  [${i}/${endpoints.length}] ${ep.slug} (cached)\n`);
        continue;
      }
      try {
        const op = await extractOne(client, ep.href);
        op.slug = ep.slug;
        fs.writeFileSync(cacheFile, JSON.stringify(op, null, 2));
        ops.push(op);
        process.stdout.write(`  [${i}/${endpoints.length}] ${ep.slug} -> ${op.method || '(concept)'} ${op.path || ''}\n`);
      } catch (e) {
        process.stdout.write(`  [${i}/${endpoints.length}] ${ep.slug} FAILED: ${e.message}\n`);
      }
    }

    const doc = assemble(group.key, version, ops);
    const endpointCount = Object.values(doc.paths).reduce((n, item) => n + Object.keys(item).length, 0);
    fs.writeFileSync(path.join(OUT, `${group.key}.json`), JSON.stringify(doc, null, 2));
    console.log(`  wrote output/${group.key}.json  (${endpointCount} operations, ${Object.keys(doc.components.schemas).length} components)`);
  }
} finally {
  client.close();
}
