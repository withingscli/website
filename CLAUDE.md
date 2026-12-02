# withingscli.com website

Marketing site for [withings](https://github.com/withingscli/withings), the
agent-first CLI and MCP server for the Withings Health Data API. Static assets
served by a Cloudflare Worker named `withingscli`, custom domains
withingscli.com + www.

## Layout

- `public/` is the whole site: `index.html`, `404.html`, `llms.txt`,
  `llms-full.txt`, `robots.txt`, `sitemap.xml`, `.well-known/api-catalog`,
  `favicon.svg`, `og.svg` + `og.png`. No build step, no framework, no external
  fonts/CSS/JS. The only server code is `src/index.js`, a fetch handler that
  (1) answers `Accept: text/markdown` on `/` with `llms-full.txt` as
  `text/markdown` (plus `x-markdown-tokens`, `Vary: Accept`) and a markdown
  404 elsewhere, (2) adds RFC 8288 `Link` headers to the homepage and the
  linkset content type to `/.well-known/api-catalog`, and (3) does DataFast
  tracking. `assets.run_worker_first: true` in `wrangler.jsonc` is required
  or the Worker never runs. Because `llms-full.txt` *is* the homepage's
  markdown, keeping it in sync with `index.html` matters even more.
- DataFast: the website id lives in ONE place, `vars.DATAFAST_WEBSITE_ID` in
  `wrangler.jsonc`. Empty means no analytics and the site still works. When
  set, the Worker enables `@datafast/ai-crawl` bot tracking (keep it ≥1.0.8;
  1.0.7 silently drops all events on Workers) and injects the pageview
  script into HTML. Never hardcode the id in `index.html`, and never reuse
  another site's id. Goals `visit_github` and `visit_akeemjenkins` fire from
  the click listener at the bottom of `index.html`.
- `account_id` is not pinned in `wrangler.jsonc` yet; CI falls back to the
  `CLOUDFLARE_ACCOUNT_ID` repository variable.
- Deploy: CI only. `.github/workflows/deploy.yml` deploys on every push to
  `main` (or manual `workflow_dispatch`) with the `CLOUDFLARE_API_TOKEN` repo
  secret, then smoke-tests the live site with retries. Don't deploy from a
  laptop.
- GitHub Actions are pinned to full commit SHAs with the version in a
  trailing comment; Dependabot bumps them weekly. Keep it that way.

## Design

- Concept: a chart recorder. Light theme is the paper strip (red grid, black
  ink); dark theme is the bedside monitor (green phosphor on black). Terminal
  blocks are the monitor in both themes. Sections are "channels".
- Colours are CSS variables at the top of `index.html`; the dark set appears
  twice (system preference and the manual `data-theme="dark"` toggle), so
  change both. `404.html` carries a small copy of the same tokens.
- Charts are hand-written inline SVG with example data. Label example data
  as such; never present it as a real reading.
- `og.png` is `og.svg` rendered at 1200x630 (headless Chrome
  `--screenshot --window-size=1200,630`). Re-render after editing the SVG.

## Copy rules

- Product facts come from the withings repo (`withings schema`, README,
  CHANGELOG). Never describe flags or commands the CLI doesn't report.
- `COPY-TODO.md` lists every command, flag and JSON example that was written
  before the CLI was final. Reconcile it against `withings schema` and delete
  entries as they are confirmed; the `<!-- COPY-TODO -->` comments in
  `index.html` mark the same spots.
- Keep `index.html`, `llms.txt`, and `llms-full.txt` telling the same story.
  Agents read the text files, humans read the page.
- Keep the trademark disclaimer intact (footer + both llms files): unofficial,
  not affiliated with or endorsed by Withings; "Withings" is a trademark of
  its owner. Keep the "not a medical device" line too.
- No invented benchmarks, user counts or testimonials.

## Release checklist (when a new withings version ships)

1. Version in the hero label (`index.html`)
2. `softwareVersion` in the JSON-LD block (`index.html`)
3. Version lines in `llms.txt` and `llms-full.txt`
4. `<lastmod>` dates in `sitemap.xml`
5. Commit and push to `main`; confirm the Deploy workflow is green

## Rules

- **After every push to main: check the README and update it in the same
  sitting.** A push is not done until the README is verified current.
- No GitHub PATs for automation; use a GitHub App with short-lived
  installation tokens (`actions/create-github-app-token`).
