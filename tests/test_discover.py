import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.job_copilot.application.discover import discover_jobs
from backend.job_copilot.infrastructure.sources.discovery_sources import DiscoveredJob, SourceResult
from backend.job_copilot.domain.models import CandidateProfile


class DiscoverTest(unittest.TestCase):
    def test_discovers_combined_sources_and_never_applies(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            applications_path = Path(temp_dir) / "applications.json"

            with patch("backend.job_copilot.application.discover.fetch_source_jobs", side_effect=_fake_source_jobs):
                run = discover_jobs(
                    query="AI Engineer",
                    location="Dubai",
                    sources=["linkedin", "indeed", "naukrigulf"],
                    profile=_profile(),
                    applications_path=applications_path,
                    raw_limit=50,
                    min_score=60,
                    save_limit=10,
                )

            applications = json.loads(applications_path.read_text(encoding="utf-8"))
            self.assertGreaterEqual(len(applications), 2)
            self.assertLessEqual(len(applications), 10)
            self.assertNotIn("applied", {application["status"] for application in applications})
            self.assertEqual(len({application["job"]["link"] for application in applications}), len(applications))
            self.assertEqual(applications[0]["job"]["posted_age"], "1 day ago")
            self.assertEqual(applications[0]["job"]["date_filter_days"], 7)
            self.assertEqual(
                run.warnings,
                [
                    {
                        "source": "Indeed",
                        "message": "Indeed returned no parseable public job cards.",
                        "url": "https://ae.indeed.com/jobs",
                    }
                ],
            )

    def test_respects_save_limit(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            applications_path = Path(temp_dir) / "applications.json"

            with patch("backend.job_copilot.application.discover.fetch_source_jobs", return_value=_many_jobs()):
                discover_jobs(
                    query="AI Engineer",
                    location="Dubai",
                    sources=["linkedin"],
                    profile=_profile(),
                    applications_path=applications_path,
                    raw_limit=50,
                    min_score=60,
                    save_limit=3,
                )

            applications = json.loads(applications_path.read_text(encoding="utf-8"))
            self.assertEqual(len(applications), 3)

    def test_unknown_posted_dates_are_kept_with_warning(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            applications_path = Path(temp_dir) / "applications.json"

            with patch("backend.job_copilot.application.discover.fetch_source_jobs", return_value=_unknown_date_jobs()):
                run = discover_jobs(
                    query="AI Engineer",
                    location="Dubai",
                    sources=["linkedin"],
                    profile=_profile(),
                    applications_path=applications_path,
                    raw_limit=50,
                    min_score=60,
                    save_limit=3,
                    posted_within_days=7,
                )

            applications = json.loads(applications_path.read_text(encoding="utf-8"))
            self.assertEqual(len(applications), 1)
            self.assertEqual(applications[0]["job"]["posted_age"], "Unknown")
            self.assertIn(
                {
                    "source": "Date filter",
                    "message": "Some jobs had unknown posted dates and were kept for review.",
                    "url": "",
                },
                run.warnings,
            )


def _fake_source_jobs(
    source: str,
    query: str,
    location: str,
    limit: int,
    posted_within_days: int | None = 7,
) -> SourceResult:
    if source == "indeed":
        return SourceResult(
            source=source,
            source_url="https://ae.indeed.com/jobs",
            jobs=[],
            warning={
                "source": "Indeed",
                "message": "Indeed returned no parseable public job cards.",
                "url": "https://ae.indeed.com/jobs",
            },
        )
    return SourceResult(
        source=source,
        source_url=f"https://example.com/{source}",
        jobs=[
            _job("Agentic AI Engineer", "https://example.com/agentic-ai"),
            _job("Frontend Developer", "https://example.com/frontend"),
            _job("Agentic AI Engineer", "https://example.com/agentic-ai"),
        ],
    )


def _many_jobs() -> SourceResult:
    return SourceResult(
        source="linkedin",
        source_url="https://example.com/linkedin",
        jobs=[_job(f"AI Engineer {index}", f"https://example.com/job-{index}") for index in range(8)],
    )


def _unknown_date_jobs() -> SourceResult:
    return SourceResult(
        source="linkedin",
        source_url="https://example.com/linkedin",
        jobs=[
            DiscoveredJob(
                title="Agentic AI Engineer",
                company="Example Company",
                location="Dubai, UAE",
                link="https://example.com/unknown-date",
                platform="LinkedIn",
                source_url="https://example.com/search",
                description=(
                    "Title: Agentic AI Engineer\nCompany: Example Company\nLocation: Dubai, UAE\n"
                    "Build RAG workflows, AI agents, Python, FastAPI, LangGraph, LangChain, "
                    "OpenAI APIs, pgvector, embeddings, PostgreSQL and Docker."
                ),
            )
        ],
    )


def _job(title: str, link: str) -> DiscoveredJob:
    return DiscoveredJob(
        title=title,
        company="Example Company",
        location="Dubai, UAE",
        link=link,
        platform="LinkedIn",
        source_url="https://example.com/search",
        description=(
            f"Title: {title}\nCompany: Example Company\nLocation: Dubai, UAE\n"
            "Build RAG workflows, AI agents, Python, FastAPI, LangGraph, LangChain, "
            "OpenAI APIs, pgvector, embeddings, PostgreSQL and Docker."
        ),
        posted_at="2026-06-19",
        posted_age="1 day ago",
        posted_age_days=1,
        date_filter_days=7,
    )


def _profile() -> CandidateProfile:
    profile_path = Path(__file__).resolve().parent / "fixtures" / "profiles" / "candidate.profile.json"
    return CandidateProfile.from_dict(json.loads(profile_path.read_text(encoding="utf-8")))


if __name__ == "__main__":
    unittest.main()
