import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";

import { DEMOS, SCENES, STAGES, STEPS } from "../public/demos.js";
import { FIGURES } from "../public/figures.js";

const publicFile = (name) => new URL(`../public/${name}`, import.meta.url);
const read = (name) => readFileSync(publicFile(name), "utf8");
const page = read("index.html");
const styles = read("site.css");

const jsonOf = ({ lines }) => JSON.parse(lines.join("\n").replaceAll(", …", "").replace(/,(\s*[\]}])/g, "$1"));

test("every local file the page, stylesheet and scripts ask for exists", () => {
  const scripts = readdirSync(publicFile(".")).filter((name) => name.endsWith(".js"));
  const wanted = [
    ...[page, read("404.html")].flatMap((html) => [...html.matchAll(/(?:href|src)="\/([\w./-]+\.\w+)"/g)].map((match) => match[1])),
    ...[styles, read("404.html")].flatMap((css) => [...css.matchAll(/url\("\/([^"]+)"\)/g)].map((match) => match[1])),
    ...scripts.flatMap((name) => [...read(name).matchAll(/from "\.\/([^"]+)"/g)].map((match) => match[1])),
    "body.bin",
  ];
  assert.ok(wanted.length > 12);
  for (const name of wanted) assert.ok(existsSync(publicFile(name)), `${name} is missing`);
});

test("the page loads nothing from another host", () => {
  assert.doesNotMatch(page, /<(?:script|img|iframe)[^>]+src="https?:/);
  assert.doesNotMatch(page, /<link rel="(?:stylesheet|preload|modulepreload)"[^>]+href="https?:/);
  assert.doesNotMatch(styles, /url\("?https?:/);
});

test("the demo output is valid JSON once the ellipsis is removed", () => {
  for (const [name, demo] of Object.entries(DEMOS)) assert.doesNotThrow(() => jsonOf(demo), name);
});

test("each drawing uses the numbers in the JSON beside it", () => {
  const { readings } = jsonOf(DEMOS.weighins).weighins[0];
  const shares = ["muscle_mass", "hydration", "fat_mass_weight", "bone_mass"].map((key) => readings[key].value / readings.weight.value);
  assert.deepEqual(DEMOS.weighins.scene.options.values, shares);
  assert.deepEqual(DEMOS.weighins.scene.limbs, Object.keys(readings.muscle_mass_segments.segments));

  assert.equal(DEMOS.ecg.scene.bpm, jsonOf(DEMOS.ecg).heart_rate.value);

  const pressure = Object.fromEntries(jsonOf(DEMOS.bp).measures.map(({ key, value }) => [key, value]));
  assert.equal(DEMOS.bp.scene.options.systolic, pressure.systolic_bp);
  assert.equal(DEMOS.bp.scene.options.diastolic, pressure.diastolic_bp);

  const { segments } = jsonOf(DEMOS.sleep);
  assert.deepEqual(segments.map(({ state_name, duration_seconds }) => [state_name, duration_seconds / 60]), STAGES);
  segments.slice(1).forEach(({ start }, index) => {
    const before = segments[index];
    assert.equal(Date.parse(start), Date.parse(before.start) + before.duration_seconds * 1000);
  });

  assert.deepEqual(jsonOf(DEMOS.activity).activities.map(({ steps }) => steps), STEPS);
  assert.deepEqual(DEMOS.activity.scene.options.days, STEPS);
});

test("every scene and demo button in the page has something to draw", () => {
  const scenes = [...page.matchAll(/data-scene="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(scenes.toSorted(), Object.keys(SCENES).toSorted());
  const demos = [...page.matchAll(/data-demo="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(demos, Object.keys(DEMOS));
  for (const { figure, options = {} } of [...Object.values(DEMOS), ...Object.values(SCENES)].map(({ scene }) => scene)) {
    const points = [];
    FIGURES[figure](points, options);
    assert.equal(points.length % 4, 0);
    assert.ok(points.every(Number.isFinite), figure);
  }
});

test("example data on screen is labelled as example data", () => {
  assert.match(page, /<span class="label">Example data<\/span>/);
  assert.equal(page.match(/On screen: example/g).length, 4);
});

test("body.bin unpacks to the counts in its header", () => {
  const bytes = gunzipSync(readFileSync(publicFile("body.bin")));
  const [vertices, quads, bones] = [0, 4, 8].map((offset) => bytes.readUInt32LE(offset));
  assert.equal(bytes.length, 12 + bones * 12 + vertices * 6 + vertices * 3 + quads * 8);
  assert.equal(bones, 15);
});
