// Learns to put the peg in the hole with PPO, from random weights. train.sh runs it.
//   ./train folder seed hidden iterations touch
// Every so often it tries the policy 2,048 times on each of the three holes and keeps its weights: log.csv and pi-<iteration>.bin.
#include "peg.h"
#include <stdio.h>
#include <stdlib.h>
#include <dispatch/dispatch.h>
#include <time.h>
#include <sys/stat.h>
#define ERR .004f
enum { N = 4096, T = 24, EPOCHS = 4, BATCH = 16384, PRIV = 9, HC = 96, HMAX = 64, LIMIT = 120, CHUNKS = 32 };
static int HA = 40, TOUCH = 1; // hidden units of the policy; whether it feels anything
typedef struct {
  uint64_t s;
} Rng;
static inline uint64_t next(Rng *r) {
  uint64_t z = (r->s += 0x9E3779B97F4A7C15ull);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
  return z ^ (z >> 31);
}
static inline float uni(Rng *r) { return (next(r) >> 40) * (1.f / 16777216); }
static inline float span(Rng *r, float a, float b) { return a + (b - a) * uni(r); }
static inline float gauss(Rng *r) {
  float u = uni(r) + 1e-9f, v = uni(r);
  return sqrtf(-2 * logf(u)) * cosf(6.2831853f * v);
}

// ---- the task: a start above the hole, an error of the camera, now and then a push or a moving board
typedef struct {
  Peg s;
  real seen[3], err[3], last[NACT];
  int t, push, slide;
  real goal[3], phi, best;
  Rng rng;
  int hard;
} Env;
static const float GAPS[3] = {0.0005f, 0.00025f, 0.0001f};
static void begin(Env *e, float gap, float error, int easy) {
  Rng *r = &e->rng;
  standard(&e->s, gap);
  Peg *s = &e->s;
  float q = uni(r) * 6.2831853f, d = error * sqrtf(uni(r));
  e->err[0] = d * cosf(q);
  e->err[1] = d * sinf(q);
  e->err[2] = span(r, -.0004f, .0004f);
  if (!easy) {
    s->mu = span(r, .1f, .32f);
    float k = span(r, .85f, 1.15f), m = span(r, .85f, 1.15f);
    s->K *= k;
    s->Kr *= k;
    s->m *= m;
    s->I *= m;
    s->D *= sqrtf(k * m);
    s->Dr *= sqrtf(k * m);
  }
  q = uni(r) * 6.2831853f;
  d = (easy ? .002f : .004f) * sqrtf(uni(r));
  s->th[0] = s->tt[0] = s->goalt[0] = span(r, -.035f, .035f);
  s->th[1] = s->tt[1] = s->goalt[1] = span(r, -.035f, .035f);
  s->p[0] = e->err[0] + d * cosf(q) + s->L * s->th[1];
  s->p[1] = e->err[1] + d * sinf(q) - s->L * s->th[0];
  s->p[2] = s->L + span(r, .004f, .014f);
  for (int i = 0; i < 3; i++) {
    s->tp[i] = s->goal[i] = s->p[i];
    e->seen[i] = s->h[i] + e->err[i];
  }
  memset(e->last, 0, sizeof e->last);
  e->t = 0;
  e->hard = !easy;
  e->push = !easy && uni(r) < .35f ? 5 + (int)(uni(r) * 90) : 9999;
  e->slide = !easy && uni(r) < .35f ? 5 + (int)(uni(r) * 90) : 9999;
}
static float potential(const Env *e) {
  real t[3];
  tip(&e->s, t);
  float x = t[0] - e->s.h[0], y = t[1] - e->s.h[1], z = t[2] - e->s.h[2], side = sqrtf(x * x + y * y), deep = z < 0 ? -z : 0,
        high = z > 0 ? z : 0;
  return -1.2f * fminf(side / .004f, 3) + 4.f * deep / e->s.H - .8f * high / .014f -
         .5f * fminf(sqrtf(e->s.th[0] * e->s.th[0] + e->s.th[1] * e->s.th[1]) / .035f, 3);
}
static int seated(const Env *e) {
  real t[3];
  tip(&e->s, t);
  return e->s.h[2] - t[2] > e->s.H - (real).0012;
}
static void sense(Env *e, float *o) {
  real n[13], ob[NOBS];
  for (int i = 0; i < 13; i++) n[i] = gauss(&e->rng);
  observe(&e->s, e->seen, e->last, n, TOUCH, ob);
  for (int i = 0; i < NOBS; i++) o[i] = ob[i];
}
static void secret(const Env *e, float *o) {
  real t[3];
  tip(&e->s, t);
  for (int i = 0; i < 2; i++) o[i] = clip((t[i] - e->s.h[i]) / .004f, 3);
  o[2] = clip((t[2] - e->s.h[2]) / .02f, 2);
  o[3] = (e->s.R - e->s.r) / .0003f;
  o[4] = (e->s.mu - .2f) * 8;
  o[5] = e->t / (float)LIMIT;
  o[6] = e->s.ext[0] / 12;
  o[7] = e->s.ext[1] / 12;
  o[8] = (e->s.hv[0] != 0 || e->s.hv[1] != 0) ? 1 : 0;
}
static float step(Env *e, const float *a, int *done, int *won) {
  Peg *s = &e->s;
  Rng *r = &e->rng;
  real u[NACT];
  for (int i = 0; i < NACT; i++) u[i] = clip(a[i], 1);
  if (e->t == e->push) {
    float q = uni(r) * 6.2831853f, f = span(r, 4, 16);
    s->ext[0] = f * cosf(q);
    s->ext[1] = f * sinf(q);
    s->ext[2] = span(r, -5, 5);
  }
  if (e->t == e->push + 6) s->ext[0] = s->ext[1] = s->ext[2] = 0;
  if (e->t == e->slide) {
    float q = uni(r) * 6.2831853f, f = span(r, .01f, .06f);
    s->hv[0] = f * cosf(q);
    s->hv[1] = f * sinf(q);
  }
  if (e->t == e->slide + 8) s->hv[0] = s->hv[1] = 0;
  act(s, u);
  advance(s);
  // The camera follows the board with a short delay and keeps its error.
  for (int i = 0; i < 2; i++) e->seen[i] += (s->h[i] + e->err[i] - e->seen[i]) * .35f;
  float phi = potential(e), rew = .985f * phi - e->phi - .012f,
        hard = sqrtf(s->F[0] * s->F[0] + s->F[1] * s->F[1] + s->F[2] * s->F[2]), change = 0;
  e->phi = phi;
  for (int i = 0; i < NACT; i++) {
    change += (u[i] - e->last[i]) * (u[i] - e->last[i]);
    e->last[i] = u[i];
  }
  rew -= .004f * change + .02f * fminf(fmaxf(hard - 8, 0), 20) / 10;
  e->t++;
  *won = seated(e);
  *done = *won || e->t >= LIMIT;
  if (*won) rew += 3;
  return rew;
}

