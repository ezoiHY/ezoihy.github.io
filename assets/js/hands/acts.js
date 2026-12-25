/* What the hands on the Research page do. In `follow` a robot's hand copies a person's. In `sense` a camera and a
 * wristband read the same hand together. Nothing here draws or touches the page, so all of it can run in a test. Every part
 * follows a goal from wherever it is, so the visitor can change their mind at any moment. Places are given the way the
 * visitor sees them: to the right, up and away, in metres. Angles are in degrees unless they belong to a joint. */
import { bones } from '../handover/shapes.js';
import { apply, chain, clamp, cross, frame, length, shift, sub, turn, unit } from '../handover/space.js';
import { PERSONS, ROBOTS, bendPerson, bendRobot } from './poses.js';
import { createSignals } from './signals.js';

const RAD = Math.PI / 180, FRONT = 68 * RAD, RIGHT = [Math.sin(FRONT), -Math.cos(FRONT)], AWAY = [Math.cos(FRONT), Math.sin(FRONT)], LENS = 2 * Math.tan(11 * RAD);
export const place = ([x, z, d = 0]) => [RIGHT[0] * x + AWAY[0] * d, RIGHT[1] * x + AWAY[1] * d, z];

/* `look`: azimuth, elevation, and the point in the middle. `size`: how much has to fit, across and upwards.
 * `person` and `robot`: where the wrist is, how the palm is turned about the arm, and how far the hand leans.
 * `plays`: the gestures it goes through by itself. */
export const SCENES = {
  follow: { look: [68, -5, -.006, .062, 0], size: [.372, .262], person: [-.083, -.034, -.02, 242, 3], robot: [.083, -.038, .03, 256, -3], plays: ['two', 'pinch', 'one', 'fist', 'open'] },
  sense: { look: [68, -5, 0, .048, 0], size: [.21, .285], person: [0, -.022, 0, 244, 2], plays: ['open', 'two', 'fist', 'one', 'pinch'] },
};
const HOLD = 1.7, FIRST = .9, WORN = -.027, BELOW = -.25;             // seconds a gesture stays, and how soon the first one changes; the band on the wrist and out of sight
const BEHIND = .13, ABOVE = .22, HANGS = [0, .0215, -.0205];          // the camera is this far behind the hand; how far it goes up when it is not needed; where its rod holds it

/* Follows a goal without overshoot, at whatever speed it already has. This is the exact solution, so any step is fine. */
function spring(from, rate) {
  const x = Float64Array.from(from), v = new Float64Array(x.length);
  return {
    x, v, jump(goal) { x.set(goal); v.fill(0); },
    step(goal, dt, r = rate) { const fade = Math.exp(-r * dt); for (let i = 0; i < x.length; i++) { const y = x[i] - goal[i], j = (v[i] + y * r) * dt; x[i] = goal[i] + (y + j) * fade; v[i] = (v[i] - j * r) * fade; } },
  };
}
const toward = (from, to, dt, rate) => from + (to - from) * (1 - Math.exp(-dt * rate));
/* How far each finger of the person is closed, thumb first. */
const closed = q => [clamp((q[0] + q[3] + q[4] + .3) / 1.9), ...[5, 9, 13, 17].map(k => clamp((q[k] + q[k + 2] - .1) / 2.84))];

