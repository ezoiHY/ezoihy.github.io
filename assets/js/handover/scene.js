/* The picture of the handover: two hands and a cup, drawn with WebGL2 and no library.
 * Metres throughout. The cup stands at the origin and z is up. The Research page draws hands with it too, without the
 * cup: there `at` says where each of them is, and `add` puts something else on the stage. */
import { apply, chain, cross, dot, inverse, multiply, rigid, shift, sub, swing, turn, unit } from './space.js';
import { TIPS, WRIST, bones, columns, cupShape, decode, forearm, portions, read, skinPlaces } from './shapes.js';
import { CENTRE, KEY, SHADERS } from './shaders.js';
import { AROUND, MOST, RINGS, WALL } from './water.js';
import { BEADS, createWet } from './wet.js';

const FIELD_OF_VIEW = 22;                             // degrees, from top to bottom: a long lens keeps the hands in proportion
const SHADOW_SPAN = .36, FADE = [.24, .40], NEVER = [9, 10];   // how far behind the wrist the robot's forearm fades out, if the scene does not say so itself
const THUMB_TIP = 5;                                  // the robot link that carries the thumb's pad
const four = list => new Float32Array(list.flat());
/* What falling water can hit on the robot: from a point on one link to a point on another, and how thick it is there. */
const LIMBS = [
  ...[-.028, -.009, .010, .028].map(y => [0, [0, y, .008], 0, [.002, y, .092], .015]),
  [2, [0, 0, 0], 3, [0, 0, 0], .017], [3, [0, 0, 0], 5, [0, 0, 0], .0105], [5, [0, 0, 0], 5, [.026, -.001, .001], .0085],
  ...[7, 11, 15, 20].flatMap(k => [[k, [0, 0, 0], k + 1, [0, 0, 0], .0105], [k + 1, [0, 0, 0], k + 2, [0, 0, 0], .0095], [k + 2, [0, 0, 0], k + 2, [.022, 0, 0], .0075]]),
];

