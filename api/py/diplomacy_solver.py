"""Multi-faction diplomatic payoff and Nash best-response solver.

Mirrors the TypeScript fallback in src/sim/diplomacy.ts.
"""

import json
import math
from http.server import BaseHTTPRequestHandler

ACTION_ORDER = ["treaty", "corridor", "neutral", "tariff"]

PAIR = {
    "tariff": {"tariff": (-1.5, -1.5), "treaty": (1.5, -2.0), "corridor": (1.0, -1.0), "neutral": (1.0, -0.3)},
    "treaty": {"tariff": (-2.0, 1.5), "treaty": (2.0, 2.0), "corridor": (1.0, 1.0), "neutral": (0.6, 0.2)},
    "corridor": {"tariff": (-1.0, 1.0), "treaty": (1.0, 1.0), "corridor": (1.5, 1.5), "neutral": (0.4, 0.2)},
    "neutral": {"tariff": (-0.3, 1.0), "treaty": (0.2, 0.6), "corridor": (0.2, 0.4), "neutral": (0.0, 0.0)},
}


def pair_payoff(a, b):
    return PAIR.get(a, PAIR["neutral"]).get(b, PAIR["neutral"]["neutral"])


def _find(factions, faction_id):
    for f in factions:
        if f.get("id") == faction_id:
            return f
    return None


def utility(faction_id, actions, factions, fixed=None):
    faction = _find(factions, faction_id)
    if not faction:
        return 0.0
    fixed = fixed or {}
    total = float(faction.get("base") or 0)
    for neighbor_id in faction.get("neighbors") or []:
        other = _find(factions, neighbor_id)
        if not other:
            continue
        a = fixed.get(faction_id) or actions.get(faction_id, "neutral")
        b = fixed.get(neighbor_id) or actions.get(neighbor_id, "neutral")
        total += pair_payoff(a, b)[0]
        if a == b and a != "neutral":
            total += 0.4
    return round(total, 3)


def utilities(actions, factions, fixed=None):
    return {f["id"]: utility(f["id"], actions, factions, fixed) for f in factions}


def is_nash(actions, factions, fixed=None):
    fixed = fixed or {}
    for f in factions:
        if f["id"] in fixed:
            continue
        current = utility(f["id"], actions, factions, fixed)
        for action in ACTION_ORDER:
            candidate = dict(actions)
            candidate[f["id"]] = action
            if utility(f["id"], candidate, factions, fixed) > current + 1e-9:
                return False
    return True


def qre_expected_utility(faction_id, action, distributions, factions):
    """Expected utility of one action against neighbours' mixed strategies."""
    faction = _find(factions, faction_id)
    if not faction:
        return 0.0
    total = 0.0
    for neighbor_id in faction.get("neighbors") or []:
        dist = distributions.get(neighbor_id)
        if not dist:
            continue
        for other_action, probability in dist.items():
            total += probability * pair_payoff(action, other_action)[0]
    return total


def solve_qre(factions, lam=2.0, rounds=300):
    """Mean-field logit QRE over the four diplomatic actions."""
    lam = min(50.0, max(0.0, float(lam)))
    distributions = {f["id"]: {a: 1.0 / len(ACTION_ORDER) for a in ACTION_ORDER} for f in factions}
    iterations = 0
    for round_index in range(rounds):
        iterations = round_index + 1
        updated = {}
        for f in factions:
            utils = {a: qre_expected_utility(f["id"], a, distributions, factions) for a in ACTION_ORDER}
            top = max(utils.values())
            exps = {a: math.exp(lam * (utils[a] - top)) for a in ACTION_ORDER}
            total = sum(exps.values()) or 1.0
            updated[f["id"]] = {a: exps[a] / total for a in ACTION_ORDER}
        delta = max(
            abs(updated[f["id"]][a] - distributions[f["id"]][a])
            for f in factions
            for a in ACTION_ORDER
        )
        distributions = updated
        if delta < 1e-10:
            break
    return {"distributions": distributions, "lambda": lam, "iterations": iterations}


