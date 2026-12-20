import math
import random

import level4_models as m


# ---------- 25 · SDT PSI ----------


def test_sdt_trajectory_is_bounded_and_deterministic():
    base = {"population": 1000, "elites": 50, "wage": 1, "capacity": 1200, "offices": 10, "fiscal": 1.2, "years": 80}
    res = m.sdt_psi_ode(base)
    assert len(res["trajectory"]) == 81
    assert all(0 <= x <= 1 for x in res["trajectory"])
    assert res == m.sdt_psi_ode(base)
    assert 0 <= res["peakYear"] <= 80


def test_sdt_elite_overproduction_raises_peak():
    base = {"population": 1000, "elites": 50, "wage": 1, "capacity": 1200, "offices": 10, "fiscal": 1.2, "years": 80}
    calm = m.sdt_psi_ode({**base, "eliteGrowth": 0.01})
    stressed = m.sdt_psi_ode({**base, "eliteGrowth": 0.06})
    assert stressed["peak"] >= calm["peak"]


# ---------- 26 · Stommel ----------


def test_stommel_has_hysteresis():
    res = m.stommel_hysteresis({"coupling": 1.2})
    assert res["tippingUp"] > res["tippingDown"]
    assert res["width"] > 0


def test_stommel_matches_analytic_width():
    res = m.stommel_hysteresis({"coupling": 1.2, "resolution": 120})
    assert abs(res["width"] - res["analyticWidth"]) < 0.25


def test_stommel_widens_with_coupling():
    assert m.stommel_hysteresis({"coupling": 1.6})["width"] > m.stommel_hysteresis({"coupling": 0.8})["width"]


# ---------- 27 · Malthus-Boserup ----------


def test_malthus_parallel_histories():
    res = m.malthus_boserup_ode({"population": 1000, "productivity": 1, "growth": 0.02, "innovation": 0.0005, "mortality": 0.01, "carryingBase": 1000, "tech": 500, "years": 60})
    assert len(res["population"]) == 61
    assert len(res["productivity"]) == 61
    assert all(x >= 0 for x in res["population"])


def test_malthus_innovation_raises_peak():
    base = {"population": 1000, "productivity": 1, "growth": 0.02, "mortality": 0.01, "carryingBase": 1000, "tech": 500, "years": 60}
    assert m.malthus_boserup_ode({**base, "innovation": 0.002})["peak"] > m.malthus_boserup_ode({**base, "innovation": 0.0001})["peak"]


def test_malthus_flags_famine_on_overshoot():
    res = m.malthus_boserup_ode({"population": 1200, "carryingBase": 500, "tech": 0, "growth": 0.04})
    assert res["famine"] is True


# ---------- 28 · SIR-V ----------


def sirv_base():
    return {
        "patches": [{"s": 9990, "i": 10}, {"s": 10000}, {"s": 8000}],
        "mobility": [[0, 0.5, 0.5], [0.5, 0, 0.5], [0.5, 0.5, 0]],
        "beta": 0.6,
        "gamma": 0.1,
        "nu": 0.01,
        "tau": 0.005,
        "days": 120,
        "dt": 0.5,
    }


def test_sirv_conserves_and_peaks():
    res = m.sirv_metapopulation(sirv_base())
    assert res["conserved"] is True
    assert res["peak"] > 10
    assert 0 < res["attack"] <= 1


def test_sirv_mobility_spreads_infection():
    spread = m.sirv_metapopulation(sirv_base())
    assert max(row[1] for row in spread["series"]) > 0
    isolated = m.sirv_metapopulation({**sirv_base(), "mobility": [[0, 0, 0], [0, 0, 0], [0, 0, 0]]})
    assert max(row[1] for row in isolated["series"]) == 0


def test_sirv_vaccination_rate_increases_coverage():
    low = sum(m.sirv_metapopulation(sirv_base())["vaccinated"])
    high = sum(m.sirv_metapopulation({**sirv_base(), "nu": 0.05})["vaccinated"])
    assert high > low


# ---------- 29 · Hawkes ----------


def test_hawkes_expected_and_stability():
    res = m.hawkes_expected(1, 0.4, 1, 100)
    assert abs(res["branching"] - 0.4) < 1e-9
    assert abs(res["expected"] - 100 / 0.6) < 1e-6
    assert res["stable"] is True
    assert m.hawkes_expected(1, 2, 1, 100)["stable"] is False


def test_hawkes_simulation_is_deterministic_and_recovers_branching():
    first = m.hawkes_simulate(0.5, 0.5, 1, 200, 3)
    second = m.hawkes_simulate(0.5, 0.5, 1, 200, 3)
    assert first == second
    assert abs(m.estimate_branching(len(first), 0.5, 200) - 0.5) < 0.2


def test_hawkes_zero_branching_when_events_equal_background():
    assert m.estimate_branching(100, 0.5, 200) == 0


# ---------- 30 · HMM ----------


