const BONE_COUNT = 15;

const HEADER = `#version 300 es
precision highp float;
precision highp int;
`;

const SKINNING = `
uniform mat4 uBones[${BONE_COUNT}];
uniform float uLit[${BONE_COUNT}];
mat4 boneMatrix(vec3 skin) {
  return uBones[int(skin.x + .5)] * skin.z + uBones[int(skin.y + .5)] * (1. - skin.z);
}
float litAmount(vec3 skin) {
  return uLit[int(skin.x + .5)] * skin.z + uLit[int(skin.y + .5)] * (1. - skin.z);
}
`;

const HEARTBEAT = `
float bump(float x, float centre, float width) {
  float q = (x - centre) / width;
  return exp(-q * q);
}
float heartbeat(float x) {
  x = fract(x);
  return .11 * bump(x, .22, .035) - .14 * bump(x, .345, .012) + bump(x, .375, .014)
    - .30 * bump(x, .41, .014) + .20 * bump(x, .60, .05);
}
`;

const GLYPH_POINT = `
uniform float uPixelsPerMetre, uDpr;
float glyphSize(float metres, float w) {
  return max(metres * uPixelsPerMetre / w, 4.2 * uDpr);
}
`;

export const bodyVertex = `${HEADER}
in vec3 aPosition, aNormal, aSkin;
uniform mat4 uViewProjection;
out vec3 vRest, vWorld, vNormal;
out float vLit;
${SKINNING}
void main() {
  mat4 bone = boneMatrix(aSkin);
  vec4 world = bone * vec4(aPosition, 1.);
  vRest = aPosition;
  vWorld = world.xyz;
  vNormal = mat3(bone) * aNormal;
  vLit = litAmount(aSkin);
  gl_Position = uViewProjection * world;
}`;

export const bodyFragment = `${HEADER}
in vec3 vRest, vWorld, vNormal;
in float vLit;
uniform vec3 uEye, uAccent, uHot, uHeart;
uniform float uTime, uBuild, uScan, uScanOn, uBeat, uPulse, uLight;
out vec4 fragment;
float softbox(vec3 direction, vec3 facing, vec2 halfSize, float softness) {
  facing = normalize(facing);
  float along = dot(direction, facing);
  if (along <= .02) return 0.;
  vec3 side = normalize(cross(vec3(0., 1., 0.), facing));
  vec3 up = cross(facing, side);
  vec2 q = abs(vec2(dot(direction, side), dot(direction, up)) / along);
  vec2 edge = smoothstep(halfSize + softness, halfSize - softness, q);
  return edge.x * edge.y;
}
vec3 studio(vec3 d) {
  vec3 c = mix(vec3(.004, .010, .009), vec3(.020, .040, .038), smoothstep(-.6, 1., d.y));
  c += vec3(.82, 1., .95) * softbox(d, vec3(-.95, .35, .30), vec2(.16, 1.5), .10) * 1.7;
  c += vec3(.55, .85, 1.) * softbox(d, vec3(.90, .20, -.35), vec2(.30, 1.7), .16) * 1.3;
  c += vec3(.9, 1., .97) * softbox(d, vec3(.15, 1., .25), vec2(.7, .4), .22) * .9;
  c += uHot * softbox(d, vec3(.7, -.75, .2), vec2(.5, .3), .3) * .5;
  return c;
}
void main() {
  if (vRest.y > uBuild) discard;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vWorld);
  float facing = max(dot(n, v), 0.);
  float fresnel = pow(1. - facing, 3.2);
  vec3 c = studio(reflect(-v, n)) * (.12 + .88 * fresnel) * uLight;
  c += uAccent * pow(1. - facing, 2.1) * .62 * uLight;
  c += uAccent * .012;

  float spacing = vRest.y * 58.;
  float width = fwidth(spacing);
  float contour = 1. - smoothstep(.0, 1.4, abs(fract(spacing) - .5) / max(width, .001) * .9);
  contour *= 1. - smoothstep(.35, .8, width);
  c += uAccent * contour * (.045 + .10 * fresnel);

  c += uAccent * vLit * (.10 + .75 * pow(1. - facing, 1.4) + contour * .34);

  float fromScan = vRest.y - uScan;
  c += mix(uAccent, vec3(1.), .55) * exp(-fromScan * fromScan * 9000.) * 1.9 * uScanOn;
  c += uAccent * exp(-max(fromScan, 0.) * 40.) * step(0., fromScan) * .30 * uScanOn;

  float fromEdge = uBuild - vRest.y;
  c += mix(uAccent, vec3(1.), .7) * exp(-fromEdge * 90.) * 4. * step(uBuild, 1.8);

  float fromHeart = distance(vRest, uHeart);
  float wave = exp(-pow((fromHeart - uPulse) / .055, 2.)) * exp(-uPulse * 1.15);
  c += uHot * wave * (.22 + 1.1 * fresnel);
  c += uHot * exp(-fromHeart * fromHeart * 60.) * (.10 + .34 * uBeat) * smoothstep(1.32, 1.42, uBuild);
  fragment = vec4(c, 1.);
}`;

