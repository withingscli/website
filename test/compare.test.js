import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");
const page = read("index.html");
const full = read("llms-full.txt");
const short = read("llms.txt");

const pageRows = [...page.matchAll(/<tr data-project="([^"]+)" data-readings="(\d+)" data-reads="(\d+)">/g)].map((m) => m.slice(1, 4).join(" "));
const textRows = [...full.matchAll(/^\| \[?([^\]|]+?)\]?(?:\([^)]*\))? \| (\d+) of 16 \| (\d+) of 12 \|/gm)].map((m) => m.slice(1, 4).join(" "));

test("the comparison lists wcli first and the 23 audited servers", () => {
  assert.equal(pageRows.length, 24);
  assert.equal(pageRows[0], "wcli 16 12");
});

test("no audited server but wcli scores both 16 of 16 and 12 of 12", () => {
  const both = pageRows.filter((row) => row.endsWith(" 16 12"));
  assert.deepEqual(both, ["wcli 16 12"]);
});

test("the page and llms-full.txt carry the same comparison", () => {
  assert.deepEqual(textRows, pageRows);
});

test("the comparison is reachable from the navigation and named in llms.txt", () => {
  assert.match(page, /<a class="hide-s" href="#compare">/);
  assert.match(page, /<section id="compare">/);
  assert.match(short, /23 public Withings MCP servers/);
});
