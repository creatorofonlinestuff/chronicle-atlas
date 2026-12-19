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