export const skinVertex = `${HEADER}
in vec3 aPosition, aNormal, aSkin;
in vec4 aSeed;
in float aGlyph;
uniform mat4 uViewProjection;
uniform vec3 uEye, uAccent, uHot, uHeart, uPointer;
uniform float uTime, uForm, uScan, uScanOn, uPulse, uAspect, uStir;
out vec4 vColour;
flat out float vGlyph;
${SKINNING}
${GLYPH_POINT}
void main() {
  mat4 bone = boneMatrix(aSkin);
  vec3 n = normalize(mat3(bone) * aNormal);
  float shimmer = sin(uTime * (.7 + aSeed.x * 1.6) + aSeed.y * 40.);
  vec3 settled = (bone * vec4(aPosition, 1.)).xyz + n * (.006 + .010 * aSeed.z * aSeed.z + .003 * shimmer);

  float arrival = clamp((uForm - aPosition.y * .42 - aSeed.w * .55) / .95, 0., 1.);
  float eased = 1. - pow(1. - arrival, 3.);
  float angle = aSeed.x * 6.2832 + uTime * .5 + (1. - eased) * 4.5;
  float radius = .35 + 2.4 * aSeed.y * aSeed.y;
  vec3 loose = vec3(cos(angle) * radius, aSeed.z * 2.4 * min(uForm * 1.6, 1.), sin(angle) * radius);
  vec3 world = mix(loose, settled, eased);

  float stir = uStir * smoothstep(.25, 1., aSeed.w);
  world += n * stir * (.05 + .16 * aSeed.y) + vec3(0., stir * .08 * aSeed.x, 0.);

  vec4 clip = uViewProjection * vec4(world, 1.);
  vec2 away = (clip.xy / clip.w - uPointer.xy) * vec2(uAspect, 1.);
  float touch = exp(-dot(away, away) * 55.) * uPointer.z * eased;
  world += n * touch * (.03 + .13 * aSeed.y);
  clip = uViewProjection * vec4(world, 1.);
  gl_Position = clip;

  vec3 v = normalize(uEye - world);
  float facing = dot(n, v);
  float rim = pow(1. - clamp(facing, 0., 1.), 1.6);
  float lit = litAmount(aSkin);
  float fromScan = aPosition.y - uScan;
  float scan = exp(-fromScan * fromScan * 700.) * uScanOn;
  float wave = exp(-pow((distance(aPosition, uHeart) - uPulse) / .06, 2.)) * exp(-uPulse * 1.1);
  float strength = (.20 + .85 * rim) * (.75 + .25 * shimmer) + lit * .95 + scan * 1.2 + touch * 1.6;
  strength = mix(.75 * smoothstep(0., .25, uForm), strength, eased) * smoothstep(-.15, .1, mix(1., facing, eased));
  vec3 colour = mix(uAccent, vec3(.88, 1., .96), .25 + .45 * aSeed.y * rim + scan * .5);
  colour = mix(colour, uHot * 1.3, clamp(wave * 1.2, 0., 1.));
  vColour = vec4(colour * (1. + wave * 1.4), strength + wave * .8);
  vGlyph = aGlyph;
  gl_PointSize = glyphSize(.0125 + .006 * aSeed.z + touch * .008, clip.w);
}`;

