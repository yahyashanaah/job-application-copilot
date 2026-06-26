from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from openai import OpenAI, OpenAIError

from backend.job_copilot.config import llm_settings
from backend.job_copilot.infrastructure.resume.resume_extractor import ExtractedResumeText
from backend.job_copilot.infrastructure.storage.profile_store import save_active_profile


RESUME_PROFILE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "profile": {
            "type": "object",
            "additionalProperties": False,
            "properties": {
                "name": {"type": "string"},
                "summary": {"type": "string"},
                "target_roles": {"type": "array", "items": {"type": "string"}},
                "locations": {"type": "array", "items": {"type": "string"}},
                "years_experience": {"type": "integer"},
                "skills": {"type": "array", "items": {"type": "string"}},
                "skill_groups": {
                    "type": "object",
                    "additionalProperties": False,
                    "properties": {
                        "AI Engineering": {"type": "array", "items": {"type": "string"}},
                        "Backend": {"type": "array", "items": {"type": "string"}},
                        "Frontend": {"type": "array", "items": {"type": "string"}},
                        "Databases": {"type": "array", "items": {"type": "string"}},
                        "DevOps": {"type": "array", "items": {"type": "string"}},
                        "ML/Data": {"type": "array", "items": {"type": "string"}},
                        "Languages": {"type": "array", "items": {"type": "string"}},
                        "Other": {"type": "array", "items": {"type": "string"}},
                    },
                    "required": [
                        "AI Engineering",
                        "Backend",
                        "Frontend",
                        "Databases",
                        "DevOps",
                        "ML/Data",
                        "Languages",
                        "Other",
                    ],
                },
                "salary_expected": {"type": ["string", "null"]},
                "notice_period": {"type": ["string", "null"]},
                "visa_status": {"type": ["string", "null"]},
                "education": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "additionalProperties": False,
                        "properties": {
                            "degree": {"type": "string"},
                            "institution": {"type": "string"},
                            "location": {"type": "string"},
                            "years": {"type": "string"},
                        },
                        "required": ["degree", "institution", "location", "years"],
                    },
                },
                "experience": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "additionalProperties": False,
                        "properties": {
                            "title": {"type": "string"},
                            "company": {"type": "string"},
                            "location": {"type": "string"},
                            "dates": {"type": "string"},
                            "description": {"type": "string"},
                        },
                        "required": ["title", "company", "location", "dates", "description"],
                    },
                },
                "projects": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "additionalProperties": False,
                        "properties": {
                            "name": {"type": "string"},
                            "description": {"type": "string"},
                            "technologies": {"type": "array", "items": {"type": "string"}},
                        },
                        "required": ["name", "description", "technologies"],
                    },
                },
                "certifications": {"type": "array", "items": {"type": "string"}},
                "languages": {"type": "array", "items": {"type": "string"}},
            },
            "required": [
                "name",
                "summary",
                "target_roles",
                "locations",
                "years_experience",
                "skills",
                "skill_groups",
                "salary_expected",
                "notice_period",
                "visa_status",
                "education",
                "experience",
                "projects",
                "certifications",
                "languages",
            ],
        },
        "private_contact": {
            "type": "object",
            "additionalProperties": False,
            "properties": {
                "email": {"type": ["string", "null"]},
                "phone": {"type": ["string", "null"]},
                "linkedin": {"type": ["string", "null"]},
                "address": {"type": ["string", "null"]},
                "website": {"type": ["string", "null"]},
                "github": {"type": ["string", "null"]},
            },
            "required": ["email", "phone", "linkedin", "address", "website", "github"],
        },
        "warnings": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["profile", "private_contact", "warnings"],
}


