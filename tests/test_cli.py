import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]


class CliTest(unittest.TestCase):
    def test_real_job_file_prints_human_report(self):
        result = _run_cli(
            "--profile",
            "tests/fixtures/profiles/candidate.profile.json",
            "--job",
            "tests/fixtures/jobs/example-job.txt",
        )

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Decision: APPLY", result.stdout)
        self.assertIn("Status: shortlisted", result.stdout)
        self.assertIn("Score:", result.stdout)
        self.assertIn("Role fit:", result.stdout)
        self.assertIn("Matched skill groups:", result.stdout)
        self.assertIn("Missing skills:", result.stdout)
        self.assertNotIn("yahya.shanaah@gmail.com", result.stdout)
        self.assertNotIn("+971 54 343 1993", result.stdout)

    def test_json_flag_prints_structured_json(self):
        result = _run_cli(
            "--profile",
            "tests/fixtures/profiles/candidate.profile.json",
            "--job",
            "tests/fixtures/jobs/example-job.txt",
            "--json",
        )

        self.assertEqual(result.returncode, 0, result.stderr)
        payload = json.loads(result.stdout)
        self.assertTrue(payload["should_apply"])
        self.assertEqual(payload["status"], "shortlisted")
        self.assertEqual(payload["job"]["title"], "Agentic AI Engineer")
        self.assertIn("matched_skill_groups", payload)
        self.assertNotIn("yahya.shanaah@gmail.com", result.stdout)

    def test_sample_job_still_runs(self):
        result = _run_cli(
            "--profile",
            "tests/fixtures/profiles/candidate.profile.json",
            "--job",
            "tests/fixtures/jobs/job.sample.txt",
        )

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Decision:", result.stdout)
        self.assertIn("Score:", result.stdout)

    def test_save_writes_application_with_status(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            applications_path = Path(temp_dir) / "applications.json"

            result = _run_cli(
                "--profile",
                "tests/fixtures/profiles/candidate.profile.json",
                "--job",
                "tests/fixtures/jobs/example-job.txt",
                "--save",
                "--applications",
                str(applications_path),
            )

            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("Status: shortlisted", result.stdout)
            applications = json.loads(applications_path.read_text(encoding="utf-8"))
            self.assertEqual(len(applications), 1)
            self.assertEqual(applications[0]["id"], "APP-0001")
            self.assertEqual(applications[0]["status"], "shortlisted")
            self.assertEqual(applications[0]["job"]["title"], "Agentic AI Engineer")

    def test_status_override_supports_applied(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            applications_path = Path(temp_dir) / "applications.json"

            result = _run_cli(
                "--profile",
                "tests/fixtures/profiles/candidate.profile.json",
                "--job",
                "tests/fixtures/jobs/example-job.txt",
                "--save",
                "--status",
                "applied",
                "--applications",
                str(applications_path),
            )

            self.assertEqual(result.returncode, 0, result.stderr)
            applications = json.loads(applications_path.read_text(encoding="utf-8"))
            self.assertEqual(applications[0]["status"], "applied")


def _run_cli(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "backend.job_copilot.cli", *args],
        cwd=PROJECT_ROOT,
        text=True,
        capture_output=True,
        check=False,
    )


if __name__ == "__main__":
    unittest.main()
