import diplomacy_solver as ds

FACTIONS = [
    {"id": "alpha", "name": "Alpha", "neighbors": ["beta", "gamma"]},
    {"id": "beta", "name": "Beta", "neighbors": ["alpha", "gamma"]},
    {"id": "gamma", "name": "Gamma", "neighbors": ["alpha", "beta"]},
]


def test_pair_payoff_treaty_is_mutual_gain():
    a, b = ds.pair_payoff("treaty", "treaty")
    assert a == b == 2.0


def test_pair_payoff_tariff_war_hurts_both():
    a, b = ds.pair_payoff("tariff", "tariff")
    assert a < 0 and b < 0


def test_solver_covers_every_faction_and_bloc():
    res = ds.solve_diplomacy(FACTIONS)
    assert set(res["actions"].keys()) == {"alpha", "beta", "gamma"}
    assert set(res["utilities"].keys()) == {"alpha", "beta", "gamma"}
    members = [m for bloc in res["blocs"] for m in bloc["members"]]
    assert sorted(members) == ["alpha", "beta", "gamma"]
    assert res["engine"] == "python"


def test_equilibrium_is_nash_when_reported():
    res = ds.solve_diplomacy(FACTIONS)
    if res["equilibrium"]:
        assert ds.is_nash(res["actions"], FACTIONS)


def test_fixed_policy_is_respected():
    res = ds.solve_diplomacy(FACTIONS, {"alpha": "tariff"})
    assert res["actions"]["alpha"] == "tariff"


def test_solver_is_deterministic():
    a = ds.solve_diplomacy(FACTIONS)
    b = ds.solve_diplomacy(FACTIONS)
    assert a["actions"] == b["actions"]
    assert a["utilities"] == b["utilities"]
    assert a["blocs"] == b["blocs"]


def test_tariff_wall_can_beat_neutral_for_a_single_faction():
    actions = {"alpha": "neutral", "beta": "neutral", "gamma": "neutral"}
    neutral = ds.utility("alpha", actions, FACTIONS)
    coerced = ds.utility("alpha", {**actions, "alpha": "tariff"}, FACTIONS)
    assert coerced > neutral

def test_qre_distributions_sum_to_one():
    res = ds.solve_qre(FACTIONS, 2.0)
    for f in FACTIONS:
        assert abs(sum(res["distributions"][f["id"]].values()) - 1.0) < 1e-9


def test_qre_approaches_uniform_at_low_lambda():
    res = ds.solve_qre(FACTIONS, 0.01)
    for f in FACTIONS:
        for probability in res["distributions"][f["id"]].values():
            assert abs(probability - 0.25) < 0.05


def test_qre_concentrates_at_high_lambda():
    low = ds.solve_qre(FACTIONS, 0.5)
    high = ds.solve_qre(FACTIONS, 40.0)
    low_max = max(max(dist.values()) for dist in low["distributions"].values())
    high_max = max(max(dist.values()) for dist in high["distributions"].values())
    assert high_max > low_max


def test_qre_is_deterministic():
    assert ds.solve_qre(FACTIONS, 2.0) == ds.solve_qre(FACTIONS, 2.0)


def test_richardson_stable_detente():
    res = ds.richardson_system(1, 1, 0.3, 0.3, 0.1, 0.1)
    assert res["stable"] is True
    assert abs(res["margin"] - 0.91) < 1e-9
    assert res["eigenvalues"][0] < 0 and res["eigenvalues"][1] < 0


def test_richardson_runaway_escalation():
    res = ds.richardson_system(1, 1, 2, 2, 0.1, 0.1)
    assert res["stable"] is False
    assert res["margin"] < 0
    assert res["eigenvalues"][0] > 0


def test_richardson_equilibrium_solves_the_system():
    alpha, beta, k, l, g, h = 1.2, 0.9, 0.25, 0.3, 0.4, 0.2
    res = ds.richardson_system(alpha, beta, k, l, g, h)
    x, y = res["equilibrium"]
    assert abs(-alpha * x + k * y + g) < 1e-5
    assert abs(l * x - beta * y + h) < 1e-5


def test_calibration_recovers_the_shared_typescript_fixture():
    # Same fixture as src/sim/gameTheoryAi.test.ts: the TS engine returns 1.25.
    res = ds.calibrate_logit_lambda([0, 1, 0.5, -0.5], [10, 40, 30, 5])
    assert res["lambda"] == 1.25
    assert abs(sum(res["probabilities"]) - 1.0) < 1e-12
    assert res["gridPoints"] == 81
    assert res["probabilities"][1] > res["probabilities"][0]


def test_calibration_prefers_sharper_rationality_for_decisive_choices():
    diffuse = ds.calibrate_logit_lambda([0, 1, 2], [10, 10, 10])
    decisive = ds.calibrate_logit_lambda([0, 1, 2], [1, 5, 40])
    assert decisive["lambda"] > diffuse["lambda"]


