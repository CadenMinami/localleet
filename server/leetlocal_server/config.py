"""Server settings. Each can be overridden with an environment variable, e.g. LEETLOCAL_PORT=9000."""
import os
from dataclasses import dataclass, field
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def _env(name: str, default: str) -> str:
    return os.environ.get(f"LEETLOCAL_{name}", default)


@dataclass(frozen=True)
class Settings:
    db_path: Path = field(default_factory=lambda: Path(_env("DB_PATH", str(Path.home() / ".leetlocal" / "leetlocal.db"))))
    ollama_url: str = field(default_factory=lambda: _env("OLLAMA_URL", "http://localhost:11434"))
    hint_model: str = field(default_factory=lambda: _env("HINT_MODEL", "gemma4:26b"))
    web_dist: Path = field(default_factory=lambda: Path(_env("WEB_DIST", str(REPO_ROOT / "web" / "dist"))))
    port: int = field(default_factory=lambda: int(_env("PORT", "8000")))
    # Where the problem YAML lives. Only the interview grader reads it, for the reference solutions.
    problems_dir: Path = field(default_factory=lambda: Path(_env("PROBLEMS_DIR", str(REPO_ROOT / "problems"))))
