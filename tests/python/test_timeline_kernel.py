"""Shared cross-language timeline fixture (Python reference kernel)."""
import json
import math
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


def elapsed_years(a, b):
    if not math.isfinite(a) or not math.isfinite(b) or a == 0 or b == 0:
        return None
    lo, hi = sorted((a, b))
    return hi - lo - (1 if lo < 0 < hi else 0)


def haversine_km(origin, target):
    radius = 6371.0
    lat1, lat2 = math.radians(origin[1]), math.radians(target[1])
    dlat = math.radians(target[1] - origin[1])
    dlon = math.radians(target[0] - origin[0])
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * radius * math.asin(min(1.0, math.sqrt(h)))


def weighted_shortest_path(nodes, edges, start, target):
    known = set(nodes)
    usable = [edge for edge in edges if edge["from"] in known and edge["to"] in known]
    if any(not math.isfinite(edge["weight"]) or edge["weight"] < 0 for edge in usable):
        return None
    distance = {node: math.inf for node in nodes}
    previous = {}
    visited = set()
    distance[start] = 0.0
    while len(visited) < len(nodes):
        current = None
        for node in nodes:
            if node in visited or not math.isfinite(distance[node]):
                continue
            if current is None or distance[node] < distance[current] or (
                distance[node] == distance[current] and node < current
            ):
                current = node
        if current is None or current == target:
            break
        visited.add(current)
        for edge in usable:
            if edge["from"] != current:
                continue
            candidate = distance[current] + edge["weight"]
            if candidate < distance[edge["to"]]:
                distance[edge["to"]] = candidate
                previous[edge["to"]] = current
    if not math.isfinite(distance[target]):
        return None
    path = [target]
    cursor = target
    while cursor != start:
        cursor = previous[cursor]
        path.append(cursor)
    path.reverse()
    return distance[target], path


def causal_cycle(nodes, edges, start):
    known = set(nodes)
    if start not in known:
        return None
    usable = [edge for edge in edges if edge["from"] in known and edge["to"] in known]
    stack, on_stack, done = [], set(), set()

    def visit(node):
        stack.append(node)
        on_stack.add(node)
        for edge in usable:
            if edge["from"] != node:
                continue
            nxt = edge["to"]
            if nxt in on_stack:
                cycle = stack[stack.index(nxt):] + [nxt]
                stack.pop()
                on_stack.discard(node)
                return cycle
            if nxt in done:
                continue
            found = visit(nxt)
            if found:
                stack.pop()
                on_stack.discard(node)
                return found
        stack.pop()
        on_stack.discard(node)
        done.add(node)
        return None

    return visit(start)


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


def lod_importance(zoom):
    if not math.isfinite(zoom):
        return 0
    if zoom < 3:
        return 3
    if zoom < 5:
        return 2
    if zoom < 7:
        return 1
    return 0


def lod_visible(years, lons, lats, importance, year, bbox, zoom):
    count = min(len(years), len(lons), len(lats), len(importance))
    required = lod_importance(zoom)
    lo_lon, hi_lon = sorted((bbox[0], bbox[2]))
    lo_lat, hi_lat = sorted((bbox[1], bbox[3]))
    out = []
    for index in range(count):
        if importance[index] < required:
            continue
        if years[index] != year:
            continue
        if not lo_lon <= lons[index] <= hi_lon or not lo_lat <= lats[index] <= hi_lat:
            continue
        out.append(index)
    return out


def reachable_ids(nodes, edges, origin):
    if origin not in nodes:
        return []
    adjacency = {node: set() for node in nodes}
    for edge in edges:
        if edge["from"] in adjacency and edge["to"] in adjacency:
            adjacency[edge["from"]].add(edge["to"])
            adjacency[edge["to"]].add(edge["from"])
    seen = {origin}
    queue = [origin]
    while queue:
        current = queue.pop(0)
        for nxt in sorted(adjacency[current]):
            if nxt not in seen:
                seen.add(nxt)
                queue.append(nxt)
    return [node for node in nodes if node in seen]


def edge_criticality(nodes, edges, start, target):
    if start == target or start not in nodes or target not in nodes:
        return 0
    kept = []
    removed = False
    for edge in edges:
        match = (edge["from"] == start and edge["to"] == target) or (
            edge["from"] == target and edge["to"] == start
        )
        if match and not removed:
            removed = True
            continue
        kept.append(edge)
    if not removed:
        return 0
    left = reachable_ids(nodes, kept, start)
    right = reachable_ids(nodes, kept, target)
    if start in right:
        return 0
    return len(left) * len(right)


def test_shared_lod_fixture():
    lod = FIXTURE["lod"]
    for query in lod["queries"]:
        assert lod_visible(
            lod["years"], lod["lons"], lod["lats"], lod["importance"], lod["year"], lod["bbox"], query["zoom"]
        ) == query["expected"], query["zoom"]


