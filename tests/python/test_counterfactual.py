import counterfactual as cf


def test_elasticity_falls_with_tariff():
    low = cf.trade_elasticity(1000, 2, 400)
    high = cf.trade_elasticity(1000, 25, 400)
    assert low > high > 0


def test_elasticity_falls_with_distance():
    near = cf.trade_elasticity(1000, 5, 100)
    far = cf.trade_elasticity(1000, 5, 3000)
    assert near > far


def test_elasticity_never_negative():
    assert cf.trade_elasticity(100, 10000, 100000) >= 0


def test_urbanization_curve_shape_and_monotonicity():
    curve = cf.urbanization_curve(1000, 30, 60, 1.0)
    assert len(curve) == 31
    assert all(b >= a for a, b in zip(curve, curve[1:]))


def test_urbanization_caps_years():
    curve = cf.urbanization_curve(1000, 10000, 60, 1.0)
    assert len(curve) == cf.MAX_YEARS + 1


def test_monsoon_lifts_urban_curve():
    dry = cf.urbanization_curve(1000, 10, 60, 0.6)
    wet = cf.urbanization_curve(1000, 10, 60, 1.4)
    assert wet[-1] > dry[-1]


def test_causal_chain_mentions_monsoon_stress():
    chain = cf.causal_chain(
        "Test Atlas",
        [{"year": 1950, "title": "Canal", "option": "Joint board"}],
        {"trade": 120, "water": 0.8},
        monsoon=0.5,
    )
    joined = " ".join(chain)
    assert "Monsoon stress" in joined
    assert "1950 · Canal → Joint board." in joined


def test_causal_chain_is_deterministic():
    args = ("Atlas", [{"year": 1, "title": "A", "option": "B"}], {"trade": 10, "water": 0.4}, 1.0)
    assert cf.causal_chain(*args) == cf.causal_chain(*args)

def test_psi_bounds_and_components():
    res = cf.political_stress_index(1000000, 1.1, 800, 40, 8, 300, 200)
    assert 0 <= res["normalized"] < 1
    assert abs(res["mmp"] - 1000000 / (1.1 * 800)) < 1e-5
    assert abs(res["emp"] - 40 / 8) < 1e-9
    assert abs(res["sfd"] - 300 / 200) < 1e-9
    assert abs(res["psi"] - res["mmp"] * res["emp"] * res["sfd"]) < 1e-5


def test_psi_rises_with_fiscal_distress():
    base = cf.political_stress_index(1000000, 1.1, 800, 40, 8, 300, 200)
    stressed = cf.political_stress_index(1000000, 1.1, 800, 40, 8, 900, 200)
    assert stressed["normalized"] > base["normalized"]


def test_fisher_speed_formula():
    assert abs(cf.fisher_kpp_speed(2, 0.5) - 2.0) < 1e-9
    assert cf.fisher_kpp_speed(2, 0.5, 0.5) < cf.fisher_kpp_speed(2, 0.5)
    assert cf.fisher_kpp_speed(0, 0.5) == 0.0


def test_fisher_step_bounds_and_front_growth():
    profile = [0.0] * 20
    profile[10] = 1.0
    for _ in range(10):
        profile = cf.fisher_kpp_step(profile, 1.0, 0.1, 0.2, 0.5)
    assert max(profile) <= 1.0 and min(profile) >= 0.0
    assert sum(profile) > 1.0


def test_fisher_empty_map_stays_empty():
    empty = cf.fisher_kpp_step([0.0] * 12, 1.0, 0.1, 0.2, 0.5)
    assert all(v == 0.0 for v in empty)


def test_transport_parity_fixture():
    # Same fixture as src/sim/supplyTransport.test.ts.
    res = cf.sinkhorn_transport([1, 1], [1, 1], [[0, 2], [2, 0]], epsilon=0.4, tolerance=1e-12)
    assert abs(res["plan"][0][0] - 0.9933071490757152) < 1e-12
    assert abs(res["plan"][0][1] - 0.0066928509242848554) < 1e-12


def test_transport_marginals_and_unmet():
    supply = [8, 5, 3, 6]
    demand = [4, 7, 2, 5, 4]
    cost = [[((i * 7 + j * 3) % 11) + 0.5 for j in range(5)] for i in range(4)]
    res = cf.sinkhorn_transport(supply, demand, cost, epsilon=0.6, tolerance=1e-11)
    for i, value in enumerate(supply):
        assert abs(res["rowSums"][i] + res["surplus"][i] - value) < 1e-6
    for j, value in enumerate(demand):
        assert abs(res["colSums"][j] + res["unmet"][j] - value) < 1e-6
    assert res["rowError"] < 1e-6
    assert res["colError"] < 1e-6


def test_transport_short_depots_leave_unmet_demand():
    res = cf.sinkhorn_transport([1], [3], [[1]], epsilon=0.2)
    assert abs(res["plan"][0][0] - 1.0) < 1e-6
    assert abs(res["unmet"][0] - 2.0) < 1e-6
    assert abs(res["surplus"][0]) < 1e-9


def test_transport_rejects_invalid_problems():
    import pytest

    with pytest.raises(ValueError):
        cf.sinkhorn_transport([], [], [])
    with pytest.raises(ValueError):
        cf.sinkhorn_transport([1], [1, 1], [[1]])
    with pytest.raises(ValueError):
        cf.sinkhorn_transport([-1], [1], [[1]])


def test_transport_is_transpose_symmetric():
    supply = [2, 3, 1]
    demand = [1, 2, 3]
    cost = [[1, 4, 2], [3, 1, 5], [2, 2, 1]]
    a = cf.sinkhorn_transport(supply, demand, cost, epsilon=0.8, tolerance=1e-12)
    b = cf.sinkhorn_transport(demand, supply, [[cost[i][j] for i in range(3)] for j in range(3)], epsilon=0.8, tolerance=1e-12)
    for i in range(3):
        for j in range(3):
            assert abs(a["plan"][i][j] - b["plan"][j][i]) < 1e-7


def test_transport_entropy_falls_with_epsilon():
    cost = [[0, 2], [2, 0]]
    diffuse = cf.sinkhorn_transport([1, 1], [1, 1], cost, epsilon=8)
    sharp = cf.sinkhorn_transport([1, 1], [1, 1], cost, epsilon=0.2)
    assert diffuse["entropy"] > sharp["entropy"]
    assert diffuse["plan"][0][0] < sharp["plan"][0][0]
    assert abs(sharp["objective"] - (sharp["transportCost"] - sharp["epsilon"] * sharp["entropy"])) < 1e-9


def test_transport_relaxation_reduces_iterations():
    supply = [8, 5, 3, 6]
    demand = [4, 7, 2, 5, 4]
    cost = [[((i * 7 + j * 3) % 11) + 0.5 for j in range(5)] for i in range(4)]
    plain = cf.sinkhorn_transport(supply, demand, cost, epsilon=0.6, tolerance=1e-9)
    fast = cf.sinkhorn_transport(supply, demand, cost, epsilon=0.6, tolerance=1e-9, relaxation=1.6)
    assert fast["iterations"] <= plain["iterations"]
    assert fast["rowError"] < 1e-6
