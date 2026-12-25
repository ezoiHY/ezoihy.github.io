/* Gestures for the hands on the Research page, each for a person's hand and for the robot's.
 * A finger is described by how straight it is. The thumbs, and the finger that meets one in a pinch, were solved
 * beforehand on both skeletons, so that skin rests on skin and nothing runs through anything else. */

/* One finger, straight and folded: knuckle, sideways, middle joint, last joint. `fan` spreads index to little finger. */
const PERSON = { joints: 21, thumb: 0, fingers: [5, 9, 13, 17], up: [.02, 1, .08, .05], down: [1.48, .15, 1.84, 1.08], curl: [1.02, .3, 1.42, .78], fan: [.16, .03, -.06, -.20] };
const ROBOT = { joints: 22, thumb: 0, fingers: [5, 9, 13, 18], up: [0, 1, .06, .04], down: [1.42, .1, 1.62, 1.1], curl: [1.02, .3, 1.38, .8], fan: [-.20, -.05, .07, .22] };

/* Each thumb is given for the person first and then for the robot, and so is a finger that is neither straight nor folded. */
export const GESTURES = {
  open: { fingers: [1, 1, 1, 1], thumb: [[.10, -.02, -.06, .08, .06], [.70, -.04, -.10, 0, .18]] },
  one: { fingers: [.2, 0, 0, 0], thumb: [[.521, -.001, -.681, .445, .747], [1.452, -.17, .852, .027, .966]] },
  two: { fingers: [1, 1.6, 0, 0], thumb: [[.691, .053, -.659, .52, .693], [1.654, -.197, .807, -.195, .924]] },
  fist: { fingers: [0, 0, 0, 0], thumb: [[.384, -.03, -.657, .513, .822], [1.452, -.17, .852, .027, .966]] },
  // The other fingers of a person do not stay straight in a pinch. Each bends a little less than the one before it.
  pinch: { fingers: [[[.853, -.293, .883, .265], [.781, .006, .767, .355]], [[.20, .05, .22, .12], [.12, -.05, .16, .10]], [[.12, -.05, .16, .10], [.08, .07, .12, .08]], [[.05, -.16, .12, .08], [.03, .22, .09, .06]]], thumb: [[.534, .152, -.565, .049, -.042], [1.344, .032, .307, .013, .402]] },
  rest: { fingers: [[[.22, .05, .34, .2], [.24, -.05, .36, .2]], [[.28, .01, .4, .22], [.3, -.01, .42, .22]], [[.34, -.02, .46, .25], [.36, .02, .48, .25]], [[.4, -.07, .5, .27], [.42, .06, .52, .27]]], thumb: [[.12, .02, -.1, .16, .2], [.75, .05, .1, 0, .3]] },
};
/* Where a thumb goes that the pointer bends. */
const FOLDED = [[.345, .234, -.85, .95, 1.15], [1.70, -.12, .62, -.12, .62]];

/* All joint angles of a gesture. The sideways angle is a share of the finger's place in the fan. */
function pose(hand, which, { fingers, thumb }) {
  const q = new Float32Array(hand.joints); q.set(thumb[which], hand.thumb);
  fingers.forEach((f, i) => {
    const side = hand.fan[i];
    if (Array.isArray(f)) q.set(f[which], hand.fingers[i]);
    else if (f) q.set([hand.up[0], side * f, hand.up[2], hand.up[3]], hand.fingers[i]);
    else q.set([hand.down[0], side * hand.down[1], hand.down[2], hand.down[3]], hand.fingers[i]);
  });
  return q;
}
const table = (hand, which) => Object.fromEntries(Object.entries(GESTURES).map(([name, gesture]) => [name, pose(hand, which, gesture)]));
export const PERSONS = table(PERSON, 0), ROBOTS = table(ROBOT, 1);

/* Bends single fingers of a pose, thumb first, each from 0 to 1. This is what the pointer does. */
function bend(hand, q, amounts, thumb) {
  amounts.forEach((k, i) => {
    if (k < .001) return;
    const at = i ? hand.fingers[i - 1] : hand.thumb, to = i ? [hand.curl[0], hand.fan[i - 1] * hand.curl[1], hand.curl[2], hand.curl[3]] : thumb;
    to.forEach((v, j) => { q[at + j] += (v - q[at + j]) * k; });
  });
  return q;
}
export const bendPerson = (q, amounts) => bend(PERSON, q, amounts, FOLDED[0]);
export const bendRobot = (q, amounts) => bend(ROBOT, q, amounts, FOLDED[1]);