export function createHands(info, kind) {
  const scene = SCENES[kind], signals = createSignals(), nobody = [0, 0, 0, 0, 0], sensing = kind === 'sense';
  const first = scene.plays[0], person = spring(PERSONS[first], 11.5), robot = spring(ROBOTS[first], 13), heard = Float64Array.from(ROBOTS[first]), wrist = spring([0, 0, 0], 7);
  // The camera comes from above and the band from below, each along the way it leaves again.
  const band = spring([WORN], 6.2), raised = spring([0], 6.2), aim = spring([0, 0, 0], 5); let aimed = false;
  let turnAt = FIRST, at = 0;
  const hands = {
    kind, clock: 0, cue: first, chosen: null, sensors: { camera: sensing, band: sensing }, bends: [...nobody], touched: 0, reached: [...nobody], shown: { camera: +sensing, band: +sensing }, signals,
    person: null, robot: null, band: null, plays: scene.plays, size: scene.size,
  };

  /* The band has been listening for a while already, so its lines are never empty. */
  function remember() {
    const joints = spring(PERSONS.open, 11.5), turned = spring([0, 0, 0], 7), steps = 330, each = 112;
    for (let i = 0; i < steps; i++) { joints.step(PERSONS[scene.plays[Math.floor(i / each) % scene.plays.length]], 1 / 60); const bends = closed(joints.x); turned.step(drift(hands.clock + (i - steps) / 60, bends), 1 / 60); signals.update(1 / 60, bends, turned.v); }
    signals.full = true; signals.pause();
  }
  /* The wrist moves a little by itself, and leans back as the hand closes, the way wrists do. */
  function drift(t, bends) {
    const more = hands.shown.band, shut = more * bends.reduce((a, b) => a + b) / 5;
    return [(.05 + .10 * more) * Math.sin(t * .83) - .16 * shut, (.03 + .13 * more) * Math.sin(t * .57 + 1) + .05 * shut, .05 * more * Math.sin(t * 1.1 + 2)];
  }

  function update(dt, running) {
    if (running) hands.clock += dt; const t = hands.clock, led = hands.touched > 0; hands.touched = Math.max(0, hands.touched - dt);
    // Gestures follow one another until somebody chooses one or points at a finger.
    if (led) { hands.cue = 'open'; turnAt = t + .3; at = -1; } else if (hands.chosen) hands.cue = hands.chosen; else if (running && t > turnAt) { at = (at + 1) % scene.plays.length; hands.cue = scene.plays[at]; turnAt = t + HOLD; }
    for (const name of ['camera', 'band']) hands.shown[name] = toward(hands.shown[name], +hands.sensors[name], dt, 7);

    const bends = led ? hands.bends : nobody; person.step(bendPerson(Float32Array.from(PERSONS[hands.cue]), bends), dt); hands.reached = closed(person.x);
    const [x, z, d, yaw, lean] = scene.person; wrist.step(drift(t, hands.reached), dt);
    const root = chain(shift(...place([x, z, d])), turn('z', (yaw + 1.6 * Math.sin(t * .5)) * RAD), turn('x', lean * RAD)), hand = chain(root, turn('z', wrist.x[2]), turn('x', wrist.x[0]), turn('y', wrist.x[1]));
    // A left hand, like the robot's, so both show the same side.
    const m = Float32Array.from(hand); for (let i = 0; i < 12; i++) m[i] *= i >= 4 && i < 8 ? -.001 : .001;
    const joints = Float32Array.from(person.x); joints.forEach((_, i) => { joints[i] += Math.sin(t * .9 + i * 1.7) * .010; });
    hands.person = { at: m, arm: [-root[8], -root[9], -root[10]], joints, show: 1 };

    if (scene.robot) {
      // It reads the person's pose and follows a moment later.
      const goal = bendRobot(Float32Array.from(ROBOTS[hands.cue]), bends), k = 1 - Math.exp(-dt / .085); goal.forEach((v, j) => { heard[j] += (v - heard[j]) * k; }); robot.step(heard, dt);
      const [rx, rz, rd, ryaw, rlean] = scene.robot; hands.robot = { at: chain(shift(...place([rx, rz, rd])), turn('z', (ryaw + 1.2 * Math.sin(t * .7 + 1)) * RAD), turn('x', rlean * RAD)), arm: [0, 0, 0], joints: robot.x, open: 1 };
    } else hands.robot = { away: true, joints: info.robot.held, arm: [0, 0, 0], open: 1 };

    if (sensing) {
      band.step([hands.sensors.band ? WORN : BELOW], dt); raised.step([hands.sensors.camera ? 0 : ABOVE], dt); hands.band = band.x[0] > BELOW + .01 ? chain(root, shift(0, 0, band.x[0])) : null;
      if (hands.shown.band > .01) { if (!signals.full) remember(); if (dt) signals.update(dt, hands.reached, wrist.v); }
    }
    return hands;
  }

  /* From the part of the picture the hands may fill, left, right, top and bottom, to a camera. */
  function view([x0, x1, y0, y1], aspect, lean = [0, 0]) {
    const [azimuth, elevation, x, z, d] = scene.look, [wide, tall] = scene.size;
    return { azimuth: azimuth + lean[0] * 2.4, elevation: elevation + lean[1] * 1.4, at: place([x, z, d]), distance: Math.max(tall / (y1 - y0), wide / (aspect * (x1 - x0))) / LENS, slide: [x0 + x1 - 1, 1 - y0 - y1] };
  }
  /* The camera hangs at this part of the picture's width and height, a little behind the hand, and turns after the palm. */
  function camera([u, v], [x0, x1, y0, y1], aspect, dt) {
    if (raised.x[0] > ABOVE - .01) return null;
    const { distance } = view([x0, x1, y0, y1], aspect), metres = distance * LENS * (1 + BEHIND / distance), [, , x, z] = scene.look, palm = apply(hands.person.at, apply(bones(hands.person.joints)[8], [0, 0, 0]));
    const at = place([x + (u - (x0 + x1) / 2) * aspect * metres, z - (v - (y0 + y1) / 2) * metres + raised.x[0], BEHIND]); if (aimed) aim.step(palm, dt); else { aim.jump(palm); aimed = true; }
    const ahead = unit(sub([...aim.x], at)), across = unit(cross([0, 0, 1], ahead)), body = frame(across, cross(ahead, across), ahead, at);
    return { body, rod: shift(...apply(body, HANGS)) };
  }
  /* Where each finger lies when the hand is open, thumb first, as pairs of points. The pointer is compared with these. */
  function fingers(which) {
    const m = which === 'robot' ? robotRoot() : hands.person.at, pose = bones(PERSONS.open);
    return Object.assign([2, 5, 8, 11, 14].map((k, i) => [apply(chain(m, pose[k]), i ? [0, 0, -6] : [0, 0, 14]), apply(chain(m, pose[k + 2]), [0, 0, 14])]), { wrist: [m[12], m[13], m[14]] });
  }
  function robotRoot() { const m = Float32Array.from(hands.robot.at); for (let i = 0; i < 12; i++) m[i] *= i >= 4 && i < 8 ? -.001 : .001; return m; }
  update(0, false);
  return Object.assign(hands, { update, view, camera, fingers });
}

/* What the 21 landmarks say about the pose. A finger is straight when its tip is much further from the wrist than its middle joint. */
const COUNT = ['No finger', 'One finger', 'Two fingers', 'Three fingers', 'Four fingers', 'Open hand'];
export function recognise(points) {
  const far = (a, b) => length(sub(points[a], points[b])), straight = [5, 9, 13, 17].map(k => far(k + 3, 0) > far(k + 1, 0) * 1.16);
  const thumb = far(4, 17) > far(3, 17) * 1.08 && far(4, 5) > .045, n = straight.filter(Boolean).length + (thumb ? 1 : 0);
  if (far(4, 8) < .024 && straight.slice(1).every(Boolean)) return 'Pinch';
  if (!n) return 'Fist';
  return n === 1 && straight[0] ? 'Pointing' : COUNT[n];
}
