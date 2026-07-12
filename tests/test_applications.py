import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]


class ApplicationsCliTest(unittest.TestCase):
    def test_list_prints_saved_applications_with_ids(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            applications_path = _write_applications(temp_dir, [_application_without_id()])

            result = _run_applications("--applications", str(applications_path), "list")

            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn(
                "APP-0001 | shortlisted | 96/100 | Agentic AI Engineer | Example AI SaaS Company | Dubai, UAE",
                result.stdout,
            )
            self.assertNotIn("yahya.shanaah@gmail.com", result.stdout)

    def test_list_filters_by_status(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            applications_path = _write_applications(
                temp_dir,
                [
                    _application_without_id(status="shortlisted"),
                    _application_without_id(status="skipped", title="Frontend Developer"),
                ],
            )

            result = _run_applications(
                "--applications",
                str(applications_path),
                "list",
                "--status",
                "skipped",
            )

            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("Frontend Developer", result.stdout)
            self.assertNotIn("Agentic AI Engineer", result.stdout)

    def test_update_changes_status_only(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            applications_path = _write_applications(temp_dir, [_application_without_id()])
            _run_applications("--applications", str(applications_path), "list")

            result = _run_applications(
                "--applications",
                str(applications_path),
                "update",
                "APP-0001",
                "--status",
                "applied",
            )

            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("Updated APP-0001: shortlisted -> applied", result.stdout)
            applications = json.loads(applications_path.read_text(encoding="utf-8"))
            self.assertEqual(applications[0]["status"], "applied")
            self.assertEqual(applications[0]["job"]["title"], "Agentic AI Engineer")

    def test_update_unknown_id_returns_clear_error(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            applications_path = _write_applications(temp_dir, [_application_without_id()])

            result = _run_applications(
                "--applications",
                str(applications_path),
                "update",
                "APP-9999",
                "--status",
                "applied",
            )

            self.assertEqual(result.returncode, 1)
            self.assertIn("Application not found: APP-9999", result.stderr)


def _run_applications(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "backend.job_copilot.applications", *args],
        cwd=PROJECT_ROOT,
        text=True,
        capture_output=True,
        check=False,
    )


def _write_applications(temp_dir: str, applications: list[dict[str, object]]) -> Path:
    applications_path = Path(temp_dir) / "applications.json"
    applications_path.write_text(json.dumps(applications, indent=2), encoding="utf-8")
    return applications_path


def _application_without_id(
    status: str = "shortlisted",
    title: str = "Agentic AI Engineer",
) -> dict[str, object]:
    return {
        "saved_at": "2026-06-19T18:09:17.754991+00:00",
        "status": status,
        "job": {
            "title": title,
            "company": "Example AI SaaS Company",
            "location": "Dubai, UAE",
            "link": "https://example.com/careers/agentic-ai-engineer",
            "source_file": "tests/fixtures/jobs/example-job.txt",
        },
        "match": {
            "score": 96,
            "should_apply": True,
        },
    }


if __name__ == "__main__":
    unittest.main()