def calibrate_logit_lambda(utilities, counts, grid=None):
    """Maximum-likelihood lambda for a logit choice model.

    Mirrors calibrateLogitLambda in src/sim/gameTheoryAi.ts: the same grid,
    tie-breaking (first maximum) and 1e-12 probability floor are used so both
    engines agree exactly.
    """
    if not utilities or len(utilities) != len(counts):
        raise ValueError("calibration needs one count per utility")
    if any((not isinstance(c, (int, float))) or (not math.isfinite(c)) or c < 0 for c in counts):
        raise ValueError("calibration counts must be non-negative")
    if sum(counts) <= 0:
        raise ValueError("calibration needs at least one observation")
    lambdas = list(grid) if grid is not None else [i * 0.25 for i in range(81)]
    best = {"lambda": 0, "logLikelihood": float("-inf"), "probabilities": [], "gridPoints": len(lambdas)}
    for lam in lambdas:
        top = max(utilities)
        exps = [math.exp(lam * (u - top)) for u in utilities]
        total = sum(exps) or 1.0
        probabilities = [e / total for e in exps]
        log_likelihood = sum(
            c * math.log(max(p, 1e-12)) for c, p in zip(counts, probabilities)
        )
        if log_likelihood > best["logLikelihood"]:
            best = {
                "lambda": lam,
                "logLikelihood": log_likelihood,
                "probabilities": probabilities,
                "gridPoints": len(lambdas),
            }
    return best


def pareto_frontier(points):
    """Keep only mutually non-dominated points as an increasing staircase.

    Mirrors paretoFrontier in src/sim/diplomacyBargaining.ts.
    """
    unique = {}
    for point in points:
        a, b = float(point["a"]), float(point["b"])
        if not (math.isfinite(a) and math.isfinite(b)):
            continue
        entry = {"a": a, "b": b}
        if "label" in point:
            entry["label"] = point["label"]
        unique[(a, b)] = entry
    ordered = sorted(unique.values(), key=lambda p: (-p["a"], -p["b"]))
    frontier = []
    max_b = float("-inf")
    for point in ordered:
        if point["b"] > max_b:
            frontier.append(point)
            max_b = point["b"]
    frontier.reverse()
    return frontier


def _bargain_result(method, point, disagreement, pareto):
    d_a, d_b = float(disagreement["a"]), float(disagreement["b"])
    ideal_a = max(p["a"] for p in pareto)
    ideal_b = max(p["b"] for p in pareto)
    gains = {"a": point["a"] - d_a, "b": point["b"] - d_b}
    span_a = max(1e-12, ideal_a - d_a)
    span_b = max(1e-12, ideal_b - d_b)
    return {
        "method": method,
        "point": {"a": round(point["a"], 6), "b": round(point["b"], 6)},
        "disagreement": {"a": d_a, "b": d_b},
        "gains": gains,
        "product": gains["a"] * gains["b"],
        "ratios": {"a": gains["a"] / span_a, "b": gains["b"] / span_b},
        "ideal": {"a": ideal_a, "b": ideal_b},
        "onFrontier": any(
            abs(p["a"] - point["a"]) < 1e-9 and abs(p["b"] - point["b"]) < 1e-9 for p in pareto
        ),
    }


def nash_bargaining(frontier, disagreement):
    """Nash solution: maximise the product of gains over the frontier."""
    pareto = pareto_frontier(frontier)
    if not pareto:
        return None
    d_a, d_b = float(disagreement["a"]), float(disagreement["b"])
    best = None

    def consider(point):
        nonlocal best
        ga = point["a"] - d_a
        gb = point["b"] - d_b
        if ga <= 0 or gb <= 0:
            return
        product = ga * gb
        if (
            best is None
            or product > best["product"] + 1e-12
            or (abs(product - best["product"]) <= 1e-12 and point["b"] > best["point"]["b"])
        ):
            best = {"point": {"a": point["a"], "b": point["b"]}, "product": product}

    for point in pareto:
        consider(point)
    for i in range(1, len(pareto)):
        p, q = pareto[i - 1], pareto[i]
        da, db = p["a"] - d_a, p["b"] - d_b
        ea, eb = q["a"] - d_a, q["b"] - d_b
        quadratic = (ea - da) * (eb - db)
        linear = da * (eb - db) + db * (ea - da)
        if abs(quadratic) < 1e-12:
            continue
        t = -linear / (2 * quadratic)
        if 0 < t < 1:
            consider({"a": da + t * (ea - da) + d_a, "b": db + t * (eb - db) + d_b})
    if best is None:
        return None
    return _bargain_result("nash", best["point"], disagreement, pareto)


