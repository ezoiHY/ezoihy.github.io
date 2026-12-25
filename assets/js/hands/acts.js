/* What the hands on the Research page do. A camera and a wristband read a person's hand. What they find runs across to a
 * robot's hand, and once it has arrived the robot makes the same gesture. Nothing here draws or touches the page, so all of
 * it can run in a test. Every part follows a goal from wherever it is, so the visitor can change their mind at any moment.
 * Places are given the way the visitor sees them: to the right, up and away, in metres. Angles are in degrees unless they
 * belong to a joint. */
import { bones } from '../handover/shapes.js';
import { apply, chain, clamp, cross, frame, length, shift, sub, turn, unit } from '../handover/space.js';
import { PERSONS, ROBOTS, bendPerson, bendRobot } from './poses.js';
import { TRAVEL, createSignals } from './signals.js';

const RAD = Math.PI / 180, FRONT = 68 * RAD, RIGHT = [Math.sin(FRONT), -Math.cos(FRONT)], AWAY = [Math.cos(FRONT), Math.sin(FRONT)], LENS = 2 * Math.tan(11 * RAD);
export const place = ([x, z, d = 0]) => [RIGHT[0] * x + AWAY[0] * d, RIGHT[1] * x + AWAY[1] * d, z];

/* `look`: azimuth, elevation, and the point in the middle. `size`: how much has to fit, across and upwards.
 * `person` and `robot`: where the wrist is, how the palm is turned about the arm, and how far the hand leans.
 * `plays`: the gestures the person goes through. */
export const SCENE = { look: [68, -5, 0, .048, 0], size: [.47, .275], person: [-.14, -.03, -.02, 242, 3], robot: [.14, -.034, .03, 256, -3], plays: ['two', 'pinch', 'one', 'fist', 'open'] };
const HOLD = 2.6, FIRST = 1.1, WORN = -.039, BELOW = -.25;            // seconds a gesture stays, and how soon the first one changes; the band behind the bones of the wrist and out of sight
/* How the wrist turns with a gesture: back, sideways and about the arm, in radians. The hand of a person never moves its fingers alone. */
const TURNS = { two: [.02, .07, -.09], pinch: [.06, -.08, .11], one: [-.05, .08, -.05], fist: [0, -.05, .12], open: [.03, .03, -.11] };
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
const closed = q => [clamp((q[0] + q[3] + q[4] - .24) / 1.6), ...[5, 9, 13, 17].map(k => clamp((q[k] + q[k + 2] - .1) / 3.22))];

