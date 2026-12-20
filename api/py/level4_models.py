"""Level 4 cliodynamics, climate, demographic and information-theory models.

Mirrors src/sim/modelsCliodynamics.ts. Pure standard library so the same file
runs under pytest and as a Vercel Python Function.
"""

import json
import math
import random
import zlib
from http.server import BaseHTTPRequestHandler

MAX_SERIES = 240


def _rk4_step(system, state, dt):
    k1 = system(state)
    k2 = system([x + dt / 2 * k for x, k in zip(state, k1)])
    k3 = system([x + dt / 2 * k for x, k in zip(state, k2)])
    k4 = system([x + dt * k for x, k in zip(state, k3)])
    return [x + dt / 6 * (a + 2 * b + 2 * c + d) for x, a, b, c, d in zip(state, k1, k2, k3, k4)]


def _normalize(values):
    cleaned = [max(0.0, float(v)) if math.isfinite(float(v)) else 0.0 for v in values]
    total = sum(cleaned)
    if total <= 0:
        return [0.0 for _ in cleaned]
    return [v / total for v in cleaned]


# ---------- 25 · Turchin SDT PSI ODE ----------


def sdt_psi_ode(p=None):
    p = p or {}
    elite_growth = float(p.get("eliteGrowth", 0.03))
    tech = float(p.get("tech", 0.02))
    offices = max(1.0, float(p.get("offices", 10)))
    fiscal = max(0.01, float(p.get("fiscal", 1.2)))
    capacity = max(1.0, float(p.get("capacity", 1200)))
    years = max(0, int(p.get("years", 80)))
    state = [
        max(1.0, float(p.get("population", 1000))),
        max(0.0, float(p.get("elites", 50))),
        max(0.1, float(p.get("wage", 1.0))),
    ]

    def psi(s):
        raw = (s[0] / max(0.1, s[2])) * (s[1] / offices) * fiscal
        return raw / (1.0 + raw)

    def system(s):
        n, e, _w = s
        return [
            0.02 * n * (1 - n / capacity),
            elite_growth * e * (1 - e / (0.3 * n + 1)),
            tech - 0.05 * (n / capacity) - 0.01 * (e / max(1.0, n)),
        ]

    trajectory = []
    peak, peak_year = 0.0, 0
    for year in range(years + 1):
        value = psi(state)
        trajectory.append(round(value, 6))
        if value > peak:
            peak, peak_year = value, year
        if year < years:
            state = _rk4_step(system, state, 1.0)
    return {"trajectory": trajectory, "peak": round(peak, 6), "peakYear": peak_year, "hazard": round(peak, 6)}


# ---------- 26 · Stommel hysteresis ----------


def stommel_hysteresis(p=None):
    p = p or {}
    a = max(0.05, float(p.get("coupling", 1.2)))
    span = float(p.get("range", 2.0))
    resolution = max(10, int(p.get("resolution", 80)))

    def relax(forcing, start):
        x = start
        for _ in range(400):
            x += (forcing + a * x - x ** 3) * 0.05
        return x

    x = relax(-span, -math.sqrt(a))
    tipping_up, jumped_up = span, False
    for k in range(resolution + 1):
        forcing = -span + 2 * span * k / resolution
        nxt = relax(forcing, x)
        if not jumped_up and abs(nxt - x) > 0.35:
            tipping_up, jumped_up = forcing, True
        x = nxt

    x = relax(span, math.sqrt(a))
    tipping_down, jumped_down = -span, False
    for k in range(resolution, -1, -1):
        forcing = -span + 2 * span * k / resolution
        nxt = relax(forcing, x)
        if not jumped_down and abs(nxt - x) > 0.35:
            tipping_down, jumped_down = forcing, True
        x = nxt

    return {
        "tippingUp": round(tipping_up, 6),
        "tippingDown": round(tipping_down, 6),
        "width": round(tipping_up - tipping_down, 6),
        "analyticWidth": round(4 * (a / 3) ** 1.5, 6),
    }


# ---------- 27 · Malthus-Boserup ----------


