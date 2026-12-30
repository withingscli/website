import { createPoser, growVessels, litBones, loadBody, scatterOverSkin } from "./anatomy.js";
import { FIGURES, spareOrbits } from "./figures.js";
import { clamp, colour, lerp, lerpAll, lookAt, multiply, perspective, seededRandom, smooth, TAU } from "./maths.js";
import * as shaders from "./shaders.js";

const GLYPHS = "0123456789{}:\",.";
const FIELD_OF_VIEW = (28 * Math.PI) / 180;
const PAPER_PER_BEAT = 0.92;
const PEN_AT = 0.25;
const PEAK_AT = 0.375;
const SHOCK_AT = 0.3;
const FIRST_BEAT_AT = 1.9;

export const COLOURS = {
  phosphor: ["#5fe3a1", "#d8fff0"],
  pulse: ["#ff5a45", "#ffd2c4"],
  pressure: ["#ffb35c", "#ff5a45"],
  night: ["#7fb2ff", "#c5b6ff"],
  daylight: ["#f0c36a", "#ff8a5c"],
};
const ACCENT = colour("#4fe39c");
const HOT = colour("#ff4a36");

export const HERO_VIEW = {
  yaw: -0.34, pitch: 0.13, distance: 4.55, target: [0, 0.86, 0], shift: [0, -0.02], run: 0, float: 0, scale: 1, halo: 1, zoom: 0,
};

