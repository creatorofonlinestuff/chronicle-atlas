"""Strategic AI parity engine: fog-of-war particle weights, entropy and KS utility.

Mirrors the deterministic primitives in src/sim/particleFilter.ts and
src/sim/informationSetMcts.ts. Random draws stay in the browser (PCG64); this
endpoint only re-computes the exact formulas so both engines can be compared
on shared fixtures.
"""

import json
import math
from http.server import BaseHTTPRequestHandler

EPS = 1e-12


def normalise_probabilities(values):
    values = [float(v) for v in values]
    if any((not math.isfinite(v)) or v < 0 for v in values):
        raise ValueError("probabilities must be finite and non-negative")
    total = sum(values)
    if total <= 0:
        return [0.0 for _ in values]
    return [v / total for v in values]


def shannon_entropy(values, base=2):
    """H(X) = -Σ p log p, in bits by default."""
    base = float(base)
    if not math.isfinite(base) or base <= 0 or abs(base - 1) < 1e-12:
        raise ValueError("entropy base must be positive and different from 1")
    probabilities = normalise_probabilities(values)
    scale = 1.0 / math.log(base)
    entropy = -sum(p * math.log(p) * scale for p in probabilities if p > 0)
    return 0.0 if entropy == 0 else entropy


def effective_sample_size(weights):
    """ESS = (Σw)² / Σw²."""
    probabilities = normalise_probabilities(weights)
    sum_squares = sum(p * p for p in probabilities)
    if sum_squares <= 0:
        return 0.0
    return 1.0 / sum_squares


def measurement_weights(particles, measurement):
    """Normalised Gaussian-likelihood weights, mirroring measurementWeights."""
    lon = float(measurement["lon"])
    lat = float(measurement["lat"])
    variance = float(measurement["variance"])
    if not (math.isfinite(lon) and math.isfinite(lat)):
        raise ValueError("measurement coordinates must be finite")
    if not math.isfinite(variance) or variance <= 0:
        raise ValueError("measurement variance must be positive")
    if not particles:
        return []
    log_weights = []
    for particle in particles:
        px, py = float(particle["lon"]), float(particle["lat"])
        if not (math.isfinite(px) and math.isfinite(py)):
            raise ValueError("particle coordinates must be finite")
        weight = float(particle.get("weight", 1.0))
        log_prior = math.log(weight) if weight > 0 else -700.0
        dx, dy = px - lon, py - lat
        log_weights.append(log_prior - 0.5 * (dx * dx + dy * dy) / variance)
    top = max(log_weights)
    return normalise_probabilities([math.exp(max(-700.0, value - top)) for value in log_weights])


def systematic_resample_indices(weights, count, uniform):
    """Systematic resampling indices for one uniform draw in [0, 1)."""
    count = int(count)
    if count <= 0:
        raise ValueError("resample count must be a positive integer")
    probabilities = normalise_probabilities(weights)
    if sum(probabilities) <= 0:
        raise ValueError("cannot resample zero-weight particles")
    uniform = float(uniform)
    if not 0 <= uniform < 1:
        raise ValueError("uniform draw must be in [0, 1)")
    cumulative = []
    running = 0.0
    for probability in probabilities:
        running += probability
        cumulative.append(running)
    step = 1.0 / count
    offset = uniform * step
    cursor = 0
    indices = []
    for i in range(count):
        target = offset + i * step
        while cursor < len(cumulative) - 1 and cumulative[cursor] < target - 1e-15:
            cursor += 1
        indices.append(cursor)
    return indices


def pareto_frontier_points(points):
    """Non-dominated payoff vectors (maximisation)."""
    cleaned = [[float(v) for v in point] for point in points]
    if not cleaned:
        return []
    dimension = len(cleaned[0])
    if dimension == 0:
        return []
    for point in cleaned:
        if len(point) != dimension:
            raise ValueError("payoff vectors must share a dimension")
        if any(not math.isfinite(v) for v in point):
            raise ValueError("payoff vectors must be finite")

    def dominates(other, point):
        return all(o >= p - EPS for o, p in zip(other, point)) and any(
            o > p + EPS for o, p in zip(other, point)
        )

    return [point for point in cleaned if not any(dominates(other, point) for other in cleaned)]


def kalai_smorodinsky_utility(points, disagreement=None, ideal=None):
    """KS equal-gain utility over a Pareto frontier, mirroring the TypeScript."""
    frontier = pareto_frontier_points(points)
    if not frontier:
        return 0.0
    dimension = len(frontier[0])
    if disagreement is None:
        disagreement = [0.0] * dimension
    else:
        disagreement = [float(v) for v in disagreement]
    if len(disagreement) != dimension:
        raise ValueError("disagreement point must match the payoff dimension")
    if any(not math.isfinite(v) for v in disagreement):
        raise ValueError("disagreement point must be finite")
    if ideal is None:
        ideal = [max(point[i] for point in frontier) for i in range(dimension)]
    else:
        ideal = [float(v) for v in ideal]
    if len(ideal) != dimension:
        raise ValueError("ideal point must match the payoff dimension")
    if any(not math.isfinite(v) for v in ideal):
        raise ValueError("ideal point must be finite")
    best = 0.0
    for point in frontier:
        score = float("inf")
        feasible = True
        for i in range(dimension):
            span = ideal[i] - disagreement[i]
            if span <= EPS:
                if point[i] < disagreement[i] - EPS:
                    feasible = False
                continue
            score = min(score, (point[i] - disagreement[i]) / span)
        if feasible and math.isfinite(score):
            best = max(best, min(1.0, max(0.0, score)))
    return best


class handler(BaseHTTPRequestHandler):
    def _send(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self._send(200, {"engine": "python", "endpoint": "strategic_ai", "status": "ok"})

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length > 512_000:
                self._send(413, {"error": "payload too large"})
                return
            raw = self.rfile.read(length) if length else b"{}"
            data = json.loads(raw or b"{}")
        except (ValueError, json.JSONDecodeError):
            self._send(400, {"error": "invalid JSON payload"})
            return
        if not isinstance(data, dict):
            self._send(422, {"error": "payload must be an object"})
            return
        result = {"engine": "python", "endpoint": "strategic_ai"}
        try:
            if "probabilities" in data:
                result["entropy"] = shannon_entropy(data["probabilities"], data.get("base", 2))
            if "weights" in data:
                result["ess"] = effective_sample_size(data["weights"])
            if isinstance(data.get("particles"), list) and isinstance(data.get("measurement"), dict):
                result["particleWeights"] = measurement_weights(data["particles"], data["measurement"])
            if isinstance(data.get("resample"), dict):
                spec = data["resample"]
                result["resampleIndices"] = systematic_resample_indices(
                    spec.get("weights") or [],
                    spec.get("count") or 0,
                    spec.get("uniform") or 0.0,
                )
            if isinstance(data.get("frontier"), list):
                result["ksUtility"] = kalai_smorodinsky_utility(
                    data["frontier"], data.get("disagreement"), data.get("ideal")
                )
                result["pareto"] = pareto_frontier_points(data["frontier"])
        except (TypeError, ValueError, KeyError) as exc:
            self._send(422, {"error": str(exc)})
            return
        self._send(200, result)

    def log_message(self, fmt, *args):
        return
