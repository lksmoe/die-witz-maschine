import asyncio
import json
import logging
import re
import time
import uuid
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session, selectinload
from starlette.middleware.base import RequestResponseEndpoint

from app.catalog import JsonJokeCatalog
from app.config import Settings
from app.database import Database
from app.models import Attempt, Base, JokeSession, utc_now
from app.recommender import (
    BayesianRecommendationEngine,
    CatalogExhaustedError,
    RatedJoke,
    convergence,
    roast,
    taste_profile,
)
from app.schemas import AttemptSummary, RatingRequest, RatingResponse, SessionState

# Use Uvicorn's configured handler so the JSON events are visible without a
# second logging configuration in local and container runs.
logger = logging.getLogger("uvicorn.error.witzmaschine")
REQUESTS = Counter("witzmaschine_http_requests_total", "HTTP requests", ["method", "route", "status"])
RATINGS = Counter("witzmaschine_ratings_total", "Submitted ratings", ["rating", "source"])
STREAMS = Counter("witzmaschine_streams_total", "Joke streams", ["result"])
LATENCY = Histogram("witzmaschine_http_request_seconds", "HTTP request duration", ["route"])
TOKEN_RE = re.compile(r"\S+\s*")


def ndjson(payload: dict[str, object]) -> bytes:
    return (json.dumps(payload, ensure_ascii=False) + "\n").encode()


