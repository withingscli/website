# withingscli.com

Marketing site for [**withings**](https://github.com/withingscli/withings), an
agent-first CLI and MCP server for the Withings Health Data API.

A single static page (`public/index.html`) served by a Cloudflare Worker named
`withingscli` using [static assets](https://developers.cloudflare.com/workers/static-assets/).
The only server code is a thin fetch handler (`src/index.js`) that runs in
front of the assets (`run_worker_first`) and adds three things:

- **Markdown for Agents**: `GET /` with `Accept: text/markdown` returns
  `/llms-full.txt` as `text/markdown; charset=utf-8` with an
  `x-markdown-tokens` estimate and `Vary: Accept`. Browsers (no
  `text/markdown` in Accept) still get HTML. Unknown paths return a markdown 404.
- **Link headers** (RFC 8288 / RFC 9727 section 3) on the homepage:
  `api-catalog` → `/.well-known/api-catalog`, `service-doc` → the withings
  README, `describedby` → `/llms.txt` and `/llms-full.txt`, `alternate` → the
  markdown version, `sitemap` → `/sitemap.xml`.
- **DataFast analytics**, when configured (see below).

```sh
curl -H 'Accept: text/markdown' https://withingscli.com/
curl -sI https://withingscli.com/ | grep -i ^link
```

The Worker serves both `withingscli.com` and `www.withingscli.com` as custom
domains.

## Develop

```sh
npm install
npm run dev      # local preview at http://localhost:8787
```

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
wrangler.jsonc   # Worker config (name: withingscli, assets, vars, routes)
COPY-TODO.md     # every provisional command/flag/JSON claim, to reconcile
```

## First-time setup (owner)

Three things are deliberately left blank because this is a new site:

1. **Cloudflare account**: add `"account_id"` to `wrangler.jsonc` (there is a
   comment marking the spot), or set the `CLOUDFLARE_ACCOUNT_ID` repository
   variable.
2. **Deploy token**: add the `CLOUDFLARE_API_TOKEN` repository secret (API
   token with "Workers Scripts: Edit" on that account). The `withingscli.com`
   zone must be on the same account for the custom-domain routes to attach.
3. **DataFast**: create the site in DataFast and put its website id
   (`dfid_...`) in `vars.DATAFAST_WEBSITE_ID` in `wrangler.jsonc`. That is the
   only place the id lives.

## Analytics (DataFast)

Everything keys off `DATAFAST_WEBSITE_ID` in `wrangler.jsonc`. While it is
empty the site runs with no analytics at all. Once set, the Worker:

- wraps the fetch handler with [`@datafast/ai-crawl`](https://datafa.st/docs/bot-traffic-tracking)
  to record AI-crawler hits (ClaudeBot, GPTBot, Googlebot, ...) in DataFast's
  Bot traffic card. Human requests are filtered locally and never wait on
  DataFast. Keep the package at **1.0.8 or newer**: 1.0.7 silently drops
  every event on Workers.
- injects the `datafa.st/js/script.js` pageview tag into HTML responses.

Goals `visit_github` (any github.com link) and `visit_akeemjenkins` fire from
the click listener at the bottom of `index.html`; they queue harmlessly when
no script is loaded.

To try it locally: `npx wrangler dev --var DATAFAST_WEBSITE_ID:dfid_yourid`.

## Deploy

Pushing to `main` deploys. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)
runs `wrangler deploy` with the `CLOUDFLARE_API_TOKEN` repository secret,
then smoke-tests https://withingscli.com (HTML default, Link header, markdown
negotiation). It can also be run by hand from the Actions tab
(`workflow_dispatch`). All actions are pinned to commit SHAs and kept current
by Dependabot.

## Updating for a release

When a new withings version ships, update:

- the version in the hero label in `public/index.html`
- `softwareVersion` in the JSON-LD block in `public/index.html`
- the version lines in `public/llms.txt` and `public/llms-full.txt`
- `<lastmod>` dates in `public/sitemap.xml`
- any command, flag or JSON example that changed (see `COPY-TODO.md`)
