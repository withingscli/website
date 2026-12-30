import { blendTurns, clamp, compose, lerp, multiply, seededRandom, TAU, turn, turnAbout } from "./maths.js";

export const BONES = [
  "pelvis", "chest", "head", "upperArmLeft", "upperArmRight", "forearmLeft", "forearmRight", "handLeft", "handRight",
  "thighLeft", "thighRight", "shinLeft", "shinRight", "footLeft", "footRight",
];
const PARENTS = [-1, 0, 1, 1, 1, 3, 4, 5, 6, 0, 0, 9, 10, 11, 12];
const bone = Object.fromEntries(BONES.map((name, index) => [name, index]));

export const LIMBS = {
  right_arm: ["upperArmRight", "forearmRight", "handRight"],
  left_arm: ["upperArmLeft", "forearmLeft", "handLeft"],
  torso: ["pelvis", "chest"],
  right_leg: ["thighRight", "shinRight", "footRight"],
  left_leg: ["thighLeft", "shinLeft", "footLeft"],
};
export const litBones = (limb) => BONES.map((name) => (limb === "all" || LIMBS[limb]?.includes(name) ? 1 : 0));

async function gunzip(response) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  const isStillPacked = bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isStillPacked) return bytes.buffer;
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

export async function loadBody(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`body: ${response.status}`);
  const buffer = await gunzip(response);
  const [vertexCount, quadCount, boneCount] = new Uint32Array(buffer, 0, 3);
  const jointValues = new Float32Array(buffer, 12, boneCount * 3);
  let offset = 12 + boneCount * 12;

  const takeDeltas = (count, restartEvery) => {
    const low = new Uint8Array(buffer, offset, count);
    const high = new Uint8Array(buffer, offset + count, count);
    offset += count * 2;
    const out = new Int32Array(count);
    let running = 0;
    for (let index = 0; index < count; index += 1) {
      if (index % restartEvery === 0) running = 0;
      running += ((low[index] | (high[index] << 8)) << 16) >> 16;
      out[index] = (running << 16) >> 16;
    }
    return out;
  };

  const packedPositions = takeDeltas(vertexCount * 3, vertexCount);
  const packedSkin = new Uint8Array(buffer, offset, vertexCount * 3);
  offset += vertexCount * 3;
  const corners = takeDeltas(quadCount * 4, quadCount * 4);

  const positions = new Float32Array(vertexCount * 3);
  const skin = new Float32Array(vertexCount * 3);
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      positions[vertex * 3 + axis] = packedPositions[axis * vertexCount + vertex] / 16000;
      skin[vertex * 3 + axis] = packedSkin[axis * vertexCount + vertex] / (axis === 2 ? 255 : 1);
    }
  }

  const triangles = new Uint16Array(quadCount * 6);
  for (let quad = 0; quad < quadCount; quad += 1) {
    const [a, b, c, d] = corners.subarray(quad * 4, quad * 4 + 4);
    triangles.set([a, b, c, a, c, d], quad * 6);
  }

  const normals = new Float32Array(vertexCount * 3);
  for (let at = 0; at < triangles.length; at += 3) {
    const [a, b, c] = [triangles[at] * 3, triangles[at + 1] * 3, triangles[at + 2] * 3];
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const corner of [a, b, c]) {
      normals[corner] += nx;
      normals[corner + 1] += ny;
      normals[corner + 2] += nz;
    }
  }
  for (let at = 0; at < normals.length; at += 3) {
    const length = Math.hypot(normals[at], normals[at + 1], normals[at + 2]) || 1;
    normals[at] /= length;
    normals[at + 1] /= length;
    normals[at + 2] /= length;
  }

  const joints = Array.from({ length: boneCount }, (_, index) => [...jointValues.subarray(index * 3, index * 3 + 3)]);
  return { positions, normals, skin, triangles, joints };
}

export function scatterOverSkin({ positions, normals, skin, triangles }, count) {
  const random = seededRandom(4242);
  const areas = new Float64Array(triangles.length / 3);
  let total = 0;
  for (let index = 0; index < areas.length; index += 1) {
    const [a, b, c] = [0, 1, 2].map((corner) => triangles[index * 3 + corner] * 3);
    const u = [0, 1, 2].map((axis) => positions[b + axis] - positions[a + axis]);
    const v = [0, 1, 2].map((axis) => positions[c + axis] - positions[a + axis]);
    total += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    areas[index] = total;
  }
  const out = {
    positions: new Float32Array(count * 3),
    normals: new Float32Array(count * 3),
    skin: new Float32Array(count * 3),
  };
  let triangle = 0;
  for (let point = 0; point < count; point += 1) {
    const wanted = ((point + random()) / count) * total;
    while (triangle < areas.length - 1 && areas[triangle] < wanted) triangle += 1;
    const root = Math.sqrt(random()), side = random();
    const shares = [1 - root, root * (1 - side), root * side];
    const corners = [0, 1, 2].map((corner) => triangles[triangle * 3 + corner] * 3);
    for (let axis = 0; axis < 3; axis += 1) {
      for (let corner = 0; corner < 3; corner += 1) {
        out.positions[point * 3 + axis] += positions[corners[corner] + axis] * shares[corner];
        out.normals[point * 3 + axis] += normals[corners[corner] + axis] * shares[corner];
      }
      out.skin[point * 3 + axis] = skin[corners[0] + axis];
    }
  }
  return out;
}

