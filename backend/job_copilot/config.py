from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from backend.job_copilot.paths import PROJECT_ROOT


BACKEND_DIR = PROJECT_ROOT / "backend"


@dataclass(frozen=True)
class LlmSettings:
    provider: str
    api_key: str | None
    base_url: str | None
    resume_model: str


def load_env_files() -> None:
    for path in (PROJECT_ROOT / ".env", BACKEND_DIR / ".env"):
        _load_env_file(path)


def llm_settings() -> LlmSettings:
    load_env_files()
    provider = _env("LLM_PROVIDER", "OPENAI_PROVIDER", default="openai").lower()
    base_url = _env("LLM_BASE_URL", "OPENAI_BASE_URL")
    resume_model = _env("LLM_RESUME_MODEL", "OPENAI_RESUME_MODEL", default=_default_model(provider))
    api_key = _api_key_for_provider(provider)
    return LlmSettings(
        provider=provider,
        api_key=api_key,
        base_url=base_url,
        resume_model=resume_model,
    )


def _load_env_file(path: Path) -> None:
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def _env(*names: str, default: str | None = None) -> str | None:
    for name in names:
        value = os.environ.get(name)
        if value:
            return value
    return default


def _api_key_for_provider(provider: str) -> str | None:
    if provider == "deepseek":
        return _env("DEEPSEEK_API_KEY", "LLM_API_KEY")
    return _env("LLM_API_KEY", "OPENAI_API_KEY")


def _default_model(provider: str) -> str:
    if provider == "deepseek":
        return "deepseek-chat"
    return "gpt-5.5"
