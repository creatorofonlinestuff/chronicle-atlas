import math

import pytest

import strategic_ai as sa


def test_entropy_fixtures_match_typescript():
    assert sa.shannon_entropy([0.5, 0.25, 0.25]) == pytest.approx(1.5)
    assert sa.shannon_entropy([1, 1, 1, 1]) == pytest.approx(2.0)
    assert sa.shannon_entropy([1, 0, 0, 0]) == pytest.approx(0.0)
    assert sa.shannon_entropy([]) == 0.0
    assert sa.shannon_entropy([1, 1], math.e) == pytest.approx(math.log(2))
    with pytest.raises(ValueError):
        sa.shannon_entropy([1, 1], 1)


def test_effective_sample_size_fixtures():
    assert sa.effective_sample_size([1, 1, 1, 1]) == pytest.approx(4.0)
    assert sa.effective_sample_size([2, 2]) == pytest.approx(2.0)
    assert sa.effective_sample_size([1, 0, 0, 0]) == pytest.approx(1.0)
    assert sa.effective_sample_size([0, 0]) == 0.0
    assert sa.effective_sample_size([1, 1e-12, 1e-12, 1e-12]) < 1.0001


def test_measurement_weights_match_the_shared_fixture():
    particles = [
        {"lon": 0, "lat": 0, "weight": 0.5},
        {"lon": 1, "lat": 0, "weight": 0.5},
    ]
    weights = sa.measurement_weights(particles, {"lon": 0.2, "lat": 0, "variance": 1})
    assert weights[0] == pytest.approx(0.574442516811659, abs=1e-12)
    assert weights[1] == pytest.approx(0.4255574831883411, abs=1e-12)
    assert sum(weights) == pytest.approx(1.0)
    assert sa.measurement_weights([], {"lon": 0, "lat": 0, "variance": 1}) == []
    with pytest.raises(ValueError):
        sa.measurement_weights(particles, {"lon": 0, "lat": 0, "variance": 0})


def test_systematic_resample_fixture():
    indices = sa.systematic_resample_indices([0.7, 0.2, 0.1], 10, 0.05)
    assert indices == [0, 0, 0, 0, 0, 0, 0, 1, 1, 2]
    with pytest.raises(ValueError):
        sa.systematic_resample_indices([], 4, 0.1)
    with pytest.raises(ValueError):
        sa.systematic_resample_indices([1], 0, 0.1)
    with pytest.raises(ValueError):
        sa.systematic_resample_indices([1], 4, 1.0)


def test_pareto_frontier_removes_dominated_points():
    assert sa.pareto_frontier_points([[1, 2], [2, 1], [0.5, 0.5]]) == [[1, 2], [2, 1]]
    assert sa.pareto_frontier_points([]) == []
    with pytest.raises(ValueError):
        sa.pareto_frontier_points([[1, 2], [1]])


def test_kalai_smorodinsky_fixtures_match_typescript():
    assert sa.kalai_smorodinsky_utility([[1, 0], [0, 1]]) == pytest.approx(0.0)
    assert sa.kalai_smorodinsky_utility([[1, 0], [0, 1], [0.5, 0.5]]) == pytest.approx(0.5)
    assert sa.kalai_smorodinsky_utility([[2, 1], [1, 2]]) == pytest.approx(0.5)
    assert sa.kalai_smorodinsky_utility([[2, 1], [1, 2]], [1, 1]) == pytest.approx(0.0)
    assert sa.kalai_smorodinsky_utility([[3, 3]], [1, 1], [3, 3]) == pytest.approx(1.0)
    assert sa.kalai_smorodinsky_utility([[0.8, 0.2]], [0, 0], [1, 1]) == pytest.approx(0.2)
    assert sa.kalai_smorodinsky_utility([]) == 0.0
    with pytest.raises(ValueError):
        sa.kalai_smorodinsky_utility([[1, 1]], [0])
    with pytest.raises(ValueError):
        sa.kalai_smorodinsky_utility([[1, 1]], [0, 0], [1])
