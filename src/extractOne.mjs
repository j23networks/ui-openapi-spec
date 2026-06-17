// Extract a single endpoint into an OpenAPI-ish operation object.
import { connect, sleep } from './cdp.mjs';
import { INJECT } from './pageExtract.js';

export async function extractOne(client, url) {
  const { cmd, evalJs } = client;
  await cmd('Page.navigate', { url });
  await sleep(6500);
  // inject helpers
  let ready = await evalJs(INJECT);
  for (let i = 0; i < 5 && ready !== 'UIEXT_READY'; i++) { await sleep(1500); ready = await evalJs(INJECT); }

  // expand all schema nodes (repeat until stable; expanding reveals new nodes)
  for (let p = 0; p < 15; p++) { const n = await evalJs('window.__UIEXT.expandAll()'); await sleep(350); if (!n) break; }

  const meta = await evalJs('window.__UIEXT.meta()');
  const req = await evalJs('window.__UIEXT.request()');

  // responses: iterate each status-code tab, click, expand, parse
  const tabs = await evalJs('window.__UIEXT.responseTabs()');
  const responses = {};
  for (const t of tabs) {
    await evalJs(`window.__UIEXT.clickResponseTab(${t.i})`);
    await sleep(500);
    for (let p = 0; p < 12; p++) { const n = await evalJs('window.__UIEXT.expandAll()'); await sleep(300); if (!n) break; }
    const schema = await evalJs('window.__UIEXT.currentResponseSchema()');
    const mime = await evalJs('window.__UIEXT.responseMime()');
    responses[t.code] = { mime, schema };
  }

  return { url, ...meta, ...req, responses };
}

// CLI: node src/extractOne.mjs <url>
if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.argv[2];
  const client = await connect();
  const op = await extractOne(client, url);
  client.close();
  console.log(JSON.stringify(op, null, 2));
}