export const dataVertex = `${HEADER}
in vec4 aFrom, aTo, aSeed;
in float aGlyph;
uniform mat4 uViewProjection;
uniform vec3 uFromA, uFromB, uToA, uToB, uCentre;
uniform float uMix, uFromTurn, uToTurn, uTime, uIn, uDescend, uBreath;
uniform vec4 uQuiet;
out vec4 vColour;
flat out float vGlyph;
${GLYPH_POINT}
vec3 place(vec4 p, float turn) {
  float angle = p.y + turn;
  return vec3(sin(angle) * p.x, p.z, cos(angle) * p.x) + uCentre;
}
void main() {
  float k = clamp(uMix * 1.7 - aSeed.x * .7, 0., 1.);
  float eased = k * k * (3. - 2. * k);
  vec4 to = aTo;
  float ripple = exp(-pow((fract(uTime * .62) * 2.3 - .35 - (1.75 - to.z)) / .13, 2.));
  to.x += ripple * uDescend * step(.5, abs(to.w));
  to.x *= 1. + uBreath * sin(uTime * 1.05);
  vec3 a = place(aFrom, uFromTurn), b = place(to, uToTurn);
  vec3 world = mix(a, b, eased);
  world.y += sin(eased * 3.14159) * (.05 + .3 * aSeed.z);
  world.xz *= 1. + sin(eased * 3.14159) * (.05 + .35 * aSeed.y);
  float born = clamp(uIn * 1.7 - aSeed.w * .7, 0., 1.);
  born = born * born * (3. - 2. * born);
  world = mix(world * vec3(2.2, .1, 2.2), world, born);
  vec4 clip = uViewProjection * vec4(world, 1.);
  gl_Position = clip;
  vec3 colourFrom = aFrom.w < 0. ? uFromB : uFromA, colourTo = aTo.w < 0. ? uToB : uToA;
  float twinkle = .82 + .18 * sin(uTime * (1. + aSeed.z * 2.) + aSeed.w * 40.);
  float strength = mix(abs(aFrom.w), abs(aTo.w), eased) * twinkle * born;
  strength *= 1. + ripple * uDescend * 6.;
  strength *= smoothstep(.9, 2.2, clip.w);
  vec2 at = clip.xy / clip.w;
  vec2 low = smoothstep(uQuiet.xy - .12, uQuiet.xy, at), high = smoothstep(uQuiet.zw + .12, uQuiet.zw, at);
  strength *= 1. - .92 * low.x * low.y * high.x * high.y;
  vColour = vec4(mix(colourFrom, colourTo, eased), strength);
  vGlyph = aGlyph;
  gl_PointSize = glyphSize(.021 + .008 * aSeed.z, clip.w);
}`;

export const glyphFragment = `${HEADER}
in vec4 vColour;
flat in float vGlyph;
uniform sampler2D uAtlas;
out vec4 fragment;
void main() {
  vec2 cell = vec2(mod(vGlyph, 4.), floor(vGlyph / 4.));
  float mask = texture(uAtlas, (cell + gl_PointCoord) / 4.).a;
  float strength = mask * vColour.a;
  if (strength < .004) discard;
  fragment = vec4(vColour.rgb * strength, strength * .35);
}`;

