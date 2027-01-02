"""
Parts of a plan that are turned on the sheet. The reader measures along the lines of the page; a wing or
a whole building at an angle is turned upright first, measured the same way, and turned back.
"""

from __future__ import annotations

import math
from collections import defaultdict
from typing import List, Optional, Sequence, Tuple

Box = Tuple[float, float, float, float]


def off_axis(deg: float) -> float:
    """How far a direction is from the nearest page axis, -45 to 45."""
    return (deg + 45) % 90 - 45


class Turn:
    """Turns points of the page so that lines at `deg` lie level, and back."""

    def __init__(self, deg: float):
        self.deg = deg
        self.c, self.s = math.cos(math.radians(deg)), math.sin(math.radians(deg))

    def to(self, x: float, y: float) -> Tuple[float, float]:
        return (x, y) if not self.deg else (x * self.c + y * self.s, y * self.c - x * self.s)

    def back(self, x: float, y: float) -> Tuple[float, float]:
        return (x, y) if not self.deg else (x * self.c - y * self.s, x * self.s + y * self.c)

    def quad(self, b: Sequence[float]) -> List[Tuple[float, float]]:
        return [self.back(b[0], b[1]), self.back(b[2], b[1]), self.back(b[2], b[3]), self.back(b[0], b[3])]

    def box(self, b: Sequence[float]) -> Box:
        if not self.deg:
            return tuple(b)  # type: ignore[return-value]
        q = self.quad(b)
        return min(p[0] for p in q), min(p[1] for p in q), max(p[0] for p in q), max(p[1] for p in q)


def find_turns(angles: Sequence[float], slanted: Sequence[tuple], apart: float = 2.5) -> List[Turn]:
    """
    The directions a plan is drawn in, the page's own first. Notes say which directions matter, the long
    lines beside them say exactly how far they are turned.
    """
    groups: List[List[float]] = []
    for a in sorted(off_axis(x) for x in angles):
        if groups and a - groups[-1][-1] <= apart:
            groups[-1].append(a)
        else:
            groups.append([a])
    if len(groups) > 1 and groups[0][0] + 90 - groups[-1][-1] <= apart:  # -45 and 45 are one direction
        groups[-1] += [a + 90 for a in groups.pop(0)]
    lengths = defaultdict(float)
    for q in slanted:
        n = math.dist(q[:2], q[2:4])
        if n >= 25:
            lengths[round(off_axis(math.degrees(math.atan2(q[3] - q[1], q[2] - q[0]))), 1)] += n
    turns = [Turn(0)]
    for g in sorted(groups, key=len, reverse=True):
        middle = sorted(g)[len(g) // 2]
        if abs(off_axis(middle)) < 1.2 or len(g) < 2:
            continue
        near = {d: n for d, n in lengths.items() if abs(off_axis(d - middle)) <= 6 and abs(d) > 0.7}
        if not near or max(near.values()) < 100:
            continue
        best = max(near, key=lambda d: sum(n for e, n in near.items() if abs(off_axis(e - d)) <= 0.3))
        if all(abs(off_axis(best - t.deg)) > 1 for t in turns):
            turns.append(Turn(best))
    return turns[:4]


def nearest_turn(turns: Sequence[Turn], angle: float, reach: float = 7) -> int:
    """Which direction a note belongs to; the page's own when it fits none."""
    off = [abs(off_axis(angle - t.deg)) for t in turns]
    n = min(range(len(turns)), key=lambda i: off[i])
    return n if off[n] <= reach else 0