function compile(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  const parts = [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]].map(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(parts.map((shader) => gl.getShaderInfoLog(shader)).join("\n") + gl.getProgramInfoLog(program));
  }
  const uniforms = {};
  for (let index = 0; index < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); index += 1) {
    const { name } = gl.getActiveUniform(program, index);
    uniforms[name.replace("[0]", "")] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

function roundedSlab(halfSize, corner, height) {
  const outline = [];
  for (let quarter = 0; quarter < 4; quarter += 1) {
    const centre = [[1, 1], [-1, 1], [-1, -1], [1, -1]][quarter].map((sign) => sign * (halfSize - corner));
    for (let step = 0; step <= 8; step += 1) {
      const angle = ((quarter + step / 8) * Math.PI) / 2;
      outline.push([centre[0] + Math.cos(angle) * corner, centre[1] + Math.sin(angle) * corner, Math.cos(angle), Math.sin(angle)]);
    }
  }
  const positions = [], normals = [];
  outline.forEach((point, index) => {
    const next = outline[(index + 1) % outline.length];
    positions.push(0, height, 0, next[0], height, next[1], point[0], height, point[1]);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    const wall = [[point, 0], [point, height], [next, height], [point, 0], [next, height], [next, 0]];
    for (const [[x, z, nx, nz], y] of wall) {
      positions.push(x, y, z);
      normals.push(nx, 0, nz);
    }
  });
  return { positions: new Float32Array(positions), normals: new Float32Array(normals) };
}

function openCylinder(radius, height) {
  const positions = [];
  for (let index = 0; index <= 72; index += 1) {
    const angle = (index / 72) * TAU;
    positions.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    positions.push(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
  }
  return new Float32Array(positions);
}

export function createStage({ still = false, onLimb = () => {} } = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "stage-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", {
    alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: "high-performance",
  });
  if (!gl) return null;

  const compact = Math.min(innerWidth, screen.width) < 700;
  const SKIN_GLYPHS = compact ? 7000 : 11000;
  const DATA_GLYPHS = compact ? 5200 : 8200;
  const hasHalfFloat = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
  gl.getExtension("OES_texture_float_linear");
  const targetFormat = hasHalfFloat ? gl.RGBA16F : gl.RGBA8;

  let pixelRatioCap = compact ? 2 : 1.75;
  let programs, meshes, targets, anatomy, poser, atlasTexture;
  let host = null, size = { width: 1, height: 1, ratio: 1 };
  let frame = 0, lastTime = 0, time = 0, introTime = still ? 99 : 0, isVisible = false, slowness = 0, framesSeen = 0;
  let paperTravel = PEN_AT, beatsPerMinute = 61, beatAmount = 0, secondsSinceBeat = 9, secondsSinceShock = 99, beatPeriod = 1, beatIndex = 0;
  let stir = 0, quiet = [9, 9, 9, 9], quietElement = null;
  const pointer = { x: 0, y: 0, wantedX: 0, wantedY: 0, clipX: 9, clipY: 9, strength: 0, wantedStrength: 0 };
  const spin = { yaw: 0, speed: 0, grab: null };
  let view = structuredClone(HERO_VIEW), wantedView = structuredClone(HERO_VIEW);
  let lit = new Float32Array(15), wantedLit = new Float32Array(15);
  let limbCycle = null, limbNames = [], limbShown = -1, hasStarted = still;
  const from = new Float32Array(DATA_GLYPHS * 4), to = new Float32Array(DATA_GLYPHS * 4), seeds = new Float32Array(DATA_GLYPHS * 4);
  let paletteFrom = COLOURS.phosphor.map(colour), paletteTo = paletteFrom;
  let mix = 1, turnFrom = 0, turnTo = 0, turnSpeed = 0.1, descend = 0, wantedDescend = 0, breath = 0, wantedBreath = 0;
  let centre = [0, 0, 0], wantedCentre = [0, 0, 0];
  const random = seededRandom(77);
  for (let index = 0; index < seeds.length; index += 1) seeds[index] = random();
  spareOrbits(to, 0, DATA_GLYPHS);
  from.set(to);

  const array = (program, attributes, { index } = {}) => {
    const vertexArray = gl.createVertexArray();
    const buffers = {};
    gl.bindVertexArray(vertexArray);
    for (const [name, [data, width, usage = gl.STATIC_DRAW]] of Object.entries(attributes)) {
      const location = gl.getAttribLocation(program.program, name);
      buffers[name] = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
      gl.bufferData(gl.ARRAY_BUFFER, data, usage);
      if (location < 0) continue;
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, width, gl.FLOAT, false, 0, 0);
    }
    if (index) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return { vertexArray, buffers };
  };

  const randomGlyphs = (count) => Float32Array.from({ length: count }, () => Math.floor(random() * (random() < 0.62 ? 10 : 16)));
  const randomSeeds = (count) => Float32Array.from({ length: count * 4 }, random);

  function drawAtlas() {
    const sheet = document.createElement("canvas");
    sheet.width = 256;
    sheet.height = 256;
    const pen = sheet.getContext("2d");
    pen.font = '600 52px "Geist Mono", ui-monospace, Menlo, monospace';
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillStyle = "#fff";
    for (const [index, glyph] of [...GLYPHS].entries()) {
      pen.fillText(glyph, (index % 4) * 64 + 32, Math.floor(index / 4) * 64 + 34);
    }
    atlasTexture ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  function build() {
    atlasTexture = undefined;
    targets = undefined;
    programs = {
      body: compile(gl, shaders.bodyVertex, shaders.bodyFragment),
      skin: compile(gl, shaders.skinVertex, shaders.glyphFragment),
      data: compile(gl, shaders.dataVertex, shaders.glyphFragment),
      vessels: compile(gl, shaders.vesselVertex, shaders.dotFragment),
      floor: compile(gl, shaders.floorVertex, shaders.floorFragment),
      scale: compile(gl, shaders.scaleVertex, shaders.scaleFragment),
      halo: compile(gl, shaders.haloVertex, shaders.haloFragment),
      beam: compile(gl, shaders.beamVertex, shaders.beamFragment),
      blur: compile(gl, shaders.screenVertex, shaders.blurFragment),
      finish: compile(gl, shaders.screenVertex, shaders.finishFragment),
    };
    const square = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    const slab = roundedSlab(0.235, 0.06, 0.034);
    const cylinder = openCylinder(0.30, 1.9);
    meshes = {
      floor: array(programs.floor, { aCorner: [square, 2] }),
      halo: array(programs.halo, { aCorner: [square, 2] }),
      screen: array(programs.blur, { aCorner: [square, 2] }),
      finish: array(programs.finish, { aCorner: [square, 2] }),
      scale: { ...array(programs.scale, { aPosition: [slab.positions, 3], aNormal: [slab.normals, 3] }), count: slab.positions.length / 3 },
      beam: { ...array(programs.beam, { aPosition: [cylinder, 3] }), count: cylinder.length / 3 },
      data: array(programs.data, {
        aFrom: [from, 4, gl.DYNAMIC_DRAW], aTo: [to, 4, gl.DYNAMIC_DRAW], aSeed: [seeds, 4], aGlyph: [randomGlyphs(DATA_GLYPHS), 1],
      }),
    };
    if (anatomy) buildAnatomy();
    drawAtlas();
  }

  function buildAnatomy() {
    const { mesh, glyphs, vessels } = anatomy;
    const vesselCount = vessels.distances.length;
    meshes.body = {
      ...array(programs.body, { aPosition: [mesh.positions, 3], aNormal: [mesh.normals, 3], aSkin: [mesh.skin, 3] }, { index: mesh.triangles }),
      count: mesh.triangles.length,
    };
    meshes.skin = array(programs.skin, {
      aPosition: [glyphs.positions, 3], aNormal: [glyphs.normals, 3], aSkin: [glyphs.skin, 3],
      aSeed: [randomSeeds(SKIN_GLYPHS), 4], aGlyph: [randomGlyphs(SKIN_GLYPHS), 1],
    });
    meshes.vessels = {
      ...array(programs.vessels, {
        aPosition: [vessels.positions, 3], aSkin: [vessels.skin, 3], aDistance: [vessels.distances, 1], aSeed: [randomSeeds(vesselCount), 4],
      }),
      count: vesselCount,
    };
  }

  try {
    build();
  } catch (error) {
    console.warn("stage: falling back to the still image", error);
    return null;
  }

  const ready = loadBody("/body.bin").then((mesh) => {
    const heart = [0.018, lerp(mesh.joints[1][1], mesh.joints[2][1], 0.60), mesh.joints[1][2] + 0.045];
    anatomy = { mesh, heart, glyphs: scatterOverSkin(mesh, SKIN_GLYPHS), vessels: growVessels(mesh.joints, heart) };
    poser = createPoser(mesh.joints);
    buildAnatomy();
    if (!frame) draw();
  });

  function texture(width, height) {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texStorage2D(gl.TEXTURE_2D, 1, targetFormat, width, height);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made, 0);
    return { texture: made, framebuffer, width, height };
  }

  function discardTargets() {
    if (!targets) return;
    for (const { texture: made, framebuffer } of [targets.scene, ...targets.levels.flat()]) {
      gl.deleteTexture(made);
      gl.deleteFramebuffer(framebuffer);
    }
    gl.deleteFramebuffer(targets.samples.framebuffer);
    gl.deleteRenderbuffer(targets.samples.colourBuffer);
    gl.deleteRenderbuffer(targets.samples.depthBuffer);
  }

  function buildTargets(width, height) {
    discardTargets();
    gl.activeTexture(gl.TEXTURE1);
    const most = gl.getInternalformatParameter(gl.RENDERBUFFER, targetFormat, gl.SAMPLES)?.[0] ?? 0;
    const samples = Math.min(4, most);
    const framebuffer = gl.createFramebuffer(), colourBuffer = gl.createRenderbuffer(), depthBuffer = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.bindRenderbuffer(gl.RENDERBUFFER, colourBuffer);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, targetFormat, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colourBuffer);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthBuffer);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthBuffer);
    const levels = [4, 8, 20].map((shrink) => {
      const w = Math.max(2, Math.round(width / shrink)), h = Math.max(2, Math.round(height / shrink));
      return [texture(w, h), texture(w, h)];
    });
    targets = { width, height, samples: { framebuffer, colourBuffer, depthBuffer }, scene: texture(width, height), levels };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function measure() {
    if (!host) return;
    const width = host.clientWidth, height = host.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(Math.max(devicePixelRatio || 1, 1.25), pixelRatioCap);
    size = { width, height, ratio };
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h || !targets) {
      canvas.width = w;
      canvas.height = h;
      buildTargets(w, h);
    }
    if (!frame) draw();
  }

  function measureQuiet() {
    if (!quietElement?.isConnected) {
      quiet = [9, 9, 9, 9];
      return;
    }
    const outer = canvas.getBoundingClientRect(), inner = quietElement.getBoundingClientRect();
    const across = (x) => ((x - outer.left) / outer.width) * 2 - 1, up = (y) => 1 - ((y - outer.top) / outer.height) * 2;
    quiet = [across(inner.left), up(inner.bottom), across(inner.right), up(inner.top)];
  }

  function camera() {
    const arrival = still ? 1 : 1 - (1 - clamp((introTime - 0.1) / 3.1)) ** 4;
    const aspect = size.width / size.height;
    const yaw = view.yaw + spin.yaw + pointer.x * 0.22 + lerp(-1.5, 0, arrival);
    const pitch = clamp(view.pitch + pointer.y * 0.07 + lerp(0.16, 0, arrival), -0.05, 1.3);
    const distance = view.distance * lerp(0.42, 1, arrival);
    const target = [view.target[0], lerp(0.25, view.target[1], arrival), view.target[2]];
    const eye = [
      target[0] + Math.sin(yaw) * Math.cos(pitch) * distance,
      target[1] + Math.sin(pitch) * distance,
      target[2] + Math.cos(yaw) * Math.cos(pitch) * distance,
    ];
    const projection = perspective(FIELD_OF_VIEW, aspect, 0.1, 40);
    projection[8] = -view.shift[0] * arrival;
    projection[9] = -view.shift[1] * arrival;
    const viewMatrix = lookAt(eye, target);
    return { eye, viewProjection: multiply(projection, viewMatrix), aspect };
  }

  function draw() {
    if (!host || !targets || gl.isContextLost()) return;
    const { eye, viewProjection, aspect } = camera();
    const sinceShock = secondsSinceShock;
    const shockOn = sinceShock < 3 ? 1 : 0;
    const build = still ? 9 : lerp(-0.05, 1.82, smooth(clamp((introTime - 0.55) / 1.7)));
    const formed = clamp((introTime - 0.35) / 1.4, 0, 9) * 1.35;
    const light = clamp((introTime - 0.5) / 1.6);
    const scaleOn = view.scale * clamp(introTime / 0.45);
    const isBuilding = build < 1.8;
    const scan = isBuilding ? build : 0.9 + Math.sin(time * 0.72) * 0.93;
    const scanOn = isBuilding ? 1 : view.halo;
    const heart = anatomy?.heart ?? [0, 1.3, 0];
    const pulse = secondsSinceBeat * 1.9, previousPulse = pulse + beatPeriod * 1.9;
    const bones = new Float32Array(15 * 16);
    if (poser) {
      poser(time, { run: view.run, float: view.float }).forEach((matrix, index) => {
        const lifted = new Float32Array(matrix);
        lifted[13] += 0.034 * view.scale;
        bones.set(lifted, index * 16);
      });
    }

    const use = ({ program, uniforms }, values) => {
      gl.useProgram(program);
      const shared = {
        uViewProjection: viewProjection, uEye: eye, uAccent: ACCENT, uHot: HOT, uHeart: heart, uTime: time, uBones: bones, uLit: lit,
        uBuild: build, uScan: scan, uScanOn: scanOn, uBeat: beatAmount, uPulse: pulse, uPreviousPulse: previousPulse,
        uShock: sinceShock, uShockOn: shockOn, uScale: scaleOn, uDpr: size.ratio,
        uPixelsPerMetre: (canvas.height / 2) / Math.tan(FIELD_OF_VIEW / 2), ...values,
      };
      for (const [name, location] of Object.entries(uniforms)) {
        const value = shared[name];
        if (value === undefined) continue;
        if (name === "uBones" || name === "uViewProjection") gl.uniformMatrix4fv(location, false, value);
        else if (name === "uLit") gl.uniform1fv(location, value);
        else if (typeof value === "number") gl.uniform1f(location, value);
        else if (value.length === 2) gl.uniform2fv(location, value);
        else if (value.length === 3) gl.uniform3fv(location, value);
        else gl.uniform4fv(location, value);
      }
      if (uniforms.uAtlas) gl.uniform1i(uniforms.uAtlas, 0);
    };

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.samples.framebuffer);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (anatomy) {
      use(programs.body, { uLight: light });
      gl.bindVertexArray(meshes.body.vertexArray);
      gl.drawElements(gl.TRIANGLES, meshes.body.count, gl.UNSIGNED_SHORT, 0);
    }
    if (scaleOn > 0.02) {
      use(programs.scale);
      gl.bindVertexArray(meshes.scale.vertexArray);
      gl.drawArrays(gl.TRIANGLES, 0, meshes.scale.count);
    }

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    use(programs.floor, { uTravel: paperTravel, uFloor: clamp(introTime / 0.6) });
    gl.bindVertexArray(meshes.floor.vertexArray);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (anatomy) {
      gl.disable(gl.DEPTH_TEST);
      use(programs.vessels, { uZoom: view.zoom });
      gl.bindVertexArray(meshes.vessels.vertexArray);
      gl.drawArrays(gl.POINTS, 0, meshes.vessels.count);
      gl.enable(gl.DEPTH_TEST);

      use(programs.skin, {
        uForm: formed, uStir: stir, uAspect: aspect, uPointer: [pointer.clipX, pointer.clipY, pointer.strength],
      });
      gl.bindVertexArray(meshes.skin.vertexArray);
      gl.drawArrays(gl.POINTS, 0, SKIN_GLYPHS);
    }

    if (scaleOn > 0.02) {
      use(programs.beam);
      gl.bindVertexArray(meshes.beam.vertexArray);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, meshes.beam.count);
    }
    const halo = (isBuilding ? smooth(clamp((introTime - 0.5) * 4)) : 1) * view.halo;
    if (halo > 0.02) {
      use(programs.halo, { uHeight: scan + 0.034, uHalo: halo, uCentre: [0, 0, 0] });
      gl.bindVertexArray(meshes.halo.vertexArray);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    use(programs.data, {
      uFromA: paletteFrom[0], uFromB: paletteFrom[1], uToA: paletteTo[0], uToB: paletteTo[1], uCentre: centre,
      uMix: mix, uFromTurn: turnFrom, uToTurn: turnTo, uIn: clamp((introTime - 0.5) / 2.4), uDescend: descend, uBreath: breath, uQuiet: quiet,
    });
    gl.bindVertexArray(meshes.data.vertexArray);
    gl.drawArrays(gl.POINTS, 0, DATA_GLYPHS);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.samples.framebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.scene.framebuffer);
    gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(meshes.screen.vertexArray);
    gl.activeTexture(gl.TEXTURE1);
    let source = targets.scene;
    targets.levels.forEach(([first, second], level) => {
      const passes = [[source, first, [1 / first.width, 0], level === 0 ? 1 : 0], [first, second, [0, 1 / first.height], 0]];
      for (const [input, output, step, threshold] of passes) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, output.framebuffer);
        gl.viewport(0, 0, output.width, output.height);
        gl.bindTexture(gl.TEXTURE_2D, input.texture);
        use(programs.blur, { uStep: step, uThreshold: threshold });
        gl.uniform1i(programs.blur.uniforms.uSource, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      source = second;
    });

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    use(programs.finish, {
      uBloom: 0.62, uBurst: Math.exp(-sinceShock * 2.4) * shockOn, uFocus: [0.5 + view.shift[0] / 2, 0.35],
    });
    [targets.scene, ...targets.levels.map(([, second]) => second)].forEach((target, index) => {
      gl.activeTexture(gl.TEXTURE1 + index);
      gl.bindTexture(gl.TEXTURE_2D, target.texture);
      gl.uniform1i(programs.finish.uniforms[["uScene", "uNear", "uMiddle", "uFar"][index]], 1 + index);
    });
    gl.bindVertexArray(meshes.finish.vertexArray);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  function advanceView(delta) {
    const follow = 1 - Math.exp(-delta * 3.4);
    for (const key of Object.keys(view)) {
      view[key] = Array.isArray(view[key]) ? lerpAll(view[key], wantedView[key], follow) : lerp(view[key], wantedView[key], follow);
    }
  }

  function advanceHeart(delta) {
    const speed = (PAPER_PER_BEAT * beatsPerMinute) / 60;
    paperTravel += speed * delta;
    beatPeriod = 60 / beatsPerMinute;
    const beats = (paperTravel - PEN_AT) / PAPER_PER_BEAT - PEAK_AT;
    if (Math.floor(beats) !== beatIndex) {
      beatIndex = Math.floor(beats);
      if (introTime > FIRST_BEAT_AT) secondsSinceBeat = 0;
    }
    secondsSinceBeat += delta;
    const since = secondsSinceBeat;
    beatAmount = Math.exp(-since * 6.5) + 0.42 * Math.exp(-(((since - 0.27) / 0.07) ** 2));
  }

  function advance(now) {
    frame = requestAnimationFrame(advance);
    const elapsed = (now - lastTime) / 1000;
    lastTime = now;
    const delta = Math.min(elapsed, 0.05);
    framesSeen += 1;
    if (elapsed < 0.2 && framesSeen > 20) {
      slowness = slowness * 0.95 + elapsed * 0.05;
      if (slowness > 0.026 && pixelRatioCap > 0.9) {
        pixelRatioCap = Math.max(0.9, pixelRatioCap - 0.35);
        framesSeen = 0;
        slowness = 0;
        measure();
      }
    }
    time += delta;
    if (anatomy && hasStarted) {
      const before = introTime;
      introTime += delta;
      if (before < SHOCK_AT && introTime >= SHOCK_AT) secondsSinceShock = 0;
    }
    secondsSinceShock += delta;
    mix = Math.min(1, mix + delta / 1.8);
    turnTo += delta * turnSpeed;
    turnFrom += delta * 0.03;
    stir *= Math.exp(-delta * 2.6);
    const follow = 1 - Math.exp(-delta * 5);
    descend = lerp(descend, wantedDescend, follow);
    breath = lerp(breath, wantedBreath, follow);
    centre = lerpAll(centre, wantedCentre, follow);
    if (limbCycle && introTime > 2.4) {
      const limb = Math.floor(time / 0.95) % limbCycle.length;
      wantedLit = limbCycle[limb];
      if (limb !== limbShown) onLimb(limbNames[limb]);
      limbShown = limb;
    }
    for (let index = 0; index < 15; index += 1) lit[index] = lerp(lit[index], wantedLit[index], follow);
    pointer.x = lerp(pointer.x, pointer.wantedX, follow);
    pointer.y = lerp(pointer.y, pointer.wantedY, follow);
    pointer.strength = lerp(pointer.strength, pointer.wantedStrength, follow);
    if (!spin.grab) {
      spin.yaw += spin.speed * delta;
      spin.speed *= Math.exp(-delta * 1.7);
      spin.yaw = lerp(spin.yaw, Math.round(spin.yaw / TAU) * TAU, 1 - Math.exp(-delta * 0.8));
    }
    advanceHeart(delta);
    advanceView(delta);
    draw();
  }

  function sync() {
    const shouldRun = isVisible && !still && !document.hidden && host;
    if (shouldRun && !frame) {
      lastTime = performance.now();
      frame = requestAnimationFrame(advance);
    }
    if (!shouldRun && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  function freezeFlight() {
    for (let index = 0; index < DATA_GLYPHS; index += 1) {
      const at = index * 4;
      const eased = smooth(clamp(mix * 1.7 - seeds[at] * 0.7));
      const angleFrom = from[at + 1] + turnFrom, angleTo = to[at + 1] + turnTo;
      const x = lerp(Math.sin(angleFrom) * from[at], Math.sin(angleTo) * to[at], eased);
      const z = lerp(Math.cos(angleFrom) * from[at], Math.cos(angleTo) * to[at], eased);
      from[at] = Math.hypot(x, z);
      from[at + 1] = Math.atan2(x, z);
      from[at + 2] = lerp(from[at + 2], to[at + 2], eased);
      from[at + 3] = lerp(Math.abs(from[at + 3]), Math.abs(to[at + 3]), eased) * Math.sign(eased > 0.5 ? to[at + 3] : from[at + 3]);
    }
  }

  function show({ figure = "orbit", options = {}, colours = COLOURS.phosphor, bpm = 61, turning = 0.12, limbs = null, descends = 0, breathes = 0, centre: at = [0, 0, 0] }) {
    freezeFlight();
    const points = [];
    FIGURES[figure](points, options);
    const wanted = points.length / 4;
    const room = Math.min(wanted, Math.floor(DATA_GLYPHS * 0.94));
    const order = Array.from({ length: wanted }, (_, index) => index);
    for (let index = wanted - 1; index > 0; index -= 1) {
      const other = Math.floor(random() * (index + 1));
      [order[index], order[other]] = [order[other], order[index]];
    }
    spareOrbits(to, room, DATA_GLYPHS);
    for (let index = 0; index < room; index += 1) {
      for (let axis = 0; axis < 4; axis += 1) to[index * 4 + axis] = points[order[index] * 4 + axis];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, meshes.data.buffers.aFrom);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, from);
    gl.bindBuffer(gl.ARRAY_BUFFER, meshes.data.buffers.aTo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, to);
    const eased = smooth(mix);
    paletteFrom = paletteFrom.map((value, index) => lerpAll(value, paletteTo[index], eased));
    paletteTo = colours.map(colour);
    turnFrom = 0;
    turnTo = 0;
    mix = 0;
    turnSpeed = turning;
    beatsPerMinute = bpm;
    wantedDescend = descends;
    wantedBreath = breathes;
    wantedCentre = at;
    limbCycle = limbs?.map(litBones) ?? null;
    limbNames = limbs ?? [];
    limbShown = -1;
    wantedLit = limbCycle?.[0] ?? new Float32Array(15);
    if (introTime > 2.6) stir = 0.8;
    if (still) {
      mix = 1;
      stir = 0;
      descend = 0;
      breath = 0;
      centre = wantedCentre;
      lit = Float32Array.from(litBones(limbs ? "torso" : "none"));
      beatAmount = 0.5;
      secondsSinceBeat = 0.22;
      draw();
    }
  }

  function setView(next, { now = false, keepClear = null } = {}) {
    quietElement = keepClear;
    measureQuiet();
    wantedView = { ...HERO_VIEW, ...next };
    if (now || still) view = structuredClone(wantedView);
    if (still) draw();
  }

  function kick() {
    if (still || introTime < FIRST_BEAT_AT) return;
    secondsSinceShock = 0.12;
    secondsSinceBeat = 0;
    stir = 1;
  }

  function onPointerMove(event) {
    if (event.pointerType === "touch" || !host || !isVisible) return;
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width, y = (event.clientY - box.top) / box.height;
    pointer.wantedX = x - 0.5;
    pointer.wantedY = y - 0.5;
    pointer.clipX = x * 2 - 1;
    pointer.clipY = 1 - y * 2;
    pointer.wantedStrength = x >= 0 && y >= 0 && x <= 1 && y <= 1 ? 1 : 0;
    if (spin.grab) {
      const wanted = spin.grab.yaw - ((event.clientX - spin.grab.x) / box.height) * 5;
      spin.speed = clamp((wanted - spin.yaw) * 16, -9, 9);
      spin.yaw = wanted;
      spin.grab.moved += Math.abs(event.movementX);
    }
  }

  function onPointerDown(event) {
    if (event.pointerType === "touch" || event.button || !host || !isVisible) return;
    if (event.target.closest("a, button, pre, code, p, h3, figure, header")) return;
    if (!host.closest("[data-stage]")?.contains(event.target)) return;
    spin.grab = { x: event.clientX, yaw: spin.yaw, moved: 0 };
    event.preventDefault();
  }

  function onPointerUp() {
    if (spin.grab && spin.grab.moved < 5) kick();
    spin.grab = null;
  }

  if (!still) {
    addEventListener("pointermove", onPointerMove, { passive: true });
    addEventListener("pointerdown", onPointerDown);
    addEventListener("pointerup", onPointerUp);
    addEventListener("pointercancel", () => { spin.grab = null; });
  }
  document.addEventListener("visibilitychange", sync);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    frame = 0;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    build();
    measure();
    sync();
  });
  document.fonts?.load('600 52px "Geist Mono"').then(() => {
    if (gl.isContextLost()) return;
    drawAtlas();
    if (!frame) draw();
  });
  const resizes = new ResizeObserver(measure);

  return {
    canvas,
    ready,
    show,
    setView,
    kick,
    mount(next) {
      if (host === next) return;
      if (host) resizes.unobserve(host);
      host = next;
      host.append(canvas);
      resizes.observe(host);
      measure();
      sync();
    },
    measureQuiet,
    setVisible(value) {
      isVisible = value;
      sync();
    },
    start() {
      hasStarted = true;
    },
    skipIntro() {
      hasStarted = true;
      introTime = Math.max(introTime, 9);
    },
  };
}