def malthus_boserup_ode(p=None):
    p = p or {}
    growth = float(p.get("growth", 0.02))
    innovation = float(p.get("innovation", 0.0005))
    mortality = float(p.get("mortality", 0.01))
    carrying_base = max(1.0, float(p.get("carryingBase", 1000)))
    tech = float(p.get("tech", 500))
    years = max(0, int(p.get("years", 60)))
    state = [max(1.0, float(p.get("population", 1000))), max(0.1, float(p.get("productivity", 1.0)))]

    def system(s):
        n, prod = s
        carrying = max(1.0, carrying_base + tech * prod)
        overshoot = 0.02 * n * (1 - carrying / n) if n > carrying else 0.0
        return [
            growth * n * (1 - n / carrying) - overshoot,
            innovation * n - mortality * prod,
        ]

    population, productivity = [], []
    famine = False
    for year in range(years + 1):
        population.append(round(state[0], 4))
        productivity.append(round(state[1], 6))
        carrying = max(1.0, carrying_base + tech * state[1])
        if state[0] > carrying * 1.05:
            famine = True
        if year < years:
            state = _rk4_step(system, state, 1.0)
    return {"population": population, "productivity": productivity, "peak": max(population), "famine": famine}


# ---------- 28 · SIR-V metapopulation ----------


def sirv_metapopulation(p=None):
    p = p or {}
    patches = [
        {"s": float(x.get("s", 9000)), "i": float(x.get("i", 0)), "r": float(x.get("r", 0)), "v": float(x.get("v", 0))}
        for x in (p.get("patches") or [{"s": 9990, "i": 10}, {"s": 10000}])
    ]
    mobility = p.get("mobility") or [[0, 1], [1, 0]]
    beta = float(p.get("beta", 0.55))
    gamma = float(p.get("gamma", 0.12))
    nu = float(p.get("nu", 0.01))
    tau = float(p.get("tau", 0.005))
    days = max(1, int(p.get("days", 120)))
    dt = max(0.05, float(p.get("dt", 0.5)))
    initial_s = sum(x["s"] for x in patches) or 1.0
    initial_total = sum(x["s"] + x["i"] + x["r"] + x["v"] for x in patches)
    series = []
    peak = 0.0
    steps = int(days / dt)
    for _ in range(steps):
        incoming = [
            sum((mobility[j][i] if i < len(mobility[j]) else 0.0) * patches[j]["i"] for j in range(len(patches)))
            for i in range(len(patches))
        ]
        outgoing = [sum(mobility[i]) if i < len(mobility) else 0.0 for i in range(len(patches))]
        updated = []
        for i, pt in enumerate(patches):
            n = max(1.0, pt["s"] + pt["i"] + pt["r"] + pt["v"])
            infection = beta * pt["s"] * pt["i"] / n
            recovery = gamma * pt["i"]
            vaccination = nu * pt["s"]
            waning = tau * pt["r"]
            migration = incoming[i] - pt["i"] * outgoing[i]
            updated.append(
                {
                    "s": max(0.0, pt["s"] - (infection + vaccination) * dt),
                    "i": max(0.0, pt["i"] + (infection - recovery + migration) * dt),
                    "r": max(0.0, pt["r"] + (recovery - waning) * dt),
                    "v": max(0.0, pt["v"] + (vaccination + waning) * dt),
                }
            )
        patches = updated
        infectious = sum(x["i"] for x in patches)
        peak = max(peak, infectious)
        series.append([round(x["i"], 6) for x in patches])
    final_total = sum(x["s"] + x["i"] + x["r"] + x["v"] for x in patches)
    final_s = sum(x["s"] for x in patches)
    return {
        "peak": round(peak, 6),
        "attack": round(min(1.0, max(0.0, (initial_s - final_s) / initial_s)), 6),
        "conserved": abs(final_total - initial_total) <= 1e-6 * max(1.0, initial_total),
        "series": series[-MAX_SERIES:],
        "vaccinated": [round(x["v"], 6) for x in patches],
    }


# ---------- 29 · Hawkes ----------


def hawkes_expected(base, alpha, beta, horizon):
    branching = alpha / beta if beta > 0 else 0.0
    stable = branching < 1
    return {
        "branching": round(branching, 6),
        "expected": round(base * horizon / (1 - branching), 6) if stable else float("inf"),
        "stable": stable,
    }


