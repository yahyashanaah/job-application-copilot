from __future__ import annotations

import json
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.job_copilot.paths import RUNTIME_DIR
from backend.job_copilot.domain.models import MatchResult


VALID_STATUSES = ("shortlisted", "needs_review", "applied", "skipped")
DEFAULT_APPLICATIONS_PATH = RUNTIME_DIR / "applications.db"
LEGACY_APPLICATIONS_JSON_PATH = RUNTIME_DIR / "applications.json"


def load_applications(applications_path: Path) -> list[dict[str, Any]]:
    if _uses_sqlite(applications_path):
        _ensure_sqlite_store(applications_path)
        return _load_sqlite_applications(applications_path)
    if not applications_path.exists():
        return []
    return json.loads(applications_path.read_text(encoding="utf-8"))


def save_applications(applications_path: Path, applications: list[dict[str, Any]]) -> None:
    if _uses_sqlite(applications_path):
        _ensure_sqlite_store(applications_path)
        connection = sqlite3.connect(applications_path)
        try:
            connection.execute("DELETE FROM applications")
            for application in applications:
                _upsert_sqlite_application(connection, application)
            connection.commit()
        finally:
            connection.close()
        return
    applications_path.parent.mkdir(parents=True, exist_ok=True)
    applications_path.write_text(json.dumps(applications, indent=2), encoding="utf-8")


def add_application(
    applications_path: Path,
    job_metadata: dict[str, Any],
    result: MatchResult,
    status: str,
) -> dict[str, Any]:
    if _uses_sqlite(applications_path):
        _ensure_sqlite_store(applications_path)
        target_link = _normalize_link(str(job_metadata.get("link", "")))
        if target_link:
            duplicate = _find_sqlite_duplicate(applications_path, target_link)
            if duplicate:
                return duplicate
        entry = {
            "id": _next_sqlite_application_id(applications_path),
            "saved_at": datetime.now(timezone.utc).isoformat(),
            "status": status,
            "job": job_metadata,
            "match": result.to_dict(),
        }
        connection = sqlite3.connect(applications_path)
        try:
            _upsert_sqlite_application(connection, entry)
            connection.commit()
        finally:
            connection.close()
        return entry

    applications = load_applications(applications_path)
    ensure_application_ids(applications)
    duplicate = find_duplicate_application(applications, job_metadata)
    if duplicate:
        save_applications(applications_path, applications)
        return duplicate
    entry = {
        "id": next_application_id(applications),
        "saved_at": datetime.now(timezone.utc).isoformat(),
        "status": status,
        "job": job_metadata,
        "match": result.to_dict(),
    }
    applications.append(entry)
    save_applications(applications_path, applications)
    return entry


def update_application_status(
    applications_path: Path,
    application_id: str,
    status: str,
) -> tuple[dict[str, Any], str]:
    if _uses_sqlite(applications_path):
        _ensure_sqlite_store(applications_path)
        application = _get_sqlite_application(applications_path, application_id)
        if not application:
            raise ApplicationNotFoundError(application_id)
        previous_status = str(application.get("status", ""))
        application["status"] = status
        application["updated_at"] = datetime.now(timezone.utc).isoformat()
        connection = sqlite3.connect(applications_path)
        try:
            _upsert_sqlite_application(connection, application)
            connection.commit()
        finally:
            connection.close()
        return application, previous_status

    applications = load_applications(applications_path)
    ensure_application_ids(applications)
    for application in applications:
        if application.get("id") == application_id:
            previous_status = str(application.get("status", ""))
            application["status"] = status
            application["updated_at"] = datetime.now(timezone.utc).isoformat()
            save_applications(applications_path, applications)
            return application, previous_status
    raise ApplicationNotFoundError(application_id)


