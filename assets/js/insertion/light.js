/* The light in the insertion scene. It is a photo studio, worked out in the shader instead of loaded as pictures:
 * a large soft light over the camera's left shoulder, one above, a strip behind each side, and dark screens to
 * give white parts an edge. `room` turns the world so that x is right in the picture, y towards the camera and z up.
 * `night` goes from 0 to 1 with the page's dark theme. */
const HEAD = `#version 300 es
precision highp float;
`;

const STUDIO = `
uniform float night;
const vec3 KEY = vec3(-.532, .484, .695), RIGHT = vec3(.905, -.318, .283), LEFT = vec3(-.838, -.452, .305), FRONT = vec3(-.640, .768, 0.);
// How much of a soft light is seen in the direction d by a surface that blurs by w.
float box(vec3 d, vec3 to, vec3 along, vec2 size, float w) {
  float z = dot(d, to); if (z <= .02) return 0.;
  vec2 p = abs(vec2(dot(d, along), dot(d, cross(to, along)))) / z, s = clamp((size + w - p) / (2. * w), 0., 1.), k = min(vec2(1.), size / w * .75 + .25);
  s *= s * (3. - 2. * s); return s.x * s.y * k.x * k.y;
}
// What a mirror sees, blurred by the roughness of the surface. The last number is how much of the large light gets here.
float mirrored(vec3 d, float rough, float open, float metal) {
  float a = rough * rough, w = .035 + 1.35 * a, up = d.z;
  float wall = mix(.36, .010, night), room = up < 0. ? mix(wall, mix(.62, .014, night), smoothstep(0., .45 + a, -up)) : mix(wall, mix(.24, .008, night), smoothstep(0., .5 + a, up));
  room *= 1. - mix(.78, .4, night) * smoothstep(.45 - w * .5, .9 + w * .3, abs(d.x));
  vec3 across = normalize(vec3(.695, 0., .532));
  // A white card beside the camera, for metal only
  room += metal * mix(.34, .30, night) * smoothstep(.35, .95, d.y) * (1. - .6 * smoothstep(.1, .9, abs(d.x + .15)));
  return room + open * mix(2.7, 2.5, night) * box(d, KEY, across, vec2(.62, .5), w)
    + mix(1.1, .9, night) * box(d, vec3(0., -.1, .995), vec3(1., 0., 0.), vec2(.8, .34), w)
    + mix(1.5, 3.4, night) * box(d, RIGHT, normalize(vec3(.318, .905, 0.)), vec2(.13, 1.), w)
    + mix(1.2, 2.8, night) * box(d, LEFT, normalize(vec3(-.452, .838, 0.)), vec2(.12, 1.), w)
    + mix(.55, 1.25, night) * box(d, FRONT, normalize(vec3(.768, .640, 0.)), vec2(.20, 1.5), w);
}
// Light that reaches a matt surface, without the large light.
float around(vec3 n) {
  vec3 side = vec3(n.x > 0. ? mix(.21, .022, night) : mix(.30, .020, night), n.y > 0. ? mix(.38, .030, night) : mix(.24, .010, night), n.z > 0. ? mix(.52, .060, night) : mix(.30, .008, night));
  return dot(n * n, side) + mix(.10, .34, night) * pow(max(0., dot(n, RIGHT)), 1.6) + mix(.08, .26, night) * pow(max(0., dot(n, LEFT)), 1.6);
}
// Bright parts bend towards white instead of clipping.
vec3 developed(vec3 c) {
  c = mix(c, .62 + .38 * tanh((c - .62) / .38), step(.62, c));
  return mix(12.92 * c, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
}
`;