def test_calibration_validates_observations():
    import pytest

    with pytest.raises(ValueError):
        ds.calibrate_logit_lambda([1, 2], [1])
    with pytest.raises(ValueError):
        ds.calibrate_logit_lambda([1, 2], [1, -1])
    with pytest.raises(ValueError):
        ds.calibrate_logit_lambda([1, 2], [0, 0])


FRONTIER = [
    {"a": 0, "b": 10},
    {"a": 5, "b": 5},
    {"a": 10, "b": 0},
    {"a": 4, "b": 4},
    {"a": 5, "b": 6},
]


def test_bargaining_frontier_is_a_staircase():
    assert ds.pareto_frontier(FRONTIER) == [
        {"a": 0, "b": 10},
        {"a": 5, "b": 6},
        {"a": 10, "b": 0},
    ]
    assert ds.pareto_frontier([{"a": 2, "b": 3}]) == [{"a": 2, "b": 3}]
    assert ds.pareto_frontier([{"a": float("nan"), "b": 1}]) == []


def test_nash_bargaining_fixture():
    # Same frontier as src/sim/diplomacyBargaining.test.ts.
    res = ds.nash_bargaining(BILATERAL, {"a": 0, "b": 0})
    assert abs(res["point"]["a"] - 20.0 / 3.0) < 1e-6
    assert abs(res["point"]["b"] - 5.0) < 1e-9
    assert abs(res["product"] - 100.0 / 3.0) < 1e-6


def test_kalai_smorodinsky_fixture():
    res = ds.kalai_smorodinsky(BILATERAL, {"a": 0, "b": 0})
    assert abs(res["point"]["a"] - 40.0 / 7.0) < 1e-6
    assert abs(res["point"]["b"] - 40.0 / 7.0) < 1e-6
    assert abs(res["ratios"]["a"] - res["ratios"]["b"]) < 1e-9


def test_bargaining_methods_differ_on_an_asymmetric_frontier():
    nash = ds.nash_bargaining(BILATERAL, {"a": 0, "b": 0})
    ks = ds.kalai_smorodinsky(BILATERAL, {"a": 0, "b": 0})
    assert nash["point"] != ks["point"]
    assert nash["method"] == "nash"
    assert ks["method"] == "kalai-smorodinsky"


def test_bargaining_respects_an_interior_disagreement():
    interior = [{"a": 2, "b": 8}, {"a": 6, "b": 6}, {"a": 9, "b": 2}]
    for solve in (ds.nash_bargaining, ds.kalai_smorodinsky):
        res = solve(interior, {"a": 1, "b": 1})
        assert res["gains"]["a"] > 0 and res["gains"]["b"] > 0
        assert res["point"]["a"] > 1 and res["point"]["b"] > 1


def test_bargaining_returns_none_when_dominated():
    dominated = [{"a": 0, "b": 0}, {"a": 1, "b": 0}, {"a": 0, "b": 1}]
    assert ds.nash_bargaining(dominated, {"a": 2, "b": 2}) is None
    assert ds.kalai_smorodinsky(dominated, {"a": 2, "b": 2}) is None
    assert ds.nash_bargaining([], {"a": 0, "b": 0}) is None


def test_bargaining_is_deterministic():
    assert ds.nash_bargaining(BILATERAL, {"a": 0, "b": 0}) == ds.nash_bargaining(BILATERAL, {"a": 0, "b": 0})
    assert ds.kalai_smorodinsky(BILATERAL, {"a": 0, "b": 0}) == ds.kalai_smorodinsky(BILATERAL, {"a": 0, "b": 0})


def test_bargaining_marks_frontier_points():
    res = ds.nash_bargaining([{"a": 0, "b": 10}, {"a": 10, "b": 0}], {"a": 0, "b": 0})
    assert res["onFrontier"] is False  # interior of the segment
    endpoint = ds.nash_bargaining([{"a": 5, "b": 5}], {"a": 0, "b": 0})
    assert endpoint["onFrontier"] is True

BILATERAL = [{"a": 0, "b": 10}, {"a": 8, "b": 4}, {"a": 10, "b": 0}]


def test_weighted_nash_fixture():
    # Same fixture as src/sim/diplomacyBargaining.test.ts: weights [4, 1] -> (8, 4).
    res = ds.weighted_nash_bargaining(BILATERAL, {"a": 0, "b": 0}, [4, 1])
    assert res["method"] == "weighted-nash"
    assert abs(res["point"]["a"] - 8.0) < 1e-6
    assert abs(res["point"]["b"] - 4.0) < 1e-6
    assert res["weights"] == {"a": 4.0, "b": 1.0}


def test_weighted_nash_rejects_bad_weights():
    import pytest

    with pytest.raises(ValueError):
        ds.weighted_nash_bargaining(BILATERAL, {"a": 0, "b": 0}, [0, 1])
    with pytest.raises(ValueError):
        ds.weighted_nash_bargaining(BILATERAL, {"a": 0, "b": 0}, [1, float("nan")])