/* `sensors` says which of the two are on at the start. */
export function createHands(sensors = { camera: true, band: true }) {
  const { plays, size } = SCENE, signals = createSignals(), nobody = [0, 0, 0, 0, 0], still = [0, 0, 0], person = spring(PERSONS.open, 11.5), robot = spring(ROBOTS.open, 13), wrist = spring(still, 7), lead = spring(still, 13);
  // The camera comes from above and the band from below, each along the way it leaves again.
  const band = spring([sensors.band ? WORN : BELOW], 6.2), raised = spring([sensors.camera ? 0 : ABOVE], 6.2), aim = spring(still, 5); let aimed = false;
  let turnAt = Infinity, at = 0, flow = 0; const sent = [];           // `sent` is on its way to the robot, the oldest first
  const hands = { clock: 0, cue: 'open', sensors, bends: [...nobody], touched: 0, reached: [...nobody], shown: { camera: +sensors.camera, band: +sensors.band }, signals, person: null, robot: null, band: null, plays, size };

  /* The wrist also moves a little by itself, and leans back as the hand closes, the way wrists do. */
  function drift(t, bends) {
    const [back, side, about] = TURNS[hands.cue], shut = bends.reduce((a, b) => a + b) / 5;
    return [back + .07 * Math.sin(t * .83) - .12 * shut, side + .07 * Math.sin(t * .57 + 1) + .04 * shut, about + .05 * Math.sin(t * 1.1 + 2)];
  }

  function update(dt, running) {
    if (running) hands.clock += dt; const t = hands.clock, led = hands.touched > 0; hands.touched = Math.max(0, hands.touched - dt);
    // Gestures follow one another until somebody points at a finger.
    if (led) { hands.cue = 'open'; turnAt = t + .3; at = -1; } else if (running && t > turnAt) { at = (at + 1) % plays.length; hands.cue = plays[at]; turnAt = t + HOLD; }
    for (const name of ['camera', 'band']) hands.shown[name] = toward(hands.shown[name], +hands.sensors[name], dt, 7);

    const bends = led ? hands.bends : nobody, goal = bendPerson(Float32Array.from(PERSONS[hands.cue]), bends); person.step(goal, dt); hands.reached = closed(person.x);
    const [x, z, d, yaw, lean] = SCENE.person; wrist.step(drift(t, hands.reached), dt); if (dt) signals.update(dt, hands.reached, wrist.v);
    const root = chain(shift(...place([x, z, d])), turn('z', (yaw + 1.6 * Math.sin(t * .5)) * RAD), turn('x', lean * RAD)), hand = bent(root, wrist.x);
    // A left hand, like the robot's, so both show the same side.
    const m = Float32Array.from(hand); for (let i = 0; i < 12; i++) m[i] *= i >= 4 && i < 8 ? -.001 : .001;
    const joints = Float32Array.from(person.x); joints.forEach((_, i) => { joints[i] += Math.sin(t * .9 + i * 1.7) * .010; });
    hands.person = { at: m, arm: [-root[8], -root[9], -root[10]], joints, show: 1 };

    // The robot knows what a sensor saw a moment ago, and nothing else. Without any it lets its fingers rest.
    flow += dt; if (dt) sent.push({ at: flow, cue: hands.cue, bends: [...bends], turned: [...wrist.x], read: hands.sensors.camera || hands.sensors.band }); while (sent.length > 1 && sent[1].at <= flow - TRAVEL) sent.shift();
    if (sent.length) { const { cue, bends: heard, turned, read } = sent[0]; robot.step(read ? bendRobot(Float32Array.from(ROBOTS[cue]), heard) : ROBOTS.rest, dt); lead.step(read ? turned : still, dt); }
    const [rx, rz, rd, ryaw, rlean] = SCENE.robot; hands.robot = { at: bent(chain(shift(...place([rx, rz, rd])), turn('z', ryaw * RAD), turn('x', rlean * RAD)), lead.x.map(v => v * .7)), arm: still, joints: robot.x, open: 1, fade: [.05, .165] };

    band.step([hands.sensors.band ? WORN : BELOW], dt); raised.step([hands.sensors.camera ? 0 : ABOVE], dt); hands.band = band.x[0] > BELOW + .01 ? chain(root, turn('z', wrist.x[2]), shift(0, 0, band.x[0])) : null;   // the forearm turns with the hand, and the band with both
    return hands;
  }
  const bent = (root, [x, y, z]) => chain(root, turn('z', z), turn('x', x), turn('y', y));

  /* From the part of the picture the hands may fill, left, right, top and bottom, to a camera. */
  function view([x0, x1, y0, y1], aspect, lean = [0, 0]) {
    const [azimuth, elevation, x, z, d] = SCENE.look, [wide, tall] = size;
    return { azimuth: azimuth + lean[0] * 2.4, elevation: elevation + lean[1] * 1.4, at: place([x, z, d]), distance: Math.max(tall / (y1 - y0), wide / (aspect * (x1 - x0))) / LENS, slide: [x0 + x1 - 1, 1 - y0 - y1] };
  }
  /* The camera hangs at this part of the picture's width and height, a little behind the hand, and turns after the palm. */
  function camera([u, v], [x0, x1, y0, y1], aspect, dt) {
    if (raised.x[0] > ABOVE - .01) return null;
    const { distance } = view([x0, x1, y0, y1], aspect), metres = distance * LENS * (1 + BEHIND / distance), [, , x, z] = SCENE.look, palm = apply(hands.person.at, apply(bones(hands.person.joints)[8], [0, 0, 0]));
    const at = place([x + (u - (x0 + x1) / 2) * aspect * metres, z - (v - (y0 + y1) / 2) * metres + raised.x[0], BEHIND]); if (aimed) aim.step(palm, dt); else { aim.jump(palm); aimed = true; }
    const ahead = unit(sub([...aim.x], at)), across = unit(cross([0, 0, 1], ahead)), body = frame(across, cross(ahead, across), ahead, at);
    return { body, rod: shift(...apply(body, HANGS)) };
  }
  /* Where each of the person's fingers lies when the hand is open, thumb first, as pairs of points. The pointer is compared with these. */
  function fingers() {
    const m = hands.person.at, pose = bones(PERSONS.open);
    return Object.assign([2, 5, 8, 11, 14].map((k, i) => [apply(chain(m, pose[k]), i ? [0, 0, -6] : [0, 0, 14]), apply(chain(m, pose[k + 2]), [0, 0, 14])]), { wrist: [m[12], m[13], m[14]] });
  }

  // The hand has been moving for a while already, so the lines are full and the robot shows what the person shows.
  const run = seconds => { for (let i = 0; i < seconds * 60; i++) update(1 / 60, true); };
  run(1); hands.cue = plays[0]; run(TRAVEL + .8); turnAt = hands.clock + FIRST;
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