// ---- two networks with two layers of tanh each
typedef struct {
  int in, hid, out, n;
  float *w;
} Net;
static Net make(int in, int hid, int out, Rng *r, float last) {
  Net k = {in, hid, out, (in + 1) * hid + (hid + 1) * hid + (hid + 1) * out, 0};
  k.w = calloc(k.n, 4);
  float *w = k.w;
  for (int i = 0; i < hid * in; i++) w[i] = gauss(r) * sqrtf(1.f / in);
  w += (in + 1) * hid;
  for (int i = 0; i < hid * hid; i++) w[i] = gauss(r) * sqrtf(1.f / hid);
  w += (hid + 1) * hid;
  for (int i = 0; i < out * hid; i++) w[i] = gauss(r) * last * sqrtf(1.f / hid);
  return k;
}
static inline float th_(float x) { return tanhf(x); }
static void fwd(const Net *k, const float *x, float *a, float *b, float *y) {
  const float *w = k->w, *c = w + k->in * k->hid;
  for (int j = 0; j < k->hid; j++) {
    float s = c[j];
    const float *u = w + j * k->in;
    for (int i = 0; i < k->in; i++) s += u[i] * x[i];
    a[j] = s;
  }
  for (int j = 0; j < k->hid; j++) a[j] = th_(a[j]);
  w = c + k->hid;
  c = w + k->hid * k->hid;
  for (int j = 0; j < k->hid; j++) {
    float s = c[j];
    const float *u = w + j * k->hid;
    for (int i = 0; i < k->hid; i++) s += u[i] * a[i];
    b[j] = s;
  }
  for (int j = 0; j < k->hid; j++) b[j] = th_(b[j]);
  w = c + k->hid;
  c = w + k->out * k->hid;
  for (int j = 0; j < k->out; j++) {
    float s = c[j];
    const float *u = w + j * k->hid;
    for (int i = 0; i < k->hid; i++) s += u[i] * b[i];
    y[j] = s;
  }
}
static void bwd(const Net *k, const float *x, const float *a, const float *b, const float *dy, float *g) {
  const int I = k->in, H = k->hid, O = k->out;
  float db[HC] = {0}, da[HC] = {0};
  const float *w2 = k->w + (I + 1) * H, *w3 = w2 + (H + 1) * H;
  float *g1 = g, *g2 = g + (I + 1) * H, *g3 = g2 + (H + 1) * H;
  for (int j = 0; j < O; j++) {
    const float d = dy[j];
    const float *u = w3 + j * H;
    float *q = g3 + j * H;
    for (int i = 0; i < H; i++) {
      q[i] += d * b[i];
      db[i] += d * u[i];
    }
    g3[O * H + j] += d;
  }
  for (int j = 0; j < H; j++) {
    const float d = db[j] * (1 - b[j] * b[j]);
    const float *u = w2 + j * H;
    float *q = g2 + j * H;
    for (int i = 0; i < H; i++) {
      q[i] += d * a[i];
      da[i] += d * u[i];
    }
    g2[H * H + j] += d;
  }
  for (int j = 0; j < H; j++) {
    const float d = da[j] * (1 - a[j] * a[j]);
    float *q = g1 + j * I;
    for (int i = 0; i < I; i++) q[i] += d * x[i];
    g1[I * H + j] += d;
  }
}
typedef struct {
  float *m, *v;
  int t;
} Adam;
static void adam(Adam *s, float *w, const float *g, int n, float lr) {
  if (!s->m) {
    s->m = calloc(n, 4);
    s->v = calloc(n, 4);
  }
  s->t++;
  const float a = 1 - powf(.9f, s->t), b = 1 - powf(.999f, s->t);
  for (int i = 0; i < n; i++) {
    s->m[i] = .9f * s->m[i] + .1f * g[i];
    s->v[i] = .999f * s->v[i] + .001f * g[i] * g[i];
    w[i] -= lr * (s->m[i] / a) / (sqrtf(s->v[i] / b) + 1e-6f);
  }
}

