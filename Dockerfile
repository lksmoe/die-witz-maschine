FROM node:26-alpine AS frontend-builder
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
COPY frontend/scripts ./scripts
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM ghcr.io/astral-sh/uv:0.12.3 AS uv

FROM python:3.12.11-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DATABASE_URL=sqlite:////data/witzmaschine.db \
    STATIC_DIR=/app/static \
    ENVIRONMENT=production \
    PATH=/app/.venv/bin:$PATH
WORKDIR /app
RUN addgroup --system app && adduser --system --ingroup app app \
    && mkdir -p /data /app/static \
    && chown -R app:app /data /app
COPY --from=uv /uv /uvx /bin/
COPY backend/pyproject.toml backend/uv.lock backend/alembic.ini ./
COPY backend/app ./app
COPY backend/migrations ./migrations
RUN uv sync --frozen --no-cache --no-editable
COPY --from=frontend-builder /build/frontend/dist ./static
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod 755 /entrypoint.sh && chown -R app:app /app /data
USER app
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/health/ready', timeout=2)" || exit 1
ENTRYPOINT ["/entrypoint.sh"]
