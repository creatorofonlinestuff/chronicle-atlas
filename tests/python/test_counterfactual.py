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
