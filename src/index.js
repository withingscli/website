import { withAICrawlerTracking } from "@datafast/ai-crawl";

const DOMAIN = "withingscli.com";

const MARKDOWN_ASSET_BY_PAGE_PATH = {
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

function acceptQualityByMediaType(header) {
  const qualityByMediaType = new Map();
  for (const part of (header || "").split(",")) {
    const [rawType, ...params] = part.trim().split(";");
    const type = rawType.trim().toLowerCase();
    if (!type) continue;
    let quality = 1;
    for (const param of params) {
      const [name, value] = param.trim().split("=");
      if (name.trim().toLowerCase() === "q") {
        const parsed = Number.parseFloat(value);
        quality = Number.isFinite(parsed) ? parsed : 0;
      }
    }
    qualityByMediaType.set(type, Math.max(quality, qualityByMediaType.get(type) ?? 0));
  }
  return qualityByMediaType;
}

function asksForMarkdownAtLeastAsStronglyAsHtml(request) {
  const qualityByMediaType = acceptQualityByMediaType(request.headers.get("Accept"));
  const markdownQuality = qualityByMediaType.get("text/markdown") ?? 0;
  if (markdownQuality <= 0) return false;
  const htmlQuality =
    qualityByMediaType.get("text/html") ??
    qualityByMediaType.get("text/*") ??
    qualityByMediaType.get("*/*") ??
    0;
  return markdownQuality >= htmlQuality;
}

function addVaryAccept(headers) {
  const vary = headers.get("Vary");
  if (!vary) headers.set("Vary", "Accept");
  else if (!/(^|,)\s*accept\s*(,|$)/i.test(vary)) headers.set("Vary", `${vary}, Accept`);
}

const estimateTokensAtFourCharactersEach = (text) => Math.ceil(text.length / 4);

const HEADERS_DESCRIBING_THE_REPLACED_BODY = [
  "Content-Length",
  "Content-Encoding",
  "Content-Range",
  "ETag",
  "Last-Modified",
];

function markdownResponse(body, status, originalResponse, method) {
  const headers = new Headers(originalResponse?.headers);
  for (const name of HEADERS_DESCRIBING_THE_REPLACED_BODY) headers.delete(name);
  headers.set("Content-Type", "text/markdown; charset=utf-8");
  headers.set("x-markdown-tokens", String(estimateTokensAtFourCharactersEach(body)));
  if (!headers.has("Content-Signal")) {
    headers.set("Content-Signal", "ai-train=yes, search=yes, ai-input=yes");
  }
  addVaryAccept(headers);
  return new Response(method === "HEAD" ? null : body, { status, headers });
}

const isHtml = (response) => (response.headers.get("Content-Type") || "").startsWith("text/html");

function appendPageviewScriptToHead(response, websiteId) {
  const tag =
    `<script defer data-website-id="${websiteId}" data-domain="${DOMAIN}" ` +
    `src="https://datafa.st/js/script.js"></script>`;
  const rewritten = new HTMLRewriter()
    .on("head", { element: (el) => el.append(tag, { html: true }) })
    .transform(response);
  const withoutStaleValidators = new Response(rewritten.body, rewritten);
  withoutStaleValidators.headers.delete("ETag");
  withoutStaleValidators.headers.delete("Content-Length");
  return withoutStaleValidators;
}

const responseHasBodyToRewrite = (request, response) => Boolean(response.body) && request.method === "GET";

const mutableCopyOf = (response) => new Response(response.body, response);

const API_CATALOG_PATH = "/.well-known/api-catalog";

async function handle(request, env) {
  const url = new URL(request.url);
  const isHome = url.pathname in MARKDOWN_ASSET_BY_PAGE_PATH;
  const methodCanBeNegotiated = request.method === "GET" || request.method === "HEAD";

  let response;
  if (methodCanBeNegotiated && asksForMarkdownAtLeastAsStronglyAsHtml(request)) {
    const markdownAssetPath = MARKDOWN_ASSET_BY_PAGE_PATH[url.pathname];
    if (markdownAssetPath) {
      const asset = await env.ASSETS.fetch(
        new Request(new URL(markdownAssetPath, url), { method: "GET", headers: { Accept: "text/plain" } }),
      );
      response = markdownResponse(await asset.text(), asset.status, asset, request.method);
    } else {
      const asset = await env.ASSETS.fetch(request);
      response = isHtml(asset)
        ? markdownResponse(MARKDOWN_404, asset.status === 200 ? 200 : 404, asset, request.method)
        : asset;
    }
  } else {
    response = await env.ASSETS.fetch(request);
    if (isHtml(response)) {
      const websiteId = validDatafastWebsiteIdOrEmpty(env);
      if (websiteId && responseHasBodyToRewrite(request, response)) {
        response = appendPageviewScriptToHead(response, websiteId);
      } else {
        response = mutableCopyOf(response);
      }
      addVaryAccept(response.headers);
    }
  }

  if (isHome && response.ok) {
    response = mutableCopyOf(response);
    addVaryAccept(response.headers);
    response.headers.append("Link", HOMEPAGE_LINKS);
  }
  if (url.pathname === API_CATALOG_PATH && response.ok) {
    response = mutableCopyOf(response);
    response.headers.set(
      "Content-Type",
      'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
    );
    response.headers.set("Access-Control-Allow-Origin", "*");
  }
  return response;
}

function validDatafastWebsiteIdOrEmpty(env) {
  const id = (env.DATAFAST_WEBSITE_ID || "").trim();
  return /^dfid_[A-Za-z0-9]+$/.test(id) ? id : "";
}

let crawlerTrackedHandle;
let crawlerTrackedWebsiteId;

export default {
  fetch(request, env, ctx) {
    const websiteId = validDatafastWebsiteIdOrEmpty(env);
    if (!websiteId) return handle(request, env);
    if (crawlerTrackedWebsiteId !== websiteId) {
      crawlerTrackedHandle = withAICrawlerTracking(handle, { websiteId });
      crawlerTrackedWebsiteId = websiteId;
    }
    return crawlerTrackedHandle(request, env, ctx);
  },
};