def structure_resume_with_openai(extracted: ExtractedResumeText) -> dict[str, Any]:
    if not extracted.text.strip():
        return {
            "profile": _empty_profile(),
            "private_contact": _empty_private_contact(),
            "warnings": [*extracted.warnings, "No resume text was available for LLM structuring."],
        }

    settings = llm_settings()
    config_warning = _llm_config_warning(settings)
    if config_warning:
        return {
            "profile": _fallback_profile_from_text(extracted.text),
            "private_contact": _empty_private_contact(),
            "warnings": [*extracted.warnings, config_warning, "Saved a basic fallback profile from extracted text."],
        }

    try:
        if settings.provider != "openai":
            payload = _structure_with_chat_completions(extracted.text, settings)
            payload["warnings"] = [*extracted.warnings, *payload.get("warnings", [])]
            return _normalize_structured_payload(payload)

        client = OpenAI(api_key=settings.api_key)
        response = client.responses.create(
            model=settings.resume_model,
            instructions=(
                "Extract a candidate profile from resume text. Return only structured data. "
                "Keep private contact data out of the public profile. Infer skill groups and likely target roles from evidence."
            ),
            input=f"Resume text:\n\n{extracted.text[:30000]}",
            text={
                "format": {
                    "type": "json_schema",
                    "name": "resume_profile",
                    "strict": True,
                    "schema": RESUME_PROFILE_SCHEMA,
                },
                "verbosity": "low",
            },
            reasoning={"effort": "low"},
            store=False,
        )
        payload = json.loads(response.output_text)
        payload["warnings"] = [*extracted.warnings, *payload.get("warnings", [])]
        return _normalize_structured_payload(payload)
    except (OpenAIError, json.JSONDecodeError, KeyError, IndexError, TypeError) as error:
        return {
            "profile": _fallback_profile_from_text(extracted.text),
            "private_contact": _empty_private_contact(),
            "warnings": [
                *extracted.warnings,
                f"LLM structuring failed: {error.__class__.__name__}. Check provider, API key, base URL, and model.",
                "Saved a basic fallback profile from extracted text.",
            ],
        }


def _structure_with_chat_completions(text: str, settings: Any) -> dict[str, Any]:
    client = OpenAI(api_key=settings.api_key, base_url=settings.base_url)
    response = client.chat.completions.create(
        model=settings.resume_model,
        messages=[
            {
                "role": "system",
                "content": (
                    "Extract a candidate profile from resume text. Return valid JSON only. "
                    "Use this exact top-level shape: profile, private_contact, warnings. "
                    "Keep email, phone, LinkedIn, address, website, and GitHub only in private_contact. "
                    "For profile.skill_groups, use keys: AI Engineering, Backend, Frontend, Databases, DevOps, ML/Data, Languages, Other."
                ),
            },
            {
                "role": "user",
                "content": f"Resume text:\n\n{text[:30000]}",
            },
        ],
        response_format={"type": "json_object"},
        temperature=0,
    )
    content = response.choices[0].message.content or "{}"
    return json.loads(content)


def _llm_config_warning(settings: Any) -> str | None:
    api_key = settings.api_key or ""
    if not api_key or api_key.startswith("replace-with") or api_key == "your-api-key-here":
        return "LLM_API_KEY is missing or still set to the placeholder value in backend/.env."
    if settings.provider == "deepseek" and api_key.startswith("sk-proj-"):
        return "LLM_PROVIDER is deepseek, but the configured key looks like an OpenAI project key. Put your real DeepSeek key in DEEPSEEK_API_KEY."
    if settings.provider == "deepseek" and not settings.base_url:
        return "LLM_PROVIDER is deepseek, but LLM_BASE_URL is missing."
    return None


def save_structured_resume_profile(
    structured: dict[str, Any],
    source_filename: str,
    database_path: Path,
) -> dict[str, Any]:
    return save_active_profile(
        profile=dict(structured.get("profile", {})),
        private_contact=dict(structured.get("private_contact", {})),
        source_filename=source_filename,
        database_path=database_path,
    )


def _normalize_structured_payload(payload: dict[str, Any]) -> dict[str, Any]:
    profile = {**_empty_profile(), **dict(payload.get("profile", {}))}
    private_contact = {**_empty_private_contact(), **dict(payload.get("private_contact", {}))}
    warnings = _filter_resume_warnings(payload.get("warnings", []))
    return {
        "profile": profile,
        "private_contact": private_contact,
        "warnings": warnings,
    }


def _filter_resume_warnings(warnings: Any) -> list[str]:
    filtered: list[str] = []
    for warning in warnings:
        text = str(warning)
        normalized = text.lower()
        if "adress" in normalized and "misspelled" in normalized:
            continue
        filtered.append(text)
    return filtered


def _fallback_profile_from_text(text: str) -> dict[str, Any]:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    name = lines[0] if lines else ""
    return {
        "name": name,
        "summary": "Resume text was extracted, but AI structuring is not configured yet.",
        "target_roles": [],
        "locations": [],
        "years_experience": 0,
        "skills": [],
        "skill_groups": {},
        "salary_expected": None,
        "notice_period": None,
        "visa_status": None,
        "education": [],
        "experience": [],
        "projects": [],
        "certifications": [],
        "languages": [],
    }


def _empty_profile() -> dict[str, Any]:
    return _fallback_profile_from_text("")


def _empty_private_contact() -> dict[str, None]:
    return {
        "email": None,
        "phone": None,
        "linkedin": None,
        "address": None,
        "website": None,
        "github": None,
    }
