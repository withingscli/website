import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, extname, join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const scannedTrees = [
  { directory: "public", extensions: [".html", ".svg", ".js", ".css"] },
  { directory: "src", extensions: [".js"] },
  { directory: "test", extensions: [".js"] },
  { directory: "scripts", extensions: [".mjs"] },
  { directory: ".github", extensions: [".yml", ".yaml"] },
];
const scannedRootFiles = ["wrangler.jsonc", "package.json", "biome.json", ".htmlvalidate.json"];
const skippedDirectories = new Set(["node_modules", ".git", ".wrangler"]);

const keywordsBeforeRegex = new Set([
  "return", "typeof", "case", "in", "of", "void", "delete", "throw", "new", "else", "do", "yield", "await",
]);
const punctuationBeforeRegex = "(,=:[!&|?{};+-*%<>~^}";
const pinnedActionWithVersionTag = /^\s*(-\s+)?uses:\s+\S+@[0-9a-f]{40} # v\d+(\.\d+)*\s*$/;

const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const isWordCharacter = (character) => character !== undefined && /[A-Za-z0-9_$]/.test(character);
const isWhitespace = (character) => character === " " || character === "\t" || character === "\n" || character === "\r";

function endOfQuotedString(text, openingIndex) {
  const quote = text[openingIndex];
  let index = openingIndex + 1;
  while (index < text.length && text[index] !== quote && text[index] !== "\n") {
    index += text[index] === "\\" ? 2 : 1;
  }
  return index;
}

function endOfRegexLiteral(text, openingIndex) {
  let index = openingIndex + 1;
  let insideClass = false;
  while (index < text.length && text[index] !== "\n") {
    const character = text[index];
    if (character === "\\") index += 1;
    else if (character === "[") insideClass = true;
    else if (character === "]") insideClass = false;
    else if (character === "/" && !insideClass) break;
    index += 1;
  }
  return index;
}

function regexMayStartAfter(previousCharacter, previousWord) {
  if (previousCharacter === undefined) return true;
  if (isWordCharacter(previousCharacter)) return keywordsBeforeRegex.has(previousWord);
  return punctuationBeforeRegex.includes(previousCharacter);
}

function findJavaScriptComments(text, firstLine = 1) {
  const comments = [];
  const templateBraceDepths = [];
  let braceDepth = 0;
  let insideTemplateText = false;
  let previousCharacter;
  let previousWord = "";
  let index = 0;
  const report = (at) => comments.push(firstLine + lineOf(text, at) - 1);

  while (index < text.length) {
    const character = text[index];
    const next = text[index + 1];

    if (insideTemplateText) {
      if (character === "\\") index += 2;
      else if (character === "`") {
        insideTemplateText = false;
        previousCharacter = "`";
        index += 1;
      } else if (character === "$" && next === "{") {
        templateBraceDepths.push(braceDepth);
        braceDepth = 0;
        insideTemplateText = false;
        previousCharacter = "{";
        index += 2;
      } else index += 1;
      continue;
    }

    if (isWhitespace(character)) {
      index += 1;
    } else if (character === "/" && next === "/") {
      report(index);
      const lineEnd = text.indexOf("\n", index);
      index = lineEnd === -1 ? text.length : lineEnd;
    } else if (character === "/" && next === "*") {
      report(index);
      const close = text.indexOf("*/", index + 2);
      index = close === -1 ? text.length : close + 2;
    } else if (character === '"' || character === "'") {
      index = endOfQuotedString(text, index) + 1;
      previousCharacter = '"';
    } else if (character === "`") {
      insideTemplateText = true;
      index += 1;
    } else if (character === "/" && regexMayStartAfter(previousCharacter, previousWord)) {
      index = endOfRegexLiteral(text, index) + 1;
      previousCharacter = ")";
    } else if (isWordCharacter(character)) {
      let wordEnd = index;
      while (isWordCharacter(text[wordEnd])) wordEnd += 1;
      previousWord = text.slice(index, wordEnd);
      previousCharacter = text[wordEnd - 1];
      index = wordEnd;
    } else {
      if (character === "{") braceDepth += 1;
      if (character === "}") {
        if (braceDepth === 0 && templateBraceDepths.length > 0) {
          braceDepth = templateBraceDepths.pop();
          insideTemplateText = true;
          index += 1;
          continue;
        }
        braceDepth -= 1;
      }
      previousCharacter = character;
      index += 1;
    }
  }
  return comments;
}

