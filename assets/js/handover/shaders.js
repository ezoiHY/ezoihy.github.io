/* Shaders for the handover. The studio is a handful of glowing cards, and every surface works out for
 * itself what it sees of them: no environment map to download, and reflections stay sharp at any size.
 * The picture has no background. By night the room around the cards is dark; by day it is bright, with dark
 * screens on both sides that give white things an edge. */
import { cross, sub, unit } from './space.js';

export const CENTRE = [0, 0, .06];
export const KEY = [-1.02, -1.10, .86];
const card = (c, h, l) => {
  const n = unit(sub(CENTRE, c)), u = unit(cross(Math.abs(n[2]) > .95 ? [0, 1, 0] : [0, 0, 1], n));
  return { c, u, v: cross(n, u), h, l };
};
/* Place, half size, brightness. */
const CARDS = [
  card(KEY, [.42, .40], [11.6, 11.2, 10.6]),                    // the main light, over the visitor's left shoulder
  card([1.10, .62, .42], [.15, .80], [8.6, 9.2, 10]),           // two strips behind, for the outlines
  card([-1.05, .82, .20], [.11, .72], [5.6, 6.8, 8.4]),
  card([.05, .72, 1.30], [.85, .10], [7, 7.2, 7.6]),            // a bar above
  card([1.05, -1.35, .02], [.45, .60], [.62, .68, .80]),        // and two dim ones that lift the shadows
  card([-.1, -.35, -1.15], [.8, .8], [.22, .21, .24]),
];

const number = v => { const s = (+v).toFixed(5); return s.includes('.') ? s : `${s}.`; };
const vec3 = a => `vec3(${a.map(number)})`;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
/* Colours are kept in one byte each: squeezed below one, so highlights survive, and as a root, so the dark ones do.
 * The average along an edge is then close to what the eye expects. */
float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
vec4 pack(vec3 c, float cover) { c = max(c, 0.); return vec4(sqrt(c / (1. + peak(c))), 1.) * cover; }
vec3 unpack(vec3 c) { c *= c; return c / max(1. - peak(c), .015); }
`;

const STUDIO = `
struct Card { vec3 c, u, v; vec2 h; vec3 l; };
const Card CARD[${CARDS.length}] = Card[](
  ${CARDS.map(k => `Card(${vec3(k.c)}, ${vec3(k.u)}, ${vec3(k.v)}, vec2(${k.h.map(number)}), ${vec3(k.l)})`).join(',\n  ')}
);
uniform vec3 uEye; uniform mat4 uSun; uniform mat3 uTurn; uniform float uDay; uniform sampler2DShadow uShadow, uSoft; uniform sampler2D uDepth;
/* The bright room, by directions as the visitor has them: right, up and towards. First for mirrors, then for matt surfaces. */
vec3 seen(vec3 e, float spread) {
  float wall = .36, room = e.y < 0. ? mix(wall, .60, smoothstep(0., .5 + spread, -e.y)) : mix(wall, .26, smoothstep(0., .55 + spread, e.y));
  return vec3(.985, .995, 1.02) * room * (1. - .74 * smoothstep(.42 - spread, .92 + spread * .5, abs(e.x)));
}
vec3 around(vec3 e) { vec3 k = vec3(e.x > 0. ? .21 : .31, e.y > 0. ? .56 : .32, e.z > 0. ? .46 : .25); return vec3(.975, .99, 1.03) * dot(e * e, k); }

/* What a ray sees: cards with soft edges, blurred by the roughness and by distance. */
vec3 shine(vec3 p, vec3 r, float spread, float key) {
  vec3 sum = mix(vec3(.012, .013, .016) * (1. + r.z), seen(uTurn * r, spread), uDay);
  for (int i = 0; i < ${CARDS.length}; i++) {
    Card k = CARD[i];
    vec3 n = cross(k.u, k.v); float t = dot(k.c - p, n) / dot(r, n);
    if (t < 0.) continue;
    vec3 q = p + r * t - k.c;
    vec2 s = vec2(dot(q, k.u), dot(q, k.v)), d = abs(s) - k.h + .05;
    float edge = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - .05, w = t * spread + .004;
    float m = smoothstep(w, -w, edge) * k.h.x * k.h.y / ((k.h.x + w * .6) * (k.h.y + w * .6));
    s /= k.h + w;
    sum += k.l * m * (1. - .32 * min(dot(s, s), 1.)) * (i == 0 ? key * mix(1., .27, uDay) : mix(1., .17, uDay));
  }
  return sum;
}