def hawkes_simulate(base, alpha, beta, horizon, seed, max_events=3000):
    rnd = random.Random(seed)
    branching = min(0.97, max(0.0, alpha / beta)) if beta > 0 else 0.0
    events = [rnd.random() * horizon for _ in range(_poisson(rnd, max(0.0, base) * max(0.0, horizon)))]
    queue = list(events)
    while queue and len(events) < max_events:
        parent = queue.pop(0)
        for _ in range(_poisson(rnd, branching)):
            child = parent - math.log(max(1e-9, 1 - rnd.random())) / max(1e-9, beta)
            if child < horizon:
                events.append(child)
                queue.append(child)
    return sorted(events)


def _poisson(rnd, mean):
    if mean <= 0:
        return 0
    if mean > 30:
        gaussian = math.sqrt(-2 * math.log(max(1e-12, rnd.random()))) * math.cos(2 * math.pi * rnd.random())
        return max(0, int(round(mean + math.sqrt(mean) * gaussian)))
    limit = math.exp(-mean)
    k, product = 0, 1.0
    while True:
        k += 1
        product *= rnd.random()
        if product <= limit:
            return k - 1


def estimate_branching(event_count, base, horizon):
    if event_count <= 0 or horizon <= 0:
        return 0.0
    mean_rate = event_count / horizon
    if mean_rate <= base:
        return 0.0
    return min(0.99, max(0.0, 1 - base / mean_rate))


# ---------- 30 · HMM regime switching ----------


def _gaussian(mean, variance, x):
    v = max(1e-9, variance)
    return math.exp(-((x - mean) ** 2) / (2 * v)) / math.sqrt(2 * math.pi * v)


def hmm_fit(observations, state_count=4, iterations=12):
    obs = [float(x) for x in observations]
    n = len(obs)
    if n == 0:
        return {"path": [], "means": [], "variances": [], "transition": [], "logLikelihood": float("-inf"), "history": []}
    k = max(2, min(int(state_count), n))
    ordered = sorted(obs)
    mean = sum(obs) / n
    global_var = max(1e-6, sum((x - mean) ** 2 for x in obs) / n)
    means = [ordered[min(n - 1, int((i + 0.5) * n / k))] for i in range(k)]
    variances = [global_var] * k
    pi = [1.0 / k] * k
    transition = [[0.7 if i == j else 0.3 / (k - 1) for j in range(k)] for i in range(k)]
    history = []
    for _ in range(max(0, int(iterations))):
        alpha, scales = [], []
        for t in range(n):
            row = []
            for i in range(k):
                prior = pi[i] if t == 0 else sum(alpha[t - 1][j] * transition[j][i] for j in range(k))
                row.append(prior * _gaussian(means[i], variances[i], obs[t]))
            scale = sum(row) or 1e-300
            scales.append(scale)
            alpha.append([x / scale for x in row])
        history.append(sum(math.log(x) for x in scales))
        beta = [[1.0] * k for _ in range(n)]
        for t in range(n - 2, -1, -1):
            for i in range(k):
                beta[t][i] = sum(
                    transition[i][j] * _gaussian(means[j], variances[j], obs[t + 1]) * beta[t + 1][j]
                    for j in range(k)
                ) / scales[t + 1]
        gamma = []
        for t in range(n):
            raw = [alpha[t][i] * beta[t][i] for i in range(k)]
            total = sum(raw) or 1.0
            gamma.append([x / total for x in raw])
        xi_sum = [[0.0] * k for _ in range(k)]
        for t in range(n - 1):
            xi = [[0.0] * k for _ in range(k)]
            denominator = 0.0
            for i in range(k):
                for j in range(k):
                    value = alpha[t][i] * transition[i][j] * _gaussian(means[j], variances[j], obs[t + 1]) * beta[t + 1][j]
                    xi[i][j] = value
                    denominator += value
            for i in range(k):
                for j in range(k):
                    xi_sum[i][j] += xi[i][j] / (denominator or 1.0)
        pi = gamma[0]
        transition = [
            [x / (sum(row) or 1.0) for x in row] for row in xi_sum
        ]
        for i in range(k):
            weight = sum(row[i] for row in gamma) or 1.0
            means[i] = sum(row[i] * obs[t] for t, row in enumerate(gamma)) / weight
            variances[i] = max(1e-6, sum(row[i] * (obs[t] - means[i]) ** 2 for t, row in enumerate(gamma)) / weight)

    delta, psi = [], []
    for t in range(n):
        d, back = [-1e300] * k, [0] * k
        for i in range(k):
            emission = math.log(max(1e-300, _gaussian(means[i], variances[i], obs[t])))
            if t == 0:
                d[i] = math.log(max(1e-300, pi[i])) + emission
            else:
                best, best_state = -1e300, 0
                for j in range(k):
                    value = delta[t - 1][j] + math.log(max(1e-300, transition[j][i]))
                    if value > best:
                        best, best_state = value, j
                d[i] = best + emission
                back[i] = best_state
        delta.append(d)
        psi.append(back)
    last = max(range(k), key=lambda i: delta[n - 1][i])
    path = [0] * n
    path[n - 1] = last
    for t in range(n - 2, -1, -1):
        path[t] = psi[t + 1][path[t + 1]]
    return {
        "path": path,
        "means": [round(x, 6) for x in means],
        "variances": [round(x, 6) for x in variances],
        "transition": [[round(x, 6) for x in row] for row in transition],
        "logLikelihood": round(history[-1], 6) if history else float("-inf"),
        "history": [round(x, 6) for x in history],
    }


