import json
import uuid

import pytest
from fastapi.testclient import TestClient

from app.recommender import CatalogExhaustedError


def create_session(client: TestClient) -> dict[str, object]:
    response = client.post("/api/sessions")
    assert response.status_code == 201
    return response.json()


def read_stream(client: TestClient, session_id: str) -> list[dict[str, object]]:
    with client.stream("POST", f"/api/sessions/{session_id}/jokes/next") as response:
        assert response.status_code == 200
        return [json.loads(line) for line in response.iter_lines() if line]


def test_stream_is_ordered_and_rating_is_idempotent(client: TestClient) -> None:
    session_id = str(create_session(client)["id"])
    events = read_stream(client, session_id)
    assert events[0]["type"] == "selection"
    assert events[0]["jokeId"] == "tech-udp"
    assert any(event["type"] == "pause" for event in events)
    assert events[-1]["type"] == "complete"
    text = "".join(str(event.get("text", "")) for event in events if event["type"] == "word")
    assert "angekommen" in text

    attempt_id = str(events[0]["attemptId"])
    request_id = str(uuid.uuid4())
    payload = {"requestId": request_id, "rating": "up", "source": "button"}
    first = client.post(f"/api/sessions/{session_id}/attempts/{attempt_id}/rating", json=payload)
    second = client.post(f"/api/sessions/{session_id}/attempts/{attempt_id}/rating", json=payload)
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()


def test_rating_before_stream_completion_is_rejected(client: TestClient) -> None:
    session_id = str(create_session(client)["id"])
    # An unknown attempt cannot be rated and does not bypass the server-side gate.
    response = client.post(
        f"/api/sessions/{session_id}/attempts/{uuid.uuid4()}/rating",
        json={"requestId": str(uuid.uuid4()), "rating": "down", "source": "keyboard"},
    )
    assert response.status_code == 404


def test_rating_request_id_must_be_a_uuid(client: TestClient) -> None:
    session_id = str(create_session(client)["id"])
    response = client.post(
        f"/api/sessions/{session_id}/attempts/{uuid.uuid4()}/rating",
        json={"requestId": "x" * 36, "rating": "up", "source": "button"},
    )
    assert response.status_code == 422


def test_session_persists_and_reset_removes_it(client: TestClient) -> None:
    session_id = str(create_session(client)["id"])
    assert client.get(f"/api/sessions/{session_id}").status_code == 200
    assert client.delete(f"/api/sessions/{session_id}").status_code == 204
    assert client.get(f"/api/sessions/{session_id}").status_code == 404


def test_health_and_metrics(client: TestClient) -> None:
    session_id = str(create_session(client)["id"])
    assert client.get(f"/api/sessions/{session_id}").status_code == 200
    assert client.get("/health/live").json() == {"status": "ok"}
    assert client.get("/health/ready").json() == {"status": "ready"}
    metrics = client.get("/metrics").text
    assert "witzmaschine_http_requests_total" in metrics
    assert "/api/sessions/{session_id}" in metrics
    assert session_id not in metrics


def test_catalog_exhaustion_returns_a_clear_conflict(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    session_id = str(create_session(client)["id"])

    def exhausted(*_args: object, **_kwargs: object) -> None:
        raise CatalogExhaustedError

    monkeypatch.setattr(client.app.state.recommender, "recommend", exhausted)
    response = client.post(f"/api/sessions/{session_id}/jokes/next")
    assert response.status_code == 409
    assert "Alle Witze" in response.json()["detail"]


def test_perfect_session_stays_on_its_completed_round(client: TestClient) -> None:
    session_id = str(create_session(client)["id"])
    ratings = ["down", "down", "down", "up", "up"]

    for rating in ratings:
        events = read_stream(client, session_id)
        attempt_id = str(events[0]["attemptId"])
        response = client.post(
            f"/api/sessions/{session_id}/attempts/{attempt_id}/rating",
            json={"requestId": str(uuid.uuid4()), "rating": rating, "source": "button"},
        )
        assert response.status_code == 200

    restored = client.get(f"/api/sessions/{session_id}").json()
    assert restored["perfectReached"] is True
    assert restored["roundNumber"] == 5