def create_app(settings: Settings | None = None, *, create_tables: bool = False) -> FastAPI:
    config = settings or Settings()
    db = Database(config.database_url)
    if create_tables:
        Base.metadata.create_all(db.engine)
    catalog = JsonJokeCatalog(config.catalog_path)
    recommender = BayesianRecommendationEngine(catalog)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        yield
        db.engine.dispose()

    app = FastAPI(title=config.app_name, version="1.0.0", lifespan=lifespan)
    app.state.db = db
    app.state.catalog = catalog
    app.state.recommender = recommender
    app.state.settings = config

    def get_db() -> Iterator[Session]:
        yield from db.session()

    @app.middleware("http")
    async def operational_middleware(request: Request, call_next: RequestResponseEndpoint) -> Response:
        request_id = request.headers.get("x-request-id", str(uuid.uuid4()))
        started = time.perf_counter()
        path = request.url.path
        try:
            response = await call_next(request)
        except Exception:
            logger.exception(json.dumps({"event": "request_failed", "requestId": request_id, "path": path}))
            raise
        elapsed = time.perf_counter() - started
        matched_route = request.scope.get("route")
        route = getattr(matched_route, "path", "unmatched")
        response.headers["x-request-id"] = request_id
        response.headers["x-content-type-options"] = "nosniff"
        response.headers["referrer-policy"] = "no-referrer"
        response.headers["permissions-policy"] = "camera=(self), microphone=()"
        response.headers["content-security-policy"] = (
            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self'"
        )
        response.headers["cross-origin-resource-policy"] = "same-origin"
        REQUESTS.labels(request.method, route, str(response.status_code)).inc()
        LATENCY.labels(route).observe(elapsed)
        logger.info(
            json.dumps(
                {
                    "event": "request",
                    "requestId": request_id,
                    "method": request.method,
                    "path": path,
                    "route": route,
                    "status": response.status_code,
                    "durationMs": round(elapsed * 1000, 2),
                }
            )
        )
        return response

    def require_session(session_id: str, session: Session) -> JokeSession:
        item = session.scalar(
            select(JokeSession)
            .where(JokeSession.id == session_id)
            .options(selectinload(JokeSession.attempts))
        )
        if item is None:
            raise HTTPException(status_code=404, detail="Session nicht gefunden.")
        return item

    def rated_history(item: JokeSession) -> list[RatedJoke]:
        return [
            RatedJoke(catalog.get(attempt.joke_id), attempt.rating)
            for attempt in item.attempts
            if attempt.rating is not None
        ]

    def attempt_summary(attempt: Attempt) -> AttemptSummary:
        joke = catalog.get(attempt.joke_id)
        show_text = attempt.state in {"awaiting_rating", "rated"}
        return AttemptSummary(
            id=attempt.id,
            round_number=attempt.round_number,
            joke_id=attempt.joke_id,
            category=joke.category,
            state=attempt.state,
            rating=attempt.rating,
            selection_reason=attempt.selection_reason,
            reaction=attempt.reaction,
            full_text=joke.full_text if show_text else None,
        )

    def session_state(item: JokeSession) -> SessionState:
        history = rated_history(item)
        current = next((a for a in reversed(item.attempts) if a.state != "rated"), None)
        round_number = (
            len(item.attempts) if item.perfect_reached else len(item.attempts) + (0 if current else 1)
        )
        return SessionState(
            id=item.id,
            round_number=round_number,
            convergence=item.max_progress,
            perfect_reached=item.perfect_reached,
            downvote_streak=item.downvote_streak,
            taste_profile=taste_profile(history),
            attempts=[attempt_summary(a) for a in item.attempts[-5:] if a.state == "rated"],
            current_attempt=attempt_summary(current) if current else None,
        )

    @app.post("/api/sessions", response_model=SessionState, response_model_by_alias=True, status_code=201)
    def create_session(session: Session = Depends(get_db)) -> SessionState:
        item = JokeSession(id=str(uuid.uuid4()))
        session.add(item)
        session.commit()
        session.refresh(item)
        item.attempts = []
        return session_state(item)

    @app.get("/api/sessions/{session_id}", response_model=SessionState, response_model_by_alias=True)
    def read_session(session_id: str, session: Session = Depends(get_db)) -> SessionState:
        return session_state(require_session(session_id, session))

    @app.delete("/api/sessions/{session_id}", status_code=204)
    def delete_session(session_id: str, session: Session = Depends(get_db)) -> Response:
        result = session.execute(delete(JokeSession).where(JokeSession.id == session_id))
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Session nicht gefunden.")
        session.commit()
        return Response(status_code=204)

    @app.post("/api/sessions/{session_id}/jokes/next")
    async def stream_next_joke(
        session_id: str, request: Request, session: Session = Depends(get_db)
    ) -> StreamingResponse:
        item = require_session(session_id, session)
        if item.perfect_reached:
            raise HTTPException(status_code=409, detail="Der perfekte Witz wurde bereits gefunden.")
        current = next((a for a in reversed(item.attempts) if a.state != "rated"), None)
        if current is not None and current.state == "awaiting_rating":
            raise HTTPException(status_code=409, detail="Der aktuelle Witz wartet auf eine Bewertung.")
        if current is None:
            history = rated_history(item)
            attempted = {attempt.joke_id for attempt in item.attempts}
            try:
                result = recommender.recommend(item.id, history, attempted, item.downvote_streak)
            except CatalogExhaustedError as error:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "Alle Witze wurden bereits bewertet. Starte eine neue Session für eine weitere Runde."
                    ),
                ) from error
            current = Attempt(
                id=str(uuid.uuid4()),
                session_id=item.id,
                joke_id=result.joke.id,
                round_number=len(item.attempts) + 1,
                state="pending",
                selection_reason=result.reason,
            )
            session.add(current)
            session.commit()
        joke = catalog.get(current.joke_id)
        current_id = current.id
        round_number = current.round_number
        selection_reason = current.selection_reason
        current.state = "streaming"
        session.commit()

        async def generate() -> AsyncIterator[bytes]:
            completed = False
            try:
                yield ndjson(
                    {
                        "type": "selection",
                        "attemptId": current_id,
                        "roundNumber": round_number,
                        "jokeId": joke.id,
                        "category": joke.category,
                        "reason": selection_reason,
                    }
                )
                sequence = 0
                for phase, phrase in (("setup", joke.setup), ("punchline", joke.punchline)):
                    if phase == "punchline":
                        pause_ms = 0 if config.stream_setup_pause_ms == 0 else joke.setup_pause_ms
                        yield ndjson({"type": "pause", "durationMs": pause_ms})
                        await asyncio.sleep(pause_ms / 1000)
                    for token in TOKEN_RE.findall(phrase):
                        if await request.is_disconnected():
                            STREAMS.labels("disconnected").inc()
                            return
                        yield ndjson({"type": "word", "text": token, "sequence": sequence, "phase": phase})
                        sequence += 1
                        await asyncio.sleep(config.stream_word_delay_ms / 1000)
                    if phase == "setup":
                        yield ndjson({"type": "word", "text": " ", "sequence": sequence, "phase": phase})
                        sequence += 1
                with db.session_factory() as final_session:
                    attempt = final_session.get(Attempt, current_id)
                    if attempt is not None:
                        attempt.state = "awaiting_rating"
                        attempt.completed_at = utc_now()
                        final_session.commit()
                completed = True
                STREAMS.labels("completed").inc()
                yield ndjson({"type": "complete", "attemptId": current_id})
            finally:
                if not completed:
                    with db.session_factory() as cleanup_session:
                        attempt = cleanup_session.get(Attempt, current_id)
                        if attempt is not None and attempt.state == "streaming":
                            attempt.state = "pending"
                            cleanup_session.commit()

        return StreamingResponse(
            generate(),
            media_type="application/x-ndjson",
            headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
        )

    @app.post(
        "/api/sessions/{session_id}/attempts/{attempt_id}/rating",
        response_model=RatingResponse,
        response_model_by_alias=True,
    )
    def rate_attempt(
        session_id: str,
        attempt_id: str,
        payload: RatingRequest,
        session: Session = Depends(get_db),
    ) -> RatingResponse:
        item = require_session(session_id, session)
        request_id = str(payload.request_id)
        duplicate = session.scalar(select(Attempt).where(Attempt.rating_request_id == request_id))
        if duplicate is not None:
            if duplicate.id != attempt_id or duplicate.rating != payload.rating:
                raise HTTPException(status_code=409, detail="Idempotency-Key wurde bereits verwendet.")
            return RatingResponse(
                attempt_id=duplicate.id,
                convergence=item.max_progress,
                perfect_reached=item.perfect_reached,
                downvote_streak=item.downvote_streak,
                taste_profile=taste_profile(rated_history(item)),
                reaction=duplicate.reaction or "Bewertung gespeichert.",
            )
        attempt = session.get(Attempt, attempt_id)
        if attempt is None or attempt.session_id != session_id:
            raise HTTPException(status_code=404, detail="Runde nicht gefunden.")
        if attempt.state != "awaiting_rating":
            raise HTTPException(status_code=409, detail="Dieser Witz kann noch nicht bewertet werden.")
        if payload.source == "gesture" and payload.gesture_confidence is None:
            raise HTTPException(status_code=422, detail="Gestenbewertungen benötigen eine Konfidenz.")

        attempt.rating = payload.rating
        attempt.rating_source = payload.source
        attempt.gesture_confidence = payload.gesture_confidence
        attempt.rating_request_id = request_id
        attempt.state = "rated"
        attempt.rated_at = utc_now()
        item.downvote_streak = item.downvote_streak + 1 if payload.rating == "down" else 0
        attempt.reaction = roast(payload.rating, item.downvote_streak)
        item.updated_at = utc_now()
        session.flush()
        history = rated_history(item)
        progress, perfect = convergence(history, item.max_progress)
        item.max_progress = progress
        item.perfect_reached = perfect
        session.commit()
        RATINGS.labels(payload.rating, payload.source).inc()
        return RatingResponse(
            attempt_id=attempt.id,
            convergence=progress,
            perfect_reached=perfect,
            downvote_streak=item.downvote_streak,
            taste_profile=taste_profile(history),
            reaction=attempt.reaction,
        )

    @app.get("/health/live", include_in_schema=False)
    def live() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/health/ready", include_in_schema=False)
    def ready(session: Session = Depends(get_db)) -> dict[str, str]:
        session.execute(text("SELECT 1"))
        return {"status": "ready"}

    @app.get("/metrics", include_in_schema=False)
    def metrics() -> Response:
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    static_dir = config.static_dir
    if static_dir.exists():
        assets = static_dir / "assets"
        if assets.exists():
            app.mount("/assets", StaticFiles(directory=assets), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str) -> FileResponse:
            candidate = static_dir / path
            if path and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(static_dir / "index.html")

    return app
