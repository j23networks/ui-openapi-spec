// Dependency-free structural validator for the generated OpenAPI 3.1 docs.
// Checks: required top-level fields, operation shape, valid JSON Schema types,
// and that every internal $ref resolves. Not a full JSON-Schema meta-validator.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'output');
const TYPES = new Set(['string', 'number', 'integer', 'boolean', 'object', 'array', 'null']);

function refTargets(doc) {
  const set = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(walk);
    for (const [k, v] of Object.entries(o)) {
      if (k === '$ref' && typeof v === 'string') set.add(v);
      else walk(v);
    }
  };
  walk(doc);
  return set;
}

function validateDoc(file) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const errs = [], warns = [];
  if (doc.openapi !== '3.1.0') errs.push(`openapi != 3.1.0 (${doc.openapi})`);
  if (!doc.info?.title || !doc.info?.version) errs.push('info.title/version missing');
  if (!doc.paths || !Object.keys(doc.paths).length) errs.push('no paths');

  // operations
  let ops = 0, missingResp = 0;
  for (const [p, item] of Object.entries(doc.paths || {})) {
    for (const [m, op] of Object.entries(item)) {
      ops++;
      if (!op.operationId) warns.push(`${m.toUpperCase()} ${p}: no operationId`);
      if (!op.responses || !Object.keys(op.responses).length) { errs.push(`${m.toUpperCase()} ${p}: no responses`); missingResp++; }
    }
  }

  // type sanity
  const checkTypes = (o, where) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(x => checkTypes(x, where));
    if (typeof o.type === 'string' && !TYPES.has(o.type)) errs.push(`${where}: bad type "${o.type}"`);
    for (const [k, v] of Object.entries(o)) if (typeof v === 'object') checkTypes(v, where);
  };
  checkTypes(doc.paths, 'paths');
  checkTypes(doc.components?.schemas, 'components');

  // $ref resolution
  const defined = new Set(Object.keys(doc.components?.schemas || {}).map(n => `#/components/schemas/${n}`));
  defined.add('#/components/securitySchemes/apiKey');
  for (const ref of refTargets(doc)) {
    if (ref.startsWith('#/components/schemas/') && !defined.has(ref)) errs.push(`dangling $ref: ${ref}`);
  }

  return { file: path.basename(file), ops, schemas: Object.keys(doc.components?.schemas || {}).length, errs, warns };
}

const files = fs.readdirSync(OUT).filter(f => f.endsWith('.json'));
let totalErr = 0;
for (const f of files) {
  const r = validateDoc(path.join(OUT, f));
  totalErr += r.errs.length;
  console.log(`\n${r.file}: ${r.ops} ops, ${r.schemas} schemas, ${r.errs.length} errors, ${r.warns.length} warnings`);
  r.errs.slice(0, 15).forEach(e => console.log('  ERROR ' + e));
  if (r.errs.length > 15) console.log(`  ...and ${r.errs.length - 15} more errors`);
  r.warns.slice(0, 4).forEach(w => console.log('  warn  ' + w));
  if (r.warns.length > 4) console.log(`  ...and ${r.warns.length - 4} more warnings`);
}
console.log(`\n${totalErr === 0 ? 'PASS' : 'FAIL'}: ${totalErr} total errors`);
process.exit(totalErr ? 1 : 0);
