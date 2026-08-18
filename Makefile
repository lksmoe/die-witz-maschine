.PHONY: dev backend frontend test build up down

dev:
	@echo "Run 'make backend' and 'make frontend' in separate terminals."

backend:
	cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000

frontend:
	cd frontend && npm run dev

test:
	cd backend && .venv/bin/pytest && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/mypy app
	cd frontend && npm run typecheck && npm run lint && npm run test:run

build:
	docker build -t witzmaschine:local .

up:
	docker compose up --build

down:
	docker compose down