export function growVessels(joints, heart) {
  const random = seededRandom(99);
  const positions = [], skin = [], distances = [];
  const at = (name) => joints[bone[name]];
  const add = (point, boneIndex, distance) => {
    positions.push(...point);
    skin.push(boneIndex, boneIndex, 1);
    distances.push(distance);
  };
  const between = (a, b, amount) => a.map((value, axis) => lerp(value, b[axis], amount));

  const vessel = (start, stops, density = 260, thickness = 0.004) => {
    let from = start, travelled = Math.hypot(...start.map((value, axis) => value - heart[axis]));
    for (const { to, on, bend = [0, 0, 0] } of stops) {
      const length = Math.hypot(...to.map((value, axis) => value - from[axis]));
      const steps = Math.ceil(length * density);
      for (let step = 0; step < steps; step += 1) {
        const amount = (step + random()) / steps;
        const arch = Math.sin(amount * Math.PI);
        const point = between(from, to, amount).map(
          (value, axis) => value + bend[axis] * arch + (random() - 0.5) * 2 * thickness,
        );
        add(point, bone[on], travelled + length * amount);
      }
      travelled += length;
      from = to;
    }
  };

  const arch = [heart[0] - 0.01, heart[1] + 0.085, heart[2] - 0.01];
  const navel = [0, at("pelvis")[1] + 0.02, at("pelvis")[2] + 0.02];
  vessel(heart, [{ to: arch, on: "chest", bend: [-0.02, 0, 0.01] }], 700, 0.008);
  vessel(arch, [{ to: navel, on: "chest", bend: [0.012, 0, -0.03] }], 520, 0.006);
  for (const side of ["Left", "Right"]) {
    const sign = side === "Left" ? 1 : -1;
    const fingertips = at(`hand${side}`).map((value, axis) => value + (value - at(`forearm${side}`)[axis]) * 0.42);
    const toes = [at(`foot${side}`)[0], 0.03, at(`foot${side}`)[2] + 0.12];
    const crown = [sign * 0.055, 1.66, at("head")[2] + 0.02];
    vessel(arch, [
      { to: [sign * 0.032, at("head")[1] + 0.03, at("head")[2] + 0.02], on: "chest" },
      { to: crown, on: "head", bend: [sign * 0.014, 0, 0.012] },
    ]);
    for (const offset of [-0.010, 0.010]) {
      vessel(arch, [
        { to: at(`upperArm${side}`), on: "chest", bend: [0, 0.03, 0.01] },
        { to: at(`forearm${side}`).map((value, axis) => value + (axis === 2 ? offset : 0)), on: `upperArm${side}`, bend: [0, 0, offset] },
        { to: at(`hand${side}`).map((value, axis) => value + (axis === 2 ? offset : 0)), on: `forearm${side}`, bend: [0, 0, offset] },
        { to: fingertips, on: `hand${side}`, bend: [0, 0, offset] },
      ], 170);
      vessel(navel, [
        { to: at(`thigh${side}`), on: "pelvis", bend: [0, 0.01, 0.02] },
        { to: at(`shin${side}`).map((value, axis) => value + (axis === 0 ? offset : 0)), on: `thigh${side}`, bend: [offset * 2, 0, 0.012] },
        { to: at(`foot${side}`).map((value, axis) => value + (axis === 0 ? offset : 0)), on: `shin${side}`, bend: [offset * 2, 0, -0.01] },
        { to: toes, on: `foot${side}`, bend: [offset, 0.02, 0] },
      ], 170);
    }
  }

  const lobes = [
    { centre: [0.008, -0.018, 0.004], radii: [0.046, 0.064, 0.041], lean: 0.55, points: 900 },
    { centre: [-0.022, 0.018, 0.006], radii: [0.031, 0.033, 0.031], lean: 0, points: 260 },
    { centre: [0.022, 0.026, -0.006], radii: [0.029, 0.029, 0.029], lean: 0, points: 230 },
  ];
  const insideLobe = (point, { centre, radii, lean }) => {
    const [x, y, z] = point.map((value, axis) => value - centre[axis]);
    const across = x * Math.cos(lean) + y * Math.sin(lean), along = -x * Math.sin(lean) + y * Math.cos(lean);
    return (across / radii[0]) ** 2 + (along / radii[1]) ** 2 + (z / radii[2]) ** 2;
  };
  for (const lobe of lobes) {
    for (let index = 0; index < lobe.points; index += 1) {
      const up = random() * 2 - 1, angle = random() * TAU, flat = Math.sqrt(1 - up * up);
      const across = flat * Math.cos(angle) * lobe.radii[0], along = up * lobe.radii[1], z = flat * Math.sin(angle) * lobe.radii[2];
      const point = [
        lobe.centre[0] + across * Math.cos(lobe.lean) - along * Math.sin(lobe.lean),
        lobe.centre[1] + across * Math.sin(lobe.lean) + along * Math.cos(lobe.lean),
        lobe.centre[2] + z,
      ];
      if (lobes.some((other) => other !== lobe && insideLobe(point, other) < 0.96)) continue;
      add(point.map((value, axis) => value + heart[axis]), bone.chest, -1);
    }
  }
  return { positions: new Float32Array(positions), skin: new Float32Array(skin), distances: new Float32Array(distances) };
}

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const STILL = [0, 0, 0, 1];

