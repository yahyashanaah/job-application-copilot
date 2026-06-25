import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]


class CollectCliTest(unittest.TestCase):
    def test_collect_saves_top_jobs_and_prints_top_five(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            source_dir = Path(temp_dir) / "sources"
            applications_path = Path(temp_dir) / "applications.json"
            source_dir.mkdir()
            for index in range(12):
                _write_job(
                    source_dir / f"job-{index}.txt",
                    title=f"AI Engineer {index}",
                    company=f"Company {index}",
                    link=f"https://linkedin.com/jobs/view/ai-engineer-{index}",
                    body=STRONG_AI_JOB,
                )

            result = _run_collect(
                "--query",
                "AI Engineer Dubai",
                "--source-dir",
                str(source_dir),
                "--applications",
                str(applications_path),
            )

            self.assertEqual(result.returncode, 0, result.stderr)
            applications = json.loads(applications_path.read_text(encoding="utf-8"))
            self.assertEqual(len(applications), 10)
            self.assertNotIn('"status": "applied"', applications_path.read_text(encoding="utf-8"))
            self.assertEqual(len(result.stdout.strip().splitlines()), 6)
            self.assertIn("Top matches:", result.stdout)

    def test_collect_marks_sixty_plus_as_needs_review(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            source_dir = Path(temp_dir) / "sources"
            applications_path = Path(temp_dir) / "applications.json"
            source_dir.mkdir()
            _write_job(
                source_dir / "messy-ai-job.txt",
                title="AI Automation Engineer",
                company="Messy JD Company",
                link="https://indeed.com/viewjob?jk=messy-ai-job",
                platform="Indeed",
                body="""
                Build AI automation and backend APIs in Dubai using Python and FastAPI.
                Work with chatbots, OpenAI, PostgreSQL, and Docker. Requires 3+ years.
                """,
            )

            result = _run_collect(
                "--query",
                "AI Engineer Dubai",
                "--source-dir",
                str(source_dir),
                "--applications",
                str(applications_path),
            )

            self.assertEqual(result.returncode, 0, result.stderr)
            applications = json.loads(applications_path.read_text(encoding="utf-8"))
            self.assertEqual(applications[0]["status"], "needs_review")
            self.assertGreaterEqual(applications[0]["match"]["score"], 60)
            self.assertLess(applications[0]["match"]["score"], 85)

    def test_collect_skips_below_threshold_or_non_ai_jobs(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            source_dir = Path(temp_dir) / "sources"
            applications_path = Path(temp_dir) / "applications.json"
            source_dir.mkdir()
            _write_job(
                source_dir / "frontend.txt",
                title="Frontend Developer",
                company="Bright UI Studio",
                link="https://linkedin.com/jobs/view/frontend-only",
                body="""
                Build marketing pages with React, Next.js, TypeScript, Tailwind CSS,
                and design systems in Dubai for product and marketing teams.
                """,
            )

            result = _run_collect(
                "--query",
                "Developer Dubai",
                "--source-dir",
                str(source_dir),
                "--applications",
                str(applications_path),
            )

            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("No jobs matched the collector thresholds.", result.stdout)
            self.assertFalse(applications_path.exists())

    def test_collect_does_not_save_duplicate_links_twice(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            source_dir = Path(temp_dir) / "sources"
            applications_path = Path(temp_dir) / "applications.json"
            source_dir.mkdir()
            _write_job(
                source_dir / "job-a.txt",
                title="AI Engineer",
                company="Duplicate Company",
                link="https://linkedin.com/jobs/view/duplicate-ai-engineer",
                body=STRONG_AI_JOB,
            )
            _write_job(
                source_dir / "job-b.txt",
                title="AI Engineer",
                company="Duplicate Company",
                link="https://linkedin.com/jobs/view/duplicate-ai-engineer",
                body=STRONG_AI_JOB,
            )

            for _ in range(2):
                result = _run_collect(
                    "--query",
                    "AI Engineer Dubai",
                    "--source-dir",
                    str(source_dir),
                    "--applications",
                    str(applications_path),
                )
                self.assertEqual(result.returncode, 0, result.stderr)

            applications = json.loads(applications_path.read_text(encoding="utf-8"))
            self.assertEqual(len(applications), 1)


def _run_collect(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "backend.job_copilot.collect", *args],
        cwd=PROJECT_ROOT,
        text=True,
        capture_output=True,
        check=False,
    )


def _write_job(
    path: Path,
    title: str,
    company: str,
    link: str,
    body: str,
    platform: str = "LinkedIn",
) -> None:
    path.write_text(
        f"""Title: {title}
Company: {company}
Location: Dubai, UAE
Platform: {platform}
Link: {link}

Description:
{body}
""",
        encoding="utf-8",
    )


STRONG_AI_JOB = """
Build RAG workflows, AI agents, and backend AI services using Python, FastAPI,
LangGraph, LangChain, OpenAI APIs, pgvector, embeddings, hybrid search,
semantic search, reranking, PostgreSQL, Supabase, Docker, and Langfuse.
Requires 4+ years of software engineering experience.
"""


if __name__ == "__main__":
    unittest.main()