export const vesselVertex = `${HEADER}
in vec3 aPosition, aSkin;
in vec4 aSeed;
in float aDistance;
uniform mat4 uViewProjection;
uniform vec3 uHeart, uHot;
uniform float uTime, uPulse, uPreviousPulse, uBeat, uBuild, uZoom;
out vec4 vColour;
${SKINNING}
${GLYPH_POINT}
void main() {
  bool inHeart = aDistance < 0.;
  vec3 rest = aPosition;
  if (inHeart) rest = uHeart + (rest - uHeart) * (1. - .10 * uBeat + .02 * sin(uTime * 3. + aSeed.x * 6.));
  vec4 clip = uViewProjection * (boneMatrix(aSkin) * vec4(rest, 1.));
  gl_Position = clip;
  float wave = exp(-pow((aDistance - uPulse) / .07, 2.)) + .6 * exp(-pow((aDistance - uPreviousPulse) / .07, 2.));
  float strength = inHeart ? (.30 + .75 * uBeat) * (.35 + .65 * aSeed.y) : .10 + wave * .95;
  strength *= smoothstep(aPosition.y - .02, aPosition.y + .08, uBuild) * mix(1., .75, uZoom);
  vec3 colour = mix(uHot, vec3(1., .82, .74), inHeart ? .25 * aSeed.y + .35 * uBeat : wave * .45);
  vColour = vec4(colour, strength);
  gl_PointSize = max((inHeart ? .0042 + .004 * aSeed.z : .0055) * uPixelsPerMetre / clip.w, 1.3 * uDpr);
}`;

export const dotFragment = `${HEADER}
in vec4 vColour;
out vec4 fragment;
void main() {
  float q = length(gl_PointCoord - .5) * 2.;
  float strength = smoothstep(1., .2, q) * vColour.a;
  fragment = vec4(vColour.rgb * strength, strength * .3);
}`;

export const floorVertex = `${HEADER}
in vec2 aCorner;
uniform mat4 uViewProjection;
out vec2 vFloor;
void main() {
  vFloor = vec2(aCorner.x * 9., mix(-16., 5., aCorner.y * .5 + .5));
  gl_Position = uViewProjection * vec4(vFloor.x, 0., vFloor.y, 1.);
}`;

export const floorFragment = `${HEADER}
in vec2 vFloor;
uniform vec3 uAccent, uHot, uEye;
uniform float uTravel, uShock, uShockOn, uFloor, uScale, uBeat;
out vec4 fragment;
${HEARTBEAT}
float ruled(vec2 p, float spacing, float weight) {
  vec2 q = p / spacing;
  vec2 width = fwidth(q);
  vec2 line = 1. - smoothstep(vec2(0.), width * weight, abs(fract(q - .5) - .5));
  line *= 1. - smoothstep(vec2(.25), vec2(.6), width);
  return max(line.x, line.y);
}
void main() {
  vec2 moving = vec2(vFloor.x, vFloor.y - uTravel);
  float away = length(vFloor);
  float fade = exp(-away * .34) * smoothstep(9., 5., abs(vFloor.x)) * smoothstep(-15., -6., vFloor.y);
  float across = abs(vFloor.x);
  float paper = 1. - smoothstep(.60, .60 + fwidth(across) * 1.5, across);
  vec3 c = mix(uAccent, vec3(.22, .42, .50), .75) * ruled(moving, .40, 1.3) * .11 * fade;
  c += uAccent * ruled(moving, .08, 1.1) * .13 * fade * paper;
  c += uAccent * .010 * paper * exp(-away * .5);
  float edge = abs(across - .60);
  c += uAccent * (1. - smoothstep(0., fwidth(across) * 1.6, edge)) * .75 * exp(-away * .30);
  vec2 hole = vec2(across - .55, (fract(moving.y / .08) - .5) * .08);
  float holeEdge = abs(length(hole) - .012);
  c += uAccent * (1. - smoothstep(0., fwidth(hole.x) * 1.5 + .0012, holeEdge)) * .5 * exp(-away * .9);

  float beatLength = .92;
  float phase = -moving.y / beatLength;
  float here = heartbeat(phase) * .30, next = heartbeat(phase + .004) * .30;
  float slope = (next - here) / (.004 * beatLength);
  float gap = abs(vFloor.x + here - .02) / sqrt(1. + slope * slope);
  float pen = smoothstep(.20, .30, vFloor.y);
  float line = 1. - smoothstep(.004, .004 + fwidth(vFloor.x) * 1.6, gap);
  line *= exp(-max(abs(vFloor.x + here - .02) - .05, 0.) * 14.);
  float written = pen * smoothstep(.50, .40, across);
  c += mix(uHot, vec3(1., .9, .85), .3) * line * 1.8 * written * exp(-max(vFloor.y - .3, 0.) * .45);
  c += uHot * exp(-gap * 40. - abs(vFloor.x + here - .02) * 7.) * .26 * written;

  float ring = exp(-pow((away - uShock * 5.2) / (.05 + uShock * .22), 2.)) * exp(-uShock * 2.1) * uShockOn;
  c += mix(uAccent, vec3(1.), .6) * ring * 3.2;
  float pad = max(across, abs(vFloor.y)) ;
  c += uAccent * exp(-max(pad - .24, 0.) * 7.5) * .16 * uScale * (1. + uBeat * .5);
  c += uHot * exp(-away * 3.4) * .05 * uBeat;
  fragment = vec4(c * uFloor, 0.);
}`;

