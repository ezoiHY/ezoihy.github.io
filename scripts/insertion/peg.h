// A round peg held by a compliant arm, and one hole in a board. SI units, z up, h = middle of the hole's rim.
// The browser runs the same model: assets/js/insertion/physics.js. Compile with -DREAL=double for the comparison.
#include <math.h>
#include <stdint.h>
#include <string.h>
#ifndef REAL
#define REAL float
#endif
typedef REAL real;
enum { RING = 16, SUB = 100, NOBS = 19, NACT = 5 };
#define DT ((real)0.0005)
static real CS[RING], SN[RING];
static void rings(void) {
  for (int i = 0; i < RING; i++) {
    CS[i] = (real)cos(2 * M_PI * i / RING);
    SN[i] = (real)sin(2 * M_PI * i / RING);
  }
}

typedef struct {
  real r, pc, L;                        // peg: radius, chamfer, distance from the grasp to the tip
  real R, hc, H, mu;                    // hole: radius, chamfer, depth; friction
  real m, I, K, D, Kr, Dr;              // the arm as felt at the grasp: mass, inertia, stiffness, damping
  real p[3], v[3], th[2], w[2];         // grasp point and tilt, with their speeds
  real h[3], hv[3];                     // the hole, which may move
  real goal[3], goalt[2], tp[3], tt[2]; // commanded pose, and the smoothed one the arm is pulled to
  real ext[3];                          // someone pushing
  real F[3], M[2];                      // mean contact force and moment about the tip over the last control step
} Peg;

static const real KN = 3e5, BN = 60, VS = 0.002, SOFT = 2e-5, HALF = 0.70710678118654752;

static inline void turn(real a, real b, real R[9]) {
  real t = a * a + b * b, s = 1 - t / 6 + t * t / 120, c = (real)0.5 - t / 24 + t * t / 720;
  R[0] = 1 - c * b * b;
  R[1] = c * a * b;
  R[2] = s * b;
  R[3] = R[1];
  R[4] = 1 - c * a * a;
  R[5] = -s * a;
  R[6] = -s * b;
  R[7] = s * a;
  R[8] = 1 - c * t;
}

