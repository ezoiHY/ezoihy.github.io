"""Packs the trained policies and their learning curves for the Research page.

    RUNS=/path/to/runs python scripts/insertion/pack.py

RUNS holds what train.sh wrote: a folder s<seed>-t<touch> for every run, with log.csv and a pi-<iteration>.bin for every
time it was tested. Writes assets/models/insertion/policies.bin.gz (one run of each kind after different amounts of
practice, one byte per number and one scale per row; assets/js/insertion/policy.js reads it) and _data/insertion.json
(the curves of all runs, drawn into the page when it is built).
"""
import csv
import gzip
import json
import os
import struct
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RUNS = Path(os.environ["RUNS"])
SHOWN = 1                                    # the run whose policies visitors can try
HIDDEN, READINGS, MOVES = 32, 19, 5
HOURS = 4096 * 24 * .05 / 3600               # practice in one iteration: arms x steps x 50 ms
STOPS = dict(touch=[0, 8, 12, 14, 16, 18, 20, 24, 32, 48, 80, 120], camera=[0, 12, 16, 20, 32, 48, 56, 60, 64, 80, 120])
HOLES = ("w10", "w05", "w02")                # success at 1.0, 0.5 and 0.2 mm of clearance


def table(folder):
    with open(folder / "log.csv", newline="") as f:
        return [{k: float(v) for k, v in row.items() if k and v} for row in csv.DictReader(f)]


def small(path):
    """One signed byte for every number, and one scale for every row with its offset."""
    w, out, at = np.fromfile(path, np.float32), b"", 0
    for rows, columns in ((HIDDEN, READINGS), (HIDDEN, HIDDEN), (MOVES, HIDDEN)):
        full = np.c_[w[at:at + rows * columns].reshape(rows, columns), w[at + rows * columns:at + rows * (columns + 1)]]
        at += rows * (columns + 1)
        scale = np.abs(full).max(1) / 127
        out += scale.astype("<f4").tobytes() + np.round(full / scale[:, None]).astype(np.int8).tobytes()
    assert at == len(w), path
    return out


def nearest(rows, iteration):
    return min(rows, key=lambda r: abs(r["iteration"] - iteration))


def path(points):
    return "M" + "L".join(f"{x:.2f} {y:.2f}" for x, y in points)


if __name__ == "__main__":
    data, sets, lines, last = b"", {}, {}, 0
    for name, touch in (("touch", 1), ("camera", 0)):
        runs = sorted(RUNS.glob(f"s*-t{touch}/"))
        tables = {int(run.name[1:].split("-")[0]): table(run) for run in runs}
        last = max(last, max(t[-1]["iteration"] for t in tables.values()))
        items, seen = [], set()
        for stop in STOPS[name]:
            row = nearest(tables[SHOWN], stop)
            if row["iteration"] in seen:
                continue
            seen.add(row["iteration"])
            items.append(dict(hours=round(row["iteration"] * HOURS, 1), won=[round(row[h], 4) for h in HOLES], at=len(data)))
            data += small(RUNS / f"s{SHOWN}-t{touch}" / f"pi-{int(row['iteration']):04d}.bin")
            data += b"\0" * (-len(data) % 4)
        sets[name], lines[name] = items, tables
    end = last * HOURS
    head = json.dumps(dict(v=1, hidden=HIDDEN, sets=sets), separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    packed = gzip.compress(struct.pack("<4sI", b"POL1", len(head)) + head + data, 9, mtime=0)
    out = ROOT / "assets/models/insertion/policies.bin.gz"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(packed)

    curve = dict(end=round(end, 1), numbers=(READINGS + 1) * HIDDEN + (HIDDEN + 1) * HIDDEN + (HIDDEN + 1) * MOVES, runs=len(lines["touch"]))
    for name, tables in lines.items():
        # Success in the tightest hole, in percent of the plot from its top left corner
        drawn = {seed: path([(r["iteration"] * HOURS / end * 100, 100 - 100 * r["w02"]) for r in rows]) for seed, rows in tables.items()}
        curve[name] = dict(line=drawn.pop(SHOWN), others=list(drawn.values()), stops=[dict(hours=s["hours"], won=s["won"][2]) for s in sets[name]])
    # The page starts where touch already works every time and the camera alone mostly does not.
    start = next(s["hours"] for s in sets["touch"] if min(s["won"]) > .999)
    rate = {name: np.interp(start, [r["iteration"] * HOURS for r in tables[SHOWN]], [r["w02"] for r in tables[SHOWN]]) for name, tables in lines.items()}
    curve["start"] = dict(hours=start, **{name: round(100 * v) for name, v in rate.items()})
    (ROOT / "_data/insertion.json").write_text(json.dumps(curve, indent=1) + "\n")
    print(f"  {sum(map(len, sets.values()))} policies, {len(packed):,} bytes; curves up to {end:.0f} hours")
