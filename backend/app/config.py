from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Die Witz-Maschine"
    environment: str = "development"
    database_url: str = "sqlite:///./data/witzmaschine.db"
    stream_word_delay_ms: int = 115
    stream_setup_pause_ms: int = 850
    static_dir: Path = Path("static")
    catalog_path: Path = Path(__file__).parent / "data" / "jokes.json"
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
