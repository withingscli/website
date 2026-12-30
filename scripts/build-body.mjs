import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const [sourceDirectory, outputFile = "public/body.bin"] = process.argv.slice(2);
if (!sourceDirectory) {
  console.error("usage: node scripts/build-body.mjs <directory with the MakeHuman files> [output]");
  process.exit(1);
}

const source = (name) => readFileSync(join(sourceDirectory, name), "utf8");

const HEIGHT_METRES = 1.75;
const TARGETS = [
  ["african-female-young", 1 / 6],
  ["african-male-young", 1 / 6],
  ["asian-female-young", 1 / 6],
  ["asian-male-young", 1 / 6],
  ["caucasian-female-young", 1 / 6],
  ["caucasian-male-young", 1 / 6],
  ["universal-female-young-maxmuscle-averageweight", 0.2],
  ["universal-male-young-maxmuscle-averageweight", 0.35],
];

const BONES = [
  { name: "pelvis", joint: "spine05____head", match: /^(root|pelvis|spine05)/ },
  { name: "chest", joint: "spine04____head", match: /^(spine0[1-4]|breast|clavicle|shoulder)/ },
  { name: "head", joint: "neck01____head", match: null },
  { name: "upperArmLeft", joint: "upperarm01.L____head", match: /^upperarm.*\.L$/ },
  { name: "upperArmRight", joint: "upperarm01.R____head", match: /^upperarm.*\.R$/ },
  { name: "forearmLeft", joint: "lowerarm01.L____head", match: /^lowerarm.*\.L$/ },
  { name: "forearmRight", joint: "lowerarm01.R____head", match: /^lowerarm.*\.R$/ },
  { name: "handLeft", joint: "wrist.L____head", match: /^(wrist|metacarpal|finger).*\.L$/ },
  { name: "handRight", joint: "wrist.R____head", match: /^(wrist|metacarpal|finger).*\.R$/ },
  { name: "thighLeft", joint: "upperleg01.L____head", match: /^upperleg.*\.L$/ },
  { name: "thighRight", joint: "upperleg01.R____head", match: /^upperleg.*\.R$/ },
  { name: "shinLeft", joint: "lowerleg01.L____head", match: /^lowerleg.*\.L$/ },
  { name: "shinRight", joint: "lowerleg01.R____head", match: /^lowerleg.*\.R$/ },
  { name: "footLeft", joint: "foot.L____head", match: /^(foot|toe).*\.L$/ },
  { name: "footRight", joint: "foot.R____head", match: /^(foot|toe).*\.R$/ },
];
const HEAD = 2;

const vertices = [];
const quads = [];
let group = "";
for (const line of source("base.obj").split("\n")) {
  if (line.startsWith("v ")) vertices.push(line.slice(2).trim().split(/\s+/).map(Number));
  else if (line.startsWith("g ")) group = line.slice(2).trim();
  else if (line.startsWith("f ") && group === "body") {
    const corners = line.slice(2).trim().split(/\s+/).map((corner) => Number.parseInt(corner, 10) - 1);
    quads.push(corners.length === 4 ? corners : [...corners, corners[2]]);
  }
}

for (const [name, weight] of TARGETS) {
  for (const line of source(`${name}.target`).split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const [index, x, y, z] = line.trim().split(/\s+/).map(Number);
    vertices[index][0] += x * weight;
    vertices[index][1] += y * weight;
    vertices[index][2] += z * weight;
  }
}

const skeleton = JSON.parse(source("default.mhskel"));
const jointAt = (name) => {
  const members = skeleton.joints[name];
  return [0, 1, 2].map((axis) => members.reduce((sum, index) => sum + vertices[index][axis], 0) / members.length);
};
const joints = BONES.map(({ joint }) => jointAt(joint));