# ---------- 31 · JS divergence & NCD ----------


def entropy(p):
    values = _normalize(p)
    return -sum(x * math.log(x) for x in values if x > 0)


def js_divergence(p, q):
    pp, qq = _normalize(p), _normalize(q)
    n = max(len(pp), len(qq))
    pp = pp + [0.0] * (n - len(pp))
    qq = qq + [0.0] * (n - len(qq))
    m = [(x + y) / 2 for x, y in zip(pp, qq)]
    return max(0.0, entropy(m) - (entropy(pp) + entropy(qq)) / 2)


def compression_length(text):
    return len(zlib.compress(text.encode("utf-8"), 6))


def normalized_compression_distance(a, b):
    ca, cb, cab = compression_length(a), compression_length(b), compression_length(a + b)
    lo, hi = min(ca, cb), max(ca, cb)
    if hi == 0:
        return 0.0
    return max(0.0, min(1.2, (cab - lo) / hi))


# ---------- 32 · Leontief ----------


def leontief_inverse(a):
    n = len(a)
    aug = [
        [(1.0 if i == j else 0.0) - (a[i][j] if j < len(a[i]) else 0.0) for j in range(n)]
        + [1.0 if i == j else 0.0 for j in range(n)]
        for i in range(n)
    ]
    for col in range(n):
        pivot = max(range(col, n), key=lambda row: abs(aug[row][col]))
        if abs(aug[pivot][col]) < 1e-12:
            continue
        aug[col], aug[pivot] = aug[pivot], aug[col]
        divisor = aug[col][col]
        aug[col] = [x / divisor for x in aug[col]]
        for row in range(n):
            if row == col:
                continue
            factor = aug[row][col]
            if abs(factor) < 1e-15:
                continue
            aug[row] = [x - factor * y for x, y in zip(aug[row], aug[col])]
    return [row[n:] for row in aug]


def leontief_shock(a, final_demand):
    inverse = leontief_inverse(a)
    output = [sum(v * (final_demand[j] if j < len(final_demand) else 0.0) for j, v in enumerate(row)) for row in inverse]
    multipliers = [sum(row) for row in inverse]
    return {"output": [round(x, 6) for x in output], "total": round(sum(output), 6), "multipliers": [round(x, 6) for x in multipliers]}


# ---------- 33 · Lotka-Volterra ----------