/* Everything solid. Materials: 0 white shell, 1 grey, 2 dark, 3 lamp, 4 steel, 5 anodised board, 6 bare metal, 7 the cut. */
const SOLID = [HEAD + `
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float stuff; layout(location=3) in float open;
uniform mat4 model, view, sun; uniform float lift; out vec3 at, normal, lit, own; out float kind, free;
void main() {
  vec4 w = model * vec4(p, 1.); at = w.xyz; own = p; normal = mat3(model) * n; kind = stuff; free = open;
  lit = (sun * vec4(w.xyz + normal * lift, 1.)).xyz * .5 + .5; gl_Position = view * w;
}`, HEAD + `precision highp sampler2DShadow;
in vec3 at, normal, lit, own; in float kind, free; out vec4 pixel;
uniform mat3 room; uniform vec3 eye; uniform sampler2DShadow shade; uniform float texels, lamp, fade; uniform vec4 plug, holes[3]; uniform float plugged;
` + STUDIO + `
// A smooth five by five filter in nine looks.
float open(vec3 q) {
  if (q.z > 1.) return 1.;
  vec2 u = q.xy * texels, base = floor(u + .5), s = u + .5 - base; base = (base - .5) / texels;
  vec3 wx = vec3(4. - 3. * s.x, 7., 1. + 3. * s.x), wy = vec3(4. - 3. * s.y, 7., 1. + 3. * s.y);
  vec3 ox = vec3((3. - 2. * s.x) / wx.x - 2., (3. + s.x) / 7., s.x / wx.z + 2.) / texels, oy = vec3((3. - 2. * s.y) / wy.x - 2., (3. + s.y) / 7., s.y / wy.z + 2.) / texels;
  float sum = 0.; for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) sum += wx[i] * wy[j] * texture(shade, vec3(base + vec2(ox[i], oy[j]), q.z));
  return sum / 144.;
}
void main() {
  int k = int(kind + .5); vec3 N = normalize(normal), V = normalize(eye - at); float ao = free;
  if (k == 5 && N.z > .9) for (int i = 0; i < 3; i++) if (distance(own.xy, holes[i].xy) < holes[i].z) discard;
  if (dot(N, V) < 0.) N = normalize(N - 1.02 * dot(N, V) * V);
  vec3 base = vec3(.87, .872, .875); float rough = .38, metal = 0.;
  if (k == 1) { base = vec3(.50, .505, .51); rough = .46; }
  else if (k == 2) { base = vec3(.026, .027, .029); rough = .44; }
  else if (k == 4) { base = vec3(.66, .66, .665); rough = .24; metal = 1.; }
  else if (k == 5) { base = mix(vec3(.10, .102, .108), vec3(.20, .203, .21), night); rough = .44; metal = .7; }
  else if (k == 6) { base = vec3(.80, .80, .805); rough = .26; metal = 1.; }
  else if (k == 7) { base = vec3(.90, .90, .905) * mix(1.1, .84, smoothstep(-.02, .05, -at.z + at.x * .25)) * mix(1., .78, night); rough = .46; metal = .8; }
  // Whatever stands close above the board takes light from it.
  if ((k == 5 || k == 6) && plugged > 0.) {
    float h = max(plug.z - at.z, 0.), d = distance(at.xy, plug.xy);
    ao *= 1. - plugged * .8 * exp(-h / (plug.w * 1.1)) * (1. - smoothstep(plug.w - h * .4 - .0004, plug.w + h * 1.5 + .0035, d));
  }
  // Fine curvature counts as roughness, so edges do not sparkle.
  vec3 bend = fwidth(N); float a = rough * rough; a = sqrt(min(1., a * a + min(.16, .4 * dot(bend, bend)))); rough = sqrt(a);
  vec3 n = N * room, r = reflect(-V, N) * room; float nv = max(dot(N, V), 0.), key = dot(n, KEY), sunny = open(lit);
  float direct = sunny * mix(.64, .70, night) * smoothstep(0., 1., (key + .12) / 1.12) * max(0., (key + .12) / 1.12);
  vec4 q = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04); float f = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y; vec2 env = vec2(-1.04, 1.04) * f + q.zw;
  vec3 F0 = mix(vec3(.04), base, metal), light = base * (1. - metal) * (around(n) * pow(ao, 1.35) * mix(vec3(.975, .99, 1.03), vec3(.93, .98, 1.08), night) + direct * vec3(1., .988, .97));
  float hidden = clamp(pow(nv + ao, exp2(-16. * a - 1.)) - 1. + ao, 0., 1.);
  light += (F0 * env.x + env.y) * mirrored(r, rough, mix(.25, 1., sunny), metal) * hidden;
  if (k == 3) light = mix(vec3(.5, .52, .54), vec3(.62, .78, 1.), lamp) * mix(.8, 1.1, night);
  pixel = vec4(developed(light), 1.) * fade;
}`];

/* How far the large light gets. Only depth is kept. */
const CAST = [HEAD + `
layout(location=0) in vec3 p; uniform mat4 model, sun; void main() { gl_Position = sun * model * vec4(p, 1.); }`, HEAD + `void main() {}`];

/* Shadows on the floor: red follows the large light, green is what stands right above. */
const FLAT = [HEAD + `
layout(location=0) in vec3 p; uniform mat4 model; uniform vec4 ground; uniform vec3 sunward; uniform float straight; out float high;
void main() { vec3 w = (model * vec4(p, 1.)).xyz; high = w.z; vec2 at = straight > .5 ? w.xy : w.xy - sunward.xy / sunward.z * w.z; gl_Position = vec4((at - ground.xy) / ground.z, 0., 1.); }`, HEAD + `
in float high; uniform float straight; out vec4 pixel; void main() { float k = straight > .5 ? pow(clamp(1. - high / .34, 0., 1.), 2.2) : clamp(1. - high / 1.5, .35, 1.); pixel = vec4(k); }`];

const SCREEN = HEAD + `out vec2 uv; void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(uv * 2. - 1., 0., 1.); }`;
const BLUR = [SCREEN, HEAD + `
in vec2 uv; uniform sampler2D from; uniform vec2 step; out vec4 pixel;
void main() { vec2 sum = vec2(0.), all = vec2(0.); for (int i = -9; i <= 9; i++) { float x = float(i); vec2 w = exp(-x * x * vec2(.030, .055)); sum += w * texture(from, uv + step * x).rg; all += w; } pixel = vec4(sum / all, 0., 1.); }`];

const FLOOR = [HEAD + `
uniform mat4 view; uniform vec4 ground; out vec2 uv; out vec2 at;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; uv = c * .5 + .5; at = c; gl_Position = view * vec4(ground.xy + c * ground.z, 0., 1.); }`, HEAD + `
in vec2 uv, at; uniform sampler2D from; uniform float night, hem; out vec4 pixel;
void main() {
  vec2 k = texture(from, uv).rg; float edge = 1. - smoothstep(.72, 1., length(at));
  float dark = 1. - (1. - mix(.26, .62, night) * smoothstep(0., .95, k.r)) * (1. - mix(.50, .72, night) * k.g);
  float pool = night * .085 * exp(-dot(at - vec2(.06, .02), at - vec2(.06, .02)) * 3.4) * (1. - dark);
  // Where the page goes on below the picture, the light on the floor ends softly.
  pool *= smoothstep(0., 1., (gl_FragCoord.y - hem * .12) / max(hem, 1.) + step(hem, .5));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) / 255.;
  pixel = vec4(vec3(pool * edge) + (pool > 0. ? grain : 0.) * edge, dark * edge);
}`];

export const SHADERS = { solid: SOLID, cast: CAST, flat: FLAT, blur: BLUR, floor: FLOOR };
export const KEY = [-.532, .484, .695];
