# UniFi OpenAPI Specifications

OpenAPI 3.1 specifications for the official Ubiquiti UniFi APIs, extracted directly
from the source of truth — the developer portal at <https://developer.ui.com>.

The portal is a client-side-rendered Next.js application; the endpoint/schema content
is not available as a static document or downloadable spec. This project drives a
**headless Chrome** instance via the Chrome DevTools Protocol to render each
documentation page, expand every schema tree, and reconstruct a faithful OpenAPI
document from the rendered DOM.

## Application groups covered

| Group | Path on portal | Server base | Auth |
|-------|----------------|-------------|------|
| Site Manager | `/site-manager` | `https://api.ui.com` | `X-API-Key` |
| Network | `/network` | `https://{host}/proxy/network/integration` | `X-API-Key` |
| Protect | `/protect` | `https://{host}/proxy/network/integration` | `X-API-Key` |
| Mobility | `/mobility` | `https://api.ui.com` | `X-API-Key` |

## Versions targeted

These specs are **OpenAPI 3.1.0** and were extracted from the documentation
**Ubiquiti published as of 2026-06-16**. The portal serves version-pinned docs, so each
spec records the exact API/product version it came from (also in each `output/*.json`
`info.version` field):

| Group | API version at crawl |
|-------|----------------------|
| Site Manager | `v1.0.0` |
| Network | `v10.3.58` |
| Protect | `v7.1.83` |
| Mobility | `v1.0.0` |

> ⚠️ **These will drift.** Ubiquiti revises the APIs as UniFi OS / application releases
> ship — endpoints, schemas, and the version strings above change over time. Treat this
> repo as a snapshot. To refresh against the current docs, re-run the crawler (see
> [Running it](#running-it)); the regenerated `info.version` values tell you which
> versions the new snapshot captured.

## Output

- `output/<group>.json` / `output/<group>.yaml` — per-group OpenAPI 3.1 documents
- `output/unifi-combined.{json,yaml}` — all four groups merged into one document
  (component schemas namespaced per group to avoid collisions)

> **Using these in Postman, Bruno, Insomnia, or another API client?**
> See **[docs/IMPORTING.md](docs/IMPORTING.md)** for per-tool import steps, API-key
> auth setup, and the `{host}` server variable for Network/Protect.

## How it works

1. **Enumerate** — load each group's landing page, read the sidebar nav to discover
   every endpoint URL (`src/groups.mjs`).
2. **Extract** — for each endpoint, render the page, recursively click every "Expand"
   control, then parse the `SchemaViewer` DOM into a JSON Schema tree
   (`src/pageExtract.js`, `src/extractOne.mjs`). Nesting depth is recovered from the
   horizontal indentation of each property name, since the rendered rows are flat
   siblings in the DOM. Each endpoint is cached under `cache/<group>/<slug>.json`
   so crawls are resumable.
3. **Assemble** — group operations into an OpenAPI document, hoist repeated named
   object schemas into `components/schemas` with `$ref` (`src/assemble.mjs`).
4. **Finalize** — emit YAML and the combined bundle (`src/finalize.mjs`).
5. **Validate** — structural checks: required fields, response presence, valid
   schema types, and that every `$ref` resolves (`src/validate.mjs`).

## Running it

Prerequisites: Google Chrome and Node.js 21+ (uses the built-in `WebSocket`/`fetch`).

```bash
# 1. Launch headless Chrome with a debugging port
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --disable-gpu --remote-debugging-port=9222 \
  --user-data-dir=/tmp/cdp-profile about:blank &

# 2. Crawl all groups (or pass group keys to restrict, e.g. `node src/crawl.mjs network`)
node src/crawl.mjs

# 3. Emit YAML + combined bundle, then validate
node src/finalize.mjs
node src/validate.mjs
```

Re-running `crawl` reuses the per-endpoint cache; delete `cache/<group>/<slug>.json`
to force re-extraction of a single endpoint, or `cache/<group>` for a whole group.

## Fidelity notes & known limitations

- **Source-faithful.** Types, `required` flags, enums, descriptions, and nesting are
  taken verbatim from the rendered docs. No hand-authoring.
- **Discriminated unions** are captured as the union of all fields shown with the
  property's `enum` of discriminator values. True `oneOf` variant switching (where
  child fields change per discriminator selection) is flattened to a superset.
- **Connector endpoints** (`/v1/connector/consoles/{id}/*path`) use the portal's
  literal catch-all path syntax; some strict OpenAPI tools may flag `*path`.
- **String formats** (date-time, uuid, etc.) are not always annotated in the docs and
  are therefore left as plain `string` unless stated.
- **Version pinned.** Each spec reflects the version the portal served at crawl time
  (see [Versions targeted](#versions-targeted)); re-run to refresh.
- **Combined bundle is lossy by necessity.** OpenAPI cannot hold two operations with
  the same path + method. Six cross-group duplicates collapse in `unifi-combined`
  (the 5 generic `connector` endpoints shared by Network/Protect, and `GET /v1/sites`
  which differs between Site Manager and Network). `finalize` logs each collapse, and
  every combined operation carries its own `servers` entry. **The per-group specs are
  canonical and lossless** — use them when you need both sides of a collision.
