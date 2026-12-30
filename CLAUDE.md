# withingscli.com website

Marketing site for [wcli](https://github.com/withingscli/withings), the
agent-first CLI and MCP server for the Withings Health Data API. Static assets
served by a Cloudflare Worker named `withingscli`, custom domains
withingscli.com + www.

## Layout

- `public/` is the whole site: `index.html`, `site.css`, the ES modules
  (`site.js`, `body.js`, `shaders.js`, `anatomy.js`, `figures.js`, `demos.js`,
  `maths.js`), `body.bin`, `fonts/`, `404.html`, `llms.txt`, `llms-full.txt`,
  `robots.txt`, `sitemap.xml`, `.well-known/api-catalog`, `favicon.svg`,
  `og.svg` + `og.png`. No build step, no framework, nothing loaded from another
  host. README, "The living body", explains the WebGL stage. The only server code is `src/index.js`, a fetch handler that
  (1) answers `Accept: text/markdown` on `/` with `llms-full.txt` as
  `text/markdown` (plus `x-markdown-tokens`, `Vary: Accept`) and a markdown
  404 elsewhere, (2) adds RFC 8288 `Link` headers to the homepage and the
  linkset content type to `/.well-known/api-catalog`, and (3) does DataFast
  tracking. `assets.run_worker_first: true` in `wrangler.jsonc` is required
  or the Worker never runs. The reasoning that used to live in code comments
  is in the README under "Worker details" and "Analytics (DataFast)".
  Because `llms-full.txt` *is* the homepage's markdown, keeping it in sync
  with `index.html` matters even more.
- DataFast: the website id lives in ONE place, `vars.DATAFAST_WEBSITE_ID` in
  `wrangler.jsonc`. Empty means no analytics and the site still works. When
  set, the Worker enables `@datafast/ai-crawl` bot tracking (keep it ≥1.0.8;
  1.0.7 silently drops all events on Workers) and injects the pageview
  script into HTML. Never hardcode the id in `index.html`, and never reuse
  another site's id. Goals `visit_github` and `visit_akeemjenkins` fire from
  the click listener in `site.js`.
- `account_id` is not pinned in `wrangler.jsonc` yet; CI falls back to the
  `CLOUDFLARE_ACCOUNT_ID` repository variable.
- Deploy: CI only. `.github/workflows/deploy.yml` deploys on every push to
  `main` (or manual `workflow_dispatch`) with the `CLOUDFLARE_API_TOKEN` repo
  secret, then smoke-tests the live site with retries (the apex can serve a
  stale edge-cached copy for a minute or two after a deploy). Don't deploy
  from a laptop.
- Pull requests: `.github/workflows/preview.yml` lints, tests, uploads a
  version without deploying it and posts its `workers.dev` address.
- GitHub Actions are pinned to full commit SHAs with the version in a
  trailing comment, and npm dependencies to exact versions in `package.json`
  with integrity hashes in `package-lock.json`; Dependabot bumps them weekly.
  Keep it that way.

## Design

- Concept: a living body on a chart recorder. The page opens at night with a
  figure made of JSON characters on a scale; the paper under it is the strip
  chart, and its heartbeat drives the trace. Four channels (scale, heart,
  sleep, movement) move the camera and pose the body. The reference sections
  are the paper strip (red grid, black ink) in the light theme and the bedside
  monitor (green phosphor) in the dark one. The stage, the MCP section and the
  close are night in both themes.
- Two signal colours: phosphor green is the body and the interface, red is
  blood (heart, pulse wave, ECG, progress line). Each figure adds one palette
  from `COLOURS` in `body.js`.
- Type: Mona Sans (headlines wide, weight 320 against 760-800) and Geist Mono
  for code and small labels.
- CSS variables sit at the top of `site.css`; the dark set appears twice (system
  preference, and the block shared by the manual toggle and the night
  sections), so change both.
- Everything drawn on the stage must come from numbers in `demos.js` that the
  page also prints or describes. Label it as example data; never present it
  as a real reading.
- Every loop needs a stop: off screen, hidden tab, Pause button and
  `prefers-reduced-motion`. The page must read fully without JavaScript.
- Theme: an inline script in `<head>` applies a saved choice before first
  paint; the toggle follows the system preference until the visitor picks
  one, then stores it in `localStorage`.
- On narrow screens tables become stacked records instead of scrolling
  sideways, and each scene uses its `tallView` camera.
- The comparison plot is drawn by `site.js` from the `data-*` attributes of the
  table rows, so the table stays the only source.
- `og.png` is `og.svg` rendered at 1200x630 from a local server (headless
  Chrome), because the SVG loads the fonts and `body-still.webp` by path.
  Re-render after editing the SVG.

## Copy rules

- The product and the command are both `wcli` (short for Withings CLI,
  renamed from `withings` in v0.2.0). The GitHub repo, the Homebrew tap, the
  `WITHINGS_*` environment variables, the `withings_*` MCP tool names, the
  MCP registration key (`claude mcp add withings -- wcli mcp serve`) and the
  `withings-cli/<version>` User-Agent keep the old name; do not rename them.
- Product facts come from the withings repo (`wcli schema`, README,
  CHANGELOG). Never describe flags or commands the CLI doesn't report.
- The copy was reconciled against wcli v0.4.1 on 2026-12-24. Any JSON
  shown on the page is either real output of the binary (`--dry-run`, the
  no-credentials error envelope) and says so, or an abridged response shape
  labelled as example data. Keep that distinction when editing.
- Each data area (the four channels, the coverage table, the data section
  of `llms-full.txt`) leads with its decoded command and names the raw
  `wcli <service> <action>` command as the fallback. The decoded-command
  count (seventeen in v0.4.1) is the "Decoded data" group of `wcli --help`.
- Do not state exact MCP tool counts; describe the gating (read-only by
  default, `--allow-write`, `--partner`, token-returning tools never exposed).
- Status honesty: say what the release was verified against (for v0.4.1: the
  vendor OpenAPI document, a fake server, and, for the login and decoded
  reads as of v0.3.1, one live account with a BodyFit scale on 2026-12-02)
  and claim no more live verification than the withings repo does.
- The comparison section scores 23 third-party servers from a source audit
  dated 2026-12-01. Keep it to the two scores, how each project runs and its
  licence; keep the date, the "read from source, not run" caveat and the
  statement that wcli's row is self-scored. Do not add claims about another
  project's faults. `test/compare.test.js` keeps the page and
  `llms-full.txt` in step.
- Keep `index.html`, `llms.txt`, and `llms-full.txt` telling the same story.
  Agents read the text files, humans read the page.
- Keep the trademark disclaimer intact (footer + both llms files): unofficial,
  not affiliated with or endorsed by Withings; "Withings" is a trademark of
  its owner. Keep the "not a medical device" line too.
- No invented benchmarks, user counts or testimonials.

## Release checklist (when a new wcli version ships)

1. Version in the hero label (`index.html`)
2. `softwareVersion` in the JSON-LD block (`index.html`)
3. Version lines in `llms.txt` and `llms-full.txt`
4. `<lastmod>` dates in `sitemap.xml`
5. Re-check against the new binary, in all three of `index.html`, `llms.txt`
   and `llms-full.txt`: the command table and channel examples
   (`wcli schema --summary`), the decoded-command count (`wcli --help`,
   "Decoded data"), the 63 / 16 / 22 / 41 raw command counts, the
   exit-code table (`exit_code_docs` in `wcli schema`), the two real
   outputs (the `wcli weight` no-credentials envelope and the
   `notify subscribe --dry-run` request, whose User-Agent carries the
   version), the MCP gating table (`wcli mcp serve --help`), the install
   platforms (the tap README and `.goreleaser.yaml`), the command
   in `og.svg` (re-render `og.png`), and the status note
6. Commit and push to `main`; confirm the Deploy workflow is green

## Rules

- **No comments in code.** Do not write comments in any hand-written file:
  HTML, CSS, JavaScript, JSON/JSONC, YAML, shell. No `<!-- -->`, `//`,
  `/* */` or `#` notes, no TODOs, no commented-out code. Use clear names, and
  put anything that needs prose in this file or `README.md`. Writing docs is
  allowed and expected. The only exception is the version tag after a pinned
  GitHub Action SHA (`uses: owner/action@<sha> # v1.2.3`), which Dependabot
  rewrites. `npm test` fails if any other comment exists; do not weaken it.
- **Test-driven development.** Any behaviour added to `src/index.js` gets a
  test in `test/` written first, seen failing, then made to pass. `npm run lint`
  and `npm test` run on every pull request and before every deploy.

- **After every push to main: check the README and update it in the same
  sitting.** A push is not done until the README is verified current.
- No GitHub PATs for automation; use a GitHub App with short-lived
  installation tokens (`actions/create-github-app-token`).
