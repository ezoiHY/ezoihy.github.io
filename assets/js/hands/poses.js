/* Gestures for the hands on the Research page, each for a person's hand and for the robot's.
 * A finger is described by how straight it is. The thumbs, and the finger that meets one in a pinch, were solved
 * beforehand on both skeletons, so that skin rests on skin and nothing runs through anything else. */

/* One finger, straight and folded: knuckle, sideways, middle joint, last joint. `fan` spreads index to little finger. */
const PERSON = { joints: 21, thumb: 0, fingers: [5, 9, 13, 17], up: [.02, 1, .08, .05], down: [1.32, .15, 1.62, .95], curl: [.98, .3, 1.34, .72], fan: [.16, .03, -.06, -.20] };
const ROBOT = { joints: 22, thumb: 0, fingers: [5, 9, 13, 18], up: [0, 1, .06, .04], down: [1.42, .1, 1.62, 1.1], curl: [1.02, .3, 1.38, .8], fan: [-.20, -.05, .07, .22] };

const OVER_INDEX = [[.74, .159, -.212, .096, .375], [1.452, -.17, .852, .027, .966]];
const ASIDE = [[-.3, .1, 0, -.1, -.05], [.1, .1, -.3, 0, 0]];
/* Each thumb is given for the person first and then for the robot. */
export const GESTURES = {
  five: { fingers: [1, 1, 1, 1], thumb: [[-.18, -.18, 0, .02, .02], [.2, -.12, -.25, 0, .04]] },
  open: { fingers: [1, 1, 1, 1], thumb: [[.14, 0, -.06, .10, .14], [.70, -.04, -.10, 0, .18]] },   // as five, with the thumb closer: two hands side by side have room
  one: { fingers: [.2, 0, 0, 0], thumb: OVER_INDEX },
  two: { fingers: [1, 1.6, 0, 0], thumb: [[.9, .192, -.215, .173, .463], [1.654, -.197, .807, -.195, .924]] },
  three: { fingers: [1, 1, 1, 0], thumb: [[.9, .205, -.221, .577, .717], [1.868, -.253, .655, -.311, .842]] },
  four: { fingers: [1, 1, 1, 1], thumb: [[.82, .2, -.22, .42, .5], [1.70, -.12, .62, -.12, .62]] },
  fist: { fingers: [0, 0, 0, 0], thumb: OVER_INDEX },
  pinch: { fingers: [[[1.151, .189, .703, .16], [.781, .006, .767, .355]], 1, 1, 1], thumb: [[.436, .144, -.139, .21, .291], [1.344, .032, .307, .013, .402]] },
  thumb: { fingers: [0, 0, 0, 0], thumb: ASIDE },
  horns: { fingers: [1, 0, 0, 1], thumb: OVER_INDEX },
  call: { fingers: [0, 0, 0, 1], thumb: [[-.3, -.3, 0, 0, 0], [.1, -.2, -.3, 0, 0]] },
  rest: { fingers: [[[.22, .05, .34, .2], [.24, -.05, .36, .2]], [[.28, .01, .4, .22], [.3, -.01, .42, .22]], [[.34, -.02, .46, .25], [.36, .02, .48, .25]], [[.4, -.07, .5, .27], [.42, .06, .52, .27]]], thumb: [[.12, .02, -.1, .16, .2], [.75, .05, .1, 0, .3]] },
};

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
export const bendPerson = (q, amounts) => bend(PERSON, q, amounts, GESTURES.four.thumb[0]);
export const bendRobot = (q, amounts) => bend(ROBOT, q, amounts, GESTURES.four.thumb[1]);