const WITH_CUP = ['cup', 'water', 'drop', 'splash'];
/* `rest` may return a promise. What keeps the processor busy waits for it. */
export async function createScene(canvas, url, { light = false, maxRatio = 2, cup: served = true, rest: quiet = () => {} } = {}) {
  const gl = canvas.getContext('webgl2', {
    alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true,
  });
  if (!gl) throw new Error('no WebGL2');
  // Without a graphics card some browsers work out every pixel on the processor, which keeps all of it busy.
  const names = gl.getExtension('WEBGL_debug_renderer_info'), renderer = gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) throw new Error('no graphics card');
  if (served && !gl.getExtension('EXT_color_buffer_float')) throw new Error('no float targets');

  // Start every program at once and look at the results later, so the page never stalls.
  const parallel = gl.getExtension('KHR_parallel_shader_compile'), loading = read(url);
  const programs = Object.entries(SHADERS).filter(([name]) => served || !WITH_CUP.includes(name)).map(([name, sources]) => {
    const program = gl.createProgram();
    const parts = sources.map((source, i) => {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    return { name, program, parts };
  });
  const { info, data } = await loading, use = {};
  for (const { name, program, parts } of programs) {
    while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await new Promise(done => setTimeout(done, 8));
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`${name}: ${parts.map(s => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(program)}`);
    }
    const places = {};
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--;) {
      const { name: key } = gl.getActiveUniform(program, i);
      places[key.replace('[0]', '')] = gl.getUniformLocation(program, key);
    }
    use[name] = () => { gl.useProgram(program); return places; };
  }
  await quiet();

  /* ---- Shapes ---- */
  const buffer = (array, target = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, array, gl.STATIC_DRAW); return b; };
  const attribute = (b, place, size, stride = 0, offset = 0) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, size, gl.FLOAT, false, stride, offset);
  };
  const shape = (mesh, more) => {
    mesh.buffers ||= { position: buffer(mesh.position), normal: buffer(mesh.normal) };
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    attribute(mesh.buffers.position, 0, 3); attribute(mesh.buffers.normal, 1, 3); more?.();
    mesh.buffers.index ||= buffer(mesh.index, gl.ELEMENT_ARRAY_BUFFER); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.buffers.index);
    gl.bindVertexArray(null);
    return { vao, count: mesh.index.length };
  };
  const paint = s => { gl.bindVertexArray(s.vao); gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_SHORT, 0); };

  // The robot: links share meshes, but each carries its own baked occlusion.
  const work = portions(), meshes = [], links = [], wet = createWet();
  for (const m of info.robot.meshes) {
    if (work.due) await work.rest();
    meshes.push({ ...decode(data, m), material: buffer(columns(data, m.mat, m.nv, 1, 'raw')), nv: m.nv });
  }
  for (const link of info.robot.inst) {
    if (work.due) await work.rest();
    const mesh = meshes[link.m], shade = columns(data, link.ao, mesh.nv, 2, 'thin').map(v => v / 60);
    links.push({ body: link.b, local: rigid(link.p, link.q), world: null, mesh, ...shape(mesh, () => { attribute(mesh.material, 2, 1); attribute(buffer(shade), 3, 2); }) });
    if (served) wet.add(links.at(-1));
  }
  if (work.due) await work.rest();
  const bodies = info.robot.bodies.map(b => ({ ...b, local: rigid(b.p, b.q), world: null })), wrist = rigid(info.robot.p, info.robot.q);
  const sleeve = forearm(info.robot.base), arm = shape(sleeve, () => attribute(buffer(sleeve.material), 2, 1));

  /* Anything else a page wants on the stage. It is drawn like the robot, wherever its `world` says. */
  const things = [];
  const add = mesh => { const thing = { ...shape(mesh, () => attribute(buffer(mesh.material), 2, 1)), world: null }; things.push(thing); return thing; };

  const cup = shape(cupShape(info.cup)), { rb, rt, h } = info.cup, inner = [rb - WALL, (rt - rb) / h, h, .0046];
  // The water moves from frame to frame, so only the order of its points is fixed: a fan, then ring after ring.
  const pool = { vao: gl.createVertexArray(), at: gl.createBuffer(), count: 0 }, rain = { vao: gl.createVertexArray(), at: gl.createBuffer() };
  {
    const order = [];
    for (let i = 0; i < RINGS.length - 1; i++) for (let j = 0; j < AROUND; j++) {
      const a = 1 + (i - 1) * AROUND + j, b = 1 + (i - 1) * AROUND + (j + 1) % AROUND;
      if (i) order.push(a, a + AROUND, b + AROUND, a, b + AROUND, b); else order.push(0, a + AROUND, b + AROUND);
    }
    pool.count = order.length; gl.bindVertexArray(pool.vao); gl.bindBuffer(gl.ARRAY_BUFFER, pool.at);
    gl.bufferData(gl.ARRAY_BUFFER, (1 + (RINGS.length - 1) * AROUND) * 20, gl.DYNAMIC_DRAW); attribute(pool.at, 0, 3, 20); attribute(pool.at, 1, 2, 20, 12); buffer(new Uint16Array(order), gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(rain.vao); gl.bindBuffer(gl.ARRAY_BUFFER, rain.at); gl.bufferData(gl.ARRAY_BUFFER, (MOST + BEADS) * 28, gl.DYNAMIC_DRAW); attribute(rain.at, 0, 4, 28); attribute(rain.at, 1, 3, 28, 16);
    gl.bindVertexArray(null);
  }
  const falling = new Float32Array((MOST + BEADS) * 7);
  const refresh = (b, data) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); };

  // The person's hand
  await work.rest();
  const { nv } = info.human, hand = decode(data, info.human);
  hand.bone = columns(data, info.human.bone, nv, 4, 'raw');
  hand.weight = columns(data, info.human.weight, nv, 4, 'raw').map(v => v / 255);
  // How open each point is to its surroundings, and where it lies on the picture of the skin.
  hand.look = skinPlaces(data, info.human, hand.position);
  const skin = shape(hand, () => { attribute(buffer(hand.look), 2, 3); attribute(buffer(hand.bone), 3, 4); attribute(buffer(hand.weight), 4, 4); });
  gl.bindVertexArray(null);
  const lines = gl.createTexture(), [from, bytes] = info.human.skin, drawn = await createImageBitmap(new Blob([data.subarray(from, from + bytes)], { type: 'image/webp' }));
  gl.bindTexture(gl.TEXTURE_2D, lines); gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, drawn.width, drawn.height); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, drawn);
  gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); drawn.close();
  await work.rest();

  // The grasp was solved in millimetres in the frame of the palm. This carries it to the cup.
  const rest = bones(info.human.rest).map(inverse), R = info.human.R;
  const palm = new Float32Array([
    ...[0, 1, 2].flatMap(c => [R[0][c] / 1000, R[1][c] / 1000, R[2][c] / 1000, 0]), ...info.human.p, 1,
  ]);
  const forearmAt = [-R[0][2] * .27, -R[1][2] * .27, -R[2][2] * .27]; let elbow = unit(forearmAt);

  /* ---- Shadow of the main card, looked at from the card itself ---- */
  const shadows = [light ? 768 : 1024, 128].map(n => {
    const map = gl.createTexture(), target = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, map); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0); gl.drawBuffers([gl.NONE]);
    return { n, map, target };
  });
  const clampEdges = [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]];
  const filter = how => [[gl.TEXTURE_MIN_FILTER, how], [gl.TEXTURE_MAG_FILTER, how]];
  const sampler = options => { const s = gl.createSampler(); [...clampEdges, ...options].forEach(([key, value]) => gl.samplerParameteri(s, key, value)); return s; };
  const plain = sampler(filter(gl.NEAREST));
  const compare = sampler([...filter(gl.LINEAR), [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]);
  const look = (eye, at) => {
    const z = unit(sub(eye, at)), x = unit(cross([0, 0, 1], z)), y = cross(z, x);
    return { x, y, z, m: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]) };
  };
  const sun = (() => {
    const near = 1.1, far = 2.3, box = [1 / SHADOW_SPAN, 0, 0, 0, 0, 1 / SHADOW_SPAN, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1];
    return multiply(new Float32Array(box), look(KEY, CENTRE).m);
  })();

  /* ---- Targets ---- */
  const COLOUR = gl.RGBA8, samples = Math.min(4, Math.max(0, ...gl.getInternalformatParameter(gl.RENDERBUFFER, COLOUR, gl.SAMPLES)));
  let width = 0, height = 0, targets = null;
  function colour(w, h, format = COLOUR) {
    const t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    [...clampEdges, ...filter(gl.LINEAR)].forEach(([key, value]) => gl.texParameteri(gl.TEXTURE_2D, key, value));
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  }
  function layer(target, place, format, count) {
    const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, count, format, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, r);
    return r;
  }
  function resize(w, h, ratio = 1) {
    const scale = Math.min(ratio, maxRatio), x = Math.max(2, Math.round(w * scale)), y = Math.max(2, Math.round(h * scale));
    if (x === width && y === height) return false;
    if (targets) {
      [targets.flat, targets.wet].forEach(t => { if (t) { gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); } });
      targets.layers.forEach(r => gl.deleteRenderbuffer(r)); gl.deleteFramebuffer(targets.full);
    }
    width = canvas.width = x; height = canvas.height = y;
    const full = gl.createFramebuffer(), flat = colour(x, y);
    const layers = [layer(full, gl.COLOR_ATTACHMENT0, COLOUR, samples), layer(full, gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24, samples)];
    targets = { full, flat, layers, wet: null };
    return true;
  }
  /* Where drops are added up. It takes memory, so it comes with the first of them. */
  function puddle() { const field = colour(width, height, gl.RGBA16F); targets.layers.push(layer(field.f, gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24, 0)); return field; }

  /* ---- Camera ---- */
  const camera = {};
  function aim({ azimuth, elevation, distance, at, slide }) {
    const a = azimuth * Math.PI / 180, e = elevation * Math.PI / 180, t = 1 / Math.tan(FIELD_OF_VIEW * Math.PI / 360);
    const eye = [at[0] - Math.cos(e) * Math.cos(a) * distance, at[1] - Math.cos(e) * Math.sin(a) * distance, at[2] - Math.sin(e) * distance];
    const { x, y, z, m } = look(eye, at), near = distance * .35, far = distance * 2.2;
    // `slide` moves the subject within the frame without turning the camera.
    const lens = [t * height / width, 0, 0, 0, 0, t, 0, 0, -slide[0], -slide[1], (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
    Object.assign(camera, {
      eye, slide, right: x, view: multiply(new Float32Array(lens), m), turn: new Float32Array([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]),
      pixel: t * height / 2, metres: 2 * distance / t, distance, spread: [width / height / t, 1 / t],
    });
  }
  /* Where a point lands on the canvas, from 0 to 1. */
  function project(p) {
    const m = camera.view, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [apply(m, p)[0] / w * .5 + .5, .5 - apply(m, p)[1] / w * .5];
  }

  /* ---- Poses ---- */
  let base = wrist;
  const solids = LIMBS.map(limb => [0, 0, 0, 0, 0, 0, limb[4]]);
  function poseRobot({ joints, arm: sag, at }) {
    base = at || multiply(shift(...sag), wrist);
    bodies.forEach(b => {
      b.world = multiply(b.up < 0 ? base : bodies[b.up].world, b.local);
      if (b.j >= 0) b.world = multiply(b.world, turn('z', b.s * joints[b.j]));
    });
    links.forEach(l => { l.world = multiply(bodies[l.body].world, l.local); });
    LIMBS.forEach(([a, from, b, to], i) => { solids[i].splice(0, 6, ...apply(bodies[a].world, from), ...apply(bodies[b].world, to)); });
  }
  const skinning = new Float32Array(rest.length * 12), marks = { sight: [0, 0, 0], touch: [0, 0, 0] };
  let mirrored = true, posed = null;
  function posePerson({ p, q, joints, came, elbow: bend, at: placed, arm: along }) {
    const at = placed || multiply(rigid(p, q), palm), pose = bones(joints); posed = { at, pose };
    mirrored = dot(cross(at.subarray(0, 3), at.subarray(4, 7)), at.subarray(8, 11)) < 0;
    // From the wrist to the elbow, which has gone its own way: seen from the palm, that is how far the wrist bends.
    elbow = along || unit([0, 1, 2].map(k => info.human.p[k] + came[k] + forearmAt[k] + bend[k] - at[12 + k]));
    const down = [0, 0, -1], way = [0, 1, 2].map(c => dot(elbow, at.subarray(c * 4, c * 4 + 3))); pose[0] = swing(down, unit(way), .5);
    pose[WRIST] = swing(down, unit(sub(apply(pose[0], down), [0, 0, 1])));            // half as far
    pose.forEach((b, i) => {
      const m = chain(at, b, rest[i]);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) skinning[(i * 3 + r) * 4 + c] = m[c * 4 + r];
    });
    marks.sight = apply(chain(at, pose[6]), [-8, 0, 2]);
    return TIPS.map(([bone, tip]) => apply(multiply(at, pose[bone]), tip));
  }
  /* The 21 landmarks that hand trackers use: the wrist, then four for each finger from its base to its tip, thumb first. */
  const landmarks = () => [[0, 0, 0], ...TIPS.flatMap(([bone, tip]) => [bone - 2, bone - 1, bone].map(b => apply(posed.pose[b], [0, 0, 0])).concat([apply(posed.pose[bone], tip)]))].map(p => apply(posed.at, p));
  /* The robot's fingertips, thumb first. */
  const fingertips = () => [6, 9, 12, 15, 18].map(i => solids[i].slice(3, 6));
  // The callout for touch sits on the outside of the thumb and has to follow it when the hand opens.
  poseRobot({ joints: info.robot.held, arm: [0, 0, 0] });
  const [thumb] = info.robot.contact, onThumb = apply(inverse(bodies[THUMB_TIP].world), [thumb[0] + .0086, thumb[1], thumb[2] + .002]);

  /* ---- One frame. `day` goes from 0 to 1 with the page's light theme ---- */
  let day = 0;
  function draw(s) {
    day = s.day || 0;
    aim(s.view); poseRobot(s.robot);
    const tips = posePerson(s.hand), cupAt = s.cup ? rigid(s.cup.p, s.cup.q) : null, touch = info.robot.contact.map(c => c.map((v, i) => v + s.robot.arm[i]));
    marks.touch = apply(bodies[THUMB_TIP].world, onThumb);
    castShadows(cupAt, s);
    drawSolids(s, { cupAt, touch, tips });
    if (s.hand.show > .002) drawPerson(s, tips, cupAt);
    // Everything above shares one pass. Only drops need to know afterwards how far away things are.
    const drops = s.cup && s.water.count + wet.count > 0; if (drops) targets.wet ||= puddle();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.full); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.flat.f);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    if (drops) { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.wet.f); gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST); }
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    if (drops) drawDrops(s.water, cupAt);
    develop(s);
  }

  function castShadows(cupAt, s) {
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    for (const { n, target } of shadows) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, n, n); gl.clear(gl.DEPTH_BUFFER_BIT);
      let p = use.depth(); gl.uniformMatrix4fv(p.uView, false, sun);
      for (const [mesh, m] of [...(s.robot.away ? [] : [...links.map(l => [l, l.world]), [arm, base]]), ...(cupAt ? [[cup, cupAt]] : []), ...things.filter(t => t.world).map(t => [t, t.world])]) { gl.uniformMatrix4fv(p.uModel, false, m); paint(mesh); }
      if (s.hand.show > .5) { p = use.depthSkin(); gl.uniformMatrix4fv(p.uView, false, sun); gl.uniform4fv(p.uBone, skinning); paint(skin); }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  function studio(p, model) {
    gl.uniform1i(p.uShadow, 0); gl.uniform1i(p.uDepth, 1); gl.uniform1i(p.uSoft, 2); gl.uniform3fv(p.uEye, camera.eye);
    gl.uniformMatrix4fv(p.uSun, false, sun); gl.uniformMatrix4fv(p.uView, false, camera.view); gl.uniformMatrix4fv(p.uModel, false, model); gl.uniformMatrix3fv(p.uTurn, false, camera.turn); gl.uniform1f(p.uDay, day);
  }
  function drawSolids(s, { cupAt, touch, tips }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.full); gl.viewport(0, 0, width, height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    [[shadows[0], compare], [shadows[0], plain], [shadows[1], compare]].forEach(([shadow, how], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, shadow.map); gl.bindSampler(unit, how);
    });
    let p = use.robot(); studio(p, base); gl.uniform1f(p.uOpen, s.robot.open); gl.vertexAttrib2f(3, .92, .92);
    if (!s.robot.away) {
      gl.uniform2fv(p.uFade, s.robot.fade || FADE); paint(arm); gl.uniform2fv(p.uFade, NEVER);
      for (const l of links) { gl.uniformMatrix4fv(p.uModel, false, l.world); paint(l); }
    }
    gl.uniform2fv(p.uFade, NEVER); for (const t of things) if (t.world) { gl.uniformMatrix4fv(p.uModel, false, t.world); paint(t); }
    if (!cupAt) return;

    p = use.cup(); studio(p, cupAt); gl.uniform2f(p.uCup, info.cup.rt, info.cup.h);
    gl.uniform4fv(p.uNear, four([...touch.map(t => [...t, 1 - s.robot.open]), ...tips.map(t => [...t, s.hand.show])])); paint(cup);

    p = use.water(); studio(p, cupAt); gl.uniform4fv(p.uCup, inner); gl.uniform4f(p.uStir, s.water.stir, s.time % 60, s.water.struck, s.water.R); refresh(pool.at, s.water.shape()); paint(pool);

  }

  /* Drops run together like water does: each adds a soft bump to a field, and the water is where the field is high enough. */
  function drawDrops(water, cupAt) {
    falling.set(water.look(cupAt).subarray(0, water.count * 7)); const n = wet.write(falling, water.count, camera.eye), seen = falling.subarray(0, n * 7);
    // Only the part of the picture that has any.
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (let i = 0; i < n * 7; i += 7) { const [x, y] = project(seen.subarray(i, i + 3)); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const room = .05 * height, left = Math.max(0, Math.floor(x0 * width - room)), low = Math.max(0, Math.floor((1 - y1) * height - room));
    const w = Math.min(width, x1 * width + room) - left, h = Math.min(height, (1 - y0) * height + room) - low;
    if (w <= 0 || h <= 0) return;

    gl.enable(gl.SCISSOR_TEST); gl.scissor(left, low, Math.ceil(w), Math.ceil(h));
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.wet.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    let p = use.drop(); gl.uniformMatrix4fv(p.uView, false, camera.view); gl.uniform3fv(p.uEye, camera.eye); gl.uniform3f(p.uSize, width / 2, height / 2, camera.pixel);
    refresh(rain.at, seen); gl.bindVertexArray(rain.vao); gl.drawArrays(gl.POINTS, 0, n);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.flat.f); gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    p = use.splash(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, targets.wet.t); gl.uniform1i(p.uField, 3);
    gl.uniform3fv(p.uEye, camera.eye); gl.uniformMatrix3fv(p.uTurn, false, camera.turn); gl.uniform4f(p.uLens, ...camera.spread, ...camera.slide); gl.uniform1f(p.uFar, camera.distance); gl.uniform1f(p.uDay, day);
    gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
  }

  /* The hand fades in and out as a whole: its depth goes first, then only what is nearest is painted. */
  function drawPerson(s, tips, cupAt) {
    const p = use.skin(); studio(p, base); gl.uniform4fv(p.uBone, skinning); gl.uniform1f(p.uShow, s.hand.show); gl.uniform4fv(p.uTips, four(tips.map(t => [...t, 1]))); gl.uniform3f(p.uNear, cupAt?.[12] || 0, cupAt?.[13] || 0, cupAt ? 1 : 0);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, lines); gl.uniform1i(p.uLines, 3);
    // A mirrored palm turns its triangles over.
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.CULL_FACE); gl.frontFace(mirrored ? gl.CW : gl.CCW);
    gl.colorMask(false, false, false, false); paint(skin); gl.colorMask(true, true, true, true); gl.depthMask(false); paint(skin);
    gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.frontFace(gl.CCW); gl.disable(gl.BLEND);
  }

  /* From the picture as it is kept to the screen. */
  function develop(s) {
    gl.disable(gl.DEPTH_TEST); [0, 1, 2].forEach(i => gl.bindSampler(i, null)); gl.bindVertexArray(null);
    const p = use.final(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, targets.flat.t); gl.uniform1i(p.uMap, 0);
    gl.uniform2f(p.uSize, width, height); gl.uniform1f(p.uTime, s.still ? 0 : s.time); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Some browsers finish a program only when it draws for the first time. Those for the drops do so now, on a tiny picture, and not in the middle of a spill.
  if (served) {
    resize(8, 8); targets.wet = puddle(); aim({ azimuth: 68, elevation: -14, distance: 1, at: [0, 0, .08], slide: [0, 0] });
    drawDrops({ count: 1, look: () => new Float32Array([0, 0, .08, .02, 0, 0, 0]) }, rigid([0, 0, 0], [1, 0, 0, 0]));
  }

  /* Where the water has hit the robot, and what becomes of it there. */
  const soak = (dt, water) => { wet.update(dt, water.hits.map(([limb, ...rest]) => [LIMBS[limb][0], ...rest]), water.drip); };
  return { info, camera, marks, solids, wet, soak, gl, resize, draw, project, add, landmarks, fingertips };
}