def lotka_volterra(p=None):
    p = p or {}
    alpha = float(p.get("alpha", 0.6))
    beta = float(p.get("beta", 0.015))
    delta = float(p.get("delta", 0.008))
    gamma = float(p.get("gamma", 0.3))
    dt = float(p.get("dt", 0.01))
    steps = max(1, min(5000, int(p.get("steps", 800))))
    state = [max(1e-6, float(p.get("prey", 40))), max(1e-6, float(p.get("predator", 12)))]

    def system(s):
        return [alpha * s[0] - beta * s[0] * s[1], delta * s[0] * s[1] - gamma * s[1]]

    def invariant(s):
        return delta * s[0] - gamma * math.log(max(1e-9, s[0])) + beta * s[1] - alpha * math.log(max(1e-9, s[1]))

    prey, predator, invariants = [state[0]], [state[1]], [invariant(state)]
    for _ in range(steps):
        state = [max(1e-9, x) for x in _rk4_step(system, state, dt)]
        prey.append(state[0])
        predator.append(state[1])
        invariants.append(invariant(state))
    mean = sum(invariants) / len(invariants)
    return {
        "prey": [round(x, 6) for x in prey],
        "predator": [round(x, 6) for x in predator],
        "equilibrium": [round(gamma / max(1e-9, delta), 6), round(alpha / max(1e-9, beta), 6)],
        "amplitude": round((max(prey) - min(prey)) / 2, 6),
        "invariantVariation": round(max(abs(x - mean) for x in invariants), 9),
    }


# ---------- 34 · PageRank / RWR ----------


def pagerank(weights, damping=0.85, restart=None, iterations=200, tolerance=1e-12):
    n = len(weights)
    if n == 0:
        return []
    base = _normalize(restart) if restart else [1.0 / n] * n
    outgoing = [sum(max(0.0, w) for w in row) for row in weights]
    rank = list(base)
    for _ in range(iterations):
        nxt = []
        for i in range(n):
            inflow = 0.0
            for j in range(n):
                if outgoing[j] > 0:
                    inflow += rank[j] * max(0.0, weights[j][i]) / outgoing[j]
                else:
                    inflow += rank[j] * base[i]
            nxt.append((1 - damping) * base[i] + damping * inflow)
        delta = sum(abs(x - y) for x, y in zip(nxt, rank))
        rank = nxt
        if delta < tolerance:
            break
    return [round(x, 9) for x in _normalize(rank)]


# ---------- aggregate solver ----------


def solve_level4(data=None):
    data = data or {}
    observations = data.get("observations") or [10, 10.5, 22, 21.8, 35, 34.9, 48, 47.5, 10.2, 22.1]
    p_text = data.get("textA") or "the atlas chronicle records the road"
    q_text = data.get("textB") or "zzzz qqqq xxxx vvvv"
    hawkes_events = hawkes_simulate(0.5, 0.5, 1.0, 200, int(data.get("seed", 3)))
    return {
        "engine": "python",
        "sdt": sdt_psi_ode(data.get("sdt")),
        "stommel": stommel_hysteresis(data.get("stommel")),
        "malthus": malthus_boserup_ode(data.get("malthus")),
        "sirv": sirv_metapopulation(data.get("sirv")),
        "hawkes": {
            "expected": hawkes_expected(0.5, 0.5, 1.0, 200),
            "events": len(hawkes_events),
            "estimate": round(estimate_branching(len(hawkes_events), 0.5, 200), 6),
        },
        "hmm": hmm_fit(observations, 4, 12),
        "information": {
            "js": round(js_divergence([0.7, 0.2, 0.1], [0.2, 0.3, 0.5]), 6),
            "ncd": round(normalized_compression_distance(p_text, q_text), 6),
        },
        "leontief": leontief_shock([[0.2, 0.1], [0.15, 0.25]], [10, 5]),
        "lotka": lotka_volterra(data.get("lotka")),
        "pagerank": pagerank([[0, 1, 0], [0, 0, 1], [1, 0, 1]]),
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
        self._send(200, {"engine": "python", "endpoint": "level4_models", "status": "ok", "models": 10})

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
        try:
            self._send(200, solve_level4(data))
        except (TypeError, ValueError, ZeroDivisionError):
            self._send(400, {"error": "invalid numeric input"})

    def log_message(self, fmt, *args):
        return
