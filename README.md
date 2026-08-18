# Die Witz-Maschine

A small German joke recommender built for the UKA take-home assignment. It tells a joke word by word, reads thumbs-up or thumbs-down in the browser, and learns which kind of joke to try next.

Built by Lukas Möller as part of the technical challenge.

The backend uses a fixed catalog instead of a real LLM. This keeps the demo reproducible and puts the focus on recommendation, streaming, UI state, and camera handling.

![Design concept](docs/design/concept.png)

## Run it with Docker

You only need Docker Desktop (or Docker Engine with Compose v2):

```bash
docker compose up --build
```

Then open [http://localhost:8080](http://localhost:8080).

The first build downloads the MediaPipe gesture model. Session data is stored in a Docker volume and survives restarts. Stop the app with `docker compose down`. Add `-v` if you also want to delete the stored demo sessions.

The same command works in macOS/Linux terminals and in Windows PowerShell. On Windows, Docker Desktop must be using Linux containers. No local Python or Node installation is needed for this path.

## How it is put together

```mermaid
flowchart LR
    Camera[Camera] --> Worker[MediaPipe Web Worker]
    Worker --> UI[React UI]
    Controls[Buttons / keyboard] --> UI
    UI -->|NDJSON stream + ratings| API[FastAPI]
    API --> Engine[Recommendation engine]
    Engine --> Catalog[30 tagged jokes]
    API --> DB[(SQLite)]
```

- `frontend/`: React, TypeScript, Vite, MediaPipe, and the UI state machine.
- `backend/app/api.py`: HTTP endpoints, streaming, and session workflow.
- `backend/app/recommender.py`: recommendation and convergence logic.
- `backend/app/data/jokes.json`: the versioned joke catalog.
- `backend/app/models.py`: the two persisted entities, `JokeSession` and `Attempt`.
- `compose.yaml` and `Dockerfile`: the reviewer setup and production image.

The production image serves the UI and API from one FastAPI process. SQLite lives in `/data`. For this single-user demo that is enough; a larger deployment would use Postgres and multiple API workers.

## Recommendation logic

Every joke has features such as category, tone, format, and length. Each feature starts with a `Beta(1,1)` prior:

- thumbs-up increments alpha for the joke's features;
- thumbs-down increments beta;
- Thompson sampling scores the unseen jokes from those posteriors;
- a small penalty avoids repeating the latest category too often;
- after three downvotes, the next joke must come from another category.

The random seed comes from the session and round number. That keeps the behavior reproducible in tests. The API also returns a short reason for every selection.

Progress combines two signals: 75% posterior certainty and 25% coverage across different feature groups. It never goes backwards and stays below 100% until at least five jokes were rated and the latest two were liked.

## Streaming and ratings

`POST /api/sessions/{sessionId}/jokes/next` returns NDJSON events:

```json
{"type":"selection","attemptId":"…","category":"Tech","reason":"…"}
{"type":"word","text":"Ich ","sequence":0,"phase":"setup"}
{"type":"pause","durationMs":1050}
{"type":"word","text":"aber ","sequence":8,"phase":"punchline"}
{"type":"complete","attemptId":"…"}
```

An attempt moves through `pending → streaming → awaiting_rating → rated`. The backend rejects feedback before the stream is complete. If the connection breaks, the same joke starts again from the beginning. Rating requests carry a UUID, so retrying the same request does not count twice. A session never receives the same catalog joke twice.

## Camera and fallback controls

Camera access only starts after clicking **Kamera starten**. MediaPipe runs in a Web Worker and processes at most one frame at a time. A gesture needs 65% confidence and three stable detections before it becomes a rating.

Camera frames never leave the browser. The backend stores only anonymous session data, ratings, and optional gesture confidence.

The buttons and arrow keys are intentional, not just debug controls. They make the app usable with denied camera permission, weak lighting, unsupported hardware, and assistive technology. All three input methods stay locked while the joke is being told.

## API and operations

| Method | Path | Use |
| --- | --- | --- |
| `POST` | `/api/sessions` | Create an anonymous session |
| `GET` | `/api/sessions/{id}` | Restore a session |
| `POST` | `/api/sessions/{id}/jokes/next` | Stream the next joke |
| `POST` | `/api/sessions/{id}/attempts/{attemptId}/rating` | Submit a rating |
| `DELETE` | `/api/sessions/{id}` | Delete a session |
| `GET` | `/health/live` | Process health |
| `GET` | `/health/ready` | Database health |
| `GET` | `/metrics` | Prometheus metrics |

OpenAPI is available at `/docs`. The container runs as a non-root user with a read-only root filesystem. Security headers restrict camera, microphone, workers, scripts, and network connections. Logs include a request ID, route, status, and duration, but no joke or camera content.

## Local development (optional)

Docker is the easiest and official path. For local development, use Python 3.12 and Node 26.

macOS/Linux backend:

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install uv==0.12.3
uv sync --frozen --extra dev
mkdir -p data
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000
```

Windows PowerShell backend:

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install uv==0.12.3
uv sync --frozen --extra dev
New-Item -ItemType Directory -Force data | Out-Null
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000
```

Frontend (a second terminal on every platform):

```bash
cd frontend
npm ci
npm run dev
```

Vite runs on [http://localhost:5173](http://localhost:5173) and proxies API calls to port 8000. `npm ci` copies the MediaPipe runtime and downloads the pinned model into ignored files under `frontend/public/`.

## Checks

```bash
# backend, from backend/
uv run ruff check app tests
uv run ruff format --check app tests
uv run mypy app
uv run pytest --cov=app --cov-report=term-missing

# frontend, from frontend/
npm run typecheck
npm run lint
npm run test:run
npm run build
npm run test:e2e
```

GitHub Actions runs those checks, builds and starts the production container, scans it with Trivy, and publishes images from `main` and `v*` tags to GHCR.

## Trade-offs

- Feedback is binary, so updating every tag on a joke is a useful but simplified learning model.
- SQLite and one Uvicorn worker fit the take-home scope, not a horizontally scaled service.
- The fixed catalog ends after 30 unique jokes. The API returns a clear conflict instead of silently repeating one.
- Gesture accuracy still depends on browser, light, camera position, and hardware, which is why manual input remains available.
- A real LLM provider could generate new tagged candidates behind the existing `JokeProvider` and `RecommendationEngine` interfaces. Session, stream, and rating APIs would stay the same.

## AI tools

I used OpenAI Codex/ChatGPT for planning, implementation support, tests, and review. The visual reference in [`docs/design/concept.png`](docs/design/concept.png) was generated with OpenAI image generation and then rebuilt as React, CSS, and SVG. I reviewed and adjusted the generated output and can explain the architecture and trade-offs above.
