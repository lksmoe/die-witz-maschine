import json
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol


@dataclass(frozen=True, slots=True)
class Joke:
    id: str
    setup: str
    punchline: str
    category: str
    tone: str
    format: str
    length: str
    tags: tuple[str, ...]
    setup_pause_ms: int

    @property
    def full_text(self) -> str:
        return f"{self.setup} {self.punchline}"

    @property
    def feature_tags(self) -> tuple[str, ...]:
        core = (
            f"category:{self.category}",
            f"tone:{self.tone}",
            f"format:{self.format}",
            f"length:{self.length}",
        )
        return core + tuple(f"trait:{tag}" for tag in self.tags)


class JokeProvider(Protocol):
    def all(self) -> tuple[Joke, ...]: ...

    def get(self, joke_id: str) -> Joke: ...


class JsonJokeCatalog:
    def __init__(self, path: Path) -> None:
        payload = json.loads(path.read_text(encoding="utf-8"))
        self._jokes = tuple(
            Joke(
                id=item["id"],
                setup=item["setup"],
                punchline=item["punchline"],
                category=item["category"],
                tone=item["tone"],
                format=item["format"],
                length=item["length"],
                tags=tuple(item["tags"]),
                setup_pause_ms=item.get("setupPauseMs", 850),
            )
            for item in payload
        )
        self._by_id = {joke.id: joke for joke in self._jokes}
        if len(self._jokes) != len(self._by_id):
            raise ValueError("Joke IDs must be unique")

    def all(self) -> tuple[Joke, ...]:
        return self._jokes

    def get(self, joke_id: str) -> Joke:
        return self._by_id[joke_id]
