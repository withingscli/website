import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import worker from "../src/index.js";

const publicDirectory = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const readPublic = (name) => readFileSync(join(publicDirectory, name), "utf8");

const origin = "https://withingscli.com";
const browserAccept = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
const humanUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";
const datafastWebsiteId = "dfid_test123";
const pageviewScriptHost = "datafa.st/js/script.js";

const assetsByPath = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
  "/llms.txt": { file: "llms.txt", type: "text/plain; charset=utf-8" },
  "/llms-full.txt": { file: "llms-full.txt", type: "text/plain; charset=utf-8" },
  "/robots.txt": { file: "robots.txt", type: "text/plain; charset=utf-8" },
  "/.well-known/api-catalog": { file: ".well-known/api-catalog", type: "application/octet-stream" },
};

function stubAssets() {
  const requestedPaths = [];
  return {
    requestedPaths,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      requestedPaths.push(pathname);
      const asset = assetsByPath[pathname];
      const body = readPublic(asset ? asset.file : "404.html");
      const headers = new Headers({
        "Content-Type": asset ? asset.type : "text/html; charset=utf-8",
        "Content-Length": String(Buffer.byteLength(body)),
        ETag: '"stub-etag"',
      });
      return new Response(request.method === "HEAD" ? null : body, { status: asset ? 200 : 404, headers });
    },
  };
}

class StubHTMLRewriter {
  static constructed = 0;
  #appended = "";

  constructor() {
    StubHTMLRewriter.constructed += 1;
  }

  on(selector, handlers) {
    assert.equal(selector, "head");
    handlers.element({
      append: (content, options) => {
        assert.deepEqual(options, { html: true });
        this.#appended += content;
      },
    });
    return this;
  }

  transform(response) {
    const appended = this.#appended;
    const rewrite = async () => (await response.text()).replace("</head>", `${appended}</head>`);
    const body = new ReadableStream({
      async start(controller) {
        controller.enqueue(new TextEncoder().encode(await rewrite()));
        controller.close();
      },
    });
    return new Response(body, response);
  }
}

globalThis.HTMLRewriter = StubHTMLRewriter;

const outboundFetches = [];
globalThis.fetch = async (input) => {
  outboundFetches.push(String(input?.url ?? input));
  return new Response(null, { status: 204 });
};

async function askAsHuman(path, { accept = browserAccept, websiteId, method = "GET" } = {}) {
  const env = { ASSETS: stubAssets() };
  if (websiteId !== undefined) env.DATAFAST_WEBSITE_ID = websiteId;
  const request = new Request(origin + path, {
    method,
    headers: { Accept: accept, "User-Agent": humanUserAgent },
  });
  const response = await worker.fetch(request, env, { waitUntil() {}, passThroughOnException() {} });
  return { response, body: await response.text(), assets: env.ASSETS };
}

const varyValues = (response) =>
  (response.headers.get("Vary") || "").split(",").map((value) => value.trim().toLowerCase());

test("/ serves HTML by default with the RFC 8288 Link entries and Vary: Accept", async () => {
  const { response, body } = await askAsHuman("/");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), new RegExp("^text/html"));
  assert.equal(body, readPublic("index.html"));
  assert.ok(varyValues(response).includes("accept"));
  assert.deepEqual(response.headers.get("Link").split(", "), [
    '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
    '<https://github.com/withingscli/withings#readme>; rel="service-doc"; type="text/html"',
    '</llms.txt>; rel="describedby"; type="text/plain"',
    '</llms-full.txt>; rel="describedby"; type="text/markdown"',
    '</>; rel="alternate"; type="text/markdown"',
    '</sitemap.xml>; rel="sitemap"; type="application/xml"',
  ]);
});

test("wildcards alone never select markdown", async () => {
  const { response } = await askAsHuman("/", { accept: "*/*" });
  assert.match(response.headers.get("Content-Type"), new RegExp("^text/html"));
});

test("/ with Accept: text/markdown returns llms-full.txt as markdown with a token estimate", async () => {
  const { response, body, assets } = await askAsHuman("/", { accept: "text/markdown" });
  const markdown = readPublic("llms-full.txt");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "text/markdown; charset=utf-8");
  assert.equal(body, markdown);
  assert.equal(response.headers.get("x-markdown-tokens"), String(Math.ceil(markdown.length / 4)));
  assert.ok(varyValues(response).includes("accept"));
  assert.match(response.headers.get("Link"), new RegExp('rel="describedby"'));
  assert.equal(response.headers.get("ETag"), null);
  assert.equal(response.headers.get("Content-Length"), null);
  assert.deepEqual(assets.requestedPaths, ["/llms-full.txt"]);
});