export const scaleVertex = `${HEADER}
in vec3 aPosition, aNormal;
uniform mat4 uViewProjection;
out vec3 vLocal, vNormal;
void main() {
  vLocal = aPosition;
  vNormal = aNormal;
  gl_Position = uViewProjection * vec4(aPosition, 1.);
}`;

export const scaleFragment = `${HEADER}
in vec3 vLocal, vNormal;
uniform vec3 uEye, uAccent, uHot;
uniform float uScale, uTime, uBeat;
out vec4 fragment;
float roundedBox(vec2 p, float halfSize, float corner) {
  vec2 q = abs(p) - halfSize + corner;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - corner;
}
void main() {
  vec3 v = normalize(uEye - vLocal);
  vec3 n = normalize(vNormal);
  float facing = max(dot(n, v), 0.);
  float top = step(.5, n.y);
  float inside = roundedBox(vLocal.xz, .235, .06);
  float pixel = fwidth(inside);
  vec3 c = vec3(.006, .013, .012) + vec3(.35, .55, .52) * pow(1. - facing, 5.) * .5;
  c += uAccent * exp(inside * 60.) * .9 * top;
  c += mix(uAccent, vec3(1.), .5) * (1. - smoothstep(0., pixel * 1.6, abs(inside + .004))) * 1.5 * top;
  float inner = roundedBox(vLocal.xz, .20, .045);
  c += uAccent * (1. - smoothstep(0., fwidth(inner) * 1.4, abs(inner))) * .28 * top;
  float bars = step(.05, abs(vLocal.x)) * step(abs(vLocal.x), .155) * step(abs(vLocal.z), .15);
  float bar = 1. - smoothstep(0., fwidth(vLocal.z) * 1.4, abs(fract(vLocal.z / .05) - .5) * .05);
  c += uAccent * bars * bar * .35 * top;
  float side = 1. - top;
  c += mix(uAccent, vec3(1.), .25) * side * (.35 + .9 * smoothstep(.0, .034, vLocal.y));
  c += uHot * uBeat * .12 * exp(inside * 18.) * top;
  fragment = vec4(c * uScale, uScale);
}`;

export const haloVertex = `${HEADER}
in vec2 aCorner;
uniform mat4 uViewProjection;
uniform float uHeight;
uniform vec3 uCentre;
out vec2 vDisc;
void main() {
  vDisc = aCorner * .62;
  gl_Position = uViewProjection * vec4(vDisc.x + uCentre.x, uHeight, vDisc.y + uCentre.z, 1.);
}`;

