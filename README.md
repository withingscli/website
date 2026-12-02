# withingscli.com

Marketing site for [**wcli**](https://github.com/withingscli/withings), the
agent-first CLI and MCP server for the Withings Health Data API. The command
is `wcli`, short for Withings CLI; the project, its repository and the Go
module keep the name `withings`.

A single static page (`public/index.html`) served by a Cloudflare Worker named
`withingscli` using [static assets](https://developers.cloudflare.com/workers/static-assets/).
The only server code is a thin fetch handler (`src/index.js`) that runs in
front of the assets (`run_worker_first`) and adds three things:

- **Markdown for Agents**: `GET /` with `Accept: text/markdown` returns
  `/llms-full.txt` as `text/markdown; charset=utf-8` with an
  `x-markdown-tokens` estimate and `Vary: Accept`. Browsers (no
  `text/markdown` in Accept) still get HTML. Unknown paths return a markdown 404.
- **Link headers** (RFC 8288 / RFC 9727 section 3) on the homepage:
  `api-catalog` → `/.well-known/api-catalog`, `service-doc` → the wcli
  README, `describedby` → `/llms.txt` and `/llms-full.txt`, `alternate` → the
  markdown version, `sitemap` → `/sitemap.xml`.
- **DataFast analytics**, when configured (see below).

```sh
curl -H 'Accept: text/markdown' https://withingscli.com/
curl -sI https://withingscli.com/ | grep -i ^link
```

The Worker serves both `withingscli.com` and `www.withingscli.com` as custom
domains.

### Worker details

No file in this repo carries comments (see Rules in `CLAUDE.md`), so the
reasoning behind `src/index.js` and `wrangler.jsonc` is written here.

- `assets.run_worker_first: true` in `wrangler.jsonc` is required. Without
  it, every request that matches an asset (the entire site) is answered
  before the Worker runs: no markdown negotiation, no Link headers, no
  crawler tracking. It is also why the edge can never hand a cached markdown
  body to a browser; negotiated responses say `Vary: Accept` as well.
- Markdown is chosen only when the Accept header names `text/markdown` with a
  quality at least as high as HTML (`text/html`, else `text/*`, else `*/*`).
  Wildcards alone never select markdown, so browsers always get HTML. Only
  `GET` and `HEAD` are negotiated.
- The homepage paths `/`, `/index` and `/index.html` map to `/llms-full.txt`,
  which tells the same story as `index.html` and is already markdown. Under
  `Accept: text/markdown`, any other path that would answer with HTML (in
  practice the 404 page) gets a short markdown 404 instead; real non-HTML
  assets (`robots.txt`, `sitemap.xml`, ...) pass through untouched.
- A markdown response drops `Content-Length`, `Content-Encoding`,
  `Content-Range`, `ETag` and `Last-Modified`, because they describe the body
  it replaced, and adds a `Content-Signal` header if the asset had none.
- `x-markdown-tokens` is a rough estimate of four characters per token; no
  tokenizer is bundled.
- Every HTML response carries `Vary: Accept`, since each one has a markdown
  twin (the page, or the 404).
- Asset responses have immutable headers, so the Worker copies a response
  before editing its headers.
- `/.well-known/api-catalog` has no file extension, so the asset server
  cannot infer its media type; the Worker sets
  `application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"`
  and `Access-Control-Allow-Origin: *`.

## Develop

```sh
npm install
npm run dev      # local preview at http://localhost:8787
npm test         # comment guard + Worker behaviour tests (node --test)
```

`npm test` uses Node's built-in test runner and needs no extra dependencies.
`test/no-comments.test.js` fails, listing `file:line`, if any hand-written
file (`public/**/*.html`, `public/**/*.svg`, `src/**/*.js`, `test/**/*.js`,
`.github/**/*.yml`, `wrangler.jsonc`, `package.json`) contains a comment; the
one exception is the version tag after a pinned action SHA on a `uses:` line.
`test/worker.test.js` calls the Worker's fetch handler with a stub `ASSETS`
binding and checks the behaviour described above. New Worker behaviour gets
its test first (see Rules in `CLAUDE.md`).

There is no build step, no framework, and no external fonts, CSS or JS.

## Structure

```
public/
  index.html     # the site (JSON-LD, llms link tags, light + dark themes)
  404.html       # not-found page
  llms.txt       # AI discovery: markdown index of the site (llmstxt.org)
  llms-full.txt  # AI discovery: full content; also the homepage's markdown
  robots.txt     # welcomes AI crawlers + Content-Signal usage grants
  sitemap.xml    # sitemap incl. the llms files
  favicon.svg    # pulse-and-cursor mark
  og.svg, og.png # social card (og.png is og.svg rendered at 1200x630)
  .well-known/
    api-catalog  # RFC 9727 linkset (served as application/linkset+json)
src/
  index.js       # thin Worker: markdown negotiation, Link headers, DataFast
test/
  no-comments.test.js  # fails on any comment in a hand-written file
  worker.test.js       # behaviour of the Worker's fetch handler
wrangler.jsonc   # Worker config (name: withingscli, assets, vars, routes)
```

## First-time setup (owner)

Three things are deliberately left blank because this is a new site:

1. **Cloudflare account**: `account_id` is deliberately not pinned yet. Add
   `"account_id": "<32 hex chars>"` next to `"name"` in `wrangler.jsonc` (the
   id is not a secret) so CI never has to guess. Until then the deploy
   workflow reads it from the `CLOUDFLARE_ACCOUNT_ID` repository variable.
2. **Deploy token**: add the `CLOUDFLARE_API_TOKEN` repository secret (API
   token with "Workers Scripts: Edit" on that account). The `withingscli.com`
   zone must be on the same account for the custom-domain routes to attach.
3. **DataFast**: create the site in DataFast and put its website id
   (`dfid_...`) in `vars.DATAFAST_WEBSITE_ID` in `wrangler.jsonc`. That is the
   only place the id lives. Do not reuse another site's id.

## Analytics (DataFast)

Everything keys off `DATAFAST_WEBSITE_ID` in `wrangler.jsonc`. While it is
empty (or anything that does not look like `dfid_` followed by letters and
digits) the site runs with no analytics at all and otherwise behaves exactly
the same. Once set, the Worker:

- wraps the fetch handler with [`@datafast/ai-crawl`](https://datafa.st/docs/bot-traffic-tracking)
  to record AI-crawler hits (ClaudeBot, GPTBot, Googlebot, ...) in DataFast's
  Bot traffic card. Human requests are filtered locally and never wait on
  DataFast. Keep the package at **1.0.8 or newer**: 1.0.7 loses `waitUntil`
  on workerd and silently drops every event. The wrapper takes the id when
  it is created but vars only arrive per request, so the Worker wraps lazily
  on the first request and reuses the wrapped handler for the life of the
  isolate.
- injects the `datafa.st/js/script.js` pageview tag into the `<head>` of HTML
  responses. Only `GET` responses with a body are rewritten (a `304` or a
  `HEAD` has nothing to rewrite), and the rewritten response drops `ETag` and
  `Content-Length`, which described the untouched asset.

`index.html` itself only carries a small stub (`<script id="datafast-queue">`)
that queues goal events. The tracking script is never written into the page,
so the id lives in exactly one place and the page works without it.

Goals `visit_github` (any github.com link) and `visit_akeemjenkins` fire from
the click listener at the bottom of `index.html`; they queue harmlessly when
no script is loaded.

To try it locally: `npx wrangler dev --var DATAFAST_WEBSITE_ID:dfid_yourid`.

## Deploy

Pushing to `main` deploys. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)
runs `npm test` (a failure stops the deploy), then `wrangler deploy` with the `CLOUDFLARE_API_TOKEN` repository secret,
then smoke-tests https://withingscli.com (HTML default, Link header, markdown
negotiation). The apex can serve a stale edge-cached copy for a minute or two
after a deploy, so the smoke test retries (10 attempts, 15 seconds apart)
before failing. The token needs "Workers Scripts: Edit" on the owner's
account. It can also be run by hand from the Actions tab
(`workflow_dispatch`). All actions are pinned to commit SHAs and kept current
by Dependabot, which checks GitHub Actions and npm dependencies weekly.

## Updating for a release

When a new wcli version ships, update:

- the version in the hero label in `public/index.html`
- `softwareVersion` in the JSON-LD block in `public/index.html`
- the version lines in `public/llms.txt` and `public/llms-full.txt`
- `<lastmod>` dates in `public/sitemap.xml`
- the decoded-command count ("Seventeen decoded commands" as of v0.3.0; it
  is the "Decoded data" group of `wcli --help`) and the channel copy, where
  each data area leads with its decoded command and names the raw one as the
  fallback
- any command, flag, count, exit code or JSON example that changed. Check
  them against `wcli schema --summary`, `wcli schema <command>`,
  `--dry-run` output and `wcli mcp serve --help` from the new binary, in
  `public/index.html`, `public/llms.txt` and `public/llms-full.txt` alike
- the `User-Agent` in the dry-run output (`withings-cli/<version>`), the
  install command in `public/og.svg`, and a re-rendered `public/og.png`
- the status note (what the release was verified against)
