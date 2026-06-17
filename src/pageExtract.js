// In-page extraction logic for developer.ui.com (Next.js SchemaViewer).
// Injected verbatim into the page; defines window.__UIEXT with all helpers.
// Exported as a string so the CDP driver can Runtime.evaluate it.

export const INJECT = `(() => {
  const Q = (sel, root=document) => [...root.querySelectorAll(sel)];
  const txt = (el) => el ? el.textContent.trim() : '';
  // styled-component class fragments are stable; match by prefix to survive hash changes
  const C = {
    row:   '[class*=SchemaViewer__PropertyRow-]',
    left:  '[class*=SchemaViewer__PropertyLeft-]',
    right: '[class*=SchemaViewer__PropertyRight-]',
    name:  '[class*=SchemaViewer__PropertyName-]',
    type:  '[class*=SchemaViewer__PropertyType-]',
    req:   '[class*=SchemaViewer__RequiredBadge-]',
    disc:  '[class*=SchemaViewer__PropertyDiscriminator-]',
    radio: '[class*=SchemaViewer__Radio-]',
    tree:  '[class*=SchemaViewer__SchemaTree-]',
    container: '[class*=SchemaViewer__Container-]',
    expand: '[class*=SchemaViewer__ExpandButton-]',
    reqHeader: '[class*=RequestSection__SchemaHeader-]',
    reqSection: '[class*=RequestSection__Section-]',
    methodBadge: '[class*=EndpointPath__MethodBadge-]',
    path: '[class*=EndpointPath__Path-]',
    h1: 'h1[class*=StyledMDXComponents__StyledH1-]',
    desc: '[class*=EndpointDescription__Section-]',
    respSection: '[class*=ResponseSection__Section-]',
    respDesc: '[class*=ResponseSection__Description-]',
    respPanel: '[class*=ResponseSection__TabPanel-]',
    respTabBtn: '[class*=ResponseSection__TabsContainer-] button',
  };

  function scalar(t) {
    t = t.toLowerCase();
    if (t.startsWith('integer')) return 'integer';
    if (t.startsWith('number')) return 'number';
    if (t.startsWith('boolean')) return 'boolean';
    if (t.startsWith('string')) return 'string';
    return 'string';
  }

  // Parse a single PropertyRow -> {name, required, depth, schema}
  function parseRow(row, depth) {
    const name = txt(row.querySelector(C.name));
    const required = !!row.querySelector(C.req);
    const right = row.querySelector(C.right);
    const typeText = txt(row.querySelector(C.type)) || (right ? txt(right).split('\\n')[0] : 'string');

    // enum: discriminator radios OR "Enum: a, b, c" text
    let enums = Q(C.radio, row).map(l => l.textContent.trim()).filter(Boolean);
    if (!enums.length && right) {
      const m = txt(right).match(/Enum:\\s*([^\\n]+)/i);
      if (m) enums = m[1].split(',').map(s => s.trim()).filter(Boolean);
    }

    // description: PropertyRight text minus type span and discriminator block and Enum line
    let description = '';
    if (right) {
      const clone = right.cloneNode(true);
      clone.querySelectorAll(C.type + ',' + C.disc).forEach(e => e.remove());
      description = clone.textContent.replace(/Enum:[^\\n]*/i, '').trim();
    }

    // build schema for this node
    let schema = {};
    const lower = typeText.toLowerCase();
    if (lower.startsWith('array')) {
      const itemPart = typeText.replace(/^array of\\s*/i, '').trim();
      schema = { type: 'array' };
      if (/^object/i.test(itemPart)) schema.items = { type: 'object', properties: {} };
      else schema.items = { type: scalar(itemPart || 'string') };
    } else if (lower.startsWith('object')) {
      schema = { type: 'object', properties: {} };
      const tm = typeText.match(/\\(([^)]+)\\)/);
      if (tm) schema['x-schema-name'] = tm[1].trim();
    } else {
      schema = { type: scalar(typeText) };
    }
    if (enums.length) {
      const target = schema.type === 'array' ? schema.items : schema;
      target.enum = enums;
    }
    if (description) schema.description = description;
    return { name, required, depth, schema };
  }

  // Compute depth of each row from horizontal indentation of its PropertyName
  function rowsWithDepth(container) {
    const rows = Q(C.row, container);
    const lefts = rows.map(r => {
      const n = r.querySelector(C.name);
      return n ? Math.round(n.getBoundingClientRect().left) : null;
    });
    const valid = lefts.filter(x => x != null);
    if (!valid.length) return [];
    const base = Math.min(...valid);
    const uniq = [...new Set(valid)].sort((a, b) => a - b);
    let step = 40;
    for (let i = 1; i < uniq.length; i++) { const d = uniq[i] - uniq[i-1]; if (d > 6) { step = d; break; } }
    return rows.map((r, i) => parseRow(r, lefts[i] == null ? 0 : Math.round((lefts[i] - base) / step)));
  }

  // Build a JSON Schema object tree from a SchemaViewer container
  function parseTree(container) {
    const nodes = rowsWithDepth(container);
    const root = { type: 'object', properties: {}, required: [] };
    const stack = [{ depth: -1, holder: root }];
    for (const node of nodes) {
      while (stack.length > 1 && stack[stack.length-1].depth >= node.depth) stack.pop();
      const holder = stack[stack.length-1].holder; // an object schema accepting properties
      if (holder.type === 'object') {
        holder.properties = holder.properties || {};
        holder.properties[node.name] = node.schema;
        if (node.required) (holder.required = holder.required || []).push(node.name);
      }
      // determine the holder this node exposes to its children
      let childHolder = node.schema;
      if (node.schema.type === 'array') childHolder = node.schema.items;
      stack.push({ depth: node.depth, holder: childHolder });
    }
    if (root.required && !root.required.length) delete root.required;
    return root;
  }

  // top-level params (path/query) -> array of OpenAPI parameter objects
  function parseParams(container, where) {
    const root = parseTree(container);
    const out = [];
    for (const [name, sch] of Object.entries(root.properties || {})) {
      const required = (root.required || []).includes(name) || where === 'path';
      const p = { name, in: where, required, schema: {} };
      const { description, ...rest } = sch;
      if (description) p.description = description;
      p.schema = rest;
      out.push(p);
    }
    return out;
  }

  window.__UIEXT = {
    C,
    expandAll() {
      let n = 0;
      Q(C.expand).forEach(b => { if (b.textContent.trim() === 'Expand') { b.click(); n++; } });
      return n;
    },
    meta() {
      return {
        method: txt(document.querySelector(C.methodBadge)),
        path: txt(document.querySelector(C.path)),
        title: txt(document.querySelector(C.h1)),
        description: txt(document.querySelector(C.desc)),
      };
    },
    request() {
      const headers = Q(C.reqHeader);
      const res = { pathParams: [], queryParams: [], requestBody: null };
      for (const h of headers) {
        const label = h.textContent.trim().toLowerCase();
        // the schema container is the next sibling element
        let cont = h.nextElementSibling;
        while (cont && !cont.matches(C.container)) cont = cont.nextElementSibling;
        if (!cont) continue;
        if (label.includes('path parameter')) res.pathParams = parseParams(cont, 'path');
        else if (label.includes('query parameter')) res.queryParams = parseParams(cont, 'query');
        else if (label.includes('request body')) res.requestBody = parseTree(cont);
      }
      return res;
    },
    responseTabs() {
      return Q(C.respTabBtn).map((b, i) => ({ i, code: b.textContent.trim() }));
    },
    clickResponseTab(i) {
      const b = Q(C.respTabBtn)[i];
      if (b) b.click();
      return !!b;
    },
    responseMime() {
      const d = document.querySelector(C.respDesc);
      const m = d ? d.textContent.match(/:\\s*(\\S+)/) : null;
      return m ? m[1] : 'application/json';
    },
    currentResponseSchema() {
      const panel = document.querySelector(C.respPanel);
      if (!panel) return null;
      const cont = panel.querySelector(C.container);
      if (!cont) return null;
      return parseTree(cont);
    },
  };
  return 'UIEXT_READY';
})()`;