/* What a matte surface receives from the same cards. */
vec3 wash(vec3 p, vec3 n, float key) {
  vec3 sum = mix(vec3(.016, .018, .023) * (1. + .5 * n.z), around(uTurn * n), uDay);
  for (int i = 0; i < ${CARDS.length}; i++) {
    Card k = CARD[i];
    vec3 l = k.c - p; float d = dot(l, l), a = 4. * k.h.x * k.h.y, w = .30 * sqrt(a / (d + a));
    l *= inversesqrt(d);
    float m = max((dot(n, l) + w) / (1. + w), 0.);
    sum += k.l * m * sqrt(m) * a * abs(dot(cross(k.u, k.v), l)) / (3.1416 * d + a) * (i == 0 ? key * mix(1., .90, uDay) : mix(1., .12, uDay));
  }
  return sum;
}

/* Soft shadow of the main card: the further away the blocker, the wider the edge.
 * Samples count less towards the rim of the disc, so none of them pops in or out with a visible step. Those that
 * look for the blocker are turned a little from pixel to pixel, or its outline would show as patches in the shade. */
vec2 disc(int i, float n, float start, out float q) { q = (float(i) + .5) / n; float a = float(i) * 2.39996 + start; return vec2(cos(a), sin(a)) * sqrt(q); }
float lit(vec3 p, vec3 n) {
  vec4 s = uSun * vec4(p + n * .0014, 1.); vec3 c = s.xyz * .5 + .5;
  float near = 0., k = 0., sum = 0., q, odd = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 2.4;
  for (int i = 0; i < 20; i++) {
    vec2 o = disc(i, 20., odd, q); float z = texture(uDepth, c.xy + o * .040).r, h = smoothstep(.0008, .0030, c.z - z) * (1. - q);
    near += z * h; k += h;
  }
  if (k < .001 || max(abs(s.x), abs(s.y)) > .97) return 1.;
  float wide = clamp((c.z - near / k) * .76, .0026, .040), far = smoothstep(.006, .014, wide);
  // Narrow edges read the fine map. Wide ones read a coarse map, whose own blur hides the steps between samples.
  if (far < 1.) for (int i = 0; i < 20; i++) {
    vec2 o = disc(i, 20., 1.1, q) * wide;
    sum += textureLod(uShadow, vec3(c.xy + o, c.z - .0010 - length(o) * .02), 0.) * (1. - q) * (1. - far) / 10.;
  }
  if (far > 0.) for (int i = 0; i < 16; i++) {
    vec2 o = disc(i, 16., 1.1, q) * wide;
    sum += textureLod(uSoft, vec3(c.xy + o, c.z - .0100), 0.) * (1. - q) * far / 8.;
  }
  return mix(1., sum, smoothstep(0., 1.1, k));
}