export const haloFragment = `${HEADER}
in vec2 vDisc;
uniform vec3 uAccent;
uniform float uTime, uHalo;
out vec4 fragment;
void main() {
  float radius = length(vDisc);
  float angle = atan(vDisc.y, vDisc.x);
  float line = 1. - smoothstep(0., fwidth(radius) * 1.6 + .0012, abs(radius - .50));
  float sweep = pow(fract((angle + uTime * 1.9) / 6.28318), 3.);
  float ticks = step(.72, fract(angle * 57.2958 / 5.)) * step(.515, radius) * step(radius, .545);
  float veil = smoothstep(.12, .50, radius) * step(radius, .50) * .06;
  float strength = line * (.35 + 1.5 * sweep) + ticks * (.16 + .5 * sweep) + veil * (.5 + sweep);
  fragment = vec4(mix(uAccent, vec3(1.), line * .4) * strength * uHalo, 0.);
}`;

export const beamVertex = `${HEADER}
in vec3 aPosition;
uniform mat4 uViewProjection;
out vec3 vBeam;
void main() {
  vBeam = aPosition;
  gl_Position = uViewProjection * vec4(aPosition, 1.);
}`;

export const beamFragment = `${HEADER}
in vec3 vBeam;
uniform vec3 uAccent, uEye;
uniform float uScale, uTime, uShock, uShockOn;
out vec4 fragment;
void main() {
  vec2 outward = normalize(vBeam.xz);
  vec2 view = normalize(uEye.xz - vBeam.xz);
  float soft = pow(abs(dot(outward, view)), 1.6);
  float streak = .75 + .25 * sin(atan(outward.y, outward.x) * 23. + uTime * .4) * sin(atan(outward.y, outward.x) * 9. - uTime * .7);
  float rise = exp(-vBeam.y * 2.6);
  float flash = exp(-uShock * 3.2) * uShockOn;
  fragment = vec4(uAccent * soft * streak * (rise * .085 + flash * .55 * exp(-vBeam.y * .7)) * uScale, 0.);
}`;

export const screenVertex = `${HEADER}
in vec2 aCorner;
out vec2 vUv;
void main() {
  vUv = aCorner * .5 + .5;
  gl_Position = vec4(aCorner, 0., 1.);
}`;

export const blurFragment = `${HEADER}
in vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uStep;
uniform float uThreshold;
out vec4 fragment;
vec3 bright(vec2 uv) {
  vec3 c = min(texture(uSource, uv).rgb, vec3(6.));
  float level = max(c.r, max(c.g, c.b));
  return c * mix(1., smoothstep(.12, .9, level), uThreshold);
}
void main() {
  vec3 c = bright(vUv) * .2270270270;
  c += (bright(vUv + uStep * 1.3846153846) + bright(vUv - uStep * 1.3846153846)) * .3162162162;
  c += (bright(vUv + uStep * 3.2307692308) + bright(vUv - uStep * 3.2307692308)) * .0702702703;
  fragment = vec4(c, 1.);
}`;

export const finishFragment = `${HEADER}
in vec2 vUv;
uniform sampler2D uScene, uNear, uMiddle, uFar;
uniform float uBloom, uBurst;
uniform vec2 uFocus;
out vec4 fragment;
float grain(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
vec3 filmic(vec3 c) {
  return clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.);
}
void main() {
  vec2 split = (vUv - uFocus) * uBurst * .022;
  vec4 scene = texture(uScene, vUv);
  vec3 c = vec3(texture(uScene, vUv + split).r, scene.g, texture(uScene, vUv - split).b);
  vec3 bloom = texture(uNear, vUv).rgb * .55 + texture(uMiddle, vUv).rgb * .55 + texture(uFar, vUv).rgb * .70;
  c += bloom * uBloom * (1. + uBurst * 1.6);
  c = pow(filmic(c * 1.12), vec3(.4545));
  c += (grain(gl_FragCoord.xy) - .5) / 160. * smoothstep(0., .05, max(c.r, max(c.g, c.b)));
  float glow = max(c.r, max(c.g, c.b));
  fragment = vec4(max(c, 0.), clamp(max(scene.a, glow * .55), 0., 1.));
}`;
