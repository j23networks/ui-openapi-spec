// Minimal, dependency-free YAML emitter for the JSON subset used by OpenAPI docs
// (objects, arrays, strings, numbers, booleans, null). Not a general YAML library.

const needsQuote = (s) => {
  if (s === '') return true;
  if (/^[\s]|[\s]$/.test(s)) return true;                       // leading/trailing space
  if (/[:#\[\]{}&*!|>'"%@`,]/.test(s)) return true;             // YAML indicators
  if (/[\n\t]/.test(s)) return true;
  if (/^[-?]/.test(s)) return true;                             // could be seq/key indicator
  if (/^(true|false|null|yes|no|on|off|~)$/i.test(s)) return true;
  if (/^[+-]?(\d|\.\d)/.test(s) && /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return true; // numeric-looking
  return false;
};

function scalar(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  let s = String(v);
  if (s.includes('\n')) {
    // block scalar (literal), preserves newlines
    const lines = s.split('\n').map(l => l.length ? '  ' + l : '').join('\n');
    return '|-\n' + lines.replace(/^/gm, '');
  }
  if (needsQuote(s)) return JSON.stringify(s); // double-quoted handles escaping
  return s;
}

export function dump(obj, indent = 0) {
  const pad = '  '.repeat(indent);
  if (Array.isArray(obj)) {
    if (!obj.length) return pad + '[]\n';
    let out = '';
    for (const item of obj) {
      if (item !== null && typeof item === 'object' && Object.keys(item).length) {
        const block = dump(item, indent + 1);
        // splice the dash onto the first line of the child block
        const firstNl = block.indexOf('\n');
        const firstLine = block.slice(0, firstNl).replace(/^\s+/, '');
        out += pad + '- ' + firstLine + '\n' + block.slice(firstNl + 1);
      } else {
        out += pad + '- ' + (item && typeof item === 'object' ? '{}' : scalar(item)) + '\n';
      }
    }
    return out;
  }
  if (obj !== null && typeof obj === 'object') {
    const keys = Object.keys(obj);
    if (!keys.length) return pad + '{}\n';
    let out = '';
    for (const k of keys) {
      const v = obj[k];
      const key = needsQuote(k) ? JSON.stringify(k) : k;
      const nonEmptyObj = v !== null && typeof v === 'object' && (Array.isArray(v) ? v.length : Object.keys(v).length);
      if (nonEmptyObj) {
        out += pad + key + ':\n' + dump(v, indent + 1);
      } else if (v !== null && typeof v === 'object') {
        out += pad + key + ': ' + (Array.isArray(v) ? '[]' : '{}') + '\n';
      } else {
        out += pad + key + ': ' + scalar(v) + '\n';
      }
    }
    return out;
  }
  return pad + scalar(obj) + '\n';
}
