from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api import create_app
from app.config import Settings


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'test.db'}",
        stream_word_delay_ms=0,
        stream_setup_pause_ms=0,
        static_dir=tmp_path / "missing",
    )
    app = create_app(settings, create_tables=True)
    with TestClient(app) as test_client:
        yield test_client