def kalai_smorodinsky(frontier, disagreement):
    """Kalai-Smorodinsky: equalise ideal-gain fractions on the frontier."""
    pareto = pareto_frontier(frontier)
    if not pareto:
        return None
    d_a, d_b = float(disagreement["a"]), float(disagreement["b"])
    ideal_a = max(p["a"] for p in pareto)
    ideal_b = max(p["b"] for p in pareto)
    span_a = ideal_a - d_a
    span_b = ideal_b - d_b
    if span_a <= 1e-12 or span_b <= 1e-12:
        return None
    for i in range(1, len(pareto)):
        p, q = pareto[i - 1], pareto[i]
        delta_a = q["a"] - p["a"]
        delta_b = q["b"] - p["b"]
        det = span_a * -delta_b - span_b * -delta_a
        if abs(det) < 1e-12:
            continue
        rhs_a = p["a"] - d_a
        rhs_b = p["b"] - d_b
        s = (rhs_a * -delta_b - rhs_b * -delta_a) / det
        t = (span_a * rhs_b - span_b * rhs_a) / det
        if s > 0 and s <= 1 + 1e-9 and t >= -1e-9 and t <= 1 + 1e-9:
            point = {"a": d_a + s * span_a, "b": d_b + s * span_b}
            return _bargain_result("kalai-smorodinsky", point, disagreement, pareto)
    return None


def weighted_nash_bargaining(frontier, disagreement, weights=(1.0, 1.0)):
    """Weighted Nash solution: maximise Π (u_i − d_i)^α_i on the frontier.

    Mirrors weightedNashBargaining in src/sim/diplomacyBargaining.ts.
    """
    alpha, beta = float(weights[0]), float(weights[1])
    if not (math.isfinite(alpha) and math.isfinite(beta)) or alpha <= 0 or beta <= 0:
        raise ValueError("Nash weights must be positive and finite")
    pareto = pareto_frontier(frontier)
    if not pareto:
        return None
    d_a, d_b = float(disagreement["a"]), float(disagreement["b"])
    best = None

    def consider(point):
        nonlocal best
        ga = point["a"] - d_a
        gb = point["b"] - d_b
        if ga <= 0 or gb <= 0:
            return
        score = alpha * math.log(ga) + beta * math.log(gb)
        if best is None or score > best["score"] + 1e-12:
            best = {"point": {"a": point["a"], "b": point["b"]}, "score": score}

    for point in pareto:
        consider(point)
    for i in range(1, len(pareto)):
        da = pareto[i - 1]["a"] - d_a
        db = pareto[i - 1]["b"] - d_b
        step_a = pareto[i]["a"] - pareto[i - 1]["a"]
        step_b = pareto[i]["b"] - pareto[i - 1]["b"]
        denominator = step_a * step_b * (alpha + beta)
        if abs(denominator) < 1e-15:
            continue
        t = -(alpha * step_a * db + beta * step_b * da) / denominator
        if 0 < t < 1:
            consider({"a": da + t * step_a + d_a, "b": db + t * step_b + d_b})
    if best is None:
        return None
    result = _bargain_result("weighted-nash", best["point"], disagreement, pareto)
    result["weights"] = {"a": alpha, "b": beta}
    return result


def richardson_system(alpha, beta, k, l, g, h):
    """Linear arms-race system; stable iff det(J) = alpha*beta - k*l > 0."""
    det = alpha * beta - k * l
    trace = -(alpha + beta)
    disc = max(0.0, trace * trace - 4 * det)
    root = math.sqrt(disc)
    eigenvalues = ((trace + root) / 2.0, (trace - root) / 2.0)
    stable = det > 1e-9 and trace < 0
    if abs(det) < 1e-9:
        equilibrium = (float("inf"), float("inf"))
    else:
        equilibrium = ((k * h + beta * g) / det, (alpha * h + l * g) / det)
    return {
        "stable": stable,
        "margin": round(det, 6),
        "equilibrium": [round(equilibrium[0], 6), round(equilibrium[1], 6)],
        "eigenvalues": [round(eigenvalues[0], 6), round(eigenvalues[1], 6)],
    }