const influences = vertices.map(() => new Float64Array(BONES.length));
const chestSoftness = new Float64Array(vertices.length);
const { weights } = JSON.parse(source("default_weights.mhw"));
for (const [bone, pairs] of Object.entries(weights)) {
  const matched = BONES.findIndex(({ match }) => match?.test(bone));
  for (const [index, weight] of pairs) {
    influences[index][matched === -1 ? HEAD : matched] += weight;
    if (bone.startsWith("breast")) chestSoftness[index] += weight;
  }
}

const neighbours = vertices.map(() => new Set());
for (const quad of quads) {
  quad.forEach((index, corner) => {
    const next = quad[(corner + 1) % quad.length];
    if (index === next) return;
    neighbours[index].add(next);
    neighbours[next].add(index);
  });
}

const hip = joints[9][1];
const smoothing = vertices.map(([x, y], index) => {
  const groin = Math.exp(-((x / 0.75) ** 2) - ((y - hip + 0.35) / 0.95) ** 2);
  return Math.min(1, Math.max(chestSoftness[index] * 0.9, groin) + 0.04);
});
for (let pass = 0; pass < 14; pass += 1) {
  const previous = vertices.map((vertex) => [...vertex]);
  for (let index = 0; index < vertices.length; index += 1) {
    const around = [...neighbours[index]];
    if (around.length === 0) continue;
    for (let axis = 0; axis < 3; axis += 1) {
      const mean = around.reduce((sum, other) => sum + previous[other][axis], 0) / around.length;
      vertices[index][axis] += (mean - previous[index][axis]) * smoothing[index] * 0.6;
    }
  }
}

const used = [...new Set(quads.flat())].sort((a, b) => a - b);
const renumbered = new Map(used.map((index, position) => [index, position]));
const heights = used.map((index) => vertices[index][1]);
const floor = Math.min(...heights);
const scale = HEIGHT_METRES / (Math.max(...heights) - floor);
const depth = (joints[13][2] + joints[14][2]) / 2;
const place = ([x, y, z]) => [x * scale, (y - floor) * scale, (z - depth) * scale];

const vertexCount = used.length;
const quadCount = quads.length;
const UNITS_PER_METRE = 16000;
const positions = new Int16Array(vertexCount * 3);
const skin = new Uint8Array(vertexCount * 3);
const previousOnAxis = [0, 0, 0];
used.forEach((original, vertex) => {
  place(vertices[original]).forEach((value, axis) => {
    const quantised = Math.round(value * UNITS_PER_METRE);
    positions[axis * vertexCount + vertex] = quantised - previousOnAxis[axis];
    previousOnAxis[axis] = quantised;
  });
  const ranked = [...influences[original]].map((weight, bone) => ({ weight, bone })).sort((a, b) => b.weight - a.weight);
  const [first, second] = ranked;
  skin[vertex] = first.bone;
  skin[vertexCount + vertex] = second.bone;
  skin[vertexCount * 2 + vertex] = Math.round((first.weight / (first.weight + second.weight)) * 255);
});

const corners = new Int16Array(quadCount * 4);
let previousCorner = 0;
quads.flat().forEach((original, position) => {
  const vertex = renumbered.get(original);
  corners[position] = vertex - previousCorner;
  previousCorner = vertex;
});

const splitBytes = (array) => {
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
  const low = Buffer.alloc(array.length);
  const high = Buffer.alloc(array.length);
  for (let index = 0; index < array.length; index += 1) {
    low[index] = bytes[index * 2];
    high[index] = bytes[index * 2 + 1];
  }
  return Buffer.concat([low, high]);
};

const header = Buffer.from(new Uint32Array([vertexCount, quadCount, BONES.length]).buffer);
const jointTable = Buffer.from(new Float32Array(joints.flatMap(place)).buffer);
const packed = gzipSync(
  Buffer.concat([header, jointTable, splitBytes(positions), Buffer.from(skin.buffer), splitBytes(corners)]),
  { level: 9 },
);
writeFileSync(outputFile, packed);
console.log(`${outputFile}: ${vertexCount} vertices, ${quadCount} quads, ${packed.length} bytes`);
