// withingscli.com Worker.
//
// The site is static (served from ./public via the ASSETS binding). This thin
// Worker runs in front of the assets (run_worker_first in wrangler.jsonc) and
// does three things:
//
// 1. Markdown for Agents: a request whose Accept header prefers text/markdown
//    gets a markdown representation instead of HTML. The homepage maps to
//    /llms-full.txt (the same story as index.html, already written as
//    markdown); any other HTML response (the 404 page) gets a short markdown
//    404. Browsers, which never ask for text/markdown, keep getting HTML.
//    Because run_worker_first is set, the edge can never hand a cached
//    markdown body to a browser; negotiated responses also say Vary: Accept.
// 2. Link headers (RFC 8288 / RFC 9727 section 3) on the homepage pointing
//    agents at the machine-readable resources.
// 3. DataFast analytics, all keyed off ONE value: the DATAFAST_WEBSITE_ID var
//    in wrangler.jsonc. When it is set, the Worker (a) reports AI-crawler hits
//    (ClaudeBot, GPTBot, Googlebot, ...) with @datafast/ai-crawl, and (b)
//    injects the datafa.st pageview script into HTML responses. When it is
//    empty, both are skipped and the site works exactly the same.
//    Keep @datafast/ai-crawl >= 1.0.8: 1.0.7 loses waitUntil on workerd and
//    silently drops every event.
import { withAICrawlerTracking } from "@datafast/ai-crawl";

const DOMAIN = "withingscli.com";

// HTML page path -> asset holding its markdown representation.
const MARKDOWN_PAGES = {
  "/": "/llms-full.txt",
  "/index.html": "/llms-full.txt",
  "/index": "/llms-full.txt",
};

const HOMEPAGE_LINKS = [
  '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
  '<https://github.com/withingscli/withings#readme>; rel="service-doc"; type="text/html"',
  '</llms.txt>; rel="describedby"; type="text/plain"',
  '</llms-full.txt>; rel="describedby"; type="text/markdown"',
  '</>; rel="alternate"; type="text/markdown"',
  '</sitemap.xml>; rel="sitemap"; type="application/xml"',
].join(", ");

const MARKDOWN_404 = `# 404, no signal on this channel

There is nothing at this path on ${DOMAIN}.

- Home (markdown): https://${DOMAIN}/ with \`Accept: text/markdown\`
- Summary for LLMs: https://${DOMAIN}/llms.txt
- Full text for LLMs: https://${DOMAIN}/llms-full.txt
- Source: https://github.com/withingscli/withings
`;

// Parse an Accept header into {type -> q}. Parameters other than q are ignored.
function parseAccept(header) {
  const prefs = new Map();
  for (const part of (header || "").split(",")) {
    const [rawType, ...params] = part.trim().split(";");
    const type = rawType.trim().toLowerCase();
    if (!type) continue;
    let q = 1;
    for (const p of params) {
      const [k, v] = p.trim().split("=");
      if (k.trim().toLowerCase() === "q") {
        const n = Number.parseFloat(v);
        q = Number.isFinite(n) ? n : 0;
      }
    }
    prefs.set(type, Math.max(q, prefs.get(type) ?? 0));
  }
  return prefs;
}

// True when the client explicitly asks for markdown at least as strongly as
// HTML. Wildcards alone never select markdown, so browsers get HTML.
function wantsMarkdown(request) {
  const prefs = parseAccept(request.headers.get("Accept"));
  const md = prefs.get("text/markdown") ?? 0;
  if (md <= 0) return false;
  const html = prefs.get("text/html") ?? prefs.get("text/*") ?? prefs.get("*/*") ?? 0;
  return md >= html;
}

function addVaryAccept(headers) {
  const vary = headers.get("Vary");
  if (!vary) headers.set("Vary", "Accept");
  else if (!/(^|,)\s*accept\s*(,|$)/i.test(vary)) headers.set("Vary", `${vary}, Accept`);
}

// Rough token estimate (~4 characters per token), as no tokenizer is bundled.
const estimateTokens = (text) => Math.ceil(text.length / 4);

