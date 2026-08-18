import hashlib
import random
from collections import defaultdict
from dataclasses import dataclass
from statistics import mean
from typing import Protocol

from app.catalog import Joke, JokeProvider

LABELS = {
    "category:Tech": "Tech",
    "category:Wortwitz": "Wortwitz",
    "category:Alltag": "Alltag",
    "category:Klassiker": "Klassiker",
    "tone:trocken": "trocken",
    "tone:absurd": "absurd",
    "tone:verspielt": "verspielt",
    "format:Einzeiler": "Einzeiler",
    "format:Frage": "Frage-Antwort",
    "format:Mini-Story": "Mini-Story",
    "length:kurz": "kurz",
    "length:mittel": "mittel",
}


@dataclass(frozen=True, slots=True)
class RatedJoke:
    joke: Joke
    rating: str


@dataclass(frozen=True, slots=True)
class Recommendation:
    joke: Joke
    reason: str


class RecommendationEngine(Protocol):
    def recommend(
        self, session_id: str, history: list[RatedJoke], attempted_ids: set[str], downvote_streak: int
    ) -> Recommendation: ...


class CatalogExhaustedError(RuntimeError):
    """Raised when a session has already seen every catalog entry."""


def posterior_stats(history: list[RatedJoke]) -> dict[str, tuple[float, float]]:
    """Build one beta posterior (alpha, beta) for each observed joke feature."""
    counts: dict[str, list[float]] = defaultdict(lambda: [1.0, 1.0])
    for item in history:
        for tag in item.joke.feature_tags:
            counts[tag][0 if item.rating == "up" else 1] += 1
    return {tag: (values[0], values[1]) for tag, values in counts.items()}


class BayesianRecommendationEngine:
    def __init__(self, catalog: JokeProvider) -> None:
        self.catalog = catalog

    def recommend(
        self, session_id: str, history: list[RatedJoke], attempted_ids: set[str], downvote_streak: int
    ) -> Recommendation:
        """Choose one unseen joke while balancing learned taste and exploration."""
        candidates = [joke for joke in self.catalog.all() if joke.id not in attempted_ids]
        if not candidates:
            raise CatalogExhaustedError("Every joke in the catalog has already been attempted")
        if not history:
            first = self.catalog.get("tech-udp")
            return Recommendation(first, "Ein vielseitiger Tech-Wortwitz zum Kalibrieren.")

        last_category = history[-1].joke.category
        if downvote_streak >= 3:
            switched = [joke for joke in candidates if joke.category != last_category]
            if switched:
                candidates = switched

        stats = posterior_stats(history)
        seed_value = int.from_bytes(
            hashlib.sha256(f"{session_id}:{len(attempted_ids)}".encode()).digest()[:8], "big"
        )
        rng = random.Random(seed_value)

        def score(joke: Joke) -> float:
            samples = []
            for tag in joke.feature_tags:
                alpha, beta = stats.get(tag, (1.0, 1.0))
                samples.append(rng.betavariate(alpha, beta))
            repeat_penalty = 0.06 if joke.category == last_category else 0
            return mean(samples) - repeat_penalty

        selected = max(candidates, key=score)
        supported: list[tuple[float, str]] = []
        for tag in selected.feature_tags[:4]:
            alpha, beta = stats.get(tag, (1.0, 1.0))
            if alpha + beta > 2 and alpha > beta:
                supported.append((alpha / (alpha + beta), LABELS.get(tag, tag.split(":", 1)[1])))
        supported.sort(reverse=True)
        labels = list(dict.fromkeys(label for _, label in supported))[:2]
        if downvote_streak >= 3:
            reason = f"Kurswechsel zu {selected.category}: drei Fehlversuche sind genug Forschung."
        elif len(labels) >= 2:
            reason = f"{labels[0]} + {labels[1]}, weil diese Merkmale bisher gut ankamen."
        elif labels:
            reason = f"{labels[0]}, weil dieses Merkmal bisher gut ankam."
        else:
            reason = f"Exploration in Richtung {selected.category}, damit ich deinen Humor besser verstehe."
        return Recommendation(selected, reason)


def taste_profile(history: list[RatedJoke]) -> list[str]:
    stats = posterior_stats(history)
    ranked: list[tuple[float, int, str]] = []
    for tag, (alpha, beta) in stats.items():
        if tag not in LABELS or alpha <= beta:
            continue
        observations = int(alpha + beta - 2)
        ranked.append((alpha / (alpha + beta), observations, LABELS[tag]))
    ranked.sort(reverse=True)
    return list(dict.fromkeys(label for _, _, label in ranked))[:3]


def convergence(history: list[RatedJoke], previous: int) -> tuple[int, bool]:
    """Return monotonic progress and whether the explicit success rule was met."""
    if not history:
        return previous, False
    stats = posterior_stats(history)
    prior_variance = 1 / 12
    certainties = []
    for alpha, beta in stats.values():
        if alpha + beta <= 2:
            continue
        variance = alpha * beta / (((alpha + beta) ** 2) * (alpha + beta + 1))
        certainties.append(1 - min(variance / prior_variance, 1))
    certainty = mean(certainties) if certainties else 0

    family_values: dict[str, set[str]] = defaultdict(set)
    for item in history:
        family_values["category"].add(item.joke.category)
        family_values["tone"].add(item.joke.tone)
        family_values["format"].add(item.joke.format)
        family_values["length"].add(item.joke.length)
    coverage = sum(len(values) >= 2 for values in family_values.values()) / 4
    raw = round(100 * (0.75 * certainty + 0.25 * coverage))
    perfect = len(history) >= 5 and all(item.rating == "up" for item in history[-2:])
    return (100, True) if perfect else (max(previous, min(raw, 95)), False)


def roast(rating: str, downvote_streak: int) -> str:
    if rating == "up":
        return "Treffer! Den Humor-Pfad merke ich mir."
    lines = (
        "Autsch. Der ging direkt ins Backlog.",
        "Okay, die Pointe braucht offenbar ein Hotfix.",
        "Drei Fehlversuche. Ich wechsle die Kategorie, bevor HR anruft.",
        "Mein Humor-Modell bittet um einen Neustart und einen Kaffee.",
    )
    return lines[min(max(downvote_streak, 1), len(lines)) - 1]