static Env envs[N];
static float O[T + 1][N][NOBS], P[T + 1][N][PRIV], A[T][N][NACT], LP[T][N], RW[T][N], V[T + 1][N], AD[T][N], RT[T][N];
static uint8_t DN[T][N];
static Net pi, vf;
static float ls[NACT];
static dispatch_queue_t Q;

// Success over many fresh attempts with the mean action, on each of the three holes.
typedef struct {
  float won, secs, force;
} Score;
static Score score(float gap, float error, int trials, int easy, uint64_t seed) {
  static float win[CHUNKS], took[CHUNKS], force[CHUNKS];
  memset(win, 0, sizeof win);
  memset(took, 0, sizeof took);
  memset(force, 0, sizeof force);
  int each = trials / CHUNKS;
  dispatch_apply(CHUNKS, Q, ^(size_t c) {
    for (int k = 0; k < each; k++) {
      Env e;
      e.rng.s = seed * 1000003ull + c * 7919 + k;
      begin(&e, gap, error, easy);
      int done = 0, won = 0;
      float a[HMAX], b[HMAX], y[NACT], o[NOBS], peak = 0;
      while (!done) {
        sense(&e, o);
        fwd(&pi, o, a, b, y);
        step(&e, y, &done, &won);
        peak = fmaxf(peak, fabsf(e.s.F[2]));
      }
      win[c] += won;
      if (won) {
        took[c] += e.t * .05f;
        force[c] += peak;
      }
    }
  });
  Score s = {0};
  float w = 0;
  for (int c = 0; c < CHUNKS; c++) {
    w += win[c];
    s.secs += took[c];
    s.force += force[c];
  }
  s.won = w / (each * CHUNKS);
  s.secs /= fmaxf(w, 1);
  s.force /= fmaxf(w, 1);
  return s;
}