def test_shared_counterfactual_fixture():
    cf = FIXTURE["counterfactual"]
    assert reachable_ids(cf["nodes"], cf["edges"], cf["origin"]) == cf["expected_reachable_before"]
    severed = cf["severed"]
    kept = [
        edge
        for edge in cf["edges"]
        if not (
            (edge["from"] == severed["from"] and edge["to"] == severed["to"])
            or (edge["from"] == severed["to"] and edge["to"] == severed["from"])
        )
    ]
    assert reachable_ids(cf["nodes"], kept, cf["origin"]) == cf["expected_reachable_after"]
    assert (
        edge_criticality(cf["nodes"], cf["edges"], severed["from"], severed["to"])
        == cf["expected_criticality"]
    )
    non = cf["non_critical"]
    assert edge_criticality(cf["nodes"], cf["edges"], non["from"], non["to"]) == 0


def propagate_shockwave(years, edges, seeds, impulse, attenuation):
    count = len(years)
    lam = max(0.0, attenuation) if math.isfinite(attenuation) else 0.0
    impulse = impulse if math.isfinite(impulse) else 1.0
    best = {}
    for seed in seeds:
        if 0 <= seed < count and (seed not in best or impulse > best[seed]["amplitude"]):
            best[seed] = {"id": seed, "year": years[seed], "amplitude": impulse, "path": [seed]}
    usable = [edge for edge in edges if 0 <= edge["from"] < count and 0 <= edge["to"] < count]
    for _ in range(count):
        changed = False
        for edge in usable:
            source = best.get(edge["from"])
            if source is None:
                continue
            from_year, to_year = years[edge["from"]], years[edge["to"]]
            if to_year < from_year:
                continue
            span = max(1.0, elapsed_years(from_year, to_year) or 1.0)
            weight = edge["weight"] if math.isfinite(edge["weight"]) else 1.0
            amplitude = source["amplitude"] * weight * math.exp(-lam * span)
            if not math.isfinite(amplitude) or amplitude <= 1e-9:
                continue
            existing = best.get(edge["to"])
            if existing is not None and existing["amplitude"] >= amplitude - 1e-12:
                continue
            best[edge["to"]] = {
                "id": edge["to"],
                "year": to_year,
                "amplitude": amplitude,
                "path": source["path"] + [edge["to"]],
            }
            changed = True
        if not changed:
            break
    return sorted(best.values(), key=lambda item: (item["year"], item["id"]))


def test_shared_shockwave_fixture():
    shock = FIXTURE["shockwave"]
    nodes = shock["nodes"]
    years = [node["year"] for node in nodes]
    index = {node["id"]: position for position, node in enumerate(nodes)}
    edges = [
        {"from": index[edge["from"]], "to": index[edge["to"]], "weight": shock["transmission"][edge["type"]]}
        for edge in shock["edges"]
    ]
    seeds = [index[seed] for seed in shock["seeds"]]
    arrivals = propagate_shockwave(years, edges, seeds, shock["impulse"], shock["attenuation"])
    by_id = {arrival["id"]: arrival for arrival in arrivals}
    for expected in shock["expected"]:
        actual = by_id[index[expected["id"]]]
        assert abs(actual["amplitude"] - expected["amplitude"]) <= shock["tolerance"]
        assert actual["year"] == expected["year"]
        assert actual["path"] == [index[name] for name in expected["path"]]


def test_shared_kernel_extensions():
    elapsed = FIXTURE["elapsed_years"]
    for pair, want in zip(elapsed["pairs"], elapsed["expected"]):
        assert elapsed_years(pair[0], pair[1]) == want, pair
    for invalid in elapsed["invalid"]:
        assert elapsed_years(invalid, 100) is None
        assert elapsed_years(-100, invalid) is None
    haversine = FIXTURE["haversine"]
    for pair, want in zip(haversine["pairs"], haversine["expected_km"]):
        assert abs(haversine_km(pair["from"], pair["to"]) - want) < haversine["tolerance_km"]
        assert abs(haversine_km(pair["to"], pair["from"]) - want) < haversine["tolerance_km"]
    causal = FIXTURE["causal_path"]
    nodes, edges = causal["nodes"], causal["edges"]
    result = weighted_shortest_path(nodes, edges, causal["from"], causal["to"])
    assert result is not None
    distance, path = result
    assert abs(distance - causal["expected_distance"]) < 1e-12
    assert path == causal["expected_path"]
    unreachable = causal["unreachable"]
    assert weighted_shortest_path(nodes, edges, unreachable["from"], unreachable["to"]) is None
    assert causal_cycle(nodes, edges, causal["cycle_start"]) == causal["expected_cycle"]
    assert causal_cycle(nodes, edges, causal["acyclic_start"]) is None