function markdownResponse(body, status, base, method) {
  const headers = new Headers(base?.headers);
  // These describe the original body and no longer apply.
  for (const h of ["Content-Length", "Content-Encoding", "Content-Range", "ETag", "Last-Modified"]) {
    headers.delete(h);
  }
  headers.set("Content-Type", "text/markdown; charset=utf-8");
  headers.set("x-markdown-tokens", String(estimateTokens(body)));
  if (!headers.has("Content-Signal")) {
    headers.set("Content-Signal", "ai-train=yes, search=yes, ai-input=yes");
  }
  addVaryAccept(headers);
  return new Response(method === "HEAD" ? null : body, { status, headers });
}

const isHtml = (response) => (response.headers.get("Content-Type") || "").startsWith("text/html");

// Append the DataFast pageview script to <head>. Only called when an id is set.
function injectDataFast(response, websiteId) {
  const tag =
    `<script defer data-website-id="${websiteId}" data-domain="${DOMAIN}" ` +
    `src="https://datafa.st/js/script.js"></script>`;
  const rewritten = new HTMLRewriter()
    .on("head", { element: (el) => el.append(tag, { html: true }) })
    .transform(response);
  // The validators describe the untouched asset, not this body.
  const out = new Response(rewritten.body, rewritten);
  out.headers.delete("ETag");
  out.headers.delete("Content-Length");
  return out;
}

async function handle(request, env) {
  const url = new URL(request.url);
  const isHome = url.pathname in MARKDOWN_PAGES;
  const negotiable = request.method === "GET" || request.method === "HEAD";

  let response;
  if (negotiable && wantsMarkdown(request)) {
    const source = MARKDOWN_PAGES[url.pathname];
    if (source) {
      const asset = await env.ASSETS.fetch(
        new Request(new URL(source, url), { method: "GET", headers: { Accept: "text/plain" } }),
      );
      response = markdownResponse(await asset.text(), asset.status, asset, request.method);
    } else {
      // Real non-HTML assets (robots.txt, sitemap.xml, ...) pass through
      // as-is; only an HTML response (the 404 page) is swapped for markdown.
      const asset = await env.ASSETS.fetch(request);
      response = isHtml(asset)
        ? markdownResponse(MARKDOWN_404, asset.status === 200 ? 200 : 404, asset, request.method)
        : asset;
    }
  } else {
    response = await env.ASSETS.fetch(request);
    if (isHtml(response)) {
      const websiteId = datafastId(env);
      // 304s and HEADs have no body to rewrite.
      if (websiteId && response.body && request.method === "GET") {
        response = injectDataFast(response, websiteId);
      } else {
        // Asset response headers are immutable; copy before editing.
        response = new Response(response.body, response);
      }
      // Every HTML response has a markdown twin (the page, or the 404).
      addVaryAccept(response.headers);
    }
  }

  if (isHome && response.ok) {
    response = new Response(response.body, response);
    addVaryAccept(response.headers);
    response.headers.append("Link", HOMEPAGE_LINKS);
  }
  // Extensionless file, so the asset server cannot infer its media type.
  if (url.pathname === "/.well-known/api-catalog" && response.ok) {
    response = new Response(response.body, response);
    response.headers.set(
      "Content-Type",
      'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
    );
    response.headers.set("Access-Control-Allow-Origin", "*");
  }
  return response;
}

// The DataFast website id (dfid_...), or "" when analytics is not set up yet.
function datafastId(env) {
  const id = (env.DATAFAST_WEBSITE_ID || "").trim();
  return /^dfid_[A-Za-z0-9]+$/.test(id) ? id : "";
}

// withAICrawlerTracking takes the id at wrap time but vars arrive per request,
// so wrap lazily and reuse the wrapped handler for the life of the isolate.
let tracked;
let trackedId;

export default {
  fetch(request, env, ctx) {
    const websiteId = datafastId(env);
    if (!websiteId) return handle(request, env);
    if (trackedId !== websiteId) {
      tracked = withAICrawlerTracking(handle, { websiteId });
      trackedId = websiteId;
    }
    return tracked(request, env, ctx);
  },
};
