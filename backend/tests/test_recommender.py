from pathlib import Path

import pytest

from app.catalog import JsonJokeCatalog
from app.recommender import (
    BayesianRecommendationEngine,
    CatalogExhaustedError,
    RatedJoke,
    convergence,
    roast,
    taste_profile,
)

CATALOG = JsonJokeCatalog(Path(__file__).parents[1] / "app" / "data" / "jokes.json")


def test_catalog_contains_30_unique_work_safe_jokes() -> None:
    jokes = CATALOG.all()
    assert len(jokes) == 30
    assert len({joke.id for joke in jokes}) == 30
    assert all(joke.setup and joke.punchline for joke in jokes)


def test_cold_start_matches_visual_concept() -> None:
    engine = BayesianRecommendationEngine(CATALOG)
    result = engine.recommend("session", [], set(), 0)
    assert result.joke.id == "tech-udp"


def test_recommender_never_repeats_and_forces_category_switch() -> None:
    engine = BayesianRecommendationEngine(CATALOG)
    udp = CATALOG.get("tech-udp")
    history = [RatedJoke(udp, "down")]
    result = engine.recommend("session", history, {udp.id}, 3)
    assert result.joke.id != udp.id
    assert result.joke.category != udp.category
    assert "Kurswechsel" in result.reason


def test_convergence_is_monotonic_and_requires_success_condition() -> None:
    jokes = list(CATALOG.all())[:5]
    history = [RatedJoke(joke, "down") for joke in jokes]
    progress, perfect = convergence(history, 72)
    assert progress >= 72
    assert progress <= 95
    assert not perfect
    winning = [*history[:-2], RatedJoke(jokes[-2], "up"), RatedJoke(jokes[-1], "up")]
    assert convergence(winning, progress) == (100, True)


def test_roasts_target_the_machine() -> None:
    assert "Backlog" in roast("down", 1)
    assert "HR" in roast("down", 3)
    assert "merke ich mir" in roast("up", 0)


def test_dislikes_are_not_presented_as_learned_preferences() -> None:
    udp = CATALOG.get("tech-udp")
    assert taste_profile([RatedJoke(udp, "down")]) == []


def test_selection_reason_uses_only_positive_unique_labels() -> None:
    engine = BayesianRecommendationEngine(CATALOG)
    udp = CATALOG.get("tech-udp")
    result = engine.recommend("reason-session", [RatedJoke(udp, "up")], {udp.id}, 0)
    learned_part = result.reason.split(",", 1)[0]
    labels = [label.strip() for label in learned_part.split("+")]
    assert len(labels) == len(set(labels))


def test_exhausted_catalog_does_not_repeat_jokes() -> None:
    engine = BayesianRecommendationEngine(CATALOG)
    with pytest.raises(CatalogExhaustedError):
        engine.recommend("session", [], {joke.id for joke in CATALOG.all()}, 0)