// Force on the peg and moment about the grasp point.
static void contact(const Peg *s, const real *R, real F[3], real T[2]) {
  real fx = 0, fy = 0, fz = 0, tx = 0, ty = 0;
  const real a = s->p[0] - s->h[0], b = s->p[1] - s->h[1], c = s->p[2] - s->h[2], vx = s->v[0] - s->hv[0], vy = s->v[1] - s->hv[1],
             vz = s->v[2] - s->hv[2], w0 = s->w[0], w1 = s->w[1];
  // The two edges of the peg's tip against the board
  for (int e = 0; e < 2; e++) {
    const real rad = e ? s->r : s->r - s->pc, z0 = e ? s->pc - s->L : -s->L;
    for (int i = 0; i < RING; i++) {
      const real lx = rad * CS[i], ly = rad * SN[i];
      const real qx = R[0] * lx + R[1] * ly + R[2] * z0, qy = R[3] * lx + R[4] * ly + R[5] * z0,
                 qz = R[6] * lx + R[7] * ly + R[8] * z0;
      const real x = a + qx, y = b + qy, z = c + qz, rho = (real)sqrt(x * x + y * y + (real)1e-18);
      const real s2 = s->R - rho, s3 = (s->R + s->hc - rho + z) * HALF;
      const real sm = z > s2 ? (z > s3 ? z : s3) : (s2 > s3 ? s2 : s3);
      const int top = sm == z, side = !top && sm == s2, deep = z < -s->H;
      real depth = -sm, nr = top ? 0 : side ? -1 : -HALF, nz = top ? 1 : side ? 0 : HALF;
      if (deep && depth <= 0) {
        depth = -s->H - z;
        nr = 0;
        nz = 1;
      }
      depth = depth > 0 ? depth : 0;
      const real nx = nr * x / rho, ny = nr * y / rho;
      const real ux = vx + w1 * qz, uy = vy - w0 * qz, uz = vz + w0 * qy - w1 * qx, un = ux * nx + uy * ny + uz * nz;
      const real d = depth / SOFT, damp = BN * (d < 1 ? d : 1);
      real fn = KN * depth - damp * un;
      fn = fn > 0 ? fn : 0;
      const real sx = ux - un * nx, sy = uy - un * ny, sz = uz - un * nz,
                 g = s->mu * fn / ((real)sqrt(sx * sx + sy * sy + sz * sz) + VS);
      const real Fx = fn * nx - g * sx, Fy = fn * ny - g * sy, Fz = fn * nz - g * sz;
      fx += Fx;
      fy += Fy;
      fz += Fz;
      tx += qy * Fz - qz * Fy;
      ty += qz * Fx - qx * Fz;
    }
  }
  // The two edges of the hole against the side and the tip of the peg
  for (int e = 0; e < 2; e++) {
    const real rad = e ? s->R : s->R + s->hc, z0 = e ? -s->hc : 0;
    for (int i = 0; i < RING; i++) {
      const real qx = rad * CS[i] - a, qy = rad * SN[i] - b, qz = z0 - c;
      const real x = R[0] * qx + R[3] * qy + R[6] * qz, y = R[1] * qx + R[4] * qy + R[7] * qz,
                 z = R[2] * qx + R[5] * qy + R[8] * qz + s->L, rho = (real)sqrt(x * x + y * y + (real)1e-18);
      const real s1 = rho - s->r, s2 = -z, s3 = (rho - z - s->r + s->pc) * HALF;
      const real sm = s1 > s2 ? (s1 > s3 ? s1 : s3) : (s2 > s3 ? s2 : s3);
      const int side = sm == s1, tip = !side && sm == s2;
      const real depth = sm < 0 ? -sm : 0, nr = side ? -1 : tip ? 0 : -HALF, nl = side ? 0 : tip ? 1 : HALF;
      const real ax = nr * x / rho, ay = nr * y / rho;
      const real nx = R[0] * ax + R[1] * ay + R[2] * nl, ny = R[3] * ax + R[4] * ay + R[5] * nl,
                 nz = R[6] * ax + R[7] * ay + R[8] * nl;
      const real ux = vx + w1 * qz, uy = vy - w0 * qz, uz = vz + w0 * qy - w1 * qx, un = ux * nx + uy * ny + uz * nz;
      const real d = depth / SOFT, damp = BN * (d < 1 ? d : 1);
      real fn = KN * depth - damp * un;
      fn = fn > 0 ? fn : 0;
      const real sx = ux - un * nx, sy = uy - un * ny, sz = uz - un * nz,
                 g = s->mu * fn / ((real)sqrt(sx * sx + sy * sy + sz * sz) + VS);
      const real Fx = fn * nx - g * sx, Fy = fn * ny - g * sy, Fz = fn * nz - g * sz;
      fx += Fx;
      fy += Fy;
      fz += Fz;
      tx += qy * Fz - qz * Fy;
      ty += qz * Fx - qx * Fz;
    }
  }
  F[0] = fx;
  F[1] = fy;
  F[2] = fz;
  T[0] = tx;
  T[1] = ty;
}

