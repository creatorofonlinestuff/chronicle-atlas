"""Historical counterfactual and economic elasticity engine.

Pure standard library so it runs identically in tests and on Vercel.
"""

import json
from http.server import BaseHTTPRequestHandler

MAX_DECISIONS = 40
MAX_YEARS = 120


def trade_elasticity(volume, tariff_pct, distance_km):
    """Constant-elasticity style trade response: higher tariffs and distance shrink volume."""
    volume = max(0.0, float(volume))
    tariff_pct = max(0.0, float(tariff_pct))
    distance_km = max(0.0, float(distance_km))
    tariff_factor = max(0.05, 1.0 - 0.012 * tariff_pct)
    distance_factor = 1.0 / (1.0 + distance_km / 2500.0)
    return round(volume * tariff_factor * distance_factor, 2)


def urbanization_curve(pop0, years, prosperity, monsoon=1.0):
    """Compounding urbanization with a prosperity and rainfall drag/lift."""
    pop0 = max(0.0, float(pop0))
    years = max(0, min(MAX_YEARS, int(years)))
    prosperity = min(100.0, max(0.0, float(prosperity)))
    monsoon = min(2.0, max(0.2, float(monsoon)))
    rate = 0.012 + prosperity / 10000.0
    curve = []
    for y in range(years + 1):
        pop = pop0 * (1.0 + rate) ** y * (0.9 + 0.2 * monsoon)
        curve.append(round(pop, 1))
    return curve


def causal_chain(scenario, decisions, metrics, monsoon=1.0):
    """Structured, deterministic causal summary of a counterfactual branch."""
    chain = []
    safe = [d for d in decisions if isinstance(d, dict)][-4:]
    for d in safe:
        chain.append(
            "{year} · {title} → {option}.".format(
                year=d.get("year", "?"),
                title=d.get("title", "Decision"),
                option=d.get("option", "alternate path"),
            )
        )
    trade = float(metrics.get("trade") or 0)
    water = float(metrics.get("water") or 0.4)
    if monsoon < 0.7 or water > 0.6:
        chain.append(
            "Monsoon stress propagates: lowered river capacity raises famine risk in downstream provinces."
        )
    elif monsoon > 1.25 or water < 0.25:
        chain.append(
            "Flood surplus raises river capacity but overwhelms embankments, rail beds and canal headworks."
        )
    else:
        chain.append("Monsoon within tolerance; corridor bottlenecks, not water, dominate the ledger.")
    chain.append(
        "Aggregate trade index {trade:.1f}; elasticity suggests the next 5% tariff step moves volume by {step:.1f}.".format(
            trade=trade, step=trade_elasticity(trade, 5, 400)
        )
    )
    chain.append("Scenario: {scenario}. Chain is deterministic for identical inputs.".format(scenario=scenario))
    return chain


def _read_json(handler):
    length = int(handler.headers.get("Content-Length") or 0)
    if length > 512_000:
        raise ValueError("payload too large")
    raw = handler.rfile.read(length) if length else b"{}"
    return json.loads(raw or b"{}")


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
        self._send(200, {"engine": "python", "endpoint": "counterfactual", "status": "ok"})

    def do_POST(self):
        try:
            data = _read_json(self)
        except (ValueError, json.JSONDecodeError):
            self._send(400, {"error": "invalid JSON payload"})
            return
        if not isinstance(data, dict):
            self._send(422, {"error": "payload must be an object"})
            return
        decisions = data.get("decisions") or []
        if not isinstance(decisions, list) or len(decisions) > MAX_DECISIONS:
            self._send(422, {"error": "decisions must be a list of at most 40"})
            return
        metrics = data.get("metrics") or {}
        if not isinstance(metrics, dict):
            self._send(422, {"error": "metrics must be an object"})
            return
        try:
            years = int(data.get("years") or 25)
            monsoon = float(data.get("monsoon") or 1.0)
            population = float(data.get("population") or 1000)
            result = {
                "elasticity": trade_elasticity(
                    metrics.get("trade") or 100,
                    metrics.get("tariffPct") or 5,
                    metrics.get("distanceKm") or 400,
                ),
                "urbanization": urbanization_curve(
                    population, years, metrics.get("prosperity") or 55, monsoon
                ),
                "causalChain": causal_chain(
                    str(data.get("scenario") or "the Atlas"), decisions, metrics, monsoon
                ),
                "engine": "python",
            }
        except (TypeError, ValueError):
            self._send(400, {"error": "invalid numeric input"})
            return
        self._send(200, result)

    def log_message(self, fmt, *args):
        return