export function createPoser(joints) {
  const flexAxis = (upper, lower) => {
    const direction = joints[lower].map((value, axis) => value - joints[upper][axis]);
    return [direction[1], -direction[0], 0];
  };
  const elbowLeft = flexAxis(3, 5), elbowRight = flexAxis(4, 6);
  const pelvis = joints[0];

  const stand = (time) => {
    const breath = Math.sin(time * 1.05);
    const sway = Math.sin(time * 0.43);
    return {
      shift: [sway * 0.004, 0, 0],
      turns: {
        pelvis: turn(Y, sway * 0.02),
        chest: compose(turn(X, -0.012 - breath * 0.012), turn(Y, sway * 0.02)),
        head: compose(turn(X, 0.02 + breath * 0.010), turn(Y, sway * -0.05)),
        upperArmLeft: turn(Z, -0.50 + breath * 0.012),
        upperArmRight: turn(Z, 0.50 - breath * 0.012),
        forearmLeft: turn(elbowLeft, 0.16),
        forearmRight: turn(elbowRight, 0.16),
      },
    };
  };

  const run = (time) => {
    const stride = time * 8.2;
    const leg = (phase) => {
      const thigh = 0.40 + 0.86 * Math.sin(phase);
      const knee = 0.28 + 1.5 * Math.max(0, Math.cos(phase - 0.35)) ** 1.3;
      return { thigh: turn(X, -thigh), shin: turn(X, knee), foot: turn(X, 0.12 + 0.34 * Math.sin(phase + 2.4)) };
    };
    const left = leg(stride), right = leg(stride + Math.PI);
    const swing = Math.sin(stride);
    return {
      shift: [0, 0.035 + 0.035 * Math.cos(stride * 2 + 0.6), 0],
      turns: {
        pelvis: compose(turn(X, 0.20), turn(Y, swing * -0.14)),
        chest: compose(turn(X, 0.08), turn(Y, swing * 0.30)),
        head: compose(turn(X, -0.20), turn(Y, swing * -0.14)),
        upperArmLeft: compose(turn(X, 0.42 + swing * 0.80), turn(Z, -0.42)),
        upperArmRight: compose(turn(X, 0.42 - swing * 0.80), turn(Z, 0.42)),
        forearmLeft: turn(elbowLeft, 1.50 - swing * 0.25),
        forearmRight: turn(elbowRight, 1.50 + swing * 0.25),
        thighLeft: left.thigh, shinLeft: left.shin, footLeft: left.foot,
        thighRight: right.thigh, shinRight: right.shin, footRight: right.foot,
      },
    };
  };

  const float = (time) => {
    const breath = Math.sin(time * 1.05);
    return {
      shift: [-0.02, -0.22 + breath * 0.02, 0],
      turns: {
        pelvis: compose([-0.5, -0.5, -0.5, 0.5], turn(X, 0.05)),
        chest: turn(X, -0.10 - breath * 0.018),
        head: turn(X, -0.13),
        upperArmLeft: compose(turn(X, 0.30 + breath * 0.02), turn(Z, -0.42)),
        upperArmRight: compose(turn(X, 0.30 + breath * 0.02), turn(Z, 0.42)),
        forearmLeft: turn(elbowLeft, 0.06),
        forearmRight: turn(elbowRight, 0.06),
        thighLeft: turn(X, 0.08), thighRight: turn(X, 0.03),
        shinLeft: turn(X, 0.14), shinRight: turn(X, 0.10),
        footLeft: turn(X, 0.36), footRight: turn(X, 0.36),
      },
    };
  };

  return function matrices(time, amounts) {
    let pose = stand(time);
    for (const [amount, next] of [[amounts.run, run], [amounts.float, float]]) {
      if (amount < 0.001) continue;
      const other = next(time), mix = clamp(amount);
      const turns = {};
      for (const name of BONES) turns[name] = blendTurns(pose.turns[name] || STILL, other.turns[name] || STILL, mix);
      pose = { turns, shift: pose.shift.map((value, axis) => lerp(value, other.shift[axis], mix)) };
    }
    const world = [];
    BONES.forEach((name, index) => {
      const local = turnAbout(pose.turns[name] || STILL, index === 0 ? pelvis : joints[index], index === 0 ? pose.shift : undefined);
      world.push(index === 0 ? local : multiply(world[PARENTS[index]], local));
    });
    return world;
  };
}
