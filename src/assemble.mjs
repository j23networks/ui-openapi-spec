// Turn extracted operation objects into an OpenAPI 3.1 document for one group.
import crypto from 'node:crypto';

const REASON = {
  '200': 'OK', '201': 'Created', '202': 'Accepted', '204': 'No Content',
  '400': 'Bad Request', '401': 'Unauthorized', '403': 'Forbidden', '404': 'Not Found',
  '409': 'Conflict', '422': 'Unprocessable Entity', '429': 'Too Many Requests',
  '500': 'Internal Server Error', '502': 'Bad Gateway', '503': 'Service Unavailable',
};

const DISPLAY = {
  'site-manager': 'Site Manager',
  'network': 'Network',
  'protect': 'Protect',
  'mobility': 'Mobility',
};

const opId = slug => slug
  .replace(/\.ansible$/, '')
  .replace(/[^a-zA-Z0-9]+(.)/g, (_, c) => c.toUpperCase())
  .replace(/^(.)/, (_, c) => c.toLowerCase());

// strip vendor keys we used internally, recursively
function clean(schema) {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema)) return schema.map(clean);
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'x-schema-name') continue;
    if (k === 'required' && Array.isArray(v) && v.length === 0) continue;
    out[k] = clean(v);
  }
  return out;
}

const hash = obj => crypto.createHash('sha1').update(JSON.stringify(obj)).digest('hex').slice(0, 8);

export function assemble(group, version, ops) {
  const display = DISPLAY[group] || group;
  const paths = {};
  const components = {}; // name -> schema   (deduped named objects)
  const nameHashes = {}; // name -> hash of canonical def

  // Hoist named object schemas (x-schema-name) into components/schemas when shape is consistent.
  const register = (schema) => {
    if (!schema || typeof schema !== 'object') return schema;
    if (Array.isArray(schema)) return schema.map(register);
    let self = schema;
    if (schema.properties) {
      const props = {};
      for (const [k, v] of Object.entries(schema.properties)) props[k] = register(v);
      self = { ...schema, properties: props };
    }
    if (schema.items) self = { ...self, items: register(schema.items) };
    const name = schema['x-schema-name'];
    if (name) {
      const defBody = clean({ ...self, 'x-schema-name': undefined });
      const h = hash(defBody);
      let refName = name;
      if (nameHashes[name] && nameHashes[name] !== h) refName = `${name} (${h})`; // disambiguate true collisions
      if (!components[refName]) { components[refName] = defBody; nameHashes[name] = nameHashes[name] || h; }
      const { description } = self;
      return description ? { $ref: `#/components/schemas/${refName}`, description } : { $ref: `#/components/schemas/${refName}` };
    }
    return self;
  };

  for (const op of ops) {
    if (!op.method || !op.path) continue; // concept page
    const method = op.method.toLowerCase();
    const item = (paths[op.path] = paths[op.path] || {});
    const operation = {
      operationId: opId(op.slug || op.title || op.path),
      summary: op.title || undefined,
      description: op.description || undefined,
      tags: [display],
    };
    const params = [...(op.pathParams || []), ...(op.queryParams || [])]
      .map(p => ({ ...p, schema: clean(p.schema) }));
    if (params.length) operation.parameters = params;

    if (op.requestBody && Object.keys(op.requestBody.properties || {}).length) {
      operation.requestBody = {
        required: true,
        content: { 'application/json': { schema: register(op.requestBody) } },
      };
    }

    const responses = {};
    for (const [code, r] of Object.entries(op.responses || {})) {
      const resp = { description: REASON[code] || 'Response' };
      if (r.schema && Object.keys(r.schema.properties || {}).length) {
        resp.content = { [r.mime || 'application/json']: { schema: register(r.schema) } };
      }
      responses[code] = resp;
    }
    if (!Object.keys(responses).length) responses['200'] = { description: 'OK' };
    operation.responses = responses;
    item[method] = operation;
  }

  const doc = {
    openapi: '3.1.0',
    info: {
      title: `UniFi ${display} API`,
      version,
      description: `OpenAPI 3.1 specification for the UniFi ${display} API, extracted from https://developer.ui.com/${group}.`,
    },
    servers: [
      group === 'site-manager' || group === 'mobility'
        ? { url: 'https://api.ui.com' }
        : {
            url: 'https://{host}/proxy/network/integration',
            variables: {
              host: {
                default: 'unifi.local',
                description: 'Hostname or IP address of your UniFi console/gateway, e.g. 192.168.1.1 or unifi.example.com.',
              },
            },
          },
    ],
    security: [{ apiKey: [] }],
    paths,
    components: {
      securitySchemes: { apiKey: { type: 'apiKey', in: 'header', name: 'X-API-Key' } },
      schemas: Object.fromEntries(Object.entries(components).sort(([a], [b]) => a.localeCompare(b))),
    },
  };
  return doc;
}