def delete_application(applications_path: Path, application_id: str) -> dict[str, Any]:
    if _uses_sqlite(applications_path):
        _ensure_sqlite_store(applications_path)
        removed = _get_sqlite_application(applications_path, application_id)
        if not removed:
            raise ApplicationNotFoundError(application_id)
        connection = sqlite3.connect(applications_path)
        try:
            connection.execute("DELETE FROM applications WHERE id = ?", (application_id,))
            connection.commit()
        finally:
            connection.close()
        return removed

    applications = load_applications(applications_path)
    ensure_application_ids(applications)
    for index, application in enumerate(applications):
        if application.get("id") == application_id:
            removed = applications.pop(index)
            save_applications(applications_path, applications)
            return removed
    raise ApplicationNotFoundError(application_id)


def list_applications(
    applications_path: Path,
    status: str | None = None,
) -> list[dict[str, Any]]:
    if _uses_sqlite(applications_path):
        _ensure_sqlite_store(applications_path)
        applications = _load_sqlite_applications(applications_path)
        if status is None:
            return applications
        return [application for application in applications if application.get("status") == status]

    applications = load_applications(applications_path)
    ensure_application_ids(applications)
    if applications and any("id" not in application for application in load_applications(applications_path)):
        save_applications(applications_path, applications)
    if status is None:
        return applications
    return [application for application in applications if application.get("status") == status]


def find_duplicate_application(
    applications: list[dict[str, Any]],
    job_metadata: dict[str, Any],
) -> dict[str, Any] | None:
    target_link = _normalize_link(job_metadata.get("link", ""))
    if not target_link:
        return None
    for application in applications:
        job = dict(application.get("job", {}))
        if _normalize_link(str(job.get("link", ""))) == target_link:
            return application
    return None


def ensure_application_ids(applications: list[dict[str, Any]]) -> None:
    used_ids = {
        str(application["id"])
        for application in applications
        if isinstance(application.get("id"), str)
    }
    next_number = 1
    for application in applications:
        if application.get("id"):
            continue
        while _format_application_id(next_number) in used_ids:
            next_number += 1
        application_id = _format_application_id(next_number)
        application["id"] = application_id
        used_ids.add(application_id)
        next_number += 1


def next_application_id(applications: list[dict[str, Any]]) -> str:
    highest = 0
    for application in applications:
        match = re.fullmatch(r"APP-(\d+)", str(application.get("id", "")))
        if match:
            highest = max(highest, int(match.group(1)))
    return _format_application_id(highest + 1)


def format_application_row(application: dict[str, Any]) -> str:
    job = dict(application.get("job", {}))
    match = dict(application.get("match", {}))
    values = [
        str(application.get("id", "")),
        str(application.get("status", "")),
        f"{match.get('score', 'n/a')}/100",
        str(job.get("title", "")),
        str(job.get("company", "")),
        str(job.get("location", "")),
    ]
    platform = str(job.get("platform", ""))
    if platform:
        values.append(platform)
    return " | ".join(values)


def _format_application_id(number: int) -> str:
    return f"APP-{number:04d}"


def _normalize_link(link: str) -> str:
    normalized = link.strip().lower().rstrip("/")
    if "linkedin.com/jobs/view/" in normalized:
        return normalized.split("?", 1)[0]
    return normalized


def _uses_sqlite(path: Path) -> bool:
    return path.suffix.lower() in {".db", ".sqlite", ".sqlite3"}


def _ensure_sqlite_store(applications_path: Path) -> None:
    applications_path.parent.mkdir(parents=True, exist_ok=True)
    should_migrate = not applications_path.exists()
    connection = sqlite3.connect(applications_path)
    try:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS applications (
                id TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                saved_at TEXT NOT NULL,
                updated_at TEXT,
                job_json TEXT NOT NULL,
                match_json TEXT NOT NULL,
                link TEXT,
                normalized_link TEXT,
                score INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        connection.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_applications_normalized_link "
            "ON applications(normalized_link) WHERE normalized_link IS NOT NULL AND normalized_link != ''"
        )
        connection.execute("CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_applications_score ON applications(score)")
        connection.commit()
    finally:
        connection.close()
    if should_migrate and LEGACY_APPLICATIONS_JSON_PATH.exists():
        legacy_applications = json.loads(LEGACY_APPLICATIONS_JSON_PATH.read_text(encoding="utf-8"))
        save_applications(applications_path, legacy_applications)