function findStylesheetComments(text, firstLine = 1) {
  const comments = [];
  let index = 0;
  while (index < text.length) {
    const character = text[index];
    if (character === '"' || character === "'") {
      index = endOfQuotedString(text, index) + 1;
    } else if (character === "/" && text[index + 1] === "*") {
      comments.push(firstLine + lineOf(text, index) - 1);
      const close = text.indexOf("*/", index + 2);
      index = close === -1 ? text.length : close + 2;
    } else index += 1;
  }
  return comments;
}

function findMarkupComments(text) {
  const comments = [];
  const lowered = text.toLowerCase();
  const embeddedLanguages = [
    { open: "<script", close: "</script", find: findJavaScriptComments },
    { open: "<style", close: "</style", find: findStylesheetComments },
  ];
  let index = 0;
  while (index < text.length) {
    if (lowered.startsWith("<!--", index)) {
      comments.push(lineOf(text, index));
      const close = lowered.indexOf("-->", index + 4);
      index = close === -1 ? text.length : close + 3;
      continue;
    }
    const embedded = embeddedLanguages.find(
      ({ open }) => lowered.startsWith(open, index) && !isWordCharacter(lowered[index + open.length]),
    );
    if (!embedded) {
      index += 1;
      continue;
    }
    const contentStart = lowered.indexOf(">", index) + 1;
    if (contentStart === 0) break;
    const closeAt = lowered.indexOf(embedded.close, contentStart);
    const contentEnd = closeAt === -1 ? text.length : closeAt;
    comments.push(...embedded.find(text.slice(contentStart, contentEnd), lineOf(text, contentStart)));
    index = contentEnd;
  }
  return comments;
}

function hasYamlComment(line) {
  if (pinnedActionWithVersionTag.test(line)) return false;
  let openQuote = null;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (openQuote) {
      if (character === "\\" && openQuote === '"') index += 1;
      else if (character === openQuote) openQuote = null;
    } else if (character === '"') {
      openQuote = character;
    } else if (character === "'") {
      const isApostrophe = isWordCharacter(line[index - 1]) && isWordCharacter(line[index + 1]);
      if (!isApostrophe) openQuote = character;
    } else if (character === "#" && (index === 0 || isWhitespace(line[index - 1]))) {
      return true;
    }
  }
  return false;
}

function findYamlComments(text) {
  return text
    .split("\n")
    .map((line, lineIndex) => (hasYamlComment(line) ? lineIndex + 1 : 0))
    .filter(Boolean);
}

const findersByExtension = {
  ".html": findMarkupComments,
  ".svg": findMarkupComments,
  ".js": findJavaScriptComments,
  ".mjs": findJavaScriptComments,
  ".css": findStylesheetComments,
  ".jsonc": findJavaScriptComments,
  ".json": findJavaScriptComments,
  ".yml": findYamlComments,
  ".yaml": findYamlComments,
};

function filesUnder(directory, extensions) {
  const found = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!skippedDirectories.has(entry.name)) found.push(...filesUnder(path, extensions));
    } else if (extensions.includes(extname(entry.name))) {
      found.push(path);
    }
  }
  return found;
}

function handWrittenFiles() {
  return [
    ...scannedTrees.flatMap(({ directory, extensions }) => filesUnder(join(repoRoot, directory), extensions)),
    ...scannedRootFiles.map((name) => join(repoRoot, name)),
  ];
}

test("hand-written files contain no comments", () => {
  const files = handWrittenFiles();
  const scannedNames = files.map((file) => relative(repoRoot, file).split(sep).join("/"));
  for (const expected of [
    "public/index.html",
    "public/404.html",
    "public/favicon.svg",
    "public/site.css",
    "public/site.js",
    "public/shaders.js",
    "scripts/build-body.mjs",
    "src/index.js",
    "test/no-comments.test.js",
    ".github/workflows/deploy.yml",
    ".github/dependabot.yml",
    "wrangler.jsonc",
    "package.json",
  ]) {
    assert.ok(scannedNames.includes(expected), `${expected} is not being scanned`);
  }
  assert.ok(!scannedNames.some((name) => name.includes("node_modules") || name === "package-lock.json"));

  const offences = files.flatMap((file, fileIndex) =>
    findersByExtension[extname(file)](readFileSync(file, "utf8")).map((line) => `${scannedNames[fileIndex]}:${line}`),
  );
  assert.deepEqual(offences, [], `comments found (CLAUDE.md, Rules):\n${offences.join("\n")}`);
});

