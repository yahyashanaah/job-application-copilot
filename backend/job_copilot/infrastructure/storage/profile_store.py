from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.job_copilot.application.discover import DEFAULT_PROFILE_PATH
from backend.job_copilot.infrastructure.storage.application_store import DEFAULT_APPLICATIONS_PATH


ACTIVE_PROFILE_ID = "active"
PRIVATE_CONTACT_KEYS = {"email", "phone", "linkedin", "address", "website", "github"}
EMPTY_PROFILE: dict[str, Any] = {
    "name": "",
    "summary": "",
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


def load_active_profile(
    database_path: Path = DEFAULT_APPLICATIONS_PATH,
    fallback_path: Path | None = None,
) -> dict[str, Any]:
    database_path = _profile_database_path(database_path)
    profile = get_active_profile(database_path)
    if profile:
        return profile["profile"]
    if fallback_path is None:
        raise ActiveProfileNotFoundError()
    return json.loads(fallback_path.read_text(encoding="utf-8"))


def get_active_profile(database_path: Path = DEFAULT_APPLICATIONS_PATH) -> dict[str, Any] | None:
    database_path = _profile_database_path(database_path)
    _ensure_profile_table(database_path)
    connection = sqlite3.connect(database_path)
    try:
        connection.row_factory = sqlite3.Row
        row = connection.execute(
            """
            SELECT profile_json, private_contact_json, source_filename, updated_at
            FROM candidate_profiles
            WHERE id = ?
            """,
            (ACTIVE_PROFILE_ID,),
        ).fetchone()
    finally:
        connection.close()
    if row is None:
        return None
    return {
        "profile": json.loads(row["profile_json"]),
        "private_contact": json.loads(row["private_contact_json"] or "{}"),
        "source_filename": row["source_filename"],
        "updated_at": row["updated_at"],
    }


def save_active_profile(
    profile: dict[str, Any],
    private_contact: dict[str, Any] | None = None,
    source_filename: str | None = None,
    database_path: Path = DEFAULT_APPLICATIONS_PATH,
) -> dict[str, Any]:
    database_path = _profile_database_path(database_path)
    _ensure_profile_table(database_path)
    public_profile, extracted_private = split_public_and_private_profile(profile)
    merged_private = {**extracted_private, **(private_contact or {})}
    updated_at = datetime.now(timezone.utc).isoformat()
    connection = sqlite3.connect(database_path)
    try:
        connection.execute(
            """
            INSERT INTO candidate_profiles (
                id, profile_json, private_contact_json, source_filename, updated_at
            )
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                profile_json = excluded.profile_json,
                private_contact_json = excluded.private_contact_json,
                source_filename = excluded.source_filename,
                updated_at = excluded.updated_at
            """,
            (
                ACTIVE_PROFILE_ID,
                json.dumps(public_profile),
                json.dumps(merged_private),
                source_filename,
                updated_at,
            ),
        )
        connection.commit()
    finally:
        connection.close()
    return {
        "profile": public_profile,
        "private_contact": merged_private,
        "source_filename": source_filename,
        "updated_at": updated_at,
    }


def patch_active_profile(
    patch: dict[str, Any],
    database_path: Path = DEFAULT_APPLICATIONS_PATH,
    fallback_path: Path | None = None,
) -> dict[str, Any]:
    database_path = _profile_database_path(database_path)
    current = get_active_profile(database_path)
    if current:
        profile = dict(current["profile"])
    elif fallback_path:
        profile = json.loads(fallback_path.read_text(encoding="utf-8"))
    else:
        profile = dict(EMPTY_PROFILE)
    profile.update(patch)
    source_filename = current.get("source_filename") if current else None
    private_contact = current.get("private_contact", {}) if current else {}
    return save_active_profile(
        profile=profile,
        private_contact=private_contact,
        source_filename=source_filename,
        database_path=database_path,
    )


def public_profile_response(record: dict[str, Any]) -> dict[str, Any]:
    return {
        "profile": record["profile"],
        "private_contact": record.get("private_contact", {}),
        "source_filename": record.get("source_filename"),
        "updated_at": record.get("updated_at"),
    }


def split_public_and_private_profile(profile: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    public_profile = dict(profile)
    private_contact = dict(public_profile.pop("private_contact", {}) or {})
    contact = dict(public_profile.pop("contact", {}) or {})
    private_contact.update(contact)
    for key in PRIVATE_CONTACT_KEYS:
        if key in public_profile:
            private_contact[key] = public_profile.pop(key)
    return public_profile, private_contact


def _ensure_profile_table(database_path: Path) -> None:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(database_path)
    try:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS candidate_profiles (
                id TEXT PRIMARY KEY,
                profile_json TEXT NOT NULL,
                private_contact_json TEXT NOT NULL DEFAULT '{}',
                source_filename TEXT,
                updated_at TEXT NOT NULL
            )
            """
        )
        connection.commit()
    finally:
        connection.close()


def _profile_database_path(path: Path) -> Path:
    if path.suffix.lower() in {".db", ".sqlite", ".sqlite3"}:
        return path
    return path.with_suffix(".db")


class ActiveProfileNotFoundError(Exception):
    pass
