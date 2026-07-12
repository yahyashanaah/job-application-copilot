import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.job_copilot.api import app
from backend.job_copilot.interfaces.auth import AuthenticatedUser, current_user
from backend.job_copilot.discover import DiscoveryRun
from backend.job_copilot.infrastructure.resume.resume_extractor import ExtractedResumeText
from backend.job_copilot.infrastructure.storage.profile_store import save_active_profile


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
        app.dependency_overrides[current_user] = lambda: AuthenticatedUser(user_id="test-user")

    def tearDown(self):
        app.dependency_overrides.pop(current_user, None)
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
        save_active_profile(profile=_profile_payload(), database_path=self.applications_path)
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


class ProfileApiTest(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.applications_path = Path(self.temp_dir.name) / "applications.db"
        self.previous_applications_path = os.environ.get("JOB_COPILOT_APPLICATIONS_PATH")
        self.previous_openai_key = os.environ.get("OPENAI_API_KEY")
        os.environ["JOB_COPILOT_APPLICATIONS_PATH"] = str(self.applications_path)
        os.environ.pop("OPENAI_API_KEY", None)
        self.client = TestClient(app)
        app.dependency_overrides[current_user] = lambda: AuthenticatedUser(user_id="test-user")

    def tearDown(self):
        app.dependency_overrides.pop(current_user, None)
        if self.previous_applications_path is None:
            os.environ.pop("JOB_COPILOT_APPLICATIONS_PATH", None)
        else:
            os.environ["JOB_COPILOT_APPLICATIONS_PATH"] = self.previous_applications_path
        if self.previous_openai_key is None:
            os.environ.pop("OPENAI_API_KEY", None)
        else:
            os.environ["OPENAI_API_KEY"] = self.previous_openai_key
        self.temp_dir.cleanup()

    def test_get_profile_requires_upload_when_no_active_profile_exists(self):
        response = self.client.get("/profile")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["profile_required"])
        self.assertEqual(response.json()["profile"]["name"], "")
        self.assertEqual(response.json()["profile"]["target_roles"], [])

    def test_patch_profile_saves_public_profile_and_contact_for_profile_screen(self):
        response = self.client.patch(
            "/profile",
            json={
                "profile": {
                    "name": "Test Candidate",
                    "email": "private@example.com",
                    "target_roles": ["AI Engineer"],
                }
            },
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["profile"]["name"], "Test Candidate")
        self.assertNotIn("email", payload["profile"])
        self.assertEqual(payload["private_contact"]["email"], "private@example.com")

    def test_resume_upload_saves_profile_and_deletes_temp_file(self):
        seen_paths: list[Path] = []

        def fake_extract(path: Path) -> ExtractedResumeText:
            self.assertTrue(path.exists())
            seen_paths.append(path)
            return ExtractedResumeText(text="Yahya Resume", warnings=["partial extraction"])

        structured = {
            "profile": _profile_payload(),
            "private_contact": {"email": "private@example.com"},
            "warnings": ["partial extraction"],
        }
        with (
            patch("backend.job_copilot.interfaces.api.extract_resume_text", side_effect=fake_extract),
            patch("backend.job_copilot.interfaces.api.structure_resume_with_openai", return_value=structured),
        ):
            response = self.client.post(
                "/profile/resume",
                files={"file": ("resume.pdf", b"%PDF fake", "application/pdf")},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["profile"]["name"], "Test Candidate")
        self.assertEqual(response.json()["private_contact"]["email"], "private@example.com")
        self.assertTrue(seen_paths)
        self.assertFalse(seen_paths[0].exists())

    def test_resume_upload_rejects_unsupported_file_type(self):
        response = self.client.post(
            "/profile/resume",
            files={"file": ("resume.exe", b"bad", "application/octet-stream")},
        )

        self.assertEqual(response.status_code, 400)

    def test_discover_uses_sqlite_active_profile(self):
        save_active_profile(
            profile={
                **_profile_payload(),
                "name": "DB Candidate",
                "target_roles": ["Database Profile Role"],
            },
            database_path=self.applications_path,
        )
        fake_run = DiscoveryRun(matches=[], warnings=[])
        with patch("backend.job_copilot.interfaces.api.discover_jobs", return_value=fake_run) as discover:
            response = self.client.post(
                "/discover",
                json={"query": "AI Engineer", "location": "Dubai", "sources": ["bayt"]},
            )

        self.assertEqual(response.status_code, 200)
        profile_arg = discover.call_args.kwargs["profile"]
        self.assertEqual(profile_arg.name, "DB Candidate")
        self.assertEqual(profile_arg.target_roles, ["Database Profile Role"])

    def test_discover_requires_active_uploaded_or_saved_profile(self):
        response = self.client.post(
            "/discover",
            json={"query": "AI Engineer", "location": "Dubai", "sources": ["bayt"]},
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("Upload or save a candidate profile", response.text)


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


def _profile_payload() -> dict[str, object]:
    return {
        "name": "Test Candidate",
        "summary": "AI Engineer",
        "target_roles": ["AI Engineer"],
        "locations": ["Dubai"],
        "years_experience": 5,
        "skills": ["Python", "FastAPI"],
        "skill_groups": {"Backend": ["Python", "FastAPI"]},
        "salary_expected": None,
        "notice_period": None,
        "visa_status": None,
        "education": [],
        "experience": [],
        "projects": [],
        "certifications": [],
        "languages": ["English"],
    }


if __name__ == "__main__":
    unittest.main()