int main(int argc, char **argv) {
  rings();
  const char *dir = argv[1];
  mkdir(dir, 0755);
  int seed = atoi(argv[2]);
  HA = atoi(argv[3]);
  int iters = atoi(argv[4]);
  TOUCH = argc > 5 ? atoi(argv[5]) : 1;
  Q = dispatch_get_global_queue(QOS_CLASS_UTILITY, 0);
  Rng r = {(uint64_t)seed * 77777 + 5};
  pi = make(NOBS, HA, NACT, &r, .05f);
  vf = make(NOBS + PRIV, HC, 1, &r, .5f);
  for (int i = 0; i < NACT; i++) ls[i] = -.7f;
  Adam ap = {0}, av = {0}, al = {0};
  float lr = 5e-4f;
  for (int i = 0; i < N; i++) {
    envs[i].rng.s = (uint64_t)seed * 1000 + i * 131071ull;
    begin(&envs[i], span(&envs[i].rng, .00009f, .0006f), ERR, 0);
    envs[i].t = (int)(uni(&envs[i].rng) * LIMIT);
    envs[i].phi = potential(&envs[i]);
  }
  char path[512];
  snprintf(path, 512, "%s/log.csv", dir);
  FILE *log = fopen(path, "w");
  fprintf(log, "iteration,steps,reward,kl,lr,std,w10,w05,w02,t10,t05,t02,f05\n");
  double began = (double)clock_gettime_nsec_np(CLOCK_MONOTONIC) / 1e9;
  int *order = malloc(N * T * sizeof(int));
  for (int it = 0; it <= iters; it++) {
    // How good is it now? Dense early, where it changes fast.
    int mark = it < 24 ? 1 : 4;
    if (it % mark == 0) {
      Score a = score(GAPS[0], ERR, 2048, 1, 991), b = score(GAPS[1], ERR, 2048, 1, 992), c = score(GAPS[2], ERR, 2048, 1, 993);
      snprintf(path, 512, "%s/pi-%04d.bin", dir, it);
      FILE *f = fopen(path, "wb");
      fwrite(pi.w, 4, pi.n, f);
      fclose(f);
      float rew = 0;
      if (it)
        for (int t = 0; t < T; t++)
          for (int i = 0; i < N; i++) rew += RW[t][i];
      double secs = (double)clock_gettime_nsec_np(CLOCK_MONOTONIC) / 1e9 - began;
      fprintf(log, "%d,%ld,%.4f,,%.2g,%.3f,%.4f,%.4f,%.4f,%.2f,%.2f,%.2f,%.1f\n", it, (long)it * N * T, rew / (N * T), lr,
          expf(ls[0]), a.won, b.won, c.won, a.secs, b.secs, c.secs, b.force);
      fflush(log);
      if (it % 20 == 0) {
        printf("%4d %6.2fM steps %5.0fs  reward %+.3f  won %.3f %.3f %.3f  in %.2f %.2f %.2f s  force %.1f  std %.2f lr %.1e\n", it,
            it * (double)N * T / 1e6, secs, rew / (N * T), a.won, b.won, c.won, a.secs, b.secs, c.secs, b.force, expf(ls[0]), lr);
        fflush(stdout);
      }
    }
    if (it == iters) break;
    dispatch_apply(CHUNKS, Q, ^(size_t c) {
      float a[HC], b[HC], y[NACT], in[NOBS + PRIV];
      for (int i = c * N / CHUNKS; i < (int)(c + 1) * N / CHUNKS; i++) {
        Env *e = &envs[i];
        for (int t = 0; t <= T; t++) {
          sense(e, O[t][i]);
          secret(e, P[t][i]);
          memcpy(in, O[t][i], sizeof O[t][i]);
          memcpy(in + NOBS, P[t][i], sizeof P[t][i]);
          fwd(&vf, in, a, b, &V[t][i]);
          if (t == T) break;
          fwd(&pi, O[t][i], a, b, y);
          float lp = 0;
          for (int j = 0; j < NACT; j++) {
            float n = gauss(&e->rng);
            A[t][i][j] = y[j] + n * expf(ls[j]);
            lp -= .5f * n * n + ls[j];
          }
          LP[t][i] = lp;
          int done, won;
          RW[t][i] = step(e, A[t][i], &done, &won);
          DN[t][i] = done;
          if (done) {
            if (!won) {
              float o[NOBS + PRIV], v;
              sense(e, o);
              secret(e, o + NOBS);
              fwd(&vf, o, a, b, &v);
              RW[t][i] += .985f * v;
            }
            begin(e, span(&e->rng, .00009f, .0006f), ERR, uni(&e->rng) < .3f);
            e->phi = potential(e);
          }
        }
      }
    });
    dispatch_apply(CHUNKS, Q, ^(size_t c) {
      for (int i = c * N / CHUNKS; i < (int)(c + 1) * N / CHUNKS; i++) {
        float g = 0;
        for (int t = T - 1; t >= 0; t--) {
          float live = !DN[t][i], d = RW[t][i] + .985f * live * V[t + 1][i] - V[t][i];
          g = d + .985f * .95f * live * g;
          AD[t][i] = g;
          RT[t][i] = g + V[t][i];
        }
      }
    });
    double m = 0, q = 0;
    for (int k = 0; k < N * T; k++) {
      float x = ((float *)AD)[k];
      m += x;
      q += x * x;
    }
    m /= N * T;
    q = sqrt(q / (N * T) - m * m) + 1e-6;
    for (int k = 0; k < N * T; k++) ((float *)AD)[k] = (((float *)AD)[k] - m) / q;
    for (int k = 0; k < N * T; k++) order[k] = k;
    float kls = 0;
    int count = 0;
    for (int ep = 0; ep < EPOCHS; ep++) {
      for (int k = N * T - 1; k > 0; k--) {
        int j = next(&r) % (k + 1), x = order[k];
        order[k] = order[j];
        order[j] = x;
      }
      for (int from = 0; from + BATCH <= N * T; from += BATCH) {
        static float gp[CHUNKS][8192], gv[CHUNKS][24000], gl[CHUNKS][NACT], kl[CHUNKS];
        dispatch_apply(CHUNKS, Q, ^(size_t c) {
          memset(gp[c], 0, pi.n * 4);
          memset(gv[c], 0, vf.n * 4);
          memset(gl[c], 0, sizeof gl[c]);
          kl[c] = 0;
          float a[HC], b[HC], y[NACT], d[NACT], in[NOBS + PRIV];
          for (int k = from + c * BATCH / CHUNKS; k < from + (int)(c + 1) * BATCH / CHUNKS; k++) {
            int id = order[k], t = id / N, i = id % N;
            fwd(&pi, O[t][i], a, b, y);
            float lp = 0, z[NACT];
            for (int j = 0; j < NACT; j++) {
              z[j] = (A[t][i][j] - y[j]) * expf(-ls[j]);
              lp -= .5f * z[j] * z[j] + ls[j];
            }
            float dl = lp - LP[t][i], ratio = expf(dl), ad = AD[t][i];
            kl[c] += (ratio - 1) - dl;
            int cut = (ad > 0 && ratio > 1.2f) || (ad < 0 && ratio < .8f);
            for (int j = 0; j < NACT; j++) {
              float gr = cut ? 0 : -ad * ratio;
              d[j] = gr * z[j] * expf(-ls[j]) + 2e-3f * y[j];
              float over = fabsf(y[j]) - 1.2f;
              if (over > 0) d[j] += .02f * (y[j] > 0 ? over : -over);
              gl[c][j] += gr * (z[j] * z[j] - 1) - .002f;
            }
            bwd(&pi, O[t][i], a, b, d, gp[c]);
            memcpy(in, O[t][i], sizeof O[t][i]);
            memcpy(in + NOBS, P[t][i], sizeof P[t][i]);
            float v;
            fwd(&vf, in, a, b, &v);
            float dv = v - RT[t][i];
            bwd(&vf, in, a, b, &dv, gv[c]);
          }
        });
        for (int c = 1; c < CHUNKS; c++) {
          for (int k = 0; k < pi.n; k++) gp[0][k] += gp[c][k];
          for (int k = 0; k < vf.n; k++) gv[0][k] += gv[c][k];
          for (int k = 0; k < NACT; k++) gl[0][k] += gl[c][k];
          kl[0] += kl[c];
        }
        float np = 0, nv = 0;
        for (int k = 0; k < pi.n; k++) {
          gp[0][k] /= BATCH;
          np += gp[0][k] * gp[0][k];
        }
        for (int k = 0; k < NACT; k++) {
          gl[0][k] /= BATCH;
          np += gl[0][k] * gl[0][k];
        }
        for (int k = 0; k < vf.n; k++) {
          gv[0][k] /= BATCH;
          nv += gv[0][k] * gv[0][k];
        }
        np = fminf(1, .8f / (sqrtf(np) + 1e-6f));
        nv = fminf(1, 1.f / (sqrtf(nv) + 1e-6f));
        for (int k = 0; k < pi.n; k++) gp[0][k] *= np;
        for (int k = 0; k < NACT; k++) gl[0][k] *= np;
        for (int k = 0; k < vf.n; k++) gv[0][k] *= nv;
        adam(&ap, pi.w, gp[0], pi.n, lr);
        adam(&al, ls, gl[0], NACT, lr);
        adam(&av, vf.w, gv[0], vf.n, 1e-3f);
        for (int j = 0; j < NACT; j++) ls[j] = fminf(fmaxf(ls[j], -2.3f), -.2f);
        kls += kl[0] / BATCH;
        count++;
      }
      float k = kls / count;
      if (k > .02f) lr = fmaxf(lr / 1.3f, 5e-5f);
      else if (k < .006f) lr = fminf(lr * 1.2f, 1e-3f);
    }
  }
  fclose(log);
  return 0;
}