vec2 fresnel(float nv, float rough) {
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
/* Slow, shallow waves: no glaze and no moulded shell is as flat as its drawing. */
vec3 uneven(vec3 p, float k) { return sin(p.yzx * k + p.zxy * k * .62) + .6 * sin(p.zxy * k * 1.9 - p.xyz * k * .8 + 1.7); }
float hidden(float nv, float ao, float rough) { return clamp(pow(nv + ao, exp2(-16. * rough - 1.)) - 1. + ao, 0., 1.); }

/* A base under a thin clear coat. The more the surface turns within one pixel, the more of the studio that
 * pixel sees: without that, narrow edges would sparkle. */
struct Matter { vec3 base; float rough, metal, coat; };
vec3 surface(Matter m, vec3 p, vec3 n, vec3 v, float ao) {
  float nv = clamp(dot(n, v), .02, 1.), key = lit(p, n), bend = min(length(fwidth(n)) * .55, .7);
  vec3 r = reflect(-v, n), f0 = mix(vec3(.04), m.base, m.metal); vec2 e = fresnel(nv, m.rough);
  vec3 c = m.base * (1. - m.metal) * wash(p, n, key) * ao;
  c += shine(p, r, m.rough * m.rough * 1.5 + .01 + bend, key) * (f0 * e.x + e.y) * hidden(nv, ao, m.rough);
  float coat = m.coat * (.04 + .96 * pow(1. - nv, 5.));
  return c * (1. - coat) + shine(p, r, .012 + bend, key) * coat * hidden(nv, ao, .1);
}
`;

/* Blends the bones that move a point of the person's hand. */
const SKIN = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aLook;
layout(location=3) in vec4 aBone; layout(location=4) in vec4 aWeight;
uniform mat4 uView; uniform vec4 uBone[99];
mat3x4 pose() {
  mat3x4 m = mat3x4(0.);
  for (int i = 0; i < 4; i++) { int k = int(aBone[i]) * 3; m += mat3x4(uBone[k], uBone[k + 1], uBone[k + 2]) * aWeight[i]; }
  return m;
}
`;

/* One triangle that covers the whole target. */
const FULL = `
out vec2 vUV;
void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; vUV = p; gl_Position = vec4(p * 2. - 1., 1., 1.); }`;

const SOURCES = {
  /* The robot. Material numbers: 0 shell, 1 joint, 2 metal, 3 pad, 4 sleeve, 5 glass. Occlusion is baked for a closed and an open hand.
   * What is passed on is `centroid` for all solids, or pixels on an outline would be worked out from beyond the surface. */
  robot: [`
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aMat; layout(location=3) in vec2 aShade;
uniform mat4 uView, uModel; uniform float uOpen; centroid out vec3 vP, vN, vL; centroid out float vM, vAO;
void main() {
  vec4 p = uModel * vec4(aPos, 1.);
  vP = p.xyz; vL = aPos; vN = mat3(uModel) * aNor; vM = aMat; vAO = mix(aShade.x, aShade.y, uOpen); gl_Position = uView * p;
}`, `${STUDIO}
centroid in vec3 vP, vN, vL; centroid in float vM, vAO; uniform vec2 uFade; out vec4 o;
void main() {
  // Through a gap one sees the inside of a shell. No light gets in there.
  vec3 n = normalize(vN), v = normalize(uEye - vP); bool inner = dot(n, v) < -.02 && !gl_FrontFacing; if (inner) n = -n;
  Matter m = Matter(vec3(.70, .705, .715), .40, 0., .55); if (vM < .5) n = normalize(n + uneven(vL, 460.) * .0065);
  if (vM > 4.5) m = Matter(vec3(.004, .0045, .007), .14, 0., 1.);
  else if (vM > 3.5) m = Matter(vec3(.021, .0215, .0235), .40, 0., .6);
  else if (vM > 2.5) m = Matter(vec3(.062, .060, .058), .50, 0., .3);
  else if (vM > 1.5) m = Matter(vec3(.46, .47, .50), .30, 1., 0.);
  else if (vM > .5) m = Matter(vec3(.016, .0165, .018), .46, 0., .25);
  vec3 c = surface(m, vP, n, v, vAO * vAO * (1.6 - .6 * vAO)) * (inner ? .06 : 1.);
  // The front of a lens is coated: it swallows the room and returns little more than the lamps.
  if (vM > 4.5) c *= c / (c + .11) * vec3(.96, .93, 1.12);
  o = pack(c, 1. - smoothstep(uFade.x, uFade.y, -vL.z));
}`],

  cup: [`
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; uniform mat4 uView, uModel; centroid out vec3 vP, vN, vO;
void main() { vec4 p = uModel * vec4(aPos, 1.); vP = p.xyz; vO = aPos; vN = mat3(uModel) * aNor; gl_Position = uView * p; }`, `${STUDIO}
centroid in vec3 vP, vN, vO; uniform vec4 uNear[10]; uniform vec2 uCup; out vec4 o;
void main() {
  vec3 n = normalize(normalize(vN) + uneven(vO, 135.) * .010), v = normalize(uEye - vP);
  float inside = smoothstep(-.0005, .0005, uCup.x - .0016 - length(vO.xy) + (vO.z - uCup.y) * .0905), depth = (uCup.y - vO.z) / uCup.y;
  float ao = mix(1., mix(1., .16, smoothstep(0., .42, depth)), inside * step(.0045, vO.z));
  for (int i = 0; i < 10; i++) {
    vec3 d = uNear[i].xyz - vP; float q = length(d);
    ao *= 1. - uNear[i].w * .72 * smoothstep(.024, .0065, q) * max(dot(n, d) / q * .5 + .5, 0.);
  }
  vec3 c = surface(Matter(vec3(.82, .812, .792), .34, 0., 1.), vP, n, v, ao);
  o = pack(c, 1.);
}`],

  /* The water in the cup. A ray that meets it goes two ways: back up to the studio or the wall, and down to the wall below. */
  water: [`
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aSlope; uniform mat4 uView, uModel; centroid out vec3 vP, vO; centroid out vec2 vS;
void main() { vec4 p = uModel * vec4(aPos, 1.); vP = p.xyz; vO = aPos; vS = aSlope; gl_Position = uView * p; }`, `${STUDIO}
centroid in vec3 vP, vO; centroid in vec2 vS; uniform mat4 uModel; uniform vec4 uCup, uStir; out vec4 o;
/* The cup's inside: its radius at the base, how fast it widens, its height and its floor. */
float wide(float z) { return uCup.x + uCup.y * z; }
vec3 land(vec3 p, vec3 d) {
  float r = wide(p.z), a = dot(d.xy, d.xy) - uCup.y * uCup.y * d.z * d.z, b = dot(p.xy, d.xy) - uCup.y * d.z * r, c = min(dot(p.xy, p.xy) - r * r, 0.);
  return p + d * (sqrt(max(b * b - a * c, 0.)) - b) / max(a, 1e-4);
}
/* The glaze there, and how much of it mirrors the studio when it is seen along d. */
vec3 china(vec3 q, bool bottom, vec3 d, float glaze) {
  vec3 p = (uModel * vec4(q, 1.)).xyz, n = mat3(uModel) * (bottom ? vec3(0., 0., 1.) : normalize(vec3(-q.xy / max(length(q.xy), 1e-4), uCup.y))); float key = lit(p, n);
  vec3 c = vec3(.82, .812, .792) * wash(p, n, key) * mix(1., .16, smoothstep(0., .42, (uCup.z - q.z) / uCup.z));
  if (glaze > 0.) c += shine(p, reflect(d, n), .05, key) * glaze * (.04 + .96 * pow(1. - abs(dot(d, n)), 5.));
  return c;
}
/* Ripples too fine for the simulation. uStir: how much it is stirred, the time, how hard the thread from above hits, and the radius of the surface. */
vec2 ripple(vec2 p) {
  vec2 s = vec2(0.);
  if (uStir.x > .01) for (int i = 0; i < 6; i++) {
    float a = float(i) * 2.4 + .6, k = 290. + 58. * float(i); vec2 d = vec2(cos(a), sin(a));
    s += d * cos(dot(d, p) * k - sqrt(9.81 * k + 7.3e-5 * k * k * k) * uStir.y + a * 5.) * uStir.x * .055;
  }
  if (uStir.z > .01) { p -= vec2(.004, .013); float q = length(p); s += p / max(q, .0015) * cos(q * 520. - 122. * uStir.y) * exp(-q / .013) * uStir.z * .30; }
  return s;
}
void main() {
  mat3 turn = mat3(uModel); vec3 v = normalize((uEye - vP) * turn), n = normalize(vec3(-vS - ripple(vO.xy), 1.)); float r = length(vO.xy);
  // Water climbs a little where it meets the wall.
  n = normalize(n - vec3(vO.xy / max(r, 1e-4), 0.) * smoothstep(.0032, 0., wide(vO.z) - r) * .7);
  float nv = dot(n, v); if (nv < .04) { n = normalize(n + v * (.04 - nv)); nv = .04; }
  float back = .02 + .98 * pow(1. - nv, 5.);
  vec3 down = refract(-v, n, .752), q = land(vO, down); bool bottom = q.z < uCup.w; if (bottom) q = vO + down * (uCup.w - vO.z) / down.z;
  vec3 below = china(q, bottom, down, 0.) * exp(-length(q - vO) * vec3(12., 4.0, 1.9));
  vec3 up = reflect(-v, n), w = land(vO, up), above = w.z < uCup.z && w.z > vO.z ? china(w, false, turn * up, 1.) : shine(vP, turn * up, .006, 1.);
  o = pack(mix(below, above, back), 1.);
}`],

  /* Drops, one soft bump each: its slope and its height. Fast ones are drawn out along their way. */
  drop: [`
layout(location=0) in vec4 aDrop; layout(location=1) in vec3 aGo; uniform mat4 uView; uniform vec3 uEye, uSize; out vec2 vWay; out vec3 vR;
void main() {
  // In front of whatever it sits on.
  vec3 p = aDrop.xyz + normalize(uEye - aDrop.xyz) * aDrop.w; gl_Position = uView * vec4(p, 1.); vec4 next = uView * vec4(p + aGo * .0045, 1.);
  vec2 way = (next.xy / next.w - gl_Position.xy / gl_Position.w) * uSize.xy; float far = length(way), r = max(aDrop.w * uSize.z / gl_Position.w, 1.1), s = min(1. + far / r * .5, 4.2);
  vWay = far > .001 ? way / far : vec2(0., 1.); vR = vec3(r * pow(s, .667), r * pow(s, -.333), 1.6 * r * pow(s, .667) + 1.); gl_PointSize = vR.z * 2.;
}`, `
in vec2 vWay; in vec3 vR; out vec4 o;
void main() {
  vec2 p = vec2(gl_PointCoord.x * 2. - 1., 1. - gl_PointCoord.y * 2.) * vR.z, a = vec2(dot(p, vWay), dot(p, vec2(-vWay.y, vWay.x))) / vR.xy;
  float q = 1. - dot(a, a) / 2.56; if (q <= 0.) discard;
  vec2 g = a * vec2(vR.y / vR.x, 1.) * q * -1.5625; o = vec4(vWay * g.x + vec2(-vWay.y, vWay.x) * g.y, 0., q * q);
}`],

  /* Where the bumps add up to enough there is water: a round body that mirrors the cards and bends the light behind it. */
  splash: [FULL, `${STUDIO}
in vec2 vUV; uniform sampler2D uField; uniform vec4 uLens; uniform float uFar; out vec4 o;
void main() {
  vec4 f = texelFetch(uField, ivec2(gl_FragCoord.xy), 0); if (f.a < .2) discard;
  // For a single drop this is a ball, and z its height in radii.
  float s = sqrt(f.a), high = 2.56 * s - 1.56, cover = clamp(high / max(fwidth(high), 1e-4) + .5, 0., 1.), z = sqrt(max(high, .02));
  vec3 d = normalize(vec3((vUV * 2. - 1. + uLens.zw) * uLens.xy, -1.)) * uTurn, n = normalize(vec3(-f.rg * .64 / (z * s), 1.)) * uTurn, p = uEye + d * uFar;
  // The more the surface turns within one pixel, the more of the studio that pixel sees.
  float nv = clamp(-dot(n, d), .02, 1.), back = .02 + .98 * pow(1. - nv, 5.), spread = clamp(length(fwidth(n)) * .7, .02, .6);
  vec3 in1 = refract(d, n, .752), out1 = n - 2. * dot(n, in1) * in1, through = refract(in1, -out1, 1.33);
  if (cover <= 0.) discard;
  vec3 c = shine(p, reflect(d, n), spread, 1.) * back * 1.6 + shine(p, through, spread, 1.) * vec3(1.5, 1.65, 1.8) * (1. - back);
  c /= 1. + peak(c) * .16; o = pack(c * mix(1., .72, uDay), cover * mix(mix(.5, .14, uDay), mix(.96, .8, uDay), pow(1. - nv, 1.2)));
}`],

  /* The person's hand, in the same light as everything else. Towards the elbow it fades out. What is finer than its mesh comes
   * from a picture: brightness is the height of lines, wrinkles and nails, red how much blood shows through, blue the nails.
   * `vQ` and `vT` are a place and where that lies on the picture. Unlike vP they are not kept inside the surface, so their
   * change from pixel to pixel is exact. */
  skin: [`${SKIN}
centroid out vec3 vP, vN; centroid out vec2 vA; out vec3 vQ; out vec2 vT; invariant gl_Position;
void main() { mat3x4 m = pose(); vP = vQ = vec4(aPos, 1.) * m; vN = vec4(aNor, 0.) * m; vA = vec2(aLook.x, aPos.z + 168.); vT = aLook.yz; gl_Position = uView * vec4(vP, 1.); }`, `${STUDIO}
centroid in vec3 vP, vN; centroid in vec2 vA; in vec3 vQ; in vec2 vT; uniform float uShow; uniform vec4 uTips[5]; uniform vec3 uNear; uniform sampler2D uLines; out vec4 o;
float bright(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
/* What skin receives. Light that enters it comes out again a little further on, the red of it furthest: so the edge of a
 * shadow is soft and warm, and no part of a hand goes black. */
vec3 flesh(vec3 p, vec3 n, float key) {
  vec3 sum = mix(vec3(.016, .018, .023) * (1. + .5 * n.z), around(uTurn * n), uDay), soft = vec3(.26, .12, .08), edge = mix(vec3(key), sqrt(vec3(key)), vec3(.55, .12, 0.));
  for (int i = 0; i < ${CARDS.length}; i++) {
    Card k = CARD[i];
    vec3 l = k.c - p; float d = dot(l, l), a = 4. * k.h.x * k.h.y; vec3 w = .30 * sqrt(a / (d + a)) + soft;
    l *= inversesqrt(d);
    vec3 m = max((dot(n, l) + w) / (1. + w), 0.);
    sum += k.l * m * sqrt(m) * a * abs(dot(cross(k.u, k.v), l)) / (3.1416 * d + a) * (i == 0 ? edge * mix(1., .90, uDay) : vec3(mix(1., .12, uDay)));
  }
  return sum;
}
void main() {
  vec2 tx = dFdx(vT), ty = dFdy(vT); vec3 t = texture(uLines, vT).rgb, n = normalize(vN), v = normalize(uEye - vP); float high = bright(t), red = clamp((t.r - high) * 4.55, 0., 1.), nail = clamp((t.b - high) * 4.23, 0., 1.);
  // How the surface leans follows from how its height changes from pixel to pixel. Metres: one step of 255 is .0056 mm.
  vec2 rise = (vec2(bright(texture(uLines, vT + tx).rgb), bright(texture(uLines, vT + ty).rgb)) - high) * .001428; vec3 px = dFdx(vQ), py = dFdy(vQ), a = cross(py, n), b = cross(n, px); float size = dot(px, a);
  n = normalize(abs(size) * n - sign(size) * (rise.x * a + rise.y * b) * smoothstep(.04, .30, dot(n, v))); if (dot(n, v) < .02) n = normalize(n + v * (.04 - dot(n, v)));
  // Fingers close to each other, and to the cup, take light from each other.
  float ao = 1.;
  for (int i = 0; i < 5; i++) { vec3 d = uTips[i].xyz - vP; float q = length(d); ao *= 1. - .34 * smoothstep(.034, .012, q) * smoothstep(.004, .012, q) * max(dot(n, d) / max(q, .001), 0.); }
  vec3 d = uNear - vP; float q = length(d.xy); ao *= 1. - uNear.z * .3 * smoothstep(.062, .036, q) * max(dot(n.xy, d.xy) / max(q, .001), 0.);
  ao *= (.30 + .70 * vA.x) * (1. - .9 * clamp(.439 - high, 0., .4));
  vec3 base = vec3(.715, .490, .390) * mix(vec3(1.), vec3(.97, .80, .78), red); base = mix(base, vec3(.80, .52, .43), nail);
  float nv = clamp(dot(n, v), .02, 1.), key = lit(vP, normalize(vN)), rough = mix(.44, .22, nail), bend = min(length(fwidth(n)) * .55, .7); vec2 e = fresnel(nv, rough);
  vec3 c = base * flesh(vP, n, key) * pow(vec3(ao), vec3(.82, 1.06, 1.12));
  c += shine(vP, reflect(-v, n), rough * rough * 1.5 + .01 + bend, key) * (mix(.040, .050, nail) * e.x + e.y * .7) * hidden(nv, ao, rough);
  o = pack(c, smoothstep(8., 150., vA.y) * uShow);
}`],

  /* Depth only, for the shadow maps. */
  depth: [`layout(location=0) in vec3 aPos; uniform mat4 uView, uModel; void main() { gl_Position = uView * uModel * vec4(aPos, 1.); }`, 'void main() {}'],
  depthSkin: [`${SKIN} void main() { gl_Position = uView * vec4(vec4(aPos, 1.) * pose(), 1.); }`, 'void main() {}'],

  /* A gentle shoulder for the highlights, the screen's gamma, and grain against banding. What nothing covers stays clear. */
  final: [FULL, `
in vec2 vUV; uniform sampler2D uMap; uniform vec2 uSize; uniform float uTime; out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec4 f = texture(uMap, vUV); if (f.a < .003) { o = vec4(0.); return; }
  vec3 c = unpack(f.rgb / f.a) * 1.04;
  float top = peak(c); const float knee = .74, room = 1. - knee;
  if (top > knee) { float q = 1. - room * room / (top + room - knee); c *= q / top; c = mix(c, vec3(q), 1. - 1. / (.16 * (top - q) + 1.)); }
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
  vec2 at = floor(vUV * uSize); float grain = hash(at + fract(uTime) * 61.7) + hash(at * 1.7 + 11.3) - 1.;
  o = vec4(clamp(c + grain * (.003 + .005 * (1. - min(top, 1.)) * smoothstep(0., .03, top)), 0., 1.), 1.) * f.a;
}`],
};

/* Vertex and fragment source of every program, ready to compile. */
export const SHADERS = Object.fromEntries(Object.entries(SOURCES).map(([name, pair]) => [name, pair.map(source => HEAD + source)]));
