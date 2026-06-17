// Application groups on developer.ui.com. Versions are the live ones as of the crawl;
// landing pages redirect to the current version, which we capture dynamically.
import { sleep } from './cdp.mjs';

export const GROUPS = [
  { key: 'site-manager', landing: 'https://developer.ui.com/site-manager' },
  { key: 'network',      landing: 'https://developer.ui.com/network' },
  { key: 'protect',      landing: 'https://developer.ui.com/protect' },
  { key: 'mobility',     landing: 'https://developer.ui.com/mobility' },
];

// Navigate to a group landing page and return { version, endpoints: [{slug,title,href}] }
export async function enumerateGroup(client, group) {
  const { cmd, evalJs } = client;
  await cmd('Page.navigate', { url: group.landing });
  await sleep(7000);
  const finalUrl = await evalJs('location.href');
  const version = (finalUrl.match(new RegExp(`/${group.key}/([^/]+)/`)) || [])[1] || 'unknown';
  const links = await evalJs(`JSON.stringify([...document.querySelectorAll('a[href]')]
    .map(a => ({ href: a.getAttribute('href'), title: a.textContent.trim() }))
    .filter(x => x.href && x.href.includes('/${group.key}/')))`);
  const seen = new Map();
  for (const l of JSON.parse(links)) {
    const slug = l.href.split('/').filter(Boolean).pop();
    if (!seen.has(slug)) seen.set(slug, { slug, title: l.title, href: 'https://developer.ui.com' + l.href });
  }
  return { version, endpoints: [...seen.values()] };
}