// One control step: 50 ms.
static void advance(Peg *s) {
  real sF[3] = {0}, sM[2] = {0};
  const real keep = (real)0.025;
  for (int k = 0; k < SUB; k++) {
    real R[9], F[3] = {0}, T[2] = {0};
    turn(s->th[0], s->th[1], R);
    // The lowest point of the tip is at most r * tilt below its middle.
    if (s->p[2] - s->L * R[8] - s->h[2] < (real)0.002) contact(s, R, F, T);
    for (int i = 0; i < 3; i++) {
      s->tp[i] += (s->goal[i] - s->tp[i]) * keep;
      s->v[i] += DT / s->m * (s->K * (s->tp[i] - s->p[i]) - s->D * s->v[i] + F[i] + s->ext[i]);
      s->p[i] += DT * s->v[i];
      s->h[i] += DT * s->hv[i];
      sF[i] += F[i];
    }
    // The tip hangs at t = R (0, 0, -L); its moment is T - t x F.
    const real ax = -s->L * R[2], ay = -s->L * R[5], az = -s->L * R[8];
    sM[0] += T[0] - (ay * F[2] - az * F[1]);
    sM[1] += T[1] - (az * F[0] - ax * F[2]);
    for (int i = 0; i < 2; i++) {
      s->tt[i] += (s->goalt[i] - s->tt[i]) * keep;
      s->w[i] += DT / s->I * (s->Kr * (s->tt[i] - s->th[i]) - s->Dr * s->w[i] + T[i]);
      s->th[i] += DT * s->w[i];
    }
  }
  for (int i = 0; i < 3; i++) s->F[i] = sF[i] / SUB;
  s->M[0] = sM[0] / SUB;
  s->M[1] = sM[1] / SUB;
}

static void tip(const Peg *s, real t[3]) {
  real R[9];
  turn(s->th[0], s->th[1], R);
  t[0] = s->p[0] - s->L * R[2];
  t[1] = s->p[1] - s->L * R[5];
  t[2] = s->p[2] - s->L * R[8];
}
static inline real clip(real x, real a) { return x < -a ? -a : x > a ? a : x; }

// What the policy is told. `seen` is where the camera thinks the hole is; `n` is unit noise, one number per reading.
// Without touch the force and the moment read zero.
static void observe(const Peg *s, const real seen[3], const real *last, const real *n, int touch, real *o) {
  real t[3];
  tip(s, t);
  for (int i = 0; i < 2; i++) o[i] = clip((t[i] - seen[i]) / (real)0.005 + n[i] * (real)0.01, 3);
  o[2] = clip((t[2] - seen[2]) / (real)0.02 + n[2] * (real)0.0025, 2);
  o[3] = clip((t[2] - seen[2]) / (real)0.002 + n[2] * (real)0.025, 2);
  for (int i = 0; i < 2; i++) o[4 + i] = clip(s->th[i] / (real)0.05 + n[3 + i] * (real)0.04, 3);
  for (int i = 0; i < 3; i++) o[6 + i] = clip(s->v[i] / (real)0.03 + n[5 + i] * (real)0.05, 3);
  for (int i = 0; i < 3; i++) o[9 + i] = touch ? clip(s->F[i] / 5 + n[8 + i] * (real)0.04, 3) : 0;
  for (int i = 0; i < 2; i++) o[12 + i] = touch ? clip(s->M[i] / (real)0.04 + n[11 + i] * (real)0.1, 3) : 0;
  for (int i = 0; i < 5; i++) o[14 + i] = last[i];
}
// What it may do: pull the arm up to 2.5 mm sideways, 4 mm up or down and 0.04 rad over from where it is now.
static void act(Peg *s, const real *a) {
  for (int i = 0; i < 2; i++) {
    s->goal[i] = s->p[i] + (real)0.0025 * clip(a[i], 1);
    s->goalt[i] = s->th[i] + (real)0.04 * clip(a[3 + i], 1);
  }
  s->goal[2] = s->p[2] + (real)0.004 * clip(a[2], 1);
}
static void standard(Peg *s, real gap) { // gap: half the difference of the diameters
  memset(s, 0, sizeof *s);
  s->r = (real)0.012;
  s->pc = (real)0.0008;
  s->L = (real)0.06;
  s->R = s->r + gap;
  s->hc = (real)0.0008;
  s->H = (real)0.028;
  s->mu = (real)0.2;
  s->m = (real)3.2;
  s->I = (real)0.05;
  s->K = 1200;
  s->D = 223;
  s->Kr = 60;
  s->Dr = (real)6.2;
}
