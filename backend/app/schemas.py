from typing import Literal

from pydantic import UUID4, BaseModel, ConfigDict, Field


def to_camel(value: str) -> str:
    first, *rest = value.split("_")
    return first + "".join(word.capitalize() for word in rest)


class APIModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class RatingRequest(APIModel):
    request_id: UUID4
    rating: Literal["up", "down"]
    source: Literal["gesture", "button", "keyboard"]
    gesture_confidence: float | None = Field(default=None, ge=0, le=1)


class AttemptSummary(APIModel):
    id: str
    round_number: int
    joke_id: str
    category: str
    state: str
    rating: str | None
    selection_reason: str
    reaction: str | None
    full_text: str | None = None


class SessionState(APIModel):
    id: str
    round_number: int
    convergence: int
    perfect_reached: bool
    downvote_streak: int
    taste_profile: list[str]
    attempts: list[AttemptSummary]
    current_attempt: AttemptSummary | None


class RatingResponse(APIModel):
    attempt_id: str
    convergence: int
    perfect_reached: bool
    downvote_streak: int
    taste_profile: list[str]
    reaction: str
