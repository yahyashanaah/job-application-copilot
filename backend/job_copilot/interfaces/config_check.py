from __future__ import annotations

from backend.job_copilot.config import llm_settings


def main() -> None:
    settings = llm_settings()
    key = settings.api_key or ""
    print(f"provider: {settings.provider}")
    print(f"model: {settings.resume_model}")
    print(f"base_url_set: {bool(settings.base_url)}")
    print(f"api_key_present: {bool(key)}")
    print(f"api_key_placeholder: {key.startswith('replace-with') or 'your-' in key}")
    print(f"api_key_looks_openai_project: {key.startswith('sk-proj-')}")


if __name__ == "__main__":
    main()