def test_hmm_recovers_synthetic_regimes():
    rnd = random.Random(42)
    clusters = [10, 22, 35, 48]
    observations = [clusters[i % 4] + (rnd.random() - 0.5) * 2 for i in range(64)]
    res = m.hmm_fit(observations, 4, 15)
    means = sorted(res["means"])
    for expected, got in zip(clusters, means):
        assert abs(expected - got) < 5
    assert len(res["path"]) == len(observations)
    assert res["history"][-1] > res["history"][0]


def test_hmm_is_deterministic():
    obs = [1, 1.1, 5, 5.2, 1.2, 5.1, 9, 9.1, 5, 1]
    assert m.hmm_fit(obs, 3, 5) == m.hmm_fit(obs, 3, 5)


# ---------- 31 · JS / NCD ----------


def test_js_properties():
    assert abs(m.js_divergence([0.5, 0.5], [0.5, 0.5])) < 1e-12
    p, q = [0.7, 0.2, 0.1], [0.2, 0.3, 0.5]
    assert abs(m.js_divergence(p, q) - m.js_divergence(q, p)) < 1e-12
    assert 0 < m.js_divergence(p, q) <= math.log(2) + 1e-12


def test_js_orders_similarity():
    base = [0.5, 0.3, 0.2]
    assert m.js_divergence(base, [0.48, 0.31, 0.21]) < m.js_divergence(base, [0.1, 0.1, 0.8])


def test_ncd_separates_similar_from_unrelated():
    a = "the atlas chronicle records the road"
    assert m.normalized_compression_distance(a, a) < m.normalized_compression_distance(a, "zzzz qqqq xxxx vvvv")


def test_entropy_extremes():
    assert abs(m.entropy([1, 1, 1, 1]) - math.log(4)) < 1e-12
    assert abs(m.entropy([1, 0, 0, 0])) < 1e-12


# ---------- 32 · Leontief ----------


def test_leontief_inverse_is_analytic():
    a = [[0.2, 0.1], [0.15, 0.25]]
    inverse = m.leontief_inverse(a)
    det = 0.8 * 0.75 - 0.1 * 0.15
    assert abs(inverse[0][0] - 0.75 / det) < 1e-9
    assert abs(inverse[0][1] - 0.1 / det) < 1e-9
    assert abs(inverse[1][0] - 0.15 / det) < 1e-9
    assert abs(inverse[1][1] - 0.8 / det) < 1e-9


def test_leontief_shock_propagates():
    a = [[0.2, 0.1], [0.15, 0.25]]
    res = m.leontief_shock(a, [10, 5])
    assert res["total"] > 15
    assert all(x > 1 for x in res["multipliers"])
    assert m.leontief_shock(a, [20, 5])["total"] > res["total"]


# ---------- 33 · Lotka-Volterra ----------


def test_lotka_stays_at_equilibrium():
    eq = (0.3 / 0.008, 0.6 / 0.015)
    res = m.lotka_volterra({"prey": eq[0], "predator": eq[1]})
    assert abs(res["prey"][-1] - eq[0]) < 1e-4
    assert abs(res["predator"][-1] - eq[1]) < 1e-4


def test_lotka_conserves_first_integral_and_oscillates():
    res = m.lotka_volterra({"prey": 40, "predator": 12, "alpha": 0.6, "beta": 0.015, "delta": 0.008, "gamma": 0.3, "dt": 0.01, "steps": 800})
    assert res["invariantVariation"] < 1e-4
    assert res["amplitude"] > 0.5


def test_lotka_is_deterministic():
    params = {"prey": 40, "predator": 12}
    assert m.lotka_volterra(params)["prey"] == m.lotka_volterra(params)["prey"]


# ---------- 34 · PageRank ----------


def test_pagerank_normalises_and_uniform_on_complete_graph():
    complete = [[0, 1, 1, 1], [1, 0, 1, 1], [1, 1, 0, 1], [1, 1, 1, 0]]
    rank = m.pagerank(complete)
    assert abs(sum(rank) - 1) < 1e-9
    for x in rank:
        assert abs(x - 0.25) < 1e-6


def test_pagerank_zero_damping_returns_restart():
    assert m.pagerank([[0, 1, 0], [0, 0, 1], [1, 0, 0]], 0.0, [0, 1, 0]) == [0, 1, 0]


def test_pagerank_concentrates_on_restart_node():
    rank = m.pagerank([[0, 0, 0], [0, 0, 0], [0, 0, 0]], 0.85, [1, 0, 0])
    assert rank[0] > 0.99


def test_pagerank_shifts_mass_to_sink_with_damping():
    weights = [[0, 1, 0], [0, 0, 1], [0, 0, 1]]
    assert m.pagerank(weights, 0.95)[2] > m.pagerank(weights, 0.2)[2]


# ---------- aggregate ----------


def test_solve_level4_returns_every_group_b():
    res = m.solve_level4({})
    for key in ("sdt", "stommel", "malthus", "sirv", "hawkes", "hmm", "information", "leontief", "lotka", "pagerank"):
        assert key in res
    assert res["engine"] == "python"
