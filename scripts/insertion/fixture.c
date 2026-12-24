// Writes fixture.json: how the C model moves in six attempts, for scripts/check_insertion.mjs to compare the browser's with.
//   cc -O2 -DREAL=double -o fixture fixture.c && ./fixture > fixture.json
// Nothing is learned here. The moves come from a simple rule that slides, tilts and presses, so every kind of contact occurs.
#include "peg.h"
#include <stdio.h>

int main(void) {
  rings();
  const double gaps[3] = {.0005, .00025, .0001};
  // Where the peg starts above the hole, sideways in x and y, and its tilt
  const double starts[6][4] = {{.0021, -.0013, .02, -.013}, {-.0032, .0008, -.031, .008}, {.0009, .0034, .004, .027},
      {-.0016, -.0027, .017, .03}, {.0002, .0001, .001, -.002}, {.0038, .0006, -.022, -.029}};
  printf("[");
  for (int k = 0; k < 6; k++) {
    Peg s;
    standard(&s, gaps[k % 3]);
    for (int i = 0; i < 2; i++) s.th[i] = s.tt[i] = s.goalt[i] = starts[k][2 + i];
    s.p[0] = starts[k][0] + s.L * s.th[1], s.p[1] = starts[k][1] - s.L * s.th[0], s.p[2] = s.L + .004;
    for (int i = 0; i < 3; i++) s.tp[i] = s.goal[i] = s.p[i];
    printf("%s\n{\"gap\":%.6g,\"start\":[%.6g,%.6g,%.6g,%.6g],\"steps\":[", k ? "," : "", gaps[k % 3], starts[k][0], starts[k][1],
        starts[k][2], starts[k][3]);
    for (int t = 0; t < 80; t++) {
      real at[3], move[NACT];
      tip(&s, at);
      // Somebody pushes in the second attempt, and the board slides in the third.
      if (k == 1) s.ext[0] = t >= 12 && t < 20 ? 9 : 0, s.ext[1] = t >= 12 && t < 20 ? -4 : 0;
      if (k == 2) s.hv[0] = t >= 15 && t < 22 ? .03 : 0;
      for (int i = 0; i < 2; i++) move[i] = -(at[i] - s.h[i]) / .003, move[3 + i] = -s.th[i] / .03 + .3 * sin(.9 * t + i);
      move[2] = t < 60 ? -.8 : .9;
      act(&s, move);
      advance(&s);
      if (t % 4 == 3)
        printf("%s[%.10g,%.10g,%.10g,%.10g,%.10g,%.7g,%.7g,%.7g,%.7g,%.7g]", t > 3 ? "," : "", s.p[0], s.p[1], s.p[2], s.th[0],
            s.th[1], s.F[0], s.F[1], s.F[2], s.M[0], s.M[1]);
    }
    printf("]}");
  }
  printf("\n]\n");
  return 0;
}