def solve_diplomacy(factions, fixed=None):
    fixed = fixed or {}
    actions = {f["id"]: fixed.get(f["id"], "neutral") for f in factions}
    seen = set()
    equilibrium = False
    rounds = 0
    for round_index in range(24):
        rounds = round_index + 1
        key = "|".join("{0}:{1}".format(f["id"], actions[f["id"]]) for f in factions)
        if key in seen:
            break
        seen.add(key)
        changed = False
        for f in factions:
            if f["id"] in fixed:
                continue
            best = actions[f["id"]]
            best_u = float("-inf")
            for action in ACTION_ORDER:
                candidate = dict(actions)
                candidate[f["id"]] = action
                u = utility(f["id"], candidate, factions, fixed)
                if u > best_u + 1e-9:
                    best_u = u
                    best = action
            if best != actions[f["id"]]:
                actions[f["id"]] = best
                changed = True
        if not changed:
            equilibrium = True
            break
    grouped = {}
    for f in factions:
        grouped.setdefault(actions[f["id"]], []).append(f["id"])
    blocs = [
        {"action": action, "members": members}
        for action, members in sorted(grouped.items(), key=lambda kv: -len(kv[1]))
    ]
    return {
        "actions": actions,
        "utilities": utilities(actions, factions, fixed),
        "blocs": blocs,
        "equilibrium": equilibrium,
        "rounds": rounds,
        "engine": "python",
    }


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
        self._send(200, {"engine": "python", "endpoint": "diplomacy_solver", "status": "ok"})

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
        factions = data.get("factions") or []
        if not isinstance(factions, list) or len(factions) > 32:
            self._send(422, {"error": "factions must be a list of at most 32"})
            return
        for f in factions:
            if not isinstance(f, dict) or not f.get("id"):
                self._send(422, {"error": "each faction needs an id"})
                return
        fixed = data.get("fixed") or {}
        if not isinstance(fixed, dict):
            self._send(422, {"error": "fixed must be an object"})
            return
        for faction_id, action in fixed.items():
            if action not in ACTION_ORDER:
                self._send(422, {"error": "invalid action for {0}".format(faction_id)})
                return
        result = solve_diplomacy(factions, fixed)
        try:
            lam = float(data.get("lambda") or 2.0)
        except (TypeError, ValueError):
            lam = 2.0
        result["qre"] = solve_qre(factions, lam)
        raw_richardson = data.get("richardson") if isinstance(data.get("richardson"), dict) else {}
        richardson_params = {}
        for key, default in (
            ("alpha", 0.35), ("beta", 0.4), ("k", 0.25), ("l", 0.22), ("g", 0.1), ("h", 0.1)
        ):
            try:
                richardson_params[key] = float(raw_richardson.get(key, default))
            except (TypeError, ValueError):
                richardson_params[key] = default
        result["richardson"] = richardson_system(**richardson_params)
        bargaining = data.get("bargaining")
        if isinstance(bargaining, dict):
            try:
                frontier = bargaining.get("frontier") or []
                disagreement = bargaining.get("disagreement") or {"a": 0, "b": 0}
                result["bargaining"] = {
                    "pareto": pareto_frontier(frontier),
                    "nash": nash_bargaining(frontier, disagreement),
                    "kalaiSmorodinsky": kalai_smorodinsky(frontier, disagreement),
                    "weightedNash": weighted_nash_bargaining(
                        frontier, disagreement, bargaining.get("weights") or [1.0, 1.0]
                    ),
                }
            except (TypeError, ValueError, KeyError, AttributeError) as exc:
                result["bargaining"] = {"error": str(exc)}
        observations = data.get("observations")
        if isinstance(observations, dict):
            try:
                result["calibration"] = calibrate_logit_lambda(
                    observations.get("utilities") or [],
                    observations.get("counts") or [],
                )
            except (TypeError, ValueError) as exc:
                result["calibration"] = {"error": str(exc)}
        self._send(200, result)

    def log_message(self, fmt, *args):
        return
