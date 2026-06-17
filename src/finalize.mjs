// Convert per-group OpenAPI JSON to YAML and emit a combined bundle.
import fs from 'node:fs';
import path from 'node:path';
import { dump } from './yaml.mjs';
const yaml = { dump: (o) => dump(o) };

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'output');
const groups = ['site-manager', 'network', 'protect', 'mobility'];

const docs = {};
for (const g of groups) {
  const f = path.join(OUT, `${g}.json`);
  if (!fs.existsSync(f)) continue;
  const doc = JSON.parse(fs.readFileSync(f, 'utf8'));
  docs[g] = doc;
  fs.writeFileSync(path.join(OUT, `${g}.yaml`), yaml.dump(doc));
}

// Combined bundle: namespace component schemas per group to avoid collisions across groups.
const combined = {
  openapi: '3.1.0',
  info: { title: 'UniFi APIs (combined)', version: '1.0.0',
    description: 'Combined OpenAPI 3.1 spec for UniFi Site Manager, Network, Protect, and Mobility APIs. Extracted from developer.ui.com. Each operation carries its own `servers` entry; the root servers below are fallbacks for tools that ignore operation-level servers.' },
  servers: [
    { url: 'https://api.ui.com' },
    { url: 'https://{host}/proxy/network/integration',
      variables: { host: { default: 'unifi.local', description: 'Hostname or IP of your UniFi console/gateway (Network & Protect only).' } } },
  ],
  security: [{ apiKey: [] }],
  paths: {},
  components: { securitySchemes: { apiKey: { type: 'apiKey', in: 'header', name: 'X-API-Key' } }, schemas: {} },
};
const collisions = [];
for (const [g, doc] of Object.entries(docs)) {
  const prefix = g.replace(/-/g, '_') + '__';
  const rewrite = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(rewrite);
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === '$ref' && typeof v === 'string' && v.startsWith('#/components/schemas/'))
        out[k] = v.replace('#/components/schemas/', `#/components/schemas/${prefix}`);
      else out[k] = rewrite(v);
    }
    return out;
  };
  const server = doc.servers; // attach per-operation so the combined doc keeps each API's base URL
  for (const [p, item] of Object.entries(doc.paths)) {
    const target = (combined.paths[p] = combined.paths[p] || {});
    for (const [method, op] of Object.entries(item)) {
      const operation = rewrite({ ...op, servers: server });
      if (target[method]) { collisions.push(`${method.toUpperCase()} ${p} (${g} collapsed; kept earlier group)`); continue; }
      target[method] = operation;
    }
  }
  for (const [name, sch] of Object.entries(doc.components.schemas || {}))
    combined.components.schemas[prefix + name] = rewrite(sch);
}
fs.writeFileSync(path.join(OUT, 'unifi-combined.json'), JSON.stringify(combined, null, 2));
fs.writeFileSync(path.join(OUT, 'unifi-combined.yaml'), yaml.dump(combined));

const stats = Object.entries(docs).map(([g, d]) =>
  `${g}: ${Object.values(d.paths).reduce((n, i) => n + Object.keys(i).length, 0)} ops, ${Object.keys(d.components.schemas || {}).length} schemas`);
console.log('Finalized:\n  ' + stats.join('\n  '));
const combinedOps = Object.values(combined.paths).reduce((n, i) => n + Object.keys(i).length, 0);
console.log(`  combined: ${Object.keys(combined.paths).length} paths, ${combinedOps} ops, ${Object.keys(combined.components.schemas).length} schemas`);
if (collisions.length) {
  console.log(`  ${collisions.length} cross-group duplicate path+method collapsed in combined bundle (per-group specs keep both):`);
  collisions.forEach(c => console.log('    - ' + c));
}
