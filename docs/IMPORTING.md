# Importing & using the UniFi OpenAPI specs in an API client

These OpenAPI 3.1 documents import cleanly into Postman, Bruno, Insomnia, Hoppscotch,
Swagger UI, and code generators. This guide covers the setup each tool needs —
mainly **authentication** and, for Network/Protect, the **server host**.

## 1. Pick a file

| Goal | File |
|------|------|
| Work with one API (recommended) | `output/site-manager.json`, `output/network.json`, `output/protect.json`, or `output/mobility.json` |
| Everything in one collection | `output/unifi-combined.json` |

Both `.json` and `.yaml` are provided and are interchangeable — use whichever your tool
prefers. Start with a **per-group** file unless you specifically want all four together;
the combined bundle relies on per-operation `servers`, which a few tools ignore (see
[gotchas](#5-common-gotchas)).

## 2. Get what you need before importing

**An API key** (sent as the `X-API-Key` request header):

- **Site Manager & Mobility** (cloud, base URL `https://api.ui.com`): create a key at
  <https://unifi.ui.com> → **Settings → API Keys**.
- **Network & Protect** (run locally on your console, base URL
  `https://<your-console>/proxy/network/integration`): create a key from within the
  UniFi application's settings (Network: **Settings → Control Plane → Integrations**).
  See Ubiquiti's [Getting Started guide](https://help.ui.com/hc/en-us/articles/30076656117655-Getting-Started-with-the-Official-UniFi-API).

**Your console host** (Network & Protect only): the specs use a server variable
`{host}` with a placeholder default of `unifi.local`. Set it to your console's IP or
hostname, e.g. `192.168.1.1`. (Site Manager & Mobility use the fixed `api.ui.com` and
need no host variable.)

The security scheme is already defined in every spec:

```json
"securitySchemes": { "apiKey": { "type": "apiKey", "in": "header", "name": "X-API-Key" } }
```

so importers wire the API-key auth automatically — you only supply the value.

## 3. Tool-by-tool

### Postman

1. **Import** → drag in `output/<group>.json` (or **Files** → select it). Postman
   creates a Collection with every endpoint, grouped by tag.
2. Postman turns `servers` into collection variables. For **Network/Protect**, open the
   collection → **Variables**, and set `host` (or the generated `baseUrl`) to your
   console, e.g. `192.168.1.1`.
3. **Auth**: the collection inherits **API Key** auth from the spec
   (`Key = X-API-Key`, **Add to = Header**). Open **Collection → Authorization** and put
   your key in the **Value** field (or store it in a variable like `{{apiKey}}` and
   reference it there).
4. **Local consoles use self-signed certs.** If requests fail TLS verification, turn off
   **Settings → General → SSL certificate verification**.
5. Send a request (e.g. *List Sites*) to confirm.

### Bruno

1. Menu → **Import Collection** → **OpenAPI V3 spec** → choose `output/<group>.json`,
   then pick a folder to save the collection.
2. Create an **Environment** and add variables: `host` (Network/Protect) and `apiKey`.
3. **Auth**: open the collection settings → **Auth** → **API Key**, header name
   `X-API-Key`, value `{{apiKey}}`. (Bruno may also pre-fill this from the spec.)
4. For local consoles, disable SSL verification in the collection/app settings if needed.

### Insomnia

1. **Create → Import → From File** → select the `.json`/`.yaml`. Import as a **request
   collection**.
2. Add a base environment with `host` and `apiKey`, and ensure requests send the
   `X-API-Key: {{ apiKey }}` header (inherited from the spec's security scheme).

### Hoppscotch

**Import** → **OpenAPI** → upload the file. Set the `X-API-Key` header and, for
Network/Protect, edit the base URL to your console.

### Just browsing the docs (no requests)

- **Redoc**: `npx @redocly/cli preview-docs output/network.yaml`
- **Swagger UI**: point it at the file; use the **Authorize** button to enter your
  `X-API-Key`.
- **VS Code**: the *OpenAPI (Swagger) Editor* or *Stoplight* extensions render these files inline.

## 4. Generating a client SDK

Any OpenAPI generator works, e.g. [`openapi-generator`](https://openapi-generator.tech/):

```bash
openapi-generator-cli generate \
  -i output/network.yaml \
  -g typescript-fetch \
  -o ./clients/network
```

Swap `-g` for `python`, `go`, `java`, etc. Configure the base URL (`api.ui.com` or your
console) and the `X-API-Key` header on the generated client.

## 5. Common gotchas

- **`{host}` must be set** for Network/Protect, or requests go to the placeholder
  `unifi.local`. Site Manager/Mobility don't need it.
- **TLS on local consoles**: UniFi consoles use self-signed certificates — disable
  certificate verification in your client, or trust the console's cert.
- **Rate limits**: Site Manager allows 100 req/min (Early Access) or 10,000 req/min
  (v1 stable); exceeding returns `429` with a `Retry-After` header.
- **Read-only keys**: the Site Manager API key is currently read-only.
- **Combined bundle**: each operation carries its own `servers`. Tools that ignore
  operation-level servers will fall back to the root server (`api.ui.com`) and send
  Network/Protect calls to the wrong base — for those tools, **import the per-group
  files instead**.
- **Connector endpoints** (`/v1/connector/consoles/{id}/*path`) use the portal's literal
  catch-all path syntax; some tools won't template `*path` and you'll edit the URL by hand.

For how the specs were produced and their fidelity caveats, see the main
[README](../README.md).
