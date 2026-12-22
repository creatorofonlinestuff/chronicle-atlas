"""Shared cross-language timeline fixture (Python reference kernel)."""
import json
from pathlib import Path

FIXTURE = json.loads(
    (Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "timeline_kernel.json").read_text(encoding="utf-8")
)


def events_in_range(events, start, end):
    lo, hi = (start, end) if start <= end else (end, start)
    return [index for index, year in enumerate(events) if lo <= year <= hi]


def intervals_in_range(starts, ends, year):
    out = []
    for index, (a, b) in enumerate(zip(starts, ends)):
        lo, hi = (a, b) if a <= b else (b, a)
        if lo <= year <= hi:
            out.append(index)
    return out


def cluster_lanes(positions, min_gap, lane_count):
    lanes = max(1, lane_count)
    ends = [float("-inf")] * lanes
    out = []
    for position in positions:
        lane = next((i for i, end in enumerate(ends) if position - end >= min_gap), None)
        if lane is None:
            lane = min(range(lanes), key=lambda i: ends[i])
        ends[lane] = position
        out.append(lane)
    return out


def point_in_ring(point, ring):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > point[1]) != (yj > point[1]) and point[0] < (xj - xi) * (point[1] - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def test_shared_cross_language_fixture():
    assert events_in_range(FIXTURE["events"], *FIXTURE["range"]) == FIXTURE["expected_event_indices"]
    intervals = FIXTURE["intervals"]
    assert intervals_in_range(intervals["starts"], intervals["ends"], intervals["year"]) == intervals["expected"]
    lanes = FIXTURE["lanes"]
    assert cluster_lanes(lanes["positions"], lanes["min_gap"], lanes["lane_count"]) == lanes["expected"]
    pi = FIXTURE["pi"]
    assert abs(pi["circumference"] / pi["diameter"] - pi["expected_ratio"]) < 1e-12
    polygon = FIXTURE["point_in_polygon"]
    assert point_in_ring(polygon["point"], polygon["ring"]) is polygon["expected_inside"]
    assert point_in_ring(polygon["outside"], polygon["ring"]) is polygon["expected_outside"]
