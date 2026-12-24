/* Draws solid things in studio light on a transparent canvas, with WebGL2 and no library. The page's own background
 * is the backdrop, so both themes fit without any extra work. */
import { cross, dot, multiply, sub, unit } from '../handover/space.js';
import { KEY, SHADERS } from './light.js';

const FLOOR = 288;                                                 // pixels along a side of the floor's shadow

export async function createStudio(canvas, { floor = null, cast = 1024 } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  if (!gl) throw new Error('no WebGL2');
  // Without a graphics card some browsers work out every pixel on the processor, which keeps all of it busy.
  const names = gl.getExtension('WEBGL_debug_renderer_info'), renderer = gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) throw new Error('no graphics card');

  // Start every program at once and look at the results later, so the page never stalls.
  const parallel = gl.getExtension('KHR_parallel_shader_compile'), use = {};
  const programs = Object.entries(SHADERS).filter(([name]) => floor || name === 'solid' || name === 'cast').map(([name, sources]) => {
    const program = gl.createProgram(), parts = sources.map((source, i) => { const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader); return shader; });
    gl.linkProgram(program); return { name, program, parts };
  });
  for (const { name, program, parts } of programs) {
    while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await new Promise(done => setTimeout(done, 8));
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`${name}: ${parts.map(s => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(program)}`);
    const places = {};
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--;) { const { name: key } = gl.getActiveUniform(program, i); places[key.replace('[0]', '')] = gl.getUniformLocation(program, key); }
    use[name] = () => { gl.useProgram(program); return places; };
  }

  /* ---- Things to draw ---- */
  const things = [], still = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  function buffer(array, target = gl.ARRAY_BUFFER) { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, array, gl.STATIC_DRAW); return b; }
  function add(mesh, options = {}) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    [[mesh.position, 3], [mesh.normal, 3], [mesh.stuff, 1], [mesh.open, 1]].forEach(([array, size], place) => { buffer(array); gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, size, gl.FLOAT, false, 0, 0); });
    buffer(mesh.index, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);
    const thing = { vao, count: mesh.index.length, world: still, shown: true, casts: true, fade: 1, ...options }; things.push(thing); return thing;
  }
  /* A second one of the same shape, somewhere else */
  const twin = (thing, options = {}) => { const other = { ...thing, ...options }; things.push(other); return other; };
  const paint = thing => { gl.bindVertexArray(thing.vao); gl.drawElements(gl.TRIANGLES, thing.count, gl.UNSIGNED_SHORT, 0); };

  /* ---- Where the shadows are kept ---- */
  function target(size, inside, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
    const texture = gl.createTexture(), frame = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D, 0, inside, size, size, 0, format, type, null);
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, format === gl.DEPTH_COMPONENT ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('no room for shadows');
    return { texture, frame, size };
  }
  const shade = target(cast, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const wide = floor && [0, 1].map(() => target(FLOOR, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR)), screen = gl.createVertexArray(), ground = floor && new Float32Array([...floor.middle, floor.reach, 0]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  /* ---- Camera: `turn` goes from +y towards +x, `rise` up, `slide` moves the picture sideways and up by parts of its height ---- */
  const camera = { eye: [0, 0, 0], view: new Float32Array(16), axes: null, tall: 1, wide: 1, slide: [0, 0] }; let width = 2, height = 2;
  function look({ at, turn, rise, distance, lens, slide = [0, 0], near = distance * .3, far = distance * 2.2 }) {
    const a = turn * Math.PI / 180, b = rise * Math.PI / 180, back = [Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)], right = [-Math.cos(a), Math.sin(a), 0], up = cross(back, right);
    const eye = at.map((v, i) => v + back[i] * distance), f = 1 / Math.tan(lens * Math.PI / 360), k = width / height;
    const seen = new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, eye), -dot(up, eye), -dot(back, eye), 1]);
    const lensed = new Float32Array([f / k, 0, 0, 0, 0, f, 0, 0, -2 * slide[0] / k, -2 * slide[1], (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
    multiply(lensed, seen, camera.view); Object.assign(camera, { eye, axes: { right, up, back }, f, k, slide });
  }
  /* From a place to where it is in the picture, 0 to 1 from the top left, and from there back to a line of sight. */
  const project = p => { const m = camera.view, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * .5 + .5, .5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * .5]; };
  function sight(x, y) {
    const { right, up, back } = camera.axes, u = (x * 2 - 1 - 2 * camera.slide[0] / camera.k) * camera.k / camera.f, v = (1 - y * 2 - 2 * camera.slide[1]) / camera.f;
    return { from: camera.eye, to: unit([0, 1, 2].map(i => right[i] * u + up[i] * v - back[i])) };
  }

  function resize(w, h, ratio) { width = canvas.width = Math.max(2, Math.round(w * ratio)); height = canvas.height = Math.max(2, Math.round(h * ratio)); }

  /* ---- One picture ---- */
  const sun = new Float32Array(16);
  function draw({ view, night = 0, facing = view.turn, focus, span, plug = null, lamp = 1, holes = [], hem = 0 }) {
    look(view);
    const a = facing * Math.PI / 180, room = new Float32Array([-Math.cos(a), Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1]);
    const L = [0, 1, 2].map(i => room[i] * KEY[0] + room[3 + i] * KEY[1] + room[6 + i] * KEY[2]), X = unit(cross([0, 0, 1], L)), Y = cross(L, X), s = 1 / span;
    // Whole texels, so the edges of shadows do not crawl when the light follows something
    const px = [X, Y].map(axis => { const step = 2 * span / cast; return Math.round(dot(axis, focus) / step) * step; });
    sun.set([X[0] * s, Y[0] * s, -L[0] * s, 0, X[1] * s, Y[1] * s, -L[1] * s, 0, X[2] * s, Y[2] * s, -L[2] * s, 0, -px[0] * s, -px[1] * s, dot(L, focus) * s, 1]);

    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 2);
    let u = use.cast(); gl.bindFramebuffer(gl.FRAMEBUFFER, shade.frame); gl.viewport(0, 0, cast, cast); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(u.sun, false, sun);
    for (const thing of things) if (thing.shown && thing.casts) { gl.uniformMatrix4fv(u.model, false, thing.world); paint(thing); }
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.activeTexture(gl.TEXTURE0);

    if (floor) {
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); gl.viewport(0, 0, FLOOR, FLOOR);
      u = use.flat(); gl.bindFramebuffer(gl.FRAMEBUFFER, wide[0].frame); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform4fv(u.ground, ground); gl.uniform3fv(u.sunward, L);
      for (const straight of [0, 1]) { gl.colorMask(!straight, !!straight, false, false); gl.uniform1f(u.straight, straight); for (const thing of things) if (thing.shown && thing.casts) { gl.uniformMatrix4fv(u.model, false, thing.world); paint(thing); } }
      gl.colorMask(true, true, true, true); gl.disable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); u = use.blur(); gl.bindVertexArray(screen); gl.uniform1i(u.from, 0);
      for (const i of [0, 1]) { gl.bindFramebuffer(gl.FRAMEBUFFER, wide[1 - i].frame); gl.bindTexture(gl.TEXTURE_2D, wide[i].texture); gl.uniform2f(u.step, i ? 0 : 1.15 / FLOOR, i ? 1.15 / FLOOR : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); gl.clearColor(0, 0, 0, 0); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (floor) {
      gl.depthMask(false); u = use.floor(); gl.bindVertexArray(screen); gl.bindTexture(gl.TEXTURE_2D, wide[0].texture); gl.uniform1i(u.from, 0); gl.uniformMatrix4fv(u.view, false, camera.view); gl.uniform4fv(u.ground, ground); gl.uniform1f(u.night, night); gl.uniform1f(u.hem, hem * height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true);
    }
    u = use.solid(); gl.bindTexture(gl.TEXTURE_2D, shade.texture); gl.uniform1i(u.shade, 0); gl.uniform1f(u.texels, cast); gl.uniformMatrix4fv(u.view, false, camera.view); gl.uniformMatrix4fv(u.sun, false, sun); gl.uniform1f(u.lift, span / cast * 2.4);
    gl.uniformMatrix3fv(u.room, false, room); gl.uniform3fv(u.eye, camera.eye); gl.uniform1f(u.night, night); gl.uniform1f(u.lamp, lamp); gl.uniform1f(u.plugged, plug ? 1 : 0); if (plug) gl.uniform4fv(u.plug, plug);
    const discs = new Float32Array(12); holes.forEach((hole, i) => discs.set([hole.x, hole.y || 0, hole.R + hole.hc * .6, 0], i * 4)); gl.uniform4fv(u.holes, discs);
    const paled = thing => thing.fade < 1; gl.uniform1f(u.fade, 1);
    for (const thing of things) if (thing.shown && !paled(thing)) { gl.uniformMatrix4fv(u.model, false, thing.world); paint(thing); }
    // What is fading lies over the rest.
    if (things.some(thing => thing.shown && paled(thing))) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.CULL_FACE);
      for (const thing of things) if (thing.shown && paled(thing)) { gl.uniform1f(u.fade, thing.fade); gl.uniformMatrix4fv(u.model, false, thing.world); paint(thing); }
      gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { gl, camera, add, twin, resize, draw, look, project, sight, release, plane: (x, y, p, n) => { const { from, to } = sight(x, y), k = dot(sub(p, from), n) / dot(to, n); return from.map((v, i) => v + to[i] * k); } };
}