def _load_sqlite_applications(applications_path: Path) -> list[dict[str, Any]]:
    connection = sqlite3.connect(applications_path)
    try:
        connection.row_factory = sqlite3.Row
        rows = connection.execute(
            """
            SELECT id, status, saved_at, updated_at, job_json, match_json
            FROM applications
            ORDER BY CAST(score AS INTEGER) DESC, id ASC
            """
        ).fetchall()
    finally:
        connection.close()
    return [_application_from_row(row) for row in rows]


def _get_sqlite_application(applications_path: Path, application_id: str) -> dict[str, Any] | None:
    connection = sqlite3.connect(applications_path)
    try:
        connection.row_factory = sqlite3.Row
        row = connection.execute(
            """
            SELECT id, status, saved_at, updated_at, job_json, match_json
            FROM applications
            WHERE id = ?
            """,
            (application_id,),
        ).fetchone()
    finally:
        connection.close()
    if row is None:
        return None
    return _application_from_row(row)


def _find_sqlite_duplicate(applications_path: Path, normalized_link: str) -> dict[str, Any] | None:
    connection = sqlite3.connect(applications_path)
    try:
        connection.row_factory = sqlite3.Row
        row = connection.execute(
            """
            SELECT id, status, saved_at, updated_at, job_json, match_json
            FROM applications
            WHERE normalized_link = ?
            """,
            (normalized_link,),
        ).fetchone()
    finally:
        connection.close()
    if row is None:
        return None
    return _application_from_row(row)


def _next_sqlite_application_id(applications_path: Path) -> str:
    connection = sqlite3.connect(applications_path)
    try:
        rows = connection.execute("SELECT id FROM applications").fetchall()
    finally:
        connection.close()
    highest = 0
    for (application_id,) in rows:
        match = re.fullmatch(r"APP-(\d+)", str(application_id))
        if match:
            highest = max(highest, int(match.group(1)))
    return _format_application_id(highest + 1)


def _upsert_sqlite_application(connection: sqlite3.Connection, application: dict[str, Any]) -> None:
    job = dict(application.get("job", {}))
    match = dict(application.get("match", {}))
    score = match.get("score", 0)
    normalized_link = _normalize_link(str(job.get("link", "")))
    connection.execute(
        """
        INSERT INTO applications (
            id, status, saved_at, updated_at, job_json, match_json, link, normalized_link, score
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            status = excluded.status,
            saved_at = excluded.saved_at,
            updated_at = excluded.updated_at,
            job_json = excluded.job_json,
            match_json = excluded.match_json,
            link = excluded.link,
            normalized_link = excluded.normalized_link,
            score = excluded.score
        """,
        (
            str(application.get("id", "")),
            str(application.get("status", "")),
            str(application.get("saved_at", datetime.now(timezone.utc).isoformat())),
            application.get("updated_at"),
            json.dumps(job),
            json.dumps(match),
            str(job.get("link", "")),
            normalized_link,
            int(score) if isinstance(score, int) else 0,
        ),
    )


def _application_from_row(row: sqlite3.Row) -> dict[str, Any]:
    application = {
        "id": row["id"],
        "saved_at": row["saved_at"],
        "status": row["status"],
        "job": json.loads(row["job_json"]),
        "match": json.loads(row["match_json"]),
    }
    if row["updated_at"]:
        application["updated_at"] = row["updated_at"]
    return application


class ApplicationNotFoundError(Exception):
    def __init__(self, application_id: str) -> None:
        super().__init__(f"Application not found: {application_id}")
        self.application_id = application_id