test("JavaScript and JSONC comments are reported with their line", () => {
  assert.deepEqual(findJavaScriptComments("const a = 1;\n// note\nconst b = 2; /* block\nmore */\n"), [2, 3]);
  assert.deepEqual(findJavaScriptComments('{\n  // why\n  "name": "x"\n}\n'), [2]);
  assert.deepEqual(findJavaScriptComments("const t = `a ${b /* inner */} c`;"), [1]);
  assert.deepEqual(findJavaScriptComments("const half = total / 2; // trailing"), [1]);
});

test("slashes inside JavaScript strings, templates and regexes are not comments", () => {
  const clean = [
    'const url = "https://example.com/a//b";',
    "const single = 'http://example.com/* not a comment */';",
    "const template = `https://${host}/path // still text /* too */`;",
    "const nested = `a ${`b // c ${d} /* e */`} f`;",
    "const pattern = /https?:\\/\\/[^/]*\\/\\*/.test(value);",
    "const classPattern = /[/*]+/g;",
    'const escaped = "a \\" // b";',
    "const ratio = width / height / 2;",
    '{ "homepage": "https://example.com/", "glob": "src/**/*.js" }',
  ].join("\n");
  assert.deepEqual(findJavaScriptComments(clean), []);
});

test("markup comments are reported, including inside script and style blocks", () => {
  const page = [
    "<!doctype html>",
    "<html><head>",
    "<!-- note -->",
    "<script>",
    "  // script note",
    "  var x = 1; /* block */",
    "</script>",
    "<style>",
    "  a { color: red; } /* style note */",
    "</style>",
    "</head></html>",
  ].join("\n");
  assert.deepEqual(findMarkupComments(page), [3, 5, 6, 9]);
  assert.deepEqual(findMarkupComments('<svg xmlns="http://www.w3.org/2000/svg"><!-- art --></svg>'), [1]);
});

test("doctype, URLs and colour values in markup are not comments", () => {
  const page = [
    "<!doctype html>",
    "<!DOCTYPE html>",
    '<html><head><link rel="canonical" href="https://example.com/">',
    '<script type="application/ld+json">{ "url": "https://example.com//x" }</script>',
    "<script>var u = 'https://example.com/'; var half = a / 2;</script>",
    "<style>",
    "  :root { --ink: #1a1a1a; --paper: #fff; }",
    "  a { background: url(https://example.com/a.png); content: \"/* text */\"; }",
    "</style>",
    '</head><body><a href="//example.com/#top">x</a></body></html>',
  ].join("\n");
  assert.deepEqual(findMarkupComments(page), []);
});

test("YAML and shell comments are reported with their line", () => {
  const workflow = ["# header", "name: Deploy", "on:", "  push: # trailing", "      # indented", "        echo hi # shell"].join("\n");
  assert.deepEqual(findYamlComments(workflow), [1, 4, 5, 6]);
});

test("the version tag after a pinned action SHA is the only allowed YAML comment", () => {
  const sha = "3d3c42e5aac5ba805825da76410c181273ba90b1";
  assert.deepEqual(findYamlComments(`      - uses: actions/checkout@${sha} # v7.0.1`), []);
  assert.deepEqual(findYamlComments(`        uses: owner/action/sub@${sha} # v2`), []);
  assert.deepEqual(findYamlComments(`      - uses: actions/checkout@${sha} # pinned for safety`), [1]);
  assert.deepEqual(findYamlComments("      - uses: actions/checkout@v7 # v7.0.1"), [1]);
  assert.deepEqual(findYamlComments(`      - run: echo ${sha} # v1.2.3`), [1]);
});

test("hashes inside YAML strings, expressions and shell snippets are not comments", () => {
  const workflow = [
    "name: Deploy",
    "      url: https://example.com/#section",
    "          TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}",
    '      prefix: "deps # not a comment"',
    "      colour: '#ff0000'",
    "          echo \"count: $#\" && echo ${#items[@]}",
    "          grep -qi '^link: .*rel=\"describedby\" # x' <<<\"$html\"",
    "          echo \"it's # quoted\"",
    "          echo don't; echo issue#12",
  ].join("\n");
  assert.deepEqual(findYamlComments(workflow), []);
});
