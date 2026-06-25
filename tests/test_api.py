import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.job_copilot.api import app
from backend.job_copilot.discover import DiscoveryRun


class ApiTest(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.applications_path = Path(self.temp_dir.name) / "applications.json"
        self.applications_path.write_text(
            json.dumps(
                [
                    _application("APP-0001", "shortlisted", 96, "AI Engineer"),
                    _application("APP-0002", "needs_review", 72, "Backend AI Engineer"),
                    _application("APP-0003", "skipped", 42, "Frontend Developer"),
                ],
                indent=2,
            ),
            encoding="utf-8",
        )
        self.previous_path = os.environ.get("JOB_COPILOT_APPLICATIONS_PATH")
        os.environ["JOB_COPILOT_APPLICATIONS_PATH"] = str(self.applications_path)
        self.client = TestClient(app)

    def tearDown(self):
        if self.previous_path is None:
            os.environ.pop("JOB_COPILOT_APPLICATIONS_PATH", None)
        else:
            os.environ["JOB_COPILOT_APPLICATIONS_PATH"] = self.previous_path
        self.temp_dir.cleanup()

    def test_lists_all_applications_sorted_by_score(self):
        response = self.client.get("/applications")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual([item["id"] for item in payload], ["APP-0001", "APP-0002", "APP-0003"])
        self.assertNotIn("yahya.shanaah@gmail.com", response.text)

    def test_filters_by_status(self):
        response = self.client.get("/applications?status=needs_review")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(len(payload), 1)
        self.assertEqual(payload[0]["id"], "APP-0002")

    def test_rejects_invalid_status_filter(self):
        response = self.client.get("/applications?status=auto_applied")

        self.assertEqual(response.status_code, 400)

    def test_updates_status(self):
        response = self.client.patch("/applications/APP-0002/status", json={"status": "applied"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "applied")
        stored = json.loads(self.applications_path.read_text(encoding="utf-8"))
        self.assertEqual(stored[1]["status"], "applied")

    def test_rejects_invalid_update_status(self):
        response = self.client.patch("/applications/APP-0002/status", json={"status": "auto_apply"})

        self.assertEqual(response.status_code, 400)

    def test_unknown_id_returns_not_found(self):
        response = self.client.patch("/applications/APP-9999/status", json={"status": "skipped"})

        self.assertEqual(response.status_code, 404)

    def test_deletes_application(self):
        response = self.client.delete("/applications/APP-0002")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["deleted"])
        stored = json.loads(self.applications_path.read_text(encoding="utf-8"))
        self.assertEqual([item["id"] for item in stored], ["APP-0001", "APP-0003"])

    def test_delete_unknown_id_returns_not_found(self):
        response = self.client.delete("/applications/APP-9999")

        self.assertEqual(response.status_code, 404)

    def test_discover_returns_saved_matches_and_warnings(self):
        fake_run = DiscoveryRun(
            matches=[],
            warnings=[
                {
                    "source": "LinkedIn",
                    "message": "LinkedIn returned HTTP 429.",
                    "url": "https://www.linkedin.com/jobs",
                }
            ],
        )
        with patch("backend.job_copilot.interfaces.api.discover_jobs", return_value=fake_run) as discover:
            response = self.client.post(
                "/discover",
                json={
                    "query": "AI Engineer",
                    "location": "Dubai",
                    "sources": ["linkedin", "indeed", "naukrigulf"],
                    "posted_within_days": 3,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["warnings"],
            [
                {
                    "source": "LinkedIn",
                    "message": "LinkedIn returned HTTP 429.",
                    "url": "https://www.linkedin.com/jobs",
                }
            ],
        )
        self.assertEqual(discover.call_args.kwargs["posted_within_days"], 3)

    def test_discover_rejects_invalid_source(self):
        response = self.client.post(
            "/discover",
            json={"query": "AI Engineer", "location": "Dubai", "sources": ["unknown"]},
        )

        self.assertEqual(response.status_code, 400)

    def test_discover_rejects_invalid_posted_within_days(self):
        response = self.client.post(
            "/discover",
            json={"query": "AI Engineer", "location": "Dubai", "posted_within_days": 2},
        )

        self.assertEqual(response.status_code, 400)


def _application(
    application_id: str,
    status: str,
    score: int,
    title: str,
) -> dict[str, object]:
    return {
        "id": application_id,
        "saved_at": "2026-06-19T18:09:17.754991+00:00",
        "status": status,
        "job": {
            "title": title,
            "company": "Example Company",
            "location": "Dubai, UAE",
            "platform": "LinkedIn",
            "link": f"https://example.com/{application_id}",
        },
        "match": {
            "score": score,
            "matched_skills": ["Python", "FastAPI"],
            "missing_skills": ["AWS"],
            "matched_skill_groups": {"Backend": ["Python", "FastAPI"]},
            "reason": "Good role fit.",
        },
    }


if __name__ == "__main__":
    unittest.main()
