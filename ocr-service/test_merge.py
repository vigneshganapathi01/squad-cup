"""Merging two screenshots of one match (no OCR models needed). Run: OCR_LAZY=1 .venv/bin/python test_merge.py"""
import copy
from app import merge


def pl(name, kills, conf=0.9, kc=0.9):
    return dict(name=name, conf=conf, kills=kills, kills_conf=kc, kills_checked=False, kills_crop=f"{name}:{kills}")


def shot(*players, rank=10, partial=False):
    return {"blocks": [dict(rank=rank, partial=partial, players=list(players))]}


def run(a, b):
    """Both upload orders must give the same kills."""
    x, y = (merge([copy.deepcopy(s) for s in o])[0]["players"] for o in ((a, b), (b, a)))
    assert [p["kills"] for p in x] == [p["kills"] for p in y], (x, y)
    return x


A, B, C, D = pl("Alpha1", 1), pl("Bravo2", 2), pl("Charlie3", 3), pl("Delta4", 4)

# a kill missing on the picture that is kept comes from the other one
p = run(shot(A, pl("Bravo2", None, conf=0.99), C, D), shot(A, B, C, D))[1]
assert p["kills"] == 2 and p["kills_crop"] == "Bravo2:2" and not p["kills_checked"], p
# the pictures differ: the surer number wins and the admin is asked to check
p = run(shot(A, pl("Bravo2", 8, conf=0.99, kc=0.92), C, D), shot(A, pl("Bravo2", 3, kc=0.93), C, D))[1]
assert p["kills"] == 3 and p["kills_checked"], p
# a cut-off row never replaces a clear number, but can fill a missing one (to be checked)
p = run(shot(A, B), shot(pl("Alpha1", 7, kc=0.99), partial=True))[0]
assert p["kills"] == 1 and p["kills_checked"], p
p = run(shot(pl("Alpha1", None), B), shot(A, partial=True))[0]
assert p["kills"] == 1 and p["kills_checked"], p
# another player's kills are never taken
p = run(shot(pl("Zulu", None, conf=0.99), B, C, D), shot(pl("Other", 5), B, C, D))[0]
assert p["kills"] is None, p
# teams seen on only one picture are all kept, in order
m = merge([{"blocks": shot(A)["blocks"] + shot(B, rank=3)["blocks"]}, shot(C, rank=12)])
assert [b["rank"] for b in m] == [3, 10, 12], m
print("All merge tests passed")
