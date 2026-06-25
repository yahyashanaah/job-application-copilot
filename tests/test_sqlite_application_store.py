import json
import tempfile
import unittest
from pathlib import Path

from backend.job_copilot.infrastructure.storage import application_store
from backend.job_copilot.infrastructure.storage.application_store import (
    delete_application,
    list_applications,
    update_application_status,
)


class SqliteApplicationStoreTest(unittest.TestCase):
    def test_migrates_legacy_json_into_sqlite_default_store(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            db_path = Path(temp_dir) / "applications.db"
            legacy_path = Path(temp_dir) / "applications.json"
            legacy_path.write_text(
                json.dumps([_application("APP-0001", "shortlisted", 92)]),
                encoding="utf-8",
            )

            previous_legacy_path = application_store.LEGACY_APPLICATIONS_JSON_PATH
            application_store.LEGACY_APPLICATIONS_JSON_PATH = legacy_path
            try:
                applications = list_applications(db_path)
            finally:
                application_store.LEGACY_APPLICATIONS_JSON_PATH = previous_legacy_path

            self.assertTrue(db_path.exists())
            self.assertEqual(len(applications), 1)
            self.assertEqual(applications[0]["id"], "APP-0001")

    def test_updates_and_deletes_sqlite_application(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            db_path = Path(temp_dir) / "applications.db"
            application_store.save_applications(
                db_path,
                [
                    _application("APP-0001", "shortlisted", 92),
                    _application("APP-0002", "needs_review", 72),
                ],
            )

            updated, previous_status = update_application_status(db_path, "APP-0002", "applied")
            removed = delete_application(db_path, "APP-0001")
            remaining = list_applications(db_path)

            self.assertEqual(previous_status, "needs_review")
            self.assertEqual(updated["status"], "applied")
            self.assertEqual(removed["id"], "APP-0001")
            self.assertEqual([application["id"] for application in remaining], ["APP-0002"])


def _application(application_id: str, status: str, score: int) -> dict[str, object]:
    return {
        "id": application_id,
        "saved_at": "2026-06-19T18:09:17.754991+00:00",
        "status": status,
        "job": {
            "title": "AI Engineer",
            "company": "Example Company",
            "location": "Dubai",
            "platform": "Bayt",
            "link": f"https://example.com/{application_id}",
        },
        "match": {
            "score": score,
            "matched_skills": ["Python"],
            "missing_skills": [],
            "matched_skill_groups": {"Backend": ["Python"]},
            "reason": "Good fit.",
        },
    }


if __name__ == "__main__":
    unittest.main()