test("an unknown path returns the 404 page with status 404", async () => {
  const { response, body } = await askAsHuman("/no-such-page");
  assert.equal(response.status, 404);
  assert.match(response.headers.get("Content-Type"), new RegExp("^text/html"));
  assert.equal(body, readPublic("404.html"));
  assert.ok(varyValues(response).includes("accept"));
  assert.equal(response.headers.get("Link"), null);
});

test("an unknown path with Accept: text/markdown returns a markdown 404", async () => {
  const { response, body } = await askAsHuman("/no-such-page", { accept: "text/markdown" });
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("Content-Type"), "text/markdown; charset=utf-8");
  assert.match(body, new RegExp("^# 404"));
  assert.ok(body.includes("https://withingscli.com/llms-full.txt"));
  assert.equal(response.headers.get("x-markdown-tokens"), String(Math.ceil(body.length / 4)));
  assert.ok(varyValues(response).includes("accept"));
});

test("a non-HTML asset passes through untouched under Accept: text/markdown", async () => {
  const { response, body } = await askAsHuman("/robots.txt", { accept: "text/markdown" });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), new RegExp("^text/plain"));
  assert.equal(body, readPublic("robots.txt"));
});

test("/.well-known/api-catalog is served as application/linkset+json", async () => {
  const { response, body } = await askAsHuman("/.well-known/api-catalog", { accept: "*/*" });
  assert.equal(response.status, 200);
  assert.equal(
    response.headers.get("Content-Type"),
    'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
  );
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(body, readPublic(".well-known/api-catalog"));
  assert.ok(Array.isArray(JSON.parse(body).linkset));
});

test("with no DataFast id nothing is injected", async () => {
  for (const websiteId of [undefined, "", "not-a-datafast-id"]) {
    StubHTMLRewriter.constructed = 0;
    const { response, body } = await askAsHuman("/", { websiteId });
    assert.equal(body, readPublic("index.html"));
    assert.ok(!body.includes(pageviewScriptHost));
    assert.equal(StubHTMLRewriter.constructed, 0);
    assert.equal(response.headers.get("ETag"), '"stub-etag"');
  }
});

test("with a DataFast id the pageview tag is injected into the head of HTML", async () => {
  const { response, body } = await askAsHuman("/", { websiteId: datafastWebsiteId });
  const tag =
    `<script defer data-website-id="${datafastWebsiteId}" data-domain="withingscli.com" ` +
    `src="https://${pageviewScriptHost}"></script>`;
  assert.equal(response.status, 200);
  assert.equal(body, readPublic("index.html").replace("</head>", `${tag}</head>`));
  assert.equal(response.headers.get("ETag"), null);
  assert.equal(response.headers.get("Content-Length"), null);
  assert.ok(varyValues(response).includes("accept"));
  assert.match(response.headers.get("Link"), new RegExp('rel="api-catalog"'));

  const notFound = await askAsHuman("/no-such-page", { websiteId: datafastWebsiteId });
  assert.equal(notFound.response.status, 404);
  assert.ok(notFound.body.includes(tag));
});

test("with a DataFast id nothing is injected into non-HTML responses", async () => {
  const markdown = await askAsHuman("/", { accept: "text/markdown", websiteId: datafastWebsiteId });
  assert.equal(markdown.body, readPublic("llms-full.txt"));

  const markdownNotFound = await askAsHuman("/no-such-page", { accept: "text/markdown", websiteId: datafastWebsiteId });
  assert.ok(!markdownNotFound.body.includes(pageviewScriptHost));

  const robots = await askAsHuman("/robots.txt", { websiteId: datafastWebsiteId });
  assert.equal(robots.body, readPublic("robots.txt"));

  const catalog = await askAsHuman("/.well-known/api-catalog", { accept: "*/*", websiteId: datafastWebsiteId });
  assert.equal(catalog.body, readPublic(".well-known/api-catalog"));

  const head = await askAsHuman("/", { method: "HEAD", websiteId: datafastWebsiteId });
  assert.equal(head.body, "");
});

test("only AI crawler requests are reported to DataFast", async () => {
  assert.deepEqual(outboundFetches, []);

  const pendingReports = [];
  const crawlerRequest = new Request(`${origin}/`, {
    headers: { Accept: "*/*", "User-Agent": "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)" },
  });
  const response = await worker.fetch(
    crawlerRequest,
    { ASSETS: stubAssets(), DATAFAST_WEBSITE_ID: datafastWebsiteId },
    { waitUntil: (promise) => pendingReports.push(promise), passThroughOnException() {} },
  );
  await Promise.all(pendingReports);

  assert.equal(response.status, 200);
  assert.equal(outboundFetches.length, 1);
  assert.equal(new URL(outboundFetches[0]).hostname, "datafa.st");
});
